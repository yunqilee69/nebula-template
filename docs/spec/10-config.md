# 配置规范

## 一、配置前缀命名规范

### 1.1 前缀命名规则

**统一格式**: `nebula.{模块名}` 或 `nebula.{能力名}`

| 配置类型 | 前缀格式 | 示例 |
|---|---|---|
| **业务模块核心配置** | `nebula.{模块名}` | `nebula.auth`, `nebula.storage`, `nebula.notify` |
| **业务模块 remote 配置** | `nebula.{模块名}.remote` | `nebula.auth.remote`, `nebula.storage.remote` |
| **基础设施配置** | `nebula.{能力名}` | `nebula.web`, `nebula.cache`, `nebula.mybatis` |

### 1.2 已定义的配置前缀

| 模块 | 核心配置前缀 | Remote 配置前缀 |
|---|---|---|
| `auth` | `nebula.auth` | `nebula.auth.remote` |
| `storage` | `nebula.storage` | `nebula.storage.remote` |
| `notify` | `nebula.notify` | `nebula.notify.remote` |
| `scheduler` | `nebula.scheduler` | `nebula.scheduler.remote` |
| `param` | `nebula.param` | `nebula.param.remote` |
| `dict` | `nebula.dict` | `nebula.dict.remote` |
| `frontend` | `nebula.frontend` | `nebula.frontend.remote` |
| `event` | `nebula.event` | `nebula.event.rocketmq` |
| `gateway` | `nebula.gateway` | - |

| 基础设施 | 配置前缀 |
|---|---|
| Web | `nebula.web` |
| Cache | `nebula.cache` |
| Crypto | `nebula.crypto` |
| MyBatis | `nebula.mybatis` |
| ThreadPool | `nebula.threadpool` |
| Cloud/Feign | `nebula.cloud`, `nebula.cloud.feign` |
| Architecture | `nebula.architecture` |
| Template | `nebula.template` |

### 1.3 配置层级结构

```yaml
nebula:
  architecture:          # 全局架构配置
    mode: local
  auth:                  # auth 模块配置
    mode: local
    remote:              # auth remote 子配置
      service-url: http://localhost:9900
    token:               # auth 子配置
      access-token-expire: 7200
  storage:
    mode: local
    remote:
      service-url: http://localhost:9905
  template:              # 文本/HTML 模板（事务邮件）
    locations:
      - classpath:/templates/
    text-suffix: .txt
    html-suffix: .html
    encoding: UTF-8
    cacheable: true
    validate-on-startup: true
    app-name: Nebula
```

事务邮件模板按 `locations` 顺序查找 `location + templateName + suffix`，第一个存在的资源生效；业务方把自己的目录放在 `classpath:/templates/` 之前即可覆盖内置模板。`validate-on-startup=true` 时，`AuthEmailNotifier` 和验证码发送器会在启动阶段校验模板存在且语法正确。

---

## 二、配置类设计规范

### 2.1 配置类命名

- **命名格式**: `{Module}Properties` 或 `Nebula{Module}Properties`
- **位置**: `config` 包下（core 或 remote 模块）

```
// ✅ 正确
AuthProperties, NebulaStorageProperties, NebulaWebProperties

// ❌ 错误
AuthConfig, StorageSettings, NebulaAuthConfiguration
```

### 2.2 配置类结构

```java
@Data
@ConfigurationProperties(prefix = "nebula.auth")
public class AuthProperties {

    /**
     * 认证模式：local（本地）或 remote（远程）
     */
    private String mode = "local";  // 字段直接赋默认值

    /**
     * 排除路径列表（无需认证）
     */
    private List<String> excludedPaths = new ArrayList<>();

    /**
     * Token 配置
     */
    private Token token = new Token();  // 嵌套对象 new 初始化

    @Data
    public static class Token {
        /**
         * Access Token 过期时间（秒）
         */
        private Long accessTokenExpire = 7200L;

        /**
         * Token 请求头名称
         */
        private String header = "Authorization";

        /**
         * 签名密钥
         */
        private String secretKey = "default-secret-key";
    }
}
```

### 2.3 默认值设置规范

**原则**：确保用户零配置也能正确使用。

| 类型 | 默认值设置方式 | 示例 |
|---|---|---|
| **字符串** | 字段赋值 | `private String mode = "local";` |
| **数值** | 字段赋值 | `private Long accessTokenExpire = 7200L;` |
| **布尔** | 字段赋值 | `private Boolean enableResultAdvice = true;` |
| **集合** | `new` 初始化 | `private List<String> excludedPaths = new ArrayList<>();` |
| **Map** | `new` 初始化 | `private Map<String, String> apps = new LinkedHashMap<>();` |
| **嵌套对象** | `new` 初始化 | `private Token token = new Token();` |
| **枚举** | 枚举常量赋值 | `private ArchitectureMode mode = ArchitectureMode.LOCAL;` |

```
// ✅ 正确 - 所有字段都有默认值
@Data
@ConfigurationProperties(prefix = "nebula.cache")
public class NebulaCacheProperties {
    private String type = "caffeine";
    private Integer defaultTtl = 300;
    private CaffeineConfig caffeine = new CaffeineConfig();
}

// ❌ 错误 - 字段无默认值，用户必须配置
@Data
@ConfigurationProperties(prefix = "nebula.cache")
public class NebulaCacheProperties {
    private String type;           // 无默认值，用户不配置则为 null
    private Integer defaultTtl;    // 无默认值，可能导致 NPE
}
```

### 2.4 嵌套配置规范

**规则**：嵌套配置类必须定义为 `public static class`，且字段都有默认值。

```java
@Data
@ConfigurationProperties(prefix = "nebula.storage")
public class NebulaStorageProperties {

    private String tempDir = "build/nebula-storage/temp";

    private ContentConfig content = new ContentConfig();

    private PermanentConfig permanent = new PermanentConfig();

    @Data
    public static class ContentConfig {
        private String type = "filesystem";
        private FilesystemConfig filesystem = new FilesystemConfig();
    }

    @Data
    public static class FilesystemConfig {
        private String baseDir = "build/nebula-storage/files";
    }
}
```

---

## 三、属性注册规范

### 3.1 推荐方式：Bean 方法级别注解

**适用于**：基础设施模块（base-*）、避免 Spring Boot 3 重复 Bean 问题。

```java
@AutoConfiguration
@EnableConfigurationProperties
public class NebulaCacheAutoConfiguration {

    /**
     * 注册缓存配置属性 Bean
     */
    @Bean("nebulaCacheProperties")
    @ConditionalOnMissingBean(name = "nebulaCacheProperties")
    @ConfigurationProperties(prefix = "nebula.cache")
    public NebulaCacheProperties nebulaCacheProperties() {
        return new NebulaCacheProperties();
    }

    // 使用配置属性
    @Bean
    public NebulaCacheService nebulaCacheService(NebulaCacheProperties properties) {
        return new NebulaCacheServiceImpl(properties);
    }
}
```

**优点**：
- Properties 类为纯 POJO，无 Spring 注解污染
- 避免 Spring Boot 3 环境下重复 Bean 注册
- 配合 `@ConditionalOnMissingBean` 允许业务覆盖

### 3.2 替代方式：类级别注解

**适用于**：业务模块（auth、storage 等）。

```java
// Properties 类
@Data
@ConfigurationProperties(prefix = "nebula.auth")
public class AuthProperties {
    // ...
}

// AutoConfiguration 类
@AutoConfiguration
@EnableConfigurationProperties(AuthProperties.class)
public class AuthCoreAutoConfiguration {

    @Bean
    public AuthService authService(AuthProperties properties) {
        return new AuthServiceImpl(properties);
    }
}
```

### 3.3 注册文件配置

Spring Boot 3 使用 `AutoConfiguration.imports` 文件注册：

**路径**: `META-INF/spring/org.springframework.boot.autoconfigure.AutoConfiguration.imports`

```
cn.cloudomni.nebula.auth.config.AuthCoreAutoConfiguration
cn.cloudomni.nebula.auth.config.AuthRemoteAutoConfiguration
```

---

## 四、IDE 配置提示规范

### 4.1 依赖配置

在包含 `@ConfigurationProperties` 的模块 `pom.xml` 中添加：

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-configuration-processor</artifactId>
    <optional>true</optional>  <!-- 关键：设置为 optional -->
</dependency>
```

**说明**：
- `<optional>true</optional>`：依赖不传递给下游模块
- 编译时生成 `META-INF/spring-configuration-metadata.json`
- IDEA 读取该文件提供配置提示、自动补全、悬停文档

### 4.2 配置提示效果

添加依赖后，IDEA 中：
- 输入 `nebula.` 自动提示所有可用配置项
- 悬停配置项显示文档注释
- 配置项有默认值提示
- 配置值错误时有警告提示

### 4.3 配置元数据生成

编译后生成 `target/classes/META-INF/spring-configuration-metadata.json`：

```json
{
  "groups": [
    {
      "name": "nebula.auth",
      "type": "cn.cloudomni.nebula.auth.config.AuthProperties",
      "sourceType": "cn.cloudomni.nebula.auth.config.AuthProperties"
    },
    {
      "name": "nebula.auth.token",
      "type": "cn.cloudomni.nebula.auth.config.AuthProperties.Token",
      "sourceType": "cn.cloudomni.nebula.auth.config.AuthProperties"
    }
  ],
  "properties": [
    {
      "name": "nebula.auth.mode",
      "type": "java.lang.String",
      "description": "认证模式：local（本地）或 remote（远程）",
      "defaultValue": "local"
    },
    {
      "name": "nebula.auth.token.access-token-expire",
      "type": "java.lang.Long",
      "description": "Access Token 过期时间（秒）",
      "defaultValue": 7200
    }
  ]
}
```

---

## 五、默认配置文件规范

### 5.1 默认配置位置

`backend/` 可执行模板的 `application.yml` 作为单体应用默认配置：

```yaml
# backend/src/main/resources/application.yml
nebula:
  architecture:
    mode: local

  web:
    result-advice-enable: true
    request-body-cache-limit: 1048576
    default-locale: zh-CN

  cache:
    type: caffeine
    default-ttl: 300
    caches:
      authMenuEnabledListCache:
        ttl-seconds: 60
      onlineUserPageCache:
        ttl-seconds: 15
      frontendI18nOverrideCache:
        ttl-seconds: 600

  auth:
    mode: local
    excludedPaths:
      - /api/auth/oauth2/**
      - /api/public/**

  storage:
    mode: local
    temp-dir: build/nebula-storage/temp
    content:
      type: filesystem
      filesystem:
        base-dir: build/nebula-storage/files

  event:
    mode: LOCAL
```

### 5.2 独立服务默认配置

每个 `*-service` 模块的 `application.yml` 作为独立服务默认配置：

```yaml
# nebula-auth-service/src/main/resources/application.yml
server:
  port: 9900

nebula:
  auth:
    mode: local
    token:
      access-token-expire: 7200
```

### 5.3 零配置启动原则

**目标**：用户不做任何配置，应用也能正常启动运行。

**实现方式**：
1. Properties 类所有字段设置默认值
2. `backend/` 可执行模板提供完整的默认配置文件；`nebula-app-starter` 仅聚合依赖，不提供应用级 `application.yml`
3. Starter 或业务应用在依赖层默认引入 local 模块
4. 基础设施（数据库、Redis）使用内嵌方案或开发友好默认值

```yaml
# 开发环境友好默认值示例
spring:
  datasource:
    url: jdbc:postgresql://localhost:5432/nebula  # 本地数据库（默认方言）
    username: nebula
    password: nebula
  data:
    redis:
      host: localhost
      port: 6379
```

### 5.4 对象存储后端与直连下载配置

正式内容存储后端由当前租户 `sys_param` 中的 `storage.backend.type` 选择。取值为 `application`
（**代码默认值**）或为空时表示**跟随 `application.yml` 的 `nebula.storage.content.type` 启动配置**，
此时其余 `storage.backend.*` 参数一律不参与解析；只有取具体后端类型时才走在线配置。
每个租户读取自己的参数，不存在跨租户兜底；无租户上下文（启动期）直接使用启动配置。

「跟随启动配置」必须是显式取值而不是「取一套看起来合理的默认值」，否则参数中心会把
`application.yml` 里的配置静默覆盖掉——页面显示一套、实际写入另一套。可选值来自**依赖里装进来的 provider 模块**：

| type | 提供模块 | 说明 |
|---|---|---|
| `application` | —（哨兵值） | 跟随 `nebula.storage.content.type`，代码默认值 |
| `filesystem` | nebula-storage-core（内置） | 本地目录 |
| `db` | nebula-storage-core（内置） | 内容落 `storage_content` 表 |
| `minio` | nebula-storage-provider-minio | MinIO 原生 SDK |
| `aliyun-oss` | nebula-storage-provider-aliyun-oss | 阿里云 OSS 原生 SDK |
| `tencent-cos` | nebula-storage-provider-tencent-cos | 腾讯云 COS 原生 SDK |

一个厂商一个模块、各用各家原生 SDK，于是「寻址风格」「签名算法」「哪些响应头覆盖受支持」这些厂商差异都在模块内部消化，
配置面上不再有 path-style / vendor 之类的通用开关。新增厂商只加模块，不改核心。

`nebula-app-starter` 默认引入四个对象存储模块；只有被 `type` 选中的那个才建立外部连接，
其余模块的配置项即使为空也不影响启动。`type` 填了未安装的后端会在启动时直接失败，并列出当前已安装的类型。

```yaml
nebula:
  storage:
    content:
      type: aliyun-oss
      aliyun-oss:
        endpoint: ${NEBULA_STORAGE_ALIYUN_OSS_ENDPOINT:}
        access-key: ${NEBULA_STORAGE_ALIYUN_OSS_ACCESS_KEY:}     # 启动期回退值
        secret-key: ${NEBULA_STORAGE_ALIYUN_OSS_SECRET_KEY:}
        bucket: ${NEBULA_STORAGE_ALIYUN_OSS_BUCKET:}
        # 桶不存在时是否自动建；多数云厂商的 AK 无建桶权限，生产建议 false
        create-bucket-if-missing: false
```

其余后端的键与上面同构，只换厂商段名与必填项：

- `minio`：`endpoint`、`access-key`、`secret-key`、`bucket`。
- `tencent-cos`：额外需要 `region`（如 `ap-guangzhou`）；bucket 必须是 `<桶名>-<APPID>` 形式。
  可选 `nebula.storage.content.tencent-cos.endpoint`（env `NEBULA_STORAGE_TENCENT_COS_ENDPOINT`）：
  留空按 `region` 推导官方域名；非空时正式区读写与直链都走该地址，固定 https，须与该桶一一绑定。
  租户级复用既有的 `storage.backend.endpoint`。
- `aliyun-oss`：只需 `endpoint`，地域由 SDK 从 endpoint 推导，不需要填 region。
- `filesystem` / `db` 的键见 5.1。

统一下载策略配置（独立于 `storage.backend.*`）：

| 参数键 | 说明 |
|---|---|
| `storage.download.mode` | `proxy` / `direct` / `cdn`，默认 `proxy` |
| `storage.download.direct.expire-seconds` | 对象存储原生预签名有效期（默认 300 秒） |
| `storage.download.cdn.provider` | `tencent` / `aliyun` CDN adapter |
| `storage.download.cdn.base-url` | 独立 HTTPS CDN 根域名 |
| `storage.download.cdn.auth-mode` | `none` / `url-sign` |
| `storage.download.cdn.expire-seconds` | CDN 应用侧签发有效期（默认 300 秒） |
| `storage.download.cdn.secret` | Type A 密钥，只写、加密保存、不回显 |

`direct` 要求正式存储 provider 支持预签名；不支持时明确失败，不回退 `proxy`。`cdn` v1 使用腾讯云 CDN Type A / 阿里云 CDN Type A。无签名 CDN URL 可转发给任何持有者，配置面必须提示风险；CDN 模式禁止请求自定义 `filename`，传入即明确失败。腾讯 Type A 签名串 `path-timestamp-rand-0-key`，rand 0–100 位字母数字，key 6–40 字符，配置 TTL 上限 630720000 秒；阿里 Type A 同类签名串，key 6–128 字符，rand 推荐无连字符 UUID，边缘 TTL 1–31536000 秒。应用签发 TTL 可短于边缘 TTL。详见[官方签名研究](../plan/storage-cdn-signing-research.md)。

约束：

1. 统一下载模式默认 `proxy`。选择 `direct` 是运维显式动作：endpoint 常常只有内网可达，需先确认 bucket 对客户端可达并配好跨域规则。
2. `filesystem` 与 `db` 后端不支持原生预签名；配置 `direct` 时明确失败，不得静默回退 `proxy`。
3. 内容类型在上传时按对象键扩展名随对象落上，直链不再承担纠正 Content-Type 的职责。
   阿里云 OSS 明确拒绝 `response-content-type` 覆盖（实测返回 400 `InvalidRequest`），`aliyun-oss` 模块因此不发送该参数。
4. 强制下载的 `Content-Disposition` 真名按 RFC 5987 编码（`filename*=UTF-8''...`），中文名不再乱码。
5. 签名分享下载 `/api/storage/download-signed` 恒经服务端代理，以强制下载次数与时效，不受统一下载模式影响。
6. 直链 URL 本身即下载凭据，禁止写入日志、审计快照或错误信息（见 08-logging）；CDN `none` URL 可转发给任何持有者，设置面需提示风险。
7. 对象存储凭据优先从当前租户 `sys_param` 读取（`storage.backend.access-key` / `secret-key`），
   启动期 `nebula.storage.*` 只作为该租户未保存参数时的回退。凭据必须加密落库、只写不回显，禁止写入
   仓库、日志或审计快照。
8. 腾讯云 COS 配置 `endpoint` 后，正式区写入 / 读取 / 删除 / 桶探测与预签名直链共用同一个 client 与该地址；
   上传与分片只写本地临时区，不受影响。
9. 该地址是主机名或 `https://` 主机名，服务端拒绝 `http://`、端口、路径与查询参数，输出固定 https。
10. 自定义 endpoint 与桶一一绑定，换桶需同步改地址或清空；把 `storage.backend.type` 切到 `tencent-cos` 时，
    需核对该租户已有的 `storage.backend.endpoint` 值（该键此前只对 MinIO / 阿里云 OSS 有意义）。

存储后端参数（各租户自己的 `sys_param`，模块编码 `storage`）：

| 参数键 | 说明 |
|---|---|
| `storage.backend.type` | 后端类型；`application`（默认）或空表示**沿用 `nebula.storage.content.type`** |
| `storage.backend.filesystem.base-dir` | 文件系统后端根目录 |
| `storage.backend.endpoint` | MinIO / 阿里云 OSS / 腾讯云 COS 的服务地址或自定义域名地址 |
| `storage.backend.region` | 腾讯云 COS 地域 |
| `storage.backend.bucket` | 桶名称 |
| `storage.backend.access-key` | Access Key（加密存储、只写） |
| `storage.backend.secret-key` | Secret Key（加密存储、只写） |
| `storage.backend.create-bucket-if-missing` | 桶不存在时是否自动创建 |

租户保存后存储后端最迟 5 秒热生效，无需重启。租户参数的单个字段为空时，回退到对应 provider 的
`nebula.storage.content.<type>.*` 启动配置。

这两层配置的在线入口是「系统管理 → 高级配置 → 存储」页签，保存走 `PUT /api/storage/settings`：
保存前按后端类型校验必填项（`requiredSettingFields`），并校验上传策略不变式
`分片大小 ≤ 分片阈值 ≤ 单文件上限 ≤ spring.servlet.multipart.max-file-size`。
该接口只回传凭据的「是否已配置」，明文与密文都不下发。

**读取必须对单个参数降级，不得整页失败**：加密凭据的密文在密钥不可用（跨环境拷贝数据、换过
`nebula.crypto` 密钥）时解密会抛 `KEY_UNAVAILABLE`。配置页只展示「是否已配置」，此时应按未配置处理并记
WARN，由人工重新保存凭据；把异常冒出去会让整张配置页打不开，而故障信息还藏在 500 里。

### 5.5 下载响应缓存配置

```yaml
nebula:
  storage:
    download:
      # 预览响应给浏览器的私有缓存秒数；0 表示不给缓存头
      preview-max-age-seconds: ${NEBULA_STORAGE_PREVIEW_MAX_AGE_SECONDS:300}
      # 下载位置接口的私有缓存秒数；0 表示不缓存
      location-max-age-seconds: ${NEBULA_STORAGE_LOCATION_MAX_AGE_SECONDS:60}
```

下载接口按「预览」与「下载」两种语义分流，两者不可混用：

| 语义 | 判定 | Content-Disposition | Cache-Control |
|---|---|---|---|
| 预览 | 未传 `filename` | `inline` | `private, max-age=<preview>, must-revalidate` |
| 下载 | 传了 `filename` | `attachment` | `no-store` |

三条硬约束：

1. **预览一律 `private`，不得 `public`。** 文件受 `STORAGE_FILE_QUERY` 权限保护，进共享缓存会把受控内容暴露给中间代理与其他用户。
2. **下载一律 `no-store`。** 带附件名的下载语义是「用户要拿最新的一份」，可缓存会让替换后的同名文件取不到。
3. **签名分享下载 `/api/storage/download-signed` 恒 `no-store`。** 它带次数与时效限制，任何缓存都会让下载计数失真、或让过期凭据继续可用。

预览响应带强 `ETag`（`fileId` + `variant` 组合）与 `Last-Modified`，命中 `If-None-Match` /
`If-Modified-Since` 时返回 304 且**不读取文件内容**。这要求正式文件一经绑定即视为内容不可变：
**替换文件内容必须换新的 `fileId`**，复用旧 `fileId` 覆盖内容会让客户端拿着旧 ETag 取到过期内容。
ETag 必须把 `variant` 拼进去，否则缩略图与原图会共用同一个标识而互相串内容。

`location-max-age-seconds` 必须显著小于对象存储直链有效期（默认 300 秒），否则客户端会反复拿到
已过期的直链。直链模式下 ETag 条件请求不生效（每次签发的 URL 都不同），重复下载的治理交由对象存储侧的
CDN 与客户端缓存策略，不在本配置覆盖范围内。

### 5.6 反向代理客户端 IP 配置

验证码与登录的 IP 限流依赖 `RequestContext.getClientIp()`。仅当 TCP socket 的直接对端命中
`nebula.web.trusted-proxy-cidrs` 时，服务端才会解析 `X-Forwarded-For`；未配置（默认空列表）时，
所有转发头均被忽略并使用 socket 对端地址。解析多跳链时从右向左跳过受信任代理，选取第一个非受信任地址。

```yaml
nebula:
  web:
    trusted-proxy-cidrs:
      - 10.20.0.0/16
      - 2001:db8:1234::/48
```

只填写实际代理的最小 CIDR 范围，不能配置任意客户端可连接的地址段或 `0.0.0.0/0` / `::/0`。
入口代理必须移除客户端自行提交的 `X-Forwarded-For` 并按实际连接地址重写/追加该头；应用实例还必须
仅允许来自这些代理网段的网络连接。应用仅信任 X-Forwarded-For，不使用其他兼容性客户端 IP 头。
如果应用直接暴露于公网，应保持该配置为空并在入口层实施限流。

### 5.7 国际化（i18n）配置

`nebula.web` 下的国际化配置项（`NebulaWebProperties`，默认值全部内置，不写 yml 也能正确运行）：

| 配置项 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `nebula.web.default-locale` | String | `zh-CN` | 产品默认语言：`AcceptHeaderLocaleResolver` 的默认 Locale，请求没带 `Accept-Language` 时才用它（`fallbackToSystemLocale=false`，不做系统语言模糊匹配） |
| `nebula.web.i18n.allow-override` | Boolean | `true` | 覆写总开关：关闭后 `NebulaMessageSource` 不查 `sys_i18n_message`，直接走基线 |
| `nebula.web.message-basenames` | List | 空 | **显式追加**的 bundle 基名，不是主清单（语义见下） |

```yaml
nebula:
  web:
    default-locale: zh-CN
    i18n:
      # 只在排障或回归基线行为时关闭
      allow-override: true
```

**`nebula.web.message-basenames` 已降级为「显式追加」**：主清单由 `NebulaWebAutoConfiguration`
扫描 `classpath*:i18n/*/messages*.properties` 自动生成（`classpath:i18n/{module}/messages`），
配置项只用于追加扫描不到的 jar 外资源（如 `file:` 路径）。

- ❌ 不要把新增 bundle 登记到这里——把文件放进模块的 `src/main/resources/i18n/{module}/` 即可，改配置等于把「加一个模块要改框架代码」的旧耦合又装回去；
- ❌ 不要写死 `classpath:i18n/{module}/messages` 清单去「补全」，扫描结果已经覆盖所有模块；硬编码清单会让漏注册（如历史上的 crypto bundle）无法被发现，`scripts/i18n-check.sh` 的 G4 会直接判失败；
- 扫描不到任何 bundle 时启动会打 WARN：没有覆写命中时将返回裸 key；普通业务异常的裸 key 即完整错误码（如 `auth.10004`）。这属于部署故障。

> 覆写内容本身（`sys_i18n_message`）不是配置项，是租户数据，走参数中心之外的管理页维护；
> 租户语言集合由参数 `frontend.default-locale` / `frontend.locale-options` 控制（见
> `docs/projects/nebula/frontend/configuration.md`）。

### 5.8 固定缓存 TTL 配置

固定缓存 TTL 统一使用 `nebula.cache.caches.<cacheName>.ttl-seconds`，单位为秒。配置键中的缓存名必须与实现注册的稳定缓存名一致，保留大小写与连字符。

```yaml
nebula:
  cache:
    type: caffeine
    default-ttl: 300
    caches:
      systemParamByKey:
        ttl-seconds: 300
      authMenuEnabledListCache:
        ttl-seconds: 60
      onlineUserPageCache:
        ttl-seconds: 15
      storage-signed-download-count:
        ttl-seconds: 300
      frontendI18nOverrideCache:
        ttl-seconds: 600
```

| 缓存名 | 内置固定 TTL（秒） |
|---|---|
| `dictItemTreeByType`、`dictTypePage`、`dictTypeDetail`、`dictItemPage`、`dictItemDetail` | `300` |
| `systemParamByKey` | `300` |
| `notifyTemplateByCode`、`notifyCategoryByCode`、`notifyCategoryList` | `300` |
| `authMenuEnabledListCache` | `60` |
| `onlineUserPageCache` | `15` |
| `tenantByDomainCache`、`authUserPermTsCache`、`forgotPasswordSendTimestampCache` | `60` |
| `oauth2LoginStateCache`、`forgotPasswordCodeCache`、`forgotPasswordChangeTokenCache` | `600` |
| `storage-signed-download-count` | `300` |
| `frontendI18nOverrideCache` | `600` |

后端模板在 `nebula.cache.caches` 显式列出以上固定 TTL。`userContextCache` 和 `authSessionCache` 的默认 TTL 从访问令牌有效期派生，`bindingTicketCache` 的默认 TTL 从绑定票据有效期派生；模板不为这些缓存另设固定值。

缓存名可通过 `CacheDefinition` Bean 或 `nebula.cache.caches` 注册。模块可以提供内置回退值，部署侧通过上述统一配置覆盖。新增固定 TTL 配置必须归入 `nebula.cache.caches`，业务模块的 Properties 只保留令牌、票据、验证码等业务有效期配置。

固定 TTL 在启动时解析，优先级依次为显式的单缓存 `ttl-seconds`、`CacheDefinition.ttlSeconds()` 内置值、全局 `default-ttl`。`default-ttl` 与显式单缓存 `ttl-seconds` 必须大于零，非法值会导致启动失败。运行期显式传入的单条数据 TTL 继续沿用对应缓存 API 的语义。

Redis 中已有键不会因修改配置而自动重设 TTL；新 TTL 在后续写入时生效。

---

## 六、敏感配置处理规范

### 6.1 环境变量覆盖

**推荐**：敏感配置使用环境变量覆盖默认值。

```yaml
# application.yml
nebula:
  auth:
    token:
      secret-key: ${AUTH_TOKEN_SECRET_KEY:default-secret-key}  # 环境变量优先
    oauth2:
      enabled: ${AUTH_OAUTH2_ENABLED:true}
```

OAuth2 的认证客户端配置不由这段部署 YAML 定义为可继承默认值，而存于有明确所有者的 Provider 配置：平台使用 `TenantScopes.PLATFORM`（scope ID `0`）；企业严格按 `(owner/tenant, provider, channel)` 读取本企业配置。找不到、停用、配置 ID/owner 不匹配即拒绝，不回退 YAML、平台、默认租户或其他企业。租户 OAuth `selfRegistrationAllowed` 默认 `false`，仅作用于该企业首次 OAuth 入驻；更新请求省略该字段保留原值。OAuth client secret 按其持久化 OAuth 配置的安全机制保护，勿与 `sys_param` SMTP/通知凭据混淆。

配置分层：`nebula.person.*` 是全局 person 身份及密码策略，独立于企业的登录方式开关；租户登录策略只允许决定本企业可用的登录方法，不能改变 `auth_person` 密码或凭证状态。初始化 SQL 内置两个管理员账号：默认企业管理员 `admin`（`platform_admin=0`）与平台管理员 `platformadmin`（`platform_admin=1`，无租户关联），均直接写入初始密码 `12345678`（只存 BCrypt 哈希、`credentials_activated=1`），不提供环境变量注入或启动期凭证初始化；生产环境部署后应尽快修改默认密码。

```yaml
nebula:
  person:
    # 全局 person 策略；这些是实际属性名，不使用 password 子对象
    usernameMinLength: 3
    usernameMaxLength: 32
    passwordMinLength: 8
    passwordMaxLength: 20
  crypto:
    keys:
      - id: "1"
        # 对称加密密钥（Base64 编码的 32 字节），推荐用环境变量注入，默认空串表示未配置
        secret: ${NEBULA_CRYPTO_KEY_1:}

spring:
  datasource:
    url: ${DB_URL:jdbc:postgresql://localhost:5432/nebula}
    username: ${DB_USERNAME:nebula}
    password: ${DB_PASSWORD:nebula}  # 生产环境必须通过环境变量覆盖
```

### 6.2 禁止硬编码敏感值

```java
// ❌ 错误 - 硬编码敏感密钥
private String secretKey = "my-super-secret-key-12345";

// ✅ 正确 - 使用环境变量或占位符
private String secretKey = "${AUTH_TOKEN_SECRET_KEY:default-dev-key}";
```

### 6.3 配置文件加密（生产环境）

配置文件**自身**的加密（如把 `spring.datasource.password` 写成 `ENC(...)`）本项目**未集成**任何方案：仓库里没有 Jasypt 之类的依赖，也没有对应的解密装配，照抄 `ENC(...)` 写法不会生效。生产环境的敏感配置一律走环境变量（§6.1）。

**数据库里存放的敏感数据是另一层问题**：运行期业务凭据（如 SMTP 授权码）如依法由 `sys_param` 保存，会进备份、进缓存、进 Binlog，环境变量解决不了。这一层由 `nebula-base-crypto` 承担——逐行声明 `is_encrypted`，写入自动加密，读取解密，密钥走 `nebula.crypto.keys`（推荐环境变量注入，也可直接写值，见 §9.4）。初始密码不是 `sys_param` 内容；全局账号密码在 `auth_person.password` 中 BCrypt 单向哈希。Bootstrap 变量和 OAuth 所有权按上文执行，详见[全局账号规范](./12-global-identity.md)。

两层不可互相替代：配置文件加密解决"配置源码里不能有明文"，落库加密解决"数据库与备份里不能有明文"。

---

## 七、配置项文档规范

### 7.1 字段注释要求

每个配置字段必须有 Javadoc 注释，说明含义、单位、默认值：

```java
@Data
@ConfigurationProperties(prefix = "nebula.auth")
public class AuthProperties {

    /**
     * 认证模式。
     * <p>可选值：
     * <ul>
     *   <li>local - 本地模式，Controller + Service 同进程</li>
     *   <li>remote - 远程模式，通过 Feign 调用独立服务</li>
     * </ul>
     * <p>默认值：local
     */
    private String mode = "local";

    /**
     * Access Token 过期时间（秒）。
     * <p>默认值：7200（2小时）
     */
    private Long accessTokenExpire = 7200L;
}
```

### 7.2 README 配置说明

每个模块 README 中应包含配置说明章节：

```markdown
## 配置说明

| 配置项 | 说明 | 默认值 |
|---|---|---|
| `nebula.auth.mode` | 认证模式 | `local` |
| `nebula.auth.token.access-token-expire` | Token 过期时间（秒） | `7200` |
| `nebula.auth.token.secret-key` | 签名密钥 | 需配置 |
```

---

## 八、配置校验规范

### 8.1 启动时校验

关键配置在 AutoConfiguration 中校验：

```java
@AutoConfiguration
@EnableConfigurationProperties(AuthProperties.class)
public class AuthCoreAutoConfiguration {

    @Bean
    public AuthService authService(AuthProperties properties) {
        // 启动时校验关键配置
        if (properties.getToken().getSecretKey() == null 
            || properties.getToken().getSecretKey().isEmpty()) {
            throw new IllegalStateException("nebula.auth.token.secret-key 未配置");
        }
        return new AuthServiceImpl(properties);
    }
}
```

### 8.2 JSR-303 校验（可选）

使用 `@Validated` + JSR-303 注解校验：

```java
@Validated
@Data
@ConfigurationProperties(prefix = "nebula.auth")
public class AuthProperties {

    @NotBlank(message = "认证模式不能为空")
    private String mode = "local";

    @Positive(message = "Token 过期时间必须为正数")
    private Long accessTokenExpire = 7200L;
}
```

---

## 九、禁止行为

### 9.1 命名禁止

- ❌ 使用非标准前缀（如 `app.xxx` 应为 `nebula.xxx`）
- ❌ 配置类命名为 `*Config` 或 `*Settings`（应为 `*Properties`）
- ❌ 嵌套配置类非 `static`（应为 `public static class`）

### 9.2 默认值禁止

- ❌ 字段无默认值（用户必须配置才能使用）
- ❌ 嵌套对象字段为 `null`（应 `new` 初始化）
- ❌ 硬编码敏感配置值（密码、密钥等）
- ❌ 使用 `@DefaultValue` 注解（项目统一使用字段赋值）

### 9.3 注册禁止

- ❌ Properties 类不加 `@ConfigurationProperties` 却期望生效
- ❌ AutoConfiguration 不注册 Properties Bean
- ❌ 缺少 `spring-boot-configuration-processor` 依赖（无 IDE 提示）
- ❌ 未在 `AutoConfiguration.imports` 文件中注册 AutoConfiguration

### 9.4 配置文件禁止

- ❌ 默认配置文件缺少关键配置项
- ❌ 配置文件使用硬编码密码/密钥（**限于随仓库分发的默认配置文件**；运维自己的部署配置不进仓库，写值属正常用法，见下方说明）。**唯一例外**是模板工程显式标注的开发默认值（JWT 的 `*-dev-*` secret、`nebula.crypto` 的开发密钥）：只能用于本地联调，注释必须写明生产覆盖方式
- ❌ 配置层级混乱（如 `nebula.auth.token.expire` 应为 `nebula.auth.token.access-token-expire`）

> **加解密密钥的来源不做强制**：`nebula.crypto.keys[].secret` 直接写值即可用——框架不校验来源、不要求 `${ENV:}` 占位符，`keys`/`active-key-id` 的合法性校验与密钥来源无关。推荐环境变量注入只是因为它更省心：密钥写进随仓库分发的配置会随镜像层、备份与 Git 历史一起扩散。
>
> **模板开发默认密钥是显式例外**：模板 `backend/src/main/resources/application.yml` 内置的 `nebula.crypto` 开发密钥只为克隆后开箱可用；该文件使用字面量配置，`NEBULA_CRYPTO_KEY_1` 不会自动覆盖它。生产部署必须通过部署专属 Spring 配置整体覆盖 `nebula.crypto.keys`，不可继续使用模板密钥。

---

## 十、速查表

### 10.1 配置类模板

```java
@Data
@ConfigurationProperties(prefix = "nebula.{module}")
public class {Module}Properties {

    /** 模块模式：local 或 remote */
    private String mode = "local";

    /** 子配置 */
    private SubConfig sub = new SubConfig();

    @Data
    public static class SubConfig {
        /** 配置项说明 */
        private String item = "default-value";
    }
}
```

### 10.2 AutoConfiguration 模板

```java
@AutoConfiguration
@EnableConfigurationProperties({Module}Properties.class)
public class {Module}AutoConfiguration {

    @Bean
    public {Module}Service {module}Service({Module}Properties properties) {
        return new {Module}ServiceImpl(properties);
    }
}
```

### 10.3 pom.xml 依赖模板

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-configuration-processor</artifactId>
    <optional>true</optional>
</dependency>
```

### 10.4 配置前缀速查

| 模块 | 前缀 |
|---|---|
| auth | `nebula.auth` / `nebula.auth.remote` |
| storage | `nebula.storage` / `nebula.storage.remote` |
| notify | `nebula.notify` / `nebula.notify.remote` |
| event | `nebula.event` / `nebula.event.rocketmq` |
| web | `nebula.web` |
| cache | `nebula.cache` |
| crypto | `nebula.crypto` |
| mybatis | `nebula.mybatis` |
| gateway | `nebula.gateway` |
| architecture | `nebula.architecture` |
