import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';

const publicFiles = [
  ['/index.html', 'text/html; charset=utf-8'],
  ['/calendar.css', 'text/css; charset=utf-8'],
  ['/calendar.js', 'text/javascript; charset=utf-8'],
  ['/calendar-theme.js', 'text/javascript; charset=utf-8'],
  ['/calendar-quotes.js', 'text/javascript; charset=utf-8'],
  ['/calendar-data.js', 'text/javascript; charset=utf-8'],
  ['/favicon.svg', 'image/svg+xml'],
  ['/calendar-print.js', 'text/javascript; charset=utf-8']
];
const assets = new Map(await Promise.all(publicFiles.map(async ([path, contentType]) => {
  const body = await readFile(new URL(`./public${path}`, import.meta.url));
  return [path, { contentType, body }];
})));
assets.set('/', assets.get('/index.html'));
assets.set('/health', { contentType: 'text/plain; charset=utf-8', body: Buffer.from('ok\n') });

const headers = {
  'Cache-Control': 'no-cache',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff'
};

const server = createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { ...headers, Allow: 'GET, HEAD' }).end();
    return;
  }
  const asset = assets.get(request.url.split('?', 1)[0]);
  if (!asset) {
    response.writeHead(404, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(request.method === 'HEAD' ? undefined : 'Страница не найдена.\n');
    return;
  }
  response.writeHead(200, {
    ...headers,
    'Content-Type': asset.contentType,
    'Content-Length': asset.body.length
  });
  response.end(request.method === 'HEAD' ? undefined : asset.body);
});

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
server.listen(port, host, () => {
  const address = server.address();
  console.log(`Пинарик: http://${host}:${address.port}`);
});
process.on('SIGTERM', () => server.close());
