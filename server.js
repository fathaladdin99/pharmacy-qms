const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const state = {
  counters: {
    2: { name: 'Kaunter 2 Farmasi', currentNumber: null, updatedAt: null },
    3: { name: 'Kaunter 3 Farmasi', currentNumber: null, updatedAt: null },
  },
  history: [], // Most recent first, max 15 items
  seq: 0,
};

const sseClients = new Set();

function getLanUrls() {
  const interfaces = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${PORT}`);
      }
    }
  }
  return urls;
}

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function broadcastEvent(eventName, payload) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  let cleanPath = reqPath.split('?')[0];
  if (cleanPath === '/') cleanPath = '/index.html';
  if (cleanPath === '/host' || cleanPath === '/host/') cleanPath = '/host/index.html';

  const filePath = path.normalize(path.join(PUBLIC_DIR, cleanPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500);
      res.end(err.code === 'ENOENT' ? 'Not Found' : 'Internal Server Error');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    });
    res.write(`event: init\ndata: ${JSON.stringify(state)}\n\n`);
    sseClients.add(res);

    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/healthz') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/info') {
    sendJson(res, 200, {
      port: PORT,
      lanUrls: getLanUrls(),
      clients: sseClients.size,
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/state') {
    sendJson(res, 200, state);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/call') {
    try {
      const body = await readJsonBody(req);
      const counterId = Number(body.counter);
      const rawNumber = String(body.number ?? '').trim().toUpperCase();

      if (![2, 3].includes(counterId)) {
        sendJson(res, 400, { error: 'Counter must be 2 or 3' });
        return;
      }
      if (!rawNumber || rawNumber.length > 12 || !/^[A-Z0-9-]+$/.test(rawNumber)) {
        sendJson(res, 400, { error: 'Please enter a valid queue number (letters/numbers, max 12 chars)' });
        return;
      }

      const now = new Date().toISOString();
      state.seq += 1;
      state.counters[counterId].currentNumber = rawNumber;
      state.counters[counterId].updatedAt = now;

      const callEvent = {
        seq: state.seq,
        counter: counterId,
        counterName: state.counters[counterId].name,
        number: rawNumber,
        calledAt: now,
      };

      state.history.unshift(callEvent);
      if (state.history.length > 15) {
        state.history.length = 15;
      }

      broadcastEvent('call', { call: callEvent, state });
      sendJson(res, 200, { ok: true, call: callEvent });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ooc') {
    try {
      const body = await readJsonBody(req);
      const counterId = Number(body.counter);
      if (![2, 3].includes(counterId)) {
        sendJson(res, 400, { error: 'Counter must be 2 or 3' });
        return;
      }
      const oocEvent = {
        counter: counterId,
        counterName: state.counters[counterId].name,
        calledAt: new Date().toISOString(),
      };
      broadcastEvent('ooc', { ooc: oocEvent, state });
      sendJson(res, 200, { ok: true, ooc: oocEvent });
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/clear') {
    state.counters[2].currentNumber = null;
    state.counters[2].updatedAt = null;
    state.counters[3].currentNumber = null;
    state.counters[3].updatedAt = null;
    state.history = [];
    broadcastEvent('clear', { state });
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === 'GET') {
    serveStatic(url.pathname, res);
    return;
  }

  res.writeHead(405);
  res.end('Method Not Allowed');
});

// Keep SSE connections alive on mobile networks
setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch {
      sseClients.delete(client);
    }
  }
}, 25000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n========================================');
  console.log('  Pharmacy QMS Server is running!');
  console.log('========================================');
  console.log(`  Local:   http://localhost:${PORT}`);
  const lanUrls = getLanUrls();
  if (lanUrls.length > 0) {
    for (const u of lanUrls) {
      console.log(`  Network: ${u}`);
      console.log(`  Host:    ${u}/host`);
    }
  } else {
    console.log('  Network: Connect to Wi-Fi to see LAN IP');
  }
  console.log('========================================\n');
});
