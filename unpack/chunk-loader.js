
// Reassemble Unity assets in the page; no service worker is required.
window.prepareUnpackingChunks = async function (onProgress = () => {}) {
  const manifest = {"Build/build.data.unityweb":{"size":37261030,"chunkSize":19000000,"sha256":"dc295b52b07c93e3cf4080349dabcea77659e56bbc4a08170ab1f53585ee8dae","parts":["Build/build.data.unityweb.part001","Build/build.data.unityweb.part002"]},"Build/build.wasm.code.unityweb":{"size":34499079,"chunkSize":19000000,"sha256":"288bd72688a648ab5066408ba6053bc25004e72d795ec447eb5eb4065ead4f02","parts":["Build/build.wasm.code.unityweb.part001","Build/build.wasm.code.unityweb.part002"]}};
  const assets = new Map();
  const nativeFetch = window.fetch.bind(window);
  const absolute = value => new URL(value, document.baseURI).href;
  const total = Object.values(manifest).reduce((sum, asset) => sum + asset.size, 0);
  let loaded = 0;
  try {
    for (const [name, asset] of Object.entries(manifest)) {
      const parts = [];
      for (let index = 0; index < asset.parts.length; index++) {
        const part = asset.parts[index];
        const expected = Math.min(asset.chunkSize, asset.size - index * asset.chunkSize);
        let response, bytes;
        try {
          response = await nativeFetch(absolute(part));
          if (!response.ok) throw new Error('HTTP ' + response.status);
          bytes = await response.arrayBuffer();
        } catch (error) { throw new Error(part + ': ' + (error.message || String(error))); }
        if (bytes.byteLength !== expected) throw new Error(part + ': received ' + bytes.byteLength + ' bytes; expected ' + expected);
        parts.push(bytes);
        loaded += bytes.byteLength;
        onProgress(loaded / total);
      }
      const type = name.includes('.wasm.') ? 'application/wasm' : 'application/octet-stream';
      const blob = new Blob(parts, {type});
      if (blob.size !== asset.size) throw new Error(name + ': reconstructed size mismatch');
      assets.set(absolute(name), URL.createObjectURL(blob));
    }
    // Keep Unity's original .unityweb URLs so its existing format detection works.
    const nativeOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      return nativeOpen.call(this, method, assets.get(absolute(String(url))) || url, ...rest);
    };
    window.fetch = function (input, init) {
      const url = input instanceof Request ? input.url : String(input);
      const mapped = assets.get(absolute(url));
      return nativeFetch(mapped ? input instanceof Request ? new Request(mapped, input) : mapped : input, init);
    };
    window.addEventListener('pagehide', event => {
      if (!event.persisted) for (const url of assets.values()) URL.revokeObjectURL(url);
    });
  } catch (error) {
    for (const url of assets.values()) URL.revokeObjectURL(url);
    throw error;
  }
};
