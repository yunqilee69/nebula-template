/**
 * Internationalization resource type definitions.
 * 
 * - NebulaLocale: Supported language identifiers
 * - Nebula*Messages: Message shapes for each business domain
 * - NebulaMessages: Root message structure aggregating all domains
 * - NebulaMessageKey: Type-safe dot-notation paths (e.g., 'auth.roleManagement.title')
 */
export type NebulaLocale = 'zh-CN' | 'en-US';

/**
 * 通用词条：标准动词与状态词。
 *
 * <p>约定：`common.actions.*` 是全站唯一的标准动词来源，各业务模块不再持有
 * `create` / `edit` / `delete` / `save` / `cancel` / `search` / `reset` / `refresh` / `export`
 * 的同名词条；语义不同的动作（重置密码、批量删除、清空、全部允许等）仍留在模块内。
 * 覆写 `common.actions.delete` 即可让全站删除按钮同步变化。</p>
 */
export interface NebulaCommonMessages {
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
  imageCrop: {
    title: string;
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

export interface NebulaTabContextMenuMessages {
  refresh: string;
  closeCurrent: string;
  closeLeft: string;
  closeRight: string;
  closeOthers: string;
  openInNewWindow: string;
  ariaLabel: string;
}

export interface NebulaHeaderUserMessages {
  anonymous: string;
  menuAriaLabel: string;
  profile: string;
  enterpriseSettings: string;
  preferences: string;
  logout: string;
  preferencesTitle: string;
  themeLabel: string;
  themeModeLabel: string;
  themeCatalogLabel: string;
  navigationLayoutLabel: string;
  sidebarLayoutLabel: string;
  compactLabel: string;
  languageLabel: string;
  system: string;
  light: string;
  dark: string;
  sideNavigation: string;
  topNavigation: string;
  mixedNavigation: string;
  classicSidebar: string;
  doubleSidebar: string;
  collapsedSidebar: string;
  preferenceLoadFailed: string;
  preferenceSaveFailed: string;
  zhCN: string;
  enUS: string;
  save: string;
  cancel: string;
  profilePlaceholder: string;
}

export interface NebulaHeaderTenantMessages {
  switchAriaLabel: string;
  menuAriaLabel: string;
  noDomain: string;
}

export interface NebulaLayoutMessages {
  sidebarCollapse: string;
  sidebarExpand: string;
  groupNavigationAriaLabel: string;
  topNavigationAriaLabel: string;
  breadcrumbAriaLabel: string;
  sidebarAriaLabel: string;
  tabContextMenu: NebulaTabContextMenuMessages;
  headerUser: NebulaHeaderUserMessages;
  headerTenant: NebulaHeaderTenantMessages;
  notificationInbox: string;
  tabRenameAriaLabel: string;
  tabReorderHandleAriaLabel: string;
  /** 常用菜单名候选词条：菜单行的 `i18nKey` 从这里选择，切语言后侧边栏/面包屑/标签页同步变化。 */
  menu: {
    dashboard: string;
    systemManagement: string;
    userManagement: string;
    orgManagement: string;
    roleManagement: string;
    menuManagement: string;
    buttonManagement: string;
    apiManagement: string;
    menuPermission: string;
    buttonPermission: string;
    apiPermission: string;
    dictManagement: string;
    paramManagement: string;
    generalConfig: string;
    auditLog: string;
    scheduledTask: string;
    cacheManagement: string;
    onlineUser: string;
    loginLog: string;
    notifyTemplate: string;
    announcementManagement: string;
    notifyRecord: string;
    storageManagement: string;
    profile: string;
    enterpriseSettings: string;
    notifications: string;
  };
}

export interface NebulaRoleManagementMessages {
  title: string;
  unconfiguredTitle: string;
  unconfiguredDescription: string;
  /** 语义不同的角色专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    addUsers: string;
    removeUsers: string;
    moreActions: string;
  };
  columns: {
    name: string;
    code: string;
    status: string;
    createTime: string;
    updateTime: string;
    actions: string;
  };
  fields: {
    name: string;
    code: string;
    status: string;
    description: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
  };
  addUsers: {
    title: string;
  };
  tree: {
    title: string;
    searchPlaceholder: string;
    totalRoles: string;
  };
  placeholders: {
    name: string;
    code: string;
    status: string;
    formName: string;
    formCode: string;
    description: string;
  };
  validation: {
    nameRequired: string;
    nameLength: string;
    codeRequired: string;
    codeLength: string;
    statusRequired: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  feedback: {
    listLoadFailed: string;
    userListLoadFailed: string;
    detailLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    deleteSuccess: string;
  };
  confirm: {
    deleteTitle: string;
    unbindUsersTitle: string;
  };
}

export interface NebulaMenuManagementMessages {
  title: string;
  unconfiguredTitle: string;
  unconfiguredDescription: string;
  /** 语义不同的菜单专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    manageButtons: string;
    createButton: string;
  };
  columns: {
    name: string;
    code: string;
    type: string;
    path: string;
    sort: string;
    status: string;
    createTime: string;
    updateTime: string;
    actions: string;
  };
  fields: {
    parentId: string;
    rootMenu: string;
    name: string;
    i18nKey: string;
    code: string;
    type: string;
    path: string;
    icon: string;
    component: string;
    sort: string;
    status: string;
    hidden: string;
    externalUrl: string;
    visibleInBreadcrumb: string;
    visibleInTab: string;
    activeMenuPath: string;
    remark: string;
    buttonName: string;
    buttonCode: string;
    buttonType: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
    buttonTitle: string;
    createButtonTitle: string;
    editButtonTitle: string;
  };
  placeholders: {
    name: string;
    i18nKey: string;
    code: string;
    type: string;
    path: string;
    icon: string;
    component: string;
    status: string;
    parentId: string;
    externalUrl: string;
    remark: string;
    buttonName: string;
    buttonCode: string;
    buttonType: string;
  };
  validation: {
    nameRequired: string;
    nameLength: string;
    codeRequired: string;
    codeLength: string;
    pathRequired: string;
    externalUrlRequired: string;
    externalUrlFormat: string;
    typeRequired: string;
    statusRequired: string;
    buttonNameRequired: string;
    buttonCodeRequired: string;
  };
  types: {
    catalog: string;
    menu: string;
    iframe: string;
    external: string;
  };
  buttonTypes: {
    add: string;
    edit: string;
    delete: string;
    export: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  feedback: {
    listLoadFailed: string;
    detailLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    deleteSuccess: string;
    buttonListLoadFailed: string;
    buttonDetailLoadFailed: string;
    buttonCreateSuccess: string;
    buttonUpdateSuccess: string;
    buttonDeleteSuccess: string;
  };
  confirm: {
    deleteTitle: string;
    buttonDeleteTitle: string;
  };
}

export interface NebulaUserManagementMessages {
  title: string;
  /** 语义不同的用户专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    invite: string;
    resetPassword: string;
  };
  columns: {
    username: string;
    nickname: string;
    status: string;
    role: string;
    org: string;
    actions: string;
  };
  fields: {
    username: string;
    password: string;
    nickname: string;
    email: string;
    phone: string;
    roles: string;
    orgs: string;
    status: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
  };
  invite: {
    title: string;
    description: string;
    submit: string;
    close: string;
    tokenLabel: string;
    codeLabel: string;
    linkLabel: string;
    tokenHint: string;
    emailInvalid: string;
    emailOrPhoneRequired: string;
    expiresInDays: string;
    expiresInDaysInvalid: string;
    maxUses: string;
    maxUsesInvalid: string;
  };
  placeholders: {
    username: string;
    password: string;
    nickname: string;
    email: string;
    phone: string;
    roles: string;
    orgs: string;
    status: string;
  };
  validation: {
    usernameRequired: string;
    passwordRequired: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  feedback: {
    optionsLoadFailed: string;
    detailLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    resetPasswordSuccess: string;
    inviteSuccess: string;
    inviteFailed: string;
    createFailed: string;
    updateFailed: string;
    resetPasswordFailed: string;
  };
  confirm: {
    deleteTitle: string;
    resetPasswordTitle: string;
  };
}

export interface NebulaOrgManagementMessages {
  title: string;
  /** 语义不同的组织专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    rename: string;
    move: string;
    moreActions: string;
    addUsers: string;
  };
  columns: {
    name: string;
    code: string;
    type: string;
    status: string;
    actions: string;
  };
  fields: {
    name: string;
    code: string;
    parentId: string;
    type: string;
    status: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
  };
  moveOrg: {
    title: string;
    selectParent: string;
    placeholder: string;
  };
  addUsers: {
    title: string;
  };
  placeholders: {
    name: string;
    code: string;
    parentId: string;
    type: string;
    status: string;
  };
  validation: {
    nameRequired: string;
    codeRequired: string;
    typeRequired: string;
  };
  types: {
    company: string;
    department: string;
    team: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  tree: {
    title: string;
    searchPlaceholder: string;
    rootCount: string;
  };
  feedback: {
    treeLoadFailed: string;
    listLoadFailed: string;
    refreshFailed: string;
    detailLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    deleteSuccess: string;
    moveSuccess: string;
    addUsersSuccess: string;
    createFailed: string;
    updateFailed: string;
    deleteFailed: string;
    moveFailed: string;
    addUsersFailed: string;
  };
}

export interface NebulaAssignmentMessages {
  title: string;
  selectedUsers: string;
  tabs: {
    organizations: string;
    orgUsers: string;
    childOrgs: string;
    unassignedOrgUsers: string;
    roles: string;
    globalRoleUsers: string;
    unassignedRoleUsers: string;
  };
  actions: {
    batchAssign: string;
    setRoles: string;
    setOrgs: string;
    assign: string;
  };
  fields: {
    roles: string;
    orgs: string;
  };
  placeholders: {
    roles: string;
    orgs: string;
  };
  hints: {
    noRoleChange: string;
    noOrgChange: string;
  };
  validation: {
    rolesRequired: string;
  };
  feedback: {
    success: string;
    failed: string;
    removeSuccess: string;
    removeFailed: string;
  };
}

export interface NebulaPermissionConfigMessages {
  title: string;
  subjectsTitle: string;
  resourcesTitle: string;
  tabs: {
    org: string;
    role: string;
    user: string;
  };
  search: {
    subjectAriaLabel: string;
    subjectPlaceholder: string;
    resourceAriaLabel: string;
    resourcePlaceholder: string;
  };
  orgListTitle: string;
  empty: {
    orgs: string;
    subjects: string;
    resources: string;
  };
  effects: {
    none: string;
    allow: string;
    deny: string;
    ariaLabel: string;
  };
  /** 批量授权动作语义独立，不与 `common.actions.*` 合并。 */
  actions: {
    bulkNone: string;
    bulkAllow: string;
  };
  feedback: {
    loadFailed: string;
    saveSuccess: string;
  };
}

export interface NebulaProfileInfoMessages {
  title: string;
  sections: {
    basic: string;
    enterprise: string;
    account: string;
    password: string;
    oauth2: string;
    loginRecords: string;
  };
  /** 语义不同的资料专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    changePassword: string;
    bind: string;
    unbind: string;
    uploadAvatar: string;
  };
  fields: {
    username: string;
    accountName: string;
    displayName: string;
    nickname: string;
    avatar: string;
    email: string;
    phone: string;
    enterpriseNickname: string;
    enterpriseEmail: string;
    enterprisePhone: string;
    roles: string;
    organizations: string;
    status: string;
    createTime: string;
    oldPassword: string;
    newPassword: string;
    confirmPassword: string;
  };
  columns: {
    loginType: string;
    clientType: string;
    loginIp: string;
    deviceInfo: string;
    loginTime: string;
    success: string;
    failReason: string;
  };
  placeholders: {
    nickname: string;
    email: string;
    phone: string;
    oldPassword: string;
    newPassword: string;
    confirmPassword: string;
  };
  validation: {
    email: string;
    phone: string;
    oldPasswordRequired: string;
    newPasswordRequired: string;
    confirmPasswordRequired: string;
    passwordMismatch: string;
  };
  status: {
    enabled: string;
    disabled: string;
    bound: string;
    unbound: string;
    success: string;
    failed: string;
  };
  empty: {
    oauth2: string;
    loginRecords: string;
    notProvided: string;
  };
  hints: {
    avatarUpload: string;
  };
  platformPassword: {
    title: string;
    set: string;
    hint: string;
  };
  platformUsername: {
    title: string;
    action: string;
    hint: string;
    placeholder: string;
    renamed: string;
  };
  platformContacts: {
    title: string;
    hint: string;
    email: string;
    phone: string;
    editEmail: string;
    editPhone: string;
    emailCode: string;
    phoneCode: string;
    emailPlaceholder: string;
    phonePlaceholder: string;
    codePlaceholder: string;
    emailVerified: string;
    phoneVerified: string;
    notVerified: string;
    sendEmailCode: string;
    sendPhoneCode: string;
    updateEmail: string;
    updatePhone: string;
    codeSent: string;
    codeRequiredForEmail: string;
    codeRequiredForPhone: string;
    updated: string;
    removeEmail: string;
    removePhone: string;
    removeTitle: string;
    removeContent: string;
    confirmRemoval: string;
    removed: string;
  };
  association: {
    title: string;
    hint: string;
    username: string;
    password: string;
    usernamePlaceholder: string;
    passwordPlaceholder: string;
    verify: string;
    confirmTitle: string;
    confirmContent: string;
    preserveContent: string;
    reloginContent: string;
    confirm: string;
    cancel: string;
    feedback: {
      ticketFailed: string;
      completeFailed: string;
      conflict: string;
      success: string;
      sessionChanged: string;
    };
  };
  confirm: {
    unbindTitle: string;
    takeoverTitle: string;
    takeoverContent: string;
  };
  feedback: {
    profileLoadFailed: string;
    profileUpdateSuccess: string;
    profileUpdateFailed: string;
    avatarUploadFailed: string;
    passwordChangeSuccess: string;
    passwordChangeFailed: string;
    oauth2LoadFailed: string;
    bindUnavailable: string;
    bindSuccess: string;
    bindFailed: string;
    unbindSuccess: string;
    unbindFailed: string;
    loginRecordsLoadFailed: string;
  };
  bindCallback: {
    loading: string;
    confirming: string;
    successTitle: string;
    successMessage: string;
    errorTitle: string;
    missingParams: string;
    providerError: string;
    failed: string;
    cancelled: string;
    retryBind: string;
    backToProfile: string;
  };
}

export interface NebulaButtonManagementMessages {
  title: string;
  columns: {
    name: string;
    code: string;
    status: string;
    createTime: string;
    updateTime: string;
    actions: string;
  };
  fields: {
    name: string;
    i18nKey: string;
    code: string;
    type: string;
    sort: string;
    status: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
  };
  placeholders: {
    name: string;
    i18nKey: string;
    code: string;
    type: string;
  };
  validation: {
    nameRequired: string;
    codeRequired: string;
  };
  buttonTypes: {
    add: string;
    edit: string;
    delete: string;
    export: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  tree: {
    title: string;
    searchPlaceholder: string;
    rootCount: string;
    emptyText: string;
  };
  feedback: {
    treeLoadFailed: string;
    listLoadFailed: string;
    detailLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    deleteSuccess: string;
    deleteFailed: string;
  };
  confirm: {
    deleteTitle: string;
  };
}

export interface NebulaButtonPermissionMessages {
  title: string;
  searchPlaceholder: string;
  emptyText: string;
  /** 批量授权动作语义独立，不与 `common.actions.*` 合并。 */
  actions: {
    allowAll: string;
    denyAll: string;
    clearAll: string;
  };
  effects: {
    none: string;
    allow: string;
    deny: string;
  };
  feedback: {
    saveSuccess: string;
    saveFailed: string;
  };
}

export interface NebulaDictMessages {
  /** 语义不同的字典专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    createType: string;
    createItem: string;
    items: string;
    /** 「恢复默认」与通用 `common.actions.reset`（重置筛选条件）语义不同，保留模块内 key。 */
    restoreDefault: string;
  };
  columns: {
    code: string;
    name: string;
    remark: string;
    itemValue: string;
    parentId: string;
    sort: string;
    status: string;
    source: string;
    actions: string;
  };
  /** 字典来源标记（平台共享 / 租户自建 / 已覆盖）。 */
  source: {
    platform: string;
    tenant: string;
    overridden: string;
  };
  fields: {
    code: string;
    name: string;
    remark: string;
    itemValue: string;
    parentId: string;
    sort: string;
    status: string;
    tagColor: string;
  };
  modal: {
    createTypeTitle: string;
    editTypeTitle: string;
    itemTitle: string;
    createItemTitle: string;
    editItemTitle: string;
  };
  placeholders: {
    code: string;
    name: string;
    remark: string;
    itemValue: string;
    parentId: string;
    tagColor: string;
  };
  validation: {
    codeRequired: string;
    nameRequired: string;
    itemValueRequired: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  feedback: {
    typeListLoadFailed: string;
    typeCreateSuccess: string;
    typeUpdateSuccess: string;
    typeDeleteSuccess: string;
    itemOptionsLoadFailed: string;
    itemListLoadFailed: string;
    itemCreateSuccess: string;
    itemUpdateSuccess: string;
    itemDeleteSuccess: string;
    typeResetSuccess: string;
    itemResetSuccess: string;
  };
  confirm: {
    typeDeleteTitle: string;
    itemDeleteTitle: string;
    resetTitle: string;
    resetConfirm: string;
  };
}

export interface NebulaParamMessages {
  /** 语义不同的参数专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    revealValue: string;
    hideValue: string;
    resetOverride: string;
  };
  inputs: {
    value: string;
  };
  encrypted: {
    label: string;
    configured: string;
    unconfigured: string;
    keepHint: string;
    clearConfirm: string;
    set: string;
    modify: string;
    clear: string;
  };
  columns: {
    paramKey: string;
    paramName: string;
    paramValue: string;
    dataType: string;
    moduleCode: string;
    source: string;
    actions: string;
  };
  /** 参数来源标记（平台继承 / 租户自建 / 已覆盖）。 */
  source: {
    platform: string;
    tenant: string;
    overridden: string;
    platformHint: string;
    platformOnlyHint: string;
  };
  fields: {
    paramKey: string;
    paramName: string;
    description: string;
    paramValue: string;
    dataType: string;
    optionCode: string;
    moduleCode: string;
  };
  placeholders: {
    paramKey: string;
    paramName: string;
    description: string;
    dataType: string;
    optionCode: string;
    moduleCode: string;
    value: string;
  };
  empty: {
    options: string;
  };
  validation: {
    paramKeyRequired: string;
    paramNameRequired: string;
    dataTypeRequired: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
  };
  dataTypes: {
    string: string;
    int: string;
    double: string;
    boolean: string;
    single: string;
    multiple: string;
  };
  feedback: {
    listLoadFailed: string;
    detailLoadFailed: string;
    moduleOptionsLoadFailedTitle: string;
    moduleOptionsLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    deleteSuccess: string;
    resetSuccess: string;
  };
  confirm: {
    resetTitle: string;
    resetConfirm: string;
    deleteTitle: string;
    resetOverrideTitle: string;
  };
}

export interface NebulaNotifyMessages {
  /** 语义不同的通知专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    view: string;
    retry: string;
    close: string;
    addUser: string;
    addRole: string;
    addOrg: string;
    selectUser: string;
    selectOrg: string;
    remove: string;
    previewSend: string;
    confirmSend: string;
    acknowledge: string;
    viewAll: string;
  };
  columns: {
    templateCode: string;
    templateName: string;
    channel: string;
    status: string;
    templateType: string;
    title: string;
    targetType: string;
    publishTime: string;
    expireTime: string;
    pinned: string;
    popup: string;
    sort: string;
    createTime: string;
    receiver: string;
    contentSummary: string;
    readStatus: string;
    readTime: string;
    recordId: string;
    messageId: string;
    variableName: string;
    description: string;
    type: string;
    actions: string;
    source: string;
    sourceName: string;
    resolvedUserCount: string;
    failReason: string;
    businessType: string;
    businessNo: string;
    sendTime: string;
    cc: string;
    subject: string;
    extendedData: string;
    channelCount: string;
    mergedUserCount: string;
    siteRecipientCount: string;
    emailRecipientCount: string;
    excludedEmailCount: string;
  };
  fields: {
    templateCode: string;
    templateName: string;
    channel: string;
    status: string;
    subjectTemplate: string;
    contentTemplate: string;
    remark: string;
    title: string;
    content: string;
    targetType: string;
    targetUsers: string;
    targetRoles: string;
    targetOrgs: string;
    publishTime: string;
    expireTime: string;
    pinned: string;
    popup: string;
    receiver: string;
    readStatus: string;
    sendRecordId: string;
    notificationTemplate: string;
    businessType: string;
    businessNo: string;
    sendStatus: string;
    sendTime: string;
  };
  modal: {
    templateManagement: string;
    announcementManagement: string;
    sendNotification: string;
    sendRecords: string;
    siteMessageQuery: string;
    inbox: string;
    notifications: string;
    popupAnnouncement: string;
    sendResult: string;
    createTemplate: string;
    editTemplate: string;
    templateDetail: string;
    createAnnouncement: string;
    editAnnouncement: string;
    confirmSend: string;
    selectUsers: string;
    selectOrg: string;
    messageDetail: string;
    recordDetail: string;
  };
  placeholders: {
    templateCode: string;
    templateName: string;
    channel: string;
    status: string;
    subjectTemplate: string;
    contentTemplate: string;
    remark: string;
    title: string;
    content: string;
    targetType: string;
    targetUsers: string;
    targetRoles: string;
    targetOrgs: string;
    channelMultiple: string;
    template: string;
    receiver: string;
    readStatus: string;
    templateParam: string;
    sendStatus: string;
    businessType: string;
    receiverUser: string;
  };
  validation: {
    templateCodeRequired: string;
    templateNameRequired: string;
    channelRequired: string;
    statusRequired: string;
    subjectTemplateRequired: string;
    contentTemplateRequired: string;
    titleRequired: string;
    contentRequired: string;
    targetRequired: string;
    channelsRequired: string;
    recipientsRequired: string;
    emailRecipientsRequired: string;
    templateRequired: string;
  };
  feedback: {
    templateListLoadFailed: string;
    templateDetailLoadFailed: string;
    templateCreateSuccess: string;
    templateCreateFailed: string;
    templateUpdateSuccess: string;
    templateUpdateFailed: string;
    templateDeleteSuccess: string;
    templateDeleteFailed: string;
    announcementListLoadFailed: string;
    announcementDetailLoadFailed: string;
    announcementCreateSuccess: string;
    announcementCreateFailed: string;
    announcementUpdateSuccess: string;
    announcementUpdateFailed: string;
    announcementDeleteSuccess: string;
    announcementDeleteFailed: string;
    targetOptionsLoadFailed: string;
    sendSuccess: string;
    sendFailed: string;
    siteMessageLoadFailed: string;
    userOptionsLoadFailed: string;
    inboxLoadFailed: string;
    markReadFailed: string;
    popupLoadFailed: string;
    popupAcknowledgeFailed: string;
    bellLoadFailed: string;
    bellUnreadRefreshFailed: string;
    templateDetailLoading: string;
    receiverOptionsLoadFailed: string;
    receiverResolveFailed: string;
    recordListLoadFailed: string;
    recordDetailLoadFailed: string;
    recordDetailUnavailable: string;
    builtinTemplateDeleteForbidden: string;
  };
  confirm: {
    templateDeleteTitle: string;
    announcementDeleteTitle: string;
    sendDescription: string;
  };
  status: {
    enabled: string;
    disabled: string;
    builtin: string;
    custom: string;
    allUsers: string;
    specifiedUsers: string;
    specifiedRoles: string;
    specifiedOrgs: string;
    unread: string;
    read: string;
    reading: string;
    loading: string;
    unknownTime: string;
    noMessages: string;
    noFilteredMessages: string;
    noSiteMessages: string;
    noCustomVariables: string;
    customVariableInput: string;
    systemVariable: string;
    yes: string;
    no: string;
    draft: string;
    published: string;
    withdrawn: string;
    success: string;
    failed: string;
    noRecords: string;
    selectedSourceSummary: string;
    inboxDescription: string;
    selectMessage: string;
  };
}

export interface NebulaI18nManagementMessages {
  title: string;
  tabs: {
    frontend: string;
    backend: string;
  };
  filters: {
    locale: string;
    module: string;
    keyword: string;
    keywordPlaceholder: string;
  };
  columns: {
    messageKey: string;
    locale: string;
    module: string;
    content: string;
    baseline: string;
    remark: string;
    updateTime: string;
    actions: string;
  };
  modal: {
    editTitle: string;
  };
  fields: {
    messageKey: string;
    locale: string;
    module: string;
    content: string;
    baseline: string;
    remark: string;
  };
  placeholders: {
    content: string;
    remark: string;
  };
  validation: {
    contentRequired: string;
    contentLength: string;
    remarkLength: string;
  };
  feedback: {
    listLoadFailed: string;
    updateFailed: string;
    updateSuccess: string;
    deleteSuccess: string;
    deleteFailed: string;
    baselineLoadFailed: string;
    refreshFailed: string;
  };
  confirm: {
    deleteTitle: string;
  };
  commonImpact: {
    warning: string;
    affectedModules: string;
  };
  empty: {
    frontend: string;
    backend: string;
  };
}

export interface NebulaSystemConfigMessages {
  dict: NebulaDictMessages;
  param: NebulaParamMessages;
  notify: NebulaNotifyMessages;
  i18n: NebulaI18nManagementMessages;
}

export interface NebulaSystemMessages {
  config: NebulaSystemConfigMessages;
}

export interface NebulaSchedulerJobMessages {
  columns: {
    jobCode: string;
    jobName: string;
    cronExpr: string;
    enabled: string;
    description: string;
    engineJobRef: string;
    paramClassName: string;
    manualTriggerEnabled: string;
    paramOverrideEnabled: string;
    actions: string;
  };
  /** 语义不同的调度动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    trigger: string;
    enable: string;
    disable: string;
    detail: string;
    param: string;
  };
  /** 租户参数覆盖抽屉。 */
  param: {
    title: string;
    description: string;
    defaultTitle: string;
    overrideTitle: string;
    effectiveTitle: string;
    overridableDisabled: string;
    overridePlaceholder: string;
  };
  fields: {
    jobCode: string;
    jobName: string;
    cronExpr: string;
    enabled: string;
    defaultParamJson: string;
    description: string;
    engineJobRef: string;
    paramClassName: string;
    manualTriggerEnabled: string;
    paramOverrideEnabled: string;
    reason: string;
    param: string;
  };
  search: {
    jobCode: string;
    jobName: string;
    enabled: string;
  };
  placeholders: {
    jobCode: string;
    jobName: string;
    enabled: string;
    cronExpr: string;
    defaultParamJson: string;
    description: string;
    reason: string;
    param: string;
  };
  modal: {
    editTitle: string;
    triggerTitle: string;
    detailTitle: string;
    paramSchemaTitle: string;
    manualTriggerDisabled: string;
  };
  validation: {
    cronFormat: string;
    paramJsonFormat: string;
  };
  feedback: {
    updateSuccess: string;
    updateFailed: string;
    triggerSuccess: string;
    triggerFailed: string;
    enableSuccess: string;
    enableFailed: string;
    disableSuccess: string;
    disableFailed: string;
    listLoadFailed: string;
    detailLoadFailed: string;
    actionSuccess: string;
    actionFailed: string;
    paramLoadFailed: string;
    paramSaveSuccess: string;
    paramSaveFailed: string;
    paramResetSuccess: string;
    paramResetFailed: string;
  };
  confirm: {
    paramResetTitle: string;
    paramResetConfirm: string;
  };
  empty: {
    paramSchema: string;
  };
}

export interface NebulaSchedulerRunMessages {
  columns: {
    requestId: string;
    jobCode: string;
    runStatus: string;
    triggerSource: string;
    finalParamJson: string;
    resultMessage: string;
    resultJson: string;
    manualReason: string;
    operatorName: string;
    triggerTime: string;
    startTime: string;
    finishTime: string;
    logSource: string;
    content: string;
    truncated: string;
    actions: string;
  };
  actions: {
    detail: string;
    logs: string;
    terminate: string;
    retry: string;
    rerun: string;
  };
  search: {
    jobCode: string;
    runStatus: string;
    triggerSource: string;
    startTimeRange: string;
  };
  placeholders: {
    jobCode: string;
    runStatus: string;
    triggerSource: string;
    startTimeRange: string;
    reason: string;
  };
  modal: {
    detailTitle: string;
    logTitle: string;
    terminateTitle: string;
    retryTitle: string;
    rerunTitle: string;
    terminateConfirm: string;
    reasonLabel: string;
    logTruncated: string;
  };
  feedback: {
    listLoadFailed: string;
    detailLoadFailed: string;
    logLoadFailed: string;
    terminateSuccess: string;
    terminateFailed: string;
    retrySuccess: string;
    retryFailed: string;
    rerunSuccess: string;
    rerunFailed: string;
    actionSuccess: string;
    actionFailed: string;
  };
}

export interface NebulaSchedulerMessages {
  tabs: {
    jobs: string;
    runs: string;
  };
  pagination: {
    total: string;
  };
  job: NebulaSchedulerJobMessages;
  run: NebulaSchedulerRunMessages;
  runStatus: {
    pending: string;
    running: string;
    terminating: string;
    terminated: string;
    timeout: string;
    success: string;
    failed: string;
    skipped: string;
  };
  triggerSource: {
    scheduled: string;
    manual: string;
    retry: string;
  };
}

export interface NebulaOnlineUserMessages {
  columns: {
    userId: string;
    username: string;
    nickname: string;
    phone: string;
    email: string;
    orgCodeList: string;
    roleCodeList: string;
    clientType: string;
    loginType: string;
    loginIp: string;
    browser: string;
    os: string;
    deviceType: string;
    loginTime: string;
    lastActiveTime: string;
    expireTime: string;
    remainingTtlSeconds: string;
    actions: string;
    tokenType: string;
  };
  actions: {
    kickOut: string;
    kickOutAll: string;
  };
  tokenType: {
    accessToken: string;
    refreshToken: string;
  };
  tooltip: {
    clientTypeSource: string;
    userAgent: string;
  };
  confirm: {
    kickOutTitle: string;
    kickOutAllTitle: string;
    kickOutAllDescription: string;
  };
  feedback: {
    listLoadFailed: string;
    kickOutSuccess: string;
    kickOutFailed: string;
    kickOutAllSuccess: string;
    kickOutAllFailed: string;
  };
  pagination: {
    total: string;
  };
}

export interface NebulaLoginLogMessages {
  columns: {
    id: string;
    loginAccount: string;
    loginType: string;
    clientType: string;
    loginIp: string;
    deviceInfo: string;
    loginResult: string;
    failReason: string;
    loginTime: string;
  };
  search: {
    loginAccount: string;
    clientType: string;
    loginType: string;
    loginResult: string;
    loginIp: string;
    loginTimeRange: string;
  };
  placeholders: {
    loginAccount: string;
    clientType: string;
    loginType: string;
    loginResult: string;
    loginIp: string;
    loginTimeRange: string;
  };
  feedback: {
    listLoadFailed: string;
  };
  pagination: {
    total: string;
  };
}

export interface NebulaAuditMessages {
  columns: {
    id: string;
    operatorId: string;
    operatorName: string;
    module: string;
    action: string;
    resourceType: string;
    resourceId: string;
    resourceName: string;
    requestParams: string;
    responseData: string;
    requestIp: string;
    resultStatus: string;
    resultMessage: string;
    createTime: string;
    updateTime: string;
    actions: string;
  };
  actions: {
    detail: string;
  };
  status: {
    success: string;
    failure: string;
  };
  modal: {
    detailTitle: string;
    basicInfo: string;
  };
  pagination: {
    total: string;
  };
}

export interface NebulaAuthMessages {
  roleManagement: NebulaRoleManagementMessages;
  menuManagement: NebulaMenuManagementMessages;
  userManagement: NebulaUserManagementMessages;
  orgManagement: NebulaOrgManagementMessages;
  assignment: NebulaAssignmentMessages;
  permissionConfig: NebulaPermissionConfigMessages;
  profileInfo: NebulaProfileInfoMessages;
  buttonManagement: NebulaButtonManagementMessages;
  buttonPermission: NebulaButtonPermissionMessages;
  apiManagement: NebulaApiManagementMessages;
  apiPermission: NebulaApiPermissionMessages;
  select: NebulaSelectMessages;
  invitationAcceptance: {
    title: string;
    description: string;
    email: string;
    phone: string;
    emailCode: string;
    phoneCode: string;
    displayName: string;
    sendEmailCode: string;
    sendPhoneCode: string;
    submit: string;
    existingAccount: string;
    goToLogin: string;
    loginHint: string;
    missingCode: string;
    contactRequired: string;
    codeRequired: string;
    success: string;
    registerFailed: string;
    codeSent: string;
    secondsRemaining: string;
    optional: string;
  };
}

export interface NebulaApiManagementMessages {
  title: string;
  tabs: {
    list: string;
    reconciliation: string;
  };
  columns: {
    name: string;
    code: string;
    module: string;
    remark: string;
    status: string;
    createTime: string;
    updateTime: string;
    actions: string;
  };
  fields: {
    name: string;
    code: string;
    codeHint: string;
    module: string;
    sort: string;
    remark: string;
    status: string;
  };
  modal: {
    createTitle: string;
    editTitle: string;
  };
  placeholders: {
    name: string;
    code: string;
    module: string;
    remark: string;
  };
  validation: {
    nameRequired: string;
    codeRequired: string;
  };
  status: {
    enabled: string;
    disabled: string;
  };
  feedback: {
    listLoadFailed: string;
    detailLoadFailed: string;
    createSuccess: string;
    updateSuccess: string;
    deleteSuccess: string;
    deleteFailed: string;
    reconciliationLoadFailed: string;
  };
  confirm: {
    deleteTitle: string;
  };
  reconciliation: {
    hint: string;
    unregisteredTitle: string;
    unregisteredEmpty: string;
    unusedTitle: string;
    unusedEmpty: string;
    columns: {
      code: string;
      resourceType: string;
      module: string;
      handler: string;
      httpMethod: string;
      pathPattern: string;
    };
  };
}

export interface NebulaApiPermissionMessages {
  title: string;
  searchPlaceholder: string;
  emptyText: string;
  ungroupedModule: string;
  allModules: string;
  modulePlaceholder: string;
  /** 批量授权动作语义独立，不与 `common.actions.*` 合并。 */
  actions: {
    allowAll: string;
    denyAll: string;
    clearAll: string;
  };
  effects: {
    none: string;
    allow: string;
    deny: string;
  };
  feedback: {
    saveSuccess: string;
    saveFailed: string;
    loadFailed: string;
  };
}

export interface NebulaSelectMessages {
  selectedSingle: string;
  selectedMultiple: string;
  allRoles: string;
  allOrgs: string;
}

export interface NebulaSiteMessageMessages {
  panel: {
    title: string;
    viewAll: string;
    preference: string;
    close: string;
    back: string;
  };
  tabs: {
    messages: string;
    announcements: string;
  };
  filter: {
    all: string;
    unreadOnly: string;
    categoryPlaceholder: string;
    categoryAriaLabel: string;
    markAllRead: string;
    markAllReadConfirmTitle: string;
    markAllReadConfirmContent: string;
    markAllReadSuccess: string;
    markAllReadFailed: string;
  };
  batch: {
    select: string;
    selectAll: string;
    selectedCountSuffix: string;
    markRead: string;
    markUnread: string;
    markReadSuccess: string;
    markUnreadSuccess: string;
    markReadFailed: string;
    markUnreadFailed: string;
  };
  message: {
    unread: string;
    read: string;
    readAt: string;
    unknownTime: string;
    detailTitle: string;
    loadFailed: string;
    reload: string;
    empty: string;
    loadMore: string;
    noMore: string;
    markReadFailed: string;
    markUnread: string;
    markUnreadFailed: string;
    delete: string;
    deleteConfirmTitle: string;
    deleteConfirmContent: string;
    deleteFailed: string;
    viewDetail: string;
  };
  preference: {
    description: string;
    mandatoryTag: string;
    channel: {
      site: string;
      email: string;
      push: string;
    };
    actions: {
      /** 「恢复默认」与通用 `common.actions.reset`（重置筛选条件）语义不同，保留模块内 key。 */
      resetDefaults: string;
      resetConfirmTitle: string;
      resetConfirmContent: string;
    };
    empty: string;
    feedback: {
      loadFailed: string;
      saveSuccess: string;
      saveFailed: string;
      resetSuccess: string;
      resetFailed: string;
    };
  };
}

export interface NebulaTenantSettingsMessages {
  readonlyHint: string;
  tabs: {
    basic: string;
    branding: string;
    security: string;
    identity: string;
  };
  groups: {
    assets: string;
    profile: string;
    branding: string;
    footer: string;
  };
  assetHints: {
    logo: string;
    favicon: string;
    loginBackground: string;
  };
  /** 语义不同的企业设置专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    saving: string;
    upload: string;
    remove: string;
    openOAuth: string;
  };
  basic: {
    title: string;
    description: string;
  };
  branding: {
    title: string;
    description: string;
  };
  security: {
    title: string;
    description: string;
  };
  identity: {
    title: string;
    description: string;
    code: string;
    domains: string;
    status: string;
    createdAt: string;
    updatedAt: string;
    primaryDomain: string;
  };
  fields: {
    name: string;
    shortName: string;
    logo: string;
    contactEmail: string;
    contactPhone: string;
    website: string;
    address: string;
    industry: string;
    description: string;
    locale: string;
    timezone: string;
    loginTitle: string;
    loginSubtitle: string;
    themeColor: string;
    favicon: string;
    loginBackground: string;
    footerCopyright: string;
    footerIcp: string;
    footerContactEmail: string;
    footerContactPhone: string;
    footerWebsite: string;
  };
  placeholders: {
    name: string;
    shortName: string;
    contactEmail: string;
    contactPhone: string;
    website: string;
    address: string;
    industry: string;
    description: string;
    locale: string;
    timezone: string;
    loginTitle: string;
    loginSubtitle: string;
    themeColor: string;
    footerCopyright: string;
    footerIcp: string;
    footerContactEmail: string;
    footerContactPhone: string;
    footerWebsite: string;
  };
  feedback: {
    loadFailed: string;
    saveSuccess: string;
    saveFailed: string;
    brandRefreshFailed: string;
    uploadFailed: string;
    uploadSuccess: string;
    pendingSave: string;
    nameRequired: string;
    websiteInvalid: string;
    imageOnly: string;
  };
}

export interface NebulaStorageManageMessages {
  title: string;
  tabs: {
    files: string;
    uploadTasks: string;
  };
  /** 租户存储配额条。 */
  quota: {
    title: string;
    used: string;
    reserved: string;
    limit: string;
    unlimited: string;
  };
  /** 语义不同的存储专属动作；标准动词统一取 `common.actions.*`。 */
  actions: {
    download: string;
    share: string;
    upload: string;
    deleteTask: string;
  };
  columns: {
    fileName: string;
    fileSize: string;
    mimeType: string;
    source: string;
    extension: string;
    createTime: string;
    actions: string;
    taskMode: string;
    taskId: string;
    fileHash: string;
    bound: string;
    chunkCount: string;
    uploadedChunkCount: string;
    status: string;
    uploadUserId: string;
    updateTime: string;
    lastChunkTime: string;
  };
  fields: {
    fileName: string;
    sourceEntity: string;
    sourceId: string;
    sourceType: string;
    taskMode: string;
    status: string;
    uploadUserId: string;
  };
  placeholders: {
    fileName: string;
    sourceEntity: string;
    sourceId: string;
    sourceType: string;
    taskMode: string;
    status: string;
    uploadUserId: string;
  };
  taskModes: {
    simple: string;
    chunk: string;
  };
  taskStatuses: {
    init: string;
    uploading: string;
    completed: string;
    failed: string;
  };
  bound: {
    yes: string;
    no: string;
  };
  confirm: {
    deleteTitle: string;
    deleteContent: string;
    deleteTaskTitle: string;
    deleteTaskContent: string;
  };
  feedback: {
    loadFailed: string;
    taskLoadFailed: string;
    downloadFailed: string;
    shareMissingUrl: string;
    shareFailed: string;
    shareCopied: string;
    deleteSuccess: string;
    deleteFailed: string;
    uploadSuccess: string;
    uploadFailed: string;
    deleteTaskSuccess: string;
    deleteTaskFailed: string;
  };
}

export interface NebulaMessages {
  common: NebulaCommonMessages;
  layout: NebulaLayoutMessages;
  auth: NebulaAuthMessages;
  system: NebulaSystemMessages;
  tenantSettings: NebulaTenantSettingsMessages;
  scheduler: NebulaSchedulerMessages;
  audit: NebulaAuditMessages;
  onlineUser: NebulaOnlineUserMessages;
  loginLog: NebulaLoginLogMessages;
  siteMessage: NebulaSiteMessageMessages;
  storageManage: NebulaStorageManageMessages;
}

/** Recursive type that generates all dot-notation paths to string leaves. */
type StringLeafPath<T> = {
  [Key in keyof T & string]: T[Key] extends string
    ? Key
    : T[Key] extends object
      ? `${Key}.${StringLeafPath<T[Key]>}`
      : never;
}[keyof T & string];

export type NebulaMessageKey = StringLeafPath<NebulaMessages>;
