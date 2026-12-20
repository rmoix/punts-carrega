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
// Afinada amb captures reals: app del cotxe («Tiempo de carga real 1h 21min», gràfic amb eixos en kW, «Comenzado el / Terminado en»)
// i resum de l'operador («Energía suministrada 18,90 kWh», «€ 0,46/kWh», «2052 € 8,70»).
// El text original es desa amb cada captura (`captures[].text`) per poder-la continuar afinant.

const ETIQUETES = {
  energia: /energ|consum|carregat|cargad|entregad|kwh totals?|subministr|suministr/,
  potencia: /mitjana|media|promedio|average|mean/,
  preu: /total|import|cost|preu|precio|pagat|pagad|pago|pagament|a pagar|cobrat|cobrad|cobro/,
  durada: /durada|duracio|temps|tiempo|time|sessio|sesion/,
  inici: /inici|inicio|comen[cz]|empez|start|des de|desde/,
  fi: /\bfi\b|\bfin\b|final|termin|acaba|\bend|fins|hasta/,
};
// Línies que no són de la càrrega: conducció, SOC, impostos, potència màxima…
const NO_DURADA = /conduc|driving|viatge|viaje|trayecto|parad|estacionad|aparcad/;
const NO_PREU = /\biva\b|impost|impuest|\btax|subtotal|base imposable|base imponible|descompte|descuento/;
const NO_POTENCIA = /maxim|max\b|pic\b|pico|peak|carregador|cargador/;

// Errors habituals de l'OCR en les unitats: «kVVh», «k Wh», «kwn», «KWh»
const KWH = 'k\\s?(?:w|vv)\\s?[hn]';
const KW = 'k\\s?(?:w|vv)(?!\\s?[hn])';

const pla = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const num = (s) => parseFloat(s.replace(/\s/g, '').replace(',', '.'));

// Puntuació: etiqueta just davant del número (3) > a la mateixa línia (2) > a la línia anterior (1).
// `penal` resta punts si la línia (o l'etiqueta de sobre) indica una altra dada (p. ex. potència màxima).
function candidats(linies, re, etiqueta, penal) {
  const trobats = [];
  linies.forEach((linia, i) => {
    const anterior = linies[i - 1] ?? '';
    for (const m of linia.matchAll(re)) {
      const davant = linia.slice(Math.max(0, m.index - 30), m.index);
      let punts = etiqueta.test(davant) ? 3 : etiqueta.test(linia) ? 2 : etiqueta.test(anterior) ? 1 : 0;
      if (penal?.test(davant) || (!/\p{L}/u.test(davant) && penal?.test(anterior))) punts -= 3;
      trobats.push({ valor: num(m[1] ?? m[2]), punts });
    }
  });
  return trobats.filter((c) => Number.isFinite(c.valor));
}

// El millor candidat: el de més puntuació; a igualtat, el criteri `desempat`.
// `minim`: per sota d'aquesta puntuació no es fa servir (millor un camp buit que un de dolent).
const millor = (llista, desempat = () => 0, minim = -Infinity) =>
  llista.filter((c) => c.punts >= minim).sort((a, b) => b.punts - a.punts || desempat(a, b))[0] ?? null;

export function extreureDades(text) {
  const linies = pla(text ?? '').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const N = '(\\d+(?:[.,]\\d+)?)';

  // kWh que no siguin un consum per distància (kWh/100 km)
  const energia = millor(candidats(linies, new RegExp(`${N}\\s*${KWH}(?!\\s*/)`, 'g'), ETIQUETES.energia),
    (a, b) => b.valor - a.valor);

  // Només la potència mitjana amb etiqueta: les xifres soltes en kW solen ser l'instant del gràfic o els eixos
  const potencia = millor(candidats(linies, new RegExp(`${N}\\s*${KW}`, 'g'), ETIQUETES.potencia, NO_POTENCIA)
    .filter((c) => c.valor > 0 && c.valor <= 400), undefined, 1);

  // Imports en euros (amb el símbol darrere o davant) que no siguin preus unitaris (€/kWh, € per minut…).
  // «2052 € 8,70» (targeta i import): el 2052 no compta, perquè darrere del € ve un altre número.
  // A igualtat, el més gran (sol ser el total, amb impostos).
  const unitari = '(?!\\s*(?:/|per\\b|por\\b|x\\b))';
  const euros = new RegExp(`${N}\\s*(?:€|eur\\b|euros?\\b)${unitari}(?!\\s*\\d)|(?:€|\\beur)\\s*${N}(?!\\s*/|[.,]?\\d)`, 'g');
  const preu = millor(candidats(linies, euros, ETIQUETES.preu, NO_PREU), (a, b) => b.valor - a.valor);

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
    const context = `${linies[i - 1] ?? ''} ${linia}`;
    if (NO_DURADA.test(linia) || (NO_DURADA.test(linies[i - 1] ?? '') && !/\p{L}/u.test(linia.replace(/\b(?:h|min|s)\b/g, '')))) return;
    const ambEtiqueta = ETIQUETES.durada.test(context);
    // «Tiempo de carga real» (sense les pauses) té preferència sobre «Tiempo de carga»
    const real = /\breal\b|efectiu|efectivo|effective|\bactiu|\bactivo/.test(linia) ? 0.5 : 0;
    let m;
    // 1:23:45 (h:mm:ss): segur que no és l'hora del rellotge
    if ((m = linia.match(/\b(\d{1,2}):(\d{2}):(\d{2})\b/))) opcions.push({ min: m[1] * 60 + +m[2] + m[3] / 60, punts: (ambEtiqueta ? 3 : 2) + real });
    // 1 h 23 min · 1h23m · 45 min · 2 h
    if ((m = linia.match(/\b(\d{1,2})\s*h(?:ores|oras|rs?)?\s*(\d{1,2})\s*m(?:in)?\b/))) opcions.push({ min: m[1] * 60 + +m[2], punts: (ambEtiqueta ? 3 : 2) + real });
    else if ((m = linia.match(/\b(\d{1,3})\s*min(?:uts|utos|s)?\b/))) opcions.push({ min: +m[1], punts: (ambEtiqueta ? 2 : 1) + real });
    // 1:23 (h:mm) només amb etiqueta, per no confondre-ho amb l'hora de la barra d'estat
    else if (ambEtiqueta && (m = linia.match(/\b(\d{1,2}):(\d{2})\b(?!:)/))) opcions.push({ min: m[1] * 60 + +m[2], punts: 1 });
  });
  // Si no hi ha temps escrit, la diferència entre l'hora d'inici i la de final («Comenzado el … 15:58», «Terminado en … 16:11»)
  if (!opcions.length) {
    const hora = (re) => {
      const linia = linies.find((l) => re.test(l) && /\b\d{1,2}:\d{2}\b/.test(l));
      const m = linia?.match(/\b(\d{1,2}):(\d{2})(?!.*\b\d{1,2}:\d{2})/);
      return m ? m[1] * 60 + +m[2] : null;
    };
    const [a, b] = [hora(ETIQUETES.inici), hora(ETIQUETES.fi)];
    if (a != null && b != null && a !== b) opcions.push({ min: (b - a + 1440) % 1440, punts: 1 });
  }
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
