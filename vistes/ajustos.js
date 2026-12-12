// Còpies de seguretat, emmagatzematge i versió.
import { comptar } from '../db.js';
import { h, avis, titol, peu, botoTornar, dada, dataLlegible, ambComa } from '../util/dom.js';
import { prepararCopia, compartirCopia, llegirCopia, aplicarCopia, darreraExportacio } from '../util/copia.js';

const DIES_AVIS = 30;

export async function render() {
  const [recompte, espai, persistent, versio] = await Promise.all([
    comptar(),
    navigator.storage?.estimate?.().catch(() => null),
    navigator.storage?.persisted?.().catch(() => null),
    versioSW(),
  ]);

  // Exportar
  const estatExport = h('p');
  const pintarExport = () => {
    const d = darreraExportacio();
    const dies = Math.floor((Date.now() - new Date(d ?? 0)) / 864e5);
    const vella = dies > DIES_AVIS && recompte.punts > 0;
    estatExport.className = vella ? 'avis-inline' : 'suau';
    estatExport.textContent = (d ? `Darrera exportació: ${dataLlegible(d)}.` : 'Encara no has exportat cap còpia.')
      + (d && vella ? ` Fa ${dies} dies: convé fer-ne una de nova.` : '');
  };
  pintarExport();

  const desarFitxer = async (fitxer) => {
    if (await compartirCopia(fitxer)) { pintarExport(); avis('Còpia exportada'); }
  };

  const accions = h('div', { class: 'accions' });
  const botoExport = h('button', { class: 'boto boto-primari', onclick: exportar }, 'Exportar còpia');

  async function exportar() {
    botoExport.disabled = true;
    let fitxer;
    try {
      fitxer = await prepararCopia();
      await desarFitxer(fitxer);
    } catch (e) {
      // Si l'iOS no deixa compartir després d'esperar a preparar la còpia, cal un segon toc.
      if (fitxer && e.name === 'NotAllowedError') {
        accions.prepend(h('button', {
          class: 'boto boto-primari',
          onclick: (ev) => { ev.currentTarget.remove(); desarFitxer(fitxer).catch((err) => avis(err.message)); },
        }, 'Desar la còpia'));
      } else avis(e.message);
    } finally {
      botoExport.disabled = false;
    }
  }

  // Importar
  const zonaImport = h('div');
  const inFitxer = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: triarFitxer });
  const missatge = (text, classe = '') => zonaImport.replaceChildren(h('p', { class: classe }, text));

  async function triarFitxer(e) {
    const fitxer = e.target.files[0];
    e.target.value = '';
    if (!fitxer) return;
    try {
      const dades = await llegirCopia(fitxer);
      zonaImport.replaceChildren(h('div', { class: 'targeta targeta-interior' },
        h('p', {}, `${dades.punts.length} punts i ${dades.fotos.length} fotos, exportada el ${dataLlegible(dades.exportat)}.`),
        h('div', { class: 'accions' },
          h('button', { class: 'boto boto-primari', onclick: () => importar(dades, false) }, 'Fusionar'),
          h('button', { class: 'boto boto-perill', onclick: () => importar(dades, true) }, 'Substituir-ho tot'),
          h('button', { class: 'boto', onclick: () => zonaImport.replaceChildren() }, 'Cancel·lar'))));
    } catch (err) {
      missatge(err.message, 'avis-inline');
    }
  }

  async function importar(dades, substituir) {
    if (substituir && !(confirm('S\'esborraran TOTS els punts i fotos d\'aquest iPhone i es posarà el contingut de la còpia. Continuar?')
      && confirm('N\'estàs segur? No es pot desfer.'))) return;
    missatge('Important…', 'suau');
    try {
      const r = await aplicarCopia(dades, { substituir, progres: (i, n) => missatge(`Important fotos ${i}/${n}…`, 'suau') });
      missatge(`Fet: ${r.punts} punts, ${r.fotos} fotos i ${r.carregues} càrregues importats${r.ignorats ? ` (${r.ignorats} ja eren al dia)` : ''}.`);
      recompteEl.textContent = textRecompte(await comptar());
    } catch (err) {
      missatge(`No s'ha pogut importar: ${err.message}`, 'avis-inline');
    }
  }

  accions.append(botoExport, h('button', { class: 'boto', onclick: () => inFitxer.click() }, 'Importar còpia'), inFitxer);

  // Emmagatzematge i versió
  const textRecompte = (n) => `${n.punts} punts · ${n.fotos} fotos · ${n.carregues} càrregues`;
  const recompteEl = h('span', {}, textRecompte(recompte));
  const estatVersio = h('p', { class: 'suau' });

  async function buscarActualitzacio() {
    estatVersio.textContent = 'Buscant…';
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      await reg.update();
      estatVersio.textContent = reg.installing ? 'S\'està instal·lant una versió nova…' : 'Ja tens la darrera versió.';
    } catch {
      estatVersio.textContent = 'No s\'ha pogut comprovar. Tens connexió?';
    }
  }

  return h('div', { class: 'vista' },
    titol('Ajustos'),
    h('div', { class: 'contingut' },
      h('section', { class: 'targeta' },
        h('h2', {}, 'Còpia de seguretat'),
        h('p', {}, 'Les dades només són en aquest iPhone. Desa una còpia a Fitxers o a iCloud Drive de tant en tant.'),
        estatExport, accions, zonaImport),
      h('section', { class: 'targeta' },
        h('h2', {}, 'Emmagatzematge'),
        h('dl', { class: 'blocs' },
          dada('Dades', recompteEl),
          espai && dada('Espai utilitzat', `${mida(espai.usage)} de ${mida(espai.quota)}`),
          dada('Emmagatzematge persistent', persistent == null ? 'No disponible' : persistent ? 'Sí' : 'Encara no (es demana en desar un punt)'))),
      h('section', { class: 'targeta' },
        h('h2', {}, 'App'),
        h('dl', { class: 'blocs' }, dada('Versió', versio ?? '—')),
        h('div', { class: 'accions' }, h('button', { class: 'boto', onclick: buscarActualitzacio }, 'Buscar actualització')),
        estatVersio)),
    peu(botoTornar()));
}

const mida = (b = 0) => (b < 1e9 ? `${ambComa((b / 1e6).toFixed(1))} MB` : `${ambComa((b / 1e9).toFixed(1))} GB`);

// Demana la versió al service worker actiu.
function versioSW() {
  const sw = navigator.serviceWorker?.controller;
  if (!sw) return null;
  return new Promise((resol) => {
    const canal = new MessageChannel();
    canal.port1.onmessage = (e) => resol(e.data);
    sw.postMessage('versio', [canal.port2]);
    setTimeout(() => resol(null), 1000);
  });
}
