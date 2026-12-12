// Arrencada, navegador de rutes amb hash i registre del service worker.
import * as llista from './vistes/llista.js';
import * as fitxa from './vistes/fitxa.js';
import * as formulari from './vistes/formulari.js';
import * as ajustos from './vistes/ajustos.js';
import * as mapa from './vistes/mapa.js';
import * as carrega from './vistes/carrega.js';
import { h, avis, registrarRuta } from './util/dom.js';

const RUTES = [
  [/^\/?$/, llista],
  [/^\/punt\/([\w-]+)$/, fitxa],
  [/^\/nou$/, formulari],
  [/^\/editar\/([\w-]+)$/, formulari],
  [/^\/ajustos$/, ajustos],
  [/^\/mapa$/, mapa],
  [/^\/carrega\/([\w-]+)(?:\/([\w-]+))?$/, carrega],
];

const app = document.getElementById('app');
let vistaActual = null;
let torn = 0;
let scrollLlista = 0;

async function navegar() {
  const ruta = location.hash.slice(1) || '/';
  const meu = ++torn;
  registrarRuta(`#${ruta}`);

  if (vistaActual === llista) scrollLlista = scrollY;
  vistaActual?.destroy?.();
  vistaActual = null;

  const coincidencia = RUTES.map(([re, vista]) => [ruta.match(re), vista]).find(([m]) => m);
  if (!coincidencia) return location.replace('#/');
  const [m, vista] = coincidencia;

  try {
    const el = await vista.render({ id: m[1], id2: m[2] });
    if (meu !== torn) return; // ja s'ha navegat a una altra pantalla
    app.replaceChildren(el);
    vistaActual = vista;
    scrollTo(0, vista === llista ? scrollLlista : 0);
  } catch (e) {
    console.error(e);
    if (meu !== torn) return;
    app.replaceChildren(h('div', { class: 'buit' },
      h('p', {}, 'Alguna cosa ha fallat.'),
      h('p', { class: 'suau' }, e.message),
      h('a', { href: '#/', class: 'boto' }, 'Tornar a la llista')));
  }
}

addEventListener('hashchange', navegar);
navegar();

// Service worker: offline i avís d'actualització
if ('serviceWorker' in navigator) {
  const teniaControl = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW no registrat', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (teniaControl) avis('Hi ha una versió nova', { accio: 'Recarregar', fer: () => location.reload(), durada: 0 });
  });
}
