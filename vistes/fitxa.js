// Detall d'un punt: fotos, dades i accions.
import { getPunt, fotosDePunt, desarPunt, carreguesDePunt, esborrarCarrega, ESTATS } from '../db.js';
import { h, avis, peu, botoTornar, noTrobat, dada, dataLlegible, dataHora, ambComa, avui } from '../util/dom.js';
import { enllacComArribar, posicioGuardada, distancia, formatDistancia } from '../util/geo.js';
import { formatDurada, formatKwh, formatKw, formatEuros, derivades } from '../util/carregues.js';

let urls = [];

export async function render({ id }) {
  const p = await getPunt(id);
  if (!p) return noTrobat('Punt');

  const [fotosBD, carregues] = await Promise.all([fotosDePunt(id), carreguesDePunt(id)]);
  const perId = new Map(fotosBD.map((f) => [f.id, f]));
  const fotos = p.fotos.map((fid) => perId.get(fid)).filter(Boolean);

  const pos = posicioGuardada();
  const coords = `${p.lat}, ${p.lon}`;

  // Línia de resum: estat (si se sap) · estrelles · distància. Es refà en apuntar una visita.
  const resum = h('p', { class: 'fitxa-estat' });
  const pintarResum = () => resum.replaceChildren(...[
    p.estat !== 'desconegut' ? [h('i', { class: `estat-punt e-${p.estat}` }), ESTATS[p.estat]] : null,
    p.valoracio ? h('span', { class: 'estrelles-text', 'aria-label': `${p.valoracio} de 5` }, '★'.repeat(p.valoracio) + '☆'.repeat(5 - p.valoracio)) : null,
    pos ? `a ${formatDistancia(distancia(pos, p))}` : null,
  ].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x])).flat());
  pintarResum();

  return h('div', { class: 'vista vista-fitxa' },
    fotos.length ? carrusel(fotos) : null,
    h('div', { class: 'contingut' },
      h('h2', { class: 'fitxa-nom' }, p.nom),
      resum,

      h('div', { class: 'accions' },
        h('a', { class: 'boto boto-primari', href: enllacComArribar(p), target: '_blank', rel: 'noopener' }, 'Com arribar')),

      seccioCarregues(p.id, carregues),
      seccioVisites(p, pintarResum),

      h('dl', { class: 'blocs' },
        dada('Connectors', p.connectors.length ? h('span', { class: 'xips' }, p.connectors.map((c) => h('span', { class: 'xip xip-estatic' }, c))) : null),
        dada('Potència', p.potenciaKw ? `${ambComa(p.potenciaKw)} kW` : null),
        dada('Operador', p.operador),
        dada('Preu', p.preu),
        dada('Coordenades', `${coords}${p.precisio != null ? ` · ±${p.precisio} m` : ''}`),
        dada('Observacions', p.observacions ? h('span', { class: 'text-llarg' }, p.observacions) : null)),

      h('p', { class: 'fitxa-peu' }, `Creat el ${dataLlegible(p.creat)}`)),
    peu(botoTornar(), h('a', { href: `#/editar/${p.id}`, class: 'boto boto-primari' }, 'Editar')));
}

export function destroy() {
  urls.forEach((u) => URL.revokeObjectURL(u));
  urls = [];
  document.querySelector('.visor')?.remove();
}

const urlDe = (blob) => {
  const u = URL.createObjectURL(blob);
  urls.push(u);
  return u;
};

function carrusel(fotos) {
  const n = fotos.length;
  return h('div', { class: 'carrusel' },
    fotos.map((f, i) => {
      const src = urlDe(f.gran);
      return h('figure', { class: 'carrusel-foto' },
        h('img', {
          src, alt: `Foto ${i + 1}`, loading: i ? 'lazy' : 'eager',
          width: f.ample, height: f.alt, onclick: () => visor(src),
        }),
        n > 1 ? h('figcaption', {}, h('span', { class: 'comptador' }, `${i + 1}/${n}`)) : null);
    }));
}

// Foto a pantalla completa; es tanca en tocar-la.
function visor(src) {
  const el = h('div', { class: 'visor', role: 'dialog', 'aria-label': 'Foto', onclick: () => el.remove() },
    h('img', { src, alt: '' }),
    h('button', { class: 'visor-tancar', 'aria-label': 'Tancar' }, '✕'));
  document.body.append(el);
}

// Càrregues registrades (de la més recent a la més antiga) amb els totals del punt
function seccioCarregues(puntId, carregues) {
  const total = h('p', { class: 'suau' });
  const llista = h('ul', { class: 'visites carregues' });

  const pintar = () => {
    const n = carregues.length;
    const suma = (k) => carregues.reduce((t, c) => t + (c[k] ?? 0), 0);
    total.textContent = n
      ? `${n} ${n === 1 ? 'càrrega' : 'càrregues'} · ${formatKwh(suma('energiaKwh'))} · ${formatEuros(suma('preu'))}`
      : 'Encara no hi has registrat cap càrrega.';
    llista.replaceChildren(...carregues.map((c) => {
      const { preuKwh, potenciaCalc } = derivades(c);
      const xifres = [
        formatKwh(c.energiaKwh), formatEuros(c.preu), formatDurada(c.duradaMin),
        c.potenciaKw != null ? formatKw(c.potenciaKw) : potenciaCalc != null ? `≈ ${formatKw(potenciaCalc)}` : '',
        preuKwh != null ? `${formatEuros(preuKwh)}/kWh` : '',
      ].filter(Boolean).join(' · ');
      return h('li', { class: 'carrega' },
        c.captura ? h('img', { class: 'carrega-mini', src: urlDe(c.captura), alt: 'Captura', loading: 'lazy', onclick: (e) => visor(e.target.src) }) : null,
        h('div', { class: 'carrega-cos' },
          h('div', { class: 'visita-cap' },
            h('span', {}, dataHora(c.data)),
            h('button', { class: 'visita-esborrar', 'aria-label': 'Esborrar la càrrega', onclick: () => esborrar(c) }, '✕')),
          h('p', { class: 'carrega-xifres' }, xifres),
          c.nota ? h('p', { class: 'text-llarg' }, c.nota) : null));
    }));
  };

  async function esborrar(c) {
    if (!confirm('Vols esborrar aquesta càrrega?')) return;
    try {
      await esborrarCarrega(c.id);
      carregues.splice(carregues.indexOf(c), 1);
      pintar();
    } catch (e) {
      avis(e.message);
    }
  }

  pintar();
  return h('section', { class: 'targeta' },
    h('div', { class: 'targeta-cap' }, h('h2', {}, 'Càrregues'), h('a', { href: `#/carrega/${puntId}`, class: 'boto boto-primari boto-petit' }, '＋ Registrar')),
    total, llista);
}

// Visites: «He carregat avui» amb l'estat i una nota. L'estat de la visita passa a ser el del punt.
function seccioVisites(p, enCanviar) {
  const llista = h('ul', { class: 'visites' });
  const formulari = h('div', { class: 'visita-form', hidden: true });
  const botoNova = h('button', { class: 'boto boto-primari boto-petit', onclick: obrir }, '＋ He carregat avui');

  // Les més recents primer
  const pintar = () => llista.replaceChildren(...p.visites.map((v, i) => h('li', {},
    h('div', { class: 'visita-cap' },
      h('i', { class: `estat-punt e-${v.estat}` }),
      h('span', {}, dataHora(v.data), v.estat !== 'desconegut' ? ` · ${ESTATS[v.estat]}` : ''),
      h('button', { class: 'visita-esborrar', 'aria-label': 'Esborrar la visita', onclick: () => esborrar(i) }, '✕')),
    v.nota ? h('p', { class: 'text-llarg' }, v.nota) : null)).reverse());

  async function desar(canvis) {
    Object.assign(p, canvis, { actualitzat: new Date().toISOString() });
    await desarPunt(p);
    pintar();
    enCanviar();
  }

  function obrir() {
    let estat = p.estat === 'desconegut' ? 'funciona' : p.estat;
    const nota = h('textarea', { rows: 3, class: 'visita-nota', placeholder: 'Nota opcional: plaça, velocitat, incidències…' });
    const botons = ['funciona', 'parcial', 'no-funciona'].map((valor) => h('button', {
      'aria-pressed': String(estat === valor), 'data-valor': valor,
      onclick: () => {
        estat = valor;
        botons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.valor === valor)));
      },
    }, ESTATS[valor]));
    const confirmar = async () => {
      try {
        const visita = { data: new Date().toISOString(), estat, nota: nota.value.trim() };
        await desar({ visites: [...p.visites, visita], estat, darreraVisita: avui() });
        tancar();
        avis('Visita apuntada');
      } catch (e) {
        avis(e.message);
      }
    };
    formulari.replaceChildren(
      h('div', { class: 'segment segment-estat', role: 'group', 'aria-label': 'Estat' }, botons),
      nota,
      h('div', { class: 'accions accions-visita' },
        h('button', { class: 'boto', onclick: tancar }, 'Cancel·lar'),
        h('button', { class: 'boto boto-primari', onclick: confirmar }, 'Desar visita')));
    formulari.hidden = false;
    botoNova.hidden = true;
  }

  function tancar() {
    formulari.hidden = true;
    botoNova.hidden = false;
  }

  async function esborrar(i) {
    if (!confirm('Vols esborrar aquesta visita?')) return;
    try {
      await desar({ visites: p.visites.filter((_, j) => j !== i) });
    } catch (e) {
      avis(e.message);
    }
  }

  pintar();
  return h('section', { class: 'targeta' },
    h('div', { class: 'targeta-cap' }, h('h2', {}, 'Visites'), botoNova),
    formulari,
    llista);
}
