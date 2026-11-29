const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const manifest = JSON.parse(fs.readFileSync('chunk-manifest.json'));
const context = vm.createContext({
  self: {UNPACKING_CHUNKS: manifest, location: {href: 'https://test.invalid/game/chunk-sw.js'}, addEventListener() {}},
  importScripts() {}, URL, Response, ReadableStream, Uint8Array, AbortController,
  fetch: async url => new Response(fs.readFileSync(decodeURIComponent(new URL(url).pathname.slice('/game/'.length))))
});
vm.runInContext(fs.readFileSync('chunk-sw.js', 'utf8'), context);
(async () => {
  for (const [key, asset] of Object.entries(manifest)) {
    const call = (range, method = 'GET') => context.serveChunks(new Request('https://test.invalid/game/' + key, {method, headers: range ? {Range: range} : {}}), asset, key);
    const response = await call();
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length, asset.size);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), asset.sha256);
    for (const part of asset.parts) assert.ok(fs.statSync(part).size <= 19000000);
    for (const [range, start, end] of [
      ['bytes=18999990-19000010', 18999990, 19000011],
      ['bytes=-17', asset.size - 17, asset.size],
      ['bytes=19000000-', 19000000, asset.size],
      ['bytes=0-0', 0, 1]
    ]) {
      const result = await call(range);
      assert.equal(result.status, 206);
      assert.deepEqual(Buffer.from(await result.arrayBuffer()), bytes.subarray(start, end));
    }
    assert.equal((await call('bytes=' + asset.size + '-')).status, 416);
    const head = await call(null, 'HEAD');
    assert.equal(head.headers.get('Content-Length'), String(asset.size));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
    console.log('PASS full reconstruction, hash, ranges, HEAD and chunk limits:', key);
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
