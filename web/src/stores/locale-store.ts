import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { NebulaLocale } from '@/i18n/types';
import { changeNebulaLanguage, NEBULA_DEFAULT_LOCALE } from '@/i18n';

export interface LocaleState {
  locale: NebulaLocale;
  setLocale: (locale: NebulaLocale) => void;
  toggleLocale: () => void;
}

/**
 * 语言状态是唯一事实来源：i18next 实例语言、请求头 `Accept-Language`、
 * antd / dayjs 的 locale（由 nebula-provider 订阅）都以这里为准。
 */
export const useLocaleStore = create<LocaleState>()(
  persist(
    (set) => ({
      locale: NEBULA_DEFAULT_LOCALE,
      setLocale: (locale) => {
        set({ locale });
        void changeNebulaLanguage(locale);
      },
      toggleLocale: () =>
        set((state) => {
          const locale: NebulaLocale = state.locale === 'zh-CN' ? 'en-US' : 'zh-CN';
          void changeNebulaLanguage(locale);
          return { locale };
        }),
    }),
    {
      name: 'nebula-locale',
      // 持久化恢复（首屏读 localStorage）也要把 i18next 实例语言对齐，避免实例语言与 store 漂移。
      onRehydrateStorage: () => (state) => {
        if (state) void changeNebulaLanguage(state.locale);
      },
    },
  ),
);
