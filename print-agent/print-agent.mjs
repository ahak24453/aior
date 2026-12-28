import http from 'node:http';
import net from 'node:net';

const PORT = Number(process.env.PRINT_AGENT_PORT || 9966);

function sendTcpEscPos(host, port, buffer, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);

    socket.connect(port, host, () => {
      socket.write(buffer, (err) => {
        if (err) {
          socket.destroy();
          return reject(err);
        }
        socket.end();
      });
    });

    socket.on('close', () => resolve());
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`TCP timeout to ${host}:${port}`));
    });
    socket.on('error', (err) => reject(err));
  });
}

function buildTestTicket({ restaurantName, orderNumber, tableLabel, items, cutPaper }) {
  const ESC = '\x1b';
  const GS = '\x1d';
  const lines = [
    `${ESC}@`,
    `${ESC}a\x01`,
    `${restaurantName || 'Restaurant'}\n`,
    `Order: ${orderNumber || 'TEST'} | ${tableLabel || ''}\n`,
    '--------------------------------\n',
    `${ESC}a\x00`,
    ...(items || []).map((it) => `${it.quantity}x ${it.name}${it.notes ? ` (${it.notes})` : ''}\n`),
    '--------------------------------\n\n\n',
  ];
  if (cutPaper) lines.push(`${GS}V\x41\x00`);
  return Buffer.from(lines.join(''), 'latin1');
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (req.method === 'POST' && (req.url === '/print-ticket' || req.url === '/print-invoice' || req.url === '/print-report')) {
    try {
      const payload = await readJson(req);
      const printer = payload.printer;
      if (!printer || printer.connection_type !== 'tcp' || !printer.host) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false, error: 'TCP host is required' }));
      }

      const copies = Math.min(10, Math.max(1, Number(payload.copies || 1)));
      const ticket = buildTestTicket({
        restaurantName: payload.restaurantName || payload.invoice?.restaurantName || payload.report?.restaurantName,
        orderNumber: payload.orderNumber || payload.invoice?.orderNumber || 'REPORT',
        tableLabel: payload.tableLabel || payload.invoice?.tableLabel || '',
        items: payload.items || payload.invoice?.items || [],
        cutPaper: printer.cut_paper !== false,
      });

      for (let i = 0; i < copies; i++) {
        await sendTcpEscPos(printer.host, Number(printer.port || 9100), ticket);
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: true }));
    } catch (err) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: err.message }));
    }
  }

  res.writeHead(404);
  res.end();
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Print Agent listening on http://127.0.0.1:${PORT}`);
});