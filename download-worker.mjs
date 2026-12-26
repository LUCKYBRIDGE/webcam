const downloadPath = '/downloads/knolcam-windows-x64.exe';
const partsDirectory = '/download-parts/';

function unavailable() {
  return new Response('Windows 앱을 잠시 내려받을 수 없습니다. 나중에 다시 시도해 주세요.', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

async function sendParts(assets, origin, writable, count) {
  try {
    for (let index = 0; index < count; index += 1) {
      const part = await assets.fetch(new Request(new URL(partsDirectory + index + '.bin', origin)));
      if (!part.ok || !part.body) throw new Error('Missing download part ' + index);
      await part.body.pipeTo(writable, { preventClose: true });
    }
    await writable.close();
  } catch (error) {
    if (!writable.locked) await writable.abort(error);
    throw error;
  }
}

export default {
  async fetch(request, { ASSETS }, context) {
    const { pathname, origin } = new URL(request.url);
    if (pathname.startsWith(partsDirectory)) return new Response(null, { status: 404 });
    if (pathname !== downloadPath) return ASSETS.fetch(request);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const manifest = await ASSETS.fetch(new Request(new URL(partsDirectory + 'manifest.json', origin)));
    if (!manifest.ok) return unavailable();
    const { size, count } = await manifest.json();
    if (!Number.isSafeInteger(size) || size <= 0 ||
        !Number.isInteger(count) || count < 1 || count > 30) return unavailable();

    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': "attachment; filename=KnolCam.exe; filename*=UTF-8''" + encodeURIComponent('놀캠.exe'),
      'Content-Length': String(size),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    };
    if (request.method === 'HEAD') return new Response(null, { headers });

    const { readable, writable } = new FixedLengthStream(size);
    context.waitUntil(sendParts(ASSETS, origin, writable, count));
    return new Response(readable, { headers });
  },
};
