// Detall d'un punt: fotos, càrregues i dades.
import { getPunt, fotosDePunt, carreguesDePunt, ESTATS } from '../db.js';
import { h, peu, botoTornar, noTrobat, dada, dataLlegible, dataHora, ambComa } from '../util/dom.js';
import { posicioGuardada, distancia, formatDistancia } from '../util/geo.js';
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

  // Línia de resum: estat (si se sap) · estrelles · distància
  const resum = h('p', { class: 'fitxa-estat' }, ...[
    p.estat !== 'desconegut' ? [h('i', { class: `estat-punt e-${p.estat}` }), ESTATS[p.estat]] : null,
    p.valoracio ? h('span', { class: 'estrelles-text', 'aria-label': `${p.valoracio} de 5` }, '★'.repeat(p.valoracio) + '☆'.repeat(5 - p.valoracio)) : null,
    pos ? `a ${formatDistancia(distancia(pos, p))}` : null,
  ].filter(Boolean).flatMap((x, i) => (i ? [' · ', x] : [x])));

  return h('div', { class: 'vista vista-fitxa' },
    fotos.length ? carrusel(fotos) : null,
    h('div', { class: 'contingut' },
      h('h2', { class: 'fitxa-nom' }, p.nom),
      resum,

      seccioCarregues(p.id, carregues),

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

// Càrregues registrades (de la més recent a la més antiga) amb els totals del punt.
// Tocar-ne una l'obre per editar-la; tocar la miniatura obre la captura.
function seccioCarregues(puntId, carregues) {
  const n = carregues.length;
  const suma = (k) => carregues.reduce((t, c) => t + (c[k] ?? 0), 0);
  const total = n
    ? `${n} ${n === 1 ? 'càrrega' : 'càrregues'} · ${formatKwh(suma('energiaKwh'))} · ${formatEuros(suma('preu'))}`
    : 'Encara no hi has registrat cap càrrega.';

  const fila = (c) => {
    const { preuKwh, potenciaCalc } = derivades(c);
    const xifres = [
      formatKwh(c.energiaKwh), formatEuros(c.preu), formatDurada(c.duradaMin),
      c.potenciaKw != null ? formatKw(c.potenciaKw) : potenciaCalc != null ? `≈ ${formatKw(potenciaCalc)}` : '',
      preuKwh != null ? `${formatEuros(preuKwh)}/kWh` : '',
    ].filter(Boolean).join(' · ');
    const veure = (e) => { e.preventDefault(); visor(e.target.src); };
    return h('li', {},
      h('a', { href: `#/carrega/${puntId}/${c.id}`, class: 'carrega' },
        c.captura ? h('img', { class: 'carrega-mini', src: urlDe(c.captura), alt: 'Captura', loading: 'lazy', onclick: veure }) : null,
        h('span', { class: 'carrega-cos' },
          h('span', { class: 'carrega-data' }, c.estat ? h('i', { class: `estat-punt e-${c.estat}` }) : null, dataHora(c.data)),
          h('span', { class: 'carrega-xifres' }, xifres),
          c.nota ? h('span', { class: 'text-llarg suau' }, c.nota) : null),
        h('span', { class: 'carrega-fletxa', 'aria-hidden': 'true' }, '›')));
  };

  return h('section', { class: 'targeta' },
    h('div', { class: 'targeta-cap' }, h('h2', {}, 'Càrregues'), h('a', { href: `#/carrega/${puntId}`, class: 'boto boto-primari boto-petit' }, '＋ Registrar')),
    h('p', { class: 'suau' }, total),
    n ? h('ul', { class: 'carregues' }, carregues.map(fila)) : null);
}
