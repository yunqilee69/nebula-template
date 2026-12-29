---
title: 存储增强（对象存储与下载策略）
date: 2026-10-02 11:15
tags: [nebula, storage, configuration]
---

# 存储增强（对象存储与下载策略）

`nebula-storage` 的增强能力共三块：**按厂商独立的对象存储后端**、**存储后端迁移工具**、
**统一下载策略（代理、对象存储直链与 CDN）**。对象存储需显式选择后端类型，迁移工具需主动调用，下载默认走服务端代理。

## 1. 对象存储后端（按厂商独立成模块）

### 1.1 为什么不是一个「S3 兼容」实现

各家云厂商的**预签名算法与寻址规则并不一致**（签名 query、路径风格、地域推导、桶名规则都不同），
用一份通用 S3 实现去覆盖，代价是把差异藏进配置项，配错只表现为 404 或签名错误。
因此对象存储按厂商拆成独立模块，各封装自己的原生 SDK：

| 模块 | `type` 取值 | 必填项 | 说明 |
| --- | --- | --- | --- |
| `nebula-storage-provider-minio` | `minio` | `endpoint`、`bucket`、AK/SK | MinIO 与兼容网关 |
| `nebula-storage-provider-aliyun-oss` | `aliyun-oss` | `endpoint`、`bucket`、AK/SK | 地域由 SDK 从 endpoint 推导 |
| `nebula-storage-provider-tencent-cos` | `tencent-cos` | `region`、`bucket`、AK/SK | `bucket` 必须带 APPID 后缀；`endpoint` 可选 |

新增厂商只需新增一个模块并注册 `StorageContentProvider`，core 不需要改。

### 1.2 装配与校验

- `StorageContentProvider` 声明三件事：`type()`、`create(settings)`、`requiredSettingFields()`。
  必填项校验由配置保存逻辑按声明执行，core 里没有按类型名写的 if 分支。
- 只有**被选中的后端**才会校验配置并建立连接；未使用的 provider 段留空不影响启动。
- 配置不完整时报 `STORAGE_PROVIDER_CONFIG_INCOMPLETE`（`storage.24020`）。
- `create-bucket-if-missing=true` 且 AK 无建桶权限时，会在第一次写入时报错；
  多数云厂商的 AK 没有建桶权限，生产建议预建桶并保持 `false`。

### 1.3 两层配置

对象存储的 `type` / `endpoint` / `region` / `bucket` / 凭据既可以写在 `application.yml`
（启动配置），也可以写进参数中心（租户级在线配置，5 秒内生效）。
`storage.backend.type=application` 表示跟随启动配置，详见[配置说明](./configuration)第 2、4 节。

---

## 2. 存储后端迁移工具

### 3.1 能力

`StorageMigrationService.migrate(source, target)` 在 `StorageBinaryStore` 之间做一次性迁移：

- 遍历全部正式文件，逐条迁移。
- **逐项 SHA-256 校验**：源内容 SHA-256 与 `fileHash` 不一致 → `MIGRATION_CHECKSUM_MISMATCH`（`storage.24025`）；写入目标后复核一次。
- **可重入跳过**：目标已存在且哈希匹配的文件直接跳过。
- **不删除源内容**：调用方在「双写 + 校验完成」后自行切换读取配置，最后清理旧内容。
- 返回 `MigrationReport(total, migrated, skipped)`。

方向对源/目标泛化：`db → filesystem`、`db → 对象存储`、`filesystem → 对象存储` 等任意组合皆可。

> **摘要算法升级说明**：文件内容摘要统一为 64 位小写十六进制 SHA-256。此次升级不保留历史 MD5 摘要的兼容读取或双写分支；上线前需对现有内容执行全量重建，重新计算并写回 `fileHash` / `partHash`，并按新摘要重建依赖摘要的去重或存储定位信息。全量重建完成前不得混用新旧摘要。

> **该工具尚未交付触发入口**：管理接口与命令行均未提供，目前只能在测试或集成代码中显式调用 `migrate()`。

### 3.2 迁移期间拒写

`StorageMigrationGuard` 在迁移进行中拒绝**正式写入**（`applyFileChanges` 开头 `requireWritable()`，
释放和删除正式文件同样拒绝，命中抛 `MIGRATION_IN_PROGRESS`，错误码为 `storage.24024`）。上传到临时区（简单上传 / 分片 / complete）不经过该闸门。
守卫是**进程内状态**（`AtomicBoolean`），不跨实例共享——迁移的前提是迁移期间单实例运行。

### 3.3 分阶段步骤

```text
1. 停写窗口（安排停机/维护公告）
2. 启动迁移：源后端 → 目标后端，逐项 SHA-256 校验
3. 迁移完成（migrated + skipped 覆盖全部正式文件）
4. 切换后端（application.yml 或 高级配置 → 存储 tab）并生效
5. 抽样校验读取（服务端代理及配置启用的 direct/CDN 路径）
6. 确认无误后清理旧后端内容
```

### 3.4 回滚

- 迁移**不删除**源内容，因此第 4 步切换后若发现问题，把后端切回原值即可回滚。
- 迁移期间写入被拒，不要在写入高峰期执行。

---

## 3. 统一下载策略（代理 / 对象存储直链 / CDN）

### 4.1 定位

`GET /api/storage/download-location`：**由服务端按统一下载策略决议本次下载走代理、对象存储直链还是 CDN**，
客户端不需要知道后端类型，也不自己选路。默认 `proxy`；`direct` 使用对象存储原生预签名，`cdn` 使用配置的 CDN 域名和 URL 鉴权。

定位方式二选一：

- 给 `fileId`：解析单个文件的下载位置；
- 给 `sourceEntity` + `sourceId`（可选 `sourceType`）：一次解析该业务实体下**全部附件**。

响应恒为**数组**（单文件解析只有一个元素），客户端可直接遍历渲染多项。

### 4.2 响应

| 字段 | 说明 |
| --- | --- |
| `fileId` | 正式文件ID |
| `fileName` | 文件名，供列表页直接展示 |
| `fileMimeType` | 文件 MIME |
| `fileSize` | 文件字节数 |
| `mode` | `PROXY`、`DIRECT`（对象存储原生预签名）或 `CDN` |
| `url` | `PROXY` 为同源相对路径；`DIRECT` / `CDN` 为客户端裸访问 URL |
| `expiresAtEpochSecond` | `DIRECT` 与 CDN `url-sign` 有值；CDN `none` 无短时过期 |

`filename` 有值 ⇒ 附件下载（`attachment`）；为空 ⇒ 内联预览（`inline`）。

> 按业务归属批量解析时按**预览语义**处理：不会把调用方传的 `filename` 套到批量结果上。
> 需要带文件名的单个下载，请按 `fileId` 单独解析。

### 4.3 配置

下载策略位于统一的 `storage.download.*` 参数下，不再挂在对象存储 provider 配置里：

```yaml
storage.download.mode=proxy
storage.download.direct.expire-seconds=300
storage.download.cdn.provider=tencent
storage.download.cdn.base-url=https://cdn.example.com
storage.download.cdn.auth-mode=url-sign
storage.download.cdn.expire-seconds=300
# secret 通过加密参数配置，不回显
```

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `storage.download.mode` | `proxy` | `proxy` / `direct` / `cdn` |
| `storage.download.direct.expire-seconds` | `300` | 对象存储原生预签名有效期 |
| `storage.download.cdn.provider` | 空 | `tencent` / `aliyun` |
| `storage.download.cdn.base-url` | 空 | 独立 HTTPS CDN 根域名 |
| `storage.download.cdn.auth-mode` | `url-sign` | `none` 或 `url-sign` |
| `storage.download.cdn.expire-seconds` | `300` | 应用生成 CDN URL 的签发有效期 |
| `storage.download.cdn.secret` | 空 | Type A 密钥，安全存储且不回显 |

### 4.4 能力声明与降级

- 统一策略为 `direct` 时检查 `StorageBinaryStore` 原生预签名能力；不支持时明确失败，不静默降级为代理。
- `cdn` 由腾讯 CDN 或阿里 CDN Type A adapter 构造 URL，不调用对象存储预签名。

### 4.5 安全边界

- 预签名直链是**凭据**：不写日志、不入审计快照、不回显到错误信息。
- CDN `auth-mode=none` URL 可被转发给任何持有者；设置面需明确提示，权限校验只在 URL 解析/签发时发生。
- CDN 禁止请求自定义 `filename`，明确失败；使用正式对象名和元数据保持缓存响应稳定。
- 签名分享下载 `download-signed` **恒经服务端代理**，不因统一下载模式而改变——它需要强制次数与时效，不能绕过。

---

## 5. 接口与权限码

| 方法 + 路径 | 权限码 | 说明 |
| --- | --- | --- |
| `GET /api/storage/settings` | `STORAGE_SETTINGS_QUERY`（接口码） | 读取存储配置：生效来源、两层配置（脱敏）、上传策略、切换风险 |
| `PUT /api/storage/settings` | `STORAGE_SETTINGS_UPDATE`（按钮码） | 保存存储配置；审计排除凭据字段 |
| `GET /api/storage/download-location` | `STORAGE_FILE_QUERY` | 解析下载位置，返回数组 |
| `GET /api/storage/download` | `STORAGE_FILE_QUERY` | 登录态下载 / 预览 |
| `POST /api/storage/files/list-by-source` | `STORAGE_FILE_QUERY` | 按业务实体查附件，供列表页取图 |
| `DELETE /api/storage/files/{fileId}` | `STORAGE_FILE_DELETE` | 删除正式文件 |
| 其余上传/查询接口 | `STORAGE_UPLOAD` / `STORAGE_FILE_QUERY` | 见[业务功能](./business-capabilities) |

## 6. 错误码

| 错误码 | 名称 | 说明 |
| --- | --- | --- |
| `storage.24020` | `STORAGE_PROVIDER_CONFIG_INCOMPLETE` | 对象存储后端配置不完整 |
| `storage.24021` / `storage.24022` / `storage.24023` | `IMAGE_DIMENSION_EXCEEDED` / `IMAGE_PROCESS_FAILED` / `VARIANT_NOT_FOUND` | 保留码：图片派生（缩略图）能力已下线，编号不回收 |
| `storage.24024` | `MIGRATION_IN_PROGRESS` | 存储后端迁移进行中，暂不接受写入 |
| `storage.24025` | `MIGRATION_CHECKSUM_MISMATCH` | 迁移校验失败，内容哈希不一致 |
| `storage.24026` | `STORAGE_BACKEND_MISMATCH` | 文件不属于当前存储后端，拒绝删除 |
| `storage.24031` | `STORAGE_SETTINGS_INVALID` | 存储配置不合法（类型未安装、必填项缺失、上传策略越界等） |

## 7. 数据表

表结构变更：派生版本表 `storage_file_variant` 已随能力下线删除，升级脚本见
`docs/sql/unreleased/{mysql,postgresql}/08-drop-storage-file-variant.sql`。
