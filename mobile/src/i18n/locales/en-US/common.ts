import type { MobileCommonMessages } from '../../types.ts';

/**
 * `common` 命名空间（en-US）：跨端通用动词与状态。
 *
 * <p>key 集合与 web 的 `web/src/i18n/locales/en-US/common.ts` 完全一致。</p>
 */
export const common: MobileCommonMessages = {
  languageZh: '中文',
  languageEn: 'English',
  empty: {
    noModules: 'No modules',
    noData: 'No data',
  },
  actions: {
    confirm: 'Confirm',
    create: 'New',
    edit: 'Edit',
    delete: 'Delete',
    save: 'Save',
    cancel: 'Cancel',
    search: 'Search',
    reset: 'Reset',
    refresh: 'Refresh',
    export: 'Export',
  },
  status: {
    enabled: 'Enabled',
    disabled: 'Disabled',
  },
  yes: 'Yes',
  no: 'No',
  pagination: {
    total: '{{total}} total',
  },
  clientType: {
    web: 'Web',
    h5: 'H5',
    mpWeixin: 'WeChat Mini Program',
    mpAlipay: 'Alipay Mini Program',
    app: 'Mobile App',
    api: 'Open API',
    unknown: 'Unknown',
  },
  clientTypeSource: {
    header: 'Request header',
    userAgent: 'Inferred from User-Agent',
    default: 'Default fallback',
  },
  deviceType: {
    pc: 'Desktop',
    mobile: 'Phone',
    tablet: 'Tablet',
  },
  loginType: {
    password: 'Password',
    phone: 'Phone code',
    email: 'Email code',
    oauth2: 'Third-party',
  },
  loginResult: {
    success: 'Success',
    failed: 'Failed',
  },
  tooltip: {
    clientTypeSource: 'Identified by',
    userAgent: 'Raw User-Agent',
  },
  notProvided: 'Not provided',
  error: {
    generic: 'Service is busy, please try again later',
  },
  iconPicker: {
    title: 'Select icon',
    searchPlaceholder: 'Search icon name, e.g. user, setting',
    empty: 'No matching icon',
    inputPlaceholder: 'Enter icon name',
    triggerAriaLabel: 'Select icon',
  },
  i18nKeyPicker: {
    placeholder: 'Pick a key from the local catalog (empty keeps the name)',
    searchPlaceholder: 'Search key or text',
    empty: 'No matching entry',
  },
};
