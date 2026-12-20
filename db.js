// Embolcall mínim d'IndexedDB. Tot l'accés a la base de dades passa per aquí.
const NOM_DB = 'punts-carrega';
const VERSIO_DB = 2;

export const CONNECTORS = ['CCS2', 'TYPE 2', 'CHAdeMO', 'Schuko', 'Tesla', 'Altres'];
export const ESTATS = { funciona: 'Funciona', 'no-funciona': 'No funciona', desconegut: 'Desconegut' };
export const ACCESSOS = { public: 'Públic', clients: 'Clients', privat: 'Privat' };

let connexio = null;

export function obrir() {
  connexio ??= new Promise((resol, rebutja) => {
    const req = indexedDB.open(NOM_DB, VERSIO_DB);
    req.onupgradeneeded = (e) => {
      const db = req.result;
      // Cada cas cau al següent: una base de dades antiga passa per totes les migracions.
      switch (e.oldVersion) {
        case 0: {
          const punts = db.createObjectStore('punts', { keyPath: 'id' });
          punts.createIndex('actualitzat', 'actualitzat');
          const fotos = db.createObjectStore('fotos', { keyPath: 'id' });
          fotos.createIndex('puntId', 'puntId');
        }
        // falls through
        case 1:
          // v2: registre de càrregues (amb la captura de pantalla de l'app de l'operador)
          db.createObjectStore('carregues', { keyPath: 'id' }).createIndex('puntId', 'puntId');
        // case 2: aquí anirà la migració a la versió 3
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); connexio = null; };
      resol(db);
    };
    req.onerror = () => { connexio = null; rebutja(req.error); };
  });
  return connexio;
}

const peticio = (req) => new Promise((resol, rebutja) => {
  req.onsuccess = () => resol(req.result);
  req.onerror = () => rebutja(req.error);
});

const final = (tx) => new Promise((resol, rebutja) => {
  tx.oncomplete = () => resol();
  tx.onerror = tx.onabort = () => rebutja(tx.error ?? new Error('Transacció avortada'));
});

async function magatzem(nom, mode = 'readonly') {
  const db = await obrir();
  return db.transaction(nom, mode).objectStore(nom);
}

// Valors per defecte dels camps: els punts antics els reben en llegir-se.
const perDefecte = () => ({
  precisio: null, adreca: '', operador: '', connectors: [], potenciaKw: null, preuLenta: '', preuRapida: '',
  acces: 'public', estat: 'desconegut', valoracio: null, gold: null, observacions: '', fotos: [],
  darreraVisita: null, visites: [],
});

// Noms antics de connectors (punts desats o còpies d'abans del canvi)
const CONNECTORS_ANTICS = { 'Tipus 2': 'TYPE 2' };

export function normalitzar(p) {
  const n = { ...perDefecte(), ...p };
  n.connectors = n.connectors.map((c) => CONNECTORS_ANTICS[c] ?? c);
  if (!ESTATS[n.estat]) n.estat = n.estat === 'parcial' ? 'funciona' : 'desconegut'; // «Parcial» ja no existeix (v6)
  // Carregadors [{ quantitat, kw }] (v11). Abans només hi havia una potència: passa a ser 1 carregador.
  if (!Array.isArray(n.carregadors)) n.carregadors = n.potenciaKw ? [{ quantitat: 1, kw: n.potenciaKw }] : [];
  // Preu per kWh separat en càrrega lenta i ràpida (v14). L'antic va a la ràpida si el punt té carregadors de més de 22 kW.
  // Només un cop: el formulari sempre desa tots dos camps (encara que siguin buits). El camp antic es conserva.
  if (n.preu && p.preuLenta === undefined && p.preuRapida === undefined) n[n.carregadors.some((r) => r.kw > 22) ? 'preuRapida' : 'preuLenta'] = n.preu;
  // Preu principal ('lenta' | 'rapida' | null): el que surt a la llista. Si no s'ha triat, el que estigui omplert (la ràpida primer).
  if (n.preuPrincipal === undefined) n.preuPrincipal = n.preuRapida ? 'rapida' : n.preuLenta ? 'lenta' : null;
  n.gold = n.gold ?? n.medalla === 'or'; // la v6 tenia medalles: la d'or passa a ser GOLD
  return n;
}

export async function totsPunts() {
  const punts = await peticio((await magatzem('punts')).getAll());
  return punts.map(normalitzar);
}

export async function getPunt(id) {
  const p = await peticio((await magatzem('punts')).get(id));
  return p ? normalitzar(p) : null;
}

// Una sola transacció: punt, fotos (noves o modificades) i fotos eliminades.
export async function desarPunt(punt, fotos = [], esborrades = []) {
  const db = await obrir();
  const tx = db.transaction(['punts', 'fotos'], 'readwrite');
  const mf = tx.objectStore('fotos');
  esborrades.forEach((id) => mf.delete(id));
  fotos.forEach((f) => mf.put(f));
  tx.objectStore('punts').put(punt);
  return final(tx);
}

export async function esborrarPunt(id) {
  const db = await obrir();
  const tx = db.transaction(['punts', 'fotos', 'carregues'], 'readwrite');
  for (const nom of ['fotos', 'carregues']) {
    const m = tx.objectStore(nom);
    m.index('puntId').getAllKeys(id).onsuccess = (e) => e.target.result.forEach((k) => m.delete(k));
  }
  tx.objectStore('punts').delete(id);
  return final(tx);
}

export async function getFoto(id) {
  return peticio((await magatzem('fotos')).get(id));
}

export async function fotosDePunt(puntId) {
  return peticio((await magatzem('fotos')).index('puntId').getAll(puntId));
}

export async function totesFotos() {
  return peticio((await magatzem('fotos')).getAll());
}

export async function comptar() {
  const db = await obrir();
  const tx = db.transaction(['punts', 'fotos', 'carregues']);
  const [punts, fotos, carregues] = await Promise.all(
    ['punts', 'fotos', 'carregues'].map((nom) => peticio(tx.objectStore(nom).count())));
  return { punts, fotos, carregues };
}

// Càrregues: { id, puntId, data, duradaMin, energiaKwh, preu, potenciaKw, captures: [{ imatge, text }], creat, actualitzat }
// (les antigues poden tenir també `estat` i `nota`, que ja no es mostren)

// Fins a la v14 hi havia una sola captura (`captura` i `textOcr`): passa a ser la primera de `captures`.
export function normalitzarCarrega(c) {
  if (Array.isArray(c.captures)) return c;
  return { ...c, captures: c.captura ? [{ imatge: c.captura, text: c.textOcr ?? '' }] : [] };
}

export async function carreguesDePunt(puntId) {
  const llista = await peticio((await magatzem('carregues')).index('puntId').getAll(puntId));
  return llista.map(normalitzarCarrega).sort((a, b) => b.data.localeCompare(a.data));
}

export async function totesCarregues() {
  return (await peticio((await magatzem('carregues')).getAll())).map(normalitzarCarrega);
}

export async function getCarrega(id) {
  const c = await peticio((await magatzem('carregues')).get(id));
  return c ? normalitzarCarrega(c) : null;
}

export async function desarCarrega(c) {
  return peticio((await magatzem('carregues', 'readwrite')).put(c));
}

export async function esborrarCarrega(id) {
  return peticio((await magatzem('carregues', 'readwrite')).delete(id));
}

// Importació d'una còpia en una sola transacció.
export async function importar({ punts, fotos, carregues = [], esborrar = [], substituir = false }) {
  const db = await obrir();
  const tx = db.transaction(['punts', 'fotos', 'carregues'], 'readwrite');
  const mp = tx.objectStore('punts');
  const mf = tx.objectStore('fotos');
  const mc = tx.objectStore('carregues');
  if (substituir) { mp.clear(); mf.clear(); mc.clear(); }
  carregues.forEach((c) => mc.put(c));
  esborrar.forEach((id) => mf.delete(id));
  punts.forEach((p) => mp.put(p));
  fotos.forEach((f) => mf.put(f));
  return final(tx);
}
