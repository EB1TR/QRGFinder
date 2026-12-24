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
  markersLayer = L.layerGroup().addTo(map);
  L.control.scale({imperial:false}).addTo(map);
  const tools = L.control({position:'topright'});
  tools.onAdd = () => {
    const bar = L.DomUtil.create('div','map-tools');
    L.DomEvent.disableClickPropagation(bar);
    for (const [label, action] of [
      ['Encuadrar', fitRoutes],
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
      html:'<span style="display:block;position:absolute;inset:0;border-radius:50%;background:'+fill+';box-shadow:0 0 12px '+colors[0]+'88"></span>'});
    let details = '';
    if (userLatLng) {
      const km = Math.round(haversineDistanceKm(...userLatLng,...point));
      details = km + ' km · ' + String(bearing(userLatLng,point)).padStart(3,'0') + '°';
      L.polyline(path, {color:colors[0], weight:groups.length > 12 ? 1.3 : 2.4,
        opacity:groups.length > 12 ? .55 : .97, interactive:false, className:'route'}).addTo(markersLayer);
    }
    const label = mapText(row.itu || row.location || row.station) +
      (items.length > 1 ? ' · ×' + items.length : '') +
      (details ? '<br><small>' + details + '</small>' : '');
    const popup = items.map(({row:r,point:p}) => {
      const range = userLatLng ? ' · ' + Math.round(haversineDistanceKm(...userLatLng,...p)) + ' km' : '';
      return '<b style="color:'+colorBySource(r.source)+'">'+mapText(r.source.toUpperCase())+
        '</b> · '+mapText(r.station)+'<br>'+r.freq.toFixed(1)+' kHz · '+mapText(r.location || r.itu)+range+
        '<br><small>'+p[0].toFixed(4)+', '+r.lon.toFixed(4)+'</small>';
    }).join('<hr>');
    L.marker(point,{icon,title:row.station || row.itu || ''})
      .bindTooltip(label,{permanent:groups.length <= 6 && map.getSize().x > 630,
        direction:map.latLngToContainerPoint(point).x > map.getSize().x/2 ? 'right':'left',
        offset:[0,0], opacity:1})
      .bindPopup(popup,{maxHeight:230}).addTo(markersLayer);
  }
  if (userLatLng) {
    const grid = document.getElementById('locatorInput').value.toUpperCase();
    const icon = L.divIcon({className:'site-dot receiver',iconSize:[18,18]});
    L.marker(userLatLng,{icon,zIndexOffset:1000,title:'Receptor '+grid})
      .bindTooltip('RX · '+mapText(grid),{permanent:true,direction:'top',offset:[0,-15],opacity:1})
      .addTo(markersLayer);
  }
}
