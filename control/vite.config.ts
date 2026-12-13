import path from 'node:path';
import fs from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  const webSrc = path.resolve(__dirname, '../web/src');
  // web/ 源码内部的 "@/..." 必须指回 web/src（control 自己的 "@/" 仍指向 control/src）。
  // 用 transform 重写而不是 resolveId：Vite 的 alias 插件会先于其它 pre 插件命中 "@/"，per-importer 的 resolveId 拿不到。
  const webSourceAlias = {
    name: 'nebula-web-source-rewrite',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      const normalized = id.split('?')[0];
      if (!normalized.startsWith(webSrc + path.sep) || !code.includes('@/')) {
        return null;
      }
      const dir = path.dirname(normalized);
      const toRelative = (rest: string) => {
        const rel = path.relative(dir, path.resolve(webSrc, rest)).split(path.sep).join('/');
        return rel.startsWith('.') ? rel : `./${rel}`;
      };
      const rewritten = code
        .replace(/(from\s*)(['"])@\/([^'"]+)\2/g, (_m, prefix, quote, rest) => `${prefix}${quote}${toRelative(rest)}${quote}`)
        .replace(/(import\s*)(['"])@\/([^'"]+)\2/g, (_m, prefix, quote, rest) => `${prefix}${quote}${toRelative(rest)}${quote}`)
        .replace(/(import\s*\(\s*)(['"])@\/([^'"]+)\2/g, (_m, prefix, quote, rest) => `${prefix}${quote}${toRelative(rest)}${quote}`);
      return rewritten === code ? null : { code: rewritten, map: null };
    },
  };
  if (!fs.existsSync(webSrc)) {
    // web/ 不在同一工作区时（例如只部署 control），复用页面不可用；构建时给出明确提示
    console.warn('[control] 未找到 web/src，平台页面的数据平面组件复用不可用:', webSrc);
  }

  return {
    plugins: [react(), webSourceAlias],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, 'src'),
        '@web': webSrc,
      },
    },
    server: {
      port: 5174,
      proxy: {
        '/api': {
          target: env.VITE_API_BASE_URL || 'http://localhost:8080',
          changeOrigin: true,
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom', 'react-router-dom'],
            antd: ['antd', '@ant-design/icons'],
          },
        },
      },
    },
  };
});
