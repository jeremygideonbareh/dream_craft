/* =========================================================
   Photo viewer: opens gallery tiles (links with data-lb) in a
   full-screen dialog with zoom (click, double-tap, wheel, pinch,
   +/- buttons), panning, swipe and keyboard navigation.
   ========================================================= */
import { lockScroll } from './motion/core';

const dlg = document.querySelector<HTMLDialogElement>('#lb');
if (dlg) setup(dlg);

function setup(dlg: HTMLDialogElement) {
  const $ = <T extends HTMLElement>(id: string) => dlg.querySelector<T>('#' + id)!;
  const stage = $('lbStage'), img = $<HTMLImageElement>('lbImg'), hint = $('lbHint');
  const count = $('lbCount'), title = $('lbTitle'), sub = $('lbSub'), quote = $<HTMLAnchorElement>('lbQuote');
  const prevBtn = $<HTMLButtonElement>('lbPrev'), nextBtn = $<HTMLButtonElement>('lbNext');
  const inBtn = $<HTMLButtonElement>('lbIn'), outBtn = $<HTMLButtonElement>('lbOut');
  const touch = matchMedia('(pointer: coarse)').matches;
  const MAX = 4;

  let list: HTMLAnchorElement[] = [];
  let index = 0;
  let opener: HTMLElement | null = null;

  // ---------- zoom state ----------
  let s = 1, tx = 0, ty = 0;
  const apply = () => {
    img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
    stage.classList.toggle('is-zoomed', s > 1.01);
    inBtn.disabled = s >= MAX - 0.01;
    outBtn.disabled = s <= 1.01;
  };
  const clamp = () => {
    const mx = Math.max(0, (img.offsetWidth * s - stage.clientWidth) / 2);
    const my = Math.max(0, (img.offsetHeight * s - stage.clientHeight) / 2);
    tx = Math.min(mx, Math.max(-mx, tx));
    ty = Math.min(my, Math.max(-my, ty));
  };
  // zoom to `next`, keeping the point under (cx, cy) where it is
  const zoomAt = (next: number, cx?: number, cy?: number, animate = true) => {
    next = Math.min(MAX, Math.max(1, next));
    const r = stage.getBoundingClientRect();
    const px = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2);
    const py = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    tx = px - (px - tx) * (next / s);
    ty = py - (py - ty) * (next / s);
    s = next;
    if (s === 1) tx = ty = 0;
    clamp();
    stage.classList.toggle('is-animating', animate);
    apply();
    hideHint();
  };
  const reset = () => { s = 1; tx = ty = 0; stage.classList.remove('is-animating'); apply(); };

  let hintTimer = 0;
  const hideHint = () => { clearTimeout(hintTimer); hint.classList.add('is-gone'); };

  // ---------- showing a photo ----------
  function show(i: number) {
    index = (i + list.length) % list.length;
    const a = list[index];
    const thumb = a.querySelector('img');
    reset();
    // the small version is already loaded, so show it at once and swap in the large one
    img.src = thumb?.currentSrc || thumb?.src || '';
    img.alt = thumb?.alt || '';
    const full = a.dataset.lbSrc;
    if (full && full !== img.src) {
      const pre = new Image();
      pre.onload = () => { if (list[index] === a) img.src = full; };
      pre.src = full;
    }
    title.textContent = a.dataset.lbTitle || '';
    sub.textContent = a.dataset.lbSub || '';
    sub.hidden = !a.dataset.lbSub;
    quote.href = a.href;
    count.textContent = list.length > 1 ? `${index + 1} ${dlg.dataset.of} ${list.length}` : '';
    prevBtn.hidden = nextBtn.hidden = list.length < 2;
    // warm up the neighbours
    for (const d of [1, -1]) {
      const n = list[(index + d + list.length) % list.length]?.dataset.lbSrc;
      if (n) new Image().src = n;
    }
  }

  function open(a: HTMLAnchorElement) {
    const group = a.closest('[data-lb-group]') || document;
    // only the photos that are showing (the Work page filter hides some)
    list = Array.from(group.querySelectorAll<HTMLAnchorElement>('a[data-lb]'))
      .filter((x) => !x.closest('.is-hidden') && x.offsetParent !== null);
    if (!list.includes(a)) list = [a];
    opener = a;
    show(list.indexOf(a));
    hint.textContent = (touch ? dlg.dataset.hintTouch : dlg.dataset.hintMouse) || '';
    hint.classList.remove('is-gone');
    hintTimer = window.setTimeout(hideHint, 2600);
    lockScroll(true);
    dlg.showModal();
  }
  function close() {
    if (dlg.open) dlg.close();
  }
  dlg.addEventListener('close', () => {
    lockScroll(false);
    reset();
    img.removeAttribute('src');
    opener?.focus({ preventScroll: true });
  });

  // ---------- opening from a tile ----------
  document.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-lb]');
    if (!a || e.defaultPrevented) return;
    // the "Quote this" label on a tile still goes straight to the quote form,
    // and ctrl/cmd/middle clicks still open the link in a new tab
    if ((e.target as Element).closest('[data-lb-skip]') || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    open(a);
  });

  // ---------- buttons and keys ----------
  $('lbClose').addEventListener('click', close);
  prevBtn.addEventListener('click', () => show(index - 1));
  nextBtn.addEventListener('click', () => show(index + 1));
  inBtn.addEventListener('click', () => zoomAt(s * 1.6));
  outBtn.addEventListener('click', () => zoomAt(s / 1.6));
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); show(index + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(index - 1); }
    else if (e.key === '+' || e.key === '=') zoomAt(s * 1.6);
    else if (e.key === '-') zoomAt(s / 1.6);
    else if (e.key === '0') zoomAt(1);
  });

  // ---------- mouse wheel ----------
  stage.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt(s * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY, false);
  }, { passive: false });

  // ---------- pointers: tap/click to zoom, drag to pan, pinch, swipe ----------
  const pts = new Map<number, { x: number; y: number }>();
  let startX = 0, startY = 0, startTx = 0, startTy = 0, moved = false, downOnImg = false;
  let pinchDist = 0, pinchScale = 1;
  let lastTap = 0;
  const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const mid = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };

  stage.addEventListener('pointerdown', (e) => {
    if ((e.target as Element).closest('button')) return;
    stage.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    stage.classList.remove('is-animating');
    if (pts.size === 1) {
      // pointer capture retargets later events to the stage, so note where it started
      downOnImg = e.target === img;
      startX = e.clientX; startY = e.clientY; startTx = tx; startTy = ty; moved = false;
    } else if (pts.size === 2) {
      pinchDist = dist(); pinchScale = s; moved = true;
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) {
      const m = mid();
      zoomAt(pinchScale * (dist() / pinchDist), m.x, m.y, false);
      return;
    }
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
    if (s > 1.01) {
      stage.classList.add('is-dragging');
      tx = startTx + dx; ty = startTy + dy; clamp(); apply();
    } else if (moved) {
      // follow the finger a little while swiping between photos
      img.style.transform = `translate(${dx * 0.6}px, 0)`;
    }
  });
  const end = (e: PointerEvent) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    stage.classList.remove('is-dragging');
    if (pts.size > 0) return;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (s <= 1.01 && moved && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
      show(index + (dx < 0 ? 1 : -1));
      return;
    }
    if (s <= 1.01) { stage.classList.add('is-animating'); apply(); }
    if (moved) return;
    // a tap on the dark area around the photo closes the viewer
    if (!downOnImg) { if (s <= 1.01) close(); return; }
    // a tap on the photo: double-tap on phones, single click with a mouse
    const now = Date.now();
    if (e.pointerType === 'mouse' || now - lastTap < 320) {
      s > 1.01 ? zoomAt(1) : zoomAt(2.5, e.clientX, e.clientY);
      lastTap = 0;
    } else lastTap = now;
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  window.addEventListener('resize', () => { if (dlg.open) { clamp(); apply(); } });
}
