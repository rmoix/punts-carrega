// Càrregues: OCR de la captura de l'app de l'operador, extracció de dades i format.
// El reconeixement es fa al mateix iPhone (Tesseract.js en WebAssembly): la imatge no surt del telèfon.
// Només cal connexió la primera vegada, per baixar la llibreria i les dades d'idioma (~3 MB).

const URL_TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const SRI_TESSERACT = 'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F';
const IDIOMES = ['cat', 'spa'];

let llibreria = null;

function carregarTesseract() {
  llibreria ??= new Promise((resol, rebutja) => {
    const s = Object.assign(document.createElement('script'), {
      src: URL_TESSERACT, integrity: SRI_TESSERACT, crossOrigin: 'anonymous', referrerPolicy: 'no-referrer',
    });
    s.onload = () => resol(window.Tesseract);
    s.onerror = () => { llibreria = null; rebutja(new Error('No s\'ha pogut carregar l\'OCR. Cal connexió la primera vegada.')); };
    document.head.append(s);
  });
  return llibreria;
}

// Retorna el text reconegut. `progres(0..1)` informa de l'avanç.
export async function llegirText(imatge, progres) {
  const T = await carregarTesseract();
  const worker = await T.createWorker(IDIOMES, 1, {
    logger: (m) => { if (m.status === 'recognizing text') progres?.(m.progress); },
  });
  try {
    return (await worker.recognize(imatge)).data.text;
  } finally {
    await worker.terminate();
  }
}

// ── Extracció ──────────────────────────────────────────────────────────────────
// Heurística per línies: per a cada dada es busquen números amb la unitat i es puntuen
// segons les paraules clau de la mateixa línia o de l'anterior (les apps solen posar l'etiqueta a sobre).
// S'ha d'afinar amb captures reals: el text original es desa a cada càrrega (`textOcr`).

const ETIQUETES = {
  energia: /energ|consum|carregat|cargad|entregad|kwh totals?|subministr|suministr/,
  potencia: /mitjana|media|promedio|average|potencia/,
  preu: /total|import|cost|preu|precio|pagat|pagad|a pagar|cobrat|cobrad/,
  durada: /durada|duracio|temps|tiempo|time|sessio|sesion/,
};

const pla = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const num = (s) => parseFloat(s.replace(/\s/g, '').replace(',', '.'));

// Puntuació: etiqueta just davant del número (3) > a la mateixa línia (2) > a la línia anterior (1).
// `penal` resta punts si el que hi ha just davant indica una altra dada (p. ex. potència màxima).
function candidats(linies, re, etiqueta, penal) {
  const trobats = [];
  linies.forEach((linia, i) => {
    for (const m of linia.matchAll(re)) {
      const davant = linia.slice(Math.max(0, m.index - 25), m.index);
      let punts = etiqueta.test(davant) ? 3 : etiqueta.test(linia) ? 2 : etiqueta.test(linies[i - 1] ?? '') ? 1 : 0;
      if (penal?.test(davant) || (!davant.trim() && penal?.test(linies[i - 1] ?? ''))) punts -= 2;
      trobats.push({ valor: num(m[1]), punts });
    }
  });
  return trobats.filter((c) => Number.isFinite(c.valor));
}

// El millor candidat: el de més puntuació; a igualtat, el criteri `desempat`.
const millor = (llista, desempat = () => 0) =>
  llista.sort((a, b) => b.punts - a.punts || desempat(a, b))[0] ?? null;

export function extreureDades(text) {
  const linies = pla(text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  const N = '(\\d+(?:[.,]\\d+)?)';

  const energia = millor(candidats(linies, new RegExp(`${N}\\s*kwh`, 'g'), ETIQUETES.energia));

  // kW que no sigui kWh ni part d'un preu per kW
  const potencia = millor(candidats(linies, new RegExp(`${N}\\s*kw(?!h)`, 'g'), ETIQUETES.potencia, /maxim|max\b|pic\b|pico|peak/)
    .filter((c) => c.valor > 0 && c.valor <= 400));

  // Imports en euros que no siguin preus unitaris (€/kWh, €/min…). A igualtat, el més gran (sol ser el total).
  const preu = millor(candidats(linies, new RegExp(`${N}\\s*(?:€|eur)(?!\\s*/)`, 'g'), ETIQUETES.preu), (a, b) => b.valor - a.valor);

  return {
    energiaKwh: energia?.valor ?? null,
    potenciaKw: potencia?.valor ?? null,
    preu: preu?.valor ?? null,
    duradaMin: extreureDurada(linies),
  };
}

function extreureDurada(linies) {
  const opcions = [];
  linies.forEach((linia, i) => {
    const ambEtiqueta = ETIQUETES.durada.test(`${linies[i - 1] ?? ''} ${linia}`);
    let m;
    // 1:23:45 (h:mm:ss): segur que no és l'hora del rellotge
    if ((m = linia.match(/\b(\d{1,2}):(\d{2}):(\d{2})\b/))) opcions.push({ min: m[1] * 60 + +m[2] + m[3] / 60, punts: ambEtiqueta ? 3 : 2 });
    // 1 h 23 min · 1h23m · 45 min · 2 h
    if ((m = linia.match(/\b(\d{1,2})\s*h(?:ores|oras|rs?)?\s*(\d{1,2})\s*m(?:in)?\b/))) opcions.push({ min: m[1] * 60 + +m[2], punts: ambEtiqueta ? 3 : 2 });
    else if ((m = linia.match(/\b(\d{1,3})\s*min(?:uts|utos|s)?\b/))) opcions.push({ min: +m[1], punts: ambEtiqueta ? 2 : 1 });
    // 1:23 (h:mm) només amb etiqueta, per no confondre-ho amb l'hora de la barra d'estat
    if (ambEtiqueta && (m = linia.match(/\b(\d{1,2}):(\d{2})\b(?!:)/))) opcions.push({ min: m[1] * 60 + +m[2], punts: 1 });
  });
  const o = opcions.sort((a, b) => b.punts - a.punts)[0];
  return o ? Math.round(o.min * 10) / 10 : null;
}

// ── Format i càlculs ─────────────────────────────────────────────────────────────

const coma = (n, dec = 2) => n.toFixed(dec).replace(/\.?0+$/, '').replace('.', ',');

export function formatDurada(min) {
  if (min == null) return '';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
}

// «1:23», «1 h 23», «83» (minuts) → minuts
export function llegirDurada(text) {
  const t = String(text ?? '').trim();
  let m;
  if ((m = t.match(/^(\d+):(\d{1,2})$/))) return m[1] * 60 + +m[2];
  if ((m = t.match(/^(\d+)\s*h\s*(\d{1,2})?\s*(?:min)?$/i))) return m[1] * 60 + +(m[2] ?? 0);
  if ((m = t.match(/^(\d+(?:[.,]\d+)?)\s*(?:min)?$/i))) return num(m[1]);
  return null;
}

export const formatKwh = (n) => (n == null ? '' : `${coma(n)} kWh`);
export const formatKw = (n) => (n == null ? '' : `${coma(n, 1)} kW`);
export const formatEuros = (n) => (n == null ? '' : `${n.toFixed(2).replace('.', ',')} €`);

// Dades derivades quan n'hi ha prou: preu per kWh i potència mitjana calculada
export function derivades({ energiaKwh, preu, duradaMin }) {
  return {
    preuKwh: energiaKwh && preu != null ? preu / energiaKwh : null,
    potenciaCalc: energiaKwh && duradaMin ? energiaKwh / (duradaMin / 60) : null,
  };
}
