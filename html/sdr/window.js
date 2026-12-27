// Cada extremo solo acepta mensajes de la ventana y el origen esperados.
(() => {
  const finder = window.opener;
  const frame = document.querySelector('iframe');
  if (window !== window.top || !finder || finder.closed) {
    document.body.textContent = 'Abre esta ventana desde el botón Web-888 de QRGFinder.';
    return;
  }
  const receiver = selectedReceiver();
  window.addEventListener('message', ({source,origin,data}) => {
    if (source === finder && origin === location.origin &&
        ['qrg-follow','qrg-tune'].includes(data?.type)) {
      frame.contentWindow.postMessage(data, receiver);
    } else if (source === frame.contentWindow && origin === receiver && !finder.closed &&
               ['qrg-ready','qrg-frequency'].includes(data?.type)) {
      finder.postMessage(data, location.origin);
    }
  });
  frame.src = receiver + '/';
})();
