import { readFileSync } from 'node:fs';
import { createServer } from 'node:https';

const requests = [];
createServer({
  key: readFileSync('/fixture/upstream.key'),
  cert: readFileSync('/fixture/upstream.crt'),
}, async (request, response) => {
  if (request.url === '/requests') {
    response.end(JSON.stringify(requests));
    return;
  }
  requests.push({
    path: request.url,
    host: request.headers.host,
    servername: request.socket.servername,
    headers: request.headers,
    method: request.method,
  });

  if (request.url === '/redirect') {
    response.writeHead(302, { Location: 'https://outside.invalid/sound.wav' }).end();
    return;
  }
  if (request.url.startsWith('/slow-')) await new Promise(resolve => setTimeout(resolve, 750));

  const bytes = request.url.startsWith('/large-')
    ? Buffer.alloc(300 * 1024, 97)
    : Buffer.from(request.url === '/map.json' ? '{"bd":["/unused.wav"]}' : 'sample bytes');
  response.writeHead(200, {
    'Content-Length': bytes.length,
    'Content-Type': 'text/html',
    'Cache-Control': request.url === '/private.wav' ? 'private, no-store' : 'public, max-age=86400',
    ...(request.url === '/private.wav' && { 'Set-Cookie': 'upstream=1' }),
    'Clear-Site-Data': '"storage"',
    'X-Accel-Redirect': '/index.html',
    'Access-Control-Allow-Origin': 'https://upstream.invalid',
    'Access-Control-Allow-Methods': 'POST',
    'Access-Control-Allow-Headers': 'Authorization',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Expose-Headers': 'X-Upstream',
    'Access-Control-Max-Age': '600',
  }).end(bytes);
}).listen(443, '0.0.0.0');
