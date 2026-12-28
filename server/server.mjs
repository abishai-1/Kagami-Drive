// Serves the built game and online play. Run `npm run build` first, then `npm start`. PORT sets the port.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { attachRooms } from './rooms.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist'), PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm' };

const server = http.createServer(async (req, res) => {
  const end = (code, text) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(text); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, 'Not allowed');
  try {
    let name; try { name = decodeURIComponent(req.url.split('?')[0]); } catch { return end(400, 'Bad address'); }
    if (name === '/health') return end(200, 'ok');
    if (name.includes('\0')) return end(400, 'Bad address');
    const file = path.join(ROOT, name === '/' ? 'index.html' : name); if (!file.startsWith(ROOT + path.sep)) return end(403, 'Not allowed');
    const info = await stat(file).catch(() => null); if (!info?.isFile()) return end(404, 'Not found');
    const ext = path.extname(file).toLowerCase(), tag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`, zip = /\.(html|js|css|json|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    const head = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', ETag: tag, 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', 'Cache-Control': /-[\w-]{8}\.(js|css)$/.test(name) ? 'public, max-age=31536000, immutable' : ext === '.html' ? 'no-cache' : 'public, max-age=86400' };
    if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
    if (zip) head['Content-Encoding'] = 'gzip'; else head['Content-Length'] = info.size;
    res.writeHead(200, head); if (req.method === 'HEAD') return res.end();
    const s = createReadStream(file); s.on('error', () => res.destroy()); res.on('close', () => s.destroy());
    if (zip) s.pipe(createGzip()).pipe(res); else s.pipe(res);
  } catch { if (!res.headersSent) end(500, 'Something went wrong'); else res.destroy(); }
});
attachRooms(server);
server.listen(PORT, () => console.log(`Kagami Drive is running at http://localhost:${PORT}`));
