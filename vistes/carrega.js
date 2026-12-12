// Registrar (#/carrega/:punt) o editar (#/carrega/:punt/:carrega) una càrrega:
// captura de l'app + OCR + dades + estat del punt.
import { getPunt, desarPunt, getCarrega, desarCarrega, esborrarCarrega, carreguesDePunt, ESTATS } from '../db.js';
import { h, avis, titol, peu, noTrobat, numero, ambComa, enrere, avui } from '../util/dom.js';
import { reduirCaptura } from '../util/fotos.js';
import { llegirText, extreureDades, llegirDurada, derivades, formatEuros, formatKw } from '../util/carregues.js';

let urlCaptura = null;

// ISO → valor per a <input type="datetime-local"> (hora local)
const aLocal = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const text = (n) => (n == null ? '' : ambComa(n));

export async function render({ id, id2 }) {
  const [p, original] = await Promise.all([getPunt(id), id2 ? getCarrega(id2) : null]);
  if (!p || (id2 && !original)) return noTrobat(id2 ? 'Editar càrrega' : 'Registrar càrrega');

  const registre = { captura: original?.captura ?? null, textOcr: original?.textOcr ?? '' };

  // Camps (text, per poder escriure amb coma)
  const camp = (etiqueta, valor, atributs) => {
    const input = h('input', {
      type: 'text', inputmode: 'decimal', autocomplete: 'off', value: valor,
      oninput: () => { input.classList.remove('auto'); pintarCalcul(); }, ...atributs,
    });
    return { input, el: h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, etiqueta), input) };
  };
  const data = h('input', { type: 'datetime-local', value: aLocal(original?.data) });
  const energia = camp('Energia carregada (kWh)', text(original?.energiaKwh), { placeholder: 'p. ex. 23,4' });
  const preu = camp('Preu total (€)', text(original?.preu), { placeholder: 'p. ex. 11,49' });
  const durada = camp('Temps (h:mm o minuts)', original?.duradaMin != null ? formatDuradaCamp(original.duradaMin) : '', { inputmode: 'text', placeholder: 'p. ex. 0:41' });
  const potencia = camp('Potència mitjana (kW)', text(original?.potenciaKw), { placeholder: 'p. ex. 34' });
  const nota = h('textarea', { rows: 3, class: 'nota-curta', placeholder: 'Nota opcional', value: original?.nota ?? '' });
  const calcul = h('p', { class: 'suau' });

  // Estat del punt en aquesta càrrega. Tornar a tocar el marcat el desmarca.
  let estat = original ? (original.estat ?? null) : 'funciona';
  const botonsEstat = ['funciona', 'parcial', 'no-funciona'].map((valor) => h('button', {
    'aria-pressed': String(estat === valor), 'data-valor': valor,
    onclick: () => {
      estat = estat === valor ? null : valor;
      botonsEstat.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valor === estat)));
    },
  }, ESTATS[valor]));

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

  function mostrarCaptura() {
    if (urlCaptura) URL.revokeObjectURL(urlCaptura);
    urlCaptura = registre.captura ? URL.createObjectURL(registre.captura) : null;
    imatge.src = urlCaptura ?? '';
    imatge.hidden = !urlCaptura;
    botoCaptura.textContent = urlCaptura ? 'Canviar la captura' : '📷 Afegir foto o captura';
    textOcr.textContent = registre.textOcr;
    detallsOcr.hidden = !registre.textOcr;
  }

  async function triarCaptura(e) {
    const fitxer = e.target.files[0];
    e.target.value = '';
    if (!fitxer) return;
    botoCaptura.disabled = true;
    estatOcr.hidden = false;
    estatOcr.textContent = 'Preparant la imatge…';
    try {
      registre.captura = await reduirCaptura(fitxer);
      registre.textOcr = '';
      mostrarCaptura();
      estatOcr.textContent = 'Llegint el text…';
      registre.textOcr = await llegirText(registre.captura, (x) => { estatOcr.textContent = `Llegint el text… ${Math.round(x * 100)} %`; });
      mostrarCaptura();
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
    const posar = (c, valor, t) => {
      if (valor == null) return;
      c.input.value = t;
      c.input.classList.add('auto');
      trobats.push(c);
    };
    posar(energia, d.energiaKwh, text(d.energiaKwh));
    posar(preu, d.preu, text(d.preu));
    posar(durada, d.duradaMin, formatDuradaCamp(d.duradaMin));
    posar(potencia, d.potenciaKw, text(d.potenciaKw));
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
      const carrega = {
        ...original, id: original?.id ?? crypto.randomUUID(), puntId: id, ...v, estat,
        data: data.value ? new Date(data.value).toISOString() : ara,
        nota: nota.value.trim(), textOcr: registre.textOcr, captura: registre.captura,
        creat: original?.creat ?? ara, actualitzat: ara,
      };
      await desarCarrega(carrega);
      await actualitzarEstatPunt(p, carrega);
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

  mostrarCaptura();
  pintarCalcul();

  return h('div', { class: 'vista' },
    titol(original ? 'Editar càrrega' : 'Registrar càrrega'),
    h('p', { class: 'subtitol' }, p.nom),
    h('div', { class: 'contingut' },
      h('section', { class: 'targeta' },
        h('h2', {}, 'Captura'),
        original ? null : h('p', { class: 'suau' }, 'Fes una foto o tria una captura de pantalla de l\'app de l\'operador amb el resum de la càrrega.'),
        botoCaptura, inFitxer, imatge, estatOcr, detallsOcr),
      h('section', { class: 'targeta' },
        h('div', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, 'Estat del punt'),
          h('div', { class: 'segment segment-estat', role: 'group', 'aria-label': 'Estat del punt' }, botonsEstat)),
        h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, 'Data i hora'), data),
        energia.el, preu.el, durada.el, potencia.el, calcul,
        h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, 'Nota'), nota)),
      original ? h('button', { class: 'boto boto-perill boto-ample', onclick: esborrar }, 'Esborrar càrrega') : null),
    peu(h('button', { class: 'boto', onclick: () => enrere(`#/punt/${id}`) }, 'Cancel·lar'), botoDesar));
}

export function destroy() {
  if (urlCaptura) URL.revokeObjectURL(urlCaptura);
  urlCaptura = null;
}

// L'estat de la càrrega més recent passa a ser l'estat del punt
async function actualitzarEstatPunt(p, carrega) {
  if (!carrega.estat) return;
  const [mesRecent] = await carreguesDePunt(p.id);
  if (mesRecent?.id !== carrega.id) return;
  await desarPunt({ ...p, estat: carrega.estat, darreraVisita: avui(new Date(carrega.data)), actualitzat: new Date().toISOString() });
}

// Minuts → «0:41» per al camp de text
const formatDuradaCamp = (min) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
