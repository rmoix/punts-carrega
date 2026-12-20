// Petites ajudes per construir la interfície sense frameworks.

const PROPIETATS = new Set(['value', 'checked', 'disabled', 'hidden', 'textContent']);

// h('a', { href: '#/', class: 'boto' }, 'Text', fill, …)
export function h(etiqueta, atributs = {}, ...fills) {
  const el = document.createElement(etiqueta);
  if (etiqueta === 'button') el.type = 'button'; // mai envia formularis per accident
  for (const [k, v] of Object.entries(atributs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (PROPIETATS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  afegir(el, fills);
  return el;
}

function afegir(el, fills) {
  for (const f of fills) {
    if (f == null || f === false) continue;
    if (Array.isArray(f)) afegir(el, f);
    else el.append(f instanceof Node ? f : String(f));
  }
}

// Avís breu a la part de baix. Amb `accio`, es queda fins que es toca.
export function avis(text, { accio, fer, durada = 2600 } = {}) {
  document.querySelector('.avis-flotant')?.remove();
  const el = h('div', { class: 'avis-flotant', role: 'status' }, h('span', {}, text));
  if (accio) el.append(h('button', { onclick: () => { el.remove(); fer?.(); } }, accio));
  document.body.append(el);
  if (durada) setTimeout(() => el.remove(), durada);
}

// Normalitza text per cercar: minúscules i sense accents.
export const pla = (t) => (t ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

const dosDigits = (n) => String(n).padStart(2, '0');

// Data local en format AAAA-MM-DD
export const avui = (d = new Date()) => `${d.getFullYear()}-${dosDigits(d.getMonth() + 1)}-${dosDigits(d.getDate())}`;
export const araHora = (d = new Date()) => `${avui(d)} ${dosDigits(d.getHours())}:${dosDigits(d.getMinutes())}`;

export function dataLlegible(valor) {
  if (!valor) return '';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? new Date(`${valor}T12:00`) : new Date(valor);
  return isNaN(d) ? valor : d.toLocaleDateString('ca', { day: 'numeric', month: 'long', year: 'numeric' });
}

// "7,4" → 7.4 ; buit → null
export function numero(text) {
  const n = parseFloat(String(text ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export const ambComa = (n) => String(n).replace('.', ',');

// «12 de desembre del 2026, 13:20»
export const dataHora = (iso) =>
  `${dataLlegible(iso)}, ${new Date(iso).toLocaleTimeString('ca', { hour: '2-digit', minute: '2-digit' })}`;

// Navegació: torna enrere si la pantalla anterior és la de destí, així no s'acumula historial.
let rutaAnterior = null;
let rutaActual = null;
export function registrarRuta(hash) {
  rutaAnterior = rutaActual;
  rutaActual = hash;
}
export function tornar(desti) {
  if (rutaAnterior === desti) history.back();
  else location.replace(desti);
}
// Torna a la pantalla anterior, sigui quina sigui (o a `perDefecte` si s'ha entrat directament)
export function enrere(perDefecte) {
  if (rutaAnterior) history.back();
  else location.replace(perDefecte);
}

// Parella etiqueta-valor dins d'un <dl class="blocs">. Sense valor, no es mostra.
export const dada = (titol, valor) => (valor ? h('div', { class: 'bloc-dada' }, h('dt', {}, titol), h('dd', {}, valor)) : null);

// Pantalla per a un punt que no existeix
export const noTrobat = (text) => h('div', { class: 'vista' }, titol(text),
  h('div', { class: 'buit' }, h('p', {}, 'Aquest punt no existeix.'), h('a', { href: '#/', class: 'boto' }, 'Tornar a la llista')));

// Títol de les pantalles secundàries. No és fix: a dalt l'iOS desenfoca el que queda
// sota la barra d'estat, així que els botons van a la barra de baix (peu()).
export const titol = (text) => h('h1', { class: 'titol' }, text);

// Barra fixa de baix, a l'abast del polze
export const peu = (...botons) => h('nav', { class: 'peu-fix' }, botons);
export const botoTornar = () => h('a', { href: '#/', class: 'boto' }, '‹ Punts');

// Preu: si només s'escriu un número, s'hi afegeix la unitat
export const UNITAT_PREU = '€/kWh';
export function preuAmbUnitat(text) {
  const t = (text ?? '').trim();
  return /^\d+([.,]\d+)?$/.test(t) ? `${ambComa(t)} ${UNITAT_PREU}` : t;
}

// Preu principal d'un punt (el marcat amb el tick); si és buit, l'altre.
export function preuPrincipal(p) {
  const [a, b] = p.preuPrincipal === 'lenta' ? [p.preuLenta, p.preuRapida] : [p.preuRapida, p.preuLenta];
  return a || b || '';
}

// Insígnia GOLD: punt espectacular (es marca a mà)
export const insigniaGold = () => h('span', { class: 'gold', title: 'Punt espectacular' }, 'GOLD');

// Carregadors, del més potent al menys: «2 × 60 kW · 3 × 7 kW».
// Compacte (llista i mapa): «2×60 + 3×7 kW»; si només n'hi ha un, «60 kW».
export function formatCarregadors(llista = [], compacte = false) {
  const ord = [...llista].sort((a, b) => b.kw - a.kw);
  if (!ord.length) return '';
  if (!compacte) return ord.map((r) => `${r.quantitat} × ${ambComa(r.kw)} kW`).join(' · ');
  return `${ord.map((r) => `${r.quantitat > 1 ? `${r.quantitat}×` : ''}${ambComa(r.kw)}`).join(' + ')} kW`;
}
