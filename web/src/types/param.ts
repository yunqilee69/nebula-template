import type { NebulaPageReq } from '@/components/nebula-pro-table/params';

export const DataType = {
  STRING: 'STRING',
  INT: 'INT',
  DOUBLE: 'DOUBLE',
  BOOLEAN: 'BOOLEAN',
  SINGLE: 'SINGLE',
  MULTIPLE: 'MULTIPLE',
} as const;

export type DataType = (typeof DataType)[keyof typeof DataType];

/** 参数来源：平台继承、租户自建、已覆盖平台值。 */
export const ParamSource = {
  PLATFORM: 'PLATFORM',
  TENANT: 'TENANT',
  OVERRIDDEN: 'OVERRIDDEN',
} as const;

export type ParamSource = (typeof ParamSource)[keyof typeof ParamSource];

export interface SystemParamDetailResp {
  id?: string;
  paramKey?: string;
  paramName?: string;
  description?: string;
  /** 加密参数的值为机密：接口不回传明文，此处为 null；明文参数照常返回。 */
  paramValue?: string | null;
  dataType?: DataType;
  optionCode?: string;
  moduleCode?: string;
  builtin?: boolean;
  /** 该参数的值是否加密存储。 */
  encrypted?: boolean;
  /** 加密参数是否已配置值（非加密参数的取值无意义）。 */
  configured?: boolean;
  /** 来源：PLATFORM 继承平台值 / TENANT 租户自建 / OVERRIDDEN 已覆盖平台值。 */
  source?: ParamSource;
  /** 租户是否已覆盖平台值。 */
  overridden?: boolean;
  /** 是否只允许平台配置（租户侧只能查看）。 */
  platformOnly?: boolean;
  /** 是否可"恢复平台默认"（存在租户覆盖行）。 */
  resetable?: boolean;
  createTime?: string;
  updateTime?: string;
}

export interface SystemParamResp {
  id?: string;
  paramKey?: string;
  paramName?: string;
  description?: string;
  dataType?: DataType;
  moduleCode?: string;
  /** 列表不返回 paramValue，行级用该标记决定是否渲染明文回显通道。 */
  encrypted?: boolean;
  /** 来源：PLATFORM 继承平台值 / TENANT 租户自建 / OVERRIDDEN 已覆盖平台值。 */
  source?: ParamSource;
  /** 租户是否已覆盖平台值。 */
  overridden?: boolean;
  /** 是否只允许平台配置（租户侧只能查看）。 */
  platformOnly?: boolean;
  /** 是否可"恢复平台默认"（存在租户覆盖行）。 */
  resetable?: boolean;
  createTime?: string;
  updateTime?: string;
}

export interface SystemParamPageReq extends NebulaPageReq {
  paramKey?: string;
  paramName?: string;
  dataType?: DataType;
  moduleCode?: string;
}

export interface CreateSystemParamReq {
  paramKey: string;
  paramName: string;
  description?: string;
  paramValue?: string;
  dataType?: DataType;
  optionCode?: string;
  moduleCode?: string;
  builtin?: boolean;
  /** 仅创建生效：值以明文提交，由后端加密落库；缺省为 false。 */
  encrypted?: boolean;
}

/** 更新请求不含 encrypted：参数是否加密在创建时确定，不可变更。 */
export interface UpdateSystemParamReq {
  paramName: string;
  description?: string;
  paramValue?: string;
  dataType?: DataType;
  optionCode?: string;
  moduleCode?: string;
}

export interface ParamValueUpdateReq {
  paramKey: string;
  paramValue?: string;
}

export interface ParamValueUpdateResultResp {
  paramKey?: string;
  success?: boolean;
  message?: string;
}

export interface BatchUpdateResultResp {
  successCount?: number;
  failCount?: number;
  results?: ParamValueUpdateResultResp[];
}

/** 通用配置 DTO —— 对应后端 GET/PUT /api/general-config 的结构化配置 */
export interface GeneralConfigDTO {
  // 用户名登录
  usernameRegisterEnabled?: boolean;
  usernamePasswordMinLength?: number;
  usernamePasswordMaxLength?: number;
  usernameLoginFailMaxCount?: number;
  usernameLockTimeHours?: number;
  // 手机号登录
  phoneLoginEnabled?: boolean;
  phoneRegisterEnabled?: boolean;
  phoneCodeExpireMinutes?: number;
  phoneSendIntervalSeconds?: number;
  // 邮箱登录
  emailLoginEnabled?: boolean;
  emailRegisterEnabled?: boolean;
  emailCodeExpireMinutes?: number;
  emailSendIntervalSeconds?: number;
  // OAuth2
  oauth2Enabled?: boolean;
  oauth2AllowRegister?: boolean;
  oauth2GithubEnabled?: boolean;
  oauth2WechatEnabled?: boolean;
  oauth2OidcEnabled?: boolean;
  // 审计
  auditRequestMaxLength?: number;
  auditResponseMaxLength?: number;
  auditRetentionDays?: number;
  // 存储上传策略（单请求传输口径见 application.yml 的 spring.servlet.multipart.*）
  notifyEmailSmtpHost?: string;
  notifyEmailSmtpPort?: number;
  notifyEmailSecurity?: string;
  notifyEmailUsername?: string;
  /** SMTP 密码：仅用于写入，响应不回显明文；留空表示不修改 */
  notifyEmailPassword?: string;
  /** SMTP 密码是否已配置（读接口返回） */
  notifyEmailPasswordConfigured?: boolean;
  // 前端：默认语言与可选语言列表（与 frontend.default-locale / frontend.locale-options 同源）
  defaultLocale?: string;
  /** 可选语言列表：库中存 JSON 数组字符串，接口按字符串数组读写 */
  localeOptions?: string[];
}
