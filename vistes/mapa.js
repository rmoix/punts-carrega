// Mapa amb tots els punts (Leaflet + OpenStreetMap). Només funciona amb connexió:
// la llibreria i les tessel·les es carreguen de la xarxa i només en aquesta pantalla.
import { totsPunts, ESTATS, MEDALLES } from '../db.js';
import { h, peu, botoTornar, ambComa } from '../util/dom.js';
import { llegirPosicio, posicioGuardada } from '../util/geo.js';

const CDN = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/';
const SRI_JS = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
const SRI_CSS = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
const COLORS = { funciona: '#1fb877', 'no-funciona': '#e5484d', desconegut: '#9aa0a8' };

let mapa = null;
let leaflet = null;

// Carrega Leaflet un sol cop per sessió
function carregarLeaflet() {
  leaflet ??= new Promise((resol, rebutja) => {
    const atributs = { crossOrigin: 'anonymous', referrerPolicy: 'no-referrer' };
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${CDN}leaflet.css`, integrity: SRI_CSS, ...atributs }));
    const s = Object.assign(document.createElement('script'), { src: `${CDN}leaflet.js`, integrity: SRI_JS, ...atributs });
    s.onload = () => resol(window.L);
    s.onerror = () => { leaflet = null; rebutja(new Error('No s\'ha pogut carregar el mapa.')); };
    document.head.append(s);
  });
  return leaflet;
}

export async function render() {
  const punts = await totsPunts();
  const contenidor = h('div', { class: 'mapa' });
  const missatge = h('p', { class: 'mapa-missatge', hidden: true });
  const botoOn = h('button', { class: 'boto', onclick: () => centrar(true) }, '◎ On sóc');
  const vista = h('div', { class: 'vista vista-mapa' }, contenidor, missatge, peu(botoTornar(), botoOn));

  let jo = null; // marcador de la posició actual

  async function centrar(moure) {
    try {
      const pos = await llegirPosicio({ forcar: moure });
      if (!mapa) return;
      jo?.remove();
      jo = window.L.circleMarker([pos.lat, pos.lon], { radius: 8, color: '#fff', weight: 3, fillColor: '#2f7cf6', fillOpacity: 1 }).addTo(mapa);
      if (moure) mapa.setView([pos.lat, pos.lon], Math.max(mapa.getZoom(), 14));
    } catch (e) {
      if (moure) mostrar(e.message);
    }
  }

  function mostrar(text) {
    missatge.textContent = text;
    missatge.hidden = false;
  }

  if (!navigator.onLine) {
    mostrar('El mapa necessita connexió. La llista funciona igualment sense xarxa.');
    botoOn.disabled = true;
    return vista;
  }

  // Leaflet necessita el contenidor dins del document: es crea just després de pintar la vista.
  carregarLeaflet().then((L) => requestAnimationFrame(() => {
    if (!contenidor.isConnected) return;
    mapa = L.map(contenidor, { zoomControl: false, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapa);

    const marcadors = punts.map((p) => L.circleMarker([p.lat, p.lon], {
      radius: 11, color: '#fff', weight: 2.5, fillColor: COLORS[p.estat] ?? COLORS.desconegut, fillOpacity: 1,
    }).bindPopup(popup(p)).addTo(mapa));

    const pos = posicioGuardada();
    if (marcadors.length) mapa.fitBounds(L.featureGroup(marcadors).getBounds(), { padding: [40, 40], maxZoom: 15 });
    else if (pos) mapa.setView([pos.lat, pos.lon], 14);
    else mapa.setView([41.6, 1.8], 8); // Catalunya
    centrar(false);
  })).catch((e) => mostrar(e.message));

  return vista;
}

export function destroy() {
  mapa?.remove();
  mapa = null;
}

function popup(p) {
  const detalls = [...p.connectors, p.potenciaKw ? `${ambComa(p.potenciaKw)} kW` : null].filter(Boolean).join(' · ');
  return h('div', { class: 'mapa-popup' },
    h('strong', {}, MEDALLES[p.medalla] ? `${MEDALLES[p.medalla].icona} ` : '', p.nom),
    detalls ? h('span', {}, detalls) : null,
    p.estat !== 'desconegut' ? h('span', {}, ESTATS[p.estat]) : null,
    h('a', { href: `#/punt/${p.id}`, class: 'boto boto-primari boto-petit' }, 'Veure fitxa'));
}
