// Lliscar una fila de dreta a esquerra per mostrar l'acció de sota (com a Mail de l'iOS).
// Un lliscament curt la deixa oberta; un de llarg executa l'acció directament.

const OBERTA = 120; // px que es desplaça la fila quan queda oberta

export function activarLliscar(llista) {
  let fila = null;    // fila que s'està arrossegant
  let oberta = null;  // fila que ha quedat oberta
  let x0 = 0, y0 = 0, base = 0, dx = 0;
  let direccio = null; // 'h' (lliscar) o 'v' (desplaçar la llista)

  const posar = (el, x, animat = true) => {
    el.style.transition = animat ? '' : 'none';
    el.style.transform = x ? `translateX(${x}px)` : '';
  };
  const tancar = () => { if (oberta) posar(oberta, 0); oberta = null; };

  llista.addEventListener('touchstart', (e) => {
    const f = e.target.closest('.fila');
    if (oberta && oberta !== f) tancar();
    if (!f) return;
    fila = f;
    x0 = e.touches[0].clientX;
    y0 = e.touches[0].clientY;
    base = f === oberta ? -OBERTA : 0;
    dx = base;
    direccio = null;
  }, { passive: true });

  llista.addEventListener('touchmove', (e) => {
    if (!fila) return;
    const mx = e.touches[0].clientX - x0;
    const my = e.touches[0].clientY - y0;
    if (!direccio) {
      if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
      direccio = Math.abs(mx) > Math.abs(my) ? 'h' : 'v';
    }
    if (direccio !== 'h') return;
    e.preventDefault();
    dx = Math.min(0, base + mx);
    posar(fila, dx, false);
  }, { passive: false });

  llista.addEventListener('touchend', () => {
    if (!fila || direccio !== 'h') { fila = null; return; }
    const accio = fila.previousElementSibling;
    if (dx < -fila.offsetWidth * 0.55) {
      posar(fila, 0);
      oberta = null;
      location.hash = accio.getAttribute('href');
    } else if (dx < -OBERTA / 2) {
      posar(fila, -OBERTA);
      oberta = fila;
    } else {
      posar(fila, 0);
      if (oberta === fila) oberta = null;
    }
    fila = null;
  });

  // Tocar una fila oberta la tanca (no obre la fitxa); i un lliscament no compta com a toc.
  llista.addEventListener('click', (e) => {
    const f = e.target.closest('.fila');
    if (f && (f === oberta || direccio === 'h')) {
      e.preventDefault();
      if (f === oberta) tancar();
      direccio = null;
    }
  }, true);
}
