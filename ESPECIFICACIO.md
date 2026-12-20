# Punts de càrrega · Especificació inicial

App web personal (PWA) per apuntar punts de càrrega de cotxes elèctrics des de l'iPhone.
És d'un sol usuari, funciona offline i no té servidor de dades: **tot es guarda al mateix iPhone**.

Aquest document és el punt de partida del repositori. Explica què s'ha de construir, com i en quin ordre.

---

## 1. Objectius i límits

**Objectius**
- Registrar un punt de càrrega en menys de 30 segons, dret al costat del carregador: ubicació GPS, nom, connectors, observacions i 1–3 fotos.
- Consultar els punts guardats sense cobertura, per exemple en un pàrquing soterrani.
- Trobar ràpidament els punts que tinc més a prop.
- Registrar cada càrrega (energia, preu, temps, potència) a partir d'una captura de l'app de l'operador.
- Que les dades no es perdin: exportar i importar còpies de seguretat.

**Fora de l'abast (expressament)**
- Usuaris, login, permisos.
- Servidor de dades, API, base de dades al núvol, sincronització.
- Publicació a l'App Store.

**Principis**
1. **Lleugeresa:** sense compilació ni frameworks. Dues dependències carregades des de CDN i només on calen: Leaflet a la pantalla de mapa (6.6) i Tesseract.js en llegir una captura de càrrega (6.7). L'app sencera hauria de pesar menys de 110 KB sense comprimir (menys de 35 KB amb gzip), sense comptar les icones ni les dependències carregades des de CDN.
2. **Velocitat:** la llista s'ha de pintar en menys de 300 ms des de la icona, perquè tot es carrega de la memòria cau local.
3. **Offline per defecte:** qualsevol funció, tret del mapa i de la primera lectura OCR, ha de funcionar en mode avió.
4. **Simplicitat:** HTML, CSS i JavaScript (mòduls ES), escrits a mà i fàcils de llegir.

---

## 2. On resideix cada cosa

| Element | On viu |
|---|---|
| Codi de l'app (HTML/CSS/JS, icones) | Un hosting estàtic amb HTTPS. Després de la primera obertura queda **copiat a l'iPhone** amb el service worker. |
| Dades (punts) | **IndexedDB de l'iPhone**. No surten mai del telèfon. |
| Fotos | **IndexedDB de l'iPhone**, com a `Blob` JPEG reduït |
| Còpies de seguretat | Un fitxer `.json` que es desa manualment a Fitxers / iCloud Drive |

### Per què cal un hosting si tot és local?
L'iOS només permet instal·lar una PWA a la pantalla d'inici i registrar-ne el service worker (que és el que la fa funcionar offline) si la pàgina ve d'un origen **HTTPS**. Un `index.html` obert des de l'app Fitxers no pot fer servir service worker, no té emmagatzematge persistent i no es pot instal·lar.

Per tant, l'hosting **només serveix els fitxers del codi un cop** (i quan hi ha una actualització). A partir d'aquí:
- L'app s'obre i funciona sense connexió.
- El servidor no rep ni guarda **cap dada** teva. No hi ha cap API.
- Si el hosting caigués, l'app ja instal·lada continuaria funcionant des de la memòria cau.

**Hosting triat: GitHub Pages** (gratuït, es publica amb `git push`). Cloudflare Pages també serviria exactament igual. La URL és pública, però només conté el codi buit, sense dades.

> ⚠️ **Important:** les dades d'IndexedDB queden lligades a l'**origen** (domini). Si es canvia de domini o d'usuari de GitHub, l'app nova començarà buida. Abans de canviar d'origen cal exportar i, després, importar.

---

## 3. Stack tècnic

| Peça | Tria | Motiu |
|---|---|---|
| UI | HTML i CSS sense frameworks, JS en mòduls ES | No cal compilar, carrega a l'instant |
| Base de dades | IndexedDB amb un petit embolcall propi (`db.js`, ~80 línies) | Evita dependències com Dexie |
| Offline | Service worker propi (`sw.js`) que serveix primer la memòria cau | Obertura instantània i sense xarxa |
| Instal·lació | `manifest.webmanifest` i les etiquetes `apple-*` | Icona a la pantalla d'inici, pantalla completa |
| Ubicació | `navigator.geolocation` | API nativa |
| Fotos | `<input type="file" accept="image/*">`, `createImageBitmap` i `<canvas>` → JPEG | Reducció al dispositiu, elimina les metadades EXIF |
| Navegació | Rutes amb hash (`#/punt/ID`) | Sense configuració de servidor |
| Proves locals | `python3 -m http.server` al Mac i Safari | Sense eines extra |

**No s'ha d'afegir cap `package.json` ni cap dependència npm** sense una bona raó, i abans cal actualitzar aquest document.

---

## 4. Estructura del repositori

```
/
├── index.html              # Esquelet de l'app, metaetiquetes iOS, <main id="app">
├── style.css               # Tots els estils (tokens de color, tema clar/fosc)
├── app.js                  # Arrencada, navegador de rutes, registre del SW
├── db.js                   # Embolcall d'IndexedDB (punts + fotos)
├── vistes/
│   ├── llista.js           # Pantalla principal: cerca, ordenació, llista
│   ├── fitxa.js            # Detall d'un punt
│   ├── formulari.js        # Nou / editar punt
│   ├── ajustos.js          # Exportar, importar, emmagatzematge, versió
│   ├── mapa.js             # Mapa amb tots els punts (Leaflet, només amb connexió)
│   └── carrega.js          # Registrar una càrrega (captura + OCR)
├── util/
│   ├── dom.js              # Ajudes de DOM (h(), avisos, dates, navegació enrere)
│   ├── fotos.js            # Reducció d'imatges i miniatures
│   ├── geo.js              # Ubicació actual, distància (haversine), enllaços a Google Maps
│   ├── copia.js            # Exportar / importar JSON
│   ├── carregues.js        # OCR (Tesseract.js), extracció de dades i format de les càrregues
│   └── lliscar.js          # Lliscar una fila de la llista per registrar una càrrega
├── sw.js                   # Service worker (ha de ser a l'arrel)
├── manifest.webmanifest
├── icones/
│   ├── apple-touch-icon.png   # 180×180, sense transparència
│   ├── icona-192.png
│   └── icona-512.png
├── ESPECIFICACIO.md        # Aquest document
└── CLAUDE.md               # Convencions per a l'assistent (vegeu la secció 13)
```

---

## 5. Model de dades

Base de dades IndexedDB `punts-carrega`, **versió 2**, amb tres magatzems (`carregues` s'afegeix a la v2).

### 5.1 Magatzem `punts` (keyPath `id`)

```js
{
  id: "b3f1…",              // crypto.randomUUID()
  nom: "Mercadona Sant Cugat",
  lat: 41.47312,            // número, 5–6 decimals
  lon: 2.08561,
  precisio: 12,             // metres, de la geolocalització (null si s'ha entrat a mà)
  adreca: "",               // text lliure, opcional
  operador: "Zunder",       // text lliure, opcional (amb suggeriments dels ja usats)
  connectors: ["CCS2", "TYPE 2"],    // vegeu la llista tancada a sota
  carregadors: [            // potència teòrica: quants carregadors n'hi ha de cada potència (v11)
    { quantitat: 2, kw: 60 }, { quantitat: 3, kw: 7 }
  ],                        // els punts antics amb només `potenciaKw` el reben com a 1 carregador
  potenciaKw: 60,           // la potència més alta dels carregadors (o null); es manté per compatibilitat
  preuLenta: "0,28 €/kWh",  // càrrega lenta (AC). Es teclegen només els números; si és un número, s'hi afegeix « €/kWh»
  preuPrincipal: "rapida",  // 'lenta' | 'rapida' | null: el preu marcat amb el tick, que surt a la llista. Si falta, el que estigui omplert (la ràpida primer)
  preuRapida: "0,49 €/kWh", // càrrega ràpida (DC). Els punts d'abans de la v14 tenien un sol `preu`: passa a la ràpida si hi ha carregadors de més de 22 kW, si no a la lenta
  acces: "public",          // "public" | "clients" | "privat"
  estat: "funciona",        // "funciona" | "no-funciona" | "desconegut" (els «parcial» antics es llegeixen com a «funciona»)
  valoracio: 4,             // 1–5 o null
  gold: false,              // GOLD: punt espectacular, es marca a mà (si no hi és, true si el `medalla` antic de la v6 era "or")
  observacions: "Al -1, plaça 23. Cal app pròpia.",
  fotos: ["f1…", "f2…"],    // ids del magatzem `fotos`; la primera és la portada
  creat: "2026-12-12T10:31:00.000Z",
  actualitzat: "2026-12-12T10:31:00.000Z",
  darreraVisita: "2026-12-12",  // data (AAAA-MM-DD) de la darrera visita
  visites: []                   // historial antic (v3), sense interfície des de la v5
}
```

**Connectors (llista tancada, xips seleccionables):** `CCS2`, `TYPE 2`, `CHAdeMO`, `Schuko`, `Tesla`, `Altres`.
En llegir, `Tipus 2` (nom antic) es converteix en `TYPE 2`.

**Camps sense interfície:** `adreca`, `acces`, `medalla` (només a la v6; substituïda per `gold`), `visites` (substituïdes per les càrregues) i el `text` de les fotos ja no es mostren ni s'editen. Es conserven a les dades i a les còpies (no s'esborra mai un camp), però els punts nous els deixen buits.

**Índexs:** `actualitzat` (per ordenar per data).

### 5.2 Magatzem `fotos` (keyPath `id`)

```js
{
  id: "f1…",
  puntId: "b3f1…",
  gran: Blob,        // image/jpeg, costat llarg ≤ 1024 px, qualitat 0.7 (~80–150 KB)
  mini: Blob,        // image/jpeg, costat llarg ≤ 240 px, qualitat 0.6 (~10 KB)
  ample: 1024,
  alt: 768,
  text: "",          // peu de foto opcional
  creat: "…"
}
```

**Índexs:** `puntId`.

Les fotos van en un magatzem separat perquè carregar la llista sigui ràpid: només es llegeixen els punts i la `mini` de la primera foto.

### 5.3 Magatzem `carregues` (keyPath `id`) · des de la v2

```js
{
  id: "c1…",
  puntId: "b3f1…",
  data: "2026-12-12T10:31:00.000Z",   // quan es va carregar (editable)
  energiaKwh: 23.45,       // número o null
  preu: 11.49,             // € totals, número o null
  duradaMin: 41.2,         // minuts, número o null
  potenciaKw: 34.2,        // potència mitjana, número o null
  captures: [             // una o més captures (app de l'operador, del cotxe…), pot ser buida
    { imatge: Blob,        // image/jpeg, costat llarg ≤ 2000 px, qualitat 0.8
      text: "…" }          // text reconegut tal qual, per poder afinar l'extracció
  ],
  creat: "…",
  actualitzat: "…"
}
```

Fins a la v14 cada càrrega tenia una sola captura (`captura` i `textOcr`). En llegir-la passa a ser la primera de `captures`, i en desar-la els camps antics es treuen per no guardar la imatge dues vegades.

La data de la càrrega **més recent** (per `data`) passa a ser la `darreraVisita` del punt. Les càrregues antigues poden tenir `estat` i `nota`: es conserven però ja no es mostren (des de la v6 l'estat només es marca al punt i les notes només hi són al punt).

**Índexs:** `puntId`. Esborrar un punt esborra també les seves càrregues.
Es calculen al vol (no es desen): preu per kWh = `preu / energiaKwh`, i potència mitjana = `energiaKwh / hores` quan no se'n té la llegida.

### 5.4 Migracions
- Totes les versions s'han de gestionar a `onupgradeneeded` de `db.js`, amb un `switch (oldVersion)` que vagi caient d'un cas al següent.
- Mai s'ha d'esborrar un camp existent: els camps nous s'afegeixen amb un valor per defecte en llegir.

---

## 6. Pantalles i fluxos

Una sola columna, pensada per a l'iPhone Air en vertical. S'usa amb el polze: els botons principals van a la part de baix.

### 6.1 Llista (`#/`)
- Capçalera fixa amb el títol i un camp de **cerca**, que filtra per nom, operador, adreça i observacions.
- Sense filtres de moment (els de TERRASSA, SABADELL i GOLD es van treure a la v12; són a l'historial de git, commit 05e7990).
- **Ordenació:** «A prop» (per defecte si hi ha ubicació), «Recents» o «Nom».
  - «A prop» demana la ubicació un cop i mostra la distància a cada fila («350 m», «12 km»).
- Cada fila mostra la miniatura de la foto de portada, el nom, els carregadors en format compacte («2×60 + 3×7 kW») i el preu principal («0,49 €/kWh»; si és buit, l'altre), la distància, un punt de color segons l'estat i, a la dreta, la insígnia daurada «GOLD» si ho és.
- **Botó flotant «＋»** a baix a la dreta, que obre el formulari nou, i botó **⚙︎** a baix a l'esquerra per als ajustos.
- Botó **«🗺 Mapa»** a baix al centre.
- **Lliscar una fila de dreta a esquerra** mostra el botó verd «⚡ Registrar» (com a Mail de l'iOS). Un lliscament llarg (més del 55 % de l'amplada) obre directament el registre de càrrega. Tocar una fila oberta la tanca. Sota la llista, una línia ho explica.
- Estat buit: un missatge amb els botons «Afegeix el primer punt» i «Importar una còpia».

### 6.0 Navegació
A dalt no hi ha cap botó: l'iOS desenfoca la franja de sota la barra d'estat i els enllaços hi queden borrosos. Les pantalles secundàries tenen un títol que es desplaça amb el contingut, i els botons de navegació van en una **barra fixa a baix** («‹ Punts», «Editar», «Cancel·lar», «Desar»).

### 6.2 Fitxa (`#/punt/:id`)
- Carrusel de fotos amb `scroll-snap`, començant per la portada. En tocar una foto s'obre a pantalla completa.
- Nom i línia de resum: estat (si no és «desconegut»), estrelles amb la insígnia «GOLD» al costat (si ho és) i distància.
- **Càrregues:** totals del punt (nombre, kWh, €), botó «＋ Registrar» i historial (de la més recent a la més antiga). Cada fila mostra la miniatura de la primera captura, la data i hora, kWh, €, temps, potència mitjana (o «≈» calculada) i €/kWh. Tocar la fila obre l'edició de la càrrega; tocar la miniatura l'obre a pantalla completa.
- Les dades en blocs (connectors, potència teòrica en format «2 × 60 kW · 3 × 7 kW», operador, preu de càrrega lenta, preu de càrrega ràpida, amb «· principal» al marcat si n'hi ha tots dos, notes). Les coordenades no es mostren. Els camps buits no es mostren.
- A baix, «‹ Punts» i «Editar». No hi ha enllaços a aplicacions de mapes.
- Al peu, la data de creació.

### 6.3 Formulari (`#/nou`, `#/editar/:id`)
Ordre pensat per omplir-lo ràpid allà mateix:
1. **Ubicació (només a `#/nou`):** es llegeix automàticament en obrir el formulari, sense cap bloc a la pantalla. Si en desar encara no n'hi ha (el GPS ha fallat), es torna a llegir; si tampoc no es pot, es mostra l'error i no es desa.
2. **Fotos:** botó «Afegir foto», que obre la càmera o la galeria. Les fotos es redueixen de seguida i se'n mostren les miniatures. Cada una té «☆ Portada» (la passa a primera posició) i «✕» (l'esborra).
3. **Nom** (obligatori; per defecte «Punt AAAA-MM-DD HH:MM» si es deixa buit).

Cap camp té text d'exemple (`placeholder`), ni aquí ni al registre de càrregues. Només el conserva el camp de cerca de la llista, que no és un exemple sinó l'explicació del que cerca.
4. **Connectors** (xips) i **potència teòrica**: una fila per a cada tipus de carregador, «[−] 3 [+] × [7] kW [✕]». Els xips de potències habituals (7, 11, 22, 50, 60, 100, 150 i 300 kW) n'afegeixen un d'aquella potència, o en sumen un si ja n'hi ha; «＋ Altra» afegeix una fila buida per escriure-la.
   - **A l'edició, a continuació: bloc «Actualitzar localització»** amb les coordenades desades i el botó «📍 Actualitzar amb la posició actual». Primer demana confirmació per sobreescriure-les, després llegeix el GPS (l'iOS demana permís si cal) i les substitueix. Es desa en tocar «Desar». A l'edició no hi ha el bloc d'ubicació amb camps manuals.
5. **Estat** (3 botons segmentats: Funciona, No funciona, Desconegut) i **valoració**: 5 estrelles (tornar a tocar la marcada la treu) i, al costat, el botó «GOLD» per marcar un punt espectacular.
6. Operador, preu de càrrega lenta i preu de càrrega ràpida (`inputmode="decimal"`, en €/kWh), cadascun amb un botó «Principal» (tick) per marcar el que surt a la llista (només un; tornar-lo a tocar el desmarca), i notes (`<textarea>` gran; és l'únic camp de notes de l'app).
7. Botons **«Cancel·lar»** i **«Desar»** fixos a baix. A l'edició hi ha també «Esborrar punt», amb confirmació.

Regles:
- Mentre s'edita, el formulari es desa com a esborrany a `sessionStorage`, perquè no es perdi res si l'iOS tanca l'app.
- En desar es fa una sola transacció que escriu el punt i les fotos noves i esborra les fotos eliminades.

### 6.4 Ajustos (`#/ajustos`)
- **Exportar còpia**: genera un JSON (secció 8) i l'obre amb `navigator.share({ files })` per desar-lo a Fitxers / iCloud Drive. Si `share` no està disponible, es descarrega.
- **Importar còpia**: selecciona un `.json` i ofereix dues opcions: «Fusionar» (per `id`, guanya el que tingui `actualitzat` més recent) o «Substituir-ho tot» (amb confirmació doble).
- Data de la darrera exportació, amb un avís si fa més de 30 dies.
- Espai utilitzat (`navigator.storage.estimate()`) i nombre de punts i fotos.
- Estat de `navigator.storage.persisted()`.
- Versió de l'app i botó «Buscar actualització».


### 6.6 Mapa (`#/mapa`)
- Leaflet 1.9.4 des de cdnjs, amb `integrity` (SRI) i `crossorigin`, i tessel·les d'OpenStreetMap amb l'atribució visible. **Només es carrega en obrir aquesta pantalla** i no és a la memòria cau del service worker. Sense connexió, la pantalla diu que el mapa necessita xarxa; la resta de l'app continua funcionant offline.
- Per què Leaflet: dibuixar un mapa de tessel·les amb zoom i desplaçament tàctil a mà seria molt més codi que l'app sencera. Són uns 42 KB amb gzip, que només es baixen quan s'obre el mapa.
- Cada punt és un cercle del color del seu estat. En tocar-lo s'obre un globus amb el nom, els connectors, la potència, l'estat i «Veure fitxa»; si és GOLD, la insígnia surt al costat del nom.
- La posició actual es mostra com un punt blau. Botó «◎ On sóc» a la barra de baix.
- En tema fosc, les tessel·les s'inverteixen amb un filtre CSS.

### 6.7 Registrar o editar una càrrega (`#/carrega/:punt`, `#/carrega/:punt/:carrega`)
S'hi arriba lliscant una fila de la llista o des de la fitxa («＋ Registrar»); per editar, tocant una càrrega de la fitxa.
1. **Captures:** botó «📷 Afegir foto o captura» (càmera o galeria, se'n poden triar diverses). Una càrrega pot tenir diverses captures, perquè sovint les dades estan repartides: el temps a l'app del cotxe, l'energia i l'import a la de l'operador. Cada imatge es redueix (≤ 2000 px) i es passa per OCR, d'una en una. Es mostren en una graella amb «✕ Treure».
2. **OCR:** Tesseract.js 5.1.1 des de jsDelivr, amb SRI, i dades de català i castellà (~2,7 MB). Es carrega només en triar una captura. El reconeixement es fa al dispositiu (WebAssembly): la imatge no surt mai de l'iPhone. Cal connexió la primera vegada; després la llibreria guarda les dades d'idioma.
3. **Extracció** (`extreureDades` a `util/carregues.js`): per línies, busca números amb unitat (kWh, kW, €, h:mm:ss, «1 h 5 min», «45 min») i els puntua segons les etiquetes properes (energia/consum, mitjana/media, total/import, durada/temps…). Accepta l'import amb el € davant o darrere («€ 8,70», «8,70 €», «8,70 EUR») i errors habituals de l'OCR en les unitats («kVVh», «KWh»). Exclou preus unitaris (€/kWh, €/min, €/session), consums per distància (kWh/100 km), IVA i subtotals, i temps de conducció. La potència només s'omple amb l'etiqueta de mitjana: les xifres soltes en kW solen ser l'instant del gràfic o els eixos. Prefereix «Tiempo de carga real» a «Tiempo de carga» i, si no hi ha cap temps escrit, el calcula amb les hores d'inici i de final. El format h:mm només es fa servir amb etiqueta, per no confondre'l amb l'hora de la barra d'estat. **És una heurística preparada per afinar amb captures reals:** el text reconegut es mostra («Text reconegut», el de totes les captures) i es desa amb cada captura.
4. **Camps:** data i hora, energia (kWh), preu total (€), temps (h:mm o minuts), potència mitjana (kW). No hi ha ni estat ni nota: es marquen al punt. Cada captura només omple els camps que encara són buits: no trepitja el que ha posat una captura anterior ni el que s'ha escrit a mà. Els que ha omplert l'OCR surten en verd fins que s'editen. A sota es mostra el preu per kWh i la potència mitjana calculada.
5. Cal almenys energia, preu o temps. «Desar» i «Cancel·lar» tornen a la pantalla d'on es venia.
6. A l'edició es poden afegir i treure captures (treure-ne una no buida els camps) i hi ha «Esborrar càrrega», amb confirmació.
7. Sense connexió o si l'OCR falla, les dades s'entren a mà.
---

## 7. Detalls tècnics clau

### 7.1 Reducció de fotos (`util/fotos.js`)
```js
// Entrada: File de l'<input>. Sortida: { gran, mini, ample, alt }
const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
// escalar al costat llarg ≤ 1024 → canvas → canvas.toBlob(cb, 'image/jpeg', 0.7)
// repetir amb ≤ 240 i 0.6 per a la miniatura
// bmp.close()
```
- El canvas elimina l'EXIF, inclosa la ubicació GPS de la foto original. Les coordenades ja es guarden al punt.
- Les fotos es processen d'una en una perquè l'iPhone no es quedi sense memòria amb fotos de 48 MP.
- `<input type="file" accept="image/*" multiple>`: sense `capture`, perquè l'iOS ofereixi tant la càmera com la galeria.

### 7.2 Ubicació (`util/geo.js`)
- `getCurrentPosition` amb `{ enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }`.
- A l'edició es mostra la precisió. Si és més de 50 m, apareix un avís per tornar a llegir-la.
- Si es denega el permís, el punt no es pot desar: cal activar la localització (Ajustos de l'iPhone → Privacitat → Localització → Safari) i tornar-ho a provar.
- La distància es calcula amb la fórmula de haversine en JS pur.
- La ubicació actual es guarda en memòria durant la sessió, per no demanar-la a cada pantalla.

### 7.3 Service worker (`sw.js`)
- Constant `VERSIO = 'v1'` i memòria cau `app-${VERSIO}` amb la llista explícita de fitxers del codi.
- `install`: precarrega tots els fitxers i fa `skipWaiting()`.
- `activate`: esborra les memòries cau antigues i fa `clients.claim()`.
- `fetch`: per a peticions GET del mateix origen, serveix primer la memòria cau i, si no hi és, va a la xarxa. Les altres peticions no es toquen.
- `fetch` no toca mai `sw.js`: així l'app pot llegir la versió publicada.
- Es registra amb `updateViaCache: 'none'`, perquè el `sw.js` no surti de la memòria cau HTTP (GitHub Pages hi posa `max-age=600`).
- **Per publicar una actualització:** cal pujar `VERSIO`. L'app avisa «Hi ha una versió nova · Recarregar».
- **Comprovacions** (`util/versio.js`): en obrir l'app i cada vegada que s'hi torna (`visibilitychange`), com a molt un cop cada 10 minuts, ja que a l'iPhone la PWA gairebé mai es tanca del tot.
- **«Buscar actualització» (Ajustos):** llegeix la versió publicada (`sw.js` amb `cache: 'no-store'`), crida `update()`, espera que la versió nova quedi activa i mostra «Versió vX instal·lada» amb el botó «Recarregar ara». Si el servidor ja té una versió més nova però encara no arriba, ho diu. La versió que es mostra és la del service worker actiu.

### 7.4 Emmagatzematge persistent
- En desar el primer punt cal cridar `navigator.storage.persist()`, perquè l'iOS no esborri les dades si es queda sense espai.
- A més, les còpies d'exportació són la xarxa de seguretat real.

### 7.5 Específic d'iOS
- `index.html`:
  ```html
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <meta name="theme-color" content="#111317" media="(prefers-color-scheme: dark)">
  <link rel="apple-touch-icon" href="icones/apple-touch-icon.png">
  <link rel="manifest" href="manifest.webmanifest">
  ```
- `manifest.webmanifest`: `"display": "standalone"`, `"start_url": "./"`, `"scope": "./"`, `"lang": "ca"`, `"orientation": "portrait"`.
- Marges segurs: `padding: env(safe-area-inset-top) … env(safe-area-inset-bottom)` per a la Dynamic Island i la barra d'inici.
- Els camps han de tenir `font-size: 16px` o més, perquè Safari no faci zoom en tocar-los.
- Cal fer servir `100dvh`, no `100vh`.
- Les dades de Safari i les de l'app instal·lada a la pantalla d'inici són **separades**. Cal fer-la servir sempre des de la icona.
- Font del sistema: `-apple-system, system-ui`. No s'ha de carregar cap font externa.
- **Dispositiu de referència: iPhone Air** (420 × 912 pt, @3x, Dynamic Island). Totes les pantalles s'han de comprovar a aquesta mida: cap text de botó es parteix en dues línies.

### 7.6 Estil
- Tokens de color a `:root`, amb tema fosc automàtic (`prefers-color-scheme`).
- Color d'accent verd elèctric (per exemple `#1fb877`). Estats: verd (funciona), vermell (no funciona), gris (desconegut).
- Targetes arrodonides (`border-radius: 14px`) i àrees tàctils de 44 px com a mínim.

---

## 8. Format de còpia de seguretat

```json
{
  "app": "punts-carrega",
  "format": 1,
  "exportat": "2026-12-12T10:31:00.000Z",
  "punts": [ { …punt… } ],
  "carregues": [ { …càrrega…, "captures": [ { "text": "…", "imatge": "data:image/jpeg;base64,…" } ] } ],
  "fotos": [ { "id": "f1…", "puntId": "b3f1…", "text": "", "ample": 1024, "alt": 768,
               "creat": "…", "gran": "data:image/jpeg;base64,…" } ]
}
```
- `carregues` és opcional (les còpies d'abans no en tenen). En importar es fusionen per `id`. Les còpies d'abans de la v15 tenen una sola `captura` per càrrega: també es llegeixen.
- Només s'exporta la foto `gran`. En importar, la `mini` es torna a generar.
- Nom del fitxer: `punts-carrega-AAAA-MM-DD.json`.
- La importació ha de validar `app` i `format`, i rebutjar el fitxer amb un missatge clar si no coincideixen.

---

## 9. Pressupost de rendiment

| Mètrica | Objectiu |
|---|---|
| Pes total del codi (sense icones ni Leaflet/Tesseract) | < 110 KB sense comprimir · < 35 KB amb gzip |
| Primera pintada des de la icona (amb memòria cau) | < 300 ms |
| Llista amb 500 punts | Desplaçament fluid; les miniatures es carreguen amb `loading="lazy"` o un `IntersectionObserver` |
| Desar un punt amb 3 fotos | < 1,5 s |
| Pes mitjà per punt amb 2 fotos | ~250 KB (1.000 punts ≈ 250 MB, sobradament assumible) |

Les URL d'objecte (`URL.createObjectURL`) s'han d'alliberar amb `revokeObjectURL` quan es surt de la vista.

---

## 10. Pla d'implementació

Cada fase acaba amb l'app funcionant i publicada.

**Fase 0 · Esquelet i desplegament**
- `index.html`, `style.css`, `app.js` amb el navegador de rutes amb hash i les quatre vistes buides.
- Manifest, icones i `sw.js`.
- Repositori a GitHub, GitHub Pages activat.
- ✅ Es pot instal·lar a l'iPhone, s'obre a pantalla completa i s'obre en mode avió.

**Fase 1 · Dades bàsiques**
- `db.js` (obrir, `totsPunts`, `getPunt`, `desarPunt`, `esborrarPunt`).
- Formulari amb nom, coordenades (GPS i entrada manual), connectors, potència, observacions.
- Llista ordenada per recents i fitxa sense fotos.
- ✅ Crear, editar i esborrar punts; les dades sobreviuen si es tanca l'app.

**Fase 2 · Fotos**
- `util/fotos.js`, magatzem `fotos`, miniatures a la llista, carrusel i visor a pantalla completa a la fitxa.
- ✅ Una foto de la càmera queda per sota de 200 KB i es veu bé orientada.

**Fase 3 · A prop i cerca**
- Ordenació per distància, cerca de text, filtres per connector, enllaços a Google Maps.
- ✅ La llista mostra les distàncies correctes.

**Fase 4 · Còpies de seguretat i ajustos**
- Exportar (share sheet), importar (fusionar o substituir), avís si fa temps que no s'exporta, `storage.persist()`, espai utilitzat.
- ✅ Exportar → esborrar-ho tot → importar → tot torna a ser-hi, fotos incloses.

**Fase 5 · Acabats**
- Esborrany del formulari a `sessionStorage`, avís d'actualització del SW, estat i valoració, suggeriments d'operador, foto de portada, polit visual.

---

## 11. Possibles millores futures (no per a la v1)

- **Còpia automàtica** a iCloud Drive: l'iOS no ho permet des d'una PWA. Caldria una drecera d'Apple que obrís l'app.
- **Import des d'Open Charge Map** (API pública) per precarregar punts d'una zona.

---

## 12. Proves

- **Al Mac:** `python3 -m http.server 8000` i Safari a `http://localhost:8000`. `localhost` compta com a context segur, així que hi funcionen el SW, IndexedDB i la geolocalització. Per veure-ho com a mòbil, Safari → Desenvolupament → Mode de disseny adaptable.
- **A l'iPhone:** l'iPhone no pot obrir el `localhost` del Mac amb HTTPS. Per provar-hi, el més senzill és publicar a GitHub Pages (una branca o el mateix `main`). Es pot depurar connectant-lo per cable: Safari del Mac → Desenvolupament → [iPhone].
- **Llista de comprovació manual per a cada versió:**
  - [ ] S'obre en mode avió des de la icona.
  - [ ] Crear un punt amb GPS i 2 fotos; tancar l'app del tot; tornar-la a obrir → hi és.
  - [ ] Editar i esborrar una foto.
  - [ ] «A prop» ordena correctament.
  - [ ] Exportar i importar en un perfil net.
  - [ ] Tema fosc correcte; res queda sota la Dynamic Island ni la barra d'inici.

---

## 13. Convencions (per copiar a `CLAUDE.md`)

- Interfície i comentaris en **català**.
- Sense dependències ni compilació. Si cal una llibreria, primer s'ha d'argumentar i afegir a aquest document.
- JS modern (ES2022), mòduls ES, `const` i `let`, funcions petites. Res de classes si una funció ja serveix.
- Tot l'accés a IndexedDB passa per `db.js`.
- Cada vista exporta `async function render(params)`, que retorna un element o omple `#app`, i opcionalment `destroy()` per alliberar URL d'objecte i observadors.
- Cal pujar `VERSIO` a `sw.js` a cada canvi publicat que afecti el codi.
- Cap dada personal (punts, fotos, exports) s'ha de pujar al repositori: `*.json` d'exportació al `.gitignore`.
