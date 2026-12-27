# 存储下载策略重构需求

> 状态：用户已确认，作为实现依据。
> 工作分支：`storage-download-strategy`（从本地 `master` 创建的独立 worktree）。
> 目标：将下载路径从对象存储 provider 的布尔开关中抽离，统一支持服务端代理、对象存储直链和 CDN 下载。

## 1. 背景与现状

当前正式内容后端由 `storage.backend.type` 选择，可为 `filesystem`、`db`、`minio`、`aliyun-oss`、`tencent-cos`。下载位置解析目前只有 `PROXY` 和 `DIRECT` 两种结果：

- `PROXY`：返回 `/api/storage/download` 相对路径，由应用服务读取正式内容并转发给客户端。
- `DIRECT`：对象存储 provider 使用对应厂商 SDK 签发原生预签名 URL，客户端直接访问存储服务。

直链策略目前分散在对象存储配置中：

- 启动配置：`nebula.storage.content.<provider>.direct-download-enabled`、`direct-download-expire-seconds`。通用字段定义在 `ObjectStorageProperties`，供 MinIO、阿里云 OSS、腾讯云 COS 继承。
- 在线配置：`storage.backend.direct-download-enabled`、`storage.backend.direct-download-expire-seconds`。在线配置作为存储后端设置的一部分，经 provider 传入。
- `StorageSettingsServiceImpl` 将这两个字段绑定到 backend 设置 DTO 和存储配置 UI。

因此，当前 `DIRECT` 实际表示“对象存储原生预签名直链”，并非任意直链，也不包含 CDN。腾讯云 COS 预签名 URL 不能只替换 host 为 CDN 域名后使用；CDN URL 鉴权需要使用 CDN 厂商自己的规则。

## 2. 目标

1. 通过一个统一的下载策略选择 `proxy`、`direct` 或 `cdn`，与正式内容后端解耦。
2. `direct` 继续使用当前正式内容后端的原生预签名能力。
3. `cdn` 使用独立 CDN provider 适配器，支持配置 CDN 访问域名和该 CDN 厂商的 URL 鉴权策略。
4. 存储 provider 配置只负责存储连接、桶和凭据，不再包含下载直链策略。
5. 上传路径不随下载模式改变；上传仍由应用服务中转到临时区，业务绑定后转正式后端。
6. 保持现有下载位置接口对调用方的使用方式，并通过明确模式值告知客户端返回地址如何使用。
7. 保持业务权限校验、分享下载安全约束和多租户配置隔离。

## 3. 非目标

本次不包含以下工作，除非确认时另行扩展：

- 不自动创建或配置腾讯云/阿里云控制台中的 CDN 域名、DNS、证书、缓存规则、回源规则或 COS/OSS 私有桶授权；这类云侧资源由部署运维预先配置。
- 不把 CDN 当作正式存储后端；对象元数据、正式对象键、上传、删除、迁移仍由现有存储后端负责。
- 不让浏览器上传到 CDN 或对象存储；上传仍经应用服务器中转。
- 不将 `download-signed` 的次数限制从服务端迁移到 CDN；分享下载继续经过服务端代理和现有校验链路。
- 不承诺 CDN URL 签名可即时撤销。签发后的 URL 在有效期内可能被持有者继续使用。
- 不做 CDN 缓存预热、主动刷新、批量失效和 CDN 日志拉取，除非另行提出需求。

## 4. 术语和模式语义

配置值建议使用小写 `proxy`、`direct`、`cdn`；响应 `mode` 延续现有大写枚举风格，建议使用 `PROXY`、`DIRECT`、`CDN`。

### 4.1 `proxy`

- 服务端校验当前用户的文件访问权限。
- 返回同源相对 `/api/storage/download` URL；调用方使用应用登录态请求并按当前客户端接口行为消费文件流。
- 文件字节经过应用服务。
- 适用于所有正式内容后端，是缺省模式。

### 4.2 `direct`

- 服务端校验当前用户权限。
- 当前正式内容后端通过其 provider 生成原生、短时预签名下载 URL。
- 客户端把返回 URL 当作裸 URL 使用，不附加 Nebula `Authorization`。
- 此 URL 指向对象存储 provider 的 endpoint，不指向 CDN。
- 当前正式后端不支持或配置不满足客户端可达性时，配置更新应失败/下载定位应明确报错，不得静默改走 `proxy` 或误返回 `CDN`。
- 是否允许 `filesystem`/`db` 使用此模式：不允许；必须通过配置能力校验。

### 4.3 `cdn`

- 服务端校验当前用户权限。
- 下载定位由 CDN adapter 生成客户端可用的 CDN URL；如果配置签名，URL 包含该厂商 CDN URL 鉴权信息。
- 客户端直接向 CDN 下载；对象内容在 CDN 命中时由边缘缓存返回，未命中时由 CDN 按云侧配置回源至正式对象存储。
- CDN host 必须是独立配置，不能复用对象存储 `endpoint`。
- CDN URL 签名不是 COS/OSS 原生对象预签名；不能替换 host 或复用另一厂商的签名算法。
- CDN 未配置、provider 不匹配或鉴权参数不完整时，配置更新应失败，不得静默回退至 `direct`/`proxy`。

## 5. 配置归属和生效原则

### 5.1 继续遵循当前两层配置模型

下载配置遵循与存储配置相同的“平台启动配置兜底 + 租户在线配置覆盖”原则：

- 启动配置在 `application.yml`，作为平台级默认/兜底配置。
- 在线配置在 `sys_param` 平台行设默认值、租户行可单独覆盖；沿用参数中心既有“租户值 → 平台值 → 代码默认”的解析语义。
- 当前无租户上下文时只读取平台配置，不得读取任何租户值。
- 租户覆盖涉及 CDN 密钥时严格按租户隔离；不得让一个租户的密钥或 CDN host 影响另一租户。
- 租户任一下载字段缺失时，应落到平台同一字段，而不是要求租户每次重填所有 CDN 设置。

存储 backend 继续使用既有的 application/tenant 后端选择规则；下载配置的单项继承独立于“backend.type 是否选择 application”。

### 5.2 CDN 是分厂商 adapter，不是存储 backend

建议单独建立 CDN provider/adapters，至少区分：

- 腾讯云 CDN
- 阿里云 CDN

每个 adapter 负责其域名 URL 组装、路径编码、鉴权 URL 生成、过期时间语义和签名参数规则。公共策略只负责调用统一的“为正式对象生成下载位置”能力。不同 CDN provider 的差异不应散落到 `StorageServiceImpl` 中，也不应把所有厂商特有参数做成无差别的全局配置。

**v1 鉴权范围已确认：**腾讯 CDN Type A 与阿里云 CDN Type A；其他官方类型不在 v1 范围。设置面仅需承载 provider、`none`/`url-sign`、base URL、密钥和 URL 有效期，避免目前没有要求的 Type B/C/D/F 选项与额外配置复杂度。

**v1 实施范围已确认：**同时实现腾讯云 CDN 和阿里云 CDN adapter。两者分别遵循各自官方 URL 鉴权规范；不得假设算法、参数或缓存规则相同。只有实现并通过各自算法、路径编码、有效期和错误配置测试的 provider 才加入已安装列表。

### 5.3 CDN 云侧配置和应用侧配置是不同责任

应用侧需要知道客户端应该访问哪个 CDN 域名，以及如何生成 CDN URL（如启用了 URL 鉴权）。云侧仍需独立配置：

- CDN 域名和证书；
- CDN 源站映射到对象存储；
- 私有 COS/OSS 的 CDN 回源授权；
- CDN URL 鉴权模式、鉴权密钥以及鉴权范围；
- 缓存键、缓存 TTL、回源参数处理、文件更新后的刷新/版本策略。

应用配置成功不等于云侧配置已验证。需求实现需提供文档化的接入检查清单；除非明确接入云厂商管理 API，不承诺自动验证云侧状态。

## 6. 配置项需求

以下为建议命名，最终键名可在确认后按仓库规范调整。配置页、启动配置和在线参数应保持一致语义。

### 6.1 存储 backend 配置保留项

保留以下现有项：

| 配置 | 保留原因 |
|---|---|
| `storage.backend.type` | 正式内容后端选择 |
| `storage.backend.filesystem.base-dir` | 文件系统后端连接/目录 |
| `storage.backend.endpoint` | 对象存储服务 endpoint，不是 CDN 域名 |
| `storage.backend.region` | COS 等对象存储地域 |
| `storage.backend.bucket` | 正式对象存储桶 |
| `storage.backend.access-key` / `secret-key` | 对象存储凭据，按现有加密/脱敏规则 |
| `storage.backend.create-bucket-if-missing` | 存储桶初始化策略 |

### 6.2 从 backend/provider 配置移除的旧项

移除对象存储 provider 的下载策略字段：

```text
nebula.storage.content.minio.direct-download-enabled
nebula.storage.content.minio.direct-download-expire-seconds
nebula.storage.content.aliyun-oss.direct-download-enabled
nebula.storage.content.aliyun-oss.direct-download-expire-seconds
nebula.storage.content.tencent-cos.direct-download-enabled
nebula.storage.content.tencent-cos.direct-download-expire-seconds

storage.backend.direct-download-enabled
storage.backend.direct-download-expire-seconds
```

对应地，`ObjectStorageProperties`、`StorageBackendSettings`、backend DTO、update command、provider 配置映射、配置 UI 和文档不再暴露/依赖这些策略字段。对象存储 provider 仍保留“支持签发预签名 URL”的能力接口，但不再自行决定是否走直链。

### 6.3 新增统一下载策略项

| 建议配置键 | 类型/示例 | 适用条件 | 说明 |
|---|---|---|---|
| `storage.download.mode` | `proxy` / `direct` / `cdn` | 所有模式 | 下载路径总策略，缺省 `proxy` |
| `storage.download.direct.expire-seconds` | 正整数，如 `300` | `direct` | 存储原生预签名有效期；沿用各对象存储 SDK 约束并明确最大值，不能因旧实现上限而未经核实强加同一上限给所有 provider |
| `storage.download.cdn.provider` | `tencent` / `aliyun` | `cdn` | CDN URL 生成 adapter 的厂商 |
| `storage.download.cdn.base-url` | `https://cdn.example.com` | `cdn` | 面向客户端的 HTTPS CDN 根域名；应用拼接对象路径前需校验 URI，禁止 query/fragment/userinfo 和不受支持路径前缀 |
| `storage.download.cdn.auth-mode` | `none` / `url-sign` | `cdn` | CDN 用户访问鉴权方式；`none` 是可公开访问的稳定 CDN 地址，`url-sign` 是厂商 URL 鉴权 |
| `storage.download.cdn.auth-type` | 厂商特有值 | `cdn` 且 `url-sign` | 仅由对应厂商 adapter 解释，例如腾讯云的官方鉴权类型；阿里云类型按其官方规则定义，不共用未证实的枚举 |
| `storage.download.cdn.secret` | secret | `cdn` 且 `url-sign` | 应用签名用密钥；只写不读、加密保存、错误消息和日志不回显 |
| `storage.download.cdn.expire-seconds` | 正整数，如 `300` | `cdn` 且 `url-sign` | CDN URL 鉴权有效期，遵循该 CDN 厂商约束 |

CDN `base-url`、provider、auth-mode、auth-type、有效期和密钥均遵循平台配置兜底、租户可覆盖的原则。平台部署可配置默认 CDN；租户可以配置自己的 CDN 域名与鉴权。密钥按来源分别安全存储并脱敏，只使用当前租户的有效配置。

### 6.4 在线设置页/API

存储设置接口需单独展现：

1. 当前下载策略及其有效来源（application/tenant）；
2. direct 的有效期；
3. CDN provider、CDN 域名、auth-mode、auth-type、签名有效期；
4. CDN secret 是否已配置（布尔状态），绝不返回明文；
5. 已安装的对象存储 backend 列表和已安装的 CDN provider 列表；
6. 当前配置是否可用于选择的 mode，并提供明确校验错误。

更新接口保持字段可选修改语义：`null` 保持、非空覆盖；凭据字段继续采用现有的 null 保持/空串清除/非空覆盖语义。配置页只在相关模式下展示相应字段。

## 7. 模式组合与校验

| 下载模式 | 应用侧校验 | 结果 |
|---|---|---|
| `proxy` | 存储后端配置本身满足现有要求 | 返回同源代理地址 |
| `direct` | 当前存储 provider 支持预签名，且本地必需参数有效 | 返回对象存储原生预签名 URL；不支持时明确失败 |
| `cdn` | CDN provider 已安装，base URL 合法；`url-sign` 时所选算法必需参数有效 | 返回无签名或厂商签名 CDN URL |

应用不维护 CDN 与 backend 的兼容矩阵，不验证 CDN 是否能访问选定源站，也不探测任何云端连通性。用户负责创建 CDN、配置源站和权限；应用只对本地必需项、URI 格式及所选厂商签名参数做校验。

## 8. 下载位置与权限行为

### 8.1 下载位置接口

保留现有 `GET /api/storage/download-location`、按 source 批量解析及按 ID 批量解析的接口形态。返回 `mode` 允许增加 `CDN`；原 `DIRECT` 继续表示对象存储预签名，避免将其含义悄悄重定义为 CDN。

| 响应 mode | `url` 指向 | 客户端行为 |
|---|---|---|
| `PROXY` | Nebula 同源下载路径 | 携带登录态调用下载接口 |
| `DIRECT` | 存储 provider 原生预签名 URL | 裸 URL 访问，不附加 Nebula Authorization |
| `CDN` | CDN provider 生成的 CDN URL | 裸 URL 访问，不附加 Nebula Authorization |

`expiresAtEpochSecond` 对 `DIRECT` 始终有值；对 CDN `url-sign` 有值；对 `CDN` + `none` 不设短时 URL 过期值（除非 CDN 厂商提供且确实启用了有效期）。

### 8.2 权限校验

- 三种模式在解析下载位置时均调用现有文件权限检查。
- `PROXY` 下载请求本身也继续做权限检查。
- `DIRECT`/`CDN` 的权限校验发生在签发/解析 URL 时。签发后至 URL 失效期间，存储/CDN 不会回调 Nebula 重新校验业务用户权限。
- CDN `auth-mode=none` 的 URL 可被转发给任何持有者；它不提供用户级访问隔离。
- CDN `url-sign` 限制持有有效 URL 的访问，但不是绑定 Nebula session 的逐请求鉴权。

### 8.3 预览/附件下载响应头

现有 `filename` 可指定 attachment 文件名，空值语义为 inline 预览（并受 MIME 类型允许规则限制）。direct 继续使用对象存储 provider 的响应头覆盖能力。

CDN 模式限制为使用正式存储文件名和对象元数据，不接受调用方传入的自定义 `filename` 覆盖。如果下载位置请求显式传入 `filename` 且当前模式是 CDN，则以明确的参数/模式不兼容业务错误拒绝，不静默忽略。CDN URL 的 `Content-Disposition` 由正式对象元数据或 CDN 源站固定响应决定，保证同一对象的共享缓存语义稳定。预览与 attachment 的 CDN 呈现差异不由单次 URL 的任意响应头覆盖；测试应覆盖此约束。

不得假设不同鉴权 query/响应头自动与缓存兼容；必须有 CDN provider 级测试和云侧配置说明。

## 9. CDN 缓存和安全要求

1. 私有 COS/OSS 桶与 CDN URL 鉴权是两个独立安全面：私有桶回源授权解决 CDN→存储；URL 鉴权解决客户端→CDN。
2. 对私密附件，默认建议 CDN `auth-mode=url-sign`；`none` 仅由有权限的配置者显式选择，并在 UI 中警告链接持有者可访问。
3. CDN 的签名参数、有效期和 query 行为取决于具体厂商算法。实现需以各自官方规范逐类型配置，不臆造通用参数。云端缓存键和 query 转发由用户在控制台配置，本项目不校验或代管。
4. 用户需自行确认鉴权参数在 CDN 云侧正确验证；缓存参数忽略与鉴权校验属于不同设置。
5. 同一文件路径必须具有稳定对象语义。对象内容发生替换时，建议使用新的不可变对象键或文件版本路径；否则需要运维刷新 CDN 缓存，刷新不在本期功能范围。
6. 下载位置接口 `Cache-Control` 的缓存 TTL 必须短于其返回的 `DIRECT` 或签名 `CDN` URL 有效期；对于 CDN `auth-mode=none` 的稳定 URL，可按现有策略决定 private cache/no-store。
7. 所有 CDN 签名 URL、签名密钥不得进入普通应用日志、异常消息、审计请求快照或指标标签。URL 作为凭据处理。
8. CDN URL 签名密钥不得返回客户端；设置接口仅回传 `hasCdnSecret`。
9. 应对 CDN base URL 和生成路径做 host/协议校验，限制 HTTPS，并防止任意 host 注入、路径逃逸和误签其他域名。
10. CDN URL 鉴权算法、密钥长度、时间戳单位、路径编码、随机数/参数排列和边界时刻都要有单元测试；每个厂商 adapter 分开覆盖。v1 采用腾讯 CDN Type A 与阿里云 CDN Type A，各自单独实现，避免将厂商特有差异误作通用设置。

## 10. 分享下载和上传

- `/api/storage/download-signed` 继续由服务端处理时效、次数和签名校验，保持现有语义，不自动返回 CDN URL，以免绕过下载次数计数。
- 上传 API、普通上传、分片上传和临时任务绑定流程不因下载模式调整。
- `storage.backend.*` 的 direct 字段清理只涉及下载位置策略；不得改变 provider 上传能力或现有临时到正式对象搬运行为。

## 11. 旧配置删除（不做迁移）

当前产品为预览版本，已确认**不需要兼容迁移，也不保留旧字段兼容读取**。实施时直接删除：

- provider `ObjectStorageProperties` 上的直链开关与有效期字段；
- `StorageBackendSettings`、backend DTO、update command 中的对应字段；
- `storage.backend.direct-download-enabled` 和 `storage.backend.direct-download-expire-seconds` 参数键及读取/写入逻辑；
- 启动配置示例、存储设置 UI 与相关文档中的 provider 直链选项。

新默认 `storage.download.mode=proxy`，与当前默认关闭直链时的行为一致。已有预览环境中手动设置过旧参数的租户不做自动转换；升级后由管理员在新下载策略配置中显式选择 `direct` 或 `cdn`。新增配置及凭据仍遵循平台默认 + 租户覆盖和既有参数加密、脱敏规范。

## 12. 测试与验收

### 12.1 单元/模块测试

- 默认模式为 proxy，所有 backend 仍能走既有 proxy。
- direct 对象存储模式调用 provider 预签名能力，关闭旧 backend boolean 不再影响策略。
- direct 遇到 `filesystem`/`db` 或 provider 不支持时给出明确错误，不静默回退。
- 每个 CDN provider：无签名 URL 组装、签名 URL 正确性、路径/文件名编码、有效期及过期秒值、错误配置校验、密钥脱敏。
- CDN 模式不会调用对象存储 COS/OSS 预签名方法，也不会把 CDN host 注入存储 endpoint。
- `PROXY`/`DIRECT`/`CDN` 的 `expiresAtEpochSecond` 语义和返回模式正确。
- 按 fileId、source、批量 ID 解析下载位置都复用统一策略且维持权限校验。
- CDN 模式显式传入自定义 `filename` 时返回明确错误；未传 `filename` 时使用稳定对象元数据，不产生每请求不同的缓存响应头。
- signed-download 仍经过原服务端链路且次数限制有效。
- 上传普通请求、分片及 bind/promote 测试保持通过，下载策略配置不改变服务端中转上传链路。

### 12.2 配置与安全测试

- 启动配置、租户在线配置和跟随 application 的覆盖规则明确且一致。
- 更新设置时，null 保持、凭据空串清除和明文不回显语义正确。
- 旧配置字段与旧参数键已完全移除；默认下载模式为 proxy，不做自动迁移。
- 不同租户下载策略/CDN 密钥不能互相串用。
- CDN secret 和带签名 URL 不出现在日志、异常及审计快照。

### 12.3 验收条件

- 用户在配置页选择 proxy/direct/cdn，保存后在配置约定的生效时间内下载位置行为改变。
- CDN 模式返回的 URL host 是配置的 CDN 域名，且签名类型匹配选定 provider；COS/OSS 保持正式存储后端。
- 在 CDN 云侧正确配置的环境中，客户端请求 CDN URL：鉴权关闭时按 `none` 访问；鉴权开启时无效/过期签名被 CDN 拒绝，有效签名可下载；同一对象不同有效签名应依云侧缓存键规则复用内容缓存。
- 现有 proxy 下载、文件权限、分享下载和上传流程不回归。
- 通过仓库质量检查和所有相关模块测试。

## 13. 用户已确认的设计决策

1. **CDN v1 厂商范围：同时实现腾讯云和阿里云 CDN。**两者分别按各自官方 URL 鉴权规则实现与测试。
2. **CDN 配置作用域：平台配置兜底、租户可自定义。**
3. **CDN 无签名模式：允许。**配置页需提示 URL 可公开转发；生产通常建议配置 URL 鉴权。
4. **CDN 任意下载文件名：限制。**使用正式对象文件名；请求传入自定义 `filename` 时拒绝，不静默忽略。
5. **direct 模式不支持时：明确失败，不回退 proxy。**
6. **旧配置迁移：不需要。**直接移除旧配置和旧代码，不提供兼容读取或自动迁移。
7. **CDN/backend 组合校验：不添加应用侧组合验证。**用户自行创建并配置 CDN 及其源站；应用只验证本地配置的格式和必要字段，不探测云侧连通性或维护预设组合矩阵。

---

## 附：当前配置 vs 本需求拟增删配置速览

| 分类 | 当前/拟议 | 配置项 |
|---|---|---|
| 当前存储后端 | 保留 | `storage.backend.type`、`filesystem.base-dir`、`endpoint`、`region`、`bucket`、`access-key`、`secret-key`、`create-bucket-if-missing` |
| 当前上传策略 | 不变 | `storage.upload.max-file-size`、`chunk-threshold`、`chunk-size`、`allowed-extensions`、`temp-retention-days` |
| 当前下载策略旧项 | 直接删除，不迁移 | `storage.backend.direct-download-enabled`、`storage.backend.direct-download-expire-seconds` 及各对象 provider 同名启动配置 |
| 新统一策略 | 新增 | `storage.download.mode`、`storage.download.direct.expire-seconds` |
| 新 CDN 公共设置 | 新增 | `storage.download.cdn.provider`、`base-url`、`auth-mode` |
| 新 CDN 鉴权设置 | 新增（按 provider 条件启用） | `storage.download.cdn.auth-type`、`expire-seconds`、`secret` |
| 现有独立签名分享 | 不变 | `nebula.storage.signed-download.*`，仍走服务端受次数/时效控制的下载链路 |
| 现有下载响应缓存 | 继续协调 | `nebula.storage.download.location-max-age-seconds` 应小于签发 URL TTL；`preview-max-age-seconds` 用于代理响应而非 CDN 对象缓存 |
