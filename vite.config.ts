import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
// @ts-expect-error plain JS module shared with server.mjs
import { handleIcs } from './proxy.mjs';

const icsProxy = (): Plugin => ({
  name: 'ics-proxy',
  configureServer(s) { s.middlewares.use('/api/ics', (req, res) => { req.url = '/api/ics' + (req.url ?? ''); handleIcs(req, res); }); },
  configurePreviewServer(s) { s.middlewares.use('/api/ics', (req, res) => { req.url = '/api/ics' + (req.url ?? ''); handleIcs(req, res); }); },
});

export default defineConfig({ plugins: [react(), icsProxy()] });
