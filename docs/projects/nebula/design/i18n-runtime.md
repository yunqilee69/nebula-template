# 国际化运行时改造设计（i18n-runtime）— 设计稿

> 状态：**历史设计稿**（2026-12-09），保留当时的目标形态与设计取舍。当前业务错误码契约以仓库 `docs/spec/07-exception.md` 为准：完整错误码（如 `auth.10004`）同时用于 API、日志和 i18n 查找，不再拆分 `code` 与 `messageKey`。
> 历史实施版：执行清单、模块归属与波次依赖见 [`./i18n-runtime-plan.md`](./i18n-runtime-plan.md)。
> 关联：`docs/spec/07-exception.md`（错误码与 `IErrorInfo` 契约）、`docs/spec/12-multitenancy.md`（租户级配置与「高级配置」入口）、`docs/spec/04-database.md`（表命名与字段约定）、`docs/projects/nebula/frontend/configuration.md`（前端平台参数）。
> 现状证据：本文所有「现状」结论均由代码核查得出，核查点与行号随文标注，可按 §11 的验证命令复现。

---

## 0. 摘要

当前 i18n 的**三个问题同源**：**语言资源被当成"代码"，而不是"数据"**。

| 表现 | 直接后果 |
|---|---|
| 前端词表是 TS 模块，编译进 bundle | 运行期改不了界面文案 |
| 后端文案在 jar 内 `classpath:` properties | 改一句话要改代码 + 发版 |
| 菜单名称是 `auth_menu.name` 单值中文 | 切英文后菜单仍是中文 |
| 错误码枚举里又写了一份中文 | 漏配被伪装成正常结果，无人发现 |

改造的核心是引入**双层资源模型**（基线留在代码 + 覆写存数据库），把"改文案"从发布行为降级为配置行为，同时把"漏配"从静默降级改成 CI 失败。

资源归属严格按端切分：**前端只管前端界面文案，后端只管后端错误消息**，两侧互不加载对方资源；覆写统一进一张 `sys_i18n_message` 表，靠 `scope` 字段（`FRONTEND` / `BACKEND`）分流到各自的消费方。

---

## 1. 目标与非目标

### 1.1 目标

1. **租户可自助改文案**：租户管理员在「高级配置」页把 `auth.10004` 的中文改成"登录失败，请联系管理员"，保存即生效，无需发版、无需重启。
2. **前端改用成熟 i18n 库**，不再自研词表引擎；界面文案同样支持租户覆写与运行期刷新。
3. **菜单/按钮名称支持多语言**，切换语言后立即生效。
4. **漏配必须暴露**：缺翻译时返回 key 本身，且在 CI 阶段即失败，不让它进生产。
5. **前后端资源语义统一**：两侧都遵循「基线 → 覆写 → key」的解析顺序。

### 1.2 非目标（明确不做，避免被理解为"漏了"）

- **不把全量词条搬进数据库**。理由见 §3.2。
- **不做翻译工作流**（审校、指派、机翻）。只做"覆写"，不引入 TMS。
- **不改错误码编号规则**。`auth.10004` 这类 `module + code` 契约保持不变。
- **不为覆写引入版本历史/回滚**。首版只保留当前值 + `remark`；需要审计走已有的审计日志。
- **不做移动端界面 i18n**。`mobile/` 目前只有 `locale.ts` 两个纯函数（`resolveLocale` / `buildAcceptLanguage`），无 UI 词表；本次只保证协议与 SDK 类型就位，界面文案另立议题。

---

## 2. 现状与根因

### 2.1 后端：消息资源与解析链路

资源按模块分目录，每个模块一对中英文 properties：

```
nebula-base/nebula-base-common/src/main/resources/i18n/{common,tenant}/messages_{zh_CN,en_US}.properties
nebula-auth/nebula-auth-api/src/main/resources/i18n/auth/messages_{zh_CN,en_US}.properties
nebula-{dict,param,storage,scheduler,notify,frontend}/…/i18n/{module}/messages_{zh_CN,en_US}.properties
nebula-base/nebula-base-crypto/src/main/resources/i18n/crypto/messages_{zh_CN,en_US}.properties
```

装配在 `NebulaWebAutoConfiguration#nebulaMessageSource`：`ReloadableResourceBundleMessageSource`，UTF-8、`fallbackToSystemLocale=false`、`useCodeAsDefaultMessage=false`，basenames 来自 `NebulaWebProperties#messageBasenames`（硬编码 10 条）。语言由 `AcceptHeaderLocaleResolver` 从 `Accept-Language` 解析，默认 `zh-CN`。

Key 约定：`IErrorInfo#getMessageKey()` = `getModule() + "." + getCode()`。异常只携带"怎么查文案"，翻译发生在 `ExceptionHandlerAdvice` → `ErrorMessageResolver#resolve`。

### 2.2 前端：自研词表

`web/` 无任何 i18n 依赖，五文件自研：`types.ts`（结构 + 递归类型生成 `NebulaMessageKey`）→ `locales/{zh-CN,en-US}/*.ts` → `messages.ts` 查表 → `locale-store.ts`（zustand + persist，localStorage key `nebula-locale`）→ `use-nebula-i18n.ts`（运行时按 `.` 下钻，未命中返回 key）。

`t` 是编译期常量 + 运行时下钻，缺插值、复数、命名空间、上下文、缺失回调、懒加载。

### 2.3 参数断链：`frontend.*` 参数在界面上根本不存在

这是本次核查最重要的发现。`frontend.default-locale` 与 `frontend.locale-options` 在后端有读写实现，但**没有任何界面入口**：

| 核查点 | 事实 | 结论 |
|---|---|---|
| 高级配置页「前端」tab | `advance-config-data.ts` 声明了 `{ tabName: '前端', groups: [{ groupName: '前端配置', fields: [] }] }` | 声明了，但 `fields` 为空 |
| 空字段 tab 是否渲染 | `hasTabParams()` 对空 `fields` 返回 false → `getVisibleTabs()` 过滤；`index.tsx` 只渲染 `visibleTabs` | **「前端」tab 永不出现** |
| 通用配置 DTO | `GeneralConfigDto` 仅含 登录/审计/通知 三组字段 | **无 locale 字段** |
| 内建参数注册表 | `SystemParamDefinitions` 全文无 `frontend` 前缀 | **未登记** |
| 初始化 SQL | `docs/sql/init/mysql/02-init-data.sql` 无 `frontend.` 行 | **新装环境无此行** |
| 唯一写入入口 | `PUT /api/frontend/config`（`SaveFrontendConfigReq`） | web 端零调用，无对应页面 |
| 企业设置的语言下拉 | `tenant-settings-panel.tsx` 中 options 是硬编码数组 | 非后端下发 |

因此 `getFrontendConfig()` 返回的 `zh-CN` / `["zh-CN","en-US"]` 全部来自代码常量默认值，`sys_param` 中并无对应行。唯一变通是去「系统管理 → 参数」页手工新建一条 `frontend.default-locale`——不该作为正式路径。

### 2.4 三个结构性缺陷（量化）

**缺陷 A：枚举里存在第二份中文，且已经产生实际漏配。**

16 个枚举实现 `IErrorInfo`，共 **278 个错误码常量**，每个都自带一份中文（13 个显式 `getMessage()`，3 个用 Lombok `@Getter`）。properties 侧共 **11 个 bundle、234 条词条**（其中还有 `common.system.error` 等非枚举词条）。

| 指标 | 数值 |
|---|---|
| 枚举错误码常量 | 278 |
| properties 词条 | 234 |
| **差值** | **≥ 44 个错误码无对应词条** |

其中确定无词条的是**完全没有 bundle 的三个模块**：`audit`（3 个码）、GitHub OAuth2（9 个码）、微信 OAuth2（15 个码），合计 27 个——这些错误码在英文环境下**永远返回中文**。

更隐蔽的是 **`crypto` bundle 存在但未注册**：`crypto/messages_{zh_CN,en_US}.properties` 有 7 条词条，但 `NebulaWebProperties#messageBasenames` 的默认列表里没有 `classpath:i18n/crypto/messages`，于是 7 条词条从未被加载，crypto 的报错全部走枚举兜底。**这个故障至今没被发现，正是因为枚举兜底返回了通顺的中文。**

**缺陷 B：兜底策略方向反了。**

设计初衷是"宁可返回中文也别把 key 抛给用户"，但在多语言产品里它把**配置错误伪装成正常结果**。漏注册、key 拼错、英文包漏译三种故障的最终表现完全一致：一句通顺的中文。

**缺陷 C：菜单/按钮无语言维度。**

`auth_menu` 只有 `name VARCHAR(100)`（`auth_button` 同构），没有 key 字段也没有翻译表。前端 `MenuResp.name` 是纯展示字符串，`build-menu-routes` 直接渲染。语言切换对菜单**完全没有影响，因为数据里不存在第二个语言**。

---

## 3. 设计决策

### 3.1 决策总表

| # | 决策 | 取值 | 理由 |
|---|---|---|---|
| D1 | 资源模型 | **双层：基线（代码）+ 覆写（数据库）** | 见 §3.2 |
| D2 | 覆写粒度 | `tenant_id + scope + message_key + locale` | 与 `sys_param` 的租户级模型一致；按语言独立，只改中文时英文自动回落基线 |
| D3 | 覆写范围 | **只允许覆写基线已存在的 key** | 新增 key 属研发范畴，放开会导致词条失控 |
| D4 | 解析顺序 | **覆写 → 基线 → key** | key 仅作漏配信号 |
| D5 | 前端引擎 | **i18next + react-i18next** | 见 §3.3 |
| D6 | 命名空间 | 前端**按模块划分 11 个 ns**（`common` / `layout` / `auth` / …），key 首段即 ns；后端模块化 bundle 不下发前端 | 见 §5.2 |
| D7 | 合并位置 | 后端错误消息**服务端合并**；前端界面文案**前端深合并** | 见 §3.4 |
| D8 | 菜单多语言 | **`i18n_key` 字段**，`name` 作默认/回退（实施口径，见 §5.7） | 复用前端覆写通道，无需 join、无需多语言行管理 |
| D9 | 模块归属 | **`nebula-frontend` 承载**（契约在 `-api`、实现/持久化在 `-core`、接口在 `-local`），表前缀 `sys_` | 见 §3.5 |
| D10 | 覆写表分类 | 单表 + `scope` 字段（`FRONTEND` / `BACKEND`）一表两用 | 见 §4.3；一张表、一个管理页、一套权限 |
| D11 | 全局通用词条 | 标准 CRUD 动词与状态集中到 `common` ns，改一处全局生效；带宾语的写法属重复，统一收敛 | 见 §5.3；约 66 条重复词条可去重 |
| D12 | 插值 | 改用 i18next 内置 `{{var}}`，废弃调用点 `.replace()` | 见 §5.4；现有 11 处手动替换 |

### 3.2 为什么基线必须留在代码里

不采用"全量落库"的三个理由：

1. **新装环境/新租户不能是空的**。基线随 jar 走，任何新租户开箱即用；全量落库要求每租户先 seed 万级词条，漏 seed 就是一片 key。
2. **升级必须能带新词条**。版本迭代会新增错误码与页面文案。基线在代码里，升级即生效；全量落库则要给**每个租户**补行，且新旧租户版本不一致。
3. **覆写本来就是少数**。一个租户通常只改几句话，`sys_i18n_message` 存的是"差异"而非"全量"。这与 `sys_param`（代码默认值 + 租户行）、`sys_notify_template`（内建模板 + 租户副本）的既有范式一致。

### 3.3 为什么前端选 i18next

选型理由不是"流行"，而是与本项目后端结构天然对齐：

| 项目现状 | i18next 对应能力 |
|---|---|
| 前端词表按业务域分文件（`layout`/`auth`/`system`…） | 单 ns + `keySeparator='.'` 天然对应 |
| 需要运行期覆写 | `addResourceBundle(lng, ns, res, deep, overwrite)` |
| 需要切语言后热更新 | `reloadResources(lngs, ns)` |
| 需要缺失时暴露 key | `parseMissingKeyHandler` |
| 存量 83 个文件在写 `t('auth.roleManagement.title')` | key 首段路由到 namespace，调用点 **零改动**（§5.2） |
| 已有 `NebulaMessageKey` 类型 | i18next `CustomTypeOptions` 可承接同一份类型 |

对比 `react-intl`：ICU MessageFormat 更强，但资源是静态 `IntlProvider` 注入，运行期覆写仍需自行管理，且 key 体系（`id` 而非点分路径）与现有约 1300 条词条不兼容，迁移成本高于 i18next。

### 3.4 职责边界：前端只管前端，后端只管后端

**两条完全独立的通道，互不加载对方的资源：**

| 通道 | 基线在哪 | 资源由谁持有 | 覆写来源 | 前端角色 |
|---|---|---|---|---|
| **前端界面文案** | `web/src/i18n/locales/*` | **只有前端** | `sys_i18n_message` 中 `scope = FRONTEND` 的行 | 拉覆写 → `addResourceBundle` 深合并本地基线 |
| **后端错误消息** | classpath `i18n/{module}/messages_*.properties` | **只有后端** | `sys_i18n_message` 中 `scope = BACKEND` 的行 | 直接显示 `ApiResult.message`，不参与翻译 |

前端只加载自己的模块命名空间，**不加载任何后端 namespace**：

```ts
defaultNS = 'common'
ns = ['common', 'layout', 'auth', 'system', 'tenantSettings', 'scheduler',
      'audit', 'onlineUser', 'loginLog', 'siteMessage', 'storageManage']   // 仅前端词表，见 §5.2
```

三条硬约束（防止职责越界）：

1. **前端不持有后端词条**。前端 bundle 里没有任何后端错误码文案。前端虽也有个叫 `auth` 的 namespace，但里面只有 `roleManagement` / `userManagement` 这类界面文案，与后端 `auth` bundle 的 `10004` 毫无关系——两者从不混入同一实例。
2. **后端不解析前端 key**（`common.*` / `layout.*` / `auth.roleManagement.*` 等）。`MessageSource` 只查 `scope = BACKEND`，永远不会命中前端文案。
3. **裸 key 不在前端做本地化补偿**。后端若因漏配返回 key，前端按 §6.4 的模式识别显示通用文案并上报，把问题交回 CI 护栏解决——而不是在前端堆一层翻译兜底。

> **为什么不在前端存一份后端词条来兜底**：那会让同一句错误文案存在三处副本（后端 properties、前端 locales、覆写表），且两套 key 空间（`auth.roleManagement.*` 与 `auth.10004`）会在同一棵树上混住，语义和归属都说不清。职责切干净后，每份文案**只有一个归属方、一个改动入口**：前端文案在前端基线，后端文案在后端基线，覆写统一进 `sys_i18n_message` 但按 `scope` 分流。

**由此带来的两个约束**：

- 前端界面 key 的存在性**只有前端知道**。因此 `FRONTEND` 覆写的 key 校验由前端编辑页完成（它持有本地基线），后端只做格式与长度校验。
- 后端错误 key 的存在性**只有后端知道**。`BACKEND` 覆写由后端校验（key 必须存在于 classpath 基线），`GET /api/i18n/baseline-keys` 也只服务这个作用域。

### 3.5 模块归属与表前缀

i18n 覆写能力放 `nebula-frontend`（前端支撑模块），而不是新建独立模块、也不塞进 `nebula-param`：

- `nebula-param` 的 `sys_param` 是 `(key) → string` 的一维模型，而 i18n 覆写是 `(key, locale) → string` 的二维模型，塞不进去（只能把 locale 编码进 key，破坏可查询性）。
- i18n 覆写需要被 `nebula-base-web` 的 `MessageSource` 消费：`base-web` 定义 SPI（`I18nOverrideProvider`），`nebula-frontend-core` 与 `nebula-frontend-remote` 各实现一份，依赖方向无环。
- 表前缀沿用 `sys_`：`docs/spec/04-database.md` 中 `sys_` 已由 dict / param / notify 共用，语义是"系统级基础数据"，i18n 词条属于同类。

---

## 4. 后端设计

### 4.1 双层资源模型

```
                    ┌──────────────────────────────┐
  请求 locale=zh-CN  │ NebulaMessageSource          │
                    │                              │
  key=auth.10004 ──▶│ ① I18nOverrideProvider       │── 命中 ──▶ "登录失败，请联系管理员"
                    │    (sys_i18n_message)        │
                    │            │ 未命中          │
                    │            ▼                 │
                    │ ② 基线 ReloadableResource-   │── 命中 ──▶ "用户名或密码错误"
                    │    BundleMessageSource       │
                    │            │ 未命中          │
                    │            ▼                 │
                    └──── ③ 返回 key ──────────────┘──▶ "auth.10004"
```

### 4.2 解析链路（以登录失败为例）

`LoginServiceImpl` 抛 `new BusinessException(AuthErrorInfo.INVALID_CREDENTIALS)`，`messageKey = "auth.10004"`：

```
ExceptionHandlerAdvice
  └─ errorMessageResolver.resolve(e)                       locale = zh-CN
       └─ NebulaMessageSource.getMessage("auth.10004", null, null, zh-CN)
            ├─ ① 覆写表 (tenant_id, "auth.10004", zh-CN) → "登录失败，请联系管理员"
            ├─ ② classpath auth/messages_zh_CN.properties → "用户名或密码错误"
            └─ ③ key → "auth.10004"
```

三种结果的 `ApiResult`：

| 场景 | `ApiResult.message` | 用户看到 |
|---|---|---|
| 租户覆写过 | `登录失败，请联系管理员` | 客户要的文案 |
| 出厂默认 | `用户名或密码错误` | 正常文案 |
| 漏配 | `auth.10004` | 理论上不会出现（§6.3 三道闸） |

### 4.3 数据模型

```sql
CREATE TABLE IF NOT EXISTS sys_i18n_message (
    id          CHAR(32)     NOT NULL COMMENT '主键，UUID v7',
    tenant_id   CHAR(32)     NOT NULL COMMENT '租户ID',
    scope       VARCHAR(20)  NOT NULL COMMENT '作用域：FRONTEND-前端界面文案 / BACKEND-后端错误消息',
    message_key VARCHAR(150) NOT NULL COMMENT '消息Key：BACKEND 如 auth.10004；FRONTEND 如 layout.headerUser.logout',
    locale      VARCHAR(20)  NOT NULL COMMENT '语言标签，如 zh-CN',
    content     TEXT         NOT NULL COMMENT '覆写后的文案，BACKEND 支持 {0} 占位符',
    module_code VARCHAR(50)  COMMENT '所属模块：BACKEND 为后端模块名（auth/dict/…）；FRONTEND 为前端 namespace（common/layout/auth/system/…）',
    is_builtin  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否内建',
    remark      VARCHAR(500) COMMENT '备注/变更说明',
    create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '创建时间',
    update_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP COMMENT '更新时间',
    is_deleted  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '软删除标记：0-正常，1-已删除',
    PRIMARY KEY (id),
    UNIQUE KEY uk_i18n_message_scope_key_locale (tenant_id, scope, message_key, locale),
    KEY idx_i18n_message_scope_module (tenant_id, scope, module_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='国际化消息覆写表';
```

**一张表按 `scope` 分流**，而不是两张表：

- 两条通道的查询永远带 `scope`（`MessageSource` 只查 `BACKEND`，随 init 下发的 `FRONTEND` 覆写只查 `FRONTEND`），因此 `scope` 必须进唯一键并作为索引前缀，避免两条通道的 key 空间互相干扰。
- 管理页可以一屏切换「界面文案 / 错误消息」两个页签，共用同一套权限、审计与缓存失效逻辑。
- `module_code` 的语义按作用域不同：`BACKEND` 填后端模块名（与 `i18n/{module}/` 一致，可直接用于按模块筛选与基线校验），`FRONTEND` 填前端 namespace（`common` / `layout` / `auth` / `system` …，即前端 key 的第一段，见 §5.2）。两侧都靠它做管理页的模块筛选。

**只存覆写，不 seed 全量**：新租户 0 行，读不到即走基线。因此**不需要** `TenantDataProvisioner` 实现。

### 4.4 SPI 与装配

`nebula-base-web` 定义 SPI，避免反向依赖业务模块。该 SPI **只服务 `BACKEND` 作用域**——`FRONTEND` 覆写只由 `I18nFrontendOverrideAssembler` 装配进 `GET /api/frontend/init` 的 `i18n` 节点，不经过 `MessageSource`：

```java
public interface I18nOverrideProvider {

    /**
     * 返回当前租户对指定 key/locale 的覆写文案。
     *
     * <p>约定：无覆写、无租户上下文、读取失败一律返回 {@code null}。
     * 实现必须吞掉自身异常，绝不向上抛——否则会经异常处理器再次进入
     * MessageSource，形成递归。</p>
     */
    String findOverride(String messageKey, Locale locale);
}
```

`NebulaMessageSource` 的骨架：

```java
public class NebulaMessageSource implements MessageSource {

    private final MessageSource baseline;                        // ReloadableResourceBundleMessageSource
    private final ObjectProvider<I18nOverrideProvider> overrides;

    @Override
    public String getMessage(String code, Object[] args, String defaultMessage, Locale locale) {
        Locale target = locale == null ? LocaleContextHolder.getLocale() : locale;

        String override = lookupOverride(code, target);
        if (override != null) {
            return applyArgs(override, args, target);
        }
        // defaultMessage 为 null 时用 code 兜底：基线未命中即返回 key
        String fallback = defaultMessage != null ? defaultMessage : code;
        return baseline.getMessage(code, args, fallback, target);
    }

    private String applyArgs(String content, Object[] args, Locale locale) {
        if (args == null || args.length == 0) return content;
        return new MessageFormat(content, locale).format(args);   // 覆写文案同样支持 {0}
    }
}
```

`MessageSource` 另外两个方法（`getMessage(String, Object[], Locale)` 与 `getMessage(MessageSourceResolvable, Locale)`）直接委托基线，不参与覆写——前者按约定必须抛 `NoSuchMessageException`，后者是框架内部路径。

装配：`NebulaWebAutoConfiguration` 把 `MessageSource` 的默认实现从 `ReloadableResourceBundleMessageSource` 改为 `NebulaMessageSource`（内嵌前者作基线），并保留 `@ConditionalOnMissingBean` 语义。

> **实施版细化**（见 [`./i18n-runtime-plan.md`](./i18n-runtime-plan.md) §3）：SPI 保持在 `nebula-base-web`（基础设施层定义消费口，与 `common` 的 `TenantDataProvisioner` 同范式），**实现给两份**——`nebula-frontend-core`（单体/本地直连 DB）与 `nebula-frontend-remote`（微服务走 Feign）各一个，均委托业务契约 `II18nMessageService`（在 `nebula-frontend-api`）。两份实现是必要的：微服务部署下容器里只有 `-remote`，只放 `-core` 会让覆写静默退回基线。`-core` 依赖 `base-web` 与 `auth-core`/`audit-core`/`scheduler-core` 既有惯例一致。

### 4.5 缓存与失效

| 项 | 设计 |
|---|---|
| 缓存键 | `tenantId + ':' + locale + ':' + messageKey`（只缓存 `scope = BACKEND`，前端覆写不进 Java 缓存） |
| 实现 | Caffeine（复用 `nebula-base-cache` 的 `DynamicTtlCache`）；Redis 模式下走现有 Redis 缓存实现 |
| 加载 | 按租户懒加载：首次访问某租户时一次性把该租户全部覆写行载入本地 Map，避免逐 key 查库 |
| 失效 | 保存/删除覆写后按租户整体失效；集群通过现有租户缓存失效通道广播 |
| 治理 | 复用 `/api/frontend/caches` 动态缓存治理页查看与手工清空 |

### 4.6 四个必须处理的边界

| # | 风险 | 处理 |
|---|---|---|
| B1 | **无租户上下文**：登录失败发生在租户上下文建立之前 | `findOverride` 检测到 `TenantContext` 为空时直接返回 `null`，降级基线。**不做默认租户兜底**——登录前的语言不应受某个租户的覆写影响 |
| B2 | **递归**：provider 查库失败抛 `BusinessException` → 进异常处理器 → 再调 `MessageSource` | provider 内部 `try-catch` 记 warn 并返回 `null`；`NebulaMessageSource` 再包一层 `try-catch` 兜底 |
| B3 | **循环依赖**：`MessageSource → DAO → Mapper → 异常转换 → MessageSource` | provider 用 `ObjectProvider` 注入，或只依赖一个无事务的只读组件；`@Lazy` 兜底 |
| B4 | **事务语义**：`BusinessException` 常在事务回滚**之后**才被解析 | provider 用 `Propagation.NOT_SUPPORTED` 或直连读已提交数据；不在 provider 内开事务 |

### 4.7 接口契约

```text
GET    /api/i18n/messages?scope=&locale=&moduleCode=&keyword=&pageNum=&pageSize=
       → 分页列出当前租户的覆写行；scope 必填（FRONTEND / BACKEND）

PUT    /api/i18n/messages
       body: { scope, messageKey, locale, content, remark }
       → 公共校验：locale 必须在平台可选语言内、content 非空且长度受限
       → BACKEND 额外校验：messageKey 必须存在于 classpath 基线
       → FRONTEND 只做格式校验（key 存在性由前端编辑页负责，见 §3.4）

DELETE /api/i18n/messages?scope=&messageKey=&locale=
       → 删除覆写，恢复基线

GET    /api/i18n/baseline-keys?moduleCode=    （管理页用，只服务 scope=BACKEND）
       → 列出后端基线 key 与默认文案，供编辑页选择与对照
```

**`FRONTEND` 覆写没有独立接口**，它搭 `GET /api/frontend/init` 的车一次下发（`i18n` 节点）：

```text
GET    /api/frontend/init（匿名可访问，既有聚合初始化端点）
       → { frontendConfig, loginConfig, tenant, defaultPreference, defaultTheme,
           storage, push,
           i18n: {                             // 只含 scope=FRONTEND
             "version": "2026-12-09T13:05:00Z", // 该租户 FRONTEND 行 max(update_time)；无覆写为 null
             "namespaces": {                   // 按前端 namespace 分组；无覆写为空对象 {}
               "common": { "actions": { "delete": "移除" } },
               "layout": { "headerUser": { "logout": "退出" } }
             }
           } }
```

两条作用域的接口**不共享返回通道**：

- `FRONTEND` 覆写只随 `GET /api/frontend/init` 的 `i18n` 节点下发，前端拿它覆盖本地基线并按 `version` 与 localStorage 缓存比对；后端 `MessageSource` 永不读取。
- `BACKEND` 覆写只被 `I18nOverrideProvider` 消费，接口不对外返回给前端渲染。
- `/api/i18n/messages`（管理页）是唯一能同时看到两类数据的入口，且需要「高级配置」权限。
- 刻意**不再保留** `GET /api/i18n/overrides`：init 本就是聚合初始化端点、已在匿名放行名单内，再开一条覆写读取通道只会让前端为同一件事多付一次往返，也会让「哪条是权威源」变得含糊。

`GET /api/frontend/init` 必须**匿名可访问**（登录页自身也要国际化），且必须在控制器执行前建立租户上下文（`X-Tenant-Code` → Host 子域 → 默认租户），否则取不到该租户的覆写。响应内容仅含 `FRONTEND` 行，即使被匿名访问也不会泄露后端错误文案的租户定制内容。

---

## 5. 前端设计

### 5.1 i18next 接入

新增依赖 `i18next` + `react-i18next`。词表文件已按业务域分好（`locales/{lng}/*.ts`），`index.ts` 聚合出的对象**本身就是 namespace → 词条的映射**，可直接作为 `resources` 使用：

```ts
import { zhCN } from '@/i18n/locales/zh-CN';   // { common: {...}, layout: {...}, auth: {...}, ... }
import { enUS } from '@/i18n/locales/en-US';

await i18next.init({
  defaultNS: 'common',
  ns: Object.keys(zhCN),                        // 11 个前端 namespace，见 §5.2
  keySeparator: '.',
  fallbackLng: 'zh-CN',
  resources: { 'zh-CN': zhCN, 'en-US': enUS },   // 每项即一个 ns 的基线
  parseMissingKeyHandler: (key) => key,         // 缺失返回 key，与后端行为一致
  interpolation: { escapeValue: false, prefix: '{{', suffix: '}}' },
});
```

语言状态仍以既有 `locale-store` 为唯一事实来源，切换时调用 `i18next.changeLanguage(locale)`；不引入 `LanguageDetector`，避免与 store 争抢初始化时机。

`useNebulaI18n()` 保留为薄封装（返回 `{ locale, setLocale, toggleLocale, t }`），内部把完整点分 key 拆成 `namespace + 剩余路径` 后委托 i18next——**存量 83 个文件的调用点零改动**（详见 §5.2）。

### 5.2 命名空间按模块划分

**namespace 与「key 首段」一一对应，也与词表文件一一对应**，找 key 时按模块定位即可：

| namespace | 词表文件 | 覆盖范围 |
|---|---|---|
| `common` | `common.ts` | **全局通用词条**（跨模块复用的动词、状态、空态、分页），见 §5.3 |
| `layout` | `layout.ts` | 布局、侧边栏、标签页、头部菜单、站内信入口 |
| `auth` | `auth.ts` | 用户/角色/组织/菜单/按钮/API/权限/个人资料 |
| `system` | `system.ts` | 系统配置（字典、参数、通知） |
| `tenantSettings` | `tenant-settings.ts` | 企业资料与品牌 |
| `scheduler` | `scheduler.ts` | 调度任务与运行记录 |
| `audit` | `audit.ts` | 审计日志 |
| `onlineUser` | `online-user.ts` | 在线用户 |
| `loginLog` | `login-log.ts` | 登录日志 |
| `siteMessage` | `site-message.ts` | 站内信与公告 |
| `storageManage` | `storage-manage.ts` | 文件与上传任务 |

**key 形态**：`{namespace}.{group}.{element}`，例如 `auth.roleManagement.actions.create`、`common.actions.delete`。

**路由方式**：调用方仍写完整点分路径，`t` 按首段自动路由：

```ts
// 调用方（83 个文件，保持原样）
t('auth.roleManagement.title')

// useNebulaI18n 内部实际执行
const [ns, ...rest] = key.split('.');
i18next.t(rest.join('.'), { ns });        // → i18next.t('roleManagement.title', { ns: 'auth' })
```

这个适配只有几行，换来的是**真实 namespace**：

- **可按模块定位**：`auth.*` 只会出现在 `auth.ts`，不会散落在单一大文件里；
- **可按模块下发覆写**：`sys_i18n_message.module_code` 直接等于 namespace，管理页可按模块筛选（§5.5）；
- **为懒加载留出结构**：首版仍一次性 `resources` 注入（词表总量约 1300 条，无需拆包）；单个模块膨胀后可独立拆 chunk，用 `loadNamespaces('auth')` 按需加载；
- **类型不变**：`NebulaMessages` / `NebulaMessageKey` 结构与现状一致，编译期校验继续生效。

> **注意同名不同物**：前端有 `auth` namespace，后端有 `auth` bundle，二者**毫无关系**——前端只加载自己这 11 个 namespace，后端 bundle 从不下发前端（§3.4）。同名只是巧合，不会混入同一实例。

### 5.3 全局通用词条（`common` 命名空间）

目标：**改一处，全局生效**。客户把"删除"改成"移除"，全站 10 个删除按钮一起变；把"新增"改成"创建"，全站 6 个新增按钮一起变——而不是逐页改。

#### 5.3.1 首批清单

| key | zh-CN | en-US |
|---|---|---|
| `common.actions.create` | 新增 | Create |
| `common.actions.edit` | 编辑 | Edit |
| `common.actions.delete` | 删除 | Delete |
| `common.actions.save` | 保存 | Save |
| `common.actions.cancel` | 取消 | Cancel |
| `common.actions.confirm` | 确认 | Confirm |
| `common.actions.search` | 查询 | Search |
| `common.actions.reset` | 重置 | Reset |
| `common.actions.refresh` | 刷新 | Refresh |
| `common.actions.export` | 导出 | Export |
| `common.actions.close` | 关闭 | Close |
| `common.actions.more` | 更多操作 | More |
| `common.status.enabled` | 启用 | Enabled |
| `common.status.disabled` | 禁用 | Disabled |
| `common.yes` / `common.no` | 是 / 否 | Yes / No |
| `common.empty` | 暂无数据 | No data |
| `common.pagination.total` | 共 {{total}} 条 | Total: {{total}} |

`common` 现已存在 `actions.confirm` / `actions.cancel` / `pagination.total` 等条目，属于同一思路的延续，本次是把清单补齐并确立规则。

#### 5.3.2 收录规则（写进前端规范）

1. **标准 CRUD 动词一律用全局 key，不带宾语**。新增/编辑/删除/保存/取消/查询/重置/刷新/导出都收敛到 `common.actions.*`。即使原本文案带宾语（`新增角色`、`新增菜单`、`新增参数`…），也统一改为通用词"新增"——宾语由所在页面/表头/行内位置提供，不需要写进按钮文案。**这些带宾语的写法本质是重复，不是差异化。**
2. **语义不同的动作保留模块 key**。`重置密码`（≠ 重置）、`批量删除`（≠ 删除）、`全部允许` / `清空`（≠ 查询/重置）、`删除该组织`（破坏性提示不同）不并入全局——它们不是同一动作的不同措辞，而是不同动作。
3. **`common` 保持小而稳定**。新增全局 key 需满足"至少 2 个模块会用"；不满足就放模块自己的 namespace。`common` 一旦膨胀成第二个大文件就失去意义。

> 弹窗标题这类需要上下文的元素**不并入全局**：`modal.createTitle`（`新增角色` / `新增菜单`）继续保留在模块内——"新增"作为弹窗标题信息量不足，而作为按钮文案已经足够。按钮通用、标题具体，两者分工明确。

#### 5.3.3 存量去重空间（已核实）

当前 11 个模块各自定义了同名 action，其中 8 个措辞**完全一致**，`create` 措辞带宾语但**同属重复**：

| key | 重复出现次数 | 措辞是否一致 |
|---|---|---|
| `actions.save` | 11 | ✅ 全部"保存" |
| `actions.delete` | 10 | ✅ 全部"删除" |
| `actions.edit` | 9 | ✅ 全部"编辑" |
| `actions.search` | 9 | ✅ 全部"查询" |
| `actions.cancel` | 8 | ✅ 全部"取消" |
| `actions.reset` | 6 | ✅ 全部"重置" |
| `actions.refresh` | 5 | ✅ 全部"刷新" |
| `actions.export` | 2 | ✅ 全部"导出" |
| `actions.create` | 6 | ⚠️ 措辞带宾语（新增角色/新增菜单/新增按钮/新增接口权限/新增参数/新增模板），按规则 1 **统一收敛为"新增"** |

合计 **66 条可去重词条**。迁移方式：

```ts
// 词表：删除模块内的 actions.create / edit / delete / save / cancel / search / reset / refresh / export
// 调用点：
t('auth.roleManagement.actions.create')   →   t('common.actions.create')
t('auth.roleManagement.actions.delete')   →   t('common.actions.delete')
t('system.config.param.actions.create')   →   t('common.actions.create')
```

> 这一步是**有意的调用点收敛**，与 §5.2 的"零改动"不矛盾：命名空间改造本身不动调用点；全局词条去重是独立的、可分批进行的清理，两者分开排期。

#### 5.3.4 风险与边界

全局 key 的代价是**无法只改某一页**。收敛到"新增"后，若某个租户确实要求"用户管理页显示'新增用户'、角色页显示'新增角色'"，正确做法是：

1. 优先确认是否真有必要——按钮位于"用户管理"页内，宾语通常由上下文提供；
2. 确有必要时，为**该页单独**加模块 key（如 `auth.userManagement.actions.createUser`），不复用全局 key，也不改回模块内的通用 `create`；
3. 特例只允许出现在确实需要区分的页面，不能因此把 `common.actions.create` 退回成 6 个模块副本。

因此管理页在覆写 `common.*` 时必须给出明确提示：「该项影响全站所有使用处」，并列出受影响模块。否则客户改完发现全站按钮都变了，会认为是缺陷。

### 5.4 插值：改用 i18next 内置能力

现状是自研方案没有插值，调用点手动做字符串替换——共 **11 处**：

```ts
// 现状
t('common.pagination.total').replace('{total}', String(total))
t('storageManage.confirm.deleteContent').replace('{fileName}', file.fileName)
```

i18next 内置插值后：

```ts
// 改造后：词表写 {{total}} / {{fileName}}，调用点直接传参
t('common.pagination.total', { total })
t('storageManage.confirm.deleteContent', { fileName: file.fileName })
```

**一个必须注意的陷阱**：现有词表里有 **5 条**用了 `{count}` 作占位符（`auth.select.selectedMultiple`、`auth.assignment.selectedUsers`、`audit.pagination.total`、`loginLog.pagination.total`、`onlineUser.pagination.total`）。**`count` 是 i18next 的复数选择保留键**——`t(key, { count: 3 })` 会触发 plural 逻辑并去找 `key_other` / `key_one`，导致命中失败。

因此迁移时**所有 `{count}` 必须改名为 `{{total}}` 或 `{{selectedCount}}`**，不能直接加花括号了事。这条要写进迁移 checklist，否则会踩出一批"分页显示 key"的 bug。

当前词表占位符全量分布（迁移时按此核对，共 12 处）：`{count}`×5、`{fileName}`×2、`{total}`×2、`{variableName}`×2、`{expireAt}`×1。

### 5.5 资源加载与刷新（init 下发 + version 比对缓存）

```
启动：同步套用 localStorage 缓存的覆写（首屏直接是最终文案，不白屏、不闪烁）
  ↓ 既有 init 调用链（页面挂载 / 登录 / 登出 / 切换语言 / 切换租户，各一次）
GET /api/frontend/init  →  i18n: { version, namespaces }
  ↓ version 与缓存不同才覆盖
先还原全部前端 ns 到基线，再按 namespace 逐个深合并：
  i18next.addResourceBundle('zh-CN', 'common', nsOverrides.common, true, true)
  i18next.addResourceBundle('zh-CN', 'auth',   nsOverrides.auth,   true, true)
  ...
  ↓ 同时回写 localStorage { version, locale, namespaces }
```

覆写的 `i18n` 节点**按 namespace 分组**，与前端 ns 结构对齐：

```json
{
  "version": "2026-12-09T13:05:00Z",
  "namespaces": {
    "common": { "actions": { "delete": "移除" } },
    "auth":   { "roleManagement": { "title": "岗位管理" } }
  }
}
```

- 节点只含 `scope = FRONTEND` 的覆写行，前端拿到的就是"覆盖前端配置文件（`locales/*.ts`）中对应 key 的值"；后端错误文案不在其中。无覆写时 `version` 为 `null`、`namespaces` 为 `{}`。
- 服务端把扁平 `message_key`（如 `common.actions.delete`）按首段拆成 `namespace + 剩余路径` 后分组返回，**拆分逻辑只存在于服务端一处**，前端不做 key 解析。
- `version` 由服务端给出（该租户 `FRONTEND` 覆写行的 `max(update_time)`），与 localStorage 缓存比对：**相同则完全不动资源包**（因此不触发任何重渲染），不同才重合并。
- localStorage 缓存 `{ version, locale, namespaces }`，启动时**先同步套用缓存**再等 init 校验——未登录的登录页同样以租户覆写渲染首屏。
- **运行期刷新（保存即生效，不做推送）**：文案管理页保存/删除成功后，本页签直接把新值按 namespace 合并进运行期资源并回写缓存，不请求任何接口；其他页签与其他设备通过下一次 init 自然生效。因此**不引入 SSE / WebSocket / EventSource / 定时轮询，也没有任何 i18n 专属探测请求**。
- **初始化时机复用**：登录、登出、切换语言、切换租户都复用既有 init 调用链各触发一次初始化，覆写搭车下发，不为 i18n 单独增加接口调用次数。
- `parseMissingKeyHandler` 在 dev 环境额外 `console.warn`，与后端"返回 key"行为一致。

### 5.6 参数上架（补齐 §2.3 的断链）

四件事缺一不可，漏一件就是"改了不生效"：

| # | 改动 | 位置 |
|---|---|---|
| 1 | `GeneralConfigDto` 增 `defaultLocale` / `localeOptions` | `nebula-param-api` |
| 2 | `SystemParamDefinitions` 增两条 define（`moduleCode = frontend`） | `nebula-param-core` |
| 3 | `TAB_CONFIGS` 的「前端」tab 补齐 `fields`（或新开「界面」tab） | `web/…/advance-config-data.ts` |
| 4 | `assignConfigValue` 补对应分支 | 同上 |

> **兼容性警告**：`GeneralConfigDto` 是"一个对象、一次 PUT 全量提交"的结构。新增字段必须是**可空且带回退**的，否则旧前端提交会把新字段写成 null，把租户配置清空。

`localeOptions` 是数组，`sys_param.data_type` 用 `MULTIPLE`，值沿用 `frontend` 模块现有的 JSON 存法（`writeJson` / `readLocaleOptions`）。

同时把 `tenant-settings-panel.tsx` 里硬编码的语言下拉改为读 `localeOptions`，与平台配置同源。

### 5.7 菜单/按钮多语言

> **实施口径已改为字段方案**（见 [`./i18n-runtime-plan.md`](./i18n-runtime-plan.md) §4.2）：不建 `auth_menu_i18n` / `auth_button_i18n` 子表，改为在 `auth_menu` / `auth_button` 上各加一个 `i18n_key` 字段。下面是最终形态。

```sql
ALTER TABLE auth_menu   ADD COLUMN i18n_key VARCHAR(150) COMMENT '前端词条 key；为空时用 name';
ALTER TABLE auth_button ADD COLUMN i18n_key VARCHAR(150) COMMENT '前端词条 key；为空时用 name';
```

- **语义**：`i18n_key` 有值 → 前端 `t(i18nKey)` 渲染；为空 → 用 `name`。存量行 `i18n_key` 为 NULL，**行为不变，无需数据迁移**。
- **校验归属**：key 指向前端词表（`web/src/i18n/locales/*`），后端拿不到词表，**只做长度约束、不做存在性校验**；存在性由前端编辑页的 key 选择器保证（候选集即本地基线）。
- **渲染**：`i18nKey ? t(i18nKey) : name`，切语言/覆写同时生效。
- **为什么不用子表**：菜单名指向的 key 直接复用 `sys_i18n_message` 的 `scope=FRONTEND` 覆写通道，同一个界面文案只有一个改动入口；子表会再开一条"菜单名覆写"通道，且需要 join 与多语言行管理。

## 6. 错误码契约变更（问题二）

### 6.1 `IErrorInfo` 收缩为纯契约

```java
public interface IErrorInfo {
    String getModule();
    String getCode();
    default String getMessageKey() { return getModule() + "." + getCode(); }
}
```

删除 `String getMessage();`。

**语义定义**（写入 `docs/spec/07-exception.md`）：**解析不到文案时返回 key，`ApiResult.message` 为 key 即代表该错误码缺少翻译资源。**

### 6.2 迁移清单

| 项 | 改动 |
|---|---|
| `BusinessException` | `super(errorInfo.getMessageKey(), cause)`；`defaultMessage = errorInfo.getMessageKey()` |
| `ErrorMessageResolver#resolve(IErrorInfo, Locale)` | 兜底参数由 `getMessage()` 改为 `getMessageKey()` |
| 16 个枚举 / 278 个常量 | 删除 message 字段，改为行尾注释写 properties 中的真实中文并标注来源 |
| `StorageSettingsServiceImpl` | 原 `getMessage() + "：" + reason` 改为 `new BusinessException(STORAGE_SETTINGS_INVALID, reason)`，`：{0}` 写进 properties |
| `RemoteServiceSupport` | **保留** `new BusinessException(code, message)`。语义：`messageKey == null` ⇒ 不再翻译，直接用 `defaultMessage`（跨服务已翻译文案不能二次翻译） |
| `ExceptionHandlerAdvice` 中文常量 | `INVALID_CONTENT_TYPE_MESSAGE` / `PARAM_INVALID_MESSAGE` / 兜底文案下沉 properties，删常量 |
| `MethodArgumentNotValidException` | 校验注解 message 硬编码中文（如 `@NotBlank(message = "用户名不能为空")`）纳入本次范围或单独立项；这是用户最易撞到的一类报错 |
| 3 个测试断言 `AuthErrorInfo.X.getMessage()` | 改为断言 `getMessageKey()` 或解析后文案 |
| `docs/spec/07-exception.md` §1.2 | 同步删除 `getMessage()` |

### 6.3 CI 护栏（**没有这一步，§6.1/6.2 等于没做**）

单纯"返回 key"只是把静默错误变成用户看到 `auth.10004`。真正的修复是让漏配**在构建阶段失败**：

| # | 测试 | 作用 |
|---|---|---|
| G1 | 反射遍历所有 `IErrorInfo` 实现，断言每个 `getMessageKey()` 在 `zh_CN` 与 `en_US` 中均存在且非空 | 抓「枚举有码、资源无词」——当前至少 44 个 |
| G2 | 断言每个 bundle 的 `zh_CN` 与 `en_US` key 集合完全相等 | 落实规范中「i18n 中英成对新增」；抓「加了中文忘英文」 |
| G3 | 断言中英文占位符 `{n}` 集合一致 | 抓「英文漏了 `{0}` 导致 MessageFormat 丢参」 |
| G4 | 扫描 `classpath:i18n/*/messages*.properties`，断言全部出现在 `messageBasenames` | **直接抓出 crypto 漏注册这类问题** |

同时根治 basename 维护方式：改用 `PathMatchingResourcePatternResolver` 扫 `classpath*:i18n/*/messages` 自动生成 basenames，不再手工维护硬编码列表。

> **实施版调整**：四道护栏实现为**独立 CI 校验脚本** `scripts/i18n-check.sh`（G1–G4，零构建、秒级），并由 `mvn verify` 的 `i18n-check` profile 调同一脚本；不写成每个业务模块的单测（16 个枚举分散在 10 个模块，逐模块写测试既重复又漏聚合校验）。详见实施计划 B6 / S4。

### 6.4 前端的三道保险（避免用户看到裸 key）

1. **编译期**：`IErrorInfo` 去掉 `getMessage()` 后枚举无文案可回退，漏配无处可藏。
2. **CI 期**：§6.3 四道护栏，漏配进不了生产。
3. **运行期**：前端对 `message` 做模式识别——形如 `^[a-z][a-z0-9]*\.[0-9]{5,}$` 判定为裸 key，**改显示通用文案**（"系统繁忙，请稍后重试"）并上报，`console.warn` 打印 key。开发环境一眼定位，生产用户不会看到 `auth.10004`。

   注意这里**不做本地化补偿**：前端不持有后端词条（§3.4），不尝试把 `auth.10004` 翻译成中文。裸 key 的正确修法是补 properties + 让 G1 拦住它，而不是在前端兜一层。

---

## 7. 兼容与迁移

| 项 | 兼容性 |
|---|---|
| `IErrorInfo` 接口收缩 | **破坏性**，但仅限本仓 16 个枚举与 3 个测试；无对外 SDK 影响 |
| `ApiResult.message` 在漏配时变 key | 语义变化。因有 §6.3 护栏，正常环境不触发 |
| `GeneralConfigDto` 增字段 | 需可空 + 回退，见 §5.6 |
| `sys_i18n_message` | 新增表，无迁移；`scope` 首次引入，两条通道互不可见 |
| `auth_menu` / `auth_button` 的 `i18n_key` | 新增列，可空；为空时行为与现状完全一致，**存量数据无需迁移** |
| 前端 `t()` 调用点 | 零改动（§5.2 key 首段路由）；仅 §5.3.3 去重与 §5.4 插值为**有意改动** |
| 移动端 | 本次不动 UI，仅保证协议与 SDK 类型就位 |

SQL 交付物：新增表结构进 `docs/sql/init/`（双方言），存量升级脚本进 `docs/sql/<目标版本>/`。

---

## 8. 分阶段实施

| 阶段 | 内容 | 交付价值 | 风险 |
|---|---|---|---|
| **P0** | §6 全部（接口收缩 + 278 常量改造 + 4 道护栏）+ crypto basename 修复 + 自动扫描 basenames | 立刻止血：所有漏配在 CI 暴露；英文环境不再返回中文 | **低**（机械改造 + 1 处拼接点） |
| **P1** | §5.1–5.4 前端 i18next 替换（含按模块 ns、全局词条清单、插值改造）+ §5.6 参数上架 | 前端具备运行期改文案能力；`frontend.*` 参数首次真正可见可改 | **中**（provider/store 重写；11 处插值调用点；`GeneralConfigDto` 全量 PUT 兼容性） |
| **P1.5** | §5.3.3 全局词条去重（66 条，含 6 处 `create` 收敛为通用"新增"）+ 调用点收敛到 `common.actions.*` | 客户改一处即全局生效，词表不再重复 | **低**（纯机械替换，可分批） |
| **P2** | §4 覆写层（`sys_i18n_message` + `scope` 分流 + SPI + 缓存 + 管理接口 + 编辑页），**先只落 `BACKEND` 作用域** | 客户可自助改"登录失败，请联系管理员" | **中高**（B1–B4 四个边界） |
| **P3** | 打通 `FRONTEND` 作用域（§5.5 init 下发 `i18n` 节点 + 按 ns 深合并 + `version` 比对缓存）+ §5.7 菜单/按钮多语言 | 界面文案与菜单名也可自助改，切语言后真正生效 | **中**（DDL 已就绪，主要是接口契约与前端渲染链路） |

**依赖关系**：

- P0 完全独立，应先合。
- P1 的"库替换 + 命名空间 + 全局词条清单 + 参数上架"可独立先行；其"拉取覆写"依赖 P2 的接口。
- P1.5 只依赖 P1（`common` ns 就位即可），与 P2/P3 无耦合。
- P2 与 P3 共用同一张表和同一套管理页，`scope` 字段在 P2 建表时就位，P3 只是把 `FRONTEND` 通道接上——**不需要二次改表**。

---

## 9. 验收标准

| # | 场景 | 期望 |
|---|---|---|
| V1 | 管理员把 `BACKEND` 的 `auth.10004` 中文改为"登录失败，请联系管理员" | 无需发版，下次登录失败即返回新文案 |
| V2 | 只改中文、不改英文 | `en-US` 自动回落到基线英文，不出现空值或中文 |
| V3 | 删除该覆写 | 立即回到出厂文案 |
| V4 | 管理员覆写 `FRONTEND` 的 `layout.headerUser.logout` | 前端界面变为覆写值；后端任何接口的 `message` 不受影响 |
| V5 | 同时存在 `FRONTEND` 与 `BACKEND` 覆写 | `GET /api/frontend/init` 的 `i18n` 节点只含前端那条；`auth.10004` 的覆写不出现在 init 响应里 |
| V6 | 前端界面文案被覆写 | 保存后当前页签立即变化（局部合并 + 回写 localStorage）；其他页签与其他设备通过下一次 init（`version` 比对）自然生效，无需整页重载，也不存在 SSE/轮询 |
| V7 | 菜单配置英文名后切到 en-US | 侧边栏/面包屑/标签页显示英文；未配英文的菜单回退中文 |
| V8 | 故意删掉一条 properties 词条 | `mvn test` 在 G1 失败，给出具体 key |
| V9 | 故意只加中文词条 | `mvn test` 在 G2 失败 |
| V10 | 在「高级配置 → 前端/界面」tab | 能看到并修改 `default-locale`、`locale-options`，保存后生效 |
| V11 | 覆写 `common.actions.delete` 为"移除"、`common.actions.create` 为"创建" | 全站 10 个删除按钮、6 个新增按钮同时变化；`重置密码`、`批量删除` 等非标准动作文案不受影响 |
| V12 | 覆写 `auth.roleManagement.title` | 仅角色管理页标题变化，其他模块无影响（验证 namespace 隔离） |
| V13 | 分页文案改为 `{{total}}` 插值 | `t('common.pagination.total', { total: 42 })` 正确渲染，不触发 i18next 复数逻辑 |
| V14 | 新增语言 `ja-JP` | 只需加后端 properties、前端 locales 目录、`NebulaLocale` 联合类型与 antd/dayjs 语言映射，再在 `locale-options` 加一项；**无需改任何业务逻辑** |

---

## 10. 需同步更新的规范与文档

| 文件 | 改动 |
|---|---|
| `docs/spec/07-exception.md` | 删除 `IErrorInfo#getMessage()`；新增「缺 key 返回 key」语义；新增 §6.3 护栏要求 |
| `docs/spec/04-database.md` | `nebula-frontend` 前缀行增补 `sys_i18n_message`；`auth_menu` / `auth_button` 增加 `i18n_key` 列 |
| `docs/spec/12-multitenancy.md` | 租户级表清单增补；「高级配置」页签说明补充「界面/文案」 |
| `docs/spec/10-config.md` | 若新增 `nebula.web.i18n.*` 配置项（如缓存 TTL、是否允许覆写）需登记 |
| `docs/projects/nebula/frontend/configuration.md` | 补充 `frontend.default-locale` / `locale-options` 的**界面入口** |
| `docs/projects/nebula/frontend/design-and-implementation.md` | 新增「i18n 约定」一节：namespace 与模块的对应关系、key 命名形态、`common` 全局词条收录三规则、`{count}` 禁用作占位符 |
| `docs/projects/nebula/release/changelog.md` | 各阶段实施完成后在 `[Unreleased]` 记录；**本文档本身不记 changelog**（设计稿不代表功能交付） |

---

## 11. 风险与开放决策

### 11.1 开放决策（实施前需拍板）

| # | 问题 | 建议 |
|---|---|---|
| O1 | `fallbackLng` 与基线语言取哪个 | `en-US` 作技术基线，`zh-CN` 作产品默认（`nebula.web.default-locale`） |
| O2 | 是否补 `messages.properties` 英文基线 | 建议补，把回退链钉死为 `locale → 基线`，不依赖 Spring 版本对 `en` 的模糊匹配行为 |
| O3 | 校验注解 message 是否纳入 P0 | 建议**单独立项**：涉及全仓 `model/req`，改动面大且与本文主线正交 |
| O4 | 覆写是否保留历史版本 | 首版不做，靠审计日志；若客户强需求再评估 |
| O5 | `FRONTEND` 覆写的 key 由前端校验是否足够 | 可接受：编辑页持有本地基线，且该通道只影响前端展示；后端仍做格式校验，管理页可见全部写入行。若后续要强约束，再让前端构建时产出 key 清单交给后端 |
| O6 | ~~`common.actions.create` 是否保留~~ | **已定**（2026-12-09）：保留并收敛。现有 6 处带宾语的 `actions.create` 属重复，统一改为"新增"；需要宾语的特例另开模块 key |
| O7 | 全局词条去重是否一次做完 | 建议分批：先做措辞 100% 一致的 8 个动词（60 条），再单独做 `create` 的 6 处（需同步调整按钮文案长度与布局核对） |

### 11.2 主要风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| `MessageSource` 递归/循环依赖 | 启动失败或请求栈溢出 | §4.6 B2/B3；P2 必须有针对性单测 |
| `GeneralConfigDto` 全量 PUT 清空新字段 | 租户配置丢失 | §5.6 兼容性警告；保存前做 diff 校验 |
| 前端 bundle 拉取阻塞首屏 | 白屏 | 本地基线先渲染 + `version` 比对跳过覆盖 |
| 覆写表被写入大量无意义 key | 词条失控 | D3：只允许覆写基线已存在的 key |
| 278 个常量机械改造引入笔误 | 错误码错位 | P0 改造后跑 G1，任何错位立即暴露 |

### 11.3 验证命令（复现 §2 的现状结论）

```bash
# 枚举数量与常量总数
grep -rl "implements IErrorInfo" --include=*.java . | grep -v /target/ | grep -v Test | wc -l   # 16
for f in $(grep -rl "implements IErrorInfo" --include=*.java . | grep -v /target/ | grep -v Test); do
  grep -cE '^\s+[A-Z][A-Z0-9_]*\("?[0-9]*"?,\s*"' "$f"; done | awk '{s+=$1} END {print s}'            # 278

# 词条总数
for f in $(find . -path "*/src/main/resources/i18n/*/messages_zh_CN.properties"); do
  grep -c '=' "$f"; done | awk '{s+=$1} END {print s}'                                            # 234

# crypto bundle 未注册
grep -n "messageBasenames" -A12 nebula-base/nebula-base-web/src/main/java/cn/cloudomni/nebula/web/config/NebulaWebProperties.java

# 高级配置「前端」tab 为空字段
grep -n "tabName: '前端'" web/src/pages/system/config/general/advance-config-data.ts

# 菜单名称无语言维度
grep -n "CREATE TABLE IF NOT EXISTS auth_menu " -A25 docs/sql/init/mysql/01-init-structure.sql | grep "name VARCHAR"
```
