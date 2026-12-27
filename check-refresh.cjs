const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {gzipSync} = require('node:zlib');
const vm = require('node:vm');
const html = readFileSync('html/index.html','utf8');
const calls = [];
let version = 1, warnings = 0;
const document = {getElementById: () => ({})};
const context = vm.createContext({
  document, Response, DecompressionStream,
  console: {warn() { warnings++; }},
  async fetch(url, {method = 'GET'}) {
    calls.push(method);
    const rows = [1,2,3,4].slice(0, version >= 3 ? 1 : version + 2)
      .map(freq => ({station:'BBC', freq}));
    rows.push({station:'Other', freq:5});
    const body = version === 3 ? 'broken' : gzipSync(JSON.stringify(rows));
    return new Response(method === 'HEAD' ? null : body, {headers:{ETag:'"'+version+'"'}});
  }
});
const run = code => vm.runInContext(code, context);
run(readFileSync('html/catalog.js','utf8'));
run(html.slice(html.indexOf('let catalog, requestId'),html.indexOf('let map = null')));
run(html.slice(html.indexOf('function applyTimeAndDistanceFilter'),html.indexOf('async function searchCatalog')));
run(`
  showVersions = () => {};
  let userLatLng, pageSize=2, pageOffset=2, selectedEmission={station:'BBC',freq:3};
  let visible;
  function renderResults(rows, options, offset) { pageOffset = offset; visible = rows; }
  appliedView={mode:'all',before:0,after:0,hasExplicitTime:true,distFilters:[],locator:null};
  appliedQuery={station:'BBC'};
`);
(async () => {
  await run('currentCatalog()');
  const check = () => run('checkCatalog()');
  await check();
  assert.deepEqual(calls,['GET','HEAD']);
  version++;
  await check();
  assert.equal(run('LAST_DATA.length'),4);
  assert.equal(run('pageOffset'),2);
  assert.ok(run('selectedEmission === LAST_DATA[2]'));
  run('dismissed.add(LAST_DATA[0]); applyTimeAndDistanceFilter(true)');
  assert.equal(run('visible.length'),3);
  assert.equal(run('visible[0].freq'),2);
  run('remapDismissed(LAST_DATA = JSON.parse(JSON.stringify(LAST_DATA))); applyTimeAndDistanceFilter(true)');
  assert.equal(run('visible.length'),3);
  run('restoreDismissed()');
  assert.equal(run('visible.length'),4);
  version++;
  await check();
  assert.equal(warnings,1);
  assert.equal(run('LAST_DATA.length'),4);
  version++;
  document.hidden = true;
  await check();
  assert.equal(run('LAST_DATA.length'),4);
  document.hidden = false;
  await check();
  assert.equal(run('LAST_DATA.length'),1);
  assert.equal(run('pageOffset'),0);
  assert.equal(run('selectedEmission'),null);
  run('appliedQuery=null; LAST_DATA=[]');
  version++;
  await check();
  assert.equal(run('LAST_DATA.length'),0);
  console.log('Refresco de catálogo OK');
})();
