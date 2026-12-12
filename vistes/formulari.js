// Nou punt (#/nou) i edició (#/editar/:id).
import { getPunt, fotosDePunt, totsPunts, desarPunt, esborrarPunt, normalitzar, CONNECTORS, ESTATS, ACCESSOS } from '../db.js';
import { h, avis, barra, noTrobat, avui, araHora, numero, ambComa, tornar } from '../util/dom.js';
import { llegirPosicio, coordsValides, extreureCoordenades, arrodonir } from '../util/geo.js';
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

  // 1. Ubicació
  const ubiText = h('p', { class: 'ubi-text' });
  const ubiAvis = h('p', { class: 'avis-inline', hidden: true });
  const canviCoord = (k) => (e) => { c[k] = e.target.value; c.precisio = null; pintarUbi(); desarEsborrany(); };
  const inLat = h('input', { type: 'text', inputmode: 'decimal', value: c.lat, placeholder: 'Latitud', 'aria-label': 'Latitud', oninput: canviCoord('lat') });
  const inLon = h('input', { type: 'text', inputmode: 'decimal', value: c.lon, placeholder: 'Longitud', 'aria-label': 'Longitud', oninput: canviCoord('lon') });
  const inEnllac = h('input', {
    type: 'text', placeholder: 'o enganxa un enllaç de Mapes', 'aria-label': 'Enllaç de Mapes', autocomplete: 'off',
    oninput: (e) => {
      const r = extreureCoordenades(e.target.value);
      if (!r) return;
      posarCoords(r.lat, r.lon, null);
      e.target.value = '';
      avis('Coordenades extretes de l\'enllaç');
    },
  });
  const botoLlegir = h('button', { class: 'boto boto-petit', onclick: () => llegirUbi({ forcar: true }) }, 'Tornar a llegir');

  function posarCoords(lat, lon, precisio) {
    c.lat = String(lat);
    c.lon = String(lon);
    c.precisio = precisio;
    inLat.value = c.lat;
    inLon.value = c.lon;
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

  function llegirUbi(opcions) {
    pintarUbi('Buscant la ubicació…');
    botoLlegir.disabled = true;
    meu.lectura = llegirPosicio(opcions)
      .then((pos) => { if (st === meu) posarCoords(pos.lat, pos.lon, pos.precisio); })
      .catch((e) => { pintarUbi(); ubiAvis.hidden = false; ubiAvis.textContent = e.message; })
      .finally(() => { botoLlegir.disabled = false; meu.lectura = null; });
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
        const foto = { id: crypto.randomUUID(), ...r, text: '', creat: new Date().toISOString(), nova: true, url: URL.createObjectURL(r.mini) };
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
    const n = meu.fotos.length;
    graella.replaceChildren(...meu.fotos.map((f, i) => h('div', { class: 'foto-item' },
      h('img', { src: f.url, alt: `Foto ${i + 1}` }),
      h('input', {
        type: 'text', class: 'foto-text', placeholder: 'Peu de foto', value: f.text, 'aria-label': `Peu de la foto ${i + 1}`,
        oninput: (e) => { f.text = e.target.value; desarEsborrany(); },
      }),
      h('div', { class: 'foto-botons' },
        h('button', { 'aria-label': 'Moure a l\'esquerra', disabled: i === 0, onclick: () => moure(i, -1) }, '◀'),
        h('button', { 'aria-label': 'Moure a la dreta', disabled: i === n - 1, onclick: () => moure(i, 1) }, '▶'),
        h('button', { class: 'perill', 'aria-label': 'Esborrar la foto', onclick: () => treure(i) }, '✕')))));
  }

  function moure(i, d) {
    [meu.fotos[i], meu.fotos[i + d]] = [meu.fotos[i + d], meu.fotos[i]];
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

  // 5. Estat i valoració
  const segmentat = (k, opcions, etiqueta) => {
    const botons = Object.entries(opcions).map(([valor, text]) => h('button', {
      'aria-pressed': String(c[k] === valor), 'data-valor': valor,
      onclick: () => {
        c[k] = valor;
        botons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valor === valor)));
        desarEsborrany();
      },
    }, text));
    return h('div', { class: `segment segment-${k}`, role: 'group', 'aria-label': etiqueta }, botons);
  };

  const estrelles = h('div', { class: 'estrelles', role: 'group', 'aria-label': 'Valoració' });
  const pintarEstrelles = () => estrelles.replaceChildren(...[1, 2, 3, 4, 5].map((n) => h('button', {
    'aria-label': `${n} de 5`, 'aria-pressed': String((c.valoracio ?? 0) >= n),
    onclick: () => { c.valoracio = c.valoracio === n ? null : n; pintarEstrelles(); desarEsborrany(); },
  }, (c.valoracio ?? 0) >= n ? '★' : '☆')));

  // 6. Suggeriments d'operador
  const operadors = [...new Set(totsElsPunts.map((p) => p.operador.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ca'));
  const datalist = h('datalist', { id: 'operadors' }, operadors.map((o) => h('option', { value: o })));

  // 7. Desar i esborrar
  const botoDesar = h('button', { class: 'boto boto-primari boto-ample', onclick: desar }, 'Desar');

  async function desar() {
    if (botoDesar.disabled) return;
    botoDesar.disabled = true;
    botoDesar.textContent = 'Desant…';
    try {
      if (meu.lectura) await meu.lectura;
      const lat = numero(c.lat);
      const lon = numero(c.lon);
      if (!coordsValides(lat, lon)) throw new Error('Falta la ubicació: llegeix-la o entra les coordenades.');
      const ara = new Date().toISOString();
      const punt = {
        ...meu.original,
        id: meu.id,
        nom: c.nom.trim() || `Punt ${araHora()}`,
        lat: arrodonir(lat),
        lon: arrodonir(lon),
        precisio: c.precisio,
        connectors: CONNECTORS.filter((x) => c.connectors.includes(x)),
        potenciaKw: numero(c.potenciaKw),
        acces: c.acces,
        estat: c.estat,
        valoracio: c.valoracio,
        fotos: meu.fotos.map((f) => f.id),
        creat: meu.original?.creat ?? ara,
        actualitzat: ara,
        darreraVisita: c.darreraVisita || null,
      };
      for (const k of ['adreca', 'operador', 'preu', 'observacions']) punt[k] = c[k].trim();
      // Només s'escriuen les fotos noves o amb el peu canviat
      const fotos = meu.fotos
        .filter((f) => f.nova || f.text.trim() !== f.textOriginal)
        .map((f) => ({ id: f.id, puntId: meu.id, gran: f.gran, mini: f.mini, ample: f.ample, alt: f.alt, text: f.text.trim(), creat: f.creat }));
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

  const form = h('form', { class: 'vista formulari', onsubmit: (e) => e.preventDefault(), novalidate: true },
    barra(id ? 'Editar punt' : 'Nou punt', h('button', { class: 'barra-boto', onclick: cancel }, 'Cancel·lar')),
    h('div', { class: 'contingut' },
      h('section', { class: 'targeta' },
        h('div', { class: 'targeta-cap' }, h('h2', {}, 'Ubicació'), botoLlegir),
        ubiText, ubiAvis,
        h('div', { class: 'dues-col' }, inLat, inLon),
        inEnllac),
      h('section', { class: 'targeta' },
        h('div', { class: 'targeta-cap' }, h('h2', {}, 'Fotos'), botoFoto),
        graella, inFitxers),
      h('section', { class: 'targeta' },
        camp('Nom', campText('nom', { placeholder: `Punt ${araHora()}`, autocomplete: 'off', enterkeyhint: 'done' })),
        grup('Connectors', xips),
        camp('Potència (kW)', campText('potenciaKw', { inputmode: 'decimal', placeholder: 'p. ex. 150' }))),
      h('section', { class: 'targeta' },
        grup('Estat', segmentat('estat', ESTATS, 'Estat')),
        grup('Valoració', estrelles)),
      h('section', { class: 'targeta' },
        camp('Operador', campText('operador', { list: 'operadors', autocomplete: 'off' }), datalist),
        camp('Preu', campText('preu', { placeholder: 'p. ex. 0,49 €/kWh' })),
        grup('Accés', segmentat('acces', ACCESSOS, 'Accés')),
        camp('Adreça', campText('adreca')),
        camp('Darrera visita', h('input', { type: 'date', value: c.darreraVisita ?? '', oninput: (e) => { c.darreraVisita = e.target.value; desarEsborrany(); } })),
        camp('Observacions', h('textarea', { rows: 4, value: c.observacions, placeholder: 'Plaça, horari, app necessària…', oninput: (e) => { c.observacions = e.target.value; desarEsborrany(); } }))),
      id ? h('button', { class: 'boto boto-perill boto-ample', onclick: esborrar }, 'Esborrar punt') : null),
    h('div', { class: 'peu-fix' }, botoDesar));

  pintarUbi();
  pintarFotos();
  pintarEstrelles();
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
  const q = normalitzar(p ?? { nom: '', darreraVisita: avui() });
  return {
    ...q,
    lat: p ? String(p.lat) : '',
    lon: p ? String(p.lon) : '',
    connectors: [...q.connectors],
    potenciaKw: q.potenciaKw != null ? ambComa(q.potenciaKw) : '',
    darreraVisita: q.darreraVisita ?? '',
  };
}

// Fotos del punt (en ordre) o de l'esborrany, cadascuna amb la URL de la miniatura.
async function fotosInicials(p, fotosBD, esborrany) {
  const perId = new Map(fotosBD.map((f) => [f.id, { ...f, text: f.text ?? '', textOriginal: f.text ?? '' }]));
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
        fotos.push({ ...perId.get(e.id), text: e.text ?? '' });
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
    ? { id: f.id, nova: true, dataURL: f.dataURL, ample: f.ample, alt: f.alt, text: f.text, creat: f.creat }
    : { id: f.id, text: f.text }));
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
