const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
vm.runInThisContext(fs.readFileSync('html/catalog.js','utf8'));
const rows = process.argv.includes('--sample')
  ? [4999,5900,6000,6000,6199,7000,7001,12345].map((freq, i) => ({
      freq, power:null, days:'1234567', source:['aoki','ilg','hfcc','eibi'][i%4], station:'Test '+i,
      lang:i%2 ? 'spa' : 'eng', signal:i%3 ? '' : 'DATA:MORSE'
    }))
  : JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync('data/public/catalogo.json.gz')));
const search = createSearch(rows);
for (const freq of ['6000','>5900 <6200','!6000','>=7000 <=7001','12345','<5000','>10000 <5000']) {
  assert.deepEqual(search({freq}), search({freq},false));
}
const night = createSearch([{freq:6000,station:'Radio',start:'2300',stop:'0100'}]);
assert.equal(night({time:'0000',station:'rad,!xyz'}).length,1);
assert.equal(night({time:'0100'}).length,0);
for (const indexed of [true,false]) {
  const ms = [];
  for(let i=0;i<101;i++){
    const start=performance.now();
    const results=search({freq:'6000',source:'aoki,ilg,hfcc,eibi'},indexed);
    ms.push(performance.now()-start);
    assert.ok(results.length);
  }
  console.log({indexed, medianMs:ms.sort((a,b)=>a-b)[50]});
}
const saturday = {start:'2300', stop:'0100', days:'......7'};
assert.ok(onAirAt(saturday, new Date('2025-11-30T00:30Z')));
assert.ok(!onAirAt(saturday, new Date('2025-11-30T01:00Z')));
assert.ok(!onAirAt(saturday, new Date('2025-11-30T23:30Z')));
assert.ok(rows.every(r => /^[1.][2.][3.][4.][5.][6.][7.]$/.test(r.days)));
assert.ok(rows.every(r => !r.source.startsWith('eibi') || r.power === null));
const point = new Date('2026-12-26T23:45Z');
const next = {days:'1......',start:'0015',stop:'0020'};
assert.ok(!timeWindow(point,29)(next));
assert.ok(timeWindow(point,30)(next));
assert.ok(timeWindow(point,60)(next));
assert.ok(timeWindow(point,30)(saturday));
assert.ok(!timeWindow(point,30)({...next,valid_from:'2026-12-28'}));
assert.ok(timeWindow(point,30)({...next,day_rule:'27Dec'}));
assert.ok(!timeWindow(point,30)({...next,day_rule:'irr'}));
assert.ok(!timeWindow(point,30)({...next,days:'.2.....'}));
assert.ok(!timeWindow(point,30)({...next,start:null}));
assert.ok(timeWindow(point)({...saturday,start:'0000',stop:'2400'}));
assert.equal(displayTarget({target_raw:'EAf',target:'REG:EAF'}),'EAF');
assert.equal(displayTarget({target_raw:'eAF',target:'CIRAF:48'}),'EAF');
assert.equal(displayTarget({target:'CIRAF:48'}),'48');
assert.equal(displayTarget({target:null}),'');
const eastAfrica = createSearch([{target_raw:'eAF',target:'CIRAF:48'}, {target_raw:'EAf',target:'REG:EAF'}]);
assert.equal(eastAfrica({target:'EAF'}).length,2);
assert.equal(eastAfrica({target:'48'}).length,1);
const midnight = new Date('2026-12-27T00:05Z');
const within = timeWindow(midnight, 15, 10);
assert.ok(within({...saturday,stop:'2356'}));
assert.ok(!within({...saturday,stop:'2355'}));
assert.ok(within(saturday));
assert.ok(within({...next,start:'0020',stop:'0025'}));
assert.ok(!within({...next,start:'0021',stop:'0025'}));
assert.ok(!timeWindow(midnight,0,10)(next));
assert.ok(!timeWindow(midnight,15,0)({...saturday,stop:'2359'}));
assert.ok(timeWindow(midnight,0,10)({days:'.....6.',start:'2359',stop:'2358'}));
const phase = intervalPhase(midnight, 10, 15);
assert.equal(phase({...saturday, stop:'2359'}), 'before');
assert.equal(phase(next), 'after');
assert.equal(intervalPhase(midnight,1440,1440)({...next,days:'1234567'}), 'both');
const ended = {...saturday,stop:'2359'};
assert.deepEqual(orderByTime([saturday,next,ended],midnight,phase),[ended,saturday,next]);
assert.deepEqual(orderByTime([next,ended,saturday],midnight),[saturday,next,ended]);
const mixed = createSearch([
  {...ended, source:'ilg', freq:12000},
  {...next, source:'ilg', freq:6000},
  {...saturday, source:'hfcc', freq:5000},
  {...saturday, source:'aoki', freq:6000},
  {...ended, source:'aoki', freq:6000},
  {...next, source:'aoki', freq:891}
]);
const enabled = mixed({source:'ilg,aoki'});
assert.deepEqual(enabled.map(r => r.freq), [891,6000,6000,6000,12000]);
assert.deepEqual(orderByTime(enabled,midnight,phase).map(r => r.freq), [891,6000,6000,6000,12000]);
assert.deepEqual(orderByTime(enabled,midnight,phase).slice(1,4).map(r => r.stop), [ended.stop,saturday.stop,next.stop]);
const byFrequency = rows.slice().sort((a,b) => a.freq - b.freq);
const dataRows = byFrequency.filter(r => displayLanguage(r) === 'data');
assert.equal(displayLanguage({signal:'DATA:MORSE'}), 'data');
assert.equal(displayLanguage({lang:'spa'}), 'spa');
assert.equal(displayLanguage({signal:'-CW'}), '—');
assert.deepEqual(search({lang:'data'}), dataRows);
assert.deepEqual(search({lang:'!data'}), byFrequency.filter(r => displayLanguage(r) !== 'data'));
console.log('data', dataRows.length, '!data', rows.length-dataRows.length);

const mapContext = vm.createContext({colorBySource: () => '#8be9fd'});
vm.runInContext(fs.readFileSync('html/map.js','utf8'), mapContext);
const {txDirection, txLabel, beamSymbols} = mapContext;
for (const value of [null, '', '000', '361', '-40', '90/270']) {
  assert.equal(txDirection(value), null);
  assert.equal(beamSymbols([{row:{azi:value}}], false), '');
}
assert.equal(txDirection('360'), 0);
assert.match(txLabel('090'), /90° E$/);
assert.match(txLabel('225'), /225° SO$/);
const beams = beamSymbols(['090',90,270,'ND'].map(azi => ({row:{azi}})), false);
assert.deepEqual(beams.match(/rotate\(\d+\)/g), ['rotate(90)','rotate(270)']);
assert.match(beams, /<circle/);
assert.equal((beams.match(/<path /g) || []).length, 2); // Un único sector por azimut distinto.

const morning = new Date('2026-12-27T09:31:00Z');
const today = utcDayPhase(morning);
const slot = {days:'1234567', start:'1400', stop:'1500'};
assert.equal(today(slot),'after');
assert.equal(today({...slot,start:'0800',stop:'0931'}),'before');
assert.equal(today({...slot,days:'.2.....'}),'inactive');
assert.equal(today({...slot,start:null}),'inactive');
assert.equal(today({...slot,start:'2300',stop:'0100'}),'both');
assert.equal(onAirAt({...slot,start:'2300',stop:'0100'},new Date('2026-12-27T00:30Z')),true);

const {solarPosition,paintTwilight} = mapContext;
const noon = solarPosition(Date.parse('2026-03-20T12:00Z'));
assert.ok(Math.abs(noon.longitude) < .05 && Math.abs(noon.declination) < .01);
for (const [month,sign] of [['06',1],['12',-1]]) {
  const sun = solarPosition(Date.parse('2026-'+month+'-21T12:00Z'));
  assert.ok(Math.abs(sun.declination - sign*.409) < .002);
}
const pixels = new Uint8ClampedArray(256*256*4);
paintTwilight(pixels,{x:0,y:0,z:0},{declination:0,longitude:0});
const alpha = x => pixels[(128*256+x)*4+3];
assert.equal(alpha(128),0);
assert.ok(alpha(0)>100 && alpha(255)===alpha(0));
assert.equal(alpha(64),0);
assert.equal(alpha(55),153);
assert.ok(alpha(56)<153);
for (let x=56;x<64;x++) {
  assert.ok(alpha(x)>alpha(x+1));
  const k = (128*256+x)*4;
  assert.deepEqual([...pixels.slice(k,k+3)], [4,9,40]);
}

// El amanecer debe borrar la sombra anterior al reutilizar la misma tesela.
paintTwilight(pixels,{x:0,y:0,z:0},{declination:0,longitude:Math.PI});
assert.equal(alpha(0),0);
assert.equal(alpha(128),153);

let refreshGrey, paints=0;
const events = {};
const grid = {on(name,cb){events[name]=cb}};
const context2d = {
  createImageData:()=>({data:pixels}),
  putImageData(image){assert.equal(image.data,pixels); paints++}
};
Object.assign(mapContext, {
  L:{gridLayer:()=>grid}, map:{createPane:()=>({style:{}})},
  preferences:{read:()=>false},
  document:{createElement:()=>({getContext:()=>context2d}),addEventListener(){}},
  setInterval(fn,ms){assert.equal(ms,5000);refreshGrey=fn}
});
const layer = mapContext.greyLineLayer();
const tile = layer.createTile({x:0,y:0,z:0});
refreshGrey();
assert.equal(paints,2);
mapContext.document.hidden=true;
refreshGrey();
assert.equal(paints,2);
mapContext.document.hidden=false;
events.tileunload({tile});
refreshGrey();
assert.equal(paints,2);

mapContext.mapText = String;
mapContext.haversineDistanceKm = () => 9539;
const station = {point:[0,1],row:{freq:17820,source:'ilg',itu:'KRE',lon:1,azi:'200'}};
const card = mapContext.sitePopup([station],[0,0]);
assert.match(card,/Distancia<\/dt><dd>9539 km/);
assert.match(card,/Rumbo desde RX<\/dt><dd>090°/);
assert.match(card,/Haz de emisión<\/dt><dd>200°/);
assert.doesNotMatch(mapContext.sitePopup([station],null),/Rumbo desde RX/);
