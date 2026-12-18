// Production server: serves the built app from ./dist and the /api/ics proxy. Usage: npm run build && npm start
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { handleIcs } from './proxy.mjs';

const root = join(import.meta.dirname, 'dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const port = Number(process.env.PORT || 4173);

createServer(async (req, res) => {
  if (req.url.startsWith('/api/ics')) return handleIcs(req, res);
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  let file = join(root, path);
  if (!file.startsWith(root)) file = join(root, 'index.html');
  try {
    const body = await readFile(file.endsWith('/') || !extname(file) ? join(root, 'index.html') : file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'text/html' });
    res.end(body);
  } catch {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(await readFile(join(root, 'index.html')));
  }
}).listen(port, () => console.log(`Student Planner on http://localhost:${port}`));
