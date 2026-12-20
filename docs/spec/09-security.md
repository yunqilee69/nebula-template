# 安全规范

## 一、认证安全

### 1.1 密码存储

Nebula 采用 **BCrypt 加密算法**存储密码，不支持明文存储或其他弱加密方式。

**配置项**：
| 配置项 | 默认值 | 说明 | 约束 |
|---|---|---|---|
| `nebula.auth.password.salt-length` | `8` | BCrypt 盐值长度 | 最小 4，最大 31 |

**密码加密流程**：

```java
// ✅ 正确 - 使用 BCryptPasswordEncoder 加密
@Bean
public BCryptPasswordEncoder passwordEncoder() {
    int strength = authProperties.getPassword().getSaltLength();
    strength = Math.max(4, Math.min(31, strength)); // 强制范围约束
    return new BCryptPasswordEncoder(strength);
}

// 用户注册时加密密码
user.setPassword(passwordEncoder.encode(command.getPassword()));

// 用户登录时校验密码
if (!passwordEncoder.matches(password, user.getPassword())) {
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);
}
```

```
// ❌ 错误 - 使用明文存储
user.setPassword(command.getPassword());

// ❌ 错误 - 使用 MD5/SHA1 等弱加密
user.setPassword(DigestUtils.md5Hex(command.getPassword()));

// ❌ 错误 - 使用固定盐值
user.setPassword("fixed_salt_" + command.getPassword());
```

**密码强度校验**：

密码长度必须符合系统配置：

| 配置项 | 说明 | 示例 |
|---|---|---|
| `usernamePasswordMinLength` | 最小长度 | 6 |
| `usernamePasswordMaxLength` | 最大长度 | 20 |

```java
// ✅ 正确 - 注册时校验密码长度
private void validateUsernamePasswordLength(String password) {
    int minLength = authLoginConfigSupport.getUsernamePasswordMinLength();
    int maxLength = authLoginConfigSupport.getUsernamePasswordMaxLength();
    int actualLength = password != null ? password.length() : 0;
    if (actualLength < minLength || actualLength > maxLength) {
        throw new BusinessException(AuthErrorInfo.PASSWORD_LENGTH_INVALID);
    }
}
```

---

### 1.2 Token 管理

Nebula 采用 **UUID-based 不透明令牌（Opaque Token）**，而非 JWT 自描述令牌。

**令牌类型**：

| 类型 | 前缀 | 长度 | 用途 |
|---|---|---|---|
| Access Token | 无 | 36 位 UUID | 接口访问凭证 |
| Refresh Token | `rt_` | 39 位 | 刷新访问令牌 |

**令牌生成规则**：

```java
// ✅ 正确 - 使用 UUID 生成不透明令牌
public static String generateAccessToken() {
    return UUID.randomUUID().toString();
}

public static String generateRefreshToken() {
    return "rt_" + UUID.randomUUID().toString();
}
```

**令牌有效期配置**：

| 配置项 | 默认值 | 说明 |
|---|---|---|
| `nebula.auth.token.access-token-expire` | `7200` (2小时) | Access Token 有效期（秒） |
| `nebula.auth.token.refresh-token-expire` | `604800` (7天) | Refresh Token 有效期（秒） |
| `nebula.auth.token.header` | `Authorization` | Token 请求头名称 |

**令牌请求格式**：

```
Authorization: Bearer <access_token>

// ✅ 正确示例
Authorization: Bearer 550e8400-e29b-41d4-a716-446655440000

// ❌ 错误 - 缺少 Bearer 前缀
Authorization: 550e8400-e29b-41d4-a716-446655440000

// ❌ 错误 - 使用 JWT 格式
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

**令牌刷新流程**：

```java
// ✅ 正确 - 刷新令牌标准流程
public LoginResultDto refreshToken(String refreshToken) {
    // 1. 校验 refresh token 有效性
    UserContextDto existingSession = userCacheService.get(refreshToken);
    if (existingSession == null) {
        throw new BusinessException(AuthErrorInfo.UNAUTHORIZED);
    }
    
    // 2. 校验用户状态（是否被禁用）
    UserEntity user = userDAO.getById(existingSession.getId());
    if (user == null || user.getStatus() == 0) {
        throw new BusinessException(AuthErrorInfo.ACCOUNT_DISABLED);
    }
    
    // 3. 生成新令牌对
    String newAccessToken = AccessTokenGenerator.generateAccessToken();
    String newRefreshToken = AccessTokenGenerator.generateRefreshToken();
    
    // 4. 缓存新令牌，删除旧令牌
    UserContextDto userContext = buildUserContext(user);
    userCacheService.set(newAccessToken, userContext);
    userCacheService.set(newRefreshToken, userContext);
    userCacheService.delete(refreshToken);
    
    // 5. 返回新令牌对
    return buildLoginResult(newAccessToken, newRefreshToken);
}
```

**令牌撤销机制**：

```java
// ✅ 正确 - 登出时撤销令牌家族
public void logout(String cacheKey, String userId) {
    if (StringUtils.hasText(cacheKey)) {
        int revokedCount = userCacheService.deleteSessionFamily(cacheKey);
        log.info("用户会话家族已清除: accessToken={}, revokedCount={}", cacheKey, revokedCount);
    }
}

// ✅ 正确 - 撤销同一 accessToken 关联的所有会话
public int deleteSessionFamily(String cacheKey) {
    UserContextDto currentSession = get(cacheKey);
    if (currentSession == null) {
        return 0;
    }
    String currentAccessToken = currentSession.getAccessToken();
    List<String> sessionKeys = listEntries().stream()
        .filter(entry -> entry.value() instanceof UserContextDto userContext
            && currentSession.getId().equals(userContext.getId())
            && currentAccessToken.equals(userContext.getAccessToken()))
        .map(CacheEntryDescriptor::key)
        .toList();
    sessionKeys.forEach(this::delete);
    return sessionKeys.size();
}
```

---

### 1.3 登录安全防护

#### 1.3.1 账号锁定机制

Nebula 支持登录失败次数限制，超过阈值后自动锁定账号。

**配置项**：

| 配置项 | 说明 | 示例 |
|---|---|---|
| `usernameLoginFailMaxCount` | 最大失败次数 | 5 |
| `usernameLockTimeHours` | 锁定时长（小时） | 1 |

```java
// ✅ 正确 - 登录前检查锁定状态
private void validateUsernameLoginLockState(String username) {
    int maxFailCount = authLoginConfigSupport.getUsernameLoginFailMaxCount();
    if (maxFailCount <= 0) {
        return; // 未配置锁定策略，跳过
    }
    if (loginAttemptCacheService.isLocked(username)) {
        throw new BusinessException(AuthErrorInfo.ACCOUNT_LOCKED);
    }
}

// ✅ 正确 - 登录失败记录
private void recordLoginFailure(String username) {
    int maxFailCount = authLoginConfigSupport.getUsernameLoginFailMaxCount();
    if (maxFailCount <= 0) {
        return;
    }
    loginAttemptCacheService.recordFailure(username, maxFailCount, 
        authLoginConfigSupport.getUsernameLockTimeHours());
}

// ✅ 正确 - 登录成功后清除失败记录
loginAttemptCacheService.clearFailureState(username);
```

```
// ❌ 错误 - 登录失败后未记录
if (!passwordEncoder.matches(password, user.getPassword())) {
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);
    // 缺少 recordLoginFailure(username) 调用
}

// ❌ 错误 - 登录成功后未清除失败记录
loginAttemptCacheService.clearFailureState(username);  // 缺少这行
```

#### 1.3.2 密码校验错误统一

无论用户是否存在，密码错误都返回同一个业务错误码 `auth.10004` 和对应的本地化文案，避免账号枚举：

```java
// ✅ 正确 - 统一返回"用户名或密码错误"
UserEntity user = userDAO.getOneByUsername(username);
if (user == null) {
    log.warn("用户不存在: username={}", username);
    recordLoginFailure(username);
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);
}

if (!passwordEncoder.matches(password, user.getPassword())) {
    log.warn("密码错误: username={}", username);
    recordLoginFailure(username);
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);
}
```

```
// ❌ 错误 - 区分"用户不存在"和"密码错误"
if (user == null) {
    throw new BusinessException(AuthErrorInfo.USER_NOT_FOUND);  // 暴露账号信息
}
if (!passwordEncoder.matches(password, user.getPassword())) {
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);  // 可与上一分支区分
}
```

---

### 1.4 OAuth2 安全

#### 1.4.1 OAuth2 客户端管理

OAuth2 客户端密钥采用 BCrypt 加密存储：

```java
// OAuth2ClientEntity 数据结构
@Schema(description = "客户端密钥 (BCrypt加密)")
private String clientSecret;

// ✅ 正确 - 创建客户端时密钥需要加密
OAuth2ClientEntity client = new OAuth2ClientEntity();
client.setClientId(command.getClientId());
client.setClientSecret(passwordEncoder.encode(command.getClientSecret()));
```

**OAuth2 客户端字段规范**：

| 字段 | 类型 | 说明 | 安全要求 |
|---|---|---|---|
| `clientId` | `VARCHAR(100)` | 客户端标识 | 唯一，不可修改 |
| `clientSecret` | `VARCHAR(255)` | 客户端密钥 | BCrypt 加密存储 |
| `grantTypes` | `VARCHAR(500)` | 授权类型 | 必须，逗号分隔 |
| `scopes` | `VARCHAR(500)` | 授权范围 | 必须，逗号分隔 |
| `redirectUris` | `TEXT` | 重定向地址 | 必须，换行分隔 |
| `accessTokenValidity` | `INT` | Access Token 有效期（秒） | 必须，默认 7200 |
| `refreshTokenValidity` | `INT` | Refresh Token 有效期（秒） | 必须，默认 604800 |
| `status` | `SMALLINT` | 状态 | 0-禁用，1-启用 |

#### 1.4.2 OAuth2 提供商配置

Nebula 支持多种 OAuth2 提供商，配置要求：

**配置项结构**：

```yaml
nebula:
  auth:
    oauth2:
      enabled: true                      # OAuth2 总开关
      register-allowed: true             # 允许 OAuth2 注册
      # 新用户默认角色 / 组织走参数中心系统参数（login.oauth2.default-role-id /
      # login.oauth2.default-org-id），不是静态配置项；留空即不绑定。
      github:
        enabled: true
        client-id: github-client-id
        client-secret: xxx               # 加密存储或环境变量
        redirect-uri: https://example.com/api/auth/github/callback
      providers:
        wechat:
          enabled: true
          mini:                           # 小程序渠道，无浏览器重定向
            app-id: wx-mini-app-id
            app-secret: ${NEBULA_AUTH_WECHAT_MINI_APP_SECRET}   # 必须环境变量注入
          web:                            # 开放平台网站应用（网页扫码授权）
            app-id: wx-web-app-id
            app-secret: ${NEBULA_AUTH_WECHAT_WEB_APP_SECRET}
            redirect-uri: https://api.example.com/api/auth/wechat/web/callback
```

**微信登录的安全约束**：

- `session_key` 是加密密钥，**禁止落库、禁止进日志**；provider 只把它用于可能的解密，不写入 `provider_attributes`
- `code`、`openid`、`unionid` 在日志中一律脱敏（前 4 位 + `****` + 后 4 位）
- 小程序直连式登录没有 `state` 回跳，CSRF 防护由「code 一次性 + 5 分钟有效」与微信侧校验承担；不要为其复用绑定流程的 state 机制
- 网站应用（扫码）渠道与 GitHub 走同一套 `state` 机制，回调 state 一次性领取，避免重放
- 微信验证过的手机号可用于合并到既有账号（控制微信者即控制该手机号），属业界通行做法，但需产品侧知情

**State 参数防 CSRF**：

```java
// ✅ 正确 - OAuth2 登录使用 state 参数防 CSRF
String state = UUID.randomUUID().toString().replace("-", "");
oauth2BindStateCacheService.create(state, userId, providerId);
String authorizeUrl = UriComponentsBuilder.fromHttpUrl(provider.getAuthorizeUrl())
    .queryParam("appid", provider.getAppId())
    .queryParam("redirect_uri", provider.getRedirectUri())
    .queryParam("response_type", "code")
    .queryParam("scope", provider.getScope())
    .queryParam("state", state)
    .build(true)
    .toUriString();

// ✅ 正确 - 回调时校验 state
var stateValue = oauth2LoginStateCacheService.getByState(state);
if (stateValue == null) {
    throw new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS);
}
oauth2LoginStateCacheService.delete(state);
```

---

## 二、权限校验约定

### 2.1 权限模型

Nebula 采用 **RBAC + ABAC 混合模型**，支持三级主体授权：

**主体类型**：

| 类型 | 常量 | 说明 | 适用场景 |
|---|---|---|---|
| USER | `SUBJECT_TYPE_USER` | 用户直接授权 | 特殊用户单独授权 |
| ROLE | `SUBJECT_TYPE_ROLE` | 角色授权 | 按角色批量授权 |
| ORG | `SUBJECT_TYPE_ORG` | 组织授权 | 按组织批量授权 |

**资源类型**：

| 类型 | 常量 | 说明 |
|---|---|---|
| MENU | `RESOURCE_TYPE_MENU` | 菜单资源 |
| BUTTON | `RESOURCE_TYPE_BUTTON` | 按钮资源 |
| API | `RESOURCE_TYPE_API` | 接口资源（无界面控件、只做服务端准入） |
| Wildcard | `RESOURCE_TYPE_WILDCARD` | 通配资源（`*`） |

**权限效果**：

| 效果 | 常量 | 说明 |
|---|---|---|
| Allow | `EFFECT_ALLOW` | 允许访问 |
| Deny | `EFFECT_DENY` | 拒绝访问 |

**权限编码格式**：

```
权限编码 = resourceType:resourceCode:effect

// 示例
MENU:user-management:Allow       // 允许访问用户管理菜单
BUTTON:user-create:Allow         // 允许使用创建用户按钮
API:STORAGE_FILE_QUERY:Allow     // 允许调用登记为 STORAGE_FILE_QUERY 的接口
*:*:*                            // 全部权限（超级管理员）
```

**资源登记表**：三类资源各有一张登记表，权限记录的 `resourceId` 指向其中一行，
编码由该行的 `code` 解析而来（见 §2.2）。资源行是**授权数据**，写入时机必须是人的动作
（初始化 SQL 或管理端），框架不做代码扫描自动补行。

| 资源类型 | 登记表 | 关键字段 | 管理端 |
|---|---|---|---|
| MENU | `auth_menu` | `code` | 菜单管理 |
| BUTTON | `auth_button` | `code`、`menu_id`（必有界面归属） | 按钮管理 |
| API | `auth_api` | `code`、`module`（无界面归属，模块取自字典 `param_module`） | 接口管理 |

> **BUTTON 与 API 怎么选**：该权限码需要驱动前端控件显隐 → BUTTON；
> 只做服务端准入、前端没有对应控件 → API。同一个能力不要两边都登记，
> 否则授权树上会出现两个语义重复的码，而前端只认 BUTTON 那一个。

---

### 2.2 权限查询与聚合

权限查询遵循 **用户 -> 角色 -> 组织** 三级聚合：

```java
// ✅ 正确 - 权限聚合查询
public List<String> listPermissionCodesByUserId(String userId, 
    List<String> roleIds, List<String> orgIds) {
    List<PermissionEntity> allPermissions = new ArrayList<>();
    
    // 1. 查询用户直接权限
    if (userId != null) {
        LambdaQueryWrapper<PermissionEntity> userWrapper = new LambdaQueryWrapper<>();
        userWrapper.eq(PermissionEntity::getSubjectType, USER.getValue());
        userWrapper.eq(PermissionEntity::getSubjectId, userId);
        allPermissions.addAll(list(userWrapper));
    }
    
    // 2. 查询角色权限
    if (roleIds != null && !roleIds.isEmpty()) {
        LambdaQueryWrapper<PermissionEntity> roleWrapper = new LambdaQueryWrapper<>();
        roleWrapper.eq(PermissionEntity::getSubjectType, ROLE.getValue());
        roleWrapper.in(PermissionEntity::getSubjectId, roleIds);
        allPermissions.addAll(list(roleWrapper));
    }
    
    // 3. 查询组织权限
    if (orgIds != null && !orgIds.isEmpty()) {
        LambdaQueryWrapper<PermissionEntity> orgWrapper = new LambdaQueryWrapper<>();
        orgWrapper.eq(PermissionEntity::getSubjectType, ORG.getValue());
        orgWrapper.in(PermissionEntity::getSubjectId, orgIds);
        allPermissions.addAll(list(orgWrapper));
    }
    
    // 4. 转换为权限编码，去重
    return allPermissions.stream()
        .map(this::toPermissionCode)
        .distinct()
        .toList();
}
```

**权限编码转换**：

```java
// ✅ 正确 - 权限编码转换规则
private String toPermissionCode(PermissionEntity permission) {
    // 全部权限特殊处理
    if (PermissionConstants.RESOURCE_TYPE_WILDCARD.equals(permission.getResourceType())
            && PermissionConstants.WILDCARD.equals(permission.getResourceId())) {
        return PermissionConstants.FULL_PERMISSION_CODE; // "*:*:*"
    }
    // 普通权限编码
    return permission.getResourceType() + ":" 
        + resolveResourceCode(permission) + ":" 
        + permission.getEffect();
}

// ✅ 正确 - 资源编码解析（Menu/Button/Api）
private String resolveResourceCode(PermissionEntity permission) {
    if (PermissionConstants.RESOURCE_TYPE_MENU.equalsIgnoreCase(permission.getResourceType())) {
        MenuEntity menu = menuDAO.getById(permission.getResourceId());
        if (menu != null && StringUtils.hasText(menu.getCode())) {
            return menu.getCode();
        }
    }
    if (PermissionConstants.RESOURCE_TYPE_BUTTON.equalsIgnoreCase(permission.getResourceType())) {
        ButtonEntity button = buttonDAO.getById(permission.getResourceId());
        if (button != null && StringUtils.hasText(button.getCode())) {
            return button.getCode();
        }
    }
    if (PermissionConstants.RESOURCE_TYPE_API.equalsIgnoreCase(permission.getResourceType())) {
        ApiEntity api = apiDAO.getById(permission.getResourceId());
        if (api != null && StringUtils.hasText(api.getCode())) {
            return api.getCode();
        }
    }
    return permission.getResourceId();
}
```

---

### 2.3 API 权限校验

#### 2.3.1 Spring Security 权限注解

Nebula 支持 Spring Security 的 `@PreAuthorize` 注解进行接口权限控制：

```java
// ✅ 正确 - 使用权限编码校验
@PostMapping("/online-users/page")
@PreAuthorize("hasRole('ADMIN') or hasAuthority('" + PermissionConstants.FULL_PERMISSION_CODE + "')")
public ApiResult<PageResp<OnlineUserResp>> pageOnlineUsers(@RequestBody OnlineUserPageReq req) {
    // ...
}

// ✅ 正确 - 使用角色校验
@PostMapping("/users/create")
@PreAuthorize("hasRole('ADMIN')")
public ApiResult<UserDetailResp> createUser(@RequestBody CreateUserReq req) {
    // ...
}

// ✅ 正确 - 组合条件校验
@PostMapping("/sensitive-data")
@PreAuthorize("hasRole('ADMIN') and hasAuthority('data:read:Allow')")
public ApiResult<SensitiveDataResp> getSensitiveData() {
    // ...
}
```

```
// ❌ 错误 - 空注解（无权限控制）
@PostMapping("/users/delete")
public ApiResult<Void> deleteUser(@PathVariable String id) {
    // 缺少权限校验，任何人都可以删除用户
}

// ❌ 错误 - 使用硬编码字符串
@PreAuthorize("hasAuthority('user:delete')")
// 应使用常量：PermissionConstants.FULL_PERMISSION_CODE

// ❌ 错误 - 业务逻辑中硬编码角色
if ("ADMIN".equals(user.getRoleCode())) {
    // ...
}
// 应使用 Spring Security 权限注解或权限编码列表判断
```

#### 2.3.2 权限编码校验

业务逻辑中可通过权限编码列表判断：

```java
// ✅ 正确 - 通过权限编码列表判断
List<String> permissions = userContext.getPermissionCodeList();
if (permissions.contains(PermissionConstants.FULL_PERMISSION_CODE)) {
    // 超级管理员，拥有全部权限
}
if (permissions.contains("MENU:user-management:Allow")) {
    // 有用户管理菜单权限
}
```

#### 2.3.3 客户端接口面准入（client scope）

权限码（按钮权限与接口权限）回答「这个操作需要什么权限」，但它**只对加了注解的方法生效**
（`@NebulaPermission` / `@NebulaApiPermission`，见 §2.3.1 与 `ButtonPermissionChecker`）。
客户端作用域补的是另一层：**这一整类客户端能到哪**，粗粒度、默认拒绝、不依赖逐接口维护。

判定入口是 `ClientScopeInterceptor`（`/api/**`），顺序固定为：作用域 → 按钮权限。顺序不可调换——
作用域更粗且默认拒绝，先判才能让被拦的请求报出正确的原因（`auth.18003` 而不是 `auth.18002`）。

**三条独立要求，新增接口时都要满足，缺一条接口就不可达、挡不住或授不出去**：

1. 新增**写/管理**接口必须带权限码注解，否则任何已登录账号都能调——这是 §6.3 的禁止项。
   用哪个注解取决于是否需要界面控件：**需要**（按钮显隐）用 `@NebulaPermission`（常量放该模块的
   `*ButtonCodes`，行登记在 `auth_button`）；**不需要**、只做服务端准入用 `@NebulaApiPermission`
   （常量放该模块的 `*ApiCodes`，行登记在 `auth_api`）。全项目禁止新增 `AuditButtonCodes` 这类
   "名字叫 Button 其实是接口"的常量。
2. 新增**面向受限客户端**的接口必须同步该作用域的 `allow` 白名单，否则默认不可达（表现为 `auth.18003`）。
   白名单是配置、不是注解——不登记就等于不开放，这是有意的。
3. 新增的权限码必须在 `auth_button` / `auth_api` 里有登记行（初始化 SQL 或管理端「按钮管理」
   「接口管理」页）。**注解与登记行是两份数据，不会自动同步**：只有注解没有行时，管理端看不到、
   授不出去，而该端点对非 ADMIN / SUPER_ADMIN 一律静默拒绝。漂移的兜底见下方"登记对账"。

**面向当前用户的接口不加权限码**：`/announcements/current/**`、`/site-messages/**`、`/profile*`、
`/frontend/preferences/**` 等靠登录态与 `userId` 过滤，加了权限码反而会让普通用户看不到自己的消息。
各模块的 `*ButtonPermissionCoverageTest` 用反向断言守住这条边界：任何映射端点必须带码，
或显式登记在"有意免权限"白名单并说明理由。

**登记对账（漂移可见化）**：`ApiRegistryReconciliationService` 从 MVC 的
`RequestMappingHandlerMapping` 读出所有端点的注解，与管理端的「接口管理 → 权限登记对账」页对照，
只报两个能给出精确结论的问题——**未登记**（代码声明了码、登记表里没有行）与**未使用**
（`auth_api` 里有行、代码里没有引用）。它**只读、不写库**：补行是人的动作。
`nebula.auth.permission.strict-registry=true` 时，启动期发现"未登记"直接失败
（错误码 `auth.18006`），建议只在预发与 CI 打开；默认只打 WARN。
remote 模式下该服务只能看到本服务的 controller，对账不完整，这是已知范围限制。

**失败取态（两种情形相反，禁止互相套用）**：

| 情形 | 取态 | 理由 |
|---|---|---|
| Resolver 抛异常 / 拦截器内部异常 | **拒绝**（fail-closed） | 安全边界出问题时宁可挡住 |
| Resolver 返回的作用域未在配置中声明 | 按 `default-scope` 处理并记 WARN | 这是配置缺失而非安全未知；按拒绝处理会让一次漏配导致整类客户端不可用 |

**默认不改变现有行为**：`default-scope` 默认 `INTERNAL`（不限制），框架默认
`DefaultClientScopeResolver` 恒返回它。只有业务侧显式提供 `IClientScopeResolver` 把某类账号判为
受限作用域之后才开始拦截。业务实现**必须**显式声明 `@Order` 且小于 `Ordered.LOWEST_PRECEDENCE`，
否则与默认实现同级、判定顺序不确定，启动期直接失败（`auth.18004`）。

**灰度**：`nebula.auth.client-scope.dry-run=true` 时命中拒绝规则只记 WARN 日志、仍放行。
生产建议先 dry-run 观察，确认无误拦再切拒绝。

```yaml
nebula:
  auth:
    client-scope:
      enabled: true
      dry-run: false
      default-scope: INTERNAL
      scopes:
        CUSTOMER:
          allow:
            - /api/client/**
            - /api/frontend/init
```

---

### 2.4 权限变更同步

权限变更后需要及时同步到用户会话：

**权限更新时间戳机制**：

```java
// ✅ 正确 - 权限变更时更新时间戳
public void updatePermission(UpdatePermissionCommand command) {
    // ... 更新权限逻辑
    // 触发 UserPermissionChangedEvent
    eventPublisher.publish(new UserPermissionChangedEvent(userId));
}

// ✅ 正确 - 事件处理器更新用户时间戳
@EventHandler
public void handle(UserPermissionChangedEvent event) {
    UserEntity user = userDAO.getById(event.getUserId());
    user.setPermissionUpdatedAt(System.currentTimeMillis());
    userDAO.updateById(user);
}

// ✅ 正确 - Token Filter 校验权限新鲜度
private UserContextDto validateAndRefreshUserSnapshot(String token, 
    UserContextDto sessionUser) {
    long sessionPermissionUpdatedAt = sessionUser.getPermissionUpdatedAt() != null 
        ? sessionUser.getPermissionUpdatedAt() : 0L;
    
    // 查询数据库中的最新权限时间戳
    Long cachedPermTs = dynamicCacheService.get(
        SessionCacheNames.AUTH_USER_PERM_TS, userId, Long.class);
    
    if (cachedPermTs != null && cachedPermTs <= sessionPermissionUpdatedAt) {
        return sessionUser; // 权限未变更，继续使用缓存
    }
    
    UserEntity dbUser = userDAO.getById(userId);
    long dbPermissionUpdatedAt = dbUser.getPermissionUpdatedAt() != null 
        ? dbUser.getPermissionUpdatedAt() : sessionPermissionUpdatedAt;
    
    if (dbPermissionUpdatedAt > sessionPermissionUpdatedAt) {
        // 权限已变更，撤销陈旧会话
        int revokedCount = userCacheService.deleteSessionFamily(token);
        log.info("检测到权限时间戳过期，拒绝使用陈旧会话: token={}, revokedSessions={}",
            token, revokedCount);
        return null;
    }
    
    return sessionUser;
}
```

---

## 三、敏感数据处理

### 3.1 密码脱敏

**日志脱敏规范**：

```java
// ✅ 正确 - 日志不记录密码明文
log.info("用户登录请求: username={}", command.getUsername());

// ❌ 错误 - 日志记录密码明文
log.info("用户登录请求: username={}, password={}", command.getUsername(), command.getPassword());
```

**响应脱敏规范**：

```java
// ✅ 正确 - 响应不返回密码字段
public class UserDetailResp {
    private String id;
    private String username;
    private String nickname;
    // 不包含 password 字段
}

// ❌ 错误 - 响应返回密码字段
public class UserDetailResp {
    private String password;  // 禁止返回密码
}
```

---

### 3.2 OAuth2 密钥脱敏

**客户端密钥存储脱敏**：

```java
// ✅ 正确 - clientSecret 使用 BCrypt 加密存储
OAuth2ClientEntity client = new OAuth2ClientEntity();
client.setClientSecret(passwordEncoder.encode(command.getClientSecret()));

// ✅ 正确 - 详情接口不返回 clientSecret
public OAuth2ClientDetailDto convertToDTO(OAuth2ClientEntity client) {
    OAuth2ClientDetailDto dto = new OAuth2ClientDetailDto();
    dto.setClientId(client.getClientId());
    dto.setClientName(client.getClientName());
    // 不返回 clientSecret
    return dto;
}
```

```
// ❌ 错误 - 返回 clientSecret 明文
dto.setClientSecret(client.getClientSecret());

// ❌ 错误 - 创建时未加密存储
client.setClientSecret(command.getClientSecret());
```

**配置文件敏感信息保护**：

```yaml
# ✅ 正确 - 使用环境变量存储敏感配置
nebula:
  auth:
    oauth2:
      github:
        client-secret: ${GITHUB_CLIENT_SECRET}

# ❌ 错误 - 配置文件直接写敏感信息
nebula:
  auth:
    oauth2:
      github:
        client-secret: abc123def456  # 明文存储
```

---

### 3.3 用户敏感信息脱敏

**手机号/邮箱脱敏**（建议实现）：

```java
// ✅ 正确 - 手机号脱敏展示
public String maskPhone(String phone) {
    if (phone == null || phone.length() < 7) {
        return phone;
    }
    return phone.substring(0, 3) + "****" + phone.substring(phone.length() - 4);
}

// ✅ 正确 - 邮箱脱敏展示
public String maskEmail(String email) {
    if (email == null || !email.contains("@")) {
        return email;
    }
    int atIndex = email.indexOf("@");
    if (atIndex <= 2) {
        return email;
    }
    return email.substring(0, 2) + "***" + email.substring(atIndex);
}
```

---

### 3.4 敏感字段落库加密

数据库里的敏感值（`sys_param.param_value` 中的 SMTP 授权码、初始化密码等）靠环境变量解决不了：它们会进备份、进 Binlog、进只读副本、进缓存。这一层由 `nebula-base-crypto` 承担——逐行声明 `sys_param.is_encrypted` 即自动加解密，业务代码零改动（密钥走 `nebula.crypto.keys` 配置，来源不做强制，推荐环境变量注入）。

**保护边界（必须写明，避免被理解成"全防"）**：

| 场景 | 是否覆盖 |
|---|---|
| 数据库文件、备份、Binlog、只读副本泄露 | ✅ 覆盖：落库即密文 |
| 日志、审计快照、缓存泄露 | ✅ 覆盖：见下方规则 |
| 主机 / 应用进程被攻陷 | ❌ **不覆盖**：密钥在进程内存里，能读内存即能解密。该边界需要 KMS / HSM / 独立密钥服务，不在本能力范围内 |
| 同时拿到数据库与环境变量 | ❌ 不覆盖：若两者由同一套权限管辖，加密只提高攻击成本，不构成隔离 |

**硬性规则**：

- ❌ 加密列参与 `WHERE` / `ORDER BY` / `GROUP BY` / `JOIN` 条件，或建唯一索引。密文带随机 IV，同值两次密文不同，等值、排序、分组结果都是错的；唯一性只能由自然键（如 `param_key`）保证。
  - 例外：迁移/运维脚本可以按 `enc:` 前缀筛选（`param_value NOT LIKE 'enc:%'`）判定迁移状态——它读的是格式标记，不是值语义。
- ❌ 在 Service 之上再给参数值加一层缓存。参数模块的 `@Cacheable` 落在 Dao 层，缓存里存的是密文；缓存到 Service 之上等于把解密后的明文写进 Redis。
- ❌ 密钥出现在**数据库、日志、审计快照或异常消息**里，或出现在**随仓库分发的默认配置**中。⚠️ 部署侧自己的配置文件（不进仓库）直接写值不禁止、框架也不校验来源，但会失去"密钥不随配置流转"的好处——写进镜像层、备份或 Git 历史就会一起扩散（见 `docs/spec/10-config.md` §6.1 与 §9.4）。
- ❌ 管理端接口回传机密参数的密文或明文：只回"是否已配置"布尔，值与密文都不下发。
- 对象存储凭据（`storage.backend.access-key` / `storage.backend.secret-key`）与 SMTP 授权码同口径：落库必须 `is_encrypted=1`，参数管理接口只接受写入、不回显；`application.yml` / 环境变量只是当前租户从未保存过该参数时的兜底来源，一旦租户保存即以其为准。
- ❌ 用 `TypeHandler` / MyBatis 拦截器做整列透明加解密：全局 String 注册会加密一切；`Wrapper` 条件绑定不经字段 typeHandler；`UpdateWrapper.set()` 绕过实体直接写库、静默写明文。

**一致性规则（写意图 vs 存储事实）**：

- `is_encrypted` 是**写意图**：声明"这一行的值该不该是密文"，由数据行决定，不做全局开关。
- `enc:` 前缀是**存储事实**：读取端永远以它为准。
- 两者不一致时按事实处理，并且**只允许一种方向的安全降级**：标记为 1 但值仍是明文（迁移窗口内）→ 返回明文并记 ERROR，下次写入自动加密；标记为 0 但值是密文 → 按密文解密返回。任何一侧都不允许出现"把密文当明文用"或"把明文当密文存"。

**启动期行为**：

- 密钥配置非法（标识为空/重复、secret 长度不符、`active-key-id` 指向不存在的密钥）→ **启动失败**（`crypto.01030006`），避免"以为加密了其实没有"。
- `keys` 为空 → **允许启动**（打 WARN）：升级窗口内不能因为密钥未下发就让应用起不来；但此时写非空的加密值必定失败（`crypto.01030001`），**绝不静默落明文**。

---

## 四、安全过滤链

### 4.1 双链式安全配置

Nebula 采用双 SecurityFilterChain 配置，分离公开接口和受保护接口：

**公开接口链（Order=1）**：

```java
@Bean
@Order(1)
public SecurityFilterChain publicSecurityFilterChain(HttpSecurity http,
    RequestMatcher authExclusionRequestMatcher) throws Exception {
    http
        .securityMatcher(authExclusionRequestMatcher)
        .csrf(csrf -> csrf.disable())
        .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(auth -> auth.anyRequest().permitAll());
    return http.build();
}
```

**受保护接口链（Order=2）**：

```java
@Bean
@Order(2)
public SecurityFilterChain protectedSecurityFilterChain(HttpSecurity http,
    OpaqueTokenAuthenticationFilter opaqueTokenAuthenticationFilter) throws Exception {
    http
        .csrf(csrf -> csrf.disable())
        .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(auth -> auth.anyRequest().authenticated())
        .addFilterBefore(opaqueTokenAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
    return http.build();
}
```

---

### 4.2 白名单接口

**固定白名单**：

| 接口 | 说明 |
|---|---|
| `/api/auth/get-auth-config` | 认证配置获取 |
| `/api/auth/login` | 登录接口 |
| `/api/auth/register` | 注册接口 |
| `/api/auth/refresh` | Token 刷新 |
| `/api/auth/wechat/*` | 微信 OAuth2 相关接口 |
| `/api/frontend/init` | 前端初始化 |
| `/api/frontend/app-release/check` | 客户端版本检查（升级提示须早于登录才能生效，含强制升级的阻断） |
| `/api/storage/download-signed` | 签名下载 |
| `/v3/api-docs/*` | OpenAPI 文档 |
| `/swagger-ui/*` | Swagger UI |
| `/actuator/*` | 监控端点 |
| `/error` | 错误页面 |
| `/health` | 健康检查 |

> **下载位置接口不进入白名单**：`GET /api/storage/download-location` 与 `/api/storage/download` 一样要求登录态与
> `STORAGE_FILE_QUERY` 权限。定位方式为 `fileId` 或 `sourceEntity` + `sourceId` 二选一，两种方式返回的都是数组。
> 对象存储直连开启时，它返回的预签名直链本身即下载凭据（凭据在查询串、短时有效），
> 因此**禁止将直链写入日志、审计快照或错误响应**；直链有效期应尽量短（见 10-config 5.4）。

**追加白名单配置**：

```yaml
nebula:
  auth:
    excludedPaths:
      - /api/public/**
      - /api/anon/**
```

---

### 4.3 Token 认证过滤器

**OpaqueTokenAuthenticationFilter 处理流程**：

```
1. 解析 Authorization Header
   ↓
2. 从缓存查询 UserContextDto
   ↓
3. 校验权限新鲜度（permissionUpdatedAt）
   ↓
4. 校验用户状态（status == 1）
   ↓
5. 构建 OpaqueAuthenticationToken
   ↓
6. 设置 SecurityContext
   ↓
7. 设置 CurrentUserContext
   ↓
8. 继续过滤器链
```

**权限转换规则**：

```java
// ✅ 正确 - 角色添加 ROLE_ 前缀，权限保持原样
private static List<GrantedAuthority> convertToAuthorities(UserContextDto user) {
    List<GrantedAuthority> authorities = new ArrayList<>();
    
    // 角色：加上 ROLE_ 前缀（如：ROLE_ADMIN）
    if (user.getRoleCodeList() != null) {
        user.getRoleCodeList().forEach(roleCode -> 
            authorities.add(() -> "ROLE_" + roleCode));
    }
    
    // 权限：保持原样（如：MENU:user-management:Allow）
    if (user.getPermissionCodeList() != null) {
        user.getPermissionCodeList().forEach(permissionCode -> 
            authorities.add(() -> permissionCode));
    }
    
    return authorities;
}
```

---

## 五、OAuth2 Provider 安全规范

OAuth2 Provider 插件实现需遵守以下安全规则：

| 规则 | 说明 | 违反后果 |
|---|---|---|
| 敏感字段禁止明文存储 | `access_token`、`refresh_token`、`session_key` 不得写入数据库字段或普通日志 | 泄露用户凭证 |
| 外部 API 异必转换 | 调用外部 API 必须捕获网络异常，转换为业务异常 | 暴露内部错误信息 |
| 标识脱敏 | 授权码、openid、unionid 等标识写日志时必须脱敏 | 泄露用户身份 |
| 响应字段校验 | Provider 必须校验外部响应必要字段，例如 `openid` | 处理无效数据 |
| 绑定表唯一约束 | OAuth2 登录绑定表必须依赖 `(provider_id, provider_user_id)` 唯一约束防止重复绑定 | 数据一致性异常 |

**实现示例**：

```java
// ✅ 正确 - 敏感字段不写入 attributes
private String buildAttributes(Map<String, Object> source) {
    Map<String, Object> attributes = new LinkedHashMap<>();
    attributes.put("openId", source.get("openid"));
    attributes.put("unionId", source.get("unionid"));
    attributes.put("scope", source.get("scope"));
    // 不包含 access_token、refresh_token、session_key
    return objectMapper.writeValueAsString(attributes);
}

// ✅ 正确 - 外部 API 异常转换
try {
    ResponseEntity<Map> response = restTemplate.getForEntity(url, Map.class);
    // ...
} catch (RestClientException e) {
    log.error("OAuth2 API 网络异常: {}", e.getMessage());
    throw new OAuth2ProviderException(NETWORK_ERROR, "外部API调用失败", e);
}

// ✅ 正确 - openid 脱敏
private String mask(String value) {
    if (value == null || value.length() < 8) {
        return "***";
    }
    return value.substring(0, 4) + "****" + value.substring(value.length() - 4);
}
log.info("OAuth2 身份解析成功: openid={}", mask(identity.getProviderUserId()));

// ✅ 正确 - 响应字段校验
if (!hasText(body.get("openid"))) {
    throw new OAuth2ProviderException(INVALID_RESPONSE, "响应缺少必要字段");
}
```

```
// ❌ 错误 - 敏感字段写入数据库
attributes.put("access_token", source.get("access_token"));
identity.setProviderAttributes(objectMapper.writeValueAsString(attributes));

// ❌ 错误 - 网络异常未转换
RestClientException 直接抛出，未包装为业务异常

// ❌ 错误 - openid 明文日志
log.info("OAuth2 身份解析成功: openid={}", body.get("openid"));

// ❌ 错误 - 响应未校验
未检查 openid 是否存在，直接使用 body.get("openid")
```

---

## 六、禁止行为

### 6.1 密码安全禁止

- ❌ 使用明文存储密码
- ❌ 使用 MD5/SHA1 等弱加密算法
- ❌ 使用固定盐值加密
- ❌ 在日志中记录密码明文
- ❌ 在响应中返回密码字段
- ❌ 密码长度未校验

### 6.2 Token 安全禁止

- ❌ 使用 JWT 自描述令牌（应使用 UUID opaque token）
- ❌ Token 未设置有效期
- ❌ Refresh Token 未单独管理
- ❌ 登出时未撤销令牌家族
- ❌ Token 前缀使用非标准格式（应使用 `Bearer`）

### 6.3 权限校验禁止

- ❌ 接口无权限校验（写/管理接口应使用 `@NebulaPermission` / `@NebulaApiPermission`，框架预置的角色/权限组合校验用 `@PreAuthorize`；匿名接口必须登记在 `AuthProperties` 固定放行名单）
- ❌ 业务逻辑硬编码角色判断
- ❌ 权限变更未同步用户时间戳
- ❌ 使用硬编码字符串校验权限（应使用常量）
- ❌ 超级管理员判断未使用 `FULL_PERMISSION_CODE`
- ❌ 数据平面接口接受 `tenantId` 参数，或在租户会话里写 `tenant_id='0'` 的平台行；平台行只能由控制平面经 `PlatformConfigStore` 写入
- ❌ 新增写/管理接口不加权限码注解（受限客户端与低权限内部用户都挡不住）
- ❌ 新增面向受限客户端的接口未同步该作用域的 `allow` 白名单（接口默认不可达，表现为 `auth.18003`）
- ❌ 新增权限码只在代码里加注解、不在 `auth_button` / `auth_api` 登记（管理端授不出去，非超管角色被静默拒绝）
- ❌ 把接口权限码写成 `*ButtonCodes` 常量（会诱导后来者去 `auth_button` 里登记、并误用于前端控件显隐；应放 `*ApiCodes`）
- ❌ 在 `ApiRegistryReconciliationService` 里自动补写登记行（登记属于授权数据，写入必须是人的动作）
- ❌ 调整作用域与按钮权限的判定顺序（作用域必须先判，见 §2.3.3）

### 6.4 OAuth2 安全禁止

- ❌ OAuth2 客户端密钥明文存储
- ❌ OAuth2 回调未校验 state 参数
- ❌ 配置文件直接写敏感信息（应使用环境变量）
- ❌ OAuth2 详情接口返回 clientSecret

### 6.5 登录安全禁止

- ❌ 登录失败返回不同错误信息（应统一返回"用户名或密码错误"）
- ❌ 登录失败未记录失败次数
- ❌ 登录成功未清除失败记录
- ❌ 账号锁定未配置时长

### 6.6 移动推送与设备安全禁止

- ❌ 移动推送凭据（APNs 私钥、HMS / 厂商 AppSecret、聚合通道密钥）写入配置库或仓库（只走环境变量）
- ❌ 在日志中打印完整的推送 token（`pushToken` 可定位到具体设备，属个人数据；排障用 `deviceId`）
- ❌ 推送正文或标题携带敏感业务数据（金额、身份信息、完整单据明细）——通知栏在锁屏上可见
- ❌ 推送扇出不按 `userId` 过滤设备（跨用户投递即串号泄露）
- ❌ 设备归属取自请求体（只能取自登录态；否则任何登录用户都能改他人设备）
- ❌ 用户注销设备后保留 `pushToken`（无正当用途，只扩大个人数据泄露面）
- ❌ 把"服务端配置事故"当作"token 失效"回收设备（如 topic 配错、自身 JWT 过期；会一次刷空设备表）
- ❌ 推送投递失败向上抛出并回滚业务事务（推送是提醒而非业务载体）

### 6.7 敏感字段加密禁止

- ❌ 加密列（`is_encrypted=1` 的行）参与 `WHERE` / `ORDER BY` / `GROUP BY` / 唯一索引（见 §3.4）
- ❌ 在 Service 之上给参数值再加一层缓存（会把解密后的明文写进 Redis）
- ❌ 加密密钥写入数据库、日志、审计快照，或提交进随仓库分发的默认配置（部署侧配置文件直接写值不禁止，但不推荐）
- ❌ 写路径缺密钥时静默落明文（必须报 `crypto.01030001`）
- ❌ 管理端接口回传机密参数的密文或明文（只回"是否已配置"）
- ❌ 对象存储 AK/SK 以明文落 `sys_param`，或通过参数管理接口回显（只回"是否已配置"）
- ❌ 用 `TypeHandler` / MyBatis 拦截器做整列透明加解密
- ❌ 在更新接口上接受 `encrypted` 字段（标记属数据变更，只能随创建或 DDL 决定）

---

## 七、速查表

### 7.1 Token 配置速查

| 配置项 | 默认值 | 说明 |
|---|---|---|
| `nebula.auth.token.access-token-expire` | `7200` | Access Token 有效期（秒） |
| `nebula.auth.token.refresh-token-expire` | `604800` | Refresh Token 有效期（秒） |
| `nebula.auth.token.header` | `Authorization` | Token 请求头 |
| `nebula.auth.password.salt-length` | `8` | BCrypt 盐值长度（4-31） |

### 7.2 权限编码速查

| 编码格式 | 示例 | 说明 |
|---|---|---|
| `resourceType:resourceCode:effect` | `MENU:user-management:Allow` | 菜单权限 |
| `resourceType:resourceCode:effect` | `BUTTON:user-create:Allow` | 按钮权限 |
| `resourceType:resourceCode:effect` | `API:STORAGE_FILE_QUERY:Allow` | 接口权限（仅服务端准入） |
| `*:*:*` | `*:*:*` | 全部权限（超级管理员） |

### 7.3 权限注解速查

| 注解用法 | 示例 | 适用场景 |
|---|---|---|
| `hasRole('ADMIN')` | `@PreAuthorize("hasRole('ADMIN')")` | 角色校验 |
| `hasAuthority('code')` | `@PreAuthorize("hasAuthority('MENU:user:Allow')")` | 权限编码校验 |
| `hasRole('ADMIN') or hasAuthority('*:*:*')` | 组合校验 | 管理接口 |
| `@NebulaPermission(ButtonCodes.X)` | `@NebulaPermission(NotifyButtonCodes.NOTIFY_SEND)` | 需要界面控件的写/管理接口（前端按钮显隐 + 服务端准入） |
| `@NebulaApiPermission(ApiCodes.X)` | `@NebulaApiPermission(StorageApiCodes.STORAGE_FILE_QUERY)` | 无界面控件、只做服务端准入的接口（登记在 `auth_api`） |
| 客户端作用域 | `nebula.auth.client-scope.scopes.<SCOPE>.allow` | 受限客户端的粗粒度接口面（默认拒绝，§2.3.3） |
| 登记严格校验 | `nebula.auth.permission.strict-registry` | `true` 时启动期发现未登记权限码即失败（`auth.18006`），建议只在预发/CI 开 |

### 7.4 登录安全配置速查

| 配置项 | 说明 | 示例值 |
|---|---|---|
| `usernameLoginFailMaxCount` | 最大失败次数 | `5` |
| `usernameLockTimeHours` | 锁定时长（小时） | `1` |
| `usernamePasswordMinLength` | 密码最小长度 | `6` |
| `usernamePasswordMaxLength` | 密码最大长度 | `20` |

### 7.5 OAuth2 配置速查

| 配置项 | 说明 | 必填 |
|---|---|---|
| `nebula.auth.oauth2.enabled` | OAuth2 总开关 | 是 |
| `nebula.auth.oauth2.register-allowed` | 允许 OAuth2 注册 | 否 |
| `nebula.auth.oauth2.github.enabled` | GitHub 开关 | 是 |
| `nebula.auth.oauth2.github.client-id` | GitHub Client ID | 是 |
| `nebula.auth.oauth2.github.client-secret` | GitHub Client Secret | 是 |
| `nebula.auth.oauth2.providers.wechat.enabled` | 微信登录开关（网站应用扫码 + 小程序两渠道共用） | 否 |
| `nebula.auth.oauth2.providers.wechat.mini.app-id` | 小程序 AppID | 启用小程序渠道时必填 |
| `nebula.auth.oauth2.providers.wechat.mini.app-secret` | 小程序 AppSecret | 启用小程序渠道时必填 |
| `nebula.auth.oauth2.providers.wechat.web.app-id` | 网站应用（扫码）AppID | 启用网站应用渠道时必填 |
| `nebula.auth.oauth2.providers.wechat.web.app-secret` | 网站应用（扫码）AppSecret | 启用网站应用渠道时必填 |
| `nebula.auth.oauth2.providers.wechat.web.redirect-uri` | 扫码回调地址 | 启用网站应用渠道时必填 |

微信 `app-secret` 必须通过环境变量注入（`NEBULA_AUTH_WECHAT_MINI_APP_SECRET` / `NEBULA_AUTH_WECHAT_WEB_APP_SECRET`），禁止提交到仓库。

### 7.6 白名单接口速查

| 类型 | 接口 | 说明 |
|---|---|---|
| 固定 | `/api/auth/login` | 登录 |
| 固定 | `/api/auth/register` | 注册 |
| 固定 | `/api/auth/refresh` | Token 刷新 |
| 固定 | `/api/auth/wechat/mini-login` | 微信小程序登录（小程序直连，无重定向） |
| 固定 | `/api/auth/wechat/web/*` | 微信网站应用扫码登录（重定向式，与 GitHub 同一套 state 机制） |
| 固定 | `/v3/api-docs/*` | API 文档 |
| 配置 | `/api/public/**` | 自定义公开接口 |

### 7.7 权限变更流程速查

```
1. 权限变更操作
   ↓
2. 发布 UserPermissionChangedEvent
   ↓
3. 更新 UserEntity.permissionUpdatedAt
   ↓
4. Token Filter 校验时间戳
   ↓
5. 检测陈旧会话
   ↓
6. 撤销令牌家族
   ↓
7. 用户需重新登录
```

### 7.8 密码校验流程速查

```
1. 检查账号锁定状态
   ↓
2. 查询用户信息
   ↓
3. BCrypt.matches() 校验
   ↓
4. 失败：记录失败次数
   ↓
5. 成功：清除失败记录
   ↓
6. 检查用户状态（status == 1）
   ↓
7. 生成 Token 对
   ↓
8. 缓存 UserContextDto
```

### 7.9 Token 刷新流程速查

```
1. 校验 refresh token 存在
   ↓
2. 查询缓存 UserContextDto
   ↓
3. 校验用户状态
   ↓
4. 生成新 access token
   ↓
5. 生成新 refresh token
   ↓
6. 缓存新 Token 对
   ↓
7. 删除旧 Token 对
   ↓
8. 返回新 Token 信息
```

### 7.10 权限聚合查询速查

| 主体类型 | 查询条件 | 说明 |
|---|---|---|
| USER | `subjectType=USER, subjectId=userId` | 用户直接权限 |
| ROLE | `subjectType=ROLE, subjectId IN roleIds` | 角色权限 |
| ORG | `subjectType=ORG, subjectId IN orgIds` | 组织权限 |
| 聚合结果 | `用户权限 + 角色权限 + 组织权限` | 去重后权限编码列表 |

### 7.11 敏感字段加密速查

| 配置项 / 约定 | 说明 |
|---|---|
| `nebula.crypto.algorithm` | 写路径算法名，默认 `aes-gcm`（AES-256-GCM） |
| `nebula.crypto.active-key-id` | 写路径密钥标识，默认 `1`；读取按密文自带的 keyId 选密钥 |
| `nebula.crypto.keys[].secret` | 密钥材料（Base64 编码的 32 字节）；推荐 `${NEBULA_CRYPTO_KEY_*}` 占位符注入，也可直接写值（来源不做强制、不校验） |
| 生成密钥 | `openssl rand -base64 32` |
| 落库格式 | `enc:v1:aes-gcm:<keyId>:<base64url(iv ‖ ciphertext ‖ tag)>` |
| 声明加密 | `sys_param.is_encrypted = 1`（逐行；仅创建接口可声明，更新接口不含该字段） |
| 轮换 / 回滚 | 见 `nebula-base/nebula-base-crypto/README.md`（切 `active-key-id` → 跑 `param.encrypt.rekey` 作业 → 清零后下线旧密钥） |
| 存量回填 | 调度任务 `param.encrypt.backfill`（幂等，完成即停用） |

### 数据范围约定

Nebula 数据范围与功能权限分离：

- `auth_permission.scope` 表示操作范围，例如 `READ`、`WRITE`、`EXPORT`、`ALL`。
- `auth_data_scope.data_scope` 表示数据行范围，例如 `SELF`、`DEPT`、`DEPT_AND_CHILDREN`、`CUSTOM_DEPT`、`ALL`。
- 默认数据范围为 `SELF`，禁止默认 `ALL`。
- 数据范围绑定业务资源类型 `resource_type`，例如 `ORDER`、`CUSTOMER`、`CONTRACT`。
- `CUSTOM_DEPT` 必须配置至少一个组织 ID，并以英文逗号分隔形式存储在 `auth_data_scope.scope_value`。
- v1 不支持 `CUSTOM_USER`。
