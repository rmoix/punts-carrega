// Reducció d'imatges al dispositiu. El canvas elimina l'EXIF (inclosa la posició GPS).

const GRAN = { costat: 1024, qualitat: 0.7 };
const MINI = { costat: 240, qualitat: 0.6 };

// Retorna { font, ample, alt, tancar } amb la imatge ben orientada.
async function decodificar(blob) {
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { font: bmp, ample: bmp.width, alt: bmp.height, tancar: () => bmp.close() };
  } catch {
    // Alternativa per a navegadors que no accepten el format o les opcions
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error('No s\'ha pogut llegir la imatge.');
    }
    return { font: img, ample: img.naturalWidth, alt: img.naturalHeight, tancar: () => URL.revokeObjectURL(url) };
  }
}

async function escalar({ font, ample, alt }, { costat, qualitat }) {
  const k = Math.min(1, costat / Math.max(ample, alt));
  const w = Math.max(1, Math.round(ample * k));
  const hh = Math.max(1, Math.round(alt * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = hh;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(font, 0, 0, w, hh);
  const blob = await new Promise((resol, rebutja) =>
    canvas.toBlob((b) => (b ? resol(b) : rebutja(new Error('No s\'ha pogut codificar la imatge.'))), 'image/jpeg', qualitat));
  canvas.width = canvas.height = 0; // allibera la memòria del canvas a l'iOS
  return { blob, ample: w, alt: hh };
}

// Entrada: File de l'<input>. Sortida: { gran, mini, ample, alt }
export async function reduir(fitxer) {
  const img = await decodificar(fitxer);
  try {
    const gran = await escalar(img, GRAN);
    const mini = await escalar(img, MINI);
    return { gran: gran.blob, mini: mini.blob, ample: gran.ample, alt: gran.alt };
  } finally {
    img.tancar();
  }
}

// Captura de l'app de l'operador: més gran que una foto perquè el text es pugui llegir (OCR).
export async function reduirCaptura(fitxer) {
  const img = await decodificar(fitxer);
  try {
    return (await escalar(img, { costat: 2000, qualitat: 0.8 })).blob;
  } finally {
    img.tancar();
  }
}

// Torna a generar la miniatura a partir de la foto gran (en importar).
export async function ferMini(blob) {
  const img = await decodificar(blob);
  try {
    return (await escalar(img, MINI)).blob;
  } finally {
    img.tancar();
  }
}

export const aDataURL = (blob) => new Promise((resol, rebutja) => {
  const r = new FileReader();
  r.onload = () => resol(r.result);
  r.onerror = () => rebutja(r.error);
  r.readAsDataURL(blob);
});

export function deDataURL(dataURL) {
  const [cap, dades] = dataURL.split(',');
  const tipus = cap.match(/^data:([^;]+)/)?.[1] ?? 'image/jpeg';
  const bin = atob(dades);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: tipus });
}
