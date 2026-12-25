const vm = require('node:vm');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const rx = 'http://web888.local', app = 'http://localhost:8000';
const bridge = fs.readFileSync('html/web888-bridge.js','utf8');
const code = bridge + fs.readFileSync('html/web888.js','utf8');
let mode = 'sam';
let fromReceiver, fromApp, tick, tuned, hz = 13570000, searches = 0;
let saved;
const fields = {bridgeSnippet:{},deskBookmark:{},receiverForm:{},receiverAddress:{},receiverNotice:{},radioLink:{setAttribute(){}},radioBookmark:{},receiverUrl:{},freqInput:{}};
const peer = {postMessage(data, origin) {
  assert.equal(origin, app);
  fromReceiver?.({source:radio, origin:rx, data});
}};
const radio = {postMessage(data, origin) {
  assert.equal(origin, rx);
  fromApp({source:peer, origin:app, data});
}};
const client = vm.createContext({
  location:{origin:app,href:app+'/',pathname:'/',hash:'#web888'},
  document:{getElementById:id=>fields[id]},
  preferences:{read:()=>saved,save:(_,v)=>saved=v},
  URL,window:{opener:radio, addEventListener:(_,cb)=>fromReceiver=cb},
  searchCatalog(){searches++},clearTimeout(){},setTimeout(){}
});

const receiver = vm.createContext({
  document:{},location:{origin:rx},URL,setInterval(cb){tick=cb},clearInterval(){},
  window:{open(){return peer},removeEventListener(){},addEventListener:(_,cb)=>fromApp=cb,
    ext_get_freq:()=>hz,ext_get_mode:()=>mode,ext_zoom:{CUR:4},
    ext_tune(...args){tuned=args}}
});
vm.runInContext(code, client);
vm.runInContext(code+';linkReceiver("http://localhost:8000/#web888","http://web888.local",connectRadio)',receiver);
vm.runInContext('web888.init()',client);
assert.equal(fields.freqInput.value,'13570');
new vm.Script(decodeURIComponent(fields.radioBookmark.href.slice('javascript:'.length)));
assert.equal(fields.radioLink.textContent, 'Sincronizado Web-888\n13570.0 kHz · SAM');
mode='usb'; tick();
assert.equal(fields.radioLink.textContent, 'Sincronizado Web-888\n13570.0 kHz · USB');
assert.equal(searches,1);
mode='sam'; hz=15420000; tick();tick();
assert.equal(fields.freqInput.value,'15420');
assert.equal(searches,2);
fromApp({source:{}, origin:app, data:{type:'qrg-tune',khz:3000}});
assert.equal(tuned,undefined);
vm.runInContext('web888.tune(6100.5)',client);
assert.deepEqual(tuned,[6100.5,'sam',4]);
fields.radioLink.onclick();hz=5000000;tick();
vm.runInContext('web888.tune(7100)',client);
assert.equal(searches,2);
assert.equal(tuned[0],6100.5);
fields.radioLink.onclick();
assert.equal(fields.freqInput.value,'5000');
assert.equal(fields.radioLink.textContent, 'Sincronizado Web-888\n5000.0 kHz · SAM');
hz=7200000;
vm.runInContext(decodeURIComponent(fields.radioBookmark.href.slice('javascript:'.length)),receiver);
assert.equal(fields.radioLink.textContent, 'Sincronizado Web-888\n7200.0 kHz · SAM');
fields.receiverAddress.value = 'javascript:alert(1)';
fields.receiverForm.onsubmit({preventDefault(){}});
assert.equal(saved, undefined);
const originalDesk = fields.deskBookmark.href;
radio.closed = true;
fields.receiverAddress.value = '192.0.2.10:8073';
fields.receiverForm.onsubmit({preventDefault(){}});
assert.equal(saved, 'http://192.0.2.10:8073');
assert.ok(decodeURIComponent(fields.radioBookmark.href).includes(saved));
console.log('Web-888 simulado OK');

// Ejecutar el favorito combinado en dos contextos distintos, como en una ventana nueva.
const frames = [], messages = [];
let deskListener, poll;
const deskDocument = {
  querySelector:()=>frames[0], createElement:tag=>({tag,style:{}}),
  body:{style:{}, append(node){
    if(node.tag==='script') return vm.runInContext(node.textContent,desk);
    node.contentWindow = frames.length ? {postMessage:(data,target)=>messages.push([data.hz,target])} : {};
    frames.push(node);
  }}
};
const desk = vm.createContext({document:deskDocument,URL,setInterval(fn){poll=fn},
  window:{addEventListener:(_,fn)=>deskListener=fn}});
receiver.window.screen={availWidth:2560,availHeight:1400};
receiver.window.open=(url,name,features)=>{
  assert.match(features,/width=2560,height=1400/);
  return {document:deskDocument,focus(){}};
};
const dual=decodeURIComponent(originalDesk.slice('javascript:'.length));
vm.runInContext(dual,receiver);
assert.deepEqual(frames.map(f=>f.src),[rx+'/',app+'/#web888-desk']);
const send=data=>deskListener({source:frames[1].contentWindow,origin:app,data});
send({type:'qrg-follow',enabled:true});
assert.deepEqual(messages.splice(0),[[undefined,app]]);
Object.assign(frames[0].contentWindow,receiver.window);
poll();
assert.deepEqual(messages,[[7200000,app]]);
send({type:'qrg-tune',khz:13570});
assert.deepEqual(tuned,[13570,'sam',4]);
vm.runInContext(dual,receiver);
assert.equal(frames.length,2);
console.log('Ventana conjunta simulada OK');

// Simular los dos paneles de /sdr/ sin abrir una sesión del receptor real.
const loader = fields.bridgeSnippet.value.slice(8, -9);
const parent = {frames:[]};
let src, sendToFinder, sendToRadio, sample, dial, expire;
const receiverWindow = {
  top:parent, parent, ext_get_freq:()=>7100500, ext_get_mode:()=>'lsb',
  ext_zoom:{CUR:4}, ext_tune:(...args)=>dial=args,
  addEventListener:(_,fn)=>sendToRadio=fn,
  postMessage(data, origin) {
    assert.equal(origin, rx);
    sendToRadio?.({source:finderWindow,origin:app,data});
  }
};
const finderWindow = {
  top:parent, parent, addEventListener:(_,fn)=>sendToFinder=fn,
  postMessage(data, origin) {
    assert.equal(origin, app);
    sendToFinder?.({source:receiverWindow,origin:rx,data});
  }
};
parent.frames.push(receiverWindow,finderWindow);
const doc = {referrer:app+'/',createElement:()=>({}),head:{appendChild:s=>src=s.src}};
vm.runInNewContext(loader,{window:parent,top:parent,parent,document:doc});
assert.equal(src,undefined);
vm.runInNewContext(loader,{window:receiverWindow,top:parent,parent,document:doc});
assert.equal(src,app+'/web888-bridge.js');
doc.currentScript = {src};
const radioContext = {URL,document:doc,window:receiverWindow,location:{origin:rx},
  setInterval(fn){sample=fn},clearInterval(){}};
vm.runInNewContext(bridge,{...radioContext,document:{...doc,referrer:'http://example.org/'}});
assert.equal(sample,undefined);
vm.runInNewContext(code+';web888.init()',{
  URL,window:finderWindow,location:{origin:app,pathname:'/',href:app+'/',hash:'#web888-sdr'},
  preferences:{read:()=>rx},document:{getElementById:id=>fields[id]},
  searchCatalog(){},setTimeout(fn){expire=fn},clearTimeout(){}
});
expire();
assert.equal(fields.radioLink.textContent,'Web-888\nSin enlace');
vm.runInNewContext(bridge,radioContext);
assert.equal(fields.radioLink.textContent,'Sincronizado Web-888\n7100.5 kHz · LSB');
sendToRadio({source:finderWindow,origin:'http://example.org',data:{type:'qrg-tune',khz:8000}});
assert.equal(dial,undefined);
sendToRadio({source:finderWindow,origin:app,data:{type:'qrg-tune',khz:6055}});
assert.deepEqual(dial,[6055,'lsb',4]);
console.log('Vista /sdr/ simulada OK');
