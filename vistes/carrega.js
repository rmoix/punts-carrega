// Registrar (#/carrega/:punt) o editar (#/carrega/:punt/:carrega) una càrrega:
// captures de les apps (operador, cotxe…) + OCR + dades. Cada captura omple els camps que encara són buits.
import { getPunt, desarPunt, getCarrega, desarCarrega, esborrarCarrega, carreguesDePunt } from '../db.js';
import { h, avis, titol, peu, noTrobat, numero, ambComa, enrere, avui } from '../util/dom.js';
import { reduirCaptura } from '../util/fotos.js';
import { llegirText, extreureDades, llegirDurada, derivades, formatEuros, formatKw } from '../util/carregues.js';

let urls = [];

// ISO → valor per a <input type="datetime-local"> (hora local)
const aLocal = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const text = (n) => (n == null ? '' : ambComa(n));

export async function render({ id, id2 }) {
  const [p, original] = await Promise.all([getPunt(id), id2 ? getCarrega(id2) : null]);
  if (!p || (id2 && !original)) return noTrobat(id2 ? 'Editar càrrega' : 'Registrar càrrega');

  const captures = [...(original?.captures ?? [])]; // [{ imatge, text }]

  // Camps (text, per poder escriure amb coma)
  const camp = (etiqueta, valor, atributs) => {
    const input = h('input', {
      type: 'text', inputmode: 'decimal', autocomplete: 'off', value: valor,
      oninput: () => { input.classList.remove('auto'); pintarCalcul(); }, ...atributs,
    });
    return { input, el: h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, etiqueta), input) };
  };
  const data = h('input', { type: 'datetime-local', value: aLocal(original?.data) });
  const energia = camp('Energia carregada (kWh)', text(original?.energiaKwh));
  const preu = camp('Preu total (€)', text(original?.preu));
  const durada = camp('Temps (h:mm o minuts)', original?.duradaMin != null ? formatDuradaCamp(original.duradaMin) : '', { inputmode: 'text' });
  const potencia = camp('Potència mitjana (kW)', text(original?.potenciaKw));
  const calcul = h('p', { class: 'suau' });

  function valors() {
    return {
      energiaKwh: numero(energia.input.value),
      preu: numero(preu.input.value),
      duradaMin: llegirDurada(durada.input.value),
      potenciaKw: numero(potencia.input.value),
    };
  }

  function pintarCalcul() {
    const { preuKwh, potenciaCalc } = derivades(valors());
    calcul.textContent = [
      preuKwh != null ? `${formatEuros(preuKwh)}/kWh` : null,
      potenciaCalc != null ? `potència mitjana calculada ${formatKw(potenciaCalc)}` : null,
    ].filter(Boolean).join(' · ');
  }

  // Captures + OCR
  const graella = h('div', { class: 'fotos-graella' });
  const estatOcr = h('p', { class: 'suau', hidden: true });
  const textOcr = h('pre', { class: 'text-ocr' });
  const detallsOcr = h('details', { class: 'detalls-ocr', hidden: true }, h('summary', {}, 'Text reconegut'), textOcr);
  const inFitxer = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: afegirCaptures });
  const botoCaptura = h('button', { class: 'boto boto-primari', onclick: () => inFitxer.click() }, '📷 Afegir foto o captura');

  function pintarCaptures() {
    urls.forEach((u) => URL.revokeObjectURL(u));
    urls = captures.map((x) => URL.createObjectURL(x.imatge));
    graella.replaceChildren(...captures.map((x, i) => h('div', { class: 'foto-item' },
      h('img', { class: 'captura-mini', src: urls[i], alt: `Captura ${i + 1}` }),
      h('div', { class: 'foto-botons' },
        h('button', { class: 'perill', 'aria-label': 'Treure la captura', onclick: () => treure(i) }, '✕ Treure')))));
    botoCaptura.textContent = captures.length ? '📷 Afegir una altra captura' : '📷 Afegir foto o captura';
    const textos = captures.map((x) => x.text).filter(Boolean);
    textOcr.textContent = textos.join('\n\n────────\n\n');
    detallsOcr.hidden = !textos.length;
  }

  // Treure una captura no buida els camps: les dades ja hi són i es poden corregir a mà
  function treure(i) {
    captures.splice(i, 1);
    pintarCaptures();
  }

  async function afegirCaptures(e) {
    const fitxers = [...e.target.files];
    e.target.value = '';
    if (!fitxers.length) return;
    botoCaptura.disabled = true;
    estatOcr.hidden = false;
    let omplerts = 0;
    // D'una en una: menys memòria a l'iPhone, i cada captura veu els camps que ha omplert l'anterior
    for (const [i, fitxer] of fitxers.entries()) {
      const de = fitxers.length > 1 ? ` (${i + 1}/${fitxers.length})` : '';
      try {
        estatOcr.textContent = `Preparant la imatge${de}…`;
        const captura = { imatge: await reduirCaptura(fitxer), text: '' };
        captures.push(captura);
        pintarCaptures();
        estatOcr.textContent = `Llegint el text${de}…`;
        captura.text = await llegirText(captura.imatge, (x) => { estatOcr.textContent = `Llegint el text${de}… ${Math.round(x * 100)} %`; });
        pintarCaptures();
        omplerts += omplir(extreureDades(captura.text));
      } catch (err) {
        estatOcr.textContent = `${err.message} Pots entrar les dades a mà.`;
        botoCaptura.disabled = false;
        return;
      }
    }
    const buits = [energia, preu, durada, potencia].filter((c) => !c.input.value.trim()).length;
    estatOcr.textContent = (omplerts
      ? `S'han omplert ${omplerts} ${omplerts === 1 ? 'camp' : 'camps'} (en verd). Revisa'ls abans de desar.`
      : 'No s\'ha trobat cap dada nova.')
      + (buits ? ` Si en falta alguna, afegeix una altra captura o entra-la a mà.` : '');
    botoCaptura.disabled = false;
  }

  // Omple els camps buits amb el que ha trobat l'OCR (no trepitja res del que ja hi ha). Retorna quants n'ha omplert.
  function omplir(d) {
    let n = 0;
    const posar = (c, valor, t) => {
      if (valor == null || c.input.value.trim()) return;
      c.input.value = t;
      c.input.classList.add('auto');
      n += 1;
    };
    posar(energia, d.energiaKwh, text(d.energiaKwh));
    posar(preu, d.preu, text(d.preu));
    posar(durada, d.duradaMin, formatDuradaCamp(d.duradaMin));
    posar(potencia, d.potenciaKw, text(d.potenciaKw));
    pintarCalcul();
    return n;
  }

  // Desar
  const botoDesar = h('button', { class: 'boto boto-primari', onclick: desar }, 'Desar');
  async function desar() {
    const v = valors();
    if (v.energiaKwh == null && v.preu == null && v.duradaMin == null) {
      avis('Omple almenys l\'energia, el preu o el temps.');
      return;
    }
    botoDesar.disabled = true;
    try {
      const ara = new Date().toISOString();
      const carrega = {
        ...original, id: original?.id ?? crypto.randomUUID(), puntId: id, ...v,
        data: data.value ? new Date(data.value).toISOString() : ara,
        captures,
        creat: original?.creat ?? ara, actualitzat: ara,
      };
      // La captura única d'abans de la v15 ja és a `captures`: no cal guardar-la dues vegades
      delete carrega.captura;
      delete carrega.textOcr;
      await desarCarrega(carrega);
      await actualitzarDarreraVisita(p, carrega);
      enrere(`#/punt/${id}`);
      avis(original ? 'Càrrega desada' : 'Càrrega registrada');
    } catch (err) {
      avis(err.message);
      botoDesar.disabled = false;
    }
  }

  async function esborrar() {
    if (!confirm('Vols esborrar aquesta càrrega? No es pot desfer.')) return;
    try {
      await esborrarCarrega(original.id);
      enrere(`#/punt/${id}`);
      avis('Càrrega esborrada');
    } catch (err) {
      avis(err.message);
    }
  }

  pintarCaptures();
  pintarCalcul();

  return h('div', { class: 'vista' },
    titol(original ? 'Editar càrrega' : 'Registrar càrrega'),
    h('p', { class: 'subtitol' }, p.nom),
    h('div', { class: 'contingut' },
      h('section', { class: 'targeta' },
        h('h2', {}, 'Captures'),
        original ? null : h('p', { class: 'suau' }, 'Fes una foto o tria captures de pantalla amb el resum de la càrrega (app de l\'operador, del cotxe…). Pots afegir-ne diverses: cada una omple els camps que falten.'),
        graella, botoCaptura, inFitxer, estatOcr, detallsOcr),
      h('section', { class: 'targeta' },
        h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, 'Data i hora'), data),
        energia.el, preu.el, durada.el, potencia.el, calcul),
      original ? h('button', { class: 'boto boto-perill boto-ample', onclick: esborrar }, 'Esborrar càrrega') : null),
    peu(h('button', { class: 'boto', onclick: () => enrere(`#/punt/${id}`) }, 'Cancel·lar'), botoDesar));
}

export function destroy() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
}

// La data de la càrrega més recent passa a ser la darrera visita del punt
async function actualitzarDarreraVisita(p, carrega) {
  const [mesRecent] = await carreguesDePunt(p.id);
  if (mesRecent?.id !== carrega.id) return;
  await desarPunt({ ...p, darreraVisita: avui(new Date(carrega.data)), actualitzat: new Date().toISOString() });
}

// Minuts → «0:41» per al camp de text
const formatDuradaCamp = (min) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
