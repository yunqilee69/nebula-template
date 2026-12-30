import { create } from 'zustand';

interface NotifyState {
  unreadCount: number;
  readAnnouncementIdsByUser: ReadonlyMap<string, ReadonlySet<string>>;
  /**
   * 实时信号计数器：每收到一次站内信实时信号自增。
   * 未读数之外还需要重载派生数据的消费者（如消息列表、公告弹窗）订阅它。
   */
  signalVersion: number;
  setUnreadCount: (unreadCount: number) => void;
  incrementUnread: () => void;
  decrementUnread: () => void;
  decrementUnreadForAnnouncement: (userId: string, announcementId: string) => void;
  /** 一次减多条，供「全部已读」这类批量动作按服务端返回的条数修正。 */
  decrementUnreadBy: (count: number) => void;
  notifySignalReceived: () => void;
}

export const useNotifyStore = create<NotifyState>((set) => ({
  unreadCount: 0,
  readAnnouncementIdsByUser: new Map(),
  signalVersion: 0,
  setUnreadCount: (unreadCount) => {
    set({
      unreadCount: Number.isFinite(unreadCount) ? Math.max(0, Math.floor(unreadCount)) : 0,
    });
  },
  incrementUnread: () => {
    set((state) => ({ unreadCount: state.unreadCount + 1 }));
  },
  decrementUnread: () => {
    set((state) => ({ unreadCount: Math.max(0, state.unreadCount - 1) }));
  },
  decrementUnreadForAnnouncement: (userId, announcementId) => {
    set((state) => {
      const readAnnouncementIds = state.readAnnouncementIdsByUser.get(userId);
      if (readAnnouncementIds?.has(announcementId)) return state;

      const nextReadAnnouncementIds = new Set(readAnnouncementIds);
      nextReadAnnouncementIds.add(announcementId);
      const nextReadAnnouncementIdsByUser = new Map(state.readAnnouncementIdsByUser);
      nextReadAnnouncementIdsByUser.set(userId, nextReadAnnouncementIds);
      return {
        unreadCount: Math.max(0, state.unreadCount - 1),
        readAnnouncementIdsByUser: nextReadAnnouncementIdsByUser,
      };
    });
  },
  decrementUnreadBy: (count) => {
    if (!Number.isFinite(count) || count <= 0) return;
    set((state) => ({ unreadCount: Math.max(0, state.unreadCount - Math.floor(count)) }));
  },
  notifySignalReceived: () => {
    set((state) => ({ signalVersion: state.signalVersion + 1 }));
  },
}));
