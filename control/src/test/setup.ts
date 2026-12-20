import '@testing-library/jest-dom/vitest';

const testWindow = (globalThis as typeof globalThis & { jsdom: { window: typeof window } }).jsdom.window;

Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: testWindow.localStorage,
});

Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: testWindow.sessionStorage,
});

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

if (!globalThis.ResizeObserver) {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
