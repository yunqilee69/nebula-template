import {
  NOTIFY_CATEGORIES,
  type NotifyCategory,
} from '../../../packages/client-sdk/index.ts';
import { getCurrentLocale, subscribeI18n, translate } from '../i18n/index.ts';
import type { MobileLocale } from '../i18n/types.ts';

/**
 * 内置通知类别 ↔ 操作系统通知渠道的稳定 ID 对齐。
 *
 * <p>Android 8.0+ 与 HarmonyOS 的通知渠道一旦创建，用户即拥有完全控制权、开发者无法再改其行为。
 * 因此渠道 ID 必须<b>稳定且与偏好层内置类别一一对应</b>：改 ID 等于让用户之前的系统级设置全部失效。
 * 这也是内置类别总数控制在 7 个以内的原因。</p>
 *
 * <p>类别已改为服务端可管理数据，但<b>自定义类别不新建 OS 渠道</b>：
 * 服务端下发的自定义 code 不在 {@link NOTIFICATION_CHANNEL_IDS} 内，推送时统一回退 DEFAULT 渠道。
 * 要为自定义类别开独立系统渠道需要客户端发版，本轮不做。</p>
 *
 * <h2>渠道名按当前语言取值（验收 `push-channel-ids-5`）</h2>
 *
 * <p>渠道名不再写成中文字面量，而是走词表 `mobile.notify.channels.*`，
 * 由 {@link resolveChannelName} 在<b>调用时</b>按当前生效语言解析：创建/更新渠道时传入
 * `listNotificationChannels()` 的返回值，即得到当前语言的名字（中文界面中文名、英文界面英文名）。</p>
 *
 * <h2>系统层已建渠道的行为与限制</h2>
 *
 * <ul>
 *   <li><b>可改</b>：对同一个渠道 ID 再次调用 `createNotificationChannel`（Android 8.0+
 *       `NotificationChannel` 的更新语义）会更新渠道<b>名称与描述</b>，因此切语言后重新注册即可让
 *       渠道名跟着变；HarmonyOS 的 `NotificationSlot` 同理按 ID 覆盖名称。</li>
 *   <li><b>不可改</b>：渠道<b>重要级别/响铃/震动</b>一旦创建，开发者就不能再降低或更改
 *       （用户拥有完全控制权）；用户手动改过的设置也不会被覆盖。
 *       因此切语言只刷新名字，不碰级别，也不能借此「重置」用户的静音选择。</li>
 *   <li><b>已建但未重新注册</b>：用户若长期不重开 App、或系统拒绝更新，
 *       系统设置页里可能仍显示上一次注册时的语言名；这不影响推送送达，
 *       下一次启动（`syncNotificationChannels`）会再次按当前语言注册并纠正。</li>
 *   <li><b>已删除的渠道</b>：用户手动删掉某个渠道后，同 ID 重新创建会以默认级别恢复，
 *       这是系统行为，客户端不应依赖「删了就永久没有」。</li>
 *   <li><b>ID 不变</b>：切语言只改名字，渠道 ID 永远保持稳定（见上），
 *       所以用户对旧渠道的偏好不会因为语言切换而丢失。</li>
 * </ul>
 */

/** 每个类别对应的稳定通知渠道 ID（不可变更的客户端契约）。 */
export const NOTIFICATION_CHANNEL_IDS: Record<NotifyCategory, string> = {
  SECURITY: 'nebula_security',
  TODO: 'nebula_todo',
  BUSINESS: 'nebula_business',
  ANNOUNCEMENT: 'nebula_announcement',
  DEFAULT: 'nebula_default',
};

/** 通知渠道数量上限。 */
export const MAX_NOTIFICATION_CHANNELS = 7;

export interface NotificationChannelDef {
  id: string;
  category: NotifyCategory;
  name: string;
}

/** 类别 → 渠道名词条 key（词表里的中英成对词条）。 */
export const NOTIFICATION_CHANNEL_NAME_KEYS: Record<NotifyCategory, string> = {
  SECURITY: 'mobile.notify.channels.security',
  TODO: 'mobile.notify.channels.todo',
  BUSINESS: 'mobile.notify.channels.business',
  ANNOUNCEMENT: 'mobile.notify.channels.announcement',
  DEFAULT: 'mobile.notify.channels.default',
};

/**
 * 取某个类别的渠道名（当前语言）。
 *
 * <p>创建/更新系统渠道时调用；语言切换后重新注册即可刷新渠道名。
 * 只读当前语言、不缓存：缓存住的名字会在切语言后保持不变（渠道名就「僵」在旧语言）。</p>
 */
export function resolveChannelName(category: NotifyCategory, locale?: MobileLocale): string {
  const key = NOTIFICATION_CHANNEL_NAME_KEYS[category];
  return locale ? translate(key, { lng: locale }) : translate(key);
}

/**
 * 待注册的渠道清单（按类别固定顺序）。数量必须 ≤ 上限。
 *
 * <p>渠道名在每次调用时按<b>当前语言</b>解析，因此 `registerChannels(listNotificationChannels())`
 * 天然是「按当前语言创建/更新渠道」。</p>
 */
export function listNotificationChannels(locale?: MobileLocale): NotificationChannelDef[] {
  return NOTIFY_CATEGORIES.map((category) => ({
    id: NOTIFICATION_CHANNEL_IDS[category],
    category,
    name: resolveChannelName(category, locale),
  }));
}

/** 原生侧注册/更新渠道的注入点（Android `createNotificationChannel` / HarmonyOS `NotificationSlot`）。 */
export type NotificationChannelRegistrar = (
  channels: readonly NotificationChannelDef[],
) => void | Promise<void>;

/**
 * 把「渠道名随语言变化」接到原生注册函数上（App 壳启动时调用一次）。
 *
 * <p>行为：立即按当前语言注册一次；之后每次语言切换都重新注册同一批 ID、只换名字
 * （系统对已存在渠道只更新名称/描述，级别与用户设置不受影响，见文件头「行为与限制」）。
 * 只在语言真的变化时触发，不因文案覆写刷新而重复注册。</p>
 *
 * @returns 取消订阅函数（页面/应用卸载时调用）。
 */
export function installNotificationChannelLocaleSync(
  register: NotificationChannelRegistrar,
): () => void {
  let syncedLocale = getCurrentLocale();
  const sync = (): void => {
    void register(listNotificationChannels(syncedLocale));
  };
  sync();
  return subscribeI18n(() => {
    const locale = getCurrentLocale();
    if (locale === syncedLocale) return;
    syncedLocale = locale;
    sync();
  });
}

/** 取类别对应的渠道 ID；未知类别归一化到 DEFAULT 渠道。 */
export function channelIdForCategory(code: string | null | undefined): string {
  if (code && (NOTIFY_CATEGORIES as readonly string[]).includes(code)) {
    return NOTIFICATION_CHANNEL_IDS[code as NotifyCategory];
  }
  return NOTIFICATION_CHANNEL_IDS.DEFAULT;
}

/** 推送 payload 携带的类别 → 通知渠道 ID。 */
export function channelIdForPushPayload(category?: string | null): string {
  return channelIdForCategory(category);
}
