// Detall d'un punt: fotos, dades i accions.
import { getPunt, fotosDePunt, ESTATS, ACCESSOS } from '../db.js';
import { h, avis, barra, noTrobat, dada, dataLlegible, ambComa } from '../util/dom.js';
import { enllacComArribar, enllacMapes, posicioGuardada, distancia, formatDistancia } from '../util/geo.js';

let urls = [];

export async function render({ id }) {
  const p = await getPunt(id);
  if (!p) {
    return noTrobat('Punt');
  }

  const perId = new Map((await fotosDePunt(id)).map((f) => [f.id, f]));
  const fotos = p.fotos.map((fid) => perId.get(fid)).filter(Boolean);

  const pos = posicioGuardada();
  const coords = `${p.lat}, ${p.lon}`;

  return h('div', { class: 'vista vista-fitxa' },
    barra('', null, h('a', { href: `#/editar/${p.id}`, class: 'barra-boto' }, 'Editar')),
    fotos.length ? carrusel(fotos) : null,
    h('div', { class: 'contingut' },
      h('h2', { class: 'fitxa-nom' }, p.nom),
      h('p', { class: 'fitxa-estat' },
        h('i', { class: `estat-punt e-${p.estat}` }), ESTATS[p.estat] ?? p.estat,
        p.valoracio ? h('span', { class: 'estrelles-text', 'aria-label': `${p.valoracio} de 5` }, ' · ', '★'.repeat(p.valoracio) + '☆'.repeat(5 - p.valoracio)) : null,
        pos ? h('span', { class: 'suau' }, ` · a ${formatDistancia(distancia(pos, p))}`) : null),

      h('div', { class: 'accions' },
        h('a', { class: 'boto boto-primari', href: enllacComArribar(p), target: '_blank', rel: 'noopener' }, 'Com arribar'),
        h('a', { class: 'boto', href: enllacMapes(p), target: '_blank', rel: 'noopener' }, 'Veure a Mapes'),
        h('button', { class: 'boto', onclick: () => copiar(coords) }, 'Copiar coordenades')),

      h('dl', { class: 'blocs' },
        dada('Connectors', p.connectors.length ? h('span', { class: 'xips' }, p.connectors.map((c) => h('span', { class: 'xip xip-estatic' }, c))) : null),
        dada('Potència', p.potenciaKw ? `${ambComa(p.potenciaKw)} kW` : null),
        dada('Operador', p.operador),
        dada('Preu', p.preu),
        dada('Accés', ACCESSOS[p.acces]),
        dada('Adreça', p.adreca),
        dada('Coordenades', `${coords}${p.precisio != null ? ` · ±${p.precisio} m` : ''}`),
        dada('Observacions', p.observacions ? h('span', { class: 'text-llarg' }, p.observacions) : null)),

      h('p', { class: 'fitxa-peu suau' },
        `Creat el ${dataLlegible(p.creat)}`,
        p.darreraVisita ? h('br') : null,
        p.darreraVisita ? `Darrera visita: ${dataLlegible(p.darreraVisita)}` : null)));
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
  const imatges = fotos.map((f) => ({ src: urlDe(f.gran), text: f.text }));
  return h('div', { class: 'carrusel' },
    imatges.map((im, i) => h('figure', { class: 'carrusel-foto' },
      h('img', {
        src: im.src, alt: im.text || `Foto ${i + 1}`, loading: i ? 'lazy' : 'eager',
        width: fotos[i].ample, height: fotos[i].alt, onclick: () => visor(im),
      }),
      im.text || fotos.length > 1
        ? h('figcaption', {}, im.text, fotos.length > 1 ? h('span', { class: 'comptador' }, `${i + 1}/${fotos.length}`) : null)
        : null)));
}

// Foto a pantalla completa; es tanca en tocar-la.
function visor({ src, text }) {
  const el = h('div', { class: 'visor', role: 'dialog', 'aria-label': 'Foto', onclick: () => el.remove() },
    h('img', { src, alt: text || '' }),
    text ? h('p', {}, text) : null,
    h('button', { class: 'visor-tancar', 'aria-label': 'Tancar' }, '✕'));
  document.body.append(el);
}

async function copiar(text) {
  try {
    await navigator.clipboard.writeText(text);
    avis('Coordenades copiades');
  } catch {
    prompt('Copia les coordenades:', text);
  }
}
