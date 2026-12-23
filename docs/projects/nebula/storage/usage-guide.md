# Nebula Storage 使用方式

## 1. 接入方式总览

`nebula-storage` 支持两种主要接入方式：

- 单体模式：业务应用直接引入 `nebula-storage-local`
- 微服务模式：独立部署 `nebula-storage-service`，业务应用引入 `nebula-storage-remote`

无论哪种方式，业务代码最好都面向 `IStorageService` 及其 command/query/dto 契约编程。

---

## 2. 单体应用接入

### 2.1 Maven 依赖

```xml
<dependency>
    <groupId>com.cludix</groupId>
    <artifactId>nebula-storage-local</artifactId>
</dependency>
```

### 2.2 适合场景

适用于：

- 单体后台系统
- 已经使用 `nebula-app-starter` 的场景
- 文件存储能力直接随主应用一起运行

### 2.3 运行方式

此时：

- `StorageController` 直接对外提供接口
- `IStorageService` 由 `StorageServiceImpl` 本地实现
- temp 区与 formal 区都在当前应用中处理

---

## 3. 独立存储服务接入

### 3.1 启动独立服务

```bash
mvn spring-boot:run -pl nebula-storage/nebula-storage-service
```

### 3.2 当前服务配置

从 `nebula-storage-service/src/main/resources/application.yml` 可确认：

- 默认端口：`17783`
- `nebula.storage.mode=local`

即独立服务本身暴露的是本地实现接口，对外作为 storage provider 服务运行。

### 3.3 消费方依赖

业务服务作为消费者时，应引入：

```xml
<dependency>
    <groupId>com.cludix</groupId>
    <artifactId>nebula-storage-remote</artifactId>
</dependency>
```

### 3.4 remote 配置示例

```yaml
nebula:
  storage:
    mode: remote
    remote:
      service-name: nebula-storage-service
      service-url: http://localhost:17783
```

### 3.5 适合场景

适用于：

- 多个业务服务共用一套附件中心
- 文件上传下载能力需要集中治理
- 希望对象存储配置与附件逻辑统一收口

---

## 4. 配置说明

## 4.1 基础示例

```yaml
nebula:
  storage:
    mode: local
    temp-dir: /data/nebula/storage/temp
    signed-download:
      enabled: true
      secret: change-me-storage-signed-secret
      default-expire-seconds: 300
      max-expire-seconds: 1800
      default-max-download-count: 3
      max-download-count-limit: 10
    content:
      type: minio
      filesystem:
        base-dir: /data/nebula/storage/content
      minio:
        endpoint: http://127.0.0.1:9000
        access-key: minioadmin
        secret-key: minioadmin
        bucket: nebula-storage
        create-bucket-if-missing: true
        direct-download-enabled: false
        direct-download-expire-seconds: 300
```

### 4.2 `temp-dir`

作用：

- 存普通上传临时文件
- 存分片文件
- 存分片合并结果

注意：

- temp 区固定走文件系统目录
- bind 成功后会通过事件和定时任务清理
- 不适合当长期存储区使用

### 4.3 `content.type`

可选值：

- `filesystem`
- `db`
- `minio`
- `aliyun-oss`
- `tencent-cos`

它决定的是**正式文件内容区**如何保存，而不是业务元数据表落在哪里。

### 4.4 `signed-download`

关键参数：

- `enabled`
- `secret`
- `default-expire-seconds`
- `max-expire-seconds`
- `default-max-download-count`
- `max-download-count-limit`

建议：

- `secret` 使用独立高强度随机值
- 不要把有效期设置过长
- 对对外分享场景可以增加下载次数限制

---

## 5. 业务侧如何使用

上传只产生临时任务。正式文件只在业务保存时产生：后端调用 `IStorageService#applyFileChanges`，在同一个事务里把新的临时文件转正，并删除这次不再使用的正式文件。

公共绑定端点 `POST /api/storage/upload-tasks/{taskId}/bind` 已删除。前端不要在上传成功后单独绑定；业务 Service 在保存流程里调用 `applyFileChanges`。remote 模式由 `nebula-storage-remote` 转发到签名保护的内部接口。

两种保存方式：

| 方式 | 调用 | 关系存在哪里 | 适合 |
| --- | --- | --- | --- |
| 业务主体归属 | `applyFileChanges(sourceEntity, sourceId, additions, removedFileIds)` | `storage_file` 的 `sourceEntity` / `sourceId` / `sourceType` | 客户、知识库、合同等多附件 |
| 业务表保存 fileId | `applyFileChanges(additions, removedFileIds)` | 业务表自己的字段 | 头像、封面等业务字段直接引用文件 |

`sourceId` 是客户、知识库、合同这类业务主体的 ID，由后端从已保存的业务记录取得，不从当前用户或当前租户推导，也不接受前端传入。租户隔离仍由租户上下文处理。

### 5.1 前端组件

普通附件和图片使用 `web/src/components/ne-upload`：

| 组件 | 场景 |
| --- | --- |
| `NeUpload` | 合同、文档、压缩包等普通附件 |
| `NeImageUpload` | 头像、Logo、封面、图片列表的上传与删除 |
| `NeImage` | 只读展示已有图片（头像、Logo、详情图、图集）：只接收 `string \| string[]` 地址，不需要构造 `NeUploadFile` 的 uid/name/status |

展示已有图片用 `NeImage`，需要上传 / 替换 / 删除时用 `NeImageUpload`；两者共用同一套存储地址解析与失败兜底（外部地址直接渲染，受保护的下载地址按需换成 blob）。

组件只把文件传到临时区。页面保存时提交新文件的 `taskId` 和待删除的正式 `fileId`，不提交文件字节，也不提交 `sourceId`。

#### 常用 props

| Prop | 作用 |
| --- | --- |
| `value` / `onChange` | 受控文件列表；`onChange` 最多返回 `maxCount` 个文件 |
| `defaultValue` | 非受控初始列表；设置了 `value` 时忽略 |
| `maxCount` | 最多显示的文件数，默认 `1` |
| `replaceable` | `maxCount={1}` 时仍保留上传按钮，新文件替换旧文件 |
| `accept` | 浏览器文件选择过滤；`NeImageUpload` 默认 `image/*` |
| `disabled` | 禁用上传和删除 |
| `sourceEntity` / `sourceId` | 按业务主体回显已有正式文件 |
| `sourceType` | 只回显指定资源位；留空时回显该主体下全部文件 |
| `downloadLocations` | 业务接口已经返回下载位置时直接回显，优先级高于归属查询 |
| `refreshToken` | 改变后重新解析下载位置；保存成功后用来刷新已转正的文件 |
| `removalMode` | `deferred` 只记录待删除 `fileId`；`immediate`（默认）会调用 `deleteFile` |
| `onRemovalChange` | `deferred` 模式下返回待删除的正式 `fileId` |
| `uploadRequest` | 实际调用 `/api/storage/upload` 或分片上传，返回 `UploadTaskDetailResp` |
| `onUploadSuccess` | 上传成功后取得 `taskId`、文件名、大小、哈希和 MIME |
| `onBackfillComplete` | 回显查询结束后回调；失败时 `success=false` |
| `deleteFile` | 仅 `immediate` 删除已有正式文件时调用 |
| `onRemove` / `onUploadError` / `onLimitExceeded` | 删除、上传失败、超出数量的回调 |
| `shape` / `thumbnailSize` / `thumbnailHeight` / `placeholder` / `preview` | 仅 `NeImageUpload`：形状、尺寸、占位和点击预览 |

`NeUploadFile` 里需要提交的是：

- 新文件：`taskId`（还没有 `fileId`）
- 已有正式文件：`fileId`
- `originFileObj`、文件名、大小、哈希只在页面使用，不发给业务保存接口

#### 单文件

```tsx
const [files, setFiles] = useState<NeUploadFile[]>([]);
const [removedFileIds, setRemovedFileIds] = useState<string[]>([]);

<NeImageUpload
  maxCount={1}
  replaceable
  shape="circle"
  sourceEntity="user-profile"
  sourceId={userId}
  sourceType="avatar"
  removalMode="deferred"
  value={files}
  onChange={setFiles}
  onRemovalChange={setRemovedFileIds}
  uploadRequest={(file) => storageService.uploadSimpleFile(file)}
/>
```

保存请求：

```ts
await updateProfile({
  additions: files
    .filter((file) => file.taskId && !file.fileId)
    .map((file) => ({ taskId: file.taskId, sourceType: "avatar" })),
  removedFileIds,
});
```

#### 多文件

```tsx
<NeUpload
  maxCount={20}
  sourceEntity="knowledge-base"
  sourceId={knowledgeBaseId}
  sourceType="document"
  removalMode="deferred"
  onChange={setFiles}
  onRemovalChange={setRemovedFileIds}
  uploadRequest={(file) => storageService.uploadSimpleFile(file)}
/>
```

```ts
await saveKnowledgeBase({
  additions: files
    .filter((file) => file.taskId && !file.fileId)
    .map((file) => ({ taskId: file.taskId, sourceType: "document" })),
  removedFileIds,
});
```

个人资料和企业品牌仍使用既有的 `uploadTaskIds`：头像是 `{"avatar":["<taskId>"]}`，企业资料是 `logo` / `favicon` / `login-background`。这两个接口由 `ProfileAssetBinder` 校验资源位后，再调用带归属的 `applyFileChanges`。新业务不要再复制这套 Map，直接提交 `additions` 和 `removedFileIds`。

### 5.2 上传和分片

普通附件：

1. 前端选择文件。
2. 调用 `POST /api/storage/upload`。
3. 响应直接是 `UploadTaskDetailDto`，页面保存 `task.id`。
4. 业务保存时只提交 `taskId` 和 `removedFileIds`。

大文件：

1. `POST /api/storage/upload-tasks` 创建任务。
2. `PUT /api/storage/upload-tasks/{taskId}/parts/{partNo}` 上传分片。
3. `POST /api/storage/upload-tasks/{taskId}/complete` 合并并补齐 MIME。
4. 保存时同样只提交这个 `taskId`。

没有上传前按哈希跳过传输的接口。相同内容只在转正时复用已有正式存储位置，调用方仍要先把字节传到临时区。

### 5.3 后端接收和保存

业务请求只接收文件变更：

```java
public class FileChangesReq {
    private List<StorageFileAddition> additions;
    private List<String> removedFileIds;
}
```

`StorageFileAddition` 只有 `taskId` 和 `sourceType`。Controller 原样交给业务 Service；`sourceEntity` 和 `sourceId` 由 Service 从当前业务记录确定。

保存到业务主体：

```java
@Transactional(rollbackFor = Exception.class)
public void update(String customerId, UpdateCustomerCommand command) {
    Customer customer = requireCustomer(customerId);
    storageService.applyFileChanges(
            "customer",
            customer.getId(),
            command.getAdditions(),
            command.getRemovedFileIds());
    customer.setName(command.getName());
    customerDao.updateById(customer);
}
```

这个重载会：

- 把新增临时任务转成正式文件，并写入 `sourceEntity`、`sourceId` 和每项自己的 `sourceType`；
- 删除 `removedFileIds` 中的正式文件；
- 新增和删除在同一个事务内提交或回滚；
- 拒绝不属于本次 `sourceEntity/sourceId` 的待删除文件。

只新增时 `removedFileIds` 传空列表；只删除时 `additions` 传空列表。一次最多 10 个新增、50 个删除。

业务表自己保存 `fileId`：

```java
StorageFileChangeResult result = storageService.applyFileChanges(
        command.getAdditions(),
        command.getRemovedFileIds());
String fileId = result.getAdditions().get(0).getFileId();
user.setAvatarFileId(fileId);
userDao.updateById(user);
```

这个重载不写业务归属。调用前必须确认 `removedFileIds` 属于当前业务记录。业务表保存返回的 `fileId`，不保存 `taskId`。

`StorageFileChangeResult.additions` 按请求顺序返回 `taskId`、`fileId`、`sourceType`、下载地址和正式文件详情；`removals` 按请求顺序返回每个 `fileId` 的释放结果。页面后续展示优先使用下面的查询方法。

### 5.4 获取文件信息和内容

```java
// 一个正式文件
StorageFileDetailDto file = storageService.getStorageFile(fileId);

// 多个正式文件，key 为 fileId；不存在的 ID 不出现
Map<String, StorageFileDetailDto> files = storageService.listStorageFilesByIds(fileIds);

// 一个业务主体下全部资源位
List<StorageFileDetailDto> all = storageService.listStorageFiles("customer", customerId);

// 一个业务主体下指定资源位
List<StorageFileDetailDto> documents = storageService.listStorageFiles(
        "knowledge-base", knowledgeBaseId, "document");

// 正式文件内容；使用完毕后必须关闭
try (InputStream content = storageService.openFileContent(fileId)) {
    // 读取内容
}

// 临时任务信息与内容；内容流同样由调用方关闭
UploadTaskDetailDto task = storageService.getUploadTask(taskId);
Map<String, UploadTaskDetailDto> tasks = storageService.listUploadTasksByIds(taskIds);
try (InputStream temp = storageService.openUploadTaskContent(taskId)) {
    // 读取临时内容
}
```

对应的查询接口：

| 接口 | 作用 |
| --- | --- |
| `GET /api/storage/files/{fileId}` | 一个正式文件的完整信息 |
| `POST /api/storage/files/by-ids` | 按 `fileId` 批量查询，返回 Map |
| `POST /api/storage/files/list-by-source` | 按 `sourceEntity`、`sourceId`、可选 `sourceType` 查询 |
| `GET /api/storage/upload-tasks/{taskId}` | 一个临时任务 |
| `POST /api/storage/upload-tasks/by-ids` | 按 `taskId` 批量查询，返回 Map |

`openFileContent` 和 `openUploadTaskContent` 是给业务 Service 在服务端读取字节的方法，不是给浏览器直接调用的下载接口。浏览器下载和预览走下一节的下载位置。

### 5.5 平台内部下载

推荐先解析下载位置，再按返回的 `mode` 取文件：

1. `GET /api/storage/download-location?fileId=...`（可带 `filename`）
2. `mode=DIRECT`：把 `url` 当作裸 URL 直接取文件，不附加 `Authorization`
3. `mode=PROXY`：`GET /api/storage/download?fileId=...`，带 `Authorization`。返回的 `url` 是**同源相对路径**
   （形如 `/api/storage/download?fileId=file-1`，不含 scheme / host / port），调用方按自身 origin
   请求即可；服务端刻意不猜客户端看到的 host 与协议，因此在网关、反向代理、remote 模式下都成立。

也可以跳过第 1 步直接调用 `/api/storage/download`——服务端代理路径始终可用；`download-location` 只是让客户端在对象存储开启直连时少走一趟应用带宽。

接口**恒返回数组**。要一次拿到某个业务单据下的全部附件，改用业务归属定位，省掉「先 list-by-source 再逐个解析」：

```text
GET /api/storage/download-location?sourceEntity=deliveryOrder&sourceId=1870000000000000001&sourceType=signPhoto
```

响应每项带 `fileId` / `fileName` / `fileMimeType` / `fileSize` / `mode` / `url`，列表页可直接遍历渲染。`fileId` 与 `sourceEntity`+`sourceId` 二选一，都不给报 `DOWNLOAD_LOCATION_PARAM_INVALID`（`storage.24027`）。

适用场景：

- 已登录后台用户下载
- 平台前端自己下载
- 移动端图片预览（直连时用直链、否则走 blob）
- 业务单据的全部附件/签名照片一次性取下载位置

> **注意**：`filesystem` / `db` 后端恒返回 `PROXY`；对象存储的直连开关默认关闭。预览场景**不要传 `filename`**，否则语义会从 `inline` 变成 `attachment`；按业务归属批量解析本身即按预览语义处理，传了也会被忽略。

### 5.6 对外分享下载

推荐做法：

1. 用户点击“生成分享链接”
2. 调用 `POST /api/storage/generate-signed-url`
3. 后端先校验原始下载权限
4. 返回短时有效 `url`
5. 将 URL 分享给第三方

不建议：

- 在普通附件列表里批量预生成签名地址
- 把签名下载当成平台内部下载主链路
- 生成长期不失效的公开链接

---

## 6. 业务系统如何扩展权限

`nebula-storage` 当前提供了扩展点：

- `StoragePermissionChecker`

默认实现 `DefaultStoragePermissionChecker` 会直接放行，因此如果业务系统需要更精细的下载权限，应自行实现 Bean 覆盖。

示意：

```java
@Component
public class ContractStoragePermissionChecker implements StoragePermissionChecker {

    @Override
    public boolean canDownload(UserContextDto currentUser, StorageFileDetailDto fileDetail) {
        if (!"contract".equals(fileDetail.getSourceEntity())) {
            return true;
        }
        return hasContractReadPermission(currentUser, fileDetail.getSourceId());
    }

    private boolean hasContractReadPermission(UserContextDto currentUser, String contractId) {
        // 这里接业务权限逻辑
        return true;
    }
}
```

这样可以按：

- 业务单据可见范围
- 组织权限
- 租户范围
- 上传人归属
- 角色授权

进行下载控制。

---

## 7. provider 选型建议

### 7.1 filesystem

建议用于：

- 本地开发
- 单机测试
- 小规模环境

优点：

- 简单直接
- 无额外依赖

缺点：

- 不适合多节点共享
- 容灾能力弱

### 7.2 db

建议用于：

- 不方便接对象存储的环境
- 文件量不大、集中数据库治理的场景

优点：

- 运维简单
- 统一落数据库

缺点：

- 数据库压力更大
- 大文件场景不够友好

### 7.3 minio

建议用于：

- 生产环境
- 多节点部署
- 较大附件规模

优点：

- 更适合正式文件内容存储
- 可扩展性更好

---

## 8. 前端接入建议

### 8.1 上传侧

组件、props、保存请求和两种后端保存方式见第 5 节。这里只保留回显优先级：

| 优先级 | 入参 | 行为 |
| --- | --- | --- |
| 1 | `downloadLocations` | 直接作为初始列表，不再请求；元素与 `download-location` 响应同构 |
| 2 | `sourceEntity` + `sourceId`（+ `sourceType`） | 组件调用 `GET /api/storage/download-location` 回显 |

单值资源位可以传 `downloadLocations: [{ url: profile.avatar }]`，保存成功后改变 `refreshToken` 重新装载。多附件只传归属三元组，组件按服务端 `create_time DESC` 的结果展示，并用 `maxCount` 截断。两者同时存在时以 `downloadLocations` 为准。

`uploadRequest` 注入实际上传（超过分片阈值时由调用方切片）。组件不调用 `applyFileChanges`。

### 8.2 下载侧

建议区分两类按钮：

1. **下载附件**
   - 先调 `/api/storage/download-location` 解析位置：`DIRECT` 用返回的裸 URL，`PROXY` 走 `/api/storage/download`
   - 直链带有效期（默认 300 秒），页面长期停留时图片可能失效；组件在 `<img>` 加载失败时会用 `fileId` 重新解析一次

2. **复制分享链接**
   - 先调用 `/api/storage/generate-signed-url`
   - 再复制返回的 `data.url`

这样用户心智更清晰，也更符合 storage 模块设计边界。

---

## 9. 常见落地建议

### 9.1 业务表如何关联文件

多附件优先使用带 `sourceEntity/sourceId` 的 `applyFileChanges`，不必在业务表再存一份 `fileId`。业务字段本身就是一个文件引用时，使用不写归属的重载，业务表只保存返回的 `fileId`。

不要保存 `taskId`。临时任务会过期清理，不能作为长期关联。

### 9.2 调用时机

`applyFileChanges` 放在业务保存事务里，并且要先拿到业务主键：

- 更新已有记录时，用这条记录的 ID 作为 `sourceId`；
- 新建记录时，先保存业务主表拿到 ID，再在同一事务里调用；
- 表单打开、上传成功、还不知道业务主体时都不调用。

### 9.3 删除策略

用户在组件里删除已有文件时使用 `removalMode="deferred"`。页面把 `onRemovalChange` 的 `fileId` 放到 `removedFileIds`，和新增一起交给 `applyFileChanges`。这样删除和新增要么一起成功，要么一起回滚。

内容删除按引用计数延后处理。业务保存接口不要再单独调用 `DELETE /api/storage/files/{fileId}`。

---

## 10. 小结

- 上传和分片都只返回临时任务。
- 业务保存时调用一次 `applyFileChanges`，同时完成新增转正和旧文件删除。
- 多附件把关系写入 `sourceEntity/sourceId/sourceType`；单字段引用则保存返回的 `fileId`。
- 查询用 `getStorageFile`、`listStorageFilesByIds` 或 `listStorageFiles`；服务端读取字节用 `openFileContent` / `openUploadTaskContent`，并关闭流。
- 浏览器下载先解析下载位置；外部分享用签名下载。
- 下载权限通过 `StoragePermissionChecker` 按业务归属补强。
