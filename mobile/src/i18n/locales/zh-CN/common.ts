import type { MobileCommonMessages } from '../../types.ts';

/**
 * `common` 命名空间（zh-CN）：跨端通用动词与状态。
 *
 * <p>key 集合与 web 的 `web/src/i18n/locales/zh-CN/common.ts` 完全一致，
 * `mobile/test/i18n-parity.test.ts` 会强制校验；新增/删除 key 必须两端同步。</p>
 */
export const common: MobileCommonMessages = {
  languageZh: '中文',
  languageEn: 'English',
  empty: {
    noModules: '暂无模块',
    noData: '暂无数据',
  },
  actions: {
    confirm: '确认',
    create: '新增',
    edit: '编辑',
    delete: '删除',
    save: '保存',
    cancel: '取消',
    search: '查询',
    reset: '重置',
    refresh: '刷新',
    export: '导出',
  },
  status: {
    enabled: '启用',
    disabled: '禁用',
  },
  yes: '是',
  no: '否',
  pagination: {
    total: '共 {{total}} 条',
  },
  clientType: {
    web: 'Web 端',
    h5: 'H5',
    mpWeixin: '微信小程序',
    mpAlipay: '支付宝小程序',
    app: '移动应用',
    api: '开放接口',
    unknown: '未知',
  },
  clientTypeSource: {
    header: '请求头',
    userAgent: 'User-Agent 推断',
    default: '默认兜底',
  },
  deviceType: {
    pc: '电脑',
    mobile: '手机',
    tablet: '平板',
  },
  loginType: {
    password: '账密登录',
    phone: '手机验证码',
    email: '邮箱验证码',
    oauth2: '第三方登录',
  },
  loginResult: {
    success: '成功',
    failed: '失败',
  },
  tooltip: {
    clientTypeSource: '识别依据',
    userAgent: '原始 User-Agent',
  },
  notProvided: '未填写',
  error: {
    generic: '系统繁忙，请稍后重试',
  },
  iconPicker: {
    title: '选择图标',
    searchPlaceholder: '搜索图标名称，如 user、setting',
    empty: '未找到匹配图标',
    inputPlaceholder: '请输入图标',
    triggerAriaLabel: '选择图标',
  },
  i18nKeyPicker: {
    placeholder: '从本地词表选择 key（留空则使用名称）',
    searchPlaceholder: '搜索 key 或文案',
    empty: '未找到匹配词条',
  },
};
