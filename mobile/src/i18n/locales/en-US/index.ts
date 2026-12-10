import type { MobileMessages } from '../../types.ts';
import { common } from './common.ts';
import { mobile } from './mobile.ts';

/** en-US 全量词表：命名空间 → 词条树（可直接作为 i18next 的 `resources` 一项）。 */
export const enUS: MobileMessages = {
  common,
  mobile,
};
