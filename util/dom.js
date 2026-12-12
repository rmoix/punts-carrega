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

// Parella etiqueta-valor dins d'un <dl class="blocs">. Sense valor, no es mostra.
export const dada = (titol, valor) => (valor ? h('div', { class: 'bloc-dada' }, h('dt', {}, titol), h('dd', {}, valor)) : null);

// Pantalla per a un punt que no existeix
export const noTrobat = (titol) => h('div', { class: 'vista' }, barra(titol),
  h('div', { class: 'buit' }, h('p', {}, 'Aquest punt no existeix.'), h('a', { href: '#/', class: 'boto' }, 'Tornar a la llista')));

// Barra superior de les pantalles secundàries
export function barra(titol, esquerra, dreta) {
  return h('header', { class: 'barra' },
    esquerra ?? h('a', { href: '#/', class: 'barra-boto' }, '‹ Punts'),
    h('h1', { class: 'barra-titol' }, titol),
    dreta ?? h('span', { class: 'barra-boto' }));
}
