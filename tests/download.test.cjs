const assert = require('node:assert/strict');
const test = require('node:test');

global.FixedLengthStream = class extends TransformStream {
  constructor() { super(); }
};

function harness(parts = ['MZ', 'knolcam']) {
  const seen = [];
  const assets = {
    fetch(request) {
      const path = new URL(request.url ?? request).pathname;
      seen.push(path);
      if (path === '/download-parts/manifest.json') {
        return Response.json({ size: parts.join('').length, count: parts.length });
      }
      const match = path.match(/^\/download-parts\/(\d+)\.bin$/);
      if (match) return new Response(parts[Number(match[1])]);
      return new Response('homepage');
    },
  };
  const pending = [];
  const context = { waitUntil: (operation) => pending.push(operation) };
  return { assets, context, pending, seen };
}

const endpoint = 'https://webcam.knolquiz.com/downloads/knolcam-windows-x64.exe';

test('the download exposes one attachment and streams parts in order', async () => {
  const { default: worker } = await import('../download-worker.mjs');
  const { assets, context, pending, seen } = harness();
  const response = await worker.fetch(new Request(endpoint), { ASSETS: assets }, context);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /attachment.*filename\*=UTF-8''/);
  assert.equal(response.headers.get('content-length'), '9');
  assert.equal(await response.text(), 'MZknolcam');
  await Promise.all(pending);
  assert.deepEqual(seen, ['/download-parts/manifest.json', '/download-parts/0.bin', '/download-parts/1.bin']);
});

test('HEAD does not read binary parts and direct requests cannot reach the parts', async () => {
  const { default: worker } = await import('../download-worker.mjs');
  const { assets, context, seen } = harness();
  const head = await worker.fetch(new Request(endpoint, { method: 'HEAD' }), { ASSETS: assets }, context);
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('content-length'), '9');
  assert.equal(await head.text(), '');
  const part = await worker.fetch(new Request('https://webcam.knolquiz.com/download-parts/0.bin'), { ASSETS: assets }, context);
  assert.equal(part.status, 404);
  assert.deepEqual(seen, ['/download-parts/manifest.json']);
});

test('rejects other methods and gives a readable unavailable response without an app build', async () => {
  const { default: worker } = await import('../download-worker.mjs');
  const { context } = harness();
  const assets = { fetch: () => new Response(null, { status: 404 }) };
  assert.equal((await worker.fetch(new Request(endpoint, { method: 'POST' }), { ASSETS: assets }, context)).status, 405);
  assert.equal((await worker.fetch(new Request(endpoint), { ASSETS: assets }, context)).status, 503);
});
