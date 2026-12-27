function connectRadio(peer, origin, radio) {
  window.qrgStopLink?.();
  let active = false, previous, previousMode, ticks = 0;
  function stop() {
    clearInterval(timer);
    window.removeEventListener('message', receive);
  }
  function report() {
    if (peer.closed) return stop();
    if (!active) return;
    if (typeof radio.ext_get_freq !== "function") return;
    const hz = radio.ext_get_freq() + Math.round((radio.kiwi?.freq_offset_kHz || 0) * 1000);
    if (!Number.isFinite(hz) || hz <= 0) return;
    const mode = radio.ext_get_mode?.() || '';
    if (previous !== hz || previousMode !== mode || ++ticks >= 8) {
      previousMode = mode;
      peer.postMessage({type:'qrg-frequency', hz, mode}, origin);
      previous = hz;
      ticks = 0;
    }
  }
  function receive(event) {
    if (event.source !== peer || event.origin !== origin) return;
    const data = event.data;
    if (data?.type === 'qrg-follow') {
      active = data.enabled === true;
      previous = undefined;
      report();
    } else if (active && typeof radio.ext_tune === 'function' && radio.ext_zoom && data?.type === 'qrg-tune' && Number.isFinite(data.khz)) {
      const khz = data.khz - (radio.kiwi?.freq_offset_kHz || 0);
      if (khz > 0 && khz <= 62000) {
        radio.ext_tune(khz, radio.ext_get_mode(), radio.ext_zoom.CUR);
        previous = undefined;
      }
    }
  }
  const timer = setInterval(report, 250);
  window.addEventListener('message', receive);
  window.qrgStopLink = stop;
  // Si el favorito reutilizó una pestaña abierta, no habrá otro DOMContentLoaded.
  peer.postMessage({type:'qrg-ready'}, origin);
}

// En el receptor, aceptar solo el panel vecino de la página de confianza.
(() => {
  const script = document.currentScript;
  if (!script || window === window.top || window.parent !== window.top) return;
  const origin = new URL(script.src).origin;
  if (origin === location.origin || !document.referrer ||
      new URL(document.referrer).origin !== origin) return;
  const panels = window.parent.frames;
  if (panels[0] !== window) return;
  if (panels.length === 2) connectRadio(panels[1], origin, window);
  else if (panels.length === 1) connectRadio(window.parent, origin, window);
})();
