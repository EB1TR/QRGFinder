// Un intervalo pertenece al día UTC en que empieza. Fin excluido.
function timeWindow(now, ahead = 0, before = 0) {
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  const dates = [];
  for (let offset = Math.floor((minute - before) / 1440) - 1; offset <= Math.floor((minute + ahead) / 1440); offset++) {
    const date = new Date(now.getTime() + offset * 86400000);
    const iso = date.toISOString().slice(0, 10);
    const dayNumber = date.getUTCDate();
    const monthName = 'JanFebMarAprMayJunJulAugSepOctNovDec'.substr(date.getUTCMonth() * 3, 3);
    const weekday = ['Su','Mo','Tu','We','Th','Fr','Sa'][date.getUTCDay()];
    const rules = [dayNumber + monthName, Math.ceil(dayNumber / 7) + '.' + weekday];
    if (new Date(date.getTime() + 7 * 86400000).getUTCMonth() !== date.getUTCMonth())
      rules.push('Last' + (date.getUTCDay() || 7));
    dates.push({rules, day:date.getUTCDay(), iso, md:iso.slice(5).replace('-', ''), base:offset * 1440});
  }
  return row => {
    if (!row.start || !row.stop || !row.days || row.start === row.stop) return false;
    const start = Math.floor(+row.start / 100) * 60 + +row.start % 100;
    const end = Math.floor(+row.stop / 100) * 60 + +row.stop % 100 + (row.stop < row.start ? 1440 : 0);
    for (const {rules, day, iso, md, base} of dates) {
      if (base + end <= minute - before || base + start > minute + ahead) continue;
      if (row.day_rule ? !rules.includes(row.day_rule) : row.days[day] !== String(day + 1)) continue;
      if (row.valid_from && iso < row.valid_from || row.valid_to && iso > row.valid_to) continue;
      const {from_ddmm:from, to_ddmm:to} = row;
      if (from && to && from > to ? md < from && md > to : (from && md < from || to && md > to)) continue;
      return true;
    }
    return false;
  };
}

function onAirAt(row, now) {
  return timeWindow(now)(row);
}

// Preferir el destino geográfico publicado. Conservar CIRAF para filtros y detalles.
function displayTarget(row) {
  const region = row.target_raw?.trim();
  if (region) return region.toUpperCase();
  return (row.target || '').replace(/^(CIRAF|REG|ITU|ILG):/, '').toUpperCase();
}

function displayLanguage(row) {
  if (row.signal?.startsWith('DATA:')) return 'data';
  return row.lang || (row.signal ? '—' : '');
}

function createSearch(rows) {
  const languageCodes = new Set();
  for (const row of rows) {
    for (const code of displayLanguage(row).split(',')) {
      if (code && code !== '—') languageCodes.add(code);
    }
  }
  const index = rows.slice().sort((a,b) => a.freq - b.freq);
  function bound(value, upper) {
    let lo = 0, hi = index.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      const freq = index[mid].freq;
      if (freq < value || (upper && freq === value)) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function search(params, useIndex = true) {
    const tests = [];
    let left = 0, right = index.length;
    for (const key of ['freq', 'power']) {
      const tolerance = key === 'freq' ? Math.abs(Number(params.freq_tol ?? 1)) : 0;
      for (const term of (params[key] || '').split(/[,\s]+/)) {
        const match = term.match(/^(!?)(>=|<=|>|<|=)?(-?\d+(?:\.\d+)?)$/);
        if (!match) continue;
        const [, neg, op = '=', raw] = match;
        const value = Number(raw);
        const low = value - tolerance, high = value + tolerance;
        if (key === 'freq' && !neg && useIndex) {
          if (!op.startsWith('<')) left = Math.max(left, bound(op === '=' ? low : value, op === '>'));
          if (!op.startsWith('>')) right = Math.min(right, bound(op === '=' ? high : value, op !== '<'));
        }
        tests.push(row => {
          const n = row[key];
          if (n == null) return false;
          const ok = op === '=' ? n >= low && n <= high : op === '>' ? n > value :
            op === '<' ? n < value : op === '>=' ? n >= value : n <= value;
          return neg ? !ok : ok;
        });
      }
    }
    if (params.source) {
      const sources = params.source.split(',');
      tests.push(row => sources.some(s => row.source.startsWith(s)));
    }
    for (const key of ['station','lang','days','location','remarks','itu','target']) {
      if (!params[key]) continue;
      const yes = [], no = [];
      for (const term of params[key].toLowerCase().split(',')) {
        const t = term.trim();
        if (t && t !== '!') (t.startsWith('!') ? no : yes).push(t.replace(/^!/, '').trim());
      }
      if (key === 'lang') {
        const match = term => languageCodes.has(term)
          ? row => displayLanguage(row).split(',').includes(term)
          : row => [row.lang, row.lang_raw].join(' ').toLowerCase().includes(term);
        const include = yes.map(match), exclude = no.map(match);
        tests.push(row => (!include.length || include.some(f => f(row))) && !exclude.some(f => f(row)));
        continue;
      }
      tests.push(row => {
        const text = [row[key], row[key + '_raw']].filter(Boolean).join(' ').toLowerCase();
        return (!yes.length || yes.some(t => text.includes(t))) && !no.some(t => text.includes(t));
      });
    }
    const times = (params.time || '').split(/[,\s]+/).map(t => t.replace(/^[<>=]+/, ''))
      .filter(t => /^\d{3,4}$/.test(t) && +t < 2400 && +t % 100 < 60).map(Number);
    if (times.length) tests.push(({start,stop}) => start && stop && times.some(t =>
      +start <= +stop ? t >= +start && t < +stop : t >= +start || t < +stop));
    const candidates = left === 0 && right === index.length ? index : index.slice(left, right);
    return candidates.filter(row => tests.every(test => test(row)));
  }
  return search;
}

function catalogVersion(response) {
  const modified = response.headers.get('Last-Modified');
  return response.headers.get('ETag') || (modified && modified + '/' + response.headers.get('Content-Length'));
}

async function loadCatalog(previous) {
  const url = 'data/catalogo.json.gz';
  if (previous?.version) {
    const head = await fetch(url, {method:'HEAD', cache:'no-store'});
    if (head.ok && catalogVersion(head) === previous.version) return previous;
    if (!head.ok && ![405,501].includes(head.status)) throw new Error('Catálogo no disponible');
  }
  const response = await fetch(url, {cache:'no-store'});
  if (!response.ok) throw new Error('Catálogo no disponible. Reintenta la búsqueda.');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const rows = await new Response(stream).json();
  if (!Array.isArray(rows) || !rows.length) throw new Error('Catálogo vacío');
  const search = createSearch(rows);
  search.version = catalogVersion(response);
  search.showVersions = () => showVersions(rows);
  return search;
}

function showVersions(rows) {
  const info = document.getElementById('versionInfo');
  const versions = new Map();
  for (const row of rows) {
    if (!versions.has(row.source)) versions.set(row.source, {row, count:0});
    versions.get(row.source).count++;
  }
  const numbers = new Intl.NumberFormat('es-ES', {useGrouping:'always'});
  info.replaceChildren();
  const total = document.createElement('strong');
  total.innerHTML = '<b>TOTAL</b><span></span><span>emisiones</span>';
  total.children[1].textContent = numbers.format(rows.length);
  for (const name of ['aoki','eibi','ilg','hfcc']) {
    const entry = versions.get(name);
    const line = document.createElement('span');
    const date = entry?.row.updated?.replace(/(....)(..)(..)/, '$1-$2-$3') || '—';
    const season = entry?.row.season?.toUpperCase() || '';
    const label = document.createElement('b');
    label.className = 'source-' + name;
    label.textContent = name.toUpperCase();
    line.append(label);
    for (const value of [numbers.format(entry?.count || 0), season || '—', date]) {
      const field = document.createElement('span');
      field.textContent = value;
      line.append(field);
    }
    if (Date.now() - Date.parse(date + 'T00:00:00Z') >= 8 * 86400000) {
      line.lastElementChild.style.color = '#ffb86c';
      line.title = 'Última actualización hace más de una semana';
    }
    info.append(line);
  }
  info.append(total);
}

// Solo para emisiones fuera de antena que coinciden con la ventana de escucha.
function intervalPhase(now, before, after) {
  const past = timeWindow(now, 0, before);
  const future = timeWindow(now, after);
  return row => past(row) ? (future(row) ? 'both' : 'before') : (future(row) ? 'after' : 'inactive');
}

function utcDayPhase(now) {
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return intervalPhase(now, minute, 1439 - minute);
}

function orderByTime(rows, now, phase) {
  const active = timeWindow(now);
  const before = [], live = [], after = [];
  for (const row of rows) {
    if (active(row)) live.push(row);
    else if (phase && ['before','both'].includes(phase(row))) before.push(row);
    else after.push(row);
  }
  // El orden temporal solo desempata emisiones en la misma frecuencia.
  return before.concat(live, after).sort((a,b) => a.freq - b.freq);
}
