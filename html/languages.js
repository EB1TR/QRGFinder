(() => {
  const get = id => document.getElementById(id);
  const dialog = get('languagePicker'), input = get('langInput');
  const draft = get('languageDraft'), find = get('languageFind'), list = get('languageList');
  const labels = {data:'Datos',und:'Sin identificar',mul:'Varios idiomas',cmn:'Chino mandarín',
    zho:'Chino', yue:'Cantonés', arb:'Árabe estándar', ara:'Árabe'};
  const names = new Intl.DisplayNames('es', {type:'language', fallback:'none'});
  const fold = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const tokens = () => draft.value.split(',').map(t => t.trim()).filter(Boolean);
  let entries, fallback = {};
  const ready = fetch('language-names.json').then(r=>r.json()).then(data => { fallback = data; }).catch(()=>{});
  function languageName(code) {
    if (code === '—') return 'Señal sin idioma';
    const raw = labels[code] || names.of(code) || fallback[code] || code;
    return raw[0].toUpperCase() + raw.slice(1);
  }
  const countries = fetch('itu.json').then(r=>r.json()).catch(()=>({}));
  const regions = {FE:'Extremo Oriente', SEA:'Sudeste asiático', SEE:'Sudeste de Europa',
    CNA:'Centro de Norteamérica', ENA:'Este de Norteamérica', WNA:'Oeste de Norteamérica',
    CAM:'Centroamérica', LAM:'Latinoamérica', NAO:'Atlántico norte', SAO:'Atlántico sur',
    GLO:'Mundial', CAR:'Caribe', CAU:'Cáucaso', CIS:'Comunidad de Estados Independientes',
    SIB:'Siberia', TIB:'Tíbet', WNW:'Oeste-noroeste', WIO:'Océano Índico occidental'};
  const areas = {AF:'África',EU:'Europa',AS:'Asia',ME:'Oriente Medio',OC:'Oceanía',
    AM:'América',IN:'Subcontinente indio',NA:'Norteamérica',SA:'Sudamérica',
    AT:'Atlántico',PA:'Pacífico',AU:'Australia',CA:'Centroamérica'};
  const compass = {N:'Norte',S:'Sur',E:'Este',W:'Oeste',C:'Centro',NE:'Noreste',
    SE:'Sureste',SW:'Suroeste',NW:'Noroeste'};
  function region(code, source) {
    const key = code.toUpperCase();
    if (source !== 'ilg' && regions[key]) return regions[key];
    const area = areas[key.slice(-2)], prefix = key.slice(0,-2);
    if (!prefix) return area;
    if (area && compass[prefix]) return compass[prefix] + ' de ' + area;
  }

  // Descripciones orientativas según el mapa UIT-R SM.1413-1, página 401.
  const zones = [null,
    'Alaska','Oeste de Canadá','Centro de Canadá','Este de Canadá','Groenlandia',
    'Oeste de Estados Unidos','Centro de Estados Unidos','Este de Estados Unidos',
    'Canadá atlántico','México','Centroamérica y Caribe','Noroeste de Sudamérica',
    'Noreste de Sudamérica','Suroeste de Sudamérica','Sudeste de Sudamérica','Patagonia',
    'Islandia y Atlántico norte','Norte de Europa','Noroeste de Rusia','Norte de los Urales',
    'Siberia noroccidental','Siberia centro-norte','Siberia nororiental','Extremo Oriente ruso septentrional',
    'Chukotka occidental','Chukotka oriental','Europa occidental','Europa central y sudoriental',
    'Europa oriental y Rusia europea','Urales y Asia central occidental','Siberia occidental',
    'Siberia central','Siberia oriental','Extremo Oriente ruso','Kamchatka',
    'Atlántico oriental y Macaronesia','Noroeste de África','Noreste de África',
    'Oriente Medio y península arábiga','Irán y Afganistán','Subcontinente indio',
    'China occidental','China central y Mongolia','China oriental y Corea','Japón',
    'África occidental','África central','África oriental y Cuerno de África',
    'Sudeste asiático continental','Filipinas','Nueva Guinea','África centro-sur',
    'Sudeste de África y Madagascar','Indonesia occidental y Malasia','Indonesia oriental y norte de Australia',
    'Pacífico suroccidental','África austral','Australia occidental','Australia oriental','Nueva Zelanda',
    'Pacífico norte','Pacífico ecuatorial occidental','Pacífico ecuatorial central',
    'Pacífico noroccidental','Pacífico norte central','Atlántico sur oriental',
    'Índico suroccidental','Índico meridional','Antártida oriental','Antártida australiana',
    'Antártida del Pacífico','Antártida occidental','Península antártica y alrededores',
    'Antártida atlántica','Ártico','Pacífico nororiental','Pacífico tropical oriental',
    'Pacífico sudoriental','Océano Índico','Atlántico norte','Atlántico tropical',
    'Pacífico noroccidental','Pacífico sur','Atlántico sur','Índico suroriental'
  ];
  function zoneName(code) {
    const match = /^(\d{1,2})([NSEW]{0,2})$/.exec(code);
    if (!match || !zones[+match[1]]) return 'Zona CIRAF sin equivalencia';
    return zones[+match[1]] + (match[2] ? ' · ' + (compass[match[2]] || match[2]) : '');
  }
  function destinations(row, itu, add) {
    const raw = row.target_raw || '';
    const target = row.target || '';
    if (target.startsWith('ITU:')) {
      const code = target.slice(4);
      add(code, itu[code] || 'Código de país del proveedor');
    } else if (raw) {
      const parts = raw.split('/');
      for (const [i,part] of parts.entries()) {
        const suffix = parts[i+1]?.match(/[A-Z]{2}$/)?.[0];
        const code = /^[a-z]{1,2}$/.test(part) && suffix ? part + suffix : part;
        add(code.toUpperCase(), region(code,row.source) || 'Código propio de ' + row.source.toUpperCase());
      }
    }
    if (!target.startsWith('CIRAF:')) return;
    for (const code of target.slice(6).split(',')) {
      const range = /^(\d{1,2})-(\d{1,2})$/.exec(code);
      if (range && +range[1] <= +range[2] && +range[2] < zones.length) {
        for (let i=+range[1];i<=+range[2];i++) add(String(i),zoneName(String(i)));
      } else add(code,zoneName(code));
    }
  }
  async function showDetails(row, kind) {
    const details = get('languageDetails');
    const itu = await countries;
    if (details.open) return;
    get('detailHeading').textContent = {lang:'Idiomas de la emisión',target:'Destino de la emisión',itu:'ITU · Transmisor'}[kind];
    get('detailStation').textContent = [row.station, row.freq.toFixed(1) + ' kHz'].filter(Boolean).join(' · ');
    const codes = get('detailCodes');
    codes.replaceChildren();
    function add(code, name) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = code;
      description.textContent = name;
      codes.append(term, description);
    }
    let original;
    if (kind === 'lang') {
      for (const code of displayLanguage(row).split(',')) add(code, languageName(code));
      original = row.signal || row.lang_raw;
    } else if (kind === 'target') {
      destinations(row, itu, add);
      original = [row.target_raw, row.target?.startsWith('CIRAF:') ? row.target : null].filter(Boolean).join(' · ');
      if (row.target?.startsWith('CIRAF:')) original += ' · Regiones aproximadas';
    } else {
      add(row.itu, itu[row.itu] || 'Código sin identificar');
      if (row.location) add('Sitio',row.location);
      if (row.lat != null && row.lon != null) add('Lat/Lon',row.lat.toFixed(4)+'°, '+row.lon.toFixed(4)+'°');
      if (row.home && row.home !== row.itu) add('Emisora',itu[row.home] || row.home);
      original = row.itu;
    }
    get('detailOriginal').textContent = row.source.toUpperCase() + ' · Original: ' + (original || '—');
    details.showModal();
  }
  window.detailCell = (cell, text, row) => {
    if (!text) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'languageDetailsButton';
    button.textContent = text;
    button.setAttribute('aria-haspopup','dialog');
    cell.append(button);
    cell.onclick = event => {
      event.stopPropagation();
      showDetails(row,cell.dataset.col);
    };
    cell.ondblclick = cell.onkeydown = event => event.stopPropagation();
  };
  function refresh() {
    const chosen = new Set(tokens().map(t => t.toLowerCase()));
    const query = fold(find.value.trim());
    let visible = 0;
    for (const {line, key, buttons} of entries) {
      line.hidden = !key.includes(query);
      if (!line.hidden) visible++;
      for (const button of buttons) button.setAttribute('aria-pressed',String(chosen.has(button.value)));
    }
    get('languageEmpty').hidden = visible !== 0;
  }
  function toggle(code, value) {
    const terms = tokens();
    const next = terms.filter(t => t.toLowerCase().replace(/^!/, '') !== code);
    if (!terms.some(t => t.toLowerCase() === value)) next.push(value);
    draft.value = next.join(',');
    refresh();
  }
  function build(counts) {
    list.replaceChildren();
    entries = [];
    for (const [code,count] of counts) {
      const name = languageName(code);
      const line = document.createElement('div');
      line.className = 'langLine';
      for (const text of [code,name,count.toLocaleString('es-ES',{useGrouping:'always'})]) {
        const field = document.createElement('span');
        field.textContent = text;
        line.append(field);
      }
      const buttons = [];
      for (const exclude of [false,true]) {
        const button = document.createElement('button');
        button.value = (exclude ? '!' : '') + code;
        button.textContent = exclude ? '−' : '+';
        button.setAttribute('aria-label',(exclude ? 'Excluir ' : 'Incluir ') + name);
        button.onclick = () => toggle(code,button.value);
        buttons.push(button);
        line.append(button);
      }
      entries.push({line,buttons,name,key:fold(code+' '+name+' '+(fallback[code] || '')),code});
    }
    entries.sort((a,b) => Number(b.code==='data') - Number(a.code==='data') || a.name.localeCompare(b.name,'es'));
    for (const entry of entries) list.append(entry.line);
    const empty = document.createElement('p');
    empty.id = 'languageEmpty';
    empty.textContent = 'Sin coincidencias';
    list.append(empty);
  }
  async function open() {
    if (dialog.open) return;
    draft.value = input.value;
    find.value = '';
    dialog.showModal();
    find.focus();
    if (!entries) {
      list.textContent = 'Cargando idiomas…';
      try {
        const search = await (catalog ??= loadCatalog());
        await ready;
        build(search.languages);
      } catch {
        list.textContent = 'No se pudo cargar el catálogo de idiomas.';
        return;
      }
    }
    refresh();
    list.scrollTop = 0;
  }
  function apply() {
    input.value = tokens().join(',');
    input.dispatchEvent(new Event('input',{bubbles:true}));
    dialog.close();
    searchCatalog();
  }
  input.addEventListener('click',open);
  input.addEventListener('keydown',e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); open(); }
  });
  find.oninput = draft.oninput = () => { if (entries) refresh(); };
  draft.onkeydown = e => { if (e.key === 'Enter') apply(); };
  get('resetLanguages').onclick = () => { draft.value = ''; if (entries) refresh(); };
  get('applyLanguages').onclick = apply;
  get('closeLanguages').onclick = get('cancelLanguages').onclick = () => dialog.close();
})();
