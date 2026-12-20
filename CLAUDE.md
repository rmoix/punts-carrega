# Punts de càrrega · Convencions

PWA personal per apuntar punts de càrrega des de l'iPhone. Tot es guarda al dispositiu (IndexedDB).
L'especificació completa és a `ESPECIFICACIO.md`.

- Interfície i comentaris en **català**.
- Sense compilació. Dues dependències, carregades des de CDN amb SRI i només on calen: Leaflet (`vistes/mapa.js`) i Tesseract.js (`util/carregues.js`). Si cal una altra llibreria, primer s'ha d'argumentar i afegir a `ESPECIFICACIO.md`.
- L'extracció de dades de l'OCR (`extreureDades`) és una funció pura: quan s'afini, cal provar-la amb el text real de les captures (`captures[].text` de cada càrrega).
- JS modern (ES2022), mòduls ES, `const` i `let`, funcions petites. Res de classes si una funció ja serveix.
- Tot l'accés a IndexedDB passa per `db.js`.
- Cada vista (`vistes/*.js`) exporta `async function render(params)`, que retorna un element, i opcionalment `destroy()` per alliberar URL d'objecte i observadors.
- Per construir DOM es fa servir `h()` de `util/dom.js`.
- Cal pujar `VERSIO` a `sw.js` a cada canvi publicat que afecti el codi. Si s'afegeix un fitxer, s'ha d'afegir també a `FITXERS` de `sw.js`.
- Cap dada personal (punts, fotos, exports) s'ha de pujar al repositori: `*.json` d'exportació al `.gitignore`.
- Pressupost: el codi (sense icones ni Leaflet/Tesseract) ha de pesar menys de 110 KB sense comprimir i menys de 35 KB amb gzip.

## Provar
`python3 -m http.server 8000` i obrir `http://localhost:8000` a Safari (o Chrome).
