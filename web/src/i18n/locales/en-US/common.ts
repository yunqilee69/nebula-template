import type { NebulaCommonMessages } from '../../types';

export const common: NebulaCommonMessages = {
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
  imageCrop: {
    title: 'Crop image',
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
    oauth2: 'OAuth2',
  },
  loginResult: {
    success: 'Success',
    failed: 'Failed',
  },
  tooltip: {
    clientTypeSource: 'Detected from',
    userAgent: 'Raw User-Agent',
  },
  notProvided: 'Not provided',
  error: {
    generic: 'The system is busy. Please try again later.',
  },
  iconPicker: {
    title: 'Choose Icon',
    searchPlaceholder: 'Search icon name, e.g. user, setting',
    empty: 'No matching icons',
    inputPlaceholder: 'Enter icon',
    triggerAriaLabel: 'Pick icon',
  },
  i18nKeyPicker: {
    placeholder: 'Pick a key from local resources (empty uses the name)',
    searchPlaceholder: 'Search key or text',
    empty: 'No matching messages',
  },
};
