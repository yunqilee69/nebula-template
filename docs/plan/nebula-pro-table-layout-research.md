# NebulaProTable 布局、高度与分页位置调研

> 性质：基于 Ant Design ProComponents / Ant Design 一手文档和源码的简短调研；未修改业务 UI。
> 本仓库当前依赖声明：`@ant-design/pro-components` `3.1.14-4`、`antd` `^6.5.2`（见 `web/package.json`）。下述官方文档和 `master` 源码用于核对 API / 实现结构，升级时应再对照锁定版本。

## 结论

1. **ProTable 默认是上下分区，不是“所有内容一起滚动”的固定布局。** 官方实现的外层顺序是搜索表单（有搜索时）→ 可选 `tableExtraRender` → 表格区；默认表格区再组合 toolbar、alert 和 Ant Design Table。`tableRender` 可自定义表格区，`searchFormRender` 可自定义搜索表单。可定位 API：`search`、`searchFormRender`、`tableExtraRender`、`tableRender`、`toolbar`、`toolBarRender`。来源：[ProTable API](https://procomponents.ant.design/components/table)、[ProTable `Table.tsx` 的 `proTableDom` / `renderTable` / `toolbarDom` 实现](https://github.com/ant-design/pro-components/blob/master/src/table/Table.tsx)。

2. **分页属于内层 Ant Design Table，默认在底部右侧。** ProTable 的 `pagination` 是传给 request-aware 表格的 `TablePaginationConfig`；Ant Design Table 默认分页位置是 bottom-right（新版属性为 `pagination.placement`，`pagination.position` 已标为旧用法）。Ant Design 源码在表格主体之后渲染底部分页节点，因此设置表格纵向滚动后，分页仍在表格滚动主体之外、位于表格组件底部；若外层页面容器本身仍然滚动，分页当然也会随外层一起滚动。可定位 API：`pagination`、`pagination.placement`、`scroll.y`。来源：[ProTable pagination API](https://procomponents.ant.design/components/table)、[Ant Design Table API](https://ant.design/components/table#api)、[Ant Design `InternalTable.tsx` 的 `topPaginationNode` / `TableComponent` / `bottomPaginationNode`](https://github.com/ant-design/ant-design/blob/master/components/table/InternalTable.tsx)。

3. **表格可以设定垂直滚动高度，但没有必要把“可用剩余高度”误认为一个自动布局 prop。** ProTable 类型继承 Ant Design `TableProps`（除自己改造的列、分页和选择项），所以可向 `ProTable` 传 `scroll={{ y: ... }}`；Ant Design 的 `scroll.y` 用于设定垂直滚动区域/高度，`scroll.x` 用于横向滚动。官方固定表头例子用 `scroll={{ y: 55 * 5 }}`。ProTable 另有 `style`（外层容器）及 `tableStyle`（封装的 Table 样式）API，但仅设置 `height: '100%'` 并不能自动算出剩余行区高度。可定位 API：ProTable `ProTableProps` 的 `& Omit<TableProps<...>>`、`scroll`、`style`、`tableStyle`、`pagination`；Ant Design `scroll.y`。来源：[ProTable `typing.ts`](https://github.com/ant-design/pro-components/blob/master/src/table/typing.ts)、[ProTable API](https://procomponents.ant.design/components/table)、[Ant Design Table API](https://ant.design/components/table#api)、[官方固定表头示例](https://github.com/ant-design/ant-design/blob/master/components/table/demo/fixed-header.tsx)。

4. **要随容器自适应且避免整页滚动，需给表格行区一个有界高度。** Ant Design 官方 `auto-height` demo 使用 `ResizeObserver` 观察表格容器，并用“容器高度 − header 高度 − pagination 高度”更新 `scroll.y`；这说明自适应示例是主动测量后把结果交给 `scroll.y`，而不是仅靠 `Table` 自动铺满。用于 ProTable 时，还需从可用高度中扣除 ProTable 自身的搜索表单、额外内容和 toolbar 等区域，再把剩余高度作为表格 body 的 `scroll.y`。建议外层页面/卡片有确定的可用高度，列方向 flex 子项允许收缩（`min-height: 0`），仅行区垂直滚动；分页保留在表格 body 下方。可定位来源：[Ant Design 官方 `auto-height.tsx`](https://github.com/ant-design/ant-design/blob/master/components/table/demo/auto-height.tsx)、[ProTable 源码布局](https://github.com/ant-design/pro-components/blob/master/src/table/Table.tsx)。

## 对本仓库 NebulaProTable 的对应情况

- [组件实现](../../web/src/components/nebula-pro-table/index.tsx)默认传入 `scroll.y: '100%'`，再合并调用方的 `scroll`；只传 `scroll.x` 仍会保留默认纵向设置。组件也支持自定义分页和 `toolbar={false}`。
- [布局样式](../../web/src/components/nebula-pro-table/toolbar.css)使用纵向 flex 和 `min-height: 0`，让表格行区占用剩余空间，搜索区、工具栏、表头和分页不随行区滚动。这个布局依赖外层容器提供有界高度，不需要各页面重复计算 `scroll.y`。

## 实用选择

- **默认布局：** 先确保父容器有界且中间 flex 项允许收缩，再使用组件默认的纵向滚动设置。
- **自定义高度：** 固定高度可覆盖 `scroll.y`；只有默认布局不能满足特殊容器时，才考虑通过 `ResizeObserver` 测量可用空间。不要把整页滚动当成表格行区滚动，否则搜索、工具栏和分页也可能一起滚动。
- **结构必须不同：** 优先评估 `tableRender`（可取得 `toolbar`、`alert`、`table` 三个区域）和 `searchFormRender`；它们是官方公开的定制点，避免依赖内部 DOM class。
