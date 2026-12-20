// Nou punt (#/nou) i edició (#/editar/:id).
import { getPunt, fotosDePunt, totsPunts, desarPunt, esborrarPunt, normalitzar, CONNECTORS, ESTATS } from '../db.js';
import { h, avis, titol, noTrobat, araHora, numero, ambComa, tornar, preuAmbUnitat, UNITAT_PREU } from '../util/dom.js';

// Potències habituals: un toc afegeix un carregador (o en suma un si ja n'hi ha d'aquella potència)
const POTENCIES = [7, 11, 22, 50, 60, 100, 150, 300];
import { llegirPosicio, coordsValides, arrodonir } from '../util/geo.js';
import { reduir, ferMini, aDataURL, deDataURL } from '../util/fotos.js';

let st = null;       // estat del formulari obert
let neteja = [];     // funcions que s'executen en sortir de la vista

export async function render({ id }) {
  const original = id ? await getPunt(id) : null;
  if (id && !original) {
    return noTrobat('Editar');
  }

  const clau = `esborrany:${id ?? 'nou'}`;
  const esborrany = llegirEsborrany(clau);
  const [fotosBD, totsElsPunts] = await Promise.all([id ? fotosDePunt(id) : [], totsPunts()]);

  const meu = {
    clau, original, desat: false, lectura: null, esborrades: esborrany?.esborrades ?? [],
    id: id ?? esborrany?.id ?? crypto.randomUUID(),
    camps: { ...campsInicials(original), ...esborrany?.camps },
    fotos: await fotosInicials(original, fotosBD, esborrany),
  };
  st = meu;
  const c = meu.camps;
  if (esborrany) avis('S\'ha recuperat l\'esborrany');

  // Esborrany a sessionStorage (es desa poc després de cada canvi)
  let temporitzador = null;
  const desarEsborrany = () => {
    clearTimeout(temporitzador);
    temporitzador = setTimeout(() => escriureEsborrany(meu), 400);
  };
  const araMateix = () => { if (document.visibilityState === 'hidden') escriureEsborrany(meu); };
  document.addEventListener('visibilitychange', araMateix);
  neteja.push(() => { clearTimeout(temporitzador); document.removeEventListener('visibilitychange', araMateix); });

  const campText = (k, atributs = {}) => h('input', {
    type: 'text', value: c[k] ?? '', oninput: (e) => { c[k] = e.target.value; desarEsborrany(); }, ...atributs,
  });

  // 1. Ubicació. En un punt nou es llegeix sola, sense cap bloc a la pantalla.
  // A l'edició hi ha el bloc «Actualitzar localització», amb confirmació abans de sobreescriure.
  const ubiText = h('p', { class: 'ubi-text' });
  const ubiAvis = h('p', { class: 'avis-inline', hidden: true });
  const botoLlegir = h('button', { class: 'boto boto-ample', onclick: actualitzarUbi }, '📍 Actualitzar amb la posició actual');

  function actualitzarUbi() {
    if (!confirm(`Vols substituir la localització desada (${c.lat}, ${c.lon}) per la posició on ets ara?`)) return;
    llegirUbi({ forcar: true }).then((ok) => {
      if (ok && st === meu) avis('Localització actualitzada. Toca Desar per guardar-la.');
    });
  }

  function posarCoords(lat, lon, precisio) {
    c.lat = String(lat);
    c.lon = String(lon);
    c.precisio = precisio;
    pintarUbi();
    desarEsborrany();
  }

  function pintarUbi(missatge) {
    const lat = numero(c.lat);
    const lon = numero(c.lon);
    ubiText.textContent = missatge
      ?? (coordsValides(lat, lon) ? `${lat}, ${lon}${c.precisio != null ? ` · ±${c.precisio} m` : ''}` : 'Sense ubicació');
    ubiAvis.hidden = !(c.precisio > 50);
    ubiAvis.textContent = `Precisió baixa (±${c.precisio} m). Torna-la a llegir si pots.`;
  }

  // Retorna una promesa que diu si s'ha pogut llegir la posició
  function llegirUbi(opcions) {
    pintarUbi('Buscant la ubicació…');
    botoLlegir.disabled = true;
    meu.lectura = llegirPosicio(opcions)
      .then((pos) => { if (st === meu) posarCoords(pos.lat, pos.lon, pos.precisio); return true; })
      .catch((e) => { pintarUbi(); ubiAvis.hidden = false; ubiAvis.textContent = e.message; return false; })
      .finally(() => { botoLlegir.disabled = false; meu.lectura = null; });
    return meu.lectura;
  }

  // 2. Fotos
  const graella = h('div', { class: 'fotos-graella' });
  const inFitxers = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: afegirFotos });
  const botoFoto = h('button', { class: 'boto', onclick: () => inFitxers.click() }, '📷 Afegir foto');

  async function afegirFotos(e) {
    const fitxers = [...e.target.files];
    e.target.value = '';
    botoFoto.disabled = true;
    // D'una en una, perquè l'iPhone no es quedi sense memòria amb fotos grans
    for (const [i, fitxer] of fitxers.entries()) {
      botoFoto.textContent = `Processant ${i + 1}/${fitxers.length}…`;
      try {
        const r = await reduir(fitxer);
        if (st !== meu) return;
        const foto = { id: crypto.randomUUID(), ...r, creat: new Date().toISOString(), nova: true, url: URL.createObjectURL(r.mini) };
        meu.fotos.push(foto);
        pintarFotos();
        foto.dataURL = await aDataURL(r.gran);
        desarEsborrany();
      } catch (err) {
        avis(err.message);
      }
    }
    botoFoto.disabled = false;
    botoFoto.textContent = '📷 Afegir foto';
  }

  function pintarFotos() {
    graella.replaceChildren(...meu.fotos.map((f, i) => h('div', { class: 'foto-item' },
      h('img', { src: f.url, alt: `Foto ${i + 1}` }),
      h('div', { class: 'foto-botons' },
        h('button', {
          class: 'portada', 'aria-pressed': String(i === 0), 'aria-label': 'Foto de portada',
          onclick: () => ferPortada(i),
        }, i === 0 ? '★ Portada' : '☆ Portada'),
        h('button', { class: 'perill', 'aria-label': 'Esborrar la foto', onclick: () => treure(i) }, '✕')))));
  }

  // La portada és la primera foto: és la que surt a la llista i obre el carrusel.
  function ferPortada(i) {
    if (i === 0) return;
    meu.fotos.unshift(...meu.fotos.splice(i, 1));
    pintarFotos();
    desarEsborrany();
  }

  function treure(i) {
    const [f] = meu.fotos.splice(i, 1);
    URL.revokeObjectURL(f.url);
    if (!f.nova) meu.esborrades.push(f.id);
    pintarFotos();
    desarEsborrany();
  }

  // 4. Connectors
  const xips = h('div', { class: 'xips' }, CONNECTORS.map((nom) => h('button', {
    class: 'xip', 'aria-pressed': String(c.connectors.includes(nom)),
    onclick: (e) => {
      c.connectors = c.connectors.includes(nom) ? c.connectors.filter((x) => x !== nom) : [...c.connectors, nom];
      e.currentTarget.setAttribute('aria-pressed', String(c.connectors.includes(nom)));
      desarEsborrany();
    },
  }, nom)));

  // 4b. Carregadors: files «[−] 3 [+] × 7 kW [✕]»
  const llistaCarregadors = h('div', { class: 'carregadors' });
  function pintarCarregadors() {
    llistaCarregadors.replaceChildren(...c.carregadors.map((r, i) => {
      const n = h('span', { class: 'carregador-n', 'aria-label': 'Nombre de carregadors' }, r.quantitat);
      const canviar = (d) => { r.quantitat = Math.max(1, r.quantitat + d); n.textContent = r.quantitat; desarEsborrany(); };
      return h('div', { class: 'carregador' },
        h('button', { class: 'boto boto-petit', 'aria-label': 'Un carregador menys', onclick: () => canviar(-1) }, '−'),
        n,
        h('button', { class: 'boto boto-petit', 'aria-label': 'Un carregador més', onclick: () => canviar(1) }, '+'),
        h('span', { class: 'suau' }, '×'),
        h('input', {
          type: 'text', inputmode: 'decimal', value: r.kw, 'aria-label': 'Potència de cada carregador (kW)',
          oninput: (e) => { r.kw = e.target.value; desarEsborrany(); },
        }),
        h('span', {}, 'kW'),
        h('button', {
          class: 'boto boto-petit carregador-treure', 'aria-label': 'Treure',
          onclick: () => { c.carregadors.splice(i, 1); pintarCarregadors(); desarEsborrany(); },
        }, '✕'));
    }));
  }
  function afegirCarregador(kw) {
    const existent = kw != null && c.carregadors.find((r) => numero(r.kw) === kw);
    if (existent) existent.quantitat += 1;
    else c.carregadors.push({ quantitat: 1, kw: kw != null ? ambComa(kw) : '' });
    pintarCarregadors();
    desarEsborrany();
    if (kw == null) llistaCarregadors.querySelector('.carregador:last-child input')?.focus();
  }
  const xipsPotencia = h('div', { class: 'xips' },
    POTENCIES.map((kw) => h('button', { class: 'xip', onclick: () => afegirCarregador(kw) }, `＋ ${kw} kW`)),
    h('button', { class: 'xip', onclick: () => afegirCarregador(null) }, '＋ Altra'));

  // 5. Estat (una sola opció marcada), valoració (estrelles) i GOLD
  const botonsEstat = Object.entries(ESTATS).map(([valor, text]) => h('button', {
    'aria-pressed': String(c.estat === valor), 'data-valor': valor,
    onclick: () => {
      c.estat = valor;
      botonsEstat.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valor === valor)));
      desarEsborrany();
    },
  }, text));

  // Tornar a tocar l'estrella marcada treu la valoració
  const estrelles = h('div', { class: 'estrelles', role: 'group', 'aria-label': 'Valoració' });
  const pintarEstrelles = () => estrelles.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', {
    'aria-label': `${n} de 5`, 'aria-pressed': String((c.valoracio ?? 0) >= n),
    onclick: () => { c.valoracio = c.valoracio === n ? null : n; pintarEstrelles(); desarEsborrany(); },
  }, (c.valoracio ?? 0) >= n ? '★' : '☆')));

  const botoGold = h('button', {
    class: 'gold gold-boto', 'aria-pressed': String(!!c.gold), 'aria-label': 'GOLD: punt espectacular',
    onclick: () => { c.gold = !c.gold; botoGold.setAttribute('aria-pressed', String(c.gold)); desarEsborrany(); },
  }, 'GOLD');

  // 6. Suggeriments d'operador
  const operadors = [...new Set(totsElsPunts.map((p) => p.operador.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ca'));
  const datalist = h('datalist', { id: 'operadors' }, operadors.map((o) => h('option', { value: o })));

  // 7. Desar i esborrar
  const botoDesar = h('button', { class: 'boto boto-primari', onclick: desar }, 'Desar');

  async function desar() {
    if (botoDesar.disabled) return;
    botoDesar.disabled = true;
    botoDesar.textContent = 'Desant…';
    try {
      if (meu.lectura) await meu.lectura;
      // Si encara no hi ha ubicació (p. ex. el GPS ha fallat en obrir), es torna a provar ara
      if (!coordsValides(numero(c.lat), numero(c.lon))) await llegirUbi({ forcar: true });
      const lat = numero(c.lat);
      const lon = numero(c.lon);
      if (!coordsValides(lat, lon)) throw new Error(ubiAvis.textContent || 'No s\'ha pogut llegir la ubicació. Activa la localització i torna-ho a provar.');
      const ara = new Date().toISOString();
      const carregadors = c.carregadors
        .map((r) => ({ quantitat: r.quantitat, kw: numero(r.kw) }))
        .filter((r) => r.kw > 0);
      const punt = {
        ...meu.original,
        id: meu.id,
        nom: c.nom.trim() || `Punt ${araHora()}`,
        lat: arrodonir(lat),
        lon: arrodonir(lon),
        precisio: c.precisio,
        connectors: CONNECTORS.filter((x) => c.connectors.includes(x)),
        carregadors,
        potenciaKw: carregadors.length ? Math.max(...carregadors.map((r) => r.kw)) : null, // la més alta, per compatibilitat
        estat: c.estat,
        valoracio: c.valoracio,
        gold: !!c.gold,
        fotos: meu.fotos.map((f) => f.id),
        creat: meu.original?.creat ?? ara,
        actualitzat: ara,
        operador: c.operador.trim(),
        preuLenta: preuAmbUnitat(c.preuLenta),
        preuRapida: preuAmbUnitat(c.preuRapida),
        preuPrincipal: c.preuPrincipal ?? null,
        observacions: c.observacions.trim(),
      };
      // Només s'escriuen les fotos noves; l'ordre (i la portada) és a `punt.fotos`
      const fotos = meu.fotos
        .filter((f) => f.nova)
        .map((f) => ({ id: f.id, puntId: meu.id, gran: f.gran, mini: f.mini, ample: f.ample, alt: f.alt, text: f.text ?? '', creat: f.creat }));
      await desarPunt(punt, fotos, meu.esborrades);
      meu.desat = true;
      esborrarEsborrany(clau);
      demanarPersistencia();
      if (meu.original) tornar(`#/punt/${meu.id}`);
      else location.replace(`#/punt/${meu.id}`);
      avis('Punt desat');
    } catch (err) {
      avis(err.message);
      botoDesar.disabled = false;
      botoDesar.textContent = 'Desar';
    }
  }

  async function esborrar() {
    if (!confirm(`Vols esborrar «${meu.original.nom}»? No es pot desfer.`)) return;
    try {
      await esborrarPunt(meu.id);
      meu.desat = true;
      esborrarEsborrany(clau);
      location.replace('#/');
      avis('Punt esborrat');
    } catch (err) {
      avis(err.message);
    }
  }

  const cancel = () => {
    meu.desat = true;
    esborrarEsborrany(clau);
    tornar(id ? `#/punt/${id}` : '#/');
  };

  const camp = (etiqueta, ...control) => h('label', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, etiqueta), control);
  const grup = (etiqueta, ...control) => h('div', { class: 'camp' }, h('span', { class: 'camp-etiqueta' }, etiqueta), control);

  // Preus amb un tick per marcar el principal (el que surt a la llista). Tornar-lo a tocar el desmarca.
  const ticks = [];
  const pintarTicks = () => ticks.forEach((t) => {
    const marcat = c.preuPrincipal === t.dataset.valor;
    t.setAttribute('aria-pressed', String(marcat));
    t.textContent = marcat ? '✓ Principal' : 'Principal';
  });
  const campPreu = (valor, k, etiqueta) => {
    const tick = h('button', {
      class: 'boto boto-petit tick', 'data-valor': valor, 'aria-label': `${etiqueta}: preu principal`,
      onclick: () => { c.preuPrincipal = c.preuPrincipal === valor ? null : valor; pintarTicks(); desarEsborrany(); },
    });
    ticks.push(tick);
    return grup(etiqueta, h('div', { class: 'preu-fila' }, campText(k, { inputmode: 'decimal', 'aria-label': etiqueta }), tick));
  };

  const form = h('form', { class: 'vista formulari', onsubmit: (e) => e.preventDefault(), novalidate: true },
    titol(id ? 'Editar punt' : 'Nou punt'),
    h('div', { class: 'contingut' },
      h('section', { class: 'targeta' },
        h('div', { class: 'targeta-cap' }, h('h2', {}, 'Fotos'), botoFoto),
        graella, inFitxers),
      h('section', { class: 'targeta' },
        camp('Nom', campText('nom', { autocomplete: 'off', enterkeyhint: 'done' })),
        grup('Connectors', xips),
        grup('Potència teòrica', llistaCarregadors, xipsPotencia)),
      id ? h('section', { class: 'targeta' }, h('h2', {}, 'Actualitzar localització'), ubiText, ubiAvis, botoLlegir) : null,
      h('section', { class: 'targeta' },
        grup('Estat', h('div', { class: 'segment segment-estat', role: 'group', 'aria-label': 'Estat' }, botonsEstat)),
        grup('Valoració', h('div', { class: 'valoracio' }, estrelles, botoGold))),
      h('section', { class: 'targeta' },
        camp('Operador', campText('operador', { list: 'operadors', autocomplete: 'off' }), datalist),
        campPreu('lenta', 'preuLenta', `Preu càrrega lenta (${UNITAT_PREU})`),
        campPreu('rapida', 'preuRapida', `Preu càrrega ràpida (${UNITAT_PREU})`),
        camp('Notes', h('textarea', { rows: 7, value: c.observacions, oninput: (e) => { c.observacions = e.target.value; desarEsborrany(); } }))),
      id ? h('button', { class: 'boto boto-perill boto-ample', onclick: esborrar }, 'Esborrar punt') : null),
    h('div', { class: 'peu-fix' }, h('button', { class: 'boto', onclick: cancel }, 'Cancel·lar'), botoDesar));

  pintarUbi();
  pintarFotos();
  pintarEstrelles();
  pintarCarregadors();
  pintarTicks();
  // En un punt nou es demana la ubicació de seguida (si l'esborrany no en tenia).
  if (!id && !coordsValides(numero(c.lat), numero(c.lon))) llegirUbi({ maxEdat: 30000 });
  return form;
}

export function destroy() {
  neteja.forEach((f) => f());
  neteja = [];
  if (st && !st.desat) escriureEsborrany(st);
  st?.fotos.forEach((f) => URL.revokeObjectURL(f.url));
  st = null;
}

function campsInicials(p) {
  const q = normalitzar(p ?? { nom: '' });
  return {
    ...q,
    lat: p ? String(p.lat) : '',
    lon: p ? String(p.lon) : '',
    connectors: [...q.connectors],
    carregadors: q.carregadors.map((r) => ({ quantitat: r.quantitat, kw: ambComa(r.kw) })),
    preuLenta: senseUnitat(q.preuLenta),
    preuRapida: senseUnitat(q.preuRapida),
  };
}

const senseUnitat = (preu) => preu.replace(/\s*€\/kWh$/, '');

// Fotos del punt (en ordre) o de l'esborrany, cadascuna amb la URL de la miniatura.
async function fotosInicials(p, fotosBD, esborrany) {
  const perId = new Map(fotosBD.map((f) => [f.id, f]));
  let fotos;
  if (esborrany) {
    fotos = [];
    for (const e of esborrany.fotos) {
      if (e.nova && e.dataURL) {
        try {
          const gran = deDataURL(e.dataURL);
          fotos.push({ ...e, gran, mini: await ferMini(gran) });
        } catch { /* foto de l'esborrany malmesa: es descarta */ }
      } else if (perId.has(e.id)) {
        fotos.push(perId.get(e.id));
      }
    }
  } else {
    fotos = (p?.fotos ?? []).map((id) => perId.get(id)).filter(Boolean);
  }
  return fotos.map((f) => ({ ...f, url: URL.createObjectURL(f.mini) }));
}

function llegirEsborrany(clau) {
  try {
    return JSON.parse(sessionStorage.getItem(clau));
  } catch {
    return null;
  }
}

function escriureEsborrany(estat) {
  if (estat.desat) return;
  const fotos = estat.fotos.map((f) => (f.nova
    ? { id: f.id, nova: true, dataURL: f.dataURL, ample: f.ample, alt: f.alt, creat: f.creat }
    : { id: f.id }));
  const dades = { id: estat.id, camps: estat.camps, fotos, esborrades: estat.esborrades };
  try {
    sessionStorage.setItem(estat.clau, JSON.stringify(dades));
  } catch {
    // Si no hi caben les fotos, almenys es guarden els camps
    try {
      sessionStorage.setItem(estat.clau, JSON.stringify({ ...dades, fotos: fotos.filter((f) => !f.nova) }));
    } catch { /* sense espai */ }
  }
}

function esborrarEsborrany(clau) {
  try { sessionStorage.removeItem(clau); } catch { /* res */ }
}

// Demana que l'iOS no esborri les dades si es queda sense espai.
function demanarPersistencia() {
  navigator.storage?.persisted?.()
    .then((p) => p || navigator.storage.persist())
    .catch(() => {});
}
