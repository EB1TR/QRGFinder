const web888 = (() => {
  let receiver = selectedReceiver();
  let integrated = location.hash === '#web888-sdr' && window.parent !== window;
  let peer = integrated ? window.parent.frames[0] : null;
  let channel;
  function send(data) {
    if (!peer || peer.closed) return;
    if (integrated) peer.postMessage(data, receiver);
    else channel?.postMessage(data);
  }
  let connected = false, enabled = false, lastHz, timeout, bridgeReady = false;
  let requestedHz, previousDialHz;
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
      if (peer && !peer.closed) {
        bridgeReady = false;
        peer.location.reload();
        follow(true);
      }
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
        if (!bridgeReady) {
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
      send({type:'qrg-follow', enabled:on});
    }
    const view = document.getElementById('radioView');
    view.value = preferences.read('radioView') === 'window' ? 'window' : 'integrated';
    document.getElementById('radioOptions').onclick = () => dialog.showModal();
    let closeCheck;
    document.getElementById('radioViewForm').onsubmit = event => {
      event.preventDefault();
      if (view.value === 'integrated') {
        preferences.save('radioView', 'integrated');
        if (!integrated && peer && !peer.closed) peer.close();
        window.top.location.href = new URL('sdr/', location.href).href;
        return;
      }
      if (!integrated && peer && !peer.closed) {
        peer.focus();
        if (!enabled) follow(true);
        dialog.close();
        return;
      }
      if (typeof BroadcastChannel !== 'function') {
        notice.textContent = 'Este navegador no admite el enlace entre ventanas. Utiliza Lado a lado.';
        return;
      }
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
      const popup = window.open(new URL('sdr/window.html?v=2#' + id, location.href).href,
        '_blank', 'popup=yes,width=1100,height=850,resizable=yes');
      if (!popup || popup.closed) {
        notice.textContent = 'Permite las ventanas emergentes para QRGFinder y vuelve a pulsar Abrir.';
        return;
      }
      if (integrated) {
        // Mantener vivo el panel que abrió la ventana y liberar la sesión de radio anterior.
        const host = window.parent;
        host.document.querySelector('iframe').remove();
        host.document.body.style.gridTemplateColumns = '1fr';
        host.history.replaceState(null, '', new URL('.', location.href).href);
        integrated = false;
      }
      channel?.close();
      channel = new BroadcastChannel('qrg-' + id);
      channel.onmessage = ({data}) => receive(data);
      peer = popup;
      preferences.save('radioView', 'window');
      dialog.close();
      bridgeReady = false;
      follow(true);
      clearInterval(closeCheck);
      closeCheck = setInterval(() => {
        if (!popup.closed) return;
        clearInterval(closeCheck);
        if (peer !== popup) return;
        channel.close();
        channel = null;
        peer = null;
        enabled = false;
        clearTimeout(timeout);
        status('Web-888', false);
      }, 750);
    };
    button.onclick = () => {
      if (!peer || peer.closed || enabled && !connected) dialog.showModal();
      else follow(!enabled);
    };
    window.addEventListener('message', event => {
      if (integrated && event.source === peer && event.origin === receiver) receive(event.data);
    });
    function receive(data) {
      if (!enabled || !peer || peer.closed) return;
      const {type, hz, mode} = data || {};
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
      const newFrequency = previousDialHz !== undefined && currentHz !== previousDialHz;
      previousDialHz = currentHz;
      requestedHz = undefined;
      lastHz = currentHz;
      highlightRows();
      if (dialChanged) {
        document.getElementById('freqInput').value = String(currentHz / 1000);
        searchCatalog();
      } else if (newFrequency) restoreDismissed();
    }
    if (peer && !peer.closed) follow(true);
  }
  function tune(khz) {
    if (!connected || !peer || peer.closed || !Number.isFinite(khz)) return;
    requestedHz = Math.round(khz * 1000);
    send({type:'qrg-tune', khz});
  }
  return {init, tune, highlightRows};
})();
