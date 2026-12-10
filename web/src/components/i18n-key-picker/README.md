# I18nKeyPicker

从**本地基线词表**选择词条 key 的下拉组件，用于菜单 / 按钮编辑表单的 `i18nKey` 字段。

候选集来自 `web/src/i18n/locales/*`（`flattenI18nKeys`），因此只能选到前端真实存在的 key；
后端对 `i18n_key` 只做长度校验、不做存在性校验。选项同时展示完整 key 与中文基线文案，
支持按 key 或文案搜索，清空即使用后端下发的 `name` 回退。

## Props

| Prop | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `value` | `string` | - | 当前词条 key；由 antd `Form.Item` 注入。 |
| `onChange` | `(value?: string) => void` | - | 选择/清空时回调；清空传 `undefined`。 |
| `placeholder` | `string` | `common.i18nKeyPicker.placeholder` | 未选择时的占位文案。 |
| `disabled` | `boolean` | `false` | 禁用选择。 |
| `namespaces` | `NebulaI18nNamespace[]` | 全部本地 namespace | 候选 namespace 白名单，如 `['layout']`。 |
| `id` | `string` | - | 透传给 Select 的 `id`。 |
| `aria-label` | `string` | - | 无障碍名称，测试用 `getByRole('combobox', { name })` 定位。 |

## Usage

```tsx
import { Form } from 'antd';
import { I18nKeyPicker } from '@/components/i18n-key-picker';

<Form.Item name="i18nKey" label="词条 Key">
  <I18nKeyPicker aria-label="词条 Key" />
</Form.Item>;
```

菜单/按钮渲染侧统一使用 `resolveI18nName(item, t)`：`i18nKey` 有值时 `t(i18nKey)`，为空时回退 `name`。
