// Ubicació actual, distàncies i enllaços a Google Maps.

let darrera = null;   // { lat, lon, precisio, quan } — es guarda durant la sessió
let pendent = null;

export const posicioGuardada = () => darrera;

const MISSATGES = {
  1: 'Permís d\'ubicació denegat. Pots entrar les coordenades a mà.',
  2: 'No s\'ha pogut obtenir la ubicació.',
  3: 'La ubicació ha trigat massa. Torna-ho a provar.',
};

// forcar: ignora la posició guardada. maxEdat: ms que pot tenir la posició guardada.
export function llegirPosicio({ forcar = false, maxEdat = Infinity } = {}) {
  if (darrera && !forcar && Date.now() - darrera.quan <= maxEdat) return Promise.resolve(darrera);
  if (pendent) return pendent;
  pendent = new Promise((resol, rebutja) => {
    if (!('geolocation' in navigator)) return rebutja(new Error('Aquest navegador no té geolocalització.'));
    navigator.geolocation.getCurrentPosition(
      (p) => {
        darrera = {
          lat: arrodonir(p.coords.latitude),
          lon: arrodonir(p.coords.longitude),
          precisio: Math.round(p.coords.accuracy),
          quan: Date.now(),
        };
        resol(darrera);
      },
      (e) => rebutja(new Error(MISSATGES[e.code] ?? e.message)),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: forcar ? 0 : 30000 },
    );
  }).finally(() => { pendent = null; });
  return pendent;
}

export const lecturaPendent = () => pendent;

// Diu si ja tenim permís, per demanar la ubicació sense molestar.
export async function permisConcedit() {
  try {
    return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted';
  } catch {
    return false;
  }
}

export const arrodonir = (n) => Math.round(n * 1e6) / 1e6;

// Distància en metres (fórmula de haversine)
export function distancia(a, b) {
  const R = 6371000;
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

export function formatDistancia(m) {
  if (m < 1000) return `${Math.round(m / 10) * 10} m`;
  if (m < 10000) return `${(m / 1000).toFixed(1).replace('.', ',')} km`;
  return `${Math.round(m / 1000)} km`;
}

export const coordsValides = (lat, lon) =>
  Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0);

// Extreu lat,lon d'un enllaç d'Apple/Google Maps o d'un text «41.47, 2.08».
export function extreureCoordenades(text) {
  let t = String(text ?? '');
  try { t = decodeURIComponent(t); } catch { /* es queda tal qual */ }
  const patrons = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
    /[?&](?:ll|q|daddr|sll|query|destination|center|coordinate)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/,
  ];
  for (const p of patrons) {
    const m = t.match(p);
    if (!m) continue;
    const lat = parseFloat(m[1]);
    const lon = parseFloat(m[2]);
    if (coordsValides(lat, lon)) return { lat: arrodonir(lat), lon: arrodonir(lon) };
  }
  return null;
}

// Google Maps (enllaços universals: obren l'app si hi és, i si no, la web)
export const enllacComArribar = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=driving`;
export const enllacMapes = (p) => `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
