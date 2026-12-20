// Exportar i importar còpies de seguretat en JSON (format a la secció 8 de l'especificació).
import { totsPunts, totesFotos, totesCarregues, importar, normalitzarCarrega } from '../db.js';
import { aDataURL, deDataURL, ferMini } from './fotos.js';
import { avui } from './dom.js';

const APP = 'punts-carrega';
const FORMAT = 1;
const CLAU_EXPORT = 'darreraExportacio';

export const darreraExportacio = () => {
  try { return localStorage.getItem(CLAU_EXPORT); } catch { return null; }
};

export function marcarExportat() {
  try { localStorage.setItem(CLAU_EXPORT, new Date().toISOString()); } catch { /* sense emmagatzematge */ }
}

export async function prepararCopia() {
  const [punts, fotos, carregues] = await Promise.all([totsPunts(), totesFotos(), totesCarregues()]);
  const dades = { app: APP, format: FORMAT, exportat: new Date().toISOString(), punts, fotos: [], carregues: [] };
  for (const f of fotos) {
    dades.fotos.push({
      id: f.id, puntId: f.puntId, text: f.text ?? '', ample: f.ample, alt: f.alt, creat: f.creat,
      gran: await aDataURL(f.gran),
    });
  }
  for (const { captura, textOcr, ...c } of carregues) {
    const captures = [];
    for (const x of c.captures) captures.push({ text: x.text ?? '', imatge: await aDataURL(x.imatge) });
    dades.carregues.push({ ...c, captures });
  }
  const nom = `${APP}-${avui()}.json`;
  return new File([JSON.stringify(dades)], nom, { type: 'application/json' });
}

// Obre el full de compartir (Fitxers / iCloud Drive) o descarrega el fitxer.
// Retorna true si s'ha desat, false si s'ha cancel·lat.
export async function compartirCopia(fitxer) {
  if (navigator.canShare?.({ files: [fitxer] })) {
    try {
      await navigator.share({ files: [fitxer], title: fitxer.name });
    } catch (e) {
      if (e.name === 'AbortError') return false;
      throw e;
    }
  } else {
    const url = URL.createObjectURL(fitxer);
    const a = Object.assign(document.createElement('a'), { href: url, download: fitxer.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  marcarExportat();
  return true;
}

export async function llegirCopia(fitxer) {
  let dades;
  try {
    dades = JSON.parse(await fitxer.text());
  } catch {
    throw new Error('El fitxer no és un JSON vàlid.');
  }
  if (dades?.app !== APP) throw new Error('Aquest fitxer no és una còpia de Punts de càrrega.');
  if (dades.format !== FORMAT) throw new Error(`Format de còpia no compatible (${dades.format}). Aquesta versió llegeix el format ${FORMAT}.`);
  if (!Array.isArray(dades.punts) || !Array.isArray(dades.fotos)) throw new Error('La còpia està incompleta.');
  return dades;
}

// Fusionar: per id, guanya el que tingui `actualitzat` més recent.
// Substituir: s'esborra tot i es posa el contingut de la còpia.
export async function aplicarCopia(dades, { substituir = false, progres } = {}) {
  const existents = substituir ? new Map() : new Map((await totsPunts()).map((p) => [p.id, p]));
  const punts = [];
  const esborrar = [];
  for (const p of dades.punts) {
    if (!p?.id) continue;
    const actual = existents.get(p.id);
    if (!actual || (p.actualitzat ?? '') > (actual.actualitzat ?? '')) {
      punts.push(p);
      if (actual) esborrar.push(...actual.fotos);
    }
  }
  const ids = new Set(punts.map((p) => p.id));
  const fotosCopia = dades.fotos.filter((f) => f?.id && f.gran && ids.has(f.puntId));
  const fotos = [];
  for (const [i, f] of fotosCopia.entries()) {
    progres?.(i + 1, fotosCopia.length);
    const gran = deDataURL(f.gran);
    fotos.push({
      id: f.id, puntId: f.puntId, gran, mini: await ferMini(gran),
      ample: f.ample, alt: f.alt, text: f.text ?? '', creat: f.creat ?? new Date().toISOString(),
    });
  }
  // `carregues` és opcional (còpies d'abans de la v4). Cada càrrega només es crea un cop: es fusiona per id.
  // Les còpies d'abans de la v15 tenen una sola `captura` (data URL) en lloc de `captures`.
  const carregues = (dades.carregues ?? []).filter((c) => c?.id && c.puntId)
    .map((c) => normalitzarCarrega(c))
    .map(({ captura, textOcr, ...c }) => ({
      ...c, captures: c.captures.filter((x) => x?.imatge).map((x) => ({ text: x.text ?? '', imatge: deDataURL(x.imatge) })),
    }));
  await importar({ punts, fotos, carregues, esborrar, substituir });
  return { punts: punts.length, fotos: fotos.length, carregues: carregues.length, ignorats: dades.punts.length - punts.length };
}
