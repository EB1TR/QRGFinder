// Se ejecuta en la pestaña del receptor al pulsar el favorito de Safari.
// Debe ser autocontenida porque el favorito incluye esta función como texto.
function linkReceiver(url, receiver, connectRadio) {
  if (location.origin !== receiver || typeof window.ext_get_freq !== 'function') {
    alert('Abre primero el Web-888 en ' + receiver);
    return;
  }
  const origin = new URL(url).origin;
  const peer = window.open(url, 'QRGFinder888');
  if (!peer) {
    alert('Permite que el Web-888 abra la ventana de QRGFinder.');
    return;
  }
  connectRadio(peer, origin, window);
}

// Este código se ejecuta en la nueva ventana y sobrevive al cierre de la pestaña inicial.
function startDesk(url, receiver, connectRadio) {
  document.title = 'Web-888 · QRGFinder';
  document.body.style.cssText = 'margin:0;display:grid;grid-template-columns:1fr 1fr;height:100vh;background:#282a36;overflow:hidden';
  function panel(title, src) {
    const frame = document.createElement('iframe');
    frame.title = title;
    frame.style.cssText = 'width:100%;height:100%;border:0;min-width:0';
    frame.allow = 'autoplay; fullscreen';
    frame.src = src;
    document.body.append(frame);
    return frame.contentWindow;
  }
  const radio = panel('Web-888', receiver + '/');
  const finder = panel('QRGFinder', url);
  connectRadio(finder, new URL(url).origin, radio);
}

function openDesk(url, receiver, startDesk, connectRadio) {
  if (location.origin !== receiver) {
    alert('Usa este favorito en ' + receiver);
    return;
  }
  const {availWidth, availHeight, availLeft = 0, availTop = 0} = window.screen;
  const features = ['popup=yes', 'resizable=yes', 'left=' + availLeft, 'top=' + availTop,
    'width=' + availWidth, 'height=' + availHeight].join(',');
  const desk = window.open('', 'QRGFinder888Desk', features);
  if (!desk) {
    alert('Permite las ventanas emergentes del Web-888 en Safari.');
    return;
  }
  desk.focus();
  if (desk.document.querySelector('iframe')) return;
  const script = desk.document.createElement('script');
  script.textContent = '(' + startDesk.toString() + ')(' + JSON.stringify(url) + ',' +
    JSON.stringify(receiver) + ',' + connectRadio.toString() + ')';
  desk.document.body.append(script);
}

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
    } else if (active && data?.type === 'qrg-tune' && Number.isFinite(data.khz)) {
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

const web888 = (() => {
  function receiverOrigin(value) {
    const url = new URL(value.includes('://') ? value : 'http://' + value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== '/' || url.search || url.hash) throw new Error('Dirección inválida');
    return url.origin;
  }
  let receiver;
  try {
    receiver = receiverOrigin(preferences.read('receiver') || window.qrgConfig?.receiver || 'http://web888.local');
  } catch {
    receiver = 'http://web888.local';
  }
  const peer = location.hash === '#web888-desk' && window.parent !== window
    ? window.parent : location.hash === '#web888' ? window.opener : null;
  let connected = false, enabled = false, lastHz, timeout;
  function init() {
    const button = document.getElementById('radioLink');
    const dialog = document.getElementById('radioHelp');
    const bookmark = document.getElementById('radioBookmark');
    const url = location.origin + location.pathname + '#web888';
    function makeBookmark(anchor, launcher, target, helpers) {
      const args = [JSON.stringify(target), JSON.stringify(receiver), ...helpers.map(fn => fn.toString())];
      const script = '(' + launcher.toString() + ')(' + args.join(',') + ')';
      anchor.href = 'javascript:' + encodeURIComponent(script);
      anchor.onclick = e => e.preventDefault();
    }
    const address = document.getElementById('receiverAddress');
    const notice = document.getElementById('receiverNotice');
    function updateBookmark() {
      address.value = receiver;
      makeBookmark(document.getElementById('deskBookmark'), openDesk, url + '-desk', [startDesk, connectRadio]);
      makeBookmark(bookmark, linkReceiver, url, [connectRadio]);
      document.getElementById('receiverUrl').href = receiver;
    }
    updateBookmark();
    document.getElementById('receiverForm').onsubmit = event => {
      event.preventDefault();
      let next;
      try {
        next = receiverOrigin(address.value.trim());
      } catch {
        notice.textContent = 'Indica la IP o URL del receptor sin ruta ni credenciales.';
        return;
      }
      preferences.save('receiver', next);
      if (preferences.read('receiver') !== next) {
        notice.textContent = 'Safari no pudo guardar la dirección. Comprueba el almacenamiento local.';
        return;
      }
      receiver = next;
      updateBookmark();
      notice.textContent = 'Dirección guardada. Sustituye el favorito anterior por el enlace de abajo.';
      if (peer && !peer.closed) follow(true);
    };
    function status(text, linked) {
      connected = linked;
      if (!linked) button.title = 'Enlazar o reanudar el Web-888';
      button.textContent = text;
      button.setAttribute('aria-pressed', String(linked));
    }
    function watch() {
      clearTimeout(timeout);
      timeout = setTimeout(() => status('SDR sin señal', false), 12000);
    }
    function follow(on) {
      enabled = on;
      lastHz = undefined;
      clearTimeout(timeout);
      status(on ? 'Enlazando…' : 'SDR pausado', false);
      if (on) watch();
      if (peer && !peer.closed) peer.postMessage({type:'qrg-follow', enabled:on}, receiver);
    }
    button.onclick = () => {
      if (!peer || peer.closed || enabled && !connected) dialog.showModal();
      else follow(!enabled);
    };
    if (!peer || peer.closed) return;
    window.addEventListener('message', event => {
      if (!enabled || event.source !== peer || event.origin !== receiver) return;
      const {type, hz, mode} = event.data || {};
      if (type === 'qrg-ready') return follow(true);
      if (type !== 'qrg-frequency' || !Number.isFinite(hz) || hz <= 0) return;
      watch();
      const label = typeof mode === 'string' && mode ? mode.toUpperCase() : '—';
      const freq = (hz / 1000).toFixed(3).replace(/(\.\d)0{2}$/, '$1').replace(/(\.\d{2})0$/, '$1');
      status(`Sincronizado Web-888\n${freq} kHz · ${label}`, true);
      button.title = mode ? 'Pausar el enlace con Web-888' : 'Actualiza el favorito para recibir el modo';
      if (lastHz === hz) return;
      lastHz = hz;
      document.getElementById('freqInput').value = String(hz / 1000);
      searchCatalog();
    });
    follow(true);
  }
  function tune(khz) {
    if (connected && peer && !peer.closed) peer.postMessage({type:'qrg-tune', khz}, receiver);
  }
  return {init, tune};
})();
