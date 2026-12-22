/**
 * 移动端 i18n 词表类型。
 *
 * <p>与 web 端（`web/src/i18n/types.ts`）同形态：命名空间 = key 首段 = 词表文件，
 * key 形如 `common.actions.delete` / `mobile.settings.language`，点分路径由 i18next
 * 的 `keySeparator: '.'` 解析。</p>
 *
 * <p>命名空间<b>固定两个</b>：</p>
 * <ul>
 *   <li>{@code common}：跨端通用动词与状态（与 web 的 `common` <b>key 集合完全一致</b>，
 *       见 `mobile/test/i18n-parity.test.ts`）。平台管理员覆写 `common.actions.delete`
 *       这类词条时，Web 与 App 同时生效；因此移动端即使用不到 web 专用的选择器词条，
 *       也保留同名 key，避免出现「只在一端存在的 key」。</li>
 *   <li>{@code mobile}：移动端专属文案，按页面/领域分组。</li>
 * </ul>
 */

/** 移动端支持的语言标签，与平台参数 `frontend.locale-options` 的取值口径一致。 */
export type MobileLocale = 'zh-CN' | 'en-US';

/**
 * 通用词条（与 web 的 `NebulaCommonMessages` 同形，key 集合必须一致）。
 *
 * <p>约定：`common.actions.*` 是两端唯一的标准动词来源，各业务分组不再持有
 * `create` / `edit` / `delete` / `save` / `cancel` / `search` / `reset` / `refresh` / `export`
 * 的同名词条。覆写 `common.actions.delete` 即可让两端删除按钮同步变化。</p>
 */
export interface MobileCommonMessages {
  languageZh: string;
  languageEn: string;
  empty: {
    noModules: string;
    noData: string;
  };
  actions: {
    confirm: string;
    create: string;
    edit: string;
    delete: string;
    save: string;
    cancel: string;
    search: string;
    reset: string;
    refresh: string;
    export: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  yes: string;
  no: string;
  pagination: {
    total: string;
  };
  clientType: {
    web: string;
    h5: string;
    mpWeixin: string;
    mpAlipay: string;
    app: string;
    api: string;
    unknown: string;
  };
  clientTypeSource: {
    header: string;
    userAgent: string;
    default: string;
  };
  deviceType: {
    pc: string;
    mobile: string;
    tablet: string;
  };
  loginType: {
    password: string;
    phone: string;
    email: string;
    oauth2: string;
  };
  loginResult: {
    success: string;
    failed: string;
  };
  tooltip: {
    clientTypeSource: string;
    userAgent: string;
  };
  notProvided: string;
  error: {
    generic: string;
  };
  iconPicker: {
    title: string;
    searchPlaceholder: string;
    empty: string;
    inputPlaceholder: string;
    triggerAriaLabel: string;
  };
  i18nKeyPicker: {
    placeholder: string;
    searchPlaceholder: string;
    empty: string;
  };
}

/** 移动端专属文案，按页面/领域分组。 */
export interface MobileAppMessages {
  /** 应用外壳：首屏加载、网络兜底。 */
  app: {
    loading: string;
    retry: string;
    networkError: string;
    offlineRetry: string;
    /** 列表分隔符（中文「、」，英文「, 」）：拼接角色/多值展示时用，避免页面里写死标点。 */
    listSeparator: string;
  };
  /** 登录 / 注册 / 绑定：只放页面专属字段，标准动词取 `common.actions.*`。 */
  auth: {
    loginTitle: string;
    usernameLabel: string;
    usernamePlaceholder: string;
    platformUsernameLabel: string;
    platformUsernamePlaceholder: string;
    platformDisplayNameLabel: string;
    platformDisplayNamePlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    tenantCodeLabel: string;
    tenantCodePlaceholder: string;
    tenantCodeOptionalLabel: string;
    tenantCodeOptionalPlaceholder: string;
    loginAction: string;
    logoutAction: string;
    registerTitle: string;
    registerAction: string;
    bindingTitle: string;
    loginFailed: string;
    backToLogin: string;
    tenantSelectionTitle: string;
    tenantSelectionHint: string;
    tenantSelectionDomain: string;
    tenantSelectionRequired: string;
    accountOnly: string;
    invitationTokenLabel: string;
    invitationTokenPlaceholder: string;
    acceptInvitationAction: string;
    invitationAcceptedRelogin: string;
    phoneLabel: string;
    phonePlaceholder: string;
    emailLabel: string;
    emailPlaceholder: string;
    codeLabel: string;
    codePlaceholder: string;
    sendCode: string;
    resendIn: string;
    moreMethods: string;
    noMethods: string;
    registerHint: string;
    personOtpLoginHint: string;
    currentMethod: string;
    methodPhoneLabel: string;
    methodPhoneHint: string;
    methodUsernameLabel: string;
    methodUsernameHint: string;
    methodEmailLabel: string;
    methodEmailHint: string;
    sendCodeFailed: string;
    checkInput: string;
    registerSubmitFailed: string;
    registerSuccess: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    passwordLengthRange: string;
    passwordLengthMin: string;
    passwordLengthMax: string;
    haveAccountBack: string;
    /** 表单本地校验与登录服务兜底文案（服务层只返回 key，界面翻译）。 */
    errors: {
      usernameRequired: string;
      displayNameRequired: string;
      passwordRequired: string;
      phoneRequired: string;
      emailRequired: string;
      codeRequired: string;
      passwordMismatch: string;
      passwordTooShort: string;
      passwordTooLong: string;
      loginIncomplete: string;
      registerIncomplete: string;
      missingToken: string;
      unsupportedLoginResult: string;
      bindingRequired: string;
      accountCredentialRequired: string;
      invitationTokenRequired: string;
      invitationNotAccepted: string;
      invitationInProgress: string;
    };
  };
  /** 「我的」页与账号安全。 */
  profile: {
    title: string;
    accountSecurity: string;
    switchTenant: string;
    languageEntry: string;
    logoutConfirmTitle: string;
    logoutConfirmContent: string;
    logoutAction: string;
    accountLabel: string;
    tenantLabel: string;
    roleLabel: string;
    roleEmpty: string;
    permissionCodeCount: string;
    tenantInfoTitle: string;
    tenantNameLabel: string;
    tenantShortNameLabel: string;
    tenantCodeLabel: string;
    contactEmailLabel: string;
    contactPhoneLabel: string;
    websiteLabel: string;
    addressLabel: string;
    industryLabel: string;
    switchTenantDesc: string;
    accountSecurityDesc: string;
    permissionCheckTitle: string;
    permissionVisibleDemo: string;
    permissionHiddenDemo: string;
    permissionDemoItem: string;
    permissionHookDemo: string;
    tabTenant: string;
    tabPlatform: string;
    accountStatus: {
      normal: string;
      disabled: string;
    };
    binding: {
      linked: string;
      unlinked: string;
    };
  };
  /** 平台账号面板（跨企业视角）。 */
  personAccount: {
    title: string;
    notBound: string;
    platformAdmin: string;
    accountLabel: string;
    myTenants: string;
    noTenants: string;
    currentTenant: string;
    logoutAll: string;
  };
  /** 账号安全页：账号信息、第三方绑定、登录记录。 */
  accountSecurityPage: {
    topHint: string;
    refreshing: string;
    loading: string;
    title: string;
    username: string;
    nickname: string;
    phone: string;
    email: string;
    status: string;
    createTime: string;
    otherMethods: string;
    otherMethodsSub: string;
    noBindings: string;
    bindingNote: string;
    loginRecords: string;
    loginRecordsSub: string;
    noRecords: string;
    deviceLabel: string;
    failReasonLabel: string;
    loadMore: string;
    allLoaded: string;
    loadProfileFailed: string;
    loadBindingsFailed: string;
    loadRecordsFailed: string;
  };
  /** 平台账号绑定页。 */
  binding: {
    title: string;
    pendingTitle: string;
    pendingHint: string;
    reasonRevoked: string;
    reasonFirstJoin: string;
    tenantSuffix: string;
    createNew: string;
    bindExisting: string;
    fieldUsername: string;
    fieldDisplayName: string;
    fieldPassword: string;
    fieldExistingAccount: string;
    submit: string;
    submitFailed: string;
    errors: {
      usernameRequired: string;
      passwordRequired: string;
      accountRequired: string;
    };
  };
  /** 切换企业页。 */
  tenantSwitch: {
    title: string;
    description: string;
    unspecified: string;
    codeRequired: string;
    switching: string;
    switchAction: string;
  };
  /** 菜单占位页。 */
  tabRoutes: {
    placeholder: string;
  };
  /** 通知渠道名（系统层渠道按当前语言取值）。 */
  notify: {
    channels: {
      security: string;
      todo: string;
      business: string;
      announcement: string;
      default: string;
    };
  };
  /** 请求层兜底文案（服务端 message 缺失时才用）。 */
  request: {
    httpError: string;
    sessionExpired: string;
  };
  /** 通用组件与上传校验。 */
  upload: {
    scanPlaceholder: string;
    fileTooLarge: string;
    typeNotAllowed: string;
    validationFailed: string;
  };
  /** 设置入口（语言切换等）。 */
  settings: {
    languageTitle: string;
    languageDescription: string;
    languageSwitched: string;
    languageSwitchFailed: string;
    unsupportedLocale: string;
    restartHint: string;
    currentLanguage: string;
  };
}

/** 移动端全部词表：命名空间 → 词条树。 */
export interface MobileMessages {
  common: MobileCommonMessages;
  mobile: MobileAppMessages;
}

/**
 * 递归生成所有点分路径（只到字符串叶子），用于 `t()` 的编译期校验。
 *
 * <p>与 web 的 `NebulaMessageKey` 同形态；调用点写错 key 直接类型报错，
 * 而不是运行期渲染出一个 key。</p>
 */
type StringLeafPath<T> = {
  [Key in keyof T & string]: T[Key] extends string
    ? Key
    : T[Key] extends object
      ? `${Key}.${StringLeafPath<T[Key]>}`
      : never;
}[keyof T & string];

export type MobileMessageKey = StringLeafPath<MobileMessages>;
