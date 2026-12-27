(() => {
  const id = location.hash.slice(1);
  if (window === window.top || window.parent !== window.top ||
      window.parent.frames[1] !== window || !/^[0-9a-f]{32}$/.test(id)) return;
  const radio = window.parent.frames[0];
  const receiver = selectedReceiver();
  const channel = new BroadcastChannel('qrg-' + id);
  window.addEventListener('message', ({source,origin,data}) => {
    if (source !== radio || origin !== receiver) return;
    if (data?.type === 'qrg-ready' || data?.type === 'qrg-frequency') channel.postMessage(data);
  });
  channel.onmessage = ({data}) => {
    if (data?.type === 'qrg-follow' || data?.type === 'qrg-tune') radio.postMessage(data, receiver);
  };
})();
