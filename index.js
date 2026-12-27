// index.js (ESM helper - optional for Next.js App Router)
import http from 'node:http';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(
    JSON.stringify({
      ok: true,
      app: 'aior-platform',
      runtime: 'next-16-esm',
      path: req.url || '/',
    })
  );
});

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))) {
  server.listen(port, host, () => {
    console.log(`Helper server listening at http://${host}:${port}`);
  });
}

export { server };