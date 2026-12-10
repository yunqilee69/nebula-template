/**
 * 分页列表组件。
 *
 * <p>依赖 React Native 运行时，未在无 RN 工具链的环境编译（见功能说明书交付边界）。
 * 分页状态机由 `components/page-list-state.ts` 承担并被单测覆盖，本组件只负责渲染。</p>
 */
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import { translate } from '../i18n/index.ts';

export interface NePageListProps<T> {
  items: T[];
  refreshing: boolean;
  loadingMore: boolean;
  empty: boolean;
  error: string | null;
  hasMore: boolean;
  renderItem: (item: T) => ReactElement;
  keyExtractor: (item: T, index: number) => string;
  onRefresh: () => void;
  onLoadMore: () => void;
  /** 空列表文案；缺省取通用词条 `common.empty.noData`（随当前语言）。 */
  emptyText?: string;
}

export function NePageList<T>(props: NePageListProps<T>) {
  const {
    items,
    refreshing,
    loadingMore,
    empty,
    error,
    hasMore,
    renderItem,
    keyExtractor,
    onRefresh,
    onLoadMore,
    emptyText,
  } = props;

  // 缺省文案不能写成字面量：它要跟着界面语言变（`common.empty.noData` 与 web 同一词条）
  const resolvedEmptyText = emptyText ?? translate('common.empty.noData');

  if (empty && error) {
    return (
      <View>
        <Text style={styles.emptyText}>{error}</Text>
      </View>
    );
  }

  return (
    <FlatList
      data={items}
      keyExtractor={keyExtractor}
      renderItem={({ item }) => renderItem(item)}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      onEndReachedThreshold={0.3}
      onEndReached={() => {
        if (hasMore && !loadingMore) onLoadMore();
      }}
      ListEmptyComponent={empty ? <Text style={styles.emptyText}>{resolvedEmptyText}</Text> : null}
      ListFooterComponent={loadingMore ? <ActivityIndicator /> : null}
    />
  );
}

const styles = StyleSheet.create({
  // 空态/错误文案长度随语言变化：可收缩 + 换行，避免长英文被截断
  emptyText: { flexShrink: 1, flexWrap: 'wrap', textAlign: 'center', lineHeight: 18 },
});
