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

function buildEscPosBuffer({ title, subtitle, lines = [], totalLine, cutPaper }) {
  const ESC = '\x1b';
  const GS = '\x1d';
  const out = [
    `${ESC}@`,
    `${ESC}a\x01`,
    `${title || 'Restaurant'}\n`,
    subtitle ? `${subtitle}\n` : '',
    '--------------------------------\n',
    `${ESC}a\x00`,
    ...lines.map((l) => `${l}\n`),
    '--------------------------------\n',
    totalLine ? `${ESC}a\x01${totalLine}\n` : '',
    '\n\n',
  ];
  if (cutPaper) out.push(`${GS}V\x41\x00`);
  return Buffer.from(out.join(''), 'latin1');
}

function buildTicketPayload(payload) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  return buildEscPosBuffer({
    title: payload.restaurantName || 'Restaurant',
    subtitle: `KOT #${payload.orderNumber || 'TEST'} | ${payload.tableLabel || ''}`,
    lines: items.map(
      (it) => `${it.quantity}x ${it.name}${it.notes ? ` (${it.notes})` : ''}`
    ),
    cutPaper: payload.printer?.cut_paper !== false,
  });
}

function buildInvoicePayload(payload) {
  const inv = payload.invoice || {};
  const currency = inv.currencyCode || 'USD';
  const items = Array.isArray(inv.items) ? inv.items : [];
  const lines = items.map(
    (it) =>
      `${it.quantity}x ${it.name}  ${Number(it.line_total || 0).toFixed(2)} ${currency}`
  );
  if (Number(inv.discount || 0) > 0) {
    lines.push(`Discount: -${Number(inv.discount).toFixed(2)} ${currency}`);
  }
  if (Number(inv.tax || 0) > 0) {
    lines.push(`Tax: ${Number(inv.tax).toFixed(2)} ${currency}`);
  }
  if (Number(inv.tip || 0) > 0) {
    lines.push(`Tip: ${Number(inv.tip).toFixed(2)} ${currency}`);
  }
  return buildEscPosBuffer({
    title: inv.restaurantName || 'Restaurant',
    subtitle: `INVOICE #${inv.orderNumber || ''} | ${inv.tableLabel || ''}`,
    lines,
    totalLine: `TOTAL: ${Number(inv.total || 0).toFixed(2)} ${currency}`,
    cutPaper: payload.printer?.cut_paper !== false,
  });
}

function buildReportPayload(payload) {
  const rep = payload.report || {};
  const currency = rep.currencyCode || 'USD';
  const lines = [
    `Date: ${rep.businessDate || ''}`,
    `Orders: ${rep.ordersCount ?? 0}`,
    `Subtotal: ${Number(rep.subtotal || 0).toFixed(2)} ${currency}`,
    `Discounts: -${Number(rep.totalDiscounts || 0).toFixed(2)} ${currency}`,
    `Tax: ${Number(rep.totalTax || 0).toFixed(2)} ${currency}`,
    `Tips: ${Number(rep.totalTips || 0).toFixed(2)} ${currency}`,
    `Cash: ${Number(rep.cashRevenue || 0).toFixed(2)} ${currency}`,
    `Card: ${Number(rep.cardRevenue || 0).toFixed(2)} ${currency}`,
    `Other: ${Number(rep.otherRevenue || 0).toFixed(2)} ${currency}`,
    `Opening Cash: ${Number(rep.openingCash || 0).toFixed(2)} ${currency}`,
    `Expected Cash: ${Number(rep.expectedCash || 0).toFixed(2)} ${currency}`,
    `Closing Cash: ${Number(rep.closingCash || 0).toFixed(2)} ${currency}`,
    `Variance: ${Number(rep.variance || 0).toFixed(2)} ${currency}`,
  ];
  return buildEscPosBuffer({
    title: rep.restaurantName || 'Restaurant',
    subtitle: 'END OF DAY REPORT',
    lines,
    totalLine: `NET SALES: ${Number(rep.totalRevenue || 0).toFixed(2)} ${currency}`,
    cutPaper: payload.printer?.cut_paper !== false,
  });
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

  if (
    req.method === 'POST' &&
    (req.url === '/print-ticket' ||
      req.url === '/print-invoice' ||
      req.url === '/print-report')
  ) {
    try {
      const payload = await readJson(req);
      const printer = payload.printer;

      if (!printer || printer.connection_type !== 'tcp' || !printer.host) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        return res.end(
          JSON.stringify({
            ok: false,
            error: 'TCP host is required (usb/network_share not supported by agent)',
          })
        );
      }

      const copies = Math.min(10, Math.max(1, Number(payload.copies || 1)));
      const buffer =
        req.url === '/print-invoice'
          ? buildInvoicePayload(payload)
          : req.url === '/print-report'
            ? buildReportPayload(payload)
            : buildTicketPayload(payload);

      for (let i = 0; i < copies; i++) {
        await sendTcpEscPos(printer.host, Number(printer.port || 9100), buffer);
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