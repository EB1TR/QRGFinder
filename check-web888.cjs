const vm = require('node:vm');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const rx = 'http://192.0.2.10:8073', app = 'http://localhost:8000';
const bridge = fs.readFileSync('html/web888-bridge.js','utf8');
const html = fs.readFileSync('html/index.html','utf8');
const resetFields = html.slice(html.indexOf('function resetSearchFields'), html.indexOf('function clearFilters'));
const code = resetFields + fs.readFileSync('html/receiver.js','utf8') + fs.readFileSync('html/web888.js','utf8');
const fields = {radioView:{},radioViewForm:{},radioOptions:{},radioHelp:{showModal(){},close(){}},bridgeSnippet:{},receiverForm:{},receiverAddress:{},receiverNotice:{},
  radioLink:{setAttribute(){}},freqInput:{}};
function row(hz) {
  return {dataset:{hz:String(hz)},classList:{toggle(name,on){assert.equal(name,'tuned');this.on=on;}}};
}
const filters = ['stationInput','langInput','powerInput','ituInput','targetInput',
  'daysInput','locationInput','remarksInput','timeInput','distanceInput'];
for (const id of filters) fields[id]={value:'anterior'};
fields.freqTolInput={value:'0.5'};
fields.freqInput.value = '>5900, <7200';
fields.resultsBody = {rows:[row(7100500),row(7100500),row(7100501),row(6055000)]};
const highlights = () => fields.resultsBody.rows.map(r=>r.classList.on);
let saved;
const standalone = vm.createContext({
  URL,window:{addEventListener(){},web888URL:rx,qrgConfig:{receiver:'http://web888.local'}},
  location:{origin:app,pathname:'/',href:app+'/',hash:''},
  document:{getElementById:id=>fields[id]},
  preferences:{read:()=>saved,save:(_,value)=>saved=value}
});
vm.runInContext(code+';web888.init()',standalone);
assert.equal(fields.receiverAddress.placeholder,rx);
function saveAddress(value) {
  fields.receiverAddress.value=value;
  fields.receiverForm.onsubmit({preventDefault(){}});
  return vm.runInContext('selectedReceiver()',standalone);
}
assert.equal(saveAddress('javascript:alert(1)'),rx);
assert.equal(saved,undefined);
assert.equal(saveAddress('192.0.2.15'),'http://192.0.2.15');
assert.equal(saveAddress(''),rx);
standalone.window.web888URL='';
assert.equal(vm.runInContext('selectedReceiver()',standalone),'http://web888.local');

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
  web888URL:rx, top:parent, parent, addEventListener:(_,fn)=>sendToFinder=fn,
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
const searches = [];
let restores = 0;
const finder = vm.createContext({
  URL,window:finderWindow,location:{origin:app,pathname:'/',href:app+'/',hash:'#web888-sdr'},
  preferences:{read:()=>null},document:{getElementById:id=>fields[id]},
  restoreDismissed(){restores++},
  searchCatalog(){searches.push(fields.freqInput.value);},setTimeout(fn){expire=fn},clearTimeout(){}
});
vm.runInContext(code+';web888.init()',finder);
expire();
assert.equal(fields.radioLink.textContent,'Web-888\nSin enlace');
vm.runInNewContext(bridge,radioContext);
assert.equal(fields.radioLink.textContent,'Sincronizado Web-888\n7100.5 kHz · LSB');
assert.deepEqual(highlights(),[true,true,false,false]);
assert.equal(fields.freqInput.value,'>5900, <7200');
sendToRadio({source:finderWindow,origin:'http://example.org',data:{type:'qrg-tune',khz:8000}});
assert.equal(dial,undefined);
vm.runInContext('web888.tune(6055)',finder);
assert.deepEqual(dial,[6055,'lsb',4]);
receiverWindow.ext_get_freq=()=>6055000;
sample();
assert.deepEqual(highlights(),[false,false,false,true]);
assert.equal(fields.freqInput.value,'>5900, <7200');
fields.resultsBody.rows=[row(6055000),row(7100500)];
vm.runInContext('web888.highlightRows()',finder);
assert.deepEqual(highlights(),[true,false]);
assert.deepEqual(searches,[]);
assert.equal(restores,1);
assert.ok(filters.every(id=>fields[id].value==='anterior'));
receiverWindow.ext_get_freq=()=>7100500;
sample();
assert.deepEqual(searches,['7100.5']);
assert.deepEqual(highlights(),[false,true]);
assert.ok(filters.every(id=>fields[id].value===''));
assert.equal(fields.freqTolInput.value,'0.5');
fields.langInput.value='spa';
receiverWindow.ext_get_mode=()=>'am';
for (let i=0;i<10;i++) sample();
assert.equal(fields.langInput.value,'spa');
assert.deepEqual(searches,['7100.5']);
fields.radioLink.onclick();
assert.deepEqual(highlights(),[false,false]);
receiverWindow.ext_get_freq=()=>7100500;
vm.runInContext('web888.tune(7100)',finder);
assert.deepEqual(dial,[6055,'lsb',4]);
receiverWindow.ext_get_mode=()=>'usb';
fields.radioLink.onclick();
assert.equal(fields.radioLink.textContent,'Sincronizado Web-888\n7100.5 kHz · USB');
assert.deepEqual(highlights(),[false,true]);
expire();
assert.deepEqual(highlights(),[false,false]);
assert.deepEqual(searches,['7100.5']);
console.log('Vista /sdr/ simulada OK');

// La ventana independiente funciona incluso sin window.opener.
const prefs = new Map(), channels = new Set();
let toRx, poll, checkClosed, blocked = true, tuned, hash, toRelay;
class TestChannel {
  constructor(name){this.name=name;channels.add(this)}
  postMessage(data){
    for(const dest of channels) if(dest!==this && dest.name===this.name) dest.onmessage?.({data});
  }
  close(){channels.delete(this)}
}
const main = {
  web888URL:rx, location:{}, addEventListener(){},
  open(url){
    hash=new URL(url).hash;
    assert.match(hash,/^#[a-f0-9]{32}$/);
    return blocked ? null : popup;
  }
};
main.top = main.parent = main;
const popup = {opener:null, close(){this.closed=true}};
popup.top = popup;
const relay = {
  parent:popup, top:popup, addEventListener(_,fn){toRelay=fn},
  postMessage(data,origin){assert.equal(origin,app);toRelay({source:radio,origin:rx,data})}
};
const radio = {
  parent:popup, top:popup, ext_get_freq:()=>7100500, ext_get_mode:()=>'am',
  ext_zoom:{CUR:4}, ext_tune:khz=>tuned=khz,
  addEventListener(_,fn){toRx=fn},
  postMessage(data,origin){assert.equal(origin,rx);toRx({source:relay,origin:app,data})}
};
popup.frames=[radio,relay];
const separate = vm.createContext({
  URL,crypto:require("node:crypto").webcrypto,BroadcastChannel:TestChannel,window:main,location:{origin:app,href:app+'/',hash:''},
  preferences:{read:key=>prefs.get(key),save:(key,value)=>prefs.set(key,value)},
  document:{getElementById:id=>fields[id]},clearInterval(){},setInterval(fn){checkClosed=fn},
  clearTimeout(){},setTimeout(){},searchCatalog(){searches.push(fields.freqInput.value)},
  restoreDismissed(){}
});
vm.runInContext(code+';web888.init()',separate);
const openView = () => fields.radioViewForm.onsubmit({preventDefault(){}});
fields.radioView.value='window';
openView();
assert.match(fields.receiverNotice.textContent,/emergentes/);
assert.equal(prefs.size,0);
blocked=false;
openView();
assert.equal(prefs.get('radioView'),'window');
const frame={}, relayFrame={};
vm.runInNewContext(fs.readFileSync('html/sdr/window.js','utf8'),{
  window:popup,location:{hash},document:{querySelectorAll:()=>[frame,relayFrame]},selectedReceiver:()=>rx
});
assert.equal(relayFrame.src,'relay.html'+hash);
assert.equal(frame.src,undefined);
vm.runInNewContext(fs.readFileSync('html/sdr/relay.js','utf8'),{
  window:relay,location:{hash},BroadcastChannel:TestChannel,selectedReceiver:()=>rx
});
relayFrame.onload();
assert.equal(frame.src,rx+'/');
vm.runInNewContext(bridge,{...radioContext,window:radio,setInterval(fn){poll=fn}});
assert.match(fields.radioLink.textContent,/7100.5 kHz · AM/);
toRelay({source:radio,origin:'http://example.org',data:{type:'qrg-frequency',hz:123}});
assert.deepEqual(searches,['7100.5']);
assert.equal(tuned,undefined);
vm.runInContext('web888.tune(6100)',separate);
assert.equal(tuned,6100);
radio.ext_get_freq=()=>6100000;
poll();
assert.deepEqual(searches,['7100.5']);
radio.ext_get_freq=()=>7100000;
poll();
assert.deepEqual(searches,['7100.5','7100']);
assert.equal(fields.langInput.value,'');
popup.close();
checkClosed();
assert.equal(fields.radioLink.textContent,'Web-888');
fields.radioView.value='integrated';
vm.runInContext('web888.init()',separate);
assert.equal(fields.radioView.value,'window');
fields.radioView.value='integrated';
openView();
assert.equal(main.location.href,app+'/sdr/');
assert.equal(prefs.get('radioView'),'integrated');
console.log('Ventana independiente simulada OK');
