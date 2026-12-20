// Pantalla principal: cerca, ordenació i llista.
import { totsPunts, getFoto } from '../db.js';
import { h, insigniaGold, formatCarregadors, preuPrincipal, pla } from '../util/dom.js';
import { activarLliscar } from '../util/lliscar.js';
import { llegirPosicio, posicioGuardada, permisConcedit, distancia, formatDistancia } from '../util/geo.js';

// L'estat es manté mentre l'app és oberta (en tornar d'una fitxa no es perd).
const estat = { cerca: '', ordre: null, avisUbicacio: '' };

const ORDRES = { aprop: 'A prop', recents: 'Recents', nom: 'Nom' };

let urls = new Map();   // fotoId → URL d'objecte de la miniatura
let observador = null;

export async function render() {
  const punts = await totsPunts();

  if (!punts.length) {
    return h('div', { class: 'vista' },
      capcalera(),
      h('div', { class: 'buit' },
        h('div', { class: 'buit-icona' }, '⚡'),
        h('p', {}, 'Encara no tens cap punt guardat.'),
        h('a', { href: '#/nou', class: 'boto boto-primari' }, 'Afegeix el primer punt'),
        h('a', { href: '#/ajustos', class: 'boto' }, 'Importar una còpia')));
  }

  if (!estat.ordre) estat.ordre = posicioGuardada() || await permisConcedit() ? 'aprop' : 'recents';

  const ul = h('ul', { class: 'llista' });
  activarLliscar(ul);
  const info = h('p', { class: 'llista-info suau' });
  observador = new IntersectionObserver(carregarMinis, { rootMargin: '300px' });

  const pintar = () => {
    if (!observador) return; // la vista ja s'ha tancat
    const pos = estat.ordre === 'aprop' ? posicioGuardada() : null;
    const files = filtrar(punts).map((p) => ({ p, d: pos ? distancia(pos, p) : null }));
    ordenar(files);
    observador.disconnect();
    ul.replaceChildren(...files.map(fila));
    ul.querySelectorAll('img[data-foto]').forEach((img) => observador.observe(img));
    info.textContent = estat.avisUbicacio
      || (files.length === punts.length ? `${punts.length} punts` : `${files.length} de ${punts.length} punts`)
        + ' · llisca un punt cap a l\'esquerra per registrar una càrrega';
  };

  const demanarUbicacio = async () => {
    estat.avisUbicacio = 'Buscant la ubicació…';
    pintar();
    try {
      await llegirPosicio();
      estat.avisUbicacio = '';
    } catch (e) {
      estat.avisUbicacio = e.message;
    }
    pintar();
  };

  const segment = h('div', { class: 'segment', role: 'group', 'aria-label': 'Ordenació' },
    Object.entries(ORDRES).map(([clau, text]) => h('button', {
      'aria-pressed': String(estat.ordre === clau),
      onclick: (e) => {
        estat.ordre = clau;
        segment.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        if (clau === 'aprop' && !posicioGuardada()) demanarUbicacio();
        else { estat.avisUbicacio = ''; pintar(); }
      },
    }, text)));

  const cerca = h('input', {
    type: 'search', class: 'cerca', placeholder: 'Cerca per nom, operador, notes…',
    value: estat.cerca, autocomplete: 'off', 'aria-label': 'Cerca',
    oninput: (e) => { estat.cerca = e.target.value; pintar(); },
  });

  const vista = h('div', { class: 'vista' },
    capcalera(cerca, segment),
    ul, info,
    botoAjustos(),
    h('a', { href: '#/mapa', class: 'fab-mapa' }, '🗺 Mapa'),
    h('a', { href: '#/nou', class: 'fab', 'aria-label': 'Nou punt' }, '＋'));

  pintar();
  if (estat.ordre === 'aprop' && !posicioGuardada()) demanarUbicacio();
  return vista;
}

export function destroy() {
  observador?.disconnect();
  observador = null;
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = new Map();
}

// Botó rodó d'ajustos amb un engranatge en SVG (el caràcter ⚙︎ surt petit i canvia segons la font)
const ENGRANATGE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
  + '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>'
  + '<circle cx="12" cy="12" r="3"/></svg>';

function botoAjustos() {
  const a = h('a', { href: '#/ajustos', class: 'fab-ajustos', 'aria-label': 'Ajustos' });
  a.innerHTML = ENGRANATGE; // text fix del codi, no dades de l'usuari
  return a;
}

function capcalera(...extra) {
  return h('header', { class: 'cap' },
    h('h1', {}, 'Punts de càrrega'),
    extra);
}

function filtrar(punts) {
  const q = pla(estat.cerca.trim());
  return punts.filter((p) =>
    !q || pla(`${p.nom} ${p.operador} ${p.adreca} ${p.observacions}`).includes(q));
}

function ordenar(files) {
  if (estat.ordre === 'nom') files.sort((a, b) => a.p.nom.localeCompare(b.p.nom, 'ca'));
  else if (estat.ordre === 'aprop' && posicioGuardada()) files.sort((a, b) => a.d - b.d);
  else files.sort((a, b) => (b.p.actualitzat ?? '').localeCompare(a.p.actualitzat ?? ''));
}

function fila({ p, d }) {
  const primera = p.fotos[0];
  const mini = primera
    ? h('img', { alt: '', 'data-foto': primera, src: urls.get(primera) })
    : h('span', { class: 'mini-buida' }, '⚡');
  // Carregadors («2×60 + 3×7 kW») i preu principal; sense connectors
  const detalls = [formatCarregadors(p.carregadors, true), preuPrincipal(p)].filter(Boolean).join(' · ');
  return h('li', { class: 'fila-lliscant' },
    h('a', { href: `#/carrega/${p.id}`, class: 'accio-registrar', tabindex: '-1' }, '⚡ Registrar'),
    h('a', { href: `#/punt/${p.id}`, class: 'fila' },
      h('span', { class: 'mini' }, mini),
      h('span', { class: 'fila-cos' },
        h('span', { class: 'fila-nom' }, h('i', { class: `estat-punt e-${p.estat}`, title: p.estat }), p.nom),
        h('span', { class: 'fila-sub' }, detalls || p.operador || '—')),
      p.gold ? insigniaGold() : null,
      d != null ? h('span', { class: 'fila-dist' }, formatDistancia(d)) : null));
}

// Carrega la miniatura només quan la fila és a prop de la pantalla.
function carregarMinis(entrades) {
  for (const { isIntersecting, target } of entrades) {
    if (!isIntersecting) continue;
    observador?.unobserve(target);
    const id = target.dataset.foto;
    if (urls.has(id)) { target.src = urls.get(id); continue; }
    getFoto(id).then((f) => {
      if (!f?.mini || !observador) return;
      const u = URL.createObjectURL(f.mini);
      urls.set(id, u);
      target.src = u;
    }).catch(() => {});
  }
}
