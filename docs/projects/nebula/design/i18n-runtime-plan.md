# 国际化运行时改造实施计划（i18n-runtime-plan）

> 状态：**历史实施计划**（2026-12-09）。后台设计背景见 [`i18n-runtime.md`](./i18n-runtime.md)。下文保留当时的改造步骤与核查位置；当前业务错误码契约以仓库 `docs/spec/07-exception.md` 为准。

---

## 0. 摘要

把「文案」从代码变成数据，用四条**互不加载对方资源**的链路各自落地，用 CI 护栏保证漏配无法进生产：

| 链路 | 基线 | 覆写 | 归属方 |
|---|---|---|---|
| ① 后端错误消息 | classpath `i18n/{module}/messages_*.properties` | `sys_i18n_message` 中 `scope = BACKEND` | 后端独占 |
| ② 前端界面文案 | `web/src/i18n/locales/*` | `sys_i18n_message` 中 `scope = FRONTEND` | 前端独占 |
| ③ 平台语言参数 | `sys_param` 的 `frontend.default-locale` / `frontend.locale-options` | —（参数本身就是数据） | 前后端各半 |
| ④ 菜单/按钮名称 | `auth_menu.name` / `auth_button.name` | `auth_menu.i18n_key` / `auth_button.i18n_key`（有值则前端 `t(key)`，为空用 `name`） | 后端存 key，前端渲染 |

规模：后端 18 项（B1–B18）、前端 12 项（F1–F12）、交付物 5 项（S1–S5），分 4 波；另含 **6 项一并修复的缺陷（D1–D6）**，见 §1。
口径：**不做兼容层**——契约一次性收紧，不保留新旧两套路径、不做双来源回退（项目仍在 `0.3.0` 开发阶段，没有需要照顾的对外数据或调用方）。
关键路径：**B9 → B10**（SPI 与两处实现装配 + 递归/循环依赖/事务三个边界），其余均可并行。

---

## 1. 本次一并修复的缺陷（D 系列）

凡在 i18n 链路上暴露的缺陷一律本次修掉，不留「下一版再说」。每项都有独立任务号与验证手段。

| ID | 缺陷 | 现象 | 影响 | 任务 |
|---|---|---|---|---|
| **D1** | web 端不带 `Accept-Language` | `web/src/request/create-request-client.ts` 只设 `Authorization` / `X-Tenant-Code` / `X-Client-Type`；mobile 端反而正确带了 | 不修则后端 i18n 对浏览器端**恒返回中文**，整条链路在 web 上不生效 | **F4** |
| **D2** | `localeOptions` 写入被静默丢弃 | `advance-config-data.ts#assignConfigValue` 的 `switch` 只处理 boolean / number / string，没有数组分支，且无 `default` → 直接 fall through | 会让「参数上架」变成「改了不生效」，且无任何报错，属静默数据丢失 | **F6** |
| **D3** | 网关缺 `/api/i18n/**` 路由 | `nebula-gateway-service/src/main/resources/application.yml` 现仅 8 条前缀路由 | 微服务部署下新接口 404 | **B17** |
| **D4** | `crypto` bundle 未注册 | `messageBasenames` 硬编码 10 条，缺 `classpath:i18n/crypto/messages`；7 条词条从未加载 | 该故障至今未被发现，正是因为枚举兜底返回了通顺中文 | **B5** |
| **D5** | 「前端」tab 永不渲染 | `TAB_CONFIGS` 里该 tab 的 `fields: []` → `hasTabParams()` false → `getVisibleTabs()` 过滤 | `frontend.*` 参数在界面上根本不存在，平台语言配置等于只读常量 | **F6** |
| **D6** | ≥44 个错误码无词条 | 278 个常量 vs 234 条词条；`audit`(3)、GitHub OAuth2(9)、微信 OAuth2(15) 三个模块完全没有 bundle | 英文环境永远返回中文 | **B4 + B6** |

> 缺陷与改造任务重叠时以改造任务为准（例如 D4 由 B5 的自动扫描一次性根治，不再保留硬编码列表）。

---

## 2. 解析链路（目标形态）

```
① 后端错误消息
   BusinessException(AuthErrorInfo.INVALID_CREDENTIALS)                    messageKey = auth.10004
     └─ ExceptionHandlerAdvice → ErrorMessageResolver#resolve(key, args, locale)
          └─ NebulaMessageSource
               ├─ ① I18nOverrideProvider#findOverride（scope=BACKEND，按租户懒加载缓存）→ "登录失败，请联系管理员"
               ├─ ② 基线 ReloadableResourceBundleMessageSource（10+ 个 classpath bundle）→ "用户名或密码错误"
               └─ ③ useCodeAsDefaultMessage=true → 返回 key "auth.10004"（= 漏配信号）

② 前端界面文案
   locales/zh-CN/*.ts（11 个 ns，1296 条基线）→ i18next
     ├─ ① addResourceBundle(lng, ns, overrides, deep, overwrite)（scope=FRONTEND）
     ├─ ② 本地基线
     └─ ③ parseMissingKeyHandler → 返回 key
```

两条通道**互不加载对方资源**：`MessageSource` 只查 `scope=BACKEND`；`scope=FRONTEND` 的覆写只随匿名端点 `GET /api/frontend/init` 的 `i18n` 节点下发（**没有独立的 overrides 接口**）。前端 bundle 里没有任何后端错误码文案。

**回退链钉死**：`locale → en 基线 → key`。产品默认 `zh-CN`（`nebula.web.default-locale`），技术基线 `en-US`（补 `messages.properties` 无后缀文件），不依赖 Spring 对 `en`/`zh` 的模糊匹配行为。

---

## 3. 模块与包归属

| 能力 | 落点 | 说明 |
|---|---|---|
| **业务契约**：`II18nMessageService`（列表 / 保存 / 删除 / 基线 key / **载入后端覆写**）、命令 / 查询 / DTO、权限码 | `nebula-frontend-api`：`cn.cloudomni.nebula.frontend.i18n` + 既有 `constant/FrontendApiCodes`、`FrontendButtonCodes` | 与 `IDictService` / `INotifyService` 同范式：**契约层定义服务接口，`-core` 与 `-remote` 各自实现** |
| `II18nMessageService` 实现、**`I18nOverrideProvider` 本地实现**、`sys_i18n_message` 实体 / Mapper / 仓储、按租户覆写缓存 | `nebula-frontend-core` | 已依赖 `base-mybatis` + `base-cache`；新增 `base-web` 依赖（同 `auth-core`/`audit-core`/`scheduler-core` 惯例） |
| `/api/i18n/**` 控制器 | `nebula-frontend-local` | 已依赖 `base-web` |
| `II18nMessageService` 的 Feign 实现 + `I18nOverrideProvider` 实现（委托前者） | `nebula-frontend-remote` | 微服务部署下覆写同样生效（原设计的破洞，见 §3.2） |
| **`I18nOverrideProvider` SPI**、`NebulaMessageSource`、basename 自动扫描、`ErrorMessageResolver` | `nebula-base-web`：`cn.cloudomni.nebula.web.i18n` | SPI 只用 `String`/`Locale`/`Map`，**不 import 任何业务类型**；本层不引持久层 |
| `frontend.default-locale` / `locale-options` 参数定义 | `nebula-frontend-core`（`FrontendParamKeys` 已有）+ `nebula-param-core`（`SystemParamDefinitions`） | 参数注册与业务读取分离 |
| `auth_menu.i18n_key` / `auth_button.i18n_key` 字段（实体、Req/Resp、查询映射） | `nebula-auth` | 只存 key 字符串，**不校验、不联表**（后端拿不到前端词表） |
| 前端引擎、覆写消费、i18n 管理页、菜单/按钮的 key 选择器与渲染 | `web/src/i18n/`、`web/src/api/i18n.ts`、`web/src/pages/system/config/general/`、`web/src/route/build-menu-routes` | 选择器候选集来自本地基线，天然保证 key 存在 |

### 3.1 依赖方向（无环，且不破坏分层）

```text
nebula-base-web            I18nOverrideProvider（SPI）+ NebulaMessageSource
      ▲                    ▲
      │ 实现                │ 实现
nebula-frontend-core   nebula-frontend-remote       （两份实现，均委托 II18nMessageService）
      ▲                    ▲
      └──── nebula-frontend-api ────┘                II18nMessageService + command/query/dto + 权限码
                   ▲
            nebula-base-common                       （公共对象）
```
（箭头 = 依赖）

`base-web` **只定义 SPI、不实现、不依赖任何业务模块**，实现由业务模块按接入模式提供——与 `nebula-base-common` 的 `TenantDataProvisioner` 完全同范式。`-core` / `-remote` 依赖 `base-web` 在仓库里是既有惯例（`auth-core`、`audit-core`、`scheduler-core`），依赖方向无环。

### 3.2 SPI 与两份实现

`base-web` 声明 SPI（只用 JDK 类型，无业务依赖）：

```java
package cn.cloudomni.nebula.web.i18n;

public interface I18nOverrideProvider {

    /**
     * 返回当前租户对指定 key/locale 的覆写文案。
     *
     * <p>约定：无覆写、无租户上下文、读取失败一律返回 {@code null}。
     * 实现必须吞掉自身异常——否则会经异常处理器再次进入 MessageSource，形成递归。</p>
     */
    String findOverride(String messageKey, Locale locale);
}
```

`NebulaMessageSource` 通过 `ObjectProvider<I18nOverrideProvider>` 取用；租户上下文为空（登录前）直接跳过覆写（B1 边界收敛在此，业务侧不必关心）。

实现按接入模式各给一份，**都委托 `II18nMessageService`**，所以行为只有一套语义：

| 模块 | 实现 | 说明 |
|---|---|---|
| `nebula-frontend-core` | `I18nOverrideProviderImpl` → 本地 `II18nMessageService` | 单体 / 本地模式：直连 `sys_i18n_message`，按租户懒加载 + 缓存 |
| `nebula-frontend-remote` | `I18nOverrideProviderImpl` → Feign `II18nMessageService` | 微服务模式：走内部接口拿覆写，同一份缓存策略在服务端 |

```java
// -core / -remote 各一个，约 15 行
@Component
public class I18nOverrideProviderImpl implements I18nOverrideProvider {

    private final II18nMessageService service;

    @Override
    public String findOverride(String messageKey, Locale locale) {
        try {
            return service.loadBackendOverrides(TenantContext.get(), locale).get(messageKey);
        } catch (Exception e) {
            log.warn("i18n 覆写读取失败，降级基线：{}", e.toString());   // B2：绝不上抛
            return null;
        }
    }
}
```

**为什么不把实现只放 `-core`**：微服务部署下容器里只有 `frontend-remote`，没有 `-core`；只放一处会让覆写在远程模式下**静默退回基线**（无 bean → `ObjectProvider` 空 → 纯基线），而这正是原设计没覆盖的场景。

> 接口 `II18nMessageService` 之所以仍放 `nebula-frontend-api`，是因为它是**业务契约**（列表/保存/删除/基线 key + 权限码），要走 `IDictService` 那套 `local`/`remote` 双实现；而 `I18nOverrideProvider` 是 `MessageSource` 的**基础设施消费口**，属 `base-web`。

---

## 4. 数据模型

### 4.1 `sys_i18n_message`（覆写表，单表 + `scope` 分流）

```sql
CREATE TABLE IF NOT EXISTS sys_i18n_message (
    id          CHAR(32)     NOT NULL COMMENT '主键，UUID v7',
    tenant_id   CHAR(32)     NOT NULL COMMENT '租户ID',
    scope       VARCHAR(20)  NOT NULL COMMENT '作用域：FRONTEND-前端界面文案 / BACKEND-后端错误消息',
    message_key VARCHAR(150) NOT NULL COMMENT '消息Key：BACKEND 如 auth.10004；FRONTEND 如 layout.headerUser.logout',
    locale      VARCHAR(20)  NOT NULL COMMENT '语言标签，如 zh-CN',
    content     TEXT         NOT NULL COMMENT '覆写文案；BACKEND 支持 {0} 占位符',
    module_code VARCHAR(50)  COMMENT '所属模块：BACKEND 为后端模块名；FRONTEND 为前端 namespace',
    is_builtin  TINYINT(1)   NOT NULL DEFAULT 0 COMMENT '是否内建',
    remark      VARCHAR(500) COMMENT '备注/变更说明',
    create_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    update_time DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    is_deleted  TINYINT(1)   NOT NULL DEFAULT 0,
    PRIMARY KEY (id),
    UNIQUE KEY uk_i18n_message_scope_key_locale (tenant_id, scope, message_key, locale),
    KEY idx_i18n_message_scope_module (tenant_id, scope, module_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='国际化消息覆写表';
```

- **不 seed 全量**：新租户 0 行，读不到即走基线；因此**不需要** `TenantDataProvisioner` 实现。
- `scope` 进唯一键与索引前缀：两条通道查询永远带 `scope`，key 空间互不干扰。
- 只允许覆写**基线已存在的 key**（`BACKEND` 由后端校验；`FRONTEND` 由前端编辑页校验）。

### 4.2 菜单/按钮：加 `i18n_key` 字段（不建子表）

```sql
ALTER TABLE auth_menu   ADD COLUMN i18n_key VARCHAR(150) COMMENT '前端词条 key，如 layout.menu.userManagement；为空时用 name';
ALTER TABLE auth_button ADD COLUMN i18n_key VARCHAR(150) COMMENT '前端词条 key；为空时用 name';
```

（init 结构同步加到 `01-init-structure.sql` 的建表语句里。）

- **语义**：`i18n_key` 有值 → 前端 `t(i18nKey)` 渲染；为空 → 用 `name`。**存量行 `i18n_key` 为 NULL，行为不变，不需要任何数据迁移。**
- **归属与校验**：key 指向前端词表（`web/src/i18n/locales/*`），**后端拿不到前端词表，因此后端只做长度/格式约束、不做存在性校验**；存在性由前端编辑页保证——选择器的候选集就是本地基线，选不出不存在的 key。
- **渲染优先级**：`i18nKey ? t(i18nKey) : name`，切语言立即生效。
- **与覆写联动（选这个方案的关键收益）**：菜单名指向的 key 若被租户覆写（`sys_i18n_message` 中 `scope=FRONTEND`），**自动生效，不需要第三套机制**。子表方案则会在 `sys_i18n_message` 之外再开一条"菜单名覆写"通道，同一个界面文案出现两个改动入口。
- **接口**：`MenuTreeResp` / `ButtonResp` 增 `i18nKey`；`SaveMenuReq` / `SaveButtonReq` 增 `i18nKey`（`@Size(max = 150)`）；查询直接取列，**不联表、无 N+1**。
- **候选 key 从哪来**：菜单/按钮类文案统一放在前端 `layout` 命名空间的 `menu.*` 下（如 `layout.menu.userManagement`），F10 负责补这一组基线词条。

### 4.3 交付位置

| 内容 | 位置 |
|---|---|
| 新表 + 新列 | `docs/sql/init/mysql/01-init-structure.sql`、`docs/sql/init/postgresql/01-init-structure.sql`（`sys_i18n_message` 建表、`auth_menu`/`auth_button` 增 `i18n_key`） |
| 参数与权限初始数据 | `docs/sql/init/mysql/02-init-data.sql`、`docs/sql/init/postgresql/02-init-data.sql` |
| 存量升级 | `docs/sql/unreleased/{mysql,postgresql}/12-i18n-runtime.sql`（现有序号到 11）：建 `sys_i18n_message` + 两个 `ADD COLUMN i18n_key` |

---

## 5. 后端任务

图例：规模 S ≤ 半天、M ≈ 1 天、L ≥ 2 天。「验收」为该任务的完成判据。

### 波次 W1 — 止血与基础（一次合入，风险低）

| ID | 任务 | 改动点 | 验收 | 规模 |
|---|---|---|---|---|
| **B1** | `IErrorInfo` 收缩为纯契约 | `base-common/.../exception/IErrorInfo.java` 删 `getMessage()`；`BusinessException` 删 `defaultMessage` 字段与全部传参，私有构造 `super(errorInfo.getMessageKey(), cause)`；双参构造改名 `BusinessException.raw(code, translatedMessage)`（跨服务已翻译文案不二次翻译） | 编译通过；`BusinessException` 无 `defaultMessage` 残留（`grep -rn defaultMessage`） | S |
| **B2** | 解析链简化 | `base-web/.../i18n/ErrorMessageResolver.java` 只剩 `resolve(String key, Object[] args, Locale)` 与 `resolve(IErrorInfo, Locale)`；`NebulaWebAutoConfiguration` 的基线上 `setUseCodeAsDefaultMessage(true)`；`ExceptionHandlerAdvice` 的 `PARAM_INVALID_MESSAGE` / `INVALID_CONTENT_TYPE_MESSAGE` 与 `RequestResultConstant.SYSTEM_ERROR_MESSAGE` / `SQL_ERROR_MESSAGE` 下沉 properties，常量删除 | 四个中文常量不再出现在 Java 源码 | S |
| **B3** | 278 个错误码常量改造 | 16 个枚举删 `message` 字段（13 显式 + 3 Lombok `@Getter`），行尾注释标 properties 原文与来源模块；`AuthErrorInfo` 3 处测试断言改 `getMessageKey()` | `grep -rl "implements IErrorInfo" \| wc -l` = 16；常量计数仍 278 | L（机械） |
| **B4** | 补齐 ≥44 条缺失词条（**D6**） | 新建 `i18n/audit/messages_{zh_CN,en_US}.properties`（3 条）、`i18n/auth-github/`（9 条）、`i18n/auth-wechat/`（15 条）；其余按 B6 的 G1 输出逐条补；**中英成对** | B6 的 G1/G2 全绿 | M |
| **B5** | basename 自动化 + crypto 修复（**D4**） | `NebulaWebAutoConfiguration#nebulaMessageSource` 用 `PathMatchingResourcePatternResolver` 扫 `classpath*:i18n/*/messages` 生成 basenames；`NebulaWebProperties#messageBasenames` 降级为「显式追加」；补 `messages.properties`（en 基线） | crypto 7 条词条生效；G4 全绿；新增 bundle 无需改 Java | M |
| **B6** | **CI 校验脚本**（不写模块单测） | 新增 `scripts/i18n-check.sh`（bash + 内嵌 python3 解析，**零构建、秒级**），四道检查：**G1** 扫源码枚举的 `module + code` ↔ 扫 properties 词条，断言双向存在；**G2** 每个 bundle 的 `zh_CN` / `en_US` key 集合相等；**G3** 中英 `{n}` 占位符集合相等；**G4** 所有 `classpath*:i18n/*/messages*.properties` 均出现在扫描结果中（抓 crypto 这类漏注册）。同一脚本由 `mvn -pl nebula-app/nebula-app-starter verify -Pi18n-check`（`exec-maven-plugin`）调用，保证本地 `mvn verify` 与 CI 同一口径 | 脚本本地可直接跑；`mvn verify` 触发同一检查；故意删词条 / 只加中文 / 删英文 `{0}` / 摘掉一个 bundle 四种注入故障各能让脚本非零退出 | M |
| **B7** | 拼接点与远程调用语义 | `StorageSettingsServiceImpl`：`getMessage() + "：" + reason` → `new BusinessException(STORAGE_SETTINGS_INVALID, reason)`，`：{0}` 写进 properties；`RemoteServiceSupport` 改用 `BusinessException.raw(...)` | 存储设置保存失败时文案仍带原因后缀，且中英都正确 | S |

> W1 完成后立刻可验证的价值：**英文环境不再返回中文**——前提是 **F4（D1）同批合入**，否则后端再正确，浏览器端也拿不到英文。这也是 §1 里 D1 与后端 B1–B5 必须同波的原因。

### 波次 W2 — 数据层 + SPI + 参数上架

| ID | 任务 | 改动点 | 验收 | 规模 |
|---|---|---|---|---|
| **B8** | `sys_i18n_message` 持久层 | `docs/sql` 三处（§4.3）；`nebula-frontend-core`：`entity/I18nMessage.java`（继承 `TenantBaseEntity`）、`mapper/I18nMessageMapper`、`repository/I18nMessageRepository`（按 `scope+locale` 批量查、按租户整体失效） | 仓储单测覆盖「按 scope 过滤」「唯一键冲突转为更新」 | M |
| **B9** | SPI（`base-web`）+ 业务契约（`api`）+ `NebulaMessageSource` 装配 | `base-web`：`i18n/I18nOverrideProvider`（SPI，`findOverride(key, locale)`，约定：无覆写/无租户/异常一律 `null`，实现必须吞异常）+ `i18n/NebulaMessageSource`（覆写 → 基线 → key，`applyArgs` 用 `MessageFormat`，另两个 `getMessage` 重载直接委托基线）+ `NebulaWebAutoConfiguration` 把 `MessageSource` bean 换成 `NebulaMessageSource`（保留 `@ConditionalOnMissingBean`）；`nebula-frontend-api`：`i18n/II18nMessageService`（`loadBackendOverrides(tenantId, locale)`、分页查询、保存、删除、基线 key）+ `model.command` / `model.query` / `model.dto` + `FrontendApiCodes`/`FrontendButtonCodes` 增 i18n 权限码 | `MessageSource` bean 类型断言；**无 `I18nOverrideProvider` bean 时行为与纯基线完全一致**；`base-web` 的依赖里不出现任何业务模块（`mvn dependency:tree` 校验） | M |
| **B10** | 两份覆写实现 + 四个边界 | `nebula-frontend-core`：`II18nMessageService` 实现 + `I18nOverrideProviderImpl`（本地直连）；`nebula-frontend-remote`：`II18nMessageService` Feign 实现（`loadBackendOverrides` 走 `GET /api/i18n/internal/backend-overrides`，带内部签名）+ `I18nOverrideProviderImpl`（委托 Feign）。边界收敛：**B1** 无 `TenantContext` 时不进覆写（由 `NebulaMessageSource` 判空短路，业务侧不关心）；**B2** 实现内部 try-catch 记 warn 返回空/`null`（防递归）；**B3** `ObjectProvider` 注入 + 只依赖无事务只读组件 + `@Lazy`（防循环依赖）；**B4** 不开事务（`Propagation.NOT_SUPPORTED`），直连已提交数据（防回滚后解析）。两份实现均委托 `II18nMessageService`，语义单点（§3.2） | 四条边界各一个单测；`nebula-frontend-remote` 模式下覆写经 Feign 同样生效；`mvn -pl nebula-app/nebula-app-starter test` 启动无环 | L |
| **B11** | 按租户缓存与失效 | 复用 `base-cache` `DynamicTtlCache`：首次访问某租户时整租户 `scope=BACKEND` 行载入本地 Map，键 `tenantId\|locale\|key`；保存/删除后按租户整体失效；复用 `/api/frontend/caches` 治理页可见可清 | 覆写生效后无需重启；清缓存后回基线 | M |
| **B12** | `frontend.*` 参数登记 | `SystemParamDefinitions` 增 `frontend.default-locale`（SINGLE）、`frontend.locale-options`（MULTIPLE）；`02-init-data.sql` 双方言增两行 | 新装环境 `sys_param` 有这两行；`getFrontendConfig()` 读得到 | S |

### 波次 W3 — 覆写通道 + 菜单多语言

| ID | 任务 | 改动点 | 验收 | 规模 |
|---|---|---|---|---|
| **B13** | 管理接口 | `nebula-frontend-local/.../I18nController`：`GET /api/i18n/messages`（分页，`scope` 必填，支持 `locale`/`moduleCode`/`keyword`）、`PUT`（公共校验 locale ∈ `locale-options`、content 非空与长度；`BACKEND` 额外校验 key 在基线）、`DELETE`（恢复基线）；`@NebulaApiPermission` + `@NebulaPermission` + `@NebulaAudit`；权限码进 `FrontendApiCodes`/`FrontendButtonCodes` | 无权限 403；写入后 B11 缓存失效；审计可查 | M |
| **B14** | 基线 key 索引 | **构建期**扫 `classpath*:i18n/*/messages*.properties` 生成 `META-INF/i18n-keys.json`（maven 插件或测试期生成的资源均可），`GET /api/i18n/baseline-keys?moduleCode=` 只读该索引 | 不给 `ReloadableResourceBundleMessageSource` 加反射；接口响应含 key 与默认文案 | M |
| **B15** | init 下发 `i18n` 节点 | `GET /api/frontend/init` 响应新增 `i18n: { version, namespaces }`，由 `I18nFrontendOverrideAssembler` 装配（租户按 `X-Tenant-Code` → Host 解析，响应头带 `Vary`）；服务端把扁平 `message_key` 按首段拆成 `namespaces.*`；`version` 取该租户 `FRONTEND` 行 `max(update_time)`，无覆写时为 `null` 且 `namespaces` 为 `{}`；**只含 `scope=FRONTEND`**；不新增独立覆写端点 | 未登录可访问 init；`BACKEND` 行绝不出现在响应里；改一条覆写后 `version` 变化 | M |
| **B16** | 菜单/按钮多语言字段 | `auth_menu` / `auth_button` 增 `i18n_key`（§4.2）；实体、`MenuTreeResp` / `ButtonResp`、`SaveMenuReq` / `SaveButtonReq`、本地/远程转换器同步；只做 `@Size(max=150)` 约束，**不做 key 存在性校验**（后端没有前端词表） | 保存/查询往返后 `i18nKey` 不丢；`i18nKey` 为空的行行为与现状完全一致；无联表、无 N+1 | S |
| **B17** | 网关、内部前缀与权限数据（**D3**） | `nebula-gateway-service/src/main/resources/application.yml` 增 `/api/i18n/**`；**`/api/i18n/internal` 登记进 `InternalRequestSigner#isInternalPath` 与网关 `InternalPathBlockFilter`**；`02-init-data.sql` 增 API 码 / 按钮码 / 「高级配置」下的 i18n 管理菜单 | 微服务模式下前端可访问；`GET /api/i18n/internal/**` 经网关返回 404；`-remote` 边车调用带签名且成功 | S |
| **B18** | 后端集成测试 | 解析链路（覆写命中/基线命中/key 兜底三态）、匿名租户解析、`scope` 隔离、缓存失效 | `mvn test` 全绿；V1–V3、V5 有对应断言 | M |

---

## 6. 前端任务

### 波次 W1 — 引擎替换与语言协商

| ID | 任务 | 改动点 | 验收 | 规模 |
|---|---|---|---|---|
| **F1** | 接入 i18next + react-i18next | `web/package.json`；新增 `web/src/i18n/index.ts`：`defaultNS='common'`、`ns` 11 个、`keySeparator='.'`、`fallbackLng='zh-CN'`、`resources:{'zh-CN':zhCN,'en-US':enUS}`、`parseMissingKeyHandler:(k)=>k`、`interpolation:{escapeValue:false}` | 缺失 key 返回 key；`npm run typecheck` 通过 | M |
| **F2** | 用薄 adapter 取代自研引擎 | 删 `web/src/i18n/messages.ts` 与 `use-nebula-i18n.ts` 里的手写 `resolveMessage`；`useNebulaI18n` 改为 `t(key, opts?)` → 按首段拆 `ns` + 剩余路径委托 `i18next.t`。**这不是兼容层**：`key 首段 = namespace` 是结构事实，集中一处优于在 83 个文件里各写一遍 | 83 个调用点无需改动即可工作；新增 `t(key, {total})` 插值可用 | M |
| **F3** | 类型改造 | `web/src/i18n/types.ts` 删手写 interface，`locales/*/index.ts` 改 `as const` 推导；用 i18next `CustomTypeOptions` 承接；`NebulaMessageKey` 保留为导出类型别名 | 拼错 key 编译期报错（抽 3 个文件验证） | M |
| **F4** | 语言协商（**D1 缺陷修复**） | `web/src/request/create-request-client.ts`：从 `locale-store` 取 locale 写 `Accept-Language`（与 `X-Tenant-Code`/`X-Client-Type` 同级），401 刷新重试分支同步携带；`web/src/main.tsx`：先 `await i18next.init()` 再挂载；切语言调 `changeLanguage`，antd/dayjs 沿用既有 `nebula-provider.tsx` 联动 | 切到 en-US 后请求头带 `Accept-Language: en-US`，登录失败返回英文文案（依赖 B1–B5） | S |
| **F5** | 插值迁移 | 11 处 `.replace()` → 传参（`t('common.pagination.total', { total })`）；**5 处 `{count}` 改名**为 `{{total}}` / `{{selectedCount}}`，zh-CN 与 en-US 同步改（`auth.select.selectedMultiple`、`auth.assignment.selectedUsers`、`audit/loginLog/onlineUser.pagination.total`） | `grep -rn "\.replace('{" web/src` 归零；`grep -rn "{count}" web/src/i18n` 归零；分页渲染正确且不触发 plural | M |

### 波次 W2 — 参数上架与词条收敛

| ID | 任务 | 改动点 | 验收 | 规模 |
|---|---|---|---|---|
| **F6** | 参数上架（**D2 + D5 缺陷修复**） | `web/src/types/param.ts` 的 `GeneralConfigDTO` 增 `defaultLocale?: string`、`localeOptions?: string[]`；`advance-config-data.ts` 的「前端」tab 补两条 `fields`（`defaultLocale` SINGLE、`localeOptions` MULTIPLE，`optionCode` 指向语言字典）；`assignConfigValue` **新增数组分支**（D2：现有 switch 无 list 分支且无 `default`，`localeOptions` 会被静默丢弃）；`tenant-settings-panel.tsx` 语言下拉改读 `localeOptions` | 「高级配置 → 前端」tab 出现（`hasTabParams` 自动放行）；改默认语言并保存后刷新生效；企业设置下拉与平台配置同源 | M |
| **F7** | 全局词条去重 | `locales/*/common.ts` 补齐标准动词（`create` / `edit` / `delete` / `save` / `cancel` / `search` / `reset` / `refresh` / `export`）+ `status.enabled` / `status.disabled` / `yes` / `no` / `empty` / `pagination.total`；删除 8 个模块内同名 action（60 条）并把调用点收敛到 `common.actions.*`；`create` 的 6 处（新增角色/菜单/按钮/接口权限/参数/模板）作为第二批单独做，同步核对按钮文案长度与布局；`重置密码`、`批量删除` 等属不同动作，保留模块 key | 覆写 `common.actions.delete` 后全站删除按钮同变；`重置密码`/`批量删除` 不受影响；无残留 `xx.actions.delete` | L（可分批） |

### 波次 W3 — 覆写消费与菜单渲染

| ID | 任务 | 改动点 | 验收 | 规模 |
|---|---|---|---|---|
| **F8** | 覆写消费（init 下发 + version 比对缓存） | 消费 `GET /api/frontend/init` 响应里的 `i18n`（复用 `authService.getInit` 调用链，**不新增任何 i18n 请求**）；启动时先同步套用 localStorage 缓存 `{version, locale, namespaces}`（首屏不变形），init 返回后比对 `version`：变化才按 ns `i18next.addResourceBundle(lng, ns, res, true, true)` 并回写缓存，未变化时不动资源、不触发重渲染；登录/登出/切语言/切租户复用既有 init 调用链各一次 | 覆写生效且无闪烁；`version` 未变时不重复覆盖；首屏不出现「基线 → 覆写」跳变 | M |
| **F9** | i18n 管理页 | 高级配置下新增「界面文案 / 错误消息」双 tab：列表（scope/locale/module/keyword 筛选）、编辑、删除恢复基线、并排显示基线原文；覆写 `common.*` 时提示「影响全站所有使用处」并列出受影响模块 | 管理员可完成 V1/V3/V4；`common.*` 有影响面提示 | L |
| **F10** | 菜单/按钮 key 选择器与渲染 | ① 渲染：`build-menu-routes`、面包屑、标签页统一走 `pickName(item) = item.i18nKey ? t(item.i18nKey) : item.name`；② 选择器：新增 `I18nKeyPicker` 组件，候选集从本地基线枚举（`flattenKeys(zhCN)`，只列 `layout.menu.*` 等白名单 ns），支持搜索/清除，选中即写入 `i18nKey`；③ 菜单/按钮表单接入该组件；④ 补 `layout.menu.*` 一组常用菜单词条（含 en-US） | 切到 en-US 后侧边栏/面包屑/标签页显示英文；`i18nKey` 为空仍显示 `name`；选择器里选不到不存在的 key；覆写该 key 后菜单名同步变化 | M |
| **F11** | 裸 key 识别 | `web/src/request/business-error.ts`：`^[a-z][a-z0-9]*\.[0-9]{5,}$` 判定为裸 key → 显示通用文案（「系统繁忙，请稍后重试」）+ `console.warn` + 上报；**不做本地化补偿** | 假造一条裸 key 响应，界面上不出现 `auth.10004` | S |
| **F12** | 前端测试 | vitest：init/ns 路由/插值/`{count}` 回归/裸 key/`advance-config-data` 的数组分支；playwright：切语言 + 覆写生效 | `npm test` 全绿 | M |

---

## 7. 契约清单

### 7.1 SPI：`nebula-base-web`（基础设施层）

```java
package cn.cloudomni.nebula.web.i18n;

/** 覆写 SPI：基础设施层定义，`-core` / `-remote` 各实现一份，均委托 II18nMessageService。 */
public interface I18nOverrideProvider {

    /**
     * 返回当前租户对指定 key/locale 的覆写文案。
     *
     * <p>约定：无覆写、无租户上下文、读取失败一律返回 {@code null}；
     * 实现必须吞掉自身异常——否则会经异常处理器再次进入 MessageSource，形成递归。</p>
     */
    String findOverride(String messageKey, Locale locale);
}
```

`NebulaMessageSource` 的装配约定：

| 场景 | 行为 |
|---|---|
| 容器内无 `I18nOverrideProvider` bean | 完全等同纯基线 `ReloadableResourceBundleMessageSource` |
| `TenantContext` 为空（登录前） | 跳过覆写，直接基线（B1 边界；不默认租户） |
| 覆写命中 | 用 `MessageFormat` 套 `messageArgs` 返回 |
| 覆写未命中 → 基线未命中 | 返回 key 本身（`useCodeAsDefaultMessage=true`） |

### 7.2 业务契约：`nebula-frontend-api`（业务契约层）

```java
package cn.cloudomni.nebula.frontend.i18n;

/** i18n 覆写服务契约：`-core` 本地实现，`-remote` Feign 实现，两侧对上层同一套接口。 */
public interface II18nMessageService {

    /** 载入该租户 scope=BACKEND 的全部覆写照，供 MessageSource 判断是否命中。 */
    Map<String, String> loadBackendOverrides(String tenantId, Locale locale);

    /** 载入该租户 scope=FRONTEND 的全部覆写照，按前端 namespace 分组。 */
    Map<String, Map<String, Object>> loadFrontendOverrides(String tenantId, Locale locale);

    /** 覆写版本（该租户 FRONTEND 行 max(update_time)），前端据其决定是否重复合并。 */
    String frontendVersion(String tenantId, Locale locale);

    PageResp<I18nMessageDto> pageMessages(I18nMessageQuery query);

    void saveMessage(SaveI18nMessageCommand command);

    void deleteMessage(DeleteI18nMessageCommand command);

    /** scope=BACKEND 的基线 key 与默认文案（读构建期索引）。 */
    List<I18nBaselineKeyDto> baselineKeys(String moduleCode);
}
```

### 7.3 HTTP 接口（`/api/i18n`）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | `/messages?scope=&locale=&moduleCode=&keyword=&pageNum=&pageSize=` | `I18N_MESSAGE_QUERY` | 分页列出本租户覆写行；`scope` 必填 |
| PUT | `/messages` | `I18N_MESSAGE_EDIT` | `{scope, messageKey, locale, content, remark}`；`BACKEND` 校验基线 key 存在 |
| DELETE | `/messages?scope=&messageKey=&locale=` | `I18N_MESSAGE_EDIT` | 删除覆写，恢复基线 |
| GET | `/baseline-keys?moduleCode=` | `I18N_MESSAGE_QUERY` | `scope=BACKEND` 的基线 key 与默认文案（读构建期索引） |
| GET | `/internal/backend-overrides?locale=` | **内部签名**（`nebula.internal-auth`） | 服务间专用：供 `-remote` 的 `I18nOverrideProviderImpl` 取 `scope=BACKEND` 覆写；网关 `InternalPathBlockFilter` 直接 404，不对外暴露 |

> **内部前缀是新登记项**：`/api/i18n/internal` 需同步加入 `InternalRequestSigner#isInternalPath` 的前缀集合（出站加签 + 入站校验），以及网关 `InternalPathBlockFilter` 的拦截前缀（参考 `/api/auth/internal`、`/api/storage-internal`、`/api/audit/internal` 三处既有实现）。漏改任一处，要么 `-remote` 拿不到覆写，要么内部接口被网关暴露。

`FRONTEND` 覆写没有独立接口，它搭 `GET /api/frontend/init` 一次下发：

```json
{
  "frontendConfig": { "...": "..." },
  "i18n": {
    "version": "2026-12-09T13:05:00Z",
    "namespaces": {
      "common": { "actions": { "delete": "移除" } },
      "auth":   { "roleManagement": { "title": "岗位管理" } }
    }
  }
}
```

### 7.4 平台配置项

| 键 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `nebula.web.default-locale` | String | `zh-CN` | 产品默认语言（技术基线为 en） |
| `nebula.cache.caches.frontendI18nOverrideCache.ttl-seconds` | Long | `600` | 租户覆写缓存固定 TTL（秒） |
| `nebula.web.i18n.allow-override` | Boolean | `true` | 总开关，关闭后 `NebulaMessageSource` 直接走基线 |
| `nebula.web.message-basenames` | List | 空 | **显式追加**项（主清单由扫描生成） |
| `frontend.default-locale`（`sys_param`） | SINGLE | `zh-CN` | 租户默认语言 |
| `frontend.locale-options`（`sys_param`） | MULTIPLE(JSON) | `["zh-CN","en-US"]` | 可选语言集合 |

---

## 8. 波次与依赖

| 波次 | 内容 | 前置 | 并行度 | 完成后的可验证价值 |
|---|---|---|---|---|
| **W1** | B1–B7 + F1–F5 | 无 | 后端/前端两条线并行 | 所有漏配在 CI 暴露；英文环境不再返回中文；前端引擎换成 i18next |
| **W2** | B8–B12 + F6 + F7 | W1（F7 仅需 F2） | 前后端并行；F7 可再拆两批 | 前端具备运行期改文案能力；`frontend.*` 参数首次可见可改 |
| **W3** | B13–B18 + F8–F12 | W2 的 B9/B10 | 前后端并行 | 客户可自助改错误文案与界面文案；菜单切语言生效 |
| **W4** | S1–S5 | 各波随行 | — | 校验脚本、SQL、网关、文档交付物齐备 |

**关键路径**：B9 → B10（SPI 与两份实现装配 + 递归/循环依赖/事务）。
**同波约束**：B1–B5 与 F4 必须同批合入——否则「英文环境不再返回中文」无法验证（D1 是浏览器端的入口）。
**最大不确定性**：F7（66 条词条去重涉及按钮文案变短，需布局回归）与 F10（菜单/按钮选择器要枚举基线 key，需先定 `layout.menu.*` 词条清单）。
**可随时插入**：F7、B4 的散漏补齐（纯机械）。

---

## 9. 风险与对策

| 风险 | 影响 | 对策 | 责任任务 |
|---|---|---|---|
| `MessageSource` 递归 / 循环依赖 | 启动失败或请求栈溢出 | provider 吞异常 + `ObjectProvider`/`@Lazy` + 只读组件；W2 必须有针对性单测 | B9/B10 |
| 覆写解析发生在事务回滚之后 | 读到错误数据或空结果 | provider 不开事务，直连已提交数据 | B10 |
| `frontend.localeOptions` 被静默丢弃 | 参数「改了不生效」 | `assignConfigValue` 新增数组分支 + 单测 | F6 |
| 前端 Accept-Language 漏带 | 后端 i18n 对浏览器端失效 | W1 就补，并加请求层单测 | F4 |
| 覆写 `common.*` 影响面被误认为缺陷 | 客户投诉 | 编辑页影响面提示 + 受影响模块列表 | F9 |
| 词条去重后按钮变短引发布局回归 | 视觉回归 | `create` 一批单独排期，逐页核对表头/行内布局 | F7 |
| 278 个常量机械改造引入笔误 | 错误码错位 | W1 立刻跑 `scripts/i18n-check.sh`，任何错位即红 | B3/B6 |
| 匿名接口泄露租户私有文案 | 合规风险 | 只返回 `scope=FRONTEND`；`BACKEND` 行永不出现在该通道 | B15 |
| `/api/i18n/internal` 漏登记 → 内部接口被网关暴露 | 越权读取他租户错误文案 | 前缀登记三处（签名器、网关过滤器、路由排除）作为 B17 验收项，缺一不可 | B17 |
| `-remote` 未实现 provider → 微服务下覆写静默失效 | 功能"看起来生效其实没有" | 两份实现 + 启动自检日志（无 provider bean 时 warn 提示当前为纯基线模式） | B10 |

---

## 10. 验收映射

| # | 场景 | 覆盖任务 |
|---|---|---|
| V1 | 改 `BACKEND` 的 `auth.10004` 中文 | B8–B13、F9 |
| V2 | 只改中文、英文回落基线 | B9、B11 |
| V3 | 删除覆写恢复出厂 | B13、F9 |
| V4 | 覆写 `FRONTEND` 的 `layout.headerUser.logout` | B15、F8–F9 |
| V5 | 两类覆写并存时通道隔离 | B15、B18 |
| V6 | 保存后当前页签立即变化 | F8、F9（本页签局部合并 + 回写缓存，其他页签靠下一次 init 的 `version` 比对；不含 SSE/WebSocket/EventSource/轮询） |
| V7 | 菜单配 `i18nKey` 后切语言生效；未配回退 `name` | B16、F10 |
| V8 | 删一条词条 → 校验脚本 G1 失败 | B6 |
| V9 | 只加中文 → 校验脚本 G2 失败 | B6 |
| V10 | 「高级配置 → 前端」可改语言参数 | B12、F6 |
| V11 | 覆写 `common.actions.delete/create` 全站生效 | F7、F9 |
| V12 | 覆写 `auth.roleManagement.title` 仅影响该页 | F1–F2、F8 |
| V13 | `{{total}}` 插值不触发复数 | F5 |
| V14 | 新增 `ja-JP` 只需四处改动 | B5、F1、F6（`NebulaLocale` 联合类型 + antd/dayjs 映射 + `locale-options`） |

**缺陷回归清单（D 系列，逐条必须有验证手段）**

| # | 缺陷 | 验证方式 | 任务 |
|---|---|---|---|
| D1 | web 端不带 `Accept-Language` | 请求层单测断言请求头存在；切 en-US 后登录失败返回英文 | F4 |
| D2 | `localeOptions` 被静默丢弃 | `advance-config-data` 单测：`buildGeneralConfigPatch({'frontend.locale-options': '[\"zh-CN\"]'})` 产出数组而非 `undefined` | F6 |
| D3 | 网关缺 `/api/i18n/**` | 微服务模式下 `GET /api/i18n/messages` 非 404 | B17 |
| D4 | `crypto` bundle 未注册 | 校验脚本 G4 通过；crypto 报错走 properties 而非枚举 | B5 |
| D5 | 「前端」tab 不渲染 | `getVisibleTabs(buildTabs(dto))` 含「前端」 | F6 |
| D6 | ≥44 个错误码无词条 | 校验脚本 G1 通过；`en-US` 请求下无中文返回 | B4 + B6 |

---

## 11. 交付物（S 系列）

| ID | 交付物 | 位置 |
|---|---|---|
| **S1** | 三张新表（mysql + postgresql 双方言）+ 一次性迁移脚本 | `docs/sql/init/*/01-init-structure.sql`、`docs/sql/unreleased/*/12-i18n-runtime.sql` |
| **S2** | 参数两行 + i18n 权限点（API 码 / 按钮码 / 菜单） | `docs/sql/init/*/02-init-data.sql` |
| **S3** | 网关路由 `/api/i18n/**` | `nebula-gateway/nebula-gateway-service/src/main/resources/application.yml` |
| **S4** | **CI 校验脚本** `scripts/i18n-check.sh`（G1–G4，零构建秒级）+ `nebula-app/nebula-app-starter` 的 `i18n-check` profile 把同一脚本绑定到 `mvn verify` | `scripts/i18n-check.sh`、`nebula-app/nebula-app-starter/pom.xml` |
| **S5** | 文档同步：`docs/spec/07-exception.md`（删 `getMessage()`、补「缺 key 返回 key」、补护栏要求）、`04-database.md`（`nebula-frontend` 前缀增补 3 表）、`12-multitenancy.md`（租户级表清单与「高级配置」页签）、`10-config.md`（`nebula.web.i18n.*`）、`projects/nebula/frontend/configuration.md`（`frontend.*` 的界面入口）、`projects/nebula/frontend/design-and-implementation.md`（i18n 约定：ns 与模块对应、key 形态、`common` 收录三规则、`{count}` 禁用）、`projects/nebula/release/changelog.md`（各波完成后记 `[Unreleased]`） | 同左 |

---

## 12. 明确不做（避免被理解为遗漏）

- **不把全量词条搬进数据库**：基线随 jar 走，`sys_i18n_message` 只存差异。
- **不做翻译工作流**（审校、指派、机翻），只做覆写。
- **不改错误码编号规则**（`module + code` 保持不变）。
- **不做覆写版本历史/回滚**，走审计日志。
- **不做 SSE / WebSocket / EventSource / 定时轮询**：仓库只有站内信专用的 `SiteMessageSseConnectionRegistry`，没有通用事件通道，新建通道收益低于成本。改为「**init 下发 + `version` 比对缓存**」：保存/删除后本页签局部合并即生效，其他页签与其他设备靠下一次 init 自然生效，全链路没有任何 i18n 专属探测请求。
- **不做移动端界面 i18n**：`mobile/src/i18n` 只有 `resolveLocale` / `buildAcceptLanguage` 两个纯函数且已正确发送 `Accept-Language`，本次仅保证协议与类型就位。
- **不纳入校验注解中文 message**：波及全仓 `model/req`，与主线正交，单独立项。
- **不为旧数据 / 旧前端保留兼容分支**：契约一次性收紧；菜单/按钮 `i18n_key` 为空即保持现状，因此不需要迁移脚本，也不做双来源回退。
- **不改错误码 `module.code` 的拼接规则**，也不引入新的 key 命名体系。
