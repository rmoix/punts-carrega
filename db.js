// Embolcall mínim d'IndexedDB. Tot l'accés a la base de dades passa per aquí.
const NOM_DB = 'punts-carrega';
const VERSIO_DB = 1;

export const CONNECTORS = ['CCS2', 'TYPE 2', 'CHAdeMO', 'Schuko', 'Tesla', 'Altres'];
export const ESTATS = { funciona: 'Funciona', parcial: 'Parcial', 'no-funciona': 'No funciona', desconegut: 'Desconegut' };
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
        // case 1: aquí anirà la migració a la versió 2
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
  precisio: null, adreca: '', operador: '', connectors: [], potenciaKw: null, preu: '',
  acces: 'public', estat: 'desconegut', valoracio: null, observacions: '', fotos: [],
  darreraVisita: null, visites: [],
});

// Noms antics de connectors (punts desats o còpies d'abans del canvi)
const CONNECTORS_ANTICS = { 'Tipus 2': 'TYPE 2' };

export function normalitzar(p) {
  const n = { ...perDefecte(), ...p };
  n.connectors = n.connectors.map((c) => CONNECTORS_ANTICS[c] ?? c);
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
  const tx = db.transaction(['punts', 'fotos'], 'readwrite');
  const mf = tx.objectStore('fotos');
  mf.index('puntId').getAllKeys(id).onsuccess = (e) => e.target.result.forEach((k) => mf.delete(k));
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
  const tx = db.transaction(['punts', 'fotos']);
  const [punts, fotos] = await Promise.all([
    peticio(tx.objectStore('punts').count()),
    peticio(tx.objectStore('fotos').count()),
  ]);
  return { punts, fotos };
}

// Importació d'una còpia en una sola transacció.
export async function importar({ punts, fotos, esborrar = [], substituir = false }) {
  const db = await obrir();
  const tx = db.transaction(['punts', 'fotos'], 'readwrite');
  const mp = tx.objectStore('punts');
  const mf = tx.objectStore('fotos');
  if (substituir) { mp.clear(); mf.clear(); }
  esborrar.forEach((id) => mf.delete(id));
  punts.forEach((p) => mp.put(p));
  fotos.forEach((f) => mf.put(f));
  return final(tx);
}
