function receiverOrigin(value) {
  const url = new URL(value.includes('://') ? value : 'http://' + value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.pathname !== '/' || url.search || url.hash || url.origin === location.origin)
    throw new Error('Dirección inválida');
  return url.origin;
}

function defaultReceiver() {
  for (const value of [window.web888URL, window.qrgConfig?.receiver]) {
    if (!value) continue;
    try { return receiverOrigin(value); } catch { /* Probar el siguiente valor. */ }
  }
  return 'http://web888.local';
}

function selectedReceiver() {
  const saved = preferences.read('receiver');
  if (saved) {
    try { return receiverOrigin(saved); } catch { /* Ignorar preferencias inválidas. */ }
  }
  return defaultReceiver();
}
