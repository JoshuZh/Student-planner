import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error plain JS module shared with server.mjs
import { handleApi } from './proxy.mjs';

const api: Connect.NextHandleFunction = (req, res, next) => { if (!handleApi(req, res)) next(); };
const apiProxy = (): Plugin => ({
  name: 'api-proxy',
  configureServer(s) { s.middlewares.use(api); },
  configurePreviewServer(s) { s.middlewares.use(api); },
});

export default defineConfig({ plugins: [react(), apiProxy()] });
