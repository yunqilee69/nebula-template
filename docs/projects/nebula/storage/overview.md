# Nebula Storage 模块总览

## 1. 模块定位

`nebula-storage` 是 Nebula 的统一文件存储模块，负责把以下几类能力收敛到一个标准模块中：

- 普通文件上传
- 分片上传
- 上传任务完成与绑定转正
- 正式文件详情与分页查询
- 登录态鉴权下载
- 短时签名分享下载
- 文件删除
- 底层存储 provider 抽象

它的核心目标不是只提供“上传接口”，而是提供一套**业务可落地的附件生命周期管理模型**。

---

## 2. 模块结构

从 `nebula-storage/pom.xml` 和实际源码可以确认，storage 模块采用标准的 Nebula 五段式结构：

```text
nebula-storage/
├── nebula-storage-api
├── nebula-storage-core
├── nebula-storage-local
├── nebula-storage-remote
└── nebula-storage-service
```

各子模块职责如下：

- `nebula-storage-api`
  - 放服务接口、命令、查询、DTO、扩展点和错误码
- `nebula-storage-core`
  - 放核心业务实现、DAO、Entity、provider 路由、权限校验默认实现
- `nebula-storage-local`
  - 放 REST Controller，本地单体接入直接使用
- `nebula-storage-remote`
  - 放 Feign Client 与远程代理实现，供微服务消费者调用
- `nebula-storage-service`
  - 放独立服务启动入口与集成测试配置

---

## 3. 当前已确认的核心边界

根据 `README`、`StorageController`、`IStorageService` 和 `StorageServiceImpl`，当前模块边界已经比较清晰：

1. **上传采用两阶段模型**
   - 上传完成只生成临时上传任务；
   - 只有执行 bind 后才生成正式 `storage_file` 记录。

2. **普通上传与分片上传共用一套上传任务模型**
   - 小文件可以直接走 `/api/storage/upload`；
   - 分片场景先创建任务，再分片上传，再 complete，再 bind。

3. **下载位置由服务端决议**
    - 下载位置解析：`/api/storage/download-location`（`fileId` 或 `sourceEntity`+`sourceId` 二选一，恒返回数组），按统一 `proxy` / `direct` / `cdn` 策略返回位置
   - 登录态鉴权下载：`/api/storage/download`（服务端流式代理）
   - 分享链接下载：`/api/storage/download-signed`（恒经服务端代理，以强制次数与时效）

4. **正式文件内容存储支持多 provider**
   - `filesystem`
   - `db`
   - `minio`
   - `aliyun-oss`
   - `tencent-cos`
   （对象存储按厂商独立成模块，各用原生 SDK；取值由已安装的 provider 决定，新增厂商只加模块）
   - 在线配置里 `type=application` 表示跟随 `application.yml` 的启动配置（默认）

5. **浏览器上传统一经服务端进入临时区，再由业务绑定转正式区**
   - 普通文件和分片文件均由浏览器上传到服务端，由服务端写入临时区；
   - 业务数据保存成功后，后端绑定上传任务并将文件转入正式区；绑定成功前不会生成正式文件记录。

---

## 4. 核心数据对象

当前模块围绕四张核心表组织业务：

### 4.1 `storage_upload_task`

记录上传生命周期本身，主要承载：

- 任务类型 `task_mode`
- 文件基本信息 `file_name / file_size / file_mime_type`
- 分片统计 `chunk_count / uploaded_chunk_count`
- 临时文件标识 `temp_storage_key`
- 上传用户 `upload_user_id`
- 流程状态 `status`

> 说明：基于当前仓库中可见的 `storage-schema-h2.sql`，`storage_upload_task` 当前未直接包含 `source_entity / source_id / source_type` 或 `result_file_id` 字段；这些业务归属信息明确落在 `storage_file` 中。

### 4.2 `storage_upload_part`

用于分片上传场景，主要承载：

- 分片序号 `part_number`
- 分片哈希 `part_hash`
- 临时分片位置 `part_storage_key`
- 分片状态 `status`

### 4.3 `storage_file`

用于正式文件记录，只有 bind 成功后才生成，主要承载：

- 正式文件元数据
- 正式存储位置 `storage_provider / storage_bucket / storage_key`
- 文件归属 `source_entity / source_id / source_type`
- 上传来源 `upload_task_id / upload_user_id`

### 4.4 `storage_content`

仅在 `db` provider 场景下使用，用于在数据库中保存正式文件二进制内容。

---

## 5. 典型能力列表

当前已确认对外暴露的主要能力包括：

- 创建分片上传任务
- 整文件上传（经服务端生成临时任务）
- 上传分片
- 完成上传任务
- 绑定上传任务生成正式文件
- 查询上传任务详情
- 查询正式文件详情
- 分页查询正式文件
- 登录态下载正式文件
- 解析下载位置（按 fileId 或按业务归属批量，代理、对象存储直链或 CDN）
- 生成签名下载地址
- 按签名下载正式文件
- 删除正式文件

详细能力说明见：[业务功能](./business-capabilities.md)

---

## 6. 服务端上传与配额

浏览器统一通过服务端上传到临时区；业务保存后由后端绑定上传任务并转入正式区。此上传链路不向浏览器签发对象存储直传凭证。

- 临时上传不做租户配额校验，也不占用配额；单文件大小、分片等非配额限制仍然生效；
- 配额上限来自租户的 `storage_limit_bytes`，`0` 表示不限；`storage_quota_usage.is_limited = false` 时跳过上限校验，但仍继续记录 `used_bytes`；
- 附件绑定为正式文件（新增一条 `storage_file` 记录）时，按记录的 `file_size` 校验并累加 `used_bytes`，即使复用同一物理内容也按记录逐条计量；校验与正式文件落库在同一事务，失败整体回滚，临时任务与临时内容保留可重试；超出报 `storage.24040`；
- 正式文件释放/删除成功时按对应记录的 `file_size` 扣减 `used_bytes`；未找到或归属不符的记录不扣减；
- 历史直传遗留的 quarantine 对象不会随数据库列删除而自动清除；需先盘点并通过对应存储服务商清理。历史旧口径多计的用量可执行 `docs/sql/unreleased/{postgresql,mysql}/24-storage-quota-formal-files.sql` 按正式文件记录重算。

---

## 7. 文档阅读建议

建议按下面顺序阅读：

1. [设计与实现](./design-and-implementation.md)
   - 先理解 storage 模块为什么采用“两阶段上传 + provider 抽象”模型
2. [业务功能](./business-capabilities.md)
   - 再理解普通上传、分片上传、下载、分享下载分别解决什么问题
3. [使用方式](./usage-guide.md)
   - 最后看如何在单体、独立服务、前端侧接入
4. [建表语句](./ddl.md)
   - 如果要真正落库，再查看表结构和字段约束

---

## 8. 推荐阅读源码入口

如果你要继续深入源码，建议重点看这些文件：

- `nebula-storage/nebula-storage-local/src/main/java/com/cludix/nebula/storage/controller/StorageController.java`
- `nebula-storage/nebula-storage-api/src/main/java/com/cludix/nebula/storage/service/IStorageService.java`
- `nebula-storage/nebula-storage-core/src/main/java/com/cludix/nebula/storage/service/impl/StorageServiceImpl.java`
- `nebula-storage/nebula-storage-core/src/main/java/com/cludix/nebula/storage/support/RoutingStorageContentRepository.java`
- `nebula-storage/nebula-storage-core/src/main/java/com/cludix/nebula/storage/config/NebulaStorageProperties.java`
- `nebula-storage/nebula-storage-service/src/test/resources/db/test/storage-schema-h2.sql`
