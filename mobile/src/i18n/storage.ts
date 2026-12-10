/**
 * i18n 键值存储抽象。
 *
 * <p>缓存（语言选择 + 覆写快照）是<b>可选</b>的：拿不到存储只影响「首屏免二次跳变」，
 * 不影响界面正确性，因此所有读写都必须容忍失败（隐私模式、配额满、存储不可用）。</p>
 *
 * <p>默认实现是内存实现，仅用于测试与本地联调；App 壳可通过
 * {@code configureI18nStorage} 注入持久化实现（AsyncStorage / SQLite / MMKV），
 * 注入前行为就是「重启后重新向服务端要一次」，不会报错。</p>
 */

/** 上次生效语言的缓存 key（重启 App 首屏用，权威值仍以 init 下发为准）。 */
export const I18N_LOCALE_STORAGE_KEY = 'nebula.mobile.i18n.locale';

/** 覆写快照的缓存 key（`{ version, locale, namespaces }`）。 */
export const I18N_OVERRIDES_STORAGE_KEY = 'nebula.mobile.i18n.overrides';

/** 同步键值存储（字符串进出，调用侧自行序列化）。 */
export interface I18nKeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** 内存实现：测试与本地联调用，进程退出即丢失。 */
export function createInMemoryI18nStorage(seed?: Record<string, string>): I18nKeyValueStorage {
  const store = new Map<string, string>(Object.entries(seed ?? {}));
  return {
    getItem(key) {
      return store.get(key) ?? null;
    },
    setItem(key, value) {
      store.set(key, value);
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

let defaultStorage: I18nKeyValueStorage = createInMemoryI18nStorage();

/**
 * 注入持久化存储（由 App 壳在启动最早时机调用一次）。
 *
 * <p>传 {@code null} 表示禁用缓存（读写静默跳过），便于排查「缓存导致的旧文案」问题。</p>
 */
export function configureI18nStorage(storage: I18nKeyValueStorage | null): void {
  defaultStorage = storage ?? createDisabledStorage();
}

function createDisabledStorage(): I18nKeyValueStorage {
  return {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  };
}

/** 当前生效的存储；测试可注入自己的实现。 */
export function getI18nStorage(): I18nKeyValueStorage {
  return defaultStorage;
}

/**
 * 读取 JSON 值：解析失败/存储不可用一律当作「没有缓存」。
 *
 * <p>缓存是纯优化路径，任何异常都不能冒泡到界面。</p>
 */
export function readI18nJson<T>(key: string, storage: I18nKeyValueStorage = defaultStorage): T | null {
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** 写入 JSON 值；失败静默（缓存没写成功不影响已经生效的文案）。 */
export function writeI18nJson(
  key: string,
  value: unknown,
  storage: I18nKeyValueStorage = defaultStorage,
): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // 配额满/隐私模式：忽略
  }
}
