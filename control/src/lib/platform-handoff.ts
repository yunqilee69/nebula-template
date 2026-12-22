export function discardLegacyPlatformHandoffFragment(): void {
  if (!window.location.hash.startsWith('#platform-handoff=')) return;

  // 旧链接仍打开控制面，但不能再携带票据进入认证流程。
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${window.location.search}`,
  );
}
