/* Reconstruct original asset URLs, including HTTP byte ranges. */
importScripts('./chunk-manifest.js');
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
const base = new URL('./', self.location.href);
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return;
  const key = decodeURIComponent(url.pathname.slice(base.pathname.length));
  const asset = self.UNPACKING_CHUNKS[key];
  if (asset && ['GET', 'HEAD'].includes(event.request.method)) {
    event.respondWith(serveChunks(event.request, asset, key));
  }
});
async function serveChunks(request, asset, key) {
  let start = 0, end = asset.size - 1, status = 200;
  const range = request.headers.get('Range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match || (!match[1] && !match[2])) return invalidRange(asset.size);
    if (!match[1]) start = Math.max(0, asset.size - Number(match[2]));
    else {
      start = Number(match[1]);
      if (match[2]) end = Math.min(end, Number(match[2]));
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= asset.size) return invalidRange(asset.size);
    status = 206;
  }
  const headers = {
    'Content-Type': (key.endsWith('.wasm') || key.endsWith('.wasm.code.unityweb')) ? 'application/wasm' : 'application/octet-stream',
    'Content-Length': String(end - start + 1),
    'Accept-Ranges': 'bytes',
    'ETag': '"' + asset.sha256 + '"',
    'Cross-Origin-Resource-Policy': 'same-origin'
  };
  if (status === 206) headers['Content-Range'] = `bytes ${start}-${end}/${asset.size}`;
  if (request.method === 'HEAD') return new Response(null, {status, headers});
  let position = start;
  const abort = new AbortController();
  const body = new ReadableStream({
    async pull(controller) {
      try {
        const index = Math.floor(position / asset.chunkSize);
        const offset = index * asset.chunkSize;
        const expected = Math.min(asset.chunkSize, asset.size - offset);
        const response = await fetch(new URL(asset.parts[index], base), {signal: abort.signal});
        if (!response.ok) throw new Error(`Missing chunk ${asset.parts[index]}: HTTP ${response.status}`);
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes.length !== expected) throw new Error(`Incorrect chunk size: ${asset.parts[index]}`);
        const stop = Math.min(end + 1, offset + bytes.length);
        controller.enqueue(bytes.subarray(position - offset, stop - offset));
        position = stop;
        if (position > end) controller.close();
      } catch (error) { controller.error(error); }
    },
    cancel() { abort.abort(); }
  }, {highWaterMark: 0});
  return new Response(body, {status, headers});
}
function invalidRange(size) {
  return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${size}`}});
}
