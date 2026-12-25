import '@testing-library/jest-dom/vitest';
import { configure } from '@testing-library/react';

configure({ asyncUtilTimeout: 10000 });

const NativeRequest = globalThis.Request;
globalThis.Request = class extends NativeRequest {
  constructor(input: RequestInfo | URL, init?: RequestInit) {
    // React Router's jsdom AbortController signal is from a different realm than Node's Request.
    super(input, { ...init, signal: undefined });
  }
};

const localStorageItems = new Map<string, string>();
Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    get length() { return localStorageItems.size; },
    key: (index: number) => [...localStorageItems.keys()][index] ?? null,
    getItem: (key: string) => localStorageItems.get(key) ?? null,
    setItem: (key: string, value: string) => { localStorageItems.set(key, value); },
    removeItem: (key: string) => { localStorageItems.delete(key); },
    clear: () => localStorageItems.clear(),
  } satisfies Storage,
});

const getComputedStyle = window.getComputedStyle.bind(window);

Object.defineProperty(window, 'getComputedStyle', {
  writable: true,
  value: (element: Element) => getComputedStyle(element),
});

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

globalThis.ResizeObserver = ResizeObserverMock;
