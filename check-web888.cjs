const vm = require('node:vm');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const rx = 'http://web888.local', app = 'http://localhost:8000';
const code = fs.readFileSync('html/web888.js','utf8');
let mode = 'sam';
let fromReceiver, fromApp, tick, tuned, hz = 13570000, searches = 0;
const fields = {radioLink:{setAttribute(){}},radioBookmark:{},receiverUrl:{},freqInput:{}};
const peer = {postMessage(data, origin) {
  assert.equal(origin, app);
  fromReceiver({source:radio, origin:rx, data});
}};
const radio = {postMessage(data, origin) {
  assert.equal(origin, rx);
  fromApp({source:peer, origin:app, data});
}};
const client = vm.createContext({
  location:{origin:app,pathname:'/',hash:'#web888'},
  document:{getElementById:id=>fields[id]},
  URL,window:{opener:radio, addEventListener:(_,cb)=>fromReceiver=cb},
  searchCatalog(){searches++},clearTimeout(){},setTimeout(){}
});

const receiver = vm.createContext({
  location:{origin:rx},URL,setInterval(cb){tick=cb},clearInterval(){},
  window:{open(){return peer},addEventListener:(_,cb)=>fromApp=cb,
    ext_get_freq:()=>hz,ext_get_mode:()=>mode,ext_zoom:{CUR:4},
    ext_tune(...args){tuned=args}}
});
vm.runInContext(code, client);
vm.runInContext(code+';linkReceiver("http://localhost:8000/#web888","http://web888.local",connectRadio)',receiver);
vm.runInContext('web888.init()',client);
assert.equal(fields.freqInput.value,'13570');
new vm.Script(decodeURIComponent(fields.radioBookmark.href.slice('javascript:'.length)));
assert.equal(fields.radioLink.textContent, 'Enlazado · SAM\n13570.0 kHz');
mode='usb'; tick();
assert.equal(fields.radioLink.textContent, 'Enlazado · USB\n13570.0 kHz');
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
console.log('Web-888 simulado OK');
