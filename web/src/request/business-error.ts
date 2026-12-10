import { translate } from '@/i18n';

/** 业务错误：保留后端错误码，供调用方按错误码做分支处理。 */
export class NebulaBusinessError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'NebulaBusinessError';
    this.code = code;
  }
}

export function isNebulaBusinessError(error: unknown): error is NebulaBusinessError {
  return error instanceof NebulaBusinessError;
}

/** 通用兜底文案：用户看到的永远是「系统繁忙」，而不是 `auth.10004` 这类裸 key。 */
export const NEBULA_GENERIC_ERROR_KEY = 'common.error.generic';
const GENERIC_ERROR_FALLBACK = '系统繁忙，请稍后重试';

/**
 * 裸 key 形态：`module.12345`（后端错误码 `module + code` 解析失败时返回的就是它）。
 *
 * <p>只识别「模块名 + 5 位以上纯数字」，前端界面 key（如 `auth.roleManagement.title`）
 * 与管理页 key 不会命中，避免把正常漏配提示误判成后端错误。</p>
 */
export const BARE_I18N_KEY_PATTERN = /^[a-z][a-z0-9]*\.[0-9]{5,}$/;

export type BareI18nKeyReporter = (key: string) => void;

/**
 * 裸 key 上报出口。
 *
 * <p>默认实现派发 `nebula:bare-i18n-key` 事件，宿主/监控可监听后接入真实上报通道；
 * 测试或宿主也可直接 `setBareI18nKeyReporter` 替换。上报失败不影响错误展示。</p>
 */
let bareI18nKeyReporter: BareI18nKeyReporter | null = null;

function defaultBareI18nKeyReporter(key: string): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  window.dispatchEvent(new CustomEvent('nebula:bare-i18n-key', { detail: { key } }));
}

export function setBareI18nKeyReporter(reporter: BareI18nKeyReporter | null): void {
  bareI18nKeyReporter = reporter;
}

export function isBareI18nKey(message: string): boolean {
  return BARE_I18N_KEY_PATTERN.test(message.trim());
}

/**
 * 漏配上报：`console.warn` 留现场，并把 key 交给上报通道（默认事件、可替换）。
 *
 * <p>这里不做本地化补偿——前端不持有后端词条（i18n-runtime §3.4）；
 * 裸 key 的正确修法是补后端 properties，并由 CI 护栏拦住。</p>
 */
export function reportBareI18nKey(key: string): void {
  console.warn(`[i18n] 接口返回未翻译的裸 key，疑似后端缺少词条：${key}`);
  try {
    (bareI18nKeyReporter ?? defaultBareI18nKeyReporter)(key);
  } catch {
    // 上报是旁路能力，绝不能反过来影响业务错误处理
  }
}

/**
 * 业务/HTTP 错误文案归一化：裸 key → 通用兜底文案并上报；其它文案原样返回。
 */
export function normalizeBusinessErrorMessage(message: string): string {
  const trimmed = message.trim();
  if (!isBareI18nKey(trimmed)) return message;

  reportBareI18nKey(trimmed);
  const generic = translate(NEBULA_GENERIC_ERROR_KEY);
  return generic === NEBULA_GENERIC_ERROR_KEY ? GENERIC_ERROR_FALLBACK : generic;
}
