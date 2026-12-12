// Pantalla principal: cerca, filtres (ciutat i medalla d'or), ordenació i llista.
import { totsPunts, getFoto, MEDALLES } from '../db.js';
import { h, pla, ambComa } from '../util/dom.js';
import { activarLliscar } from '../util/lliscar.js';
import { llegirPosicio, posicioGuardada, permisConcedit, distancia, formatDistancia } from '../util/geo.js';

// L'estat es manté mentre l'app és oberta (en tornar d'una fitxa no es perd).
const estat = { cerca: '', filtres: new Set(), ordre: null, avisUbicacio: '' };

// Filtres. Les ciutats es decideixen per la ubicació: un punt és de la ciutat
// el centre de la qual té més a prop, si és a menys de RADI_CIUTAT.
const CIUTATS = {
  TERRASSA: { lat: 41.5632, lon: 2.0089 },
  SABADELL: { lat: 41.5463, lon: 2.1086 },
};
const RADI_CIUTAT = 8000; // metres
const FILTRES = [...Object.keys(CIUTATS), 'GOLD'];

function ciutatDe(p) {
  const [nom, d] = Object.entries(CIUTATS)
    .map(([nom, c]) => [nom, distancia(c, p)])
    .sort((a, b) => a[1] - b[1])[0];
  return d <= RADI_CIUTAT ? nom : null;
}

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

  const xips = h('div', { class: 'xips xips-desplacables' },
    FILTRES.map((c) => h('button', {
      class: 'xip', 'aria-pressed': String(estat.filtres.has(c)),
      onclick: (e) => {
        estat.filtres.has(c) ? estat.filtres.delete(c) : estat.filtres.add(c);
        e.currentTarget.setAttribute('aria-pressed', String(estat.filtres.has(c)));
        pintar();
      },
    }, c)));

  const cerca = h('input', {
    type: 'search', class: 'cerca', placeholder: 'Cerca per nom, operador, notes…',
    value: estat.cerca, autocomplete: 'off', 'aria-label': 'Cerca',
    oninput: (e) => { estat.cerca = e.target.value; pintar(); },
  });

  const vista = h('div', { class: 'vista' },
    capcalera(cerca, xips, segment),
    ul, info,
    h('a', { href: '#/ajustos', class: 'fab-ajustos', 'aria-label': 'Ajustos' }, '⚙︎'),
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

function capcalera(...extra) {
  return h('header', { class: 'cap' },
    h('h1', {}, 'Punts de càrrega'),
    extra);
}

function filtrar(punts) {
  const q = pla(estat.cerca.trim());
  const ciutats = Object.keys(CIUTATS).filter((c) => estat.filtres.has(c));
  return punts.filter((p) =>
    // Ciutats: qualsevol de les marcades. GOLD: a més, ha de tenir medalla d'or.
    (!ciutats.length || ciutats.includes(ciutatDe(p)))
    && (!estat.filtres.has('GOLD') || p.medalla === 'or')
    && (!q || pla(`${p.nom} ${p.operador} ${p.adreca} ${p.observacions}`).includes(q)));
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
  const detalls = [...p.connectors, p.potenciaKw ? `${ambComa(p.potenciaKw)} kW` : null].filter(Boolean).join(' · ');
  const medalla = MEDALLES[p.medalla];
  return h('li', { class: 'fila-lliscant' },
    h('a', { href: `#/carrega/${p.id}`, class: 'accio-registrar', tabindex: '-1' }, '⚡ Registrar'),
    h('a', { href: `#/punt/${p.id}`, class: 'fila' },
      h('span', { class: 'mini' }, mini),
      h('span', { class: 'fila-cos' },
        h('span', { class: 'fila-nom' }, h('i', { class: `estat-punt e-${p.estat}`, title: p.estat }), p.nom),
        h('span', { class: 'fila-sub' }, detalls || p.operador || '—')),
      medalla ? h('span', { class: 'fila-medalla', role: 'img', 'aria-label': `Medalla ${medalla.nom}`, title: medalla.descripcio }, medalla.icona) : null,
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
