window.prepareUnpackingChunks = async function () {
  if (!('serviceWorker' in navigator)) throw new Error('Chunk loading requires HTTPS or localhost and service worker support.');
  const script = new URL('chunk-sw.js', location.href).href;
  await navigator.serviceWorker.register(script, {scope: './', updateViaCache: 'none'});
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { cleanup(); reject(new Error('The chunk loader did not activate. Reload the page and try again.')); }, 30000);
    function cleanup() { clearTimeout(timer); navigator.serviceWorker.removeEventListener('controllerchange', check); }
    function check() {
      if (navigator.serviceWorker.controller?.scriptURL === script) { cleanup(); resolve(); }
    }
    navigator.serviceWorker.addEventListener('controllerchange', check);
    check();
  });
};
