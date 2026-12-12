// Registrar una càrrega en un punt (#/carrega/:id): captura de l'app + OCR + dades.
import { getPunt, desarCarrega } from '../db.js';
import { h, avis, titol, peu, noTrobat, numero, ambComa, enrere } from '../util/dom.js';
import { reduirCaptura } from '../util/fotos.js';
import { llegirText, extreureDades, llegirDurada, derivades, formatEuros, formatKw } from '../util/carregues.js';

let urlCaptura = null;

// Data i hora locals per a <input type="datetime-local">
const araLocal = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export async function render({ id }) {
  const p = await getPunt(id);
  if (!p) return noTrobat('Registrar càrrega');

  const registre = { captura: null, textOcr: '' };

  // Camps (text, per poder escriure amb coma)
  const camp = (etiqueta, atributs) => {
    const input = h('input', {
      type: 'text', inputmode: 'decimal', autocomplete: 'off',
      oninput: () => { input.classList.remove('auto'); pintarCalcul(); }, ...atributs,
    });
    return { input, el: h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, etiqueta), input) };
  };
  const data = h('input', { type: 'datetime-local', value: araLocal() });
  const energia = camp('Energia carregada (kWh)', { placeholder: 'p. ex. 23,4' });
  const preu = camp('Preu total (€)', { placeholder: 'p. ex. 11,49' });
  const durada = camp('Temps (h:mm o minuts)', { inputmode: 'text', placeholder: 'p. ex. 0:41' });
  const potencia = camp('Potència mitjana (kW)', { placeholder: 'p. ex. 34' });
  const nota = h('textarea', { rows: 3, class: 'visita-nota', placeholder: 'Nota opcional' });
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

  // Captura + OCR
  const imatge = h('img', { class: 'captura', alt: 'Captura de la càrrega', hidden: true });
  const estatOcr = h('p', { class: 'suau', hidden: true });
  const textOcr = h('pre', { class: 'text-ocr' });
  const detallsOcr = h('details', { class: 'detalls-ocr', hidden: true }, h('summary', {}, 'Text reconegut'), textOcr);
  const inFitxer = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: triarCaptura });
  const botoCaptura = h('button', { class: 'boto boto-primari', onclick: () => inFitxer.click() }, '📷 Afegir foto o captura');

  async function triarCaptura(e) {
    const fitxer = e.target.files[0];
    e.target.value = '';
    if (!fitxer) return;
    botoCaptura.disabled = true;
    estatOcr.hidden = false;
    estatOcr.textContent = 'Preparant la imatge…';
    try {
      registre.captura = await reduirCaptura(fitxer);
      if (urlCaptura) URL.revokeObjectURL(urlCaptura);
      urlCaptura = URL.createObjectURL(registre.captura);
      imatge.src = urlCaptura;
      imatge.hidden = false;
      botoCaptura.textContent = 'Canviar la captura';

      estatOcr.textContent = 'Llegint el text…';
      registre.textOcr = await llegirText(registre.captura, (x) => { estatOcr.textContent = `Llegint el text… ${Math.round(x * 100)} %`; });
      textOcr.textContent = registre.textOcr;
      detallsOcr.hidden = false;
      omplir(extreureDades(registre.textOcr));
    } catch (err) {
      estatOcr.textContent = `${err.message} Pots entrar les dades a mà.`;
    } finally {
      botoCaptura.disabled = false;
    }
  }

  // Omple els camps amb el que ha trobat l'OCR i diu què cal revisar
  function omplir(d) {
    const trobats = [];
    const posar = (c, valor, text) => {
      if (valor == null) return;
      c.input.value = text;
      c.input.classList.add('auto');
      trobats.push(c);
    };
    posar(energia, d.energiaKwh, ambComa(d.energiaKwh));
    posar(preu, d.preu, ambComa(d.preu));
    posar(durada, d.duradaMin, formatDuradaCamp(d.duradaMin));
    posar(potencia, d.potenciaKw, ambComa(d.potenciaKw));
    estatOcr.textContent = trobats.length
      ? `S'han omplert ${trobats.length} de 4 camps (en verd). Revisa'ls abans de desar.`
      : 'No s\'ha trobat cap dada. Entra-les a mà.';
    pintarCalcul();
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
      await desarCarrega({
        id: crypto.randomUUID(), puntId: id, ...v,
        data: data.value ? new Date(data.value).toISOString() : ara,
        nota: nota.value.trim(), textOcr: registre.textOcr, captura: registre.captura, creat: ara,
      });
      enrere(`#/punt/${id}`);
      avis('Càrrega registrada');
    } catch (err) {
      avis(err.message);
      botoDesar.disabled = false;
    }
  }

  return h('div', { class: 'vista' },
    titol('Registrar càrrega'),
    h('p', { class: 'subtitol' }, p.nom),
    h('div', { class: 'contingut' },
      h('section', { class: 'targeta' },
        h('h2', {}, 'Captura'),
        h('p', { class: 'suau' }, 'Fes una foto o tria una captura de pantalla de l\'app de l\'operador amb el resum de la càrrega.'),
        botoCaptura, inFitxer, imatge, estatOcr, detallsOcr),
      h('section', { class: 'targeta' },
        h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, 'Data i hora'), data),
        energia.el, preu.el, durada.el, potencia.el, calcul,
        h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, 'Nota'), nota))),
    peu(h('button', { class: 'boto', onclick: () => enrere(`#/punt/${id}`) }, 'Cancel·lar'), botoDesar));
}

export function destroy() {
  if (urlCaptura) URL.revokeObjectURL(urlCaptura);
  urlCaptura = null;
}

// Minuts → «0:41» per al camp de text
const formatDuradaCamp = (min) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
