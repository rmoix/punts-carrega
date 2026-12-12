// Còpies de seguretat, emmagatzematge i versió.
import { comptar } from '../db.js';
import { h, avis, titol, peu, botoTornar, dada, dataLlegible, ambComa } from '../util/dom.js';
import { versioInstallada, buscarActualitzacio, calRecarregar } from '../util/versio.js';
import { prepararCopia, compartirCopia, llegirCopia, aplicarCopia, darreraExportacio } from '../util/copia.js';

const DIES_AVIS = 30;

export async function render() {
  const [recompte, espai, persistent, versio] = await Promise.all([
    comptar(),
    navigator.storage?.estimate?.().catch(() => null),
    navigator.storage?.persisted?.().catch(() => null),
    versioInstallada(),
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
  const versioEl = h('span', {}, versio ?? '—');
  const botoRecarregar = h('button', { class: 'boto boto-primari', hidden: !calRecarregar(), onclick: () => location.reload() }, 'Recarregar ara');
  const botoBuscar = h('button', { class: 'boto', onclick: buscar }, 'Buscar actualització');
  if (calRecarregar()) estatVersio.textContent = 'Hi ha una versió nova instal·lada. Recarrega per començar a fer-la servir.';

  async function buscar() {
    botoBuscar.disabled = true;
    estatVersio.className = 'suau';
    estatVersio.textContent = 'Buscant…';
    try {
      const r = await buscarActualitzacio((t) => { estatVersio.textContent = t; });
      versioEl.textContent = r.installada ?? '—';
      if (r.nova) {
        estatVersio.textContent = `Versió ${r.installada ?? r.publicada ?? 'nova'} instal·lada. Recarrega per començar a fer-la servir.`;
        botoRecarregar.hidden = false;
      } else if (r.publicada && r.installada && r.publicada !== r.installada) {
        // El servidor ja té la nova però l'iPhone encara rep la vella (memòria cau de GitHub Pages)
        estatVersio.className = 'avis-inline';
        estatVersio.textContent = `S'ha publicat la ${r.publicada}, però encara no arriba a l'iPhone. Torna-ho a provar d'aquí a uns minuts.`;
      } else {
        estatVersio.textContent = `Ja tens la darrera versió (${r.installada ?? r.publicada ?? '—'}).`;
      }
    } catch (err) {
      estatVersio.className = 'avis-inline';
      estatVersio.textContent = navigator.onLine === false ? 'No hi ha connexió.' : `No s'ha pogut comprovar: ${err.message}`;
    } finally {
      botoBuscar.disabled = false;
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
        h('dl', { class: 'blocs' }, dada('Versió', versioEl)),
        h('div', { class: 'accions' }, botoBuscar, botoRecarregar),
        estatVersio)),
    peu(botoTornar()));
}

const mida = (b = 0) => (b < 1e9 ? `${ambComa((b / 1e6).toFixed(1))} MB` : `${ambComa((b / 1e9).toFixed(1))} GB`);
