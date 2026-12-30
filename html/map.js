// Cada trazo sigue el arco corto desde el receptor, incluso al cruzar el meridiano 180°.
function unwrapPath(path) {
  let prev = path[0][1];
  return path.map(([lat, lon]) => {
    prev = lon + 360 * Math.round((prev - lon) / 360);
    return [lat, prev];
  });
}

function bearing([a, b], [c, d]) {
  const rad = Math.PI / 180;
  const delta = (d - b) * rad;
  const y = Math.sin(delta) * Math.cos(c * rad);
  const x = Math.cos(a * rad) * Math.sin(c * rad) -
    Math.sin(a * rad) * Math.cos(c * rad) * Math.cos(delta);
  return (Math.round(Math.atan2(y, x) / rad) + 360) % 360;
}

function mapText(value) {
  const node = document.createElement('span');
  node.textContent = value ?? '';
  return node.innerHTML;
}

let sites = [], fitPoints = [], viewKey;

function fitRoutes() {
  if (!sites.length) {
    map.setView([18, 0], 2);
    return;
  }
  const pad = Math.min(140, map.getSize().x * .19);
  const vertical = Math.min(50, map.getSize().y * .18);
  map.fitBounds(fitPoints, {
    paddingTopLeft:[pad, vertical * 1.4], paddingBottomRight:[pad, vertical], maxZoom:9, animate:false
  });
}

function setupMap() {
  map = L.map('map', {zoomSnap:.25, zoomDelta:.5, minZoom:1, scrollWheelZoom:false})
    .setView([18, 0], 2);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom:18,
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  const twilight = greyLineLayer();
  markersLayer = L.layerGroup().addTo(map);
  L.control.scale({imperial:false}).addTo(map);
  const tools = L.control({position:'topright'});
  tools.onAdd = () => {
    const bar = L.DomUtil.create('div','map-tools');
    L.DomEvent.disableClickPropagation(bar);
    for (const [label, action] of [
      ['Encuadrar', fitRoutes],
      ['Grey Line', e => {
        const on = !map.hasLayer(twilight);
        if (on) twilight.addTo(map);
        else twilight.remove();
        preferences.save('greyLine', on);
        e.currentTarget.setAttribute('aria-pressed', String(on));
      }],
      ['Mundo', () => map.setView([18,0],2)],
      [map.getContainer().classList.contains('light') ? 'Mapa oscuro' : 'Mapa claro', e => {
        const light = map.getContainer().classList.toggle('light');
        preferences.save('light', light);
        e.currentTarget.textContent = light ? 'Mapa oscuro' : 'Mapa claro';
      }]
    ]) {
      const button = L.DomUtil.create('button','',bar);
      button.type = 'button';
      button.textContent = label;
      if (label === 'Grey Line') {
        button.setAttribute('aria-pressed', String(map.hasLayer(twilight)));
        button.title = 'Mostrar u ocultar la noche y el crepúsculo en tiempo real';
      }
      button.onclick = action;
    }
    return bar;
  };
  tools.addTo(map);
  map.on('zoomend', drawSites);
}

function updateMap(rows) {
  if (!map) return;
  userLatLng = getUserLatLngFromLocator();
  sites = [];
  fitPoints = userLatLng ? [userLatLng] : [];
  for (const row of rows) {
    const lat = parseCoord(row.lat, true), lon = parseCoord(row.lon, false);
    if (lat === null || lon === null) continue;
    const path = userLatLng
      ? unwrapPath(computeGreatCirclePolyline(...userLatLng, lat, lon))
      : [[lat,lon]];
    const point = [lat, path[path.length - 1][1]];
    sites.push({row, point, path});
    fitPoints.push(...path);
  }
  const key = JSON.stringify([userLatLng, sites.map(s => s.point)]);
  if (key !== viewKey) fitRoutes();
  viewKey = key;
  drawSites();
}

// En Mercator, el norte local está arriba. El tamaño del símbolo no expresa alcance.
function txDirection(value) {
  const raw = String(value ?? '').trim().toUpperCase();
  if (raw === 'ND') return 'ND';
  if (!/^\d{1,3}(?:\.\d+)?$/.test(raw) || +raw <= 0 || +raw > 360) return null;
  return +raw % 360;
}

function txLabel(value) {
  const angle = txDirection(value);
  if (angle === 'ND') return 'Emisión no direccional';
  if (angle === null) return '';
  const compass = ['N','NE','E','SE','S','SO','O','NO'][Math.round(angle / 45) % 8];
  return 'Azimut de emisión · ' + angle + '° ' + compass;
}

function beamSymbols(items, compact) {
  const seen = new Set();
  let shapes = '';
  for (const {row} of items) {
    const angle = txDirection(row.azi);
    if (angle === null || seen.has(angle)) continue;
    seen.add(angle);
    const color = colorBySource(row.source);
    shapes += angle === 'ND'
      ? `<g fill="none" stroke="${color}" opacity=".8"><circle r="16"/><circle r="22" opacity=".55"/></g>`
      : `<g transform="rotate(${angle})" fill="${color}">
          <path d="M0 0 L-17 -49 A52 52 0 0 1 17 -49 Z" opacity=".42"/>
        </g>`;
  }
  return shapes ? `<svg aria-hidden="true" class="tx-beams${compact ? ' compact' : ''}" viewBox="-54 -54 108 108">${shapes}</svg>` : '';
}

function sitePopup(items, receiver) {
  return items.map(({row:r, point}) => {
    const fields = [
      ['Frecuencia', r.freq.toFixed(1) + ' kHz'],
      ['Horario UTC', r.start && r.stop ? r.start + '–' + r.stop : ''],
      ['Fuente', r.source.toUpperCase()],
      ['Ubicación', r.location],
      ['ITU', r.itu]
    ];
    if (receiver) {
      fields.push(['Distancia', Math.round(haversineDistanceKm(...receiver,...point)) + ' km'],
        ['Rumbo desde RX', String(bearing(receiver,point)).padStart(3,'0') + '°']);
    }
    const azimuth = txDirection(r.azi);
    if (azimuth !== null) fields.push(['Haz de emisión', azimuth === 'ND' ? 'No direccional' : azimuth + '°']);
    fields.push(['Coordenadas', point[0].toFixed(4) + '°, ' + Number(r.lon).toFixed(4) + '°']);
    return '<section><strong style="color:'+colorBySource(r.source)+'">'+mapText(r.station || 'Transmisor')+
      '</strong><dl>'+fields.filter(([,value]) => value).map(([label,value]) =>
        '<dt>'+label+'</dt><dd>'+mapText(value)+'</dd>').join('')+'</dl></section>';
  }).join('');
}

function drawSites() {
  markersLayer.clearLayers();
  // Agrupar por distancia en pantalla para separar ubicaciones al ampliar.
  const groups = [];
  for (const site of sites) {
    const pixel = map.project(site.point);
    const near = groups.find(g => g.pixel.distanceTo(pixel) < 19);
    if (near) near.items.push(site);
    else groups.push({pixel, items:[site]});
  }
  for (const {items} of groups) {
    const {row,point,path} = items[0];
    const colors = [...new Set(items.map(s => colorBySource(s.row.source)))];
    const stops = colors.map((c,i) => c + ' ' + i*100/colors.length + '% ' + (i+1)*100/colors.length + '%');
    const fill = colors.length === 1 ? colors[0] : 'conic-gradient(' + stops.join(',') + ')';
    const icon = L.divIcon({className:'site-dot',iconSize:[16,16],
      html:beamSymbols(items,groups.length > 10)+'<span style="display:block;position:absolute;inset:0;border-radius:50%;background:'+fill+';box-shadow:0 0 12px '+colors[0]+'88"></span>'});
    if (userLatLng) {
      L.polyline(path, {color:colors[0], weight:groups.length > 12 ? 1.3 : 2.4,
        opacity:groups.length > 12 ? .55 : .97, interactive:false, className:'route'}).addTo(markersLayer);
    }
    const marker = L.marker(point,{icon}).addTo(markersLayer);
    marker.getElement()?.setAttribute('aria-label', 'Ver emisiones de ' + (row.location || row.itu || row.station));
    marker.bindPopup(() => sitePopup(items, userLatLng), {
      className:'tx-popup', minWidth:230, maxWidth:300,
      maxHeight:Math.max(120, Math.min(340, map.getSize().y - 105))
    });
  }
  if (userLatLng) {
    const grid = document.getElementById('locatorInput').value.toUpperCase();
    const icon = L.divIcon({className:'site-dot receiver',iconSize:[18,18]});
    L.marker(userLatLng,{icon,zIndexOffset:1000,title:'Receptor '+grid})
      .bindTooltip('RX · '+mapText(grid),{permanent:true,direction:'top',offset:[0,-15],opacity:1})
      .addTo(markersLayer);
  }
}

// Coordenadas solares aproximadas según https://aa.usno.navy.mil/faq/sun_approx
function solarPosition(ms) {
  const rad = Math.PI / 180;
  const days = ms / 86400000 - 10957.5;
  const g = (357.529 + .98560028 * days) * rad;
  const q = (280.459 + .98564736 * days) * rad;
  const ecliptic = q + rad * (1.915 * Math.sin(g) + .020 * Math.sin(2*g));
  const tilt = (23.439 - .00000036 * days) * rad;
  const ra = Math.atan2(Math.cos(tilt)*Math.sin(ecliptic), Math.cos(ecliptic));
  const hour = 2*Math.PI * (days % 1) + q - ra;
  return {declination: Math.asin(Math.sin(tilt)*Math.sin(ecliptic)),
          longitude: Math.atan2(-Math.sin(hour), Math.cos(hour))};
}

// Teselas transparentes en Mercator. La altura solar determina el tono de cada píxel.
function paintTwilight(pixels, {x,y,z}, sun) {
  pixels.fill(0); // Limpiar también las zonas donde ya ha amanecido.
  const step = 2*Math.PI / (256 * 2**z);
  const cosHour = new Float64Array(256);
  for (let i=0; i<256; i++) {
    cosHour[i] = Math.cos((x*256+i+.5)*step - Math.PI - sun.longitude);
  }
  const twilightDepth = Math.sin(12 * Math.PI / 180);
  for (let j=0; j<256; j++) {
    const merc = Math.PI - (y*256+j+.5)*step;
    const a = Math.tanh(merc)*Math.sin(sun.declination);
    const b = Math.cos(sun.declination)/Math.cosh(merc);
    for (let i=0; i<256; i++) {
      const height = a + b*cosHour[i];
      if (height >= 0) continue;
      const k = (j*256+i)*4;
      // Degradado suave entre el horizonte y los 12° bajo él.
      const t = Math.min(1, -height / twilightDepth);
      pixels[k] = 4;
      pixels[k+1] = 9;
      pixels[k+2] = 40;
      pixels[k+3] = 153 * t*t * (3 - 2*t);
    }
  }
}

function greyLineLayer() {
  const pane = map.createPane('twilight');
  pane.style.zIndex = '250';
  pane.style.pointerEvents = 'none';
  const layer = L.gridLayer({pane:'twilight', maxZoom:18, updateWhenIdle:true});
  // Actualizar los mismos lienzos evita que Leaflet retire la sombra y la haga reaparecer.
  const tiles = new Map();
  function paint({ctx, image, coords}, sun) {
    paintTwilight(image.data, coords, sun);
    ctx.putImageData(image,0,0);
  }
  layer.createTile = coords => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(256,256);
    const tile = {ctx, image, coords};
    tiles.set(canvas, tile);
    paint(tile, solarPosition(Date.now()));
    return canvas;
  };
  layer.on('tileunload', ({tile}) => tiles.delete(tile));
  layer.on('remove', () => tiles.clear());
  function refresh() {
    if (document.hidden || !tiles.size) return;
    const sun = solarPosition(Date.now());
    for (const tile of tiles.values()) paint(tile, sun);
  }
  setInterval(refresh,5000);
  document.addEventListener('visibilitychange',refresh);
  layer.on('add remove', event => map.getContainer().classList.toggle('grey-line', event.type === 'add'));
  if (preferences.read('greyLine') !== false) layer.addTo(map);
  return layer;
}
