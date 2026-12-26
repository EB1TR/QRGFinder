const web888 = (() => {
  let receiver = selectedReceiver();
  const integrated = location.hash === '#web888-sdr' && window.parent !== window;
  const peer = integrated ? window.parent.frames[0] : null;
  let connected = false, enabled = false, lastHz, timeout, bridgeReady = false;
  let requestedHz;
  function highlightRows() {
    for (const row of document.getElementById('resultsBody').rows) {
      row.classList.toggle('tuned', connected && Number(row.dataset.hz) === lastHz);
    }
  }
  function init() {
    const button = document.getElementById('radioLink');
    const dialog = document.getElementById('radioHelp');
    const snippet = document.getElementById('bridgeSnippet');
    if (snippet) {
      const src = new URL('web888-bridge.js', location.href);
      snippet.value = `<script>if(window!==top&&parent===top&&document.referrer==='${src.origin}/'){const s=document.createElement('script');s.src='${src.href}';document.head.appendChild(s)}</script>`;
    }
    const address = document.getElementById('receiverAddress');
    const notice = document.getElementById('receiverNotice');
    address.value = preferences.read('receiver') ? receiver : '';
    address.placeholder = defaultReceiver();
    document.getElementById('receiverForm').onsubmit = event => {
      event.preventDefault();
      let next;
      try {
        next = address.value.trim() ? receiverOrigin(address.value.trim()) : '';
      } catch {
        notice.textContent = 'Indica la IP o URL del receptor sin ruta ni credenciales.';
        return;
      }
      preferences.save('receiver', next);
      if (preferences.read('receiver') !== next) {
        notice.textContent = 'El navegador no pudo guardar la dirección. Comprueba el almacenamiento local.';
        return;
      }
      if (integrated) {
        window.parent.location.reload();
        return;
      }
      receiver = selectedReceiver();
      address.value = next;
      notice.textContent = 'Receptor activo · ' + receiver;
    };
    function status(text, linked) {
      connected = linked;
      if (!linked && lastHz !== undefined) {
        requestedHz = lastHz = undefined;
        highlightRows();
      }
      if (!linked) button.title = 'Enlazar o reanudar el Web-888';
      button.textContent = text;
      button.setAttribute('aria-pressed', String(linked));
    }
    function watch() {
      clearTimeout(timeout);
      timeout = setTimeout(() => {
        if (integrated && !bridgeReady) {
          status('Web-888\nSin enlace', false);
          button.title = 'El receptor no ha respondido. Pulsa para revisar la dirección y el código de Webpage.';
        } else {
          status('Web-888\nSin frecuencia', false);
          button.title = 'No se reciben datos del dial. Comprueba que el receptor está en marcha.';
        }
      }, 12000);
    }
    function follow(on) {
      enabled = on;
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
      if (type === 'qrg-ready') {
        bridgeReady = true;
        return follow(true);
      }
      if (type !== 'qrg-frequency' || !Number.isFinite(hz) || hz <= 0) return;
      bridgeReady = true;
      watch();
      const label = typeof mode === 'string' && mode ? mode.toUpperCase() : '—';
      const freq = (hz / 1000).toFixed(3).replace(/(\.\d)0{2}$/, '$1').replace(/(\.\d{2})0$/, '$1');
      status(`Sincronizado Web-888\n${freq} kHz · ${label}`, true);
      button.title = 'Pausar el enlace con Web-888';
      const currentHz = Math.round(hz);
      if (lastHz === currentHz) return;
      // El primer informe y la confirmación de una fila solo actualizan el resaltado.
      const dialChanged = lastHz !== undefined && currentHz !== requestedHz;
      requestedHz = undefined;
      lastHz = currentHz;
      highlightRows();
      if (dialChanged) {
        document.getElementById('freqInput').value = String(currentHz / 1000);
        searchCatalog();
      }
    });
    follow(true);
  }
  function tune(khz) {
    if (!connected || !peer || peer.closed || !Number.isFinite(khz)) return;
    requestedHz = Math.round(khz * 1000);
    peer.postMessage({type:'qrg-tune', khz}, receiver);
  }
  return {init, tune, highlightRows};
})();
