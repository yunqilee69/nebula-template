# 接口设计规范

## 一、分页接口约定

- 分页接口统一使用 `POST`，不再使用 `GET` 传递分页条件。
- 分页参数与业务查询条件统一放在请求体中传递，即使只有 `pageNum`、`pageSize` 两个字段也必须走请求体。
- 新增分页接口时，Controller、Feign Client 与对外文档必须保持同一契约，避免本地调用、远程调用和 README 描述不一致。

---

## 二、OpenAPI 注解规范

`nebula-base-web` 模块已集成 OpenAPI（Swagger）依赖，所有 Controller、Req/Resp 类必须添加 `@Schema` 相关注解，确保接口文档清晰完整。

### 2.1 Controller 注解规范

**类级别注解**：

每个 Controller 类必须添加 `@Tag` 注解，描述接口分组：

```java
// ✅ 正确 - Controller 类注解
@Tag(name = "用户管理", description = "用户的增删改查接口")
@RestController
@RequestMapping("/api/auth/users")
public class UserController {
    // ...
}

// ❌ 错误 - 缺少 @Tag 注解
@RestController
@RequestMapping("/api/auth/users")
public class UserController {
    // ...
}
```

**方法级别注解**：

每个接口方法必须添加 `@Operation` 注解，描述接口功能：

```java
// ✅ 正确 - 方法注解
@Operation(summary = "创建用户", description = "根据请求参数创建新用户")
@PostMapping
public ApiResult<UserDetailResp> createUser(@RequestBody CreateUserReq req) {
    // ...
}

@Operation(summary = "分页查询用户", description = "根据条件分页查询用户列表")
@PostMapping("/page")
public ApiResult<PageResp<UserResp>> pageUsers(@RequestBody UserPageReq req) {
    // ...
}

@Operation(summary = "获取用户详情", description = "根据用户ID获取用户详细信息")
@GetMapping("/{id}")
public ApiResult<UserDetailResp> getUser(@PathVariable Long id) {
    // ...
}

// ❌ 错误 - 缺少 @Operation 注解
@PostMapping
public ApiResult<UserDetailResp> createUser(@RequestBody CreateUserReq req) {
    // ...
}
```

**参数注解**：

接口参数应添加 `@Parameter` 注解描述：

```java
// ✅ 正确 - 路径参数注解
@Operation(summary = "获取用户详情")
@GetMapping("/{id}")
public ApiResult<UserDetailResp> getUser(
    @Parameter(name = "id", description = "用户ID", required = true, example = "1")
    @PathVariable Long id
) {
    // ...
}

// ✅ 正确 - 请求体参数注解
@Operation(summary = "创建用户")
@PostMapping
public ApiResult<UserDetailResp> createUser(
    @RequestBody(description = "创建用户请求参数", required = true)
    @Valid CreateUserReq req
) {
    // ...
}
```

### 2.2 Req 类注解规范

所有 Req 类的字段必须添加 `@Schema` 注解，说明字段描述、是否必填、验证规则（如有）。

**基础字段注解**：

```java
// ✅ 正确 - Req 类字段注解
@Data
@Schema(description = "创建用户请求参数")
public class CreateUserReq {

    @Schema(description = "用户名", required = true, example = "admin")
    @NotBlank(message = "用户名不能为空")
    @Size(min = 3, max = 20, message = "用户名长度必须在3-20之间")
    private String username;

    @Schema(description = "昵称", required = true, example = "管理员")
    @NotBlank(message = "昵称不能为空")
    private String nickname;

    @Schema(description = "邮箱", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "admin@example.com")
    @Email(message = "邮箱格式不正确")
    private String email;

    @Schema(description = "手机号", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "13800138000")
    @Pattern(regexp = "^1[3-9]\\d{9}$", message = "手机号格式不正确")
    private String phone;

    @Schema(description = "状态", requiredMode = Schema.RequiredMode.NOT_REQUIRED, 
            allowableValues = {"0", "1"}, defaultValue = "1", example = "1")
    private Integer status;
}
```

**分页请求注解**：

```java
// ✅ 正确 - 分页请求注解
@Data
@EqualsAndHashCode(callSuper = true)
@Schema(description = "用户分页查询请求参数")
public class UserPageReq extends BasePageReq {

    @Schema(description = "用户名（模糊查询）", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "admin")
    private String username;

    @Schema(description = "昵称（模糊查询）", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "管理员")
    private String nickname;

    @Schema(description = "状态", requiredMode = Schema.RequiredMode.NOT_REQUIRED, 
            allowableValues = {"0", "1"}, example = "1")
    private Integer status;
}

// BasePageReq 基类注解
@Data
@Schema(description = "分页请求基类")
public class BasePageReq {

    @Schema(description = "页码", defaultValue = "1", example = "1", minimum = "1")
    private Integer pageNum = 1;

    @Schema(description = "每页条数", defaultValue = "20", example = "20", minimum = "1", maximum = "100")
    private Integer pageSize = 20;

    @Schema(description = "排序字段", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "createTime")
    private String orderName;

    @Schema(description = "排序方式", defaultValue = "desc", allowableValues = {"asc", "desc"}, example = "desc")
    private String orderType = "desc";
}
```

### 2.3 Resp 类注解规范

所有 Resp 类的字段必须添加 `@Schema` 注解，说明字段描述和示例值。

**详情响应注解**：

```java
// ✅ 正确 - Resp 类字段注解
@Data
@Schema(description = "用户详情响应")
public class UserDetailResp {

    @Schema(description = "用户ID", example = "1")
    private Long id;

    @Schema(description = "用户名", example = "admin")
    private String username;

    @Schema(description = "昵称", example = "管理员")
    private String nickname;

    @Schema(description = "邮箱", example = "admin@example.com")
    private String email;

    @Schema(description = "手机号", example = "13800138000")
    private String phone;

    @Schema(description = "状态", allowableValues = {"0", "1"}, example = "1")
    private Integer status;

    @Schema(description = "创建时间", example = "2024-01-01 10:00:00")
    private LocalDateTime createTime;

    @Schema(description = "更新时间", example = "2024-01-01 11:00:00")
    private LocalDateTime updateTime;
}
```

### 2.4 @Schema 注解属性说明

| 属性 | 类型 | 说明 | 使用场景 |
|---|---|---|---|
| `description` | `String` | 字段描述 | **必填**，所有字段必须提供 |
| `required` | `boolean` | 是否必填 | 必填字段设为 `true` |
| `requiredMode` | `RequiredMode` | 必填模式 | 推荐使用 `Schema.RequiredMode.REQUIRED` 或 `NOT_REQUIRED` |
| `example` | `String` | 示例值 | **必填**，便于文档展示 |
| `defaultValue` | `String` | 默认值 | 有默认值的字段 |
| `allowableValues` | `String[]` | 允许值列表 | 枚举类字段、状态字段 |
| `minimum` | `String` | 最小值 | 数值类字段 |
| `maximum` | `String` | 最大值 | 数值类字段 |
| `hidden` | `boolean` | 是否隐藏 | 不对外暴露的字段 |

**requiredMode 推荐用法**：

```java
// ✅ 推荐 - 使用 requiredMode
@Schema(description = "用户名", requiredMode = Schema.RequiredMode.REQUIRED, example = "admin")
private String username;

@Schema(description = "邮箱", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "admin@example.com")
private String email;

// ⚠️ 可接受 - 使用 required（旧方式）
@Schema(description = "用户名", required = true, example = "admin")
private String username;
```

### 2.5 完整 Controller 示例

```java
@Tag(name = "用户管理", description = "用户的增删改查接口")
@RestController
@RequestMapping("/api/auth/users")
@RequiredArgsConstructor
public class UserController {

    private final IUserService userService;

    @Operation(summary = "创建用户", description = "根据请求参数创建新用户，返回用户详情")
    @PostMapping
    public ApiResult<UserDetailResp> createUser(
        @RequestBody(description = "创建用户请求参数", required = true)
        @Valid CreateUserReq req
    ) {
        CreateUserCommand command = UserLocalConverter.INSTANCE.toCommand(req);
        UserDetailDto dto = userService.createUser(command);
        return ApiResult.success(UserLocalConverter.INSTANCE.toResp(dto));
    }

    @Operation(summary = "更新用户", description = "根据用户ID更新用户信息")
    @PutMapping("/{id}")
    public ApiResult<UserDetailResp> updateUser(
        @Parameter(name = "id", description = "用户ID", required = true, example = "1")
        @PathVariable Long id,
        @RequestBody(description = "更新用户请求参数", required = true)
        @Valid UpdateUserReq req
    ) {
        UpdateUserCommand command = UserLocalConverter.INSTANCE.toCommand(id, req);
        UserDetailDto dto = userService.updateUser(command);
        return ApiResult.success(UserLocalConverter.INSTANCE.toResp(dto));
    }

    @Operation(summary = "删除用户", description = "根据用户ID删除用户")
    @DeleteMapping("/{id}")
    public ApiResult<Void> removeUser(
        @Parameter(name = "id", description = "用户ID", required = true, example = "1")
        @PathVariable Long id
    ) {
        userService.removeUser(id);
        return ApiResult.success();
    }

    @Operation(summary = "获取用户详情", description = "根据用户ID获取用户详细信息")
    @GetMapping("/{id}")
    public ApiResult<UserDetailResp> getUser(
        @Parameter(name = "id", description = "用户ID", required = true, example = "1")
        @PathVariable Long id
    ) {
        UserDetailDto dto = userService.getUserDetail(id);
        return ApiResult.success(UserLocalConverter.INSTANCE.toResp(dto));
    }

    @Operation(summary = "分页查询用户", description = "根据条件分页查询用户列表")
    @PostMapping("/page")
    public ApiResult<PageResp<UserResp>> pageUsers(
        @RequestBody(description = "分页查询请求参数", required = true)
        @Valid UserPageReq req
    ) {
        PageUserQuery query = UserLocalConverter.INSTANCE.toQuery(req);
        IPage<UserDto> page = userService.pageUsers(query);
        return ApiResult.success(PageResp.of(
            UserLocalConverter.INSTANCE.toRespList(page.getRecords()),
            page.getTotal()
        ));
    }
}
```

---

## 三、RESTful 约定

### 3.1 URL 路径设计

**路径命名规范**：

- 使用小写字母和连字符（`-`）
- 使用名词表示资源，避免动词
- 资源层级不超过3层

```
// ✅ 正确
/api/auth/users
/api/auth/users/{id}
/api/auth/users/{id}/roles
/api/dict/types
/api/dict/items

// ❌ 错误
/api/auth/getUser/{id}    // 避免动词
/api/Auth/Users           // 避免大写
/api/auth/user_info       // 避免下划线
/api/auth/users/roles/permissions  // 层级过深
```

### 3.2 HTTP 方法选择

| 操作 | HTTP 方法 | 示例路径 |
|---|---|---|
| 创建资源 | `POST` | `POST /api/auth/users` |
| 更新资源 | `PUT` | `PUT /api/auth/users/{id}` |
| 删除资源 | `DELETE` | `DELETE /api/auth/users/{id}` |
| 获取单个资源 | `GET` | `GET /api/auth/users/{id}` |
| 分页查询 | `POST` | `POST /api/auth/users/page` |
| 列表查询 | `GET` | `GET /api/auth/roles/list` |
| 树形查询 | `GET` | `GET /api/auth/menus/tree` |

---

## 四、参数校验

### 4.1 入参校验约定

**使用 JSR-303 注解进行参数校验**：

Req 类字段必须添加校验注解，配合 `@Valid` 触发校验。

| 校验类型 | 注解 | 说明 |
|---|---|---|
| 非空校验 | `@NotBlank` | 字符串不能为 null、空字符串或纯空格 |
| 非空校验 | `@NotNull` | 对象不能为 null |
| 非空校验 | `@NotEmpty` | 集合、数组不能为 null 或空 |
| 长度校验 | `@Size(min, max)` | 字符串、集合长度范围 |
| 数值范围 | `@Min`, `@Max` | 数值最小/最大值（**仅限数值字段**，见 4.2） |
| 正则校验 | `@Pattern(regexp)` | 正则表达式匹配 |
| 邮箱校验 | `@Email` | 邮箱格式 |
| 枚举校验 | 自定义注解 | 枚举值校验 |

```java
// ✅ 正确 - 参数校验注解
@Data
@Schema(description = "创建用户请求参数")
public class CreateUserReq {

    @Schema(description = "用户名", requiredMode = Schema.RequiredMode.REQUIRED, example = "admin")
    @NotBlank(message = "用户名不能为空")
    @Size(min = 3, max = 20, message = "用户名长度必须在3-20之间")
    private String username;

    @Schema(description = "昵称", requiredMode = Schema.RequiredMode.REQUIRED, example = "管理员")
    @NotBlank(message = "昵称不能为空")
    private String nickname;

    @Schema(description = "年龄", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "25")
    @Min(value = 0, message = "年龄不能小于0")
    @Max(value = 150, message = "年龄不能大于150")
    private Integer age;

    @Schema(description = "邮箱", requiredMode = Schema.RequiredMode.NOT_REQUIRED, example = "admin@example.com")
    @Email(message = "邮箱格式不正确")
    private String email;
}

// Controller 使用 @Valid 触发校验
@PostMapping
public ApiResult<UserDetailResp> createUser(@Valid @RequestBody CreateUserReq req) {
    // ...
}
```

---

### 4.2 时间字段契约

**字段类型**：请求与响应统一使用 `java.time.LocalDateTime` / `LocalDate`，禁止用 `String` 传递日期时间。

**入参解析（已全局统一，无需逐字段标注）**：`nebula-base-web` 的 `NebulaJacksonAutoConfiguration` 注册了宽松的 `LocalDateTime` 反序列化器，以下写法都合法：

| 写法 | 示例 | 说明 |
|---|---|---|
| 空格分隔 | `2026-11-21 10:50:58` | 前端 `DatePicker`、移动端与 SQL 脚本的既有契约 |
| ISO-8601 | `2026-11-21T10:50:58` | 第三方接入方常用 |
| 纯日期 | `2026-11-21` | 按当天 `00:00:00` 处理 |
| 空串 / `null` | `""`、`null` | 按 `null` 处理 |

> Spring Boot 4 使用 Jackson 3（`tools.jackson`），其内置 `LocalDateTime` 反序列化**只接受 ISO-8601**；且 `spring.jackson.date-format` 只作用于 `java.util.Date`，对 `java.time` 无效。因此时间格式必须靠上述全局定制统一，**新增时间字段不要再逐个加 `@JsonFormat`**，漏标即 400。

**出参序列化**：保持 ISO-8601（带 `T`），前端展示时自行把 `T` 替换为空格。禁止在响应 DTO 上用 `@JsonFormat` 改变输出格式，否则会同时破坏 web、移动端与已发布的客户端。

**布尔字段禁止数值约束**：`Boolean` 字段上加 `@Min` / `@Max`（或 `@Size`、`@Digits` 等）会让 Hibernate Validator 在参数校验阶段直接抛 `UnexpectedTypeException: HV000030`，接口 500。布尔字段只需默认值，必要时用 `@NotNull`。

**必须覆盖契约测试**：新增或修改时间字段时，必须有一条 MockMvc 用例提交 `yyyy-MM-dd HH:mm:ss` 格式并断言绑定结果（参见 `AnnouncementDateTimeBindingTest`），仅测 service 层无法发现 Jackson 绑定问题。

---

## 五、响应结构

### 5.1 ApiResult 使用约定

**统一响应格式**：

```java
// 成功响应（无数据）
ApiResult.success();

// 成功响应（有数据）
ApiResult.success(data);

// 业务失败（完整错误码 + 已解析文案）
ApiResult.fail(errorInfo, message);

// 通用失败（code 为 "1"）
ApiResult.failMsg(message);
```

本地业务错误也可直接抛出 `BusinessException`，由全局处理器解析文案并生成 `ApiResult.fail(code, message)`。API `code` 是 `IErrorInfo#getCode()` / `BusinessException#getErrorCode()` 的完整字符串（如 `auth.10004`），与日志中的 `code` 和业务文案查找键相同；不兼容旧数字形式。客户端应精确比较 `code`，不拆前缀，不按 `message` 判断业务分支。普通业务异常缺翻译时 `message` 与 `code` 相同；透传的已翻译文案不重新翻译。成功 `"0"` 和通用失败 `"1"` 不变，框架文案 key（如 `common.system.error`）不作为 API `code`。详见[异常处理规范](./07-exception.md)。

**响应结构**：

```json
{
    "code": "0",
    "message": "success",
    "data": {
        "id": 1,
        "username": "admin"
    }
}
```

业务失败示例：

```json
{
    "code": "auth.10004",
    "message": "用户名或密码错误",
    "data": null
}
```

### 5.2 PageResp 使用约定

**分页响应结构**：

```java
// Controller 转换 IPage 为 PageResp
@PostMapping("/page")
public ApiResult<PageResp<UserResp>> pageUsers(@Valid @RequestBody UserPageReq req) {
    PageUserQuery query = UserLocalConverter.INSTANCE.toQuery(req);
    IPage<UserDto> page = userService.pageUsers(query);
    return ApiResult.success(PageResp.of(
        UserLocalConverter.INSTANCE.toRespList(page.getRecords()),
        page.getTotal()
    ));
}
```

`PageResp` 的字段契约是 `data`（当前页数据列表）和 `total`（符合查询条件的总记录数）。`PageResp.of(data, total)` 的第一个参数必须是列表，第二个参数必须是 `IPage#getTotal()`；不得把列表包装成 `list`，也不得把总数放到 `data` 外层。分页响应不重复返回 `pageNum`、`pageSize`，客户端应使用请求中的分页参数与 `data`/`total` 计算页数。

**PageResp 结构**：

```json
{
    "code": "0",
    "message": "success",
    "data": {
        "data": [
            { "id": 1, "username": "admin" },
            { "id": 2, "username": "user" }
        ],
        "total": 100
    }
}
```

**分页排序与稳定性**：

- `orderName` 只能取接口声明的排序字段白名单，`orderType` 只能是 `asc` 或 `desc`；未提供合法排序时使用接口定义的默认排序，禁止把原始参数直接拼接进 SQL。
- 每个分页查询必须有显式、可复现的 `ORDER BY`。当主排序字段值相同，必须追加唯一且不可变的主键 `id` 作为 tie-break；主排序为 `asc` 时使用 `id ASC`，主排序为 `desc` 时使用 `id DESC`。禁止依赖数据库未声明的自然返回顺序。
- 主排序字段和 tie-break 的方向必须在所有页保持一致；同一请求条件、排序和数据快照下，翻页不得因为 tie-break 缺失而重复或遗漏记录。数据在翻页期间发生新增、删除或更新时，不承诺跨页快照一致性；需要一致遍历时应使用业务游标/快照方案，而不是扩大 `pageSize`。

**时间范围与边界**：

- 请求中的时间范围统一采用左闭右开 `[start, end)`：`start` 包含，`end` 不包含；只传 `start` 表示 `>= start`，只传 `end` 表示 `< end`。禁止将同一 `end` 同时按 `<=` 和 `<` 处理。
- 请求字段使用 `LocalDateTime`，不要求携带 offset；由接口所属租户的 IANA `ZoneId` 将其解释为本地墙上时间，DST gap/overlap 一律拒绝并要求调用方改选无歧义时间。服务端将解析后的时间转换为 UTC instant 再查询；数据库时间按现有时间字段契约保存，不能用应用节点本地时钟拼接边界。
- `start == end` 表示空区间并返回空页（`data: []`、`total: 0`）；`start > end` 属于参数错误，应在进入查询前拒绝。日期筛选如“某天”必须使用次日零点作为排他 `end`，不得用 `23:59:59` 人工凑包含边界。
- 排序字段为时间时，同样必须追加 `id` tie-break；毫秒精度不足以区分的记录不得依赖时间字段单独排序。

---

## 六、禁止行为

### 6.1 注解缺失禁止

- ❌ Controller 类缺少 `@Tag` 注解
- ❌ Controller 方法缺少 `@Operation` 注解
- ❌ Req 类字段缺少 `@Schema` 注解
- ❌ Resp 类字段缺少 `@Schema` 注解
- ❌ `@Schema` 注解缺少 `description` 属性
- ❌ `@Schema` 注解缺少 `example` 属性

### 6.2 URL 设计禁止

- ❌ URL 包含动词（如 `/getUser/{id}`）
- ❌ URL 使用大写字母（如 `/Auth/Users`）
- ❌ URL 使用下划线（如 `/user_info`）
- ❌ URL 层级超过3层

### 6.3 参数校验禁止

- ❌ 必填字段缺少校验注解（如 `@NotBlank`）
- ❌ Controller 方法参数缺少 `@Valid` 注解
- ❌ 校验注解缺少 `message` 属性
- ❌ 在 `Boolean` 等非数值字段上使用 `@Min` / `@Max`
- ❌ 在响应 DTO 上用 `@JsonFormat` 改变时间字段的输出格式（响应固定 ISO-8601）

---

## 七、速查表

### 7.1 Controller 注解速查

| 注解 | 位置 | 必填属性 | 示例 |
|---|---|---|---|
| `@Tag` | 类 | `name`, `description` | `@Tag(name = "用户管理", description = "...")` |
| `@Operation` | 方法 | `summary` | `@Operation(summary = "创建用户")` |
| `@Parameter` | 参数 | `name`, `description` | `@Parameter(name = "id", description = "用户ID")` |
| `@RequestBody` | 参数 | `description`, `required` | `@RequestBody(description = "...", required = true)` |

### 7.2 @Schema 属性速查

| 属性 | 必填 | 说明 |
|---|---|---|
| `description` | **是** | 字段描述 |
| `example` | **是** | 示例值 |
| `requiredMode` | 推荐 | `REQUIRED` 或 `NOT_REQUIRED` |
| `allowableValues` | 枚举字段必填 | 允许值列表 |
| `defaultValue` | 有默认值时必填 | 默认值 |
