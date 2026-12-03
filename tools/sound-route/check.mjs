import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { get as httpsGet } from 'node:https';

const upstreamHosts = [
  'strudel.b-cdn.net',
  'felixroos.github.io',
  'raw.githubusercontent.com',
  'shabda.ndre.gr',
];
const cdn = '/sounds/strudel.b-cdn.net';

function send(path, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ hostname: process.argv[2], port: 8080, path, method, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        headersDistinct: response.headersDistinct,
        body: Buffer.concat(chunks).toString(),
      }));
      response.on('error', reject);
    });
    request.setTimeout(5000, () => request.destroy(new Error(`Timed out requesting ${path}`)));
    request.on('error', reject).end();
  });
}

function upstreamRequests() {
  return new Promise((resolve, reject) => {
    httpsGet('https://strudel.b-cdn.net/requests', {
      ca: readFileSync('/fixture/upstream.crt'),
      servername: 'strudel.b-cdn.net',
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve(JSON.parse(Buffer.concat(chunks))));
      response.on('error', reject);
    }).on('error', reject);
  });
}

function checkCors(response) {
  const cors = Object.fromEntries(Object.entries(response.headersDistinct)
    .filter(([header]) => header.startsWith('access-control-')));
  assert.deepEqual(cors, {
    'access-control-allow-origin': ['*'],
    'access-control-allow-methods': ['GET, HEAD, OPTIONS'],
    'access-control-allow-headers': ['Range'],
    'access-control-expose-headers': ['Accept-Ranges, Content-Length, Content-Range'],
  });
}

async function checkAppCachePolicy() {
  for (const path of ['/service-worker.js', '/']) {
    const response = await send(path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers['cache-control'] ?? '', /\bno-cache\b/, `${path} must revalidate on every load`);
    assert.doesNotMatch(response.headers['cache-control'], /max-age=[1-9]|immutable/, path);
  }
  const worker = await send('/service-worker.js');
  assert.deepEqual(worker.headersDistinct['cache-control'], ['no-cache, no-store'], 'the worker policy is pinned, with no duplicate header');
  console.log('Served the offline worker and the page with a revalidating Cache-Control');
}

async function checkRoute() {
  await checkAppCachePolicy();
  assert.deepEqual(await upstreamRequests(), [], 'loading the app does not fetch sound data');
  for (const host of upstreamHosts) {
    const path = '/dir/caf%C3%A9%20kick.wav';
    const firstQuery = '?version=1&strudel=1';
    const secondQuery = '?version=2&strudel=1';
    const sound = `/sounds/${host}${path}${firstQuery}`;
    const miss = await send(sound, {
      headers: { Host: 'outside.invalid', Cookie: 'secret=1', Authorization: 'secret', Referer: 'https://outside.invalid' },
    });
    assert.equal(miss.status, 200, sound);
    assert.equal(miss.body, 'sample bytes');
    assert.equal(miss.headers['x-sound-cache'], 'MISS');
    assert.equal(miss.headers['content-type'], 'audio/wav');
    assert.equal(miss.headers['set-cookie'], undefined);
    assert.equal(miss.headers['clear-site-data'], undefined);
    assert.equal(miss.headers['x-content-type-options'], 'nosniff');
    checkCors(miss);

    const hit = await send(sound);
    assert.equal(hit.status, 200);
    assert.equal(hit.body, miss.body);
    assert.equal(hit.headers['x-sound-cache'], 'HIT');
    checkCors(hit);
    const variant = await send(`/sounds/${host}${path}${secondQuery}`);
    assert.equal(variant.status, 200);
    const keepsQuery = host === 'shabda.ndre.gr';
    assert.equal(variant.headers['x-sound-cache'], keepsQuery ? 'MISS' : 'HIT');
    const forwarded = (await upstreamRequests()).filter(entry => entry.host === host);
    assert.deepEqual(forwarded.map(entry => entry.path), keepsQuery ? [path + firstQuery, path + secondQuery] : [path]);
    assert.equal(forwarded[0].servername, host);
    for (const header of ['cookie', 'authorization', 'referer']) {
      assert.equal(forwarded[0].headers[header], undefined, header);
    }
    console.log(`Proxied and cached ${host}`);
  }

  const map = await send(`${cdn}/map.json`);
  assert.equal(map.status, 200);
  assert.equal(map.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(map.body), { bd: ['/unused.wav'] });
  assert.equal((await upstreamRequests()).some(entry => entry.path === '/unused.wav'), false);

  const preset = await send('/sounds/felixroos.github.io/webaudiofontdata/sound/preset.js');
  assert.equal(preset.status, 200);
  assert.equal(preset.headers['content-type'], 'application/octet-stream');
  assert.equal(preset.headers['content-disposition'], 'attachment');
  assert.match(preset.headers['content-security-policy'], /sandbox/);

  const ranges = `${cdn}/range.wav`;
  const partial = await send(ranges, { headers: { Range: 'bytes=1-3', Origin: 'https://outside.invalid' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.body, 'amp');
  assert.equal(partial.headers['content-range'], 'bytes 1-3/12');
  checkCors(partial);
  const full = await send(ranges);
  assert.equal(full.body, 'sample bytes');
  assert.equal(full.headers['x-sound-cache'], 'HIT');
  assert.match(full.headers['cache-control'], /max-age=\d+/);
  const head = await send(ranges, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers['x-sound-cache'], 'HIT');
  assert.equal(head.headers['content-length'], '12');
  assert.equal(head.body, '');
  const cold = `${cdn}/cold.wav`;
  assert.equal((await send(cold, { method: 'HEAD' })).status, 200);
  assert.equal((await send(cold)).body, 'sample bytes');
  assert.deepEqual((await upstreamRequests()).filter(entry => entry.path === '/cold.wav').map(entry => entry.method),
    ['HEAD', 'GET']);
  const preflight = await send(ranges, { method: 'OPTIONS', headers: {
    Origin: 'https://outside.invalid',
    'Access-Control-Request-Method': 'GET',
    'Access-Control-Request-Headers': 'Range',
  } });
  assert.equal(preflight.status, 204);
  checkCors(preflight);
  assert.equal((await upstreamRequests()).filter(entry => entry.path === '/range.wav').length, 1);
  console.log('Served byte ranges, HEAD and CORS');

  const beforeRejects = (await upstreamRequests()).length;
  for (const path of [
    '/sounds/outside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net.outside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net@outside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net:443/kick.wav',
    '/sounds/strudel.b-cdn.net%2fdir/kick.wav',
    '/%73ounds/strudel.b-cdn.net/kick.wav',
    '/sounds/strudel.b-cdn.net',
    '/sounds/strudel.b-cdn.net/',
    '/sounds/strudel.b-cdn.net//outside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net/%2Foutside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net/%255Coutside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net/../raw.githubusercontent.com/kick.wav',
    '/outside/../sounds/strudel.b-cdn.net/kick.wav',
    '/sounds/strudel.b-cdn.net/%2e%2e/%2e%2e/index.html',
    '/sounds/strudel.b-cdn.net/dir%5coutside.invalid/kick.wav',
    '/sounds/strudel.b-cdn.net/dir%0d%0aHost.wav',
  ]) {
    const result = await send(path);
    assert.ok([400, 404].includes(result.status), `${path}: ${result.status}`);
  }
  assert.equal((await send(ranges, { method: 'POST' })).status, 405);
  assert.equal((await upstreamRequests()).length, beforeRejects, 'rejected requests do not reach upstream');
  const redirect = await send(`${cdn}/redirect`);
  assert.equal(redirect.status, 502);
  assert.equal(redirect.headers.location, undefined);
  assert.equal((await upstreamRequests()).length, beforeRejects + 1);
  for (let i = 0; i < 2; i++) {
    const response = await send(`${cdn}/private.wav`);
    assert.equal(response.status, 200);
    assert.match(response.headers['cache-control'], /no-store/);
    assert.equal(response.headers['set-cookie'], undefined);
    assert.equal(response.headers['x-sound-cache'], 'MISS');
  }
  console.log('Rejected other authorities, ambiguous paths, unsupported methods and redirects');
}

async function fillCache() {
  for (let i = 0; i < 5; i++) {
    const response = await send(`${cdn}/large-${i}.wav`);
    assert.equal(response.status, 200);
    assert.equal(response.body.length, 300 * 1024);
    assert.equal(response.headers['x-sound-cache'], 'MISS');
  }
}

async function checkEviction() {
  const recent = await send(`${cdn}/large-4.wav`);
  assert.equal(recent.headers['x-sound-cache'], 'HIT');
  const evicted = await send(`${cdn}/large-0.wav`);
  assert.equal(evicted.headers['x-sound-cache'], 'MISS');
  console.log('Evicted an old object and retained a recent one at the 1 MiB target');
}

switch (process.argv[3]) {
  case 'fill-cache':
    await fillCache();
    break;
  case 'eviction':
    await checkEviction();
    break;
  case 'untrusted-tls':
    assert.equal((await send(`${cdn}/untrusted.wav`)).status, 502);
    console.log('Refused an untrusted upstream certificate');
    break;
  case 'rate-limit': {
    const statuses = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      statuses.push((await send(`${cdn}/rate.wav`, {
        headers: { 'X-Forwarded-For': `192.0.2.${attempt + 1}` },
      })).status);
    }
    assert.equal(statuses[0], 200);
    assert.ok(statuses.includes(429), JSON.stringify(statuses));
    assert.equal((await send('/')).status, 200);
    console.log('Rate-limited an untrusted peer despite changing forwarded addresses');
    break;
  }
  case 'trusted-rate-limit': {
    const statuses = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      statuses.push((await send(`${cdn}/rate.wav`, {
        headers: { 'X-Forwarded-For': `192.0.2.${attempt + 1}, 198.51.100.1` },
      })).status);
    }
    assert.equal(statuses[0], 200);
    assert.ok(statuses.includes(429), JSON.stringify(statuses));
    const otherClient = await send(`${cdn}/rate.wav`, {
      headers: { 'X-Forwarded-For': '192.0.2.1, 2001:db8::2' },
    });
    assert.equal(otherClient.status, 200, 'a different client behind the same proxy has its own rate limit');
    console.log('Split rate limits behind the trusted proxy using the last forwarded address');
    break;
  }
  case 'connection-limit': {
    const replies = await Promise.all([0, 1, 2].map(index => send(`${cdn}/slow-direct-${index}.wav`, {
      headers: { 'X-Forwarded-For': `192.0.2.${index + 1}` },
    })));
    assert.deepEqual(replies.map(reply => reply.status).sort(), [200, 200, 429]);
    assert.equal((await upstreamRequests()).filter(entry => entry.path.startsWith('/slow-direct-')).length, 2);
    console.log('Limited concurrent downloads from an untrusted peer despite changing forwarded addresses');
    break;
  }
  case 'trusted-connection-limit': {
    const replies = await Promise.all([0, 1, 2, 3].map(index => send(`${cdn}/slow-proxied-${index}.wav`, {
      headers: { 'X-Forwarded-For': `192.0.2.${index + 1}, 198.51.100.${index === 3 ? 2 : 1}` },
    })));
    assert.deepEqual(replies.slice(0, 3).map(reply => reply.status).sort(), [200, 200, 429]);
    assert.equal(replies[3].status, 200, 'a different client behind the same proxy has its own connection limit');
    assert.equal((await upstreamRequests()).filter(entry => entry.path.startsWith('/slow-proxied-')).length, 3);
    console.log('Split concurrent download limits behind the trusted proxy');
    break;
  }
  default:
    await checkRoute();
}
