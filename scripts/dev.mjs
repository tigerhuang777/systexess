import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import worker from '../cloudflare/_worker.js';
import { createLocalD1 } from './localD1.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 4173);
const LOCAL_D1_PATH = process.env.LOCAL_D1_PATH || ':memory:';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv; charset=utf-8',
};

const HIDDEN_STATIC_FILES = new Set(['/_worker.js', '/_routes.json']);

function rebuild() {
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build.mjs'), '--mode=web'], {
    stdio: 'inherit',
  });
}

rebuild();

const db = createLocalD1(LOCAL_D1_PATH);

function serveStaticAsset(request) {
  const url = new URL(request.url);
  const urlPath = url.pathname;

  if (urlPath === '/favicon.ico') {
    return new Response(null, { status: 204 });
  }
  if (HIDDEN_STATIC_FILES.has(urlPath)) {
    return new Response('Not Found', { status: 404 });
  }

  const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = path.resolve(DIST, relPath);

  if (!fullPath.startsWith(DIST) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
    return new Response('Not Found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }

  const ext = path.extname(fullPath);
  const data = fs.readFileSync(fullPath);
  return new Response(data, {
    status: 200,
    headers: { 'Content-Type': MIME[ext] || 'application/octet-stream' },
  });
}

const workerEnv = {
  DB: db,
  ASSETS: {
    fetch: (request) => Promise.resolve(serveStaticAsset(request)),
  },
  GSHEET_URL: process.env.GSHEET_URL || '',
  GSHEET_WEBHOOK_URL: process.env.GSHEET_WEBHOOK_URL || '',
  GSHEET_WEBHOOK_SECRET: process.env.GSHEET_WEBHOOK_SECRET || '',
};

const workerCtx = {
  waitUntil(promise) {
    Promise.resolve(promise).catch((err) => {
      console.error('[dev] waitUntil error:', err);
    });
  },
};

function readNodeRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || `127.0.0.1:${PORT}`;
    const fullUrl = `http://${host}${req.url || '/'}`;
    const method = (req.method || 'GET').toUpperCase();

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else {
        headers.set(k, v);
      }
    }

    const init = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      const bodyBuf = await readNodeRequestBody(req);
      if (bodyBuf.length > 0) {
        init.body = bodyBuf;
      }
    }

    const webRequest = new Request(fullUrl, init);
    const webResponse = await worker.fetch(webRequest, workerEnv, workerCtx);

    const outHeaders = {};
    webResponse.headers.forEach((value, key) => {
      outHeaders[key] = value;
    });
    res.writeHead(webResponse.status, outHeaders);

    if (method === 'HEAD' || webResponse.status === 204) {
      res.end();
      return;
    }

    const arrayBuf = await webResponse.arrayBuffer();
    res.end(Buffer.from(arrayBuf));
  } catch (err) {
    console.error('[dev] Request error:', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
    }
    res.end(JSON.stringify({ ok: false, error: 'Dev server internal error' }));
  }
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `[dev] Serving dist/ + Cloudflare _worker.js (/api/*, SQLite D1: ${LOCAL_D1_PATH}) at http://127.0.0.1:${PORT}`
  );
});
