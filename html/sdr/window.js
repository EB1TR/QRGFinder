// El receptor ve los mismos dos paneles que en /sdr/, incluso con el puente anterior.
(() => {
  const id = location.hash.slice(1);
  if (window !== window.top || !/^[0-9a-f]{32}$/.test(id)) {
    document.body.textContent = 'Abre esta ventana desde el botón Web-888 de QRGFinder.';
    return;
  }
  const [radio, relay] = document.querySelectorAll('iframe');
  relay.onload = () => { radio.src = selectedReceiver() + '/'; };
  relay.src = 'relay.html#' + id;
})();
