// Actualitzacions de l'app: registre del service worker, comprovacions i instal·lació.
// A l'iPhone una PWA gairebé mai es tanca del tot: per això també es comprova en tornar-hi.
import { avis } from './dom.js';

const URL_SW = './sw.js';
const CADA = 10 * 60 * 1000; // en tornar a l'app, com a molt una comprovació cada 10 minuts

let ultimaComprovacio = 0;
let pendentRecarregar = false; // hi ha una versió nova activa però la pàgina encara és la vella

export const calRecarregar = () => pendentRecarregar;

export function registrar() {
  if (!('serviceWorker' in navigator)) return;
  const teniaControl = !!navigator.serviceWorker.controller;
  // updateViaCache: 'none' → el sw.js es demana sempre a la xarxa, sense la memòria cau HTTP
  navigator.serviceWorker.register(URL_SW, { updateViaCache: 'none' }).catch((e) => console.warn('SW no registrat', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!teniaControl || pendentRecarregar) return;
    pendentRecarregar = true;
    if (location.hash === '#/ajustos') return; // allà ja surt el botó «Recarregar ara»
    avis('Hi ha una versió nova', { accio: 'Recarregar', fer: () => location.reload(), durada: 0 });
  });
  ultimaComprovacio = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - ultimaComprovacio < CADA) return;
    ultimaComprovacio = Date.now();
    navigator.serviceWorker.getRegistration().then((reg) => reg?.update()).catch(() => {});
  });
}

// Versió del service worker que controla l'app ara mateix
export function versioInstallada() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return Promise.resolve(null);
  return new Promise((resol) => {
    const canal = new MessageChannel();
    canal.port1.onmessage = (e) => resol(e.data);
    sw.postMessage('versio', [canal.port2]);
    setTimeout(() => resol(null), 1000);
  });
}

// Versió publicada al servidor (es llegeix el sw.js sense cap memòria cau)
async function versioPublicada() {
  const r = await fetch(`${URL_SW}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.text()).match(/const VERSIO = '([^']+)'/)?.[1] ?? null;
}

// Espera que un service worker nou quedi actiu (o falli)
const activat = (sw) => new Promise((resol) => {
  const mirar = () => {
    if (sw.state === 'activated' || sw.state === 'redundant') resol(sw.state === 'activated');
  };
  sw.addEventListener('statechange', mirar);
  mirar();
});

// Busca una versió nova i, si n'hi ha, la instal·la. `progres(text)` informa del pas.
// Retorna { installada, publicada, nova } (nova = s'ha instal·lat i cal recarregar).
export async function buscarActualitzacio(progres) {
  if (!('serviceWorker' in navigator)) throw new Error('Aquest navegador no admet actualitzacions.');
  ultimaComprovacio = Date.now();
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error('L\'app no està instal·lada correctament. Torna-la a obrir.');
  const publicada = await versioPublicada();
  let installada = await versioInstallada();
  if (pendentRecarregar) return { installada, publicada, nova: true };

  await reg.update();
  const nou = reg.installing ?? reg.waiting;
  if (nou) {
    progres?.(`Instal·lant la versió ${publicada ?? 'nova'}…`);
    if (!await activat(nou)) throw new Error('La instal·lació ha fallat. Torna-ho a provar.');
    pendentRecarregar = true;
    installada = await versioInstallada();
  }
  return { installada, publicada, nova: pendentRecarregar };
}
