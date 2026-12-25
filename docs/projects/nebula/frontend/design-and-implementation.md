# Nebula Frontend 设计与实现

## 1. 设计目标

`nebula-frontend` 解决的不是单一“给前端返回一份配置”这么简单的问题，而是要同时解决下面几类系统级需求：

- 前端启动时需要哪些平台配置
- 登录页初始化配置如何与认证模块对齐
- 用户切换语言、主题和布局后如何持久化偏好
- 平台级默认值如何与用户个性化偏好区分
- 动态缓存如何可视化展示并支持精确删除
- 单体与微服务模式下如何复用同一套前端契约

因此它的设计是“**参数中心承载平台默认配置 + 独立表承载用户偏好 + 动态缓存治理视图 + local/remote 可切换接入方式**”的组合。

---

## 2. 分层结构

### 2.1 `nebula-frontend-api`

这一层定义稳定契约，主要包括：

- `IFrontendService`
- `FrontendInitDto`
- `FrontendConfigDto`
- `FrontendPreferenceDto`
- `FrontendThemeCatalogDto`
- `FrontendCacheDto` / `FrontendCacheEntryDto`
- `SaveFrontendConfigCommand`
- `SwitchFrontendLocaleCommand` / `SwitchFrontendThemeCommand` / `SwitchFrontendLayoutCommand`
- `FrontendErrorInfo`

它的意义是让前端页面、local 层和 remote 层围绕同一套初始化与设置契约协作。

### 2.2 `nebula-frontend-core`

核心实现层主要承载：

- 前端初始化配置拼装
- 平台级前端配置读取与保存
- 用户偏好读写
- 主题、语言、布局合法性校验
- 动态缓存查询与删除

### 2.3 `nebula-frontend-local`

这一层负责把前端支撑能力暴露成 HTTP 接口。

设计上，Controller 只做三件事：

- 接收请求参数
- 把 req 转成 command
- 调用 service 并返回 dto

这样接口层比较薄，核心逻辑集中在 service 中，便于 local / remote 共用同一套语义。

### 2.4 `nebula-frontend-remote`

这一层提供远程代理实现，适用于 frontend 独立部署时的服务消费方。

它的价值在于：

- 业务系统仍然可以面向 `IFrontendService` 编程
- 调用方不需要自己拼接 HTTP 请求
- 切换本地和远程部署时，前端支撑逻辑的调用方式保持稳定

### 2.5 `nebula-frontend-service`

这一层是独立前端支撑服务入口。

它的职责不是新增业务逻辑，而是把 local + core 组合成可独立部署的 frontend 服务。

---

## 3. 平台配置与用户偏好的双层模型

frontend 模块当前最核心的设计，不是把所有前端配置都塞到一张表，而是区分成两层。

### 3.1 平台级默认配置

这类配置通过参数中心维护，当前主要包括：

- `frontend.project-name`
- `frontend.layout-mode`
- `frontend.default-theme-code`
- `frontend.default-locale`
- `frontend.locale-options`

其特点是：

- 面向整个平台生效
- 属于“默认值”或“平台级设置”
- 由 `ISystemParamService` 统一读取和写入

### 3.2 用户级个性化偏好

这类配置存储在 `frontend_user_preference` 表中，当前主要包括：

- `localeTag`
- `themeCode`
- `navigationLayoutCode`
- `sidebarLayoutCode`

其特点是：

- 面向当前登录用户生效
- 是对平台默认值的个性化覆盖
- 当用户未设置时，会回退到平台默认值

因此 frontend 模块的核心设计可以概括为：

> **平台配置决定默认长什么样，用户偏好决定“我自己现在想怎么用”。**

---

## 4. 初始化配置拼装设计

`FrontendServiceImpl#getInit` 是模块的核心入口之一。

### 4.1 当前拼装内容

返回的 `FrontendInitDto` 当前至少包含：

- `frontendConfig`：平台级前端配置
- `loginConfig`：认证模块返回的登录初始化配置
- `defaultPreference`：系统默认偏好
- `defaultTheme`：默认主题的完整定义

### 4.2 拼装流程

核心流程可以概括为：

1. 先调用 `getFrontendConfig()` 读取平台配置
2. 调用 `loginService.getAuthConfig(tenantCode)` 读取登录页配置（内部聚合逻辑；浏览器、移动端与 SDK 只访问 `/api/frontend/init`，remote 模式由前端初始化服务通过签名内部路由获取该配置）
3. 构建默认偏好 DTO
4. 根据默认主题编码，从内置主题列表中查找默认主题
5. 返回组合后的初始化对象

这说明 frontend 模块不是只维护自己的配置，还承担了“把前端启动所需多源信息一次性聚合给前端”的职责。

### 4.3 设计价值

这样设计的好处是：

- 前端启动时减少多次请求拼装成本
- 平台配置和登录配置在同一个初始化对象里统一返回
- 前端页面对默认主题和默认偏好不需要自己再额外推导

---

## 5. 主题、语言和布局设计

### 5.1 主题设计

当前主题不是用户自定义任意结构，而是围绕受控内置主题构建：

- `nebula-light`
- `nebula-graphite`

每套主题当前都包含这些配置项：

- `primaryColor`
- `sidebarColor`
- `headerColor`
- `backgroundColor`
- `textColor`

服务层通过 `requireTheme(themeCode)` 校验主题编码是否存在，因此主题切换不是任意字符串写入，而是严格限定在已知主题集合内。

### 5.2 语言设计

语言相关当前包括：

- 默认语言 `defaultLocale`
- 可选语言集合 `localeOptions`
- 用户当前语言偏好 `localeTag`

其中有几个关键点：

- 语言标签会通过 `Locale.forLanguageTag(...)` 做规范化
- 默认语言必须包含在可选语言集合内
- 如果读取到的默认语言不在可选集合中，系统会自动补进集合

这保证了平台配置不会出现“默认值不在候选项里”的不一致状态。

### 5.3 布局设计

当前布局分为两层：

1. 平台布局模式：`side / top / mix`
2. 用户个性化布局偏好：
   - 导航布局：`side-nav / top-nav / mix-nav`
   - 侧边栏布局：`classic-sidebar / double-sidebar / collapsed-sidebar`

这种拆分说明：

- 平台可以定义整体布局模式边界
- 用户可以在允许范围内切换自己的导航和侧边栏展示风格

### 5.4 路由标签页

路由标签页以 **`pathname + search`（完整路径）** 作为唯一标识，同时作为切回标签时的导航目标：

- 打开一个 URL：已有相同完整路径的标签则直接激活，否则新建；
- 切换标签：导航到该标签记录的完整路径，query 参数不会丢失；
- 同一页面不同 query（例如 `/customer/detail?customerId=A` 与 `?customerId=B`）会打开多个标签，详情页可以同时保留多个；
- 标签的刷新、关闭回退、新窗口打开都使用该标签自己的完整路径。

由于 query 参与标签身份，**页面内部 UI 状态不要写入 URL**，否则每次状态变化都会新建标签。需要深链的页面只在首次进入时读取 query（例如站内信的 `messageId`），后续选择、关闭等操作使用组件 state。

页面可以在数据加载后覆盖标签名称：

```tsx
import { useRouteTabTitle } from '@/layouts/route-tab-title';

export function CustomerDetailPage() {
  const [searchParams] = useSearchParams();
  const { data } = useCustomer(searchParams.get('customerId'));
  useRouteTabTitle(data ? `客户 ${data.name}` : undefined);
  // ...
}
```

标签名优先级：手工重命名 > `useRouteTabTitle` 设置的名称 > 菜单名称。手工重命名按标签独立保存，不会被页面后续回写的名称覆盖。

标签切换和刷新会重新挂载页面内容（当前未实现 keep-alive）。页面内的临时状态请使用组件 state 或全局 store；只有确实代表一个独立视图的参数（例如详情 id）才放进 URL，因为它会同时成为标签身份的一部分。

---

## 6. i18n 约定

界面文案走 **i18next + react-i18next**（实例与初始化在 `web/src/i18n/index.ts`，React 入口在 `web/src/hooks/use-nebula-i18n.ts`）。后端错误消息走自己的 `i18n/{module}/messages_*.properties`（见 `docs/spec/07-exception.md`）：**两条通道互不加载对方资源**，前端不持有错误码文案，后端也不下发界面词表。

### 6.1 namespace 与业务模块一一对应

命名空间、词表文件与业务模块三者同构，找某段文案时按模块定位即可：

| namespace | 词表文件（`web/src/i18n/locales/{zh-CN,en-US}/`） | 覆盖范围 |
|---|---|---|
| `common` | `common.ts` | 全局通用词条（跨模块复用的动词、状态、空态、分页），见 6.2 |
| `layout` | `layout.ts` | 布局、侧边栏、标签页、头部菜单、站内信入口 |
| `auth` | `auth.ts` | 用户 / 角色 / 组织 / 菜单 / 按钮 / API / 权限 / 个人资料 |
| `system` | `system.ts` | 系统配置（字典、参数、通知） |
| `tenantSettings` | `tenant-settings.ts` | 企业资料与品牌 |
| `scheduler` | `scheduler.ts` | 调度任务与运行记录 |
| `audit` | `audit.ts` | 审计日志 |
| `onlineUser` | `online-user.ts` | 在线用户 |
| `loginLog` | `login-log.ts` | 登录日志 |
| `siteMessage` | `site-message.ts` | 站内信与公告 |
| `storageManage` | `storage-manage.ts` | 文件与上传任务 |

**key 形态**：`{namespace}.{group}.{element}`，例如 `auth.roleManagement.title`、`common.actions.delete`。

- 调用点写完整点分路径，`t` 由 `toI18nKey` 按首段路由到真实 namespace，调用方不需要感知 ns 参数；
- 新增模块 = 新增一个 ns（词表文件 + `NEBULA_I18N_NAMESPACES` 登记），不往既有 ns 里塞别人的文案；
- `module_code` 与 ns 一致：`sys_i18n_message` 中 `scope=FRONTEND` 的行按首段拆分后分组，随 `GET /api/frontend/init` 的 `i18n` 节点一次下发（前端启动与登录/登出/切语言/切租户各一次 init），管理页也按 ns 筛选；
- 运行期覆写在本地基线之上按 ns 深合并（`i18next.addResourceBundle(..., deep, overwrite)`），`version` 未变时不重复覆盖，避免闪烁。**基线永远来自本地词表**，管理页展示「基线原文」读的是 `nebulaI18nResources` 而不是 `i18n.t`，否则会把覆写值当成基线。

### 6.2 `common` 全局词条收录三规则

目标是「改一处，全局生效」——客户把「删除」改成「移除」，全站删除按钮一起变。收录规则：

1. **标准 CRUD 动词一律用全局 key，且不带宾语**。新增 / 编辑 / 删除 / 保存 / 取消 / 查询 / 重置 / 刷新 / 导出收敛到 `common.actions.*`；即使原本文案带宾语（`新增角色`、`新增参数`…）也统一改为通用动词——宾语由页面、表头与行内位置提供。带宾语的写法本质是重复，不是差异化。
2. **语义不同的动作保留模块 key**。`重置密码`（≠ 重置）、`批量删除`（≠ 删除）、`全部允许` / `清空` 这类是不同动作而不是不同措辞，继续留在模块 ns 内。
3. **`common` 保持小而稳定**。新增全局 key 需满足「至少 2 个模块会用」；不满足就放模块自己的 ns。`common` 一旦膨胀成第二个大文件就失去意义。

存量收敛是分批做的：已收敛的调用点写 `common.actions.*`，模块 ns 里残留的标准动词在改到对应页面时顺手切走，**新增页面不要再把动词复制进模块 ns**。

> 弹窗标题这类需要上下文的元素**不并入全局**（`modal.createTitle` 继续留在模块内）：按钮通用、标题具体。全局 key 的代价是无法只改某一页——确需区分时为该页单独加模块 key，不能把 `common.actions.create` 退回成多份模块副本。因此管理页覆写 `common.*` 时必须提示「影响全站所有使用处」并列出受影响模块。

### 6.3 占位符约定与 `{count}` 禁用

- 词表统一写 **`{{var}}`**（i18next 插值语法），`interpolation.escapeValue=false`（React 侧已完成转义）；调用点传参而不是拼字符串：`t('common.pagination.total', { total })`，禁止 `.replace('{total}', ...)`。
- **禁止用 `{count}` 作占位符**：`count` 是 i18next 的复数选择保留键，`t(key, { count: 3 })` 会触发 plural 逻辑去找 `key_one` / `key_other`，命中失败后界面直接显示 key。计数类占位符用 `{{total}}` / `{{selectedCount}}`（现有词表里的占位符只有 `{{total}}`、`{{selectedCount}}`、`{{fileName}}`、`{{expireAt}}`、`{{modules}}` 五种）。
- 缺 key 时 `parseMissingKeyHandler` **返回 key 本身**（不静默兜底成中文）：开发期一眼看出漏配，运行期由请求层兜底（见 6.4）。

### 6.4 `Accept-Language` 由请求层统一注入

- 请求头只在 `web/src/request/create-request-client.ts` 一处写入：每次请求从 `locale-store` 取当前语言写 `Accept-Language`，与 `Authorization` / `X-Tenant-Code` / `X-Client-Type` 同级；token 刷新后的重试请求同样携带，避免重试退回后端默认语言。
- **业务代码不手写这个头、也不传 `locale` 查询参数**：接口语言由界面语言决定，多一处来源就多一种「页面中文、报错英文」的错位。
- 入口先 `await initNebulaI18n()` 再挂载，切语言调 `changeNebulaLanguage()`（i18next 实例与 locale-store 同步，antd / dayjs 由 `nebula-provider` 联动）。
- 客户端按完整字符串精确比较 `ApiResult.code`（如 `auth.10004`），不接受旧数字形式。业务文案缺词条时 `ApiResult.message` 与 `ApiResult.code` 相同：`web/src/request/business-error.ts` 按 `^[a-z][a-z0-9-]*\.[0-9]{5,}$` 识别裸错误码，界面显示通用文案「系统繁忙，请稍后重试」并 `console.warn` + 上报。**前端不做本地化补偿**，否则漏配会重新变成静默。

### 6.5 菜单/按钮文案走 `i18n_key`

- 后端只在 `auth_menu.i18n_key` / `auth_button.i18n_key`（`VARCHAR(150)`，可空）**存 key 字符串**，不校验、不联表：后端拿不到前端词表，只做长度约束（`@Size(max = 150)`）。
- 前端渲染统一走 `resolveI18nName`：`i18nKey ? t(i18nKey) : name`，侧边栏、面包屑、标签页、授权树都适用；`i18nKey` 为空时与改造前完全一致。
- 候选 key 由 `I18nKeyPicker`（`web/src/components/i18n-key-picker`）提供，候选集来自 `flattenI18nKeys(zhCN)`（`web/src/i18n/key-catalog.ts`）——存在性天然成立，选不出不存在的 key。
- 菜单名不需要单独的覆写通道：它指向的 key 若被租户在 `sys_i18n_message`（`scope=FRONTEND`）覆写，切换语言与覆写都立即生效。

---

## 7. 用户偏好保存设计

### 7.1 获取或创建偏好实体

当前切换语言、主题、布局时，都会先调用：

- `getOrCreatePreference(CurrentUserContext.requireUserId())`

它的含义是：

- 如果当前用户已有偏好记录，就直接更新
- 如果没有，则创建一条新的偏好记录

### 7.2 持久化策略

偏好保存时，当前采用：

- 有 `id` 就 `updateById`
- 无 `id` 就 `save`

这样既支持首次设置，也支持后续反复修改。

### 7.3 回退逻辑

`toPreferenceDto(...)` 在返回偏好时会进行默认值回退：

- 用户没设置语言 -> 回退到平台默认语言
- 用户没设置主题 -> 回退到平台默认主题
- 用户没设置导航布局 -> 回退到默认导航布局
- 用户没设置侧边栏布局 -> 回退到默认侧边栏布局

这使前端即使在“用户从未设置过偏好”的情况下，也能得到完整可用的偏好对象。

---

## 8. 平台配置保存设计

### 8.1 保存入口

`saveFrontendConfig(SaveFrontendConfigCommand command)` 当前负责维护平台级配置。

### 8.2 保存流程

核心流程可以概括为：

1. 规范化并校验 `localeOptions`
2. 规范化并校验 `defaultLocale`
3. 校验 `defaultLocale` 必须出现在 `localeOptions` 中
4. 校验 `layoutMode`
5. 校验 `defaultThemeCode`
6. 调用 `saveStringParam(...)` 分别写入参数中心

也就是说，frontend 模块并没有自己维护一张平台配置表，而是把这些平台默认项拆成多个稳定参数键写入 `nebula-param`。

### 8.3 设计价值

这样设计的好处是：

- 平台级配置统一纳入参数中心治理
- 不需要再额外设计一张 frontend 配置主表
- 其他模块如果需要，也可以直接按参数键读取这些前端平台配置

---

## 9. 动态缓存治理设计

frontend 模块当前还承担了一项很实用的后台治理能力：

- 动态缓存查看（含全员命名空间清单与缓存模式）、按项删除与按命名空间整组清空

### 9.1 缓存列表

`listCaches()` 当前会：

1. 从 `DynamicCacheService` 获取**全部**缓存命名空间（动态注册的 + 只在底层 `CacheManager` 上承载的），没有条目的命名空间同样返回
2. 读取每个命名空间实际生效的缓存模式（`redis` / `caffeine`）与默认 TTL
3. 受保护命名空间（系统参数、会话/令牌、验证码等，按关键词匹配）只取条目数，**不读取 Key 与值**；其余命名空间读取全部 entry 并把值序列化为 JSON
4. 返回 `FrontendCacheDto`

因此前端拿到的不只是“有哪些缓存”，还包括：

- 每个缓存组当前有多少条数据
- 每条缓存键的值长什么样
- 原始 TTL 是多少
- 剩余 TTL 还剩多少
- 缓存值对应的 Java 类型是什么
- 整份清单落在哪个缓存后端上

第 1、3 步是两处刻意的取舍：只返回有数据的缓存会让「没注册」和「注册了但为空」在页面上无法区分；而把会话缓存的 Key 回传等于回传令牌（`authSessionCache::rt_xxx`），所以受保护命名空间只给数量、只允许整组清空。

### 9.2 缓存删除

`deleteCache(cacheName, cacheKey)` 当前会先校验：

- `cacheName` 不能为空
- `cacheKey` 不能为空
- `cacheName` 必须存在于已注册缓存列表中

通过校验后才调用：

- `dynamicCacheService.evict(cacheName, cacheKey)`

`clearCache(cacheName)` 走同一套名称校验，然后调用 `dynamicCacheService.clear(cacheName)` 整组清空。

这种设计避免了：

- 用户误传缓存名称时误删未知数据
- 用空 key 或空 cacheName 触发不明确行为
- 动态缓存服务对未知命名空间的“按需兜底注册”被调用方顺手触发（传错名字会创建空缓存，且拼错的名字看起来像清空成功）

### 9.3 设计价值

这样设计的价值在于：

- 把动态缓存治理入口放到后台可视化页面
- 管理员不需要直接连 Redis 或本地缓存调试
- 可以更安全地做精确缓存失效，而不是粗暴清库

---

## 10. 错误码与治理策略

从 `FrontendErrorInfo` 可确认，当前主要错误包括：

- 主题不存在
- 语言配置不合法
- 布局模式不合法
- 缓存名称不合法
- 缓存键不合法
- 导航布局编码不合法
- 侧边菜单布局编码不合法

这类错误设计反映出 frontend 模块最关心的两个问题：

1. **前端配置值必须落在受控集合内**
2. **缓存治理动作必须精确且安全**

因此它的重点不是复杂权限编排，而是让前端平台配置和后台缓存治理保持稳定、一致、可控。

---

## 11. 本地 / 远程模式切换设计

从配置和模块守卫可以确认，frontend 模块明确支持两类运行方式。

### 11.1 local

- Controller 在当前应用中直接生效
- Service 使用本地实现
- 适合单体应用或前端支撑能力不拆分的场景

### 11.2 remote

- 当前应用只依赖 remote 代理
- 通过 `service-name` 或 `service-url` 访问独立 frontend 服务
- 适合多个业务系统共享一套前端支撑中心

这种设计的价值在于：

> **业务侧依旧围绕同一套 frontend service 和 DTO 契约编程，而不是随着部署方式切换重写前端配置调用逻辑。**

---

## 12. 小结

Nebula Frontend 的实现可以概括为下面几条：

1. **平台级配置由参数中心维护，用户级偏好由独立偏好表维护**
2. **初始化接口会把平台配置、登录配置、默认偏好和默认主题一次性拼装给前端**
3. **主题、语言和布局都围绕受控枚举进行校验，而不是自由输入**
4. **用户偏好保存采用“有则更新、无则创建”的轻量模型**
5. **动态缓存查看和精确删除能力被直接收口到 frontend 模块中**
6. **与 auth、param、cache 三个模块协作后，frontend 成为真正的前端支撑中心，而不只是一个配置壳子**

这套设计使 frontend 模块既能服务于后台前端启动初始化，也能覆盖设置页、主题切换、语言切换和缓存治理等更完整的业务场景。
