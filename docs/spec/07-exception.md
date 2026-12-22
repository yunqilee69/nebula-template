# 异常处理规范

## 一、异常类定义

### 1.1 BusinessException

项目使用 `BusinessException` 作为统一业务异常类，位于 `nebula-base-common` 模块。

**核心字段**：
| 字段 | 类型 | 说明 |
|---|---|---|
| `errorCode` | `String` | 完整业务错误码（如 `auth.10004`），通过 `getErrorCode()` 读取 |
| `messageArgs` | `Object[]` | 消息参数（支持占位符） |
| `rawMessage` | `boolean` | 是否透传已翻译文案，通过 `isRawMessage()` 判断 |

**不另存 `messageKey` 或 `defaultMessage`**。普通业务异常直接以 `errorCode` 查词条；同一字符串也用于 API 的 `code` 和日志的 `code`。`new BusinessException(String)` 已删除，本地业务错误必须使用对应的 `IErrorInfo`。

**创建方式**：
```java
// 1. 标准错误码
new BusinessException(AuthErrorInfo.USER_NOT_FOUND);

// 2. 标准错误码 + 原因链（保留原始异常堆栈）
new BusinessException(AuthErrorInfo.USER_NOT_FOUND, cause);

// 3. 标准错误码 + 动态参数
new BusinessException(StorageErrorInfo.STORAGE_SETTINGS_INVALID, reason);

// 4. 标准错误码 + 原因链 + 动态参数
new BusinessException(StorageErrorInfo.STORAGE_SETTINGS_INVALID, cause, reason);

// 5. 跨服务已翻译文案（可选传入原因链，不再二次翻译）
BusinessException.raw(result.getCode(), result.getMessage());
BusinessException.raw(result.getCode(), result.getMessage(), cause);
```

**`BusinessException.raw(code, translatedMessage)` 原始文案路径**：

| 项 | 说明 |
|---|---|
| 语义 | `isRawMessage()` 为 `true`，`ErrorMessageResolver` 不查 MessageSource，原样透传传入的 `code` 和已翻译文案；日志正文只记 `code`，原始文案仅随异常堆栈出现 |
| 典型场景 | 服务间调用把下游 `ApiResult` 的 `code` 和 `message` 原样上抛（`RemoteServiceSupport`），避免重新翻译后返回另一种语言或裸错误码 |
| 与错误码路径的区别 | 普通路径按 `getErrorCode()` + `messageArgs` 在**响应时**解析文案；原始文案路径在**抛出时**文案已确定 |
| 不要用它 | 本服务自己产生的错误、想按请求语言变化的错误——那必须走 `new BusinessException(ErrorInfo.XXX, args...)` |

```java
// ✅ 正确 - 跨服务透传对方已翻译文案
throw BusinessException.raw(result.getCode(), result.getMessage());

// ❌ 错误 - 换成本地错误码查词条，不能原样透传下游 code 和 message
throw new BusinessException(SomeErrorInfo.REMOTE_FAILED, result.getMessage());
```

### 1.2 IErrorInfo 错误码契约

业务错误码枚举必须实现 `IErrorInfo`。接口只返回**完整的业务错误码字符串**，不携带文案，也不拆分模块前缀和数字段。

```java
public interface IErrorInfo {
    String getCode(); // 如 auth.10004
}
```

`getModule()`、`getMessageKey()` 和旧数字形式不再兼容。文案只存在于 `i18n/{module}/messages_*.properties` 或运行期覆写；原有词条 key 保持不变。

---

## 二、错误码定义规范

### 2.1 编码规则

**格式**：`<模块前缀>.<数字段>`，匹配 `^[a-z][a-z0-9-]*\.[0-9]{5,}$`，例如 `auth.10004`、`crypto.01030001` 和 `tenant.01030001`。保留数字段的前导零；唯一性以完整字符串为准，不同前缀可以使用相同数字段。bundle 目录名不一定等于错误码前缀，例如 GitHub / 微信 OAuth2 bundle 中的错误码前缀仍为 `auth`。

| 模块 | 数字段区间 | 完整错误码示例 |
|---|---|---|
| `common/json` | `010100xx` | `common.01010001` Json反序列化失败 |
| `mybatis` | `010200xx` | `mybatis.01020001` workerId超范围 |
| `crypto` | `010300xx` | `crypto.01030001` 写路径密钥未配置 |
| `tenant` | `010300xx` | `tenant.01030001` 租户上下文未设置 |
| `common/template` | `010400xx` | `common.01040001` 邮件模板不存在 |
| `common` | `010500xx` | `common.01050001` id无效 |
| `auth` | `10000-19999` | `auth.10001` 用户名已存在 |
| `dict` | `20000-20199` | `dict.20001` 字典类型编码已存在 |
| `param` | `21000-21999` | `param.21001` 参数键已存在 |
| `notify` | `22000-22999` | `notify.22001` 通知模板编码已存在 |
| `storage` | `24000-24999` | `storage.24001` 上传任务不存在 |
| `audit` | `26000-26999` | `audit.26001` 审计记录不存在 |
| `scheduler` | `27000-27999` | `scheduler.27001` 任务编码不能为空 |
| `frontend` | `41000-41999` | `frontend.41001` 主题不存在 |

**子模块细分**（auth 示例）:
| 子模块 | 数字段区间 | 完整错误码示例 |
|---|---|---|
| 用户 | `10000-10999` | `auth.10001`, `auth.10002`, `auth.10004` |
| 角色 | `11000-11999` | `auth.11001`, `auth.11002` |
| 组织 | `12000-12999` | `auth.12001`, `auth.12002` |
| 权限 | `13000-13999` | `auth.13001` |
| OAuth2 账户 | `14000-14999` | `auth.14001` |
| OAuth2 客户端 | `15000-15999` | `auth.15001` |
| recipient scheme（选人方案） | `16000-16999` | `auth.16006` |
| 菜单（部分常量与 OAuth2 错误共用数字段区间） | `17000-17999` | `auth.17001` |

**Auth recipient scheme 子模块（16006-16011）**：选人方案错误码按以下固定 key 登记。实现新增或调整任何一条时，必须在 `AuthErrorInfo`、`i18n/auth/messages_zh_CN.properties` 和 `i18n/auth/messages_en_US.properties` 同步；中英文文件的 key 集合必须完全一致，不能只补中文或只补英文。properties 的 key 与 API、日志中的错误码均为完整 `auth.160xx` 字符串；表中枚举常量名仅作命名约定。

| 完整错误码 / properties key | 建议枚举常量 | 中文词条语义 | English message meaning |
|---|---|---|---|
| `auth.16006` | `RECIPIENT_SCHEME_NOT_AVAILABLE` | 选人方案不存在或已停用 | Recipient scheme does not exist or is disabled |
| `auth.16007` | `RECIPIENT_SCHEME_RULE_INVALID` | 选人方案规则不存在、停用、非法或跨租户 | Recipient scheme rule is missing, disabled, invalid, or belongs to another tenant |
| `auth.16008` | `RECIPIENT_SCOPE_DENIED` | 选人范围超出当前操作者权限 | Recipient scope is denied for the current actor |
| `auth.16009` | `RECIPIENT_SCHEME_RULE_LIMIT_EXCEEDED` | 选人方案规则数超出上限 | Recipient scheme rule limit exceeded |
| `auth.16010` | `RECIPIENT_RESULT_LIMIT_EXCEEDED` | 选人结果数超出上限 | Recipient result limit exceeded |
| `auth.16011` | `RECIPIENT_SCHEME_VERSION_CONFLICT` | 选人方案版本冲突 | Recipient scheme version conflict |

同一错误码 key 在两种语言文件中必须各有一条，例如 `auth.16006=选人方案不存在或已停用` 与 `auth.16006=Recipient scheme does not exist or is disabled`，分别写入中文和英文 properties；占位符集合也必须一致。选人解析必须 fail-closed：规则不存在、停用、非法、跨租户或超出 scope 时整体失败，不返回部分名单。

**Notify 投递设计错误码 registry（22050-22066）**：以下区间预留给投递目标、投递批次生命周期、幂等、worker 和计划时间等设计错误。当前只登记规范级 registry，不代表这些错误码已经在实现中可用；实现每个错误码时必须同步 `NotifyErrorInfo`、`i18n/notify/messages_zh_CN.properties`、`i18n/notify/messages_en_US.properties` 与契约测试，并运行 `scripts/i18n-check.sh`。未实现的码不得由业务代码临时拼接或提前返回。

| 完整错误码 / properties key | 建议枚举常量 | 设计错误语义（中文） | English message meaning |
|---|---|---|---|
| `notify.22050` | `DELIVERY_TARGET_NOT_FOUND` | 投递目标不存在 | Delivery target does not exist |
| `notify.22051` | `DELIVERY_TARGET_INVALID` | 投递目标配置不合法 | Delivery target configuration is invalid |
| `notify.22052` | `DELIVERY_TARGET_IN_USE` | 投递目标仍被引用，不能删除 | Delivery target is still in use and cannot be deleted |
| `notify.22053` | `DISPATCH_IDEMPOTENCY_CONFLICT` | 幂等键已被不同请求占用 | Idempotency key conflicts with another request |
| `notify.22054` | `DISPATCH_NOT_FOUND` | 投递批次不存在 | Dispatch does not exist |
| `notify.22055` | `DISPATCH_STATE_CONFLICT` | 投递状态不允许当前操作 | Dispatch state does not allow this operation |
| `notify.22056` | `DISPATCH_CANCEL_TOO_LATE` | 投递已进入不可取消阶段 | Dispatch cancellation is too late |
| `notify.22057` | `DISPATCH_RETRY_NOT_ALLOWED` | 当前投递不允许重试 | Dispatch retry is not allowed |
| `notify.22058` | `DISPATCH_WORKER_UNAVAILABLE` | 投递 worker 不可用 | Dispatch worker is unavailable |
| `notify.22059` | `RECORD_LINKED_TO_DISPATCH` | 发送记录已关联投递批次，不能按旧接口删除 | Record is linked to a dispatch and cannot be deleted by the legacy API |
| `notify.22060` | `DELIVERY_TARGET_REQUIRED` | 投递目标不能为空 | Delivery target is required |
| `notify.22061` | `DELIVERY_TARGET_LIMIT_EXCEEDED` | 投递目标数量超出上限 | Delivery target limit exceeded |
| `notify.22062` | `DISPATCH_RECIPIENT_LIMIT_EXCEEDED` | 投递人员数量超出上限 | Dispatch recipient limit exceeded |
| `notify.22063` | `DISPATCH_CHANNEL_LIMIT_EXCEEDED` | 投递渠道数量超出上限 | Dispatch channel count exceeds the limit |
| `notify.22064` | `DISPATCH_DEVICE_ATTEMPT_LIMIT_EXCEEDED` | PUSH 设备投递尝试数超出上限 | PUSH device attempt count exceeds the limit |
| `notify.22065` | `DISPATCH_CONFIG_VERSION_CONFLICT` | 投递配置版本发生变化 | Dispatch configuration version conflict |
| `notify.22066` | `DISPATCH_INVALID_SCHEDULE_TIME` | 计划投递时间无效 | Dispatch schedule time is invalid |

**Notify UNKNOWN reconciliation 错误码 registry（22067-22072）**：此区间用于 UNKNOWN review/provider query 与人工核对合同。当前为规范级 registry，不表示这些错误码已在实现中可用；实现每个错误码时必须同步 `NotifyErrorInfo`、`i18n/notify/messages_zh_CN.properties`、`i18n/notify/messages_en_US.properties` 和契约测试，并运行 `scripts/i18n-check.sh`。

| 完整错误码 / properties key | 建议枚举常量 | 设计错误语义（中文） | English message meaning |
|---|---|---|---|
| `notify.22067` | `UNKNOWN_PROVIDER_QUERY_UNSUPPORTED` | 当前 provider 不支持查询投递结果 | Provider does not support delivery-status queries |
| `notify.22068` | `UNKNOWN_REVIEW_ALREADY_RESOLVED` | UNKNOWN review 已有 DELIVERED/NOT_DELIVERED 有效结论，不能重复核对 | UNKNOWN review already has a confirmed delivery outcome and cannot be resolved again |
| `notify.22069` | `UNKNOWN_REVIEW_VERSION_CONFLICT` | expected reviewVersion 或 resolutionVersion 已变化 | Expected reviewVersion or resolutionVersion has changed |
| `notify.22070` | `UNKNOWN_REVIEW_EVIDENCE_REQUIRED` | 人工确认送达或未送达必须提供证据引用与 hash | Evidence reference and hash are required to manually confirm delivery or non-delivery |
| `notify.22071` | `UNKNOWN_REVIEW_CONCURRENCY_CONFLICT` | UNKNOWN review 被其他处置者占用或同源重试已并发创建 | UNKNOWN review is claimed by another operator or a retry for the same source was created concurrently |
| `notify.22072` | `UNKNOWN_REVIEW_INVALID_CONCLUSION` | UNKNOWN resolve 请求的结论值不在允许集合内 | UNKNOWN resolve conclusion is not one of the allowed values |

Registry 的 key、数字段和中英文语义是配对契约；实现时不得复用已有错误码表达不同语义，也不得只新增枚举而遗漏中英文词条。

### 2.2 错误码枚举定义

每个模块在 `*-api` 模块中定义错误码枚举，位于 `constant` 包下。

```java
// ✅ 正确 - nebula-auth-api/constant/AuthErrorInfo.java
public enum AuthErrorInfo implements IErrorInfo {

    // 用户模块 (10000-10999)
    USERNAME_ALREADY_EXISTS("auth.10001"), // 用户名已存在
    USER_NOT_FOUND("auth.10002"),          // 用户不存在
    INVALID_CREDENTIALS("auth.10004"),     // 用户名或密码错误
    ACCOUNT_DISABLED("auth.10005"),        // 账号已被禁用
    ACCOUNT_LOCKED("auth.10011"),          // 账号已被锁定，请稍后再试

    // 角色模块 (11000-11999)
    ROLE_CODE_EXISTS("auth.11001"), // 角色编码已存在
    ROLE_NOT_FOUND("auth.11002"),   // 角色不存在

    // 组织模块 (12000-12999)
    ORG_CODE_EXISTS("auth.12001"), // 组织编码已存在
    ORG_NOT_FOUND("auth.12002");   // 组织不存在

    private final String code;

    AuthErrorInfo(String code) {
        this.code = code;
    }

    @Override
    public String getCode() {
        return code;
    }
}
```

- 枚举直接声明 **完整 code 字面量**，不拼接或拆分，也不存储文案；OAuth2 枚举可另存上游协议的错误标识用于输入映射，该标识不作为 Nebula 的错误码；
- 行尾注释写 properties 里的中文原文，**仅为阅读方便**，运行时一律读 properties；
- 同名 key 在 `i18n/auth/messages_zh_CN.properties` / `messages_en_US.properties` 中必须成对存在，缺一条 `scripts/i18n-check.sh` 就会失败（见 5.3）。

### 2.3 错误消息命名规范

- 使用**陈述句**描述错误原因，如 `用户名已存在`、`用户不存在`
- 避免使用**疑问句**或**感叹句**，如 `用户名已存在？`、`用户不存在！`
- 避免使用**技术术语**暴露实现细节，如 `SQLException occurred`
- 消息应**面向用户**，而非面向开发者
- 文案写在 `i18n/{module}/messages_zh_CN.properties` 与 `messages_en_US.properties`，**中英成对新增**；占位符用 `{0}`、`{1}`（后端 `MessageFormat` 口径，与前端 `{{var}}` 不同）

```properties
# ✅ 正确 - i18n/auth/messages_zh_CN.properties
auth.10001=用户名已存在
auth.10002=用户不存在

# ✅ 正确 - i18n/auth/messages_en_US.properties（key 集合必须与中文完全一致）
auth.10001=Username already exists
auth.10002=User does not exist
```

```properties
# ❌ 错误 - 技术术语与实现细节
auth.10001=Duplicate key exception
storage.24004=File not found in database table storage_file

# ❌ 错误 - 只加中文、不加英文（G2 会失败）
# 只改 messages_zh_CN.properties，漏掉 messages_en_US.properties
```

---

## 三、异常抛出规范

### 3.1 抛出时机

**必须抛出 BusinessException 的场景**:
- 业务规则校验失败（如用户名已存在、密码错误）
- 数据不存在（如用户不存在、文件不存在）
- 权限校验失败（如无权下载、无权操作）
- 业务状态不满足前置条件（如账号已禁用、任务未完成）

**不抛出 BusinessException 的场景**:
- 技术异常（如 SQLException、IOException）→ 由全局处理器兜底
- 参数校验失败 → 使用 `@Valid` 注解，由全局处理器处理

### 3.2 抛出方式

```java
// ✅ 正确 - 标准错误码抛出
public void createUser(CreateUserCommand command) {
    if (userDAO.existsByUsername(command.getUsername())) {
        throw new BusinessException(AuthErrorInfo.USERNAME_ALREADY_EXISTS);
    }
    // ...
}

// ✅ 正确 - 带动态参数抛出，译文中的 {0} 会被替换
public void validateStorageSettings(StorageSettings settings) {
    if (settings.getChunkSize() > settings.getChunkThreshold()) {
        throw new BusinessException(StorageErrorInfo.STORAGE_SETTINGS_INVALID, "分片大小不能超过分片阈值");
    }
}

// ✅ 正确 - 保留原始异常堆栈
public void readStorageSettings(String json) {
    try {
        // 解析 JSON 配置
    } catch (JsonProcessingException e) {
        throw new BusinessException(JsonErrorInfo.DESERIALIZATION_FAILED, e);
    }
}

// ❌ 错误 - 直接抛出字符串消息
throw new BusinessException("用户不存在");  // 缺少错误码，无法追踪

// ❌ 错误 - 抛出技术异常给上层
throw new SQLException("...");  // 应转换为 BusinessException

// ❌ 错误 - 吞掉异常
catch (Exception e) {
    // 无日志、无抛出，异常被吞掉
}
```

---

## 四、异常捕获规范

### 4.1 catch 块处理原则

**原则一：不重复记录透传或包装抛出的业务异常**

需要在 catch 块就地记录日志时，使用 `log.error` 或 `log.warn` 并传入异常以保留堆栈。向上透传或包装抛出的业务异常由全局异常处理器统一记录。

**执行判定表**：

| catch 后动作 | 是否必须打印日志 | 是否必须保留 cause | 推荐写法 |
|---|---:|---:|---|
| 继续抛出原 `BusinessException` | 否（交由全局异常处理统一打印） | 已保留 | `throw e;` |
| 继续抛出非业务异常 | 是 | 已保留 | `log.error("...", e); throw e;` |
| 转换为 `BusinessException` | 否（交由全局异常处理统一打印） | 是 | `throw new BusinessException(ErrorInfo.XXX, e, args...)` |
| 捕获 `BusinessException` 后改错误码/补上下文 | 否（交由全局异常处理统一打印） | 是 | `throw new BusinessException(ErrorInfo.XXX, e, args...)` |
| 幂等返回/兜底返回/继续执行 | 是 | 不适用 | `log.warn("...", bizKey, e); return fallback;` |
| 完全忽略异常 | 禁止 | 不适用 | 不允许 |

> 原样抛出 `BusinessException` 时不必再包装。若转换成新的 `BusinessException`，须传入捕获到的异常作为 `cause`，并交给全局异常处理器统一记录。

```java
// ✅ 正确 - 记录日志后处理
try {
    riskyOperation();
} catch (Exception e) {
    log.error("执行风险操作失败: {}", e.getMessage(), e);  // 包含堆栈
    // 处理逻辑
}

// ❌ 错误 - 无日志记录
try {
    riskyOperation();
} catch (Exception e) {
    // 未记录日志，问题难以追踪
}
```

**原则二：合理处理异常**

catch 块处理后，应根据业务场景选择合适的处理方式：

| 处理方式 | 适用场景 | 日志级别 | 说明 |
|---|---|---|---|
| **重新抛出** | 异常需要上层处理 | `error` | 保持异常链继续传播 |
| **转换为 BusinessException** | 技术异常需转换为业务异常 | `error` | 保留原始堆栈 |
| **幂等返回** | 重复操作场景（如 DuplicateKeyException） | `warn` | 返回已存在记录 |
| **兜底处理** | 尝试性操作失败，不影响主流程 | `warn` | 返回默认值或继续执行 |

```java
// ✅ 正确 - 重新抛出（异常需要上层处理）
try {
    doSomething();
} catch (RuntimeException e) {
    log.error("操作失败: {}", e.getMessage(), e);
    throw e;  // 继续传播
}

// ✅ 正确 - 转换为 BusinessException（技术异常转业务异常）
try {
    parseJson(json);
} catch (JsonProcessingException e) {
    throw new BusinessException(JsonErrorInfo.DESERIALIZATION_FAILED, e);  // 保留堆栈
}

// ✅ 正确 - 幂等处理（有明确业务含义）
try {
    recordDao.save(record);
} catch (DuplicateKeyException e) {
    log.warn("事件记录已存在，幂等返回: eventId={}", eventId, e);
    return recordDao.getByEventId(eventId);  // 明确的幂等逻辑
}

// ✅ 正确 - 兜底处理（尝试性操作失败，不影响主流程）
public ConfigDto parseConfig(String json) {
    try {
        return objectMapper.readValue(json, ConfigDto.class);
    } catch (JsonProcessingException e) {
        log.warn("配置解析失败，返回默认配置: json={}", json, e);
        return getDefaultConfig();  // 兜底返回默认值
    }
}

// ✅ 正确 - 尝试性类型转换（不影响主流程）
public Integer parseInteger(String value) {
    try {
        return Integer.parseInt(value);
    } catch (NumberFormatException e) {
        log.warn("数值解析失败，返回null: value={}", value, e);
        return null;  // 解析失败返回null，让调用方处理
    }
}

// ❌ 错误 - 隐式吞掉异常（无日志、无明确处理）
try {
    doSomething();
} catch (Exception e) {
    // 无日志、无抛出、无返回，异常被隐式吞掉
}
```

**兜底处理场景说明**：

兜底处理适用于**尝试性操作**，即操作失败不影响主业务流程，可以返回默认值或继续执行的场景：

```java
// ✅ 兜底处理示例 - 配置解析
public class ConfigService {
    
    /**
     * 解析JSON配置，失败时返回默认配置
     */
    public FeatureConfig parseFeatureConfig(String json) {
        if (json == null || json.isEmpty()) {
            return FeatureConfig.defaultConfig();
        }
        try {
            return objectMapper.readValue(json, FeatureConfig.class);
        } catch (JsonProcessingException e) {
            // 尝试性解析失败，返回默认配置，不影响主流程
            log.warn("特性配置解析失败，使用默认配置: json={}", json, e);
            return FeatureConfig.defaultConfig();
        }
    }
    
    /**
     * 解析数值，失败时返回默认值
     */
    public Integer parseTimeout(String timeoutStr, Integer defaultTimeout) {
        try {
            return Integer.parseInt(timeoutStr);
        } catch (NumberFormatException e) {
            // 尝试性解析失败，返回传入的默认值
            log.warn("超时时间解析失败，使用默认值: input={}, default={}",
                     timeoutStr, defaultTimeout, e);
            return defaultTimeout;
        }
    }
}

// ✅ 兜底处理示例 - 可选字段解析
public class MessageService {
    
    public void processMessage(String message) {
        MessageDto dto;
        try {
            dto = objectMapper.readValue(message, MessageDto.class);
        } catch (JsonProcessingException e) {
            log.warn("消息解析失败，使用空消息对象: message={}", message, e);
            dto = new MessageDto();  // 返回空对象，后续流程可继续
        }
        // 继续处理 dto...
        handle(dto);
    }
}
```

**兜底处理 vs 吞掉异常的区别**：

| 场景 | 兜底处理（正确） | 吞掉异常（错误） |
|---|---|---|
| 日志记录 | `log.warn` 记录失败原因 | 无日志 |
| 返回值 | 返回明确的默认值或null | 无返回或隐式返回 |
| 业务影响 | 不影响主流程，有明确的兜底逻辑 | 可能导致数据不一致或隐藏问题 |

```java
// ✅ 正确 - 兜底处理：有日志、有明确返回值
public String extractField(String json, String field) {
    try {
        JsonNode node = objectMapper.readTree(json);
        return node.get(field).asText();
    } catch (Exception e) {
        log.warn("字段提取失败，返回空字符串: field={}, json={}", field, json, e);
        return "";  // 明确的兜底返回
    }
}

// ❌ 错误 - 吞掉异常：无日志、无返回值处理
public String extractField(String json, String field) {
    try {
        JsonNode node = objectMapper.readTree(json);
        return node.get(field).asText();
    } catch (Exception e) {
        // 无日志、无返回值处理，可能导致调用方收到 null
    }
    return null;  // 隐式返回 null
}
```

### 4.2 BusinessException 包装规范

**场景**：捕获到 BusinessException 后，需要添加更多上下文信息，或转换为其他错误码时，**必须包装一层**，防止堆栈丢失。

**强制要求**：只要是在 `catch (XxxException e)` 内新建并抛出 `BusinessException`，就必须优先选择带 `Throwable cause` 的构造器：

```java
// ✅ 正确 - 技术异常转换为业务异常，保留原始异常
catch (JsonProcessingException e) {
    throw new BusinessException(JsonErrorInfo.DESERIALIZATION_FAILED, e);
}

// ✅ 正确 - 业务异常转换为更明确的业务原因，保留原始异常
catch (BusinessException e) {
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS, e);
}

// ❌ 错误 - 捕获异常后丢失 cause
catch (JsonProcessingException e) {
    throw new BusinessException(JsonErrorInfo.DESERIALIZATION_FAILED);
}
```

在上述场景中，当前 catch 块不需要重复打印日志；全局异常处理器会打印新的业务异常原因，并通过 cause 打印原始异常信息。只有当前 catch 块选择幂等返回、兜底返回或继续执行时，才必须在当前块内打印日志。

```java
// ✅ 正确 - 包装 BusinessException，保留原始堆栈
try {
    authService.login(username, password);
} catch (BusinessException e) {
    // 包装一层，保留 cause
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS, e);
}

// ✅ 正确 - 添加上下文参数后包装
try {
    storageService.updateSettings(settings);
} catch (BusinessException e) {
    // 包装时添加上下文
    throw new BusinessException(StorageErrorInfo.STORAGE_SETTINGS_INVALID, e, reason);
}

// ❌ 错误 - 直接抛出新异常，丢失原始堆栈
try {
    authService.login(username, password);
} catch (BusinessException e) {
    log.error("登录失败", e);
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);  // 未传入 cause，堆栈丢失
}

// ❌ 错误 - 仅记录日志后忽略
try {
    authService.login(username, password);
} catch (BusinessException e) {
    log.error("登录失败: {}", e.getMessage());  // 未包含堆栈
    // 未抛出，业务流程继续，可能导致数据不一致
}
```

### 4.3 日志记录规范

| 异常类型 | 日志级别 | 日志内容 | 适用场景 |
|---|---|---|---|
| `BusinessException` | `error` | 完整错误码 `code`、已解析的本地翻译（如有）、堆栈 | 业务异常需传播 |
| 技术异常（SQLException 等） | `error` | `技术异常类型: {}, 消息: {}, 堆栈` | 技术异常需转换或传播 |
| 幂等处理（DuplicateKeyException） | `warn` | `幂等返回: 关键参数, 堆栈` | 重复操作场景 |
| 兜底处理（尝试性操作失败） | `warn` | `操作失败，使用默认值/继续执行: 关键参数, 堆栈` | 不影响主流程的尝试性操作 |

```java
// ✅ 正确 - 已解析到翻译的业务异常
log.error("BusinessException: code={}, message={}", e.getErrorCode(), message, e);

// ✅ 正确 - 技术异常日志格式（需转换或传播）
log.error("数据库异常: {}", e.getMessage(), e);

// ✅ 正确 - 幂等处理日志格式
log.warn("记录已存在，幂等返回: eventId={}", eventId, e);

// ✅ 正确 - 兜底处理日志格式
log.warn("配置解析失败，使用默认配置: json={}", json, e);
log.warn("数值解析失败，返回默认值: input={}, default={}", input, defaultValue, e);
```

---

## 五、全局异常处理器

### 5.1 ExceptionHandlerAdvice

全局异常处理器位于 `nebula-base-web` 模块，自动处理以下异常：

| 异常类型 | 处理逻辑 | 返回格式 |
|---|---|---|
| `BusinessException` | 按完整错误码解析文案，或原样透传已翻译文案（`isRawMessage()`） | `ApiResult.fail(code, message)` |
| `SQLException` | 隐藏细节，按 `RequestResultConstant.SQL_ERROR_MESSAGE_KEY`（`common.sql.error`）解析 | `ApiResult.fail(FAIL_CODE, message)` |
| `HttpMessageNotReadableException` | 请求体解析失败按 `PARAM_INVALID_MESSAGE_KEY`（`common.param.invalid`）解析 | `ApiResult.fail(FAIL_CODE, message)` |
| `HttpMediaTypeNotSupportedException` | 返回 415 状态码，按 `INVALID_CONTENT_TYPE_MESSAGE_KEY`（`common.content-type.invalid`）解析 | `ApiResult.fail(FAIL_CODE, message)` |
| `MethodArgumentNotValidException` | 拼接各字段的 `@Valid` 错误文案 | `ApiResult.fail(FAIL_CODE, message)` |
| `AsyncRequestNotUsableException` | 客户端已断开（SSE / 异步），只记 `debug`，不写响应体 | 无响应体 |
| `Exception` (兜底) | 隐藏细节，按 `SYSTEM_ERROR_MESSAGE_KEY`（`common.system.error`）解析 | `ApiResult.fail(FAIL_CODE, message)` |

> `common.system.error`、`common.sql.error`、`common.param.invalid`、`common.content-type.invalid` 仍是框架文案 key，不是业务错误码；这些框架失败的 API `code` 仍为 `"1"`（`FAIL_CODE`），成功仍为 `"0"`。

业务异常日志正文始终记录与 API `code` 相同的完整 `code`。普通异常解析到翻译时补充 `message`；缺词条时不重复记录裸错误码。原始文案仅随堆栈出现，不额外打印 `e.getMessage()`。

**关键代码**:
```java
@RestControllerAdvice(basePackages = "cn.cloudomni")
public class ExceptionHandlerAdvice {
    
    private final ErrorMessageResolver errorMessageResolver;

    @ExceptionHandler(BusinessException.class)
    public ApiResult<?> handleNebulaException(BusinessException e) {
        String code = e.getErrorCode();
        String message = errorMessageResolver.resolve(e);
        if (e.isRawMessage() || code.equals(message)) {
            log.error("BusinessException: code={}", code, e);
        } else {
            log.error("BusinessException: code={}, message={}", code, message, e);
        }
        return ApiResult.fail(code, message);
    }

    @ExceptionHandler(Exception.class)
    public ApiResult<?> handleException(Exception e) {
        log.error("Exception: {}", e.getMessage(), e);
        return ApiResult.fail(RequestResultConstant.FAIL_CODE, errorMessageResolver.resolve(
                RequestResultConstant.SYSTEM_ERROR_MESSAGE_KEY, null, null));
    }
}
```

### 5.2 国际化消息解析

**ErrorMessageResolver** 按当前请求语言（`LocaleContextHolder`，来自 `Accept-Language`）解析国际化消息，解析链固定为三级：

```
① 租户覆写（sys_i18n_message，scope=BACKEND，按 tenant + locale 懒加载并缓存）
     └─ 未命中 ↓
② 基线（classpath i18n/{module}/messages_{zh_CN,en_US}.properties，ReloadableResourceBundleMessageSource）
     └─ 未命中 ↓
③ 返回查找用的字符串本身（业务异常即完整错误码，如 auth.10004）—— 这是「漏配」信号，不再有中文兜底
```

工作流程：

```
1. IErrorInfo#getCode() 和 BusinessException#getErrorCode() 都返回 "auth.10004"；直接用它查词条
2. 查当前租户 scope=BACKEND 的覆写 → 命中即用 MessageFormat 套 messageArgs 返回
3. 未命中查基线 auth/messages_zh_CN.properties → 用户名或密码错误
4. 都未命中 → ApiResult.message 与 ApiResult.code 都是 "auth.10004"
```

**为什么缺词条返回 key**：`NebulaMessageSource` 的基线开了 `useCodeAsDefaultMessage=true`。返回通顺中文的兜底看起来更"友好"，但它把漏配变成了不可见——改造前 crypto 模块 7 条词条从未被加载，正是因为枚举兜底返回了中文。裸 key 在界面上是可被发现的异常，因此把「返回 key」定为唯一兜底。

**裸 key 的兜底在哪一层**：前端。`web/src/request/business-error.ts` 用 `^[a-z][a-z0-9-]*\.[0-9]{5,}$` 判定裸 key，命中后展示通用文案「系统繁忙，请稍后重试」并 `console.warn` + 上报；**前端不做任何本地化补偿**（不用本地词表猜一条文案出来），否则漏配重新变成静默。

**配置文件位置**：文案随各模块 jar 走，按模块分目录，**不再集中在 starter 的 resources 根目录**：

```
nebula-auth-api/src/main/resources/i18n/auth/messages_zh_CN.properties
nebula-auth-api/src/main/resources/i18n/auth/messages_en_US.properties
nebula-base-common/src/main/resources/i18n/common/messages_zh_CN.properties
nebula-base-common/src/main/resources/i18n/common/messages_en_US.properties
nebula-storage-api/src/main/resources/i18n/storage/messages_zh_CN.properties
...
```

- bundle 基名由 `NebulaWebAutoConfiguration` 扫描 `classpath*:i18n/*/messages*.properties` **自动生成**：新增模块只要把文件放进 `i18n/{module}/`，**不需要改任何 Java 配置**；
- `nebula.web.message-basenames` 降级为「显式追加」项，只用于追加扫描不到的 jar 外资源（如 `file:` 路径），正常新增 bundle 不要改它；
- 基线追加项见 `docs/spec/10-config.md`。

**配置示例**:
```properties
# i18n/auth/messages_zh_CN.properties
auth.10001=用户名已存在
auth.10002=用户不存在
auth.10004=用户名或密码错误
# i18n/storage/messages_zh_CN.properties
storage.24031=存储配置不合法：{0}
storage.24001=上传任务不存在
storage.24014=签名下载签名已过期
```

**租户覆写（运行期，不改 jar）**：租户管理员可在「高级配置 → 国际化文案」维护 `sys_i18n_message` 中 `scope=BACKEND` 的行，按 `tenant_id + scope + message_key + locale` 唯一；`locale` 必须在参数 `frontend.locale-options` 内，`messageKey` 必须命中**基线 key**（`I18N_MESSAGE_KEY_NOT_IN_BASELINE`），否则保存失败。总开关 `nebula.web.i18n.allow-override`（默认 `true`）关闭后 `NebulaMessageSource` 直接走基线；登录前（无租户上下文）也一律走基线。

通用 i18n 接口仍使用 `messageKey`，数据库仍使用 `message_key`；对业务错误词条，其值就是完整错误码。现有词条和租户覆写值不需要重命名或迁移，不需要执行 DDL。

### 5.3 词条护栏（`scripts/i18n-check.sh`）

文案从枚举搬进 properties 后，"漏配"不再有编译期信号，必须由校验脚本兜住。**新增/修改任何错误码或词条都要跑一遍**：

```bash
scripts/i18n-check.sh            # 校验当前仓库
scripts/i18n-check.sh --root DIR # 校验指定目录
```

四道检查（bash + 内嵌 python3，零构建、秒级，退出码 0 通过 / 1 失败）：

| 检查 | 内容 |
|---|---|
| **G1** | 枚举码 ↔ 词条双向对齐：每个 `implements IErrorInfo` 的枚举常量直接声明全局唯一的完整 `code`；同一个 `code` 在中英 properties 中都存在且非空；properties 里的完整业务错误码也必须能在枚举中找到；行尾注释与 properties 中文词条一致 |
| **G2** | 每个 bundle 的 `zh_CN` / `en_US` key 集合相等，且两种语言文件成对存在 |
| **G3** | 同一 key 的中英占位符集合 `{n}` 相等（漏一个占位符会让 `MessageFormat` 抛异常或吞参数） |
| **G4** | 所有 bundle 都被自动加载清单覆盖：文件必须落在 `i18n/{module}/messages*.properties` 这一层（即扫描能扫到），且加载处不得回退到硬编码清单 |

要求：

- **新增错误码必须同时补中英词条**，否则 G1/G2 直接失败；
- **不得把 bundle 放到 `i18n/` 之外的路径**，否则 G4 失败（该 bundle 实际不会加载，错误消息会退化成裸 key）；
- 脚本失败就是阻断项，不允许以「先合进去再补」的方式绕过。

---

## 六、完整示例

### 6.1 定义错误码

```java
// nebula-auth-api/constant/AuthErrorInfo.java
public enum AuthErrorInfo implements IErrorInfo {
    USER_NOT_FOUND("auth.10002"),      // 用户不存在
    INVALID_CREDENTIALS("auth.10004"); // 用户名或密码错误

    private final String code;

    AuthErrorInfo(String code) {
        this.code = code;
    }

    @Override public String getCode() { return code; }
}
```

### 6.2 抛出异常

```java
// UserServiceImpl.java
public UserDetailDto getUserDetail(Long userId) {
    UserEntity user = userDAO.getById(userId);
    if (user == null) {
        throw new BusinessException(AuthErrorInfo.USER_NOT_FOUND);
    }
    return converter.toDetailDto(user);
}
```

### 6.3 捕获并包装异常

```java
// StorageSettingsService.java
public void applyStorageSettings(StorageSettings settings) {
    try {
        storageService.updateSettings(settings);
    } catch (BusinessException e) {
        // 保留 cause，交给全局处理器统一记录
        throw new BusinessException(StorageErrorInfo.STORAGE_SETTINGS_INVALID, e, "无法应用上传配置");
    }
}
```

### 6.4 配置国际化消息

```properties
# i18n/auth/messages_zh_CN.properties
auth.10002=用户不存在
auth.10004=用户名或密码错误
```

---

## 七、禁止行为

### 7.1 错误码定义禁止

- ❌ 使用裸数字段、动态拼接、截断或转换为数字（应直接声明并使用完整错误码字符串）
- ❌ 消息包含技术实现细节
- ❌ 多个错误共用同一个完整错误码
- ❌ 消息使用疑问句或感叹句
- ❌ 在实现 `IErrorInfo` 的枚举里保留文案字段/构造参数（`IErrorInfo` 已无 `getMessage()`，文案只认 properties）
- ❌ 只加 `messages_zh_CN.properties` 不加 `messages_en_US.properties`（`scripts/i18n-check.sh` 的 G1/G2 会失败）
- ❌ 把 bundle 放到 `i18n/{module}/messages*.properties` 之外（G4 会失败，且该 bundle 实际不会被加载）

### 7.2 异常抛出禁止

- ❌ 抛出 `new BusinessException("字符串消息")`（缺少错误码）
- ❌ 抛出技术异常给上层（如 `throw new SQLException()`）
- ❌ 异常中包含敏感信息（如密码、密钥）
- ❌ 用错误码构造器承载跨服务拿到的已翻译文案（会二次翻译甚至翻不出；应使用 `BusinessException.raw(code, translatedMessage)`）

### 7.3 异常捕获禁止

- ❌ catch 块就地处理异常却不记录日志（继续抛出或包装业务异常由全局处理器统一记录）
- ❌ catch 块隐式吞掉异常（无日志、无抛出、无明确的兜底返回）
- ❌ 捕获 BusinessException 后未包装 cause（堆栈丢失）
- ❌ 仅记录 `e.getMessage()` 而忽略堆栈 `e`（需传播的异常）
- ❌ 兜底处理使用 `log.error`（应使用 `log.warn`，表明不影响主流程）
- ❌ 需传播的异常使用 `log.warn` 后不抛出（应使用 `log.error` 并抛出）

**注意**：兜底处理（尝试性操作失败返回默认值）**不是**吞掉异常，前提是：
1. 有 `log.warn` 日志记录
2. 有明确的兜底返回值（默认值、null 等）
3. 不影响主业务流程

### 7.4 日志记录禁止

- ❌ 使用 `log.info` 或 `log.debug` 记录异常（应使用 `log.error`）
- ❌ 日志消息仅包含 `e.getMessage()`（缺少堆栈）
- ❌ 日志中暴露敏感信息（如密码、身份证号）

---

## 八、速查表

### 8.1 异常处理决策表

| 场景 | 处理方式 | 日志级别 | 示例 |
|---|---|---|---|
| 业务规则校验失败 | 抛出 `BusinessException`，词条有占位符时传参 | `error` | `throw new BusinessException(StorageErrorInfo.STORAGE_SETTINGS_INVALID, reason)` |
| 数据不存在 | 抛出 `BusinessException` | `error` | `throw new BusinessException(AuthErrorInfo.USER_NOT_FOUND)` |
| 技术异常（IO/SQL）需传播 | 转换为 `BusinessException` + cause | `error` | `throw new BusinessException(JsonErrorInfo.DESERIALIZATION_FAILED, e)` |
| 幂等处理 | 记录日志 + 返回已存在记录 | `warn` | `log.warn(...); return existingRecord;` |
| 兜底处理（尝试性操作失败） | 记录日志 + 返回默认值 | `warn` | `log.warn(...); return defaultValue;` |
| 捕获 BusinessException 后需转换 | 包装一层 + cause | `error` | `throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS, e)` |

### 8.2 日志级别对照

| 场景 | 级别 | 格式 |
|---|---|---|
| BusinessException（需传播） | `error` | `log.error("BusinessException: code={}", e.getErrorCode(), e)`；已解析到翻译时补充 `message` |
| 技术异常（需转换或传播） | `error` | `log.error("技术异常: {}", e.getMessage(), e)` |
| 幂等处理 | `warn` | `log.warn("幂等返回: key={}", key)` |
| 兜底处理（尝试性操作失败） | `warn` | `log.warn("操作失败，使用默认值: 原因={}", reason)` |

### 8.3 模块错误码区间

参见 [§2.1 编码规则](#21-编码规则)。区间是分配依据，接口、日志和词条始终使用完整错误码。
