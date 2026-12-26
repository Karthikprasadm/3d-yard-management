import { createYard } from './scene.js';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Navigation & mobile menu ---------- */
const nav = document.getElementById('site-nav');
const menuBtn = document.getElementById('menu-btn');
const mobileNav = document.getElementById('mobile-nav');
const roiSection = document.getElementById('stats');
const stageSection = document.getElementById('journey');

menuBtn?.addEventListener('click', () => {
  const open = menuBtn.getAttribute('aria-expanded') === 'true';
  menuBtn.setAttribute('aria-expanded', String(!open));
  mobileNav.hidden = open;
});

mobileNav?.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => {
    menuBtn.setAttribute('aria-expanded', 'false');
    mobileNav.hidden = true;
  });
});

function updateNavTone() {
  const stageBottom = stageSection.getBoundingClientRect().bottom;
  const roiRect = roiSection.getBoundingClientRect();
  const overDark = roiRect.top <= 34 && roiRect.bottom >= 34;
  const overYard = !overDark && stageBottom > 80 && currentP >= 0.45 && currentP <= 0.82;
  nav.classList.toggle('is-over-dark', overDark);
  nav.classList.toggle('is-over-yard', overYard);
  nav.classList.toggle('is-solid', !overDark && !overYard && stageBottom <= 80);
}

/* ---------- 3D Scroll-Driven Yard Scene ---------- */
const canvas = document.getElementById('yard-canvas');
const heroCopy = document.getElementById('hero-copy');
const hudClock = document.getElementById('hud-clock');
const hudPlace = document.getElementById('hud-place');
const hudFill = document.getElementById('hud-fill');
const jumpButtons = [...document.querySelectorAll('[data-jump]')];
const captions = {
  gate: document.getElementById('cap-gate'),
  yard: document.getElementById('cap-yard'),
  dock: document.getElementById('cap-dock'),
};
const pinEls = Object.fromEntries(
  [...document.querySelectorAll('[data-pin]')].map((el) => [el.dataset.pin, el]),
);

const clockStops = [
  [0, 348],
  [0.2, 351],
  [0.35, 352],
  [0.45, 353],
  [0.62, 361],
  [0.82, 374],
  [0.96, 380],
  [1, 380],
];

function clockAt(p) {
  for (let i = 1; i < clockStops.length; i++) {
    const [p0, m0] = clockStops[i - 1];
    const [p1, m1] = clockStops[i];
    if (p <= p1) {
      const t = (p - p0) / (p1 - p0 || 1);
      const mins = Math.floor(m0 + (m1 - m0) * t);
      return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    }
  }
  return '06:20';
}

function placeAt(p) {
  if (p < 0.22) return 'Highway 41, eastbound';
  if (p < 0.45) return 'Gate, lane 1';
  if (p < 0.8) return 'Yard, main lane';
  return 'Dock, door 15';
}

function targetScrollProgress() {
  if (reducedMotion) return manualP;
  const rect = stageSection.getBoundingClientRect();
  const scrollable = Math.max(1, stageSection.offsetHeight - window.innerHeight);
  return clamp(-rect.top / scrollable, 0, 1);
}

let manualP = 0;
let currentP = 0;
let targetP = 0;
let pointerX = 0;
let pointerY = 0;
let lastRenderedP = -1;
let lastPx = 0;
let lastPy = 0;
let rafId = 0;
let yard = null;
let sceneW = window.innerWidth;
let sceneH = window.innerHeight;
const pt = { x: 0, y: 0, ok: false };

function updatePins(p) {
  if (!yard) return;
  const showGate = p >= 0.27 && p <= 0.43;
  const showYard = p >= 0.54 && p <= 0.72;
  const showDock = p >= 0.86;

  const rules = {
    plate: showGate,
    number: showGate,
    seal: showGate,
    tyre: showGate && sceneW >= 720,
    door: showYard,
    truck: showDock,
  };

  for (const [name, visible] of Object.entries(rules)) {
    const el = pinEls[name];
    if (!el) continue;
    if (!visible) {
      el.classList.remove('is-visible');
      continue;
    }
    yard.project(name, pt);
    const inBounds = pt.ok && pt.x > 16 && pt.x < sceneW - 140 && pt.y > 70 && pt.y < sceneH - 96;
    if (!inBounds) {
      el.classList.remove('is-visible');
      continue;
    }
    const offsets = {
      plate: [10, -10],
      number: [10, -32],
      seal: [12, -34],
      tyre: [12, 22],
      door: [14, -8],
      truck: [10, -14],
    };
    const [offsetX, offsetY] = offsets[name] || [0, -10];
    const finalX = Math.max(16, Math.min(sceneW - 180, Math.round(pt.x + offsetX)));
    const finalY = Math.max(82, Math.min(sceneH - 110, Math.round(pt.y + offsetY)));
    el.style.transform = `translate3d(${finalX}px, ${finalY}px, 0)`;
    el.classList.add('is-visible');
  }
}

function updateOverlay(p) {
  const heroFade = clamp(1 - p / 0.14);
  heroCopy.style.opacity = String(heroFade);
  heroCopy.style.transform = `translate3d(0, ${Math.round((1 - heroFade) * -22)}px, 0)`;
  heroCopy.style.pointerEvents = heroFade > 0.25 ? 'auto' : 'none';

  captions.gate.classList.toggle('is-active', p >= 0.25 && p <= 0.44);
  captions.yard.classList.toggle('is-active', p >= 0.53 && p <= 0.72);
  captions.dock.classList.toggle('is-active', p >= 0.84);

  hudClock.textContent = clockAt(p);
  hudPlace.textContent = placeAt(p);
  hudFill.style.transform = `scaleX(${p.toFixed(4)})`;

  const activeIdx = p < 0.23 ? 0 : p < 0.49 ? 1 : p < 0.8 ? 2 : 3;
  jumpButtons.forEach((btn, i) => btn.classList.toggle('is-active', i === activeIdx));
  updateNavTone();
}

let navDirty = false;

function tick() {
  rafId = 0;
  if (navDirty) {
    navDirty = false;
    updateNavTone();
  }
  if (!yard) return;
  const diff = targetP - currentP;
  if (reducedMotion || Math.abs(diff) < 0.0004) {
    currentP = targetP;
  } else {
    currentP += diff * 0.14;
  }

  const needsDraw =
    Math.abs(currentP - lastRenderedP) > 0.0002 ||
    Math.abs(pointerX - lastPx) > 0.001 ||
    Math.abs(pointerY - lastPy) > 0.001;

  if (needsDraw) {
    yard.update(currentP, { px: pointerX, py: pointerY });
    yard.render();
    updateOverlay(currentP);
    updatePins(currentP);
    lastRenderedP = currentP;
    lastPx = pointerX;
    lastPy = pointerY;
  }

  if (Math.abs(targetP - currentP) >= 0.0004) {
    rafId = requestAnimationFrame(tick);
  }
}

function scheduleFrame() {
  if (!rafId) rafId = requestAnimationFrame(tick);
}

function resizeScene() {
  if (!yard) return;
  sceneW = window.innerWidth;
  sceneH = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  yard.resize(sceneW, sceneH, dpr);
  lastRenderedP = -1;
  scheduleFrame();
}

function showCanvasFallback(message) {
  if (document.getElementById('canvas-fallback')) return;
  const note = document.createElement('div');
  note.id = 'canvas-fallback';
  note.className = 'canvas-fallback';
  note.innerHTML = `<strong>3D yard preview unavailable</strong><span>${message}</span>`;
  canvas.parentElement?.appendChild(note);
  canvas.hidden = true;
}

async function bootScene() {
  const font = '800 300px Archivo';
  try {
    await document.fonts.load(font);
  } catch {
    // Fallback sans-serif still renders safely
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    showCanvasFallback('WebGL graphics context was interrupted. Reload the page to restore the 3D scene.');
  });
  try {
    const low = window.innerWidth < 720;
    yard = createYard(canvas, { font, low });
  } catch {
    showCanvasFallback('Your browser could not start WebGL. All dispatch and calculator controls below still work.');
    window.hostlerReady = false;
    return;
  }
  if (import.meta.env.DEV) window.yard = yard;
  resizeScene();
  targetP = targetScrollProgress();
  currentP = targetP;
  scheduleFrame();
  window.hostlerReady = true;
}

window.addEventListener(
  'scroll',
  () => {
    navDirty = true;
    if (!reducedMotion) {
      targetP = targetScrollProgress();
    }
    scheduleFrame();
  },
  { passive: true },
);

window.addEventListener('resize', resizeScene, { passive: true });

if (!reducedMotion) {
  window.addEventListener(
    'pointermove',
    (e) => {
      if (window.scrollY > stageSection.offsetHeight) return;
      pointerX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 1.6;
      pointerY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 1.2;
      scheduleFrame();
    },
    { passive: true },
  );
}

jumpButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = Number(btn.dataset.jump);
    if (reducedMotion) {
      manualP = p;
      targetP = p;
      currentP = p;
      lastRenderedP = -1;
      scheduleFrame();
      return;
    }
    const scrollable = Math.max(1, stageSection.offsetHeight - window.innerHeight);
    window.scrollTo({ top: stageSection.offsetTop + scrollable * p, behavior: 'smooth' });
  });
});

updateNavTone();
bootScene();

/* ---------- Interactive Dispatch Board ---------- */
const INITIAL_TRAILERS = [
  { id: '48217', carrier: 'Hostler Freight', seal: '#882941', location: 'Door 15', ocr: 99.4, ocrVerified: false, dwell: 18, status: 'docked', reefer: true },
  { id: '77304', carrier: 'Great Lakes Cold', seal: '#441209', location: 'Gate 1', ocr: 98.1, ocrVerified: false, dwell: 8, status: 'inbound', reefer: true },
  { id: '10942', carrier: 'Buckeye Express', seal: '#903112', location: 'Row B-04', ocr: 92.6, ocrVerified: false, dwell: 164, status: 'flagged', reefer: false },
  { id: '61028', carrier: 'Midwest Intermodal', seal: '#228710', location: 'Door 12', ocr: 97.5, ocrVerified: false, dwell: 82, status: 'docked', reefer: false },
  { id: '33519', carrier: 'Northstar Parcel', seal: '#714002', location: 'Gate 2', ocr: 94.2, ocrVerified: false, dwell: 14, status: 'inbound', reefer: false },
  { id: '52890', carrier: 'Ohio Valley Haul', seal: '#665418', location: 'Door 17', ocr: 99.0, ocrVerified: false, dwell: 138, status: 'docked', reefer: false },
];

const state = {
  trailers: INITIAL_TRAILERS.map((t) => ({ ...t })),
  filter: 'all',
  selectedId: '48217',
  autoGate: true,
  dwellAlert: true,
  reserveReefer: true,
  autoRoute: false,
  dwellLimit: 120,
  confFloor: 95,
};

const boardRowsEl = document.getElementById('board-rows');
const boardSummaryEl = document.getElementById('board-summary');
const drawerTitleEl = document.getElementById('drawer-title');
const drawerSubEl = document.getElementById('drawer-sub');
const drawerActionsEl = document.getElementById('drawer-actions');
const gateModeLabel = document.getElementById('gate-mode-label');

const fmtDwell = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`);

function nextOpenDoor(reefer) {
  const used = new Set(state.trailers.filter((t) => t.status === 'docked').map((t) => t.location));
  const pool = reefer ? ['Door 15', 'Door 16', 'Door 14', 'Door 13'] : ['Door 11', 'Door 13', 'Door 14', 'Door 18'];
  const allowed = state.reserveReefer && !reefer ? pool.filter((d) => d !== 'Door 15' && d !== 'Door 16') : pool;
  return allowed.find((d) => !used.has(d)) || 'Row B-06';
}

const assignTrailer = (t, dest) => {
  t.location = dest;
  t.status = dest.startsWith('Door ') ? 'docked' : 'inbound';
};

const needsOcrReview = (t) => t.status !== 'released' && !t.ocrVerified && t.ocr < state.confFloor;
const isFlagged = (t) => t.status === 'flagged' || needsOcrReview(t);

function renderBoard() {
  const filtered = state.trailers.filter((t) => {
    if (state.filter === 'all') return true;
    if (state.filter === 'flagged') return isFlagged(t);
    return t.status === state.filter;
  });

  if (state.selectedId && !filtered.some((t) => t.id === state.selectedId)) {
    state.selectedId = filtered[0]?.id ?? null;
  }

  const activeCount = state.trailers.filter((t) => t.status !== 'released').length;
  const flaggedCount = state.trailers.filter(isFlagged).length;
  boardSummaryEl.textContent = `${activeCount} active · ${flaggedCount} flagged`;
  gateModeLabel.textContent = state.autoGate
    ? `Gate 1: auto-lift >= ${state.confFloor}% OCR`
    : 'Gate 1: manual clerk review';

  if (!filtered.length) {
    boardRowsEl.innerHTML = `<div class="board__empty">No trailers match the current filter.</div>`;
  } else {
    boardRowsEl.innerHTML = filtered
      .map((t) => {
        const isLate = state.dwellAlert && t.status !== 'released' && t.dwell >= state.dwellLimit;
        const lowConf = needsOcrReview(t);
        const manualGate = !state.autoGate && t.status === 'inbound' && t.location.startsWith('Gate ');
        const needsReview = (lowConf || manualGate) && t.status === 'inbound';
        const pillStatus = t.status === 'flagged' || needsReview ? 'flagged' : t.status;
        const pillText = needsReview ? 'Review' : t.status[0].toUpperCase() + t.status.slice(1);
        return `
          <button type="button" class="board__row ${t.id === state.selectedId ? 'is-selected' : ''} ${isLate ? 'is-late' : ''}" data-row="${t.id}" aria-pressed="${t.id === state.selectedId}">
            <span class="col-unit">${t.id}</span>
            <span class="col-carrier"><span>${t.carrier}</span><small>Seal ${t.seal}${t.reefer ? ' · Reefer' : ''}</small></span>
            <span class="col-loc">${t.location}</span>
            <span class="col-ocr ${lowConf ? 'is-low' : ''}">${t.ocr.toFixed(1)}%${t.ocrVerified ? ' ✓' : ''}</span>
            <span class="col-dwell">${fmtDwell(t.dwell)}</span>
            <span><span class="status-pill status-pill--${pillStatus}">${pillText}</span></span>
          </button>
        `;
      })
      .join('');
  }

  boardRowsEl.querySelectorAll('[data-row]').forEach((row) => {
    row.addEventListener('click', () => {
      state.selectedId = row.dataset.row;
      renderBoard();
    });
  });

  renderDrawer();
}

function renderDrawer() {
  const t = state.trailers.find((x) => x.id === state.selectedId);
  if (!t) {
    drawerTitleEl.textContent = 'Select a trailer to manage';
    drawerSubEl.textContent = 'Click any row above to assign a door, flag a seal, or release.';
    drawerActionsEl.innerHTML = '';
    return;
  }

  const lowConf = needsOcrReview(t);
  drawerTitleEl.textContent = `Unit ${t.id} · ${t.carrier}`;
  drawerSubEl.textContent = `${t.location} · Seal ${t.seal}${lowConf ? ` · OCR ${t.ocr}% below ${state.confFloor}% floor` : t.ocrVerified ? ' · OCR verified' : ''}`;

  const buttons = [];
  if (t.status !== 'docked' && t.status !== 'released') {
    const dest = nextOpenDoor(t.reefer);
    const label = dest.startsWith('Door ') ? `Assign ${dest}` : `Move to ${dest}`;
    buttons.push(`<button type="button" class="act-btn act-btn--red" data-act="assign" data-dest="${dest}">${label}</button>`);
  }
  if (t.status === 'flagged' || lowConf) {
    buttons.push(`<button type="button" class="act-btn" data-act="clear">${t.status === 'flagged' ? 'Clear flag' : 'Verify OCR'}</button>`);
  } else if (t.status !== 'released') {
    buttons.push(`<button type="button" class="act-btn" data-act="flag">Flag seal</button>`);
  }
  if (t.status !== 'released') {
    buttons.push(`<button type="button" class="act-btn" data-act="release">Release</button>`);
  }
  drawerActionsEl.innerHTML = buttons.join('');

  drawerActionsEl.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      if (act === 'assign') {
        assignTrailer(t, btn.dataset.dest);
      } else if (act === 'flag') {
        t.status = 'flagged';
      } else if (act === 'clear') {
        if (t.status === 'flagged') t.status = 'inbound';
        t.ocrVerified = true;
      } else if (act === 'release') {
        t.location = 'Departed';
        t.status = 'released';
      }
      renderBoard();
    });
  });
}

document.querySelectorAll('[data-filter]').forEach((tab) => {
  tab.addEventListener('click', () => {
    state.filter = tab.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((el) => {
      const active = el === tab;
      el.classList.toggle('is-active', active);
      el.setAttribute('aria-selected', String(active));
    });
    renderBoard();
  });
});

document.getElementById('ctrl-auto-gate').addEventListener('change', (e) => {
  state.autoGate = e.target.checked;
  renderBoard();
});
document.getElementById('ctrl-dwell-alert').addEventListener('change', (e) => {
  state.dwellAlert = e.target.checked;
  renderBoard();
});
document.getElementById('ctrl-reefer').addEventListener('change', (e) => {
  state.reserveReefer = e.target.checked;
  renderBoard();
});
document.getElementById('ctrl-auto-route').addEventListener('change', (e) => {
  state.autoRoute = e.target.checked;
  if (state.autoRoute) {
    state.trailers.forEach((t) => {
      if (t.status === 'inbound' && !needsOcrReview(t)) {
        assignTrailer(t, nextOpenDoor(t.reefer));
      }
    });
  }
  renderBoard();
});
document.getElementById('ctrl-dwell-limit').addEventListener('input', (e) => {
  state.dwellLimit = Number(e.target.value);
  document.getElementById('out-dwell-limit').textContent = `${state.dwellLimit} min`;
  renderBoard();
});
document.getElementById('ctrl-conf-floor').addEventListener('input', (e) => {
  state.confFloor = Number(e.target.value);
  document.getElementById('out-conf-floor').textContent = `${state.confFloor}%`;
  renderBoard();
});
document.getElementById('reset-demo').addEventListener('click', () => {
  state.trailers = INITIAL_TRAILERS.map((t) => ({ ...t }));
  state.filter = 'all';
  state.selectedId = '48217';
  state.dwellLimit = 120;
  state.confFloor = 95;
  state.autoGate = true;
  state.dwellAlert = true;
  state.reserveReefer = true;
  state.autoRoute = false;
  document.querySelectorAll('[data-filter]').forEach((el) => {
    const active = el.dataset.filter === 'all';
    el.classList.toggle('is-active', active);
    el.setAttribute('aria-selected', String(active));
  });
  document.getElementById('ctrl-auto-gate').checked = true;
  document.getElementById('ctrl-dwell-alert').checked = true;
  document.getElementById('ctrl-reefer').checked = true;
  document.getElementById('ctrl-auto-route').checked = false;
  document.getElementById('ctrl-dwell-limit').value = '120';
  document.getElementById('ctrl-conf-floor').value = '95';
  document.getElementById('out-dwell-limit').textContent = '120 min';
  document.getElementById('out-conf-floor').textContent = '95%';
  renderBoard();
});

renderBoard();

/* ---------- Pinned How-It-Works State Switcher ---------- */
const howSteps = [...document.querySelectorAll('.how-step')];
const stateCard = document.getElementById('state-card');
const stateBadge = document.getElementById('state-badge');
const badgeText = ['Gate 1 · Verified', 'Spotter · Routed', 'Door 15 · Docked'];

function setHowStep(idx) {
  stateCard.dataset.state = String(idx);
  stateBadge.textContent = badgeText[idx];
  howSteps.forEach((el, i) => el.classList.toggle('is-active', i === idx));
}

howSteps.forEach((el) => {
  const idx = Number(el.dataset.step);
  el.addEventListener('click', () => setHowStep(idx));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setHowStep(idx);
    }
  });
});

if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) setHowStep(Number(entry.target.dataset.step));
      }
    },
    { rootMargin: '-42% 0px -42% 0px', threshold: 0 },
  );
  howSteps.forEach((el) => io.observe(el));
}

/* ---------- ROI / Time Saved Calculator ---------- */
const roiVolume = document.getElementById('roi-volume');
const roiVolumeOut = document.getElementById('roi-volume-out');
const roiDoorsOut = document.getElementById('roi-doors-out');
const roiHours = document.getElementById('roi-hours');
let doors = 24;

function updateROI() {
  const volume = Number(roiVolume.value);
  roiVolumeOut.textContent = `${volume} / day`;
  roiDoorsOut.textContent = String(doors);
  const densityFactor = Math.min(1.35, 0.85 + doors / 160);
  const hours = Math.round(((volume * (4.2 + 2.8) * 26) / 60) * densityFactor);
  roiHours.textContent = String(hours);
}

roiVolume.addEventListener('input', updateROI);
document.getElementById('doors-dec').addEventListener('click', () => {
  doors = Math.max(10, doors - 2);
  updateROI();
});
document.getElementById('doors-inc').addEventListener('click', () => {
  doors = Math.min(80, doors + 2);
  updateROI();
});
updateROI();

/* ---------- Closing Book Demo Form ---------- */
const bookForm = document.getElementById('book-form');
const bookEmail = document.getElementById('book-email');
const bookMsg = document.getElementById('book-msg');

bookForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const value = bookEmail.value.trim();
  if (!value || !bookEmail.checkValidity()) {
    bookMsg.textContent = 'Enter a valid work email so we can preview your request.';
    bookEmail.focus();
    return;
  }
  bookMsg.textContent = `Demo preview — request noted for ${value} (no backend connected).`;
  bookForm.reset();
});

/* ---------- Subtle Staggered Capability Reveals ---------- */
if (!reducedMotion && 'IntersectionObserver' in window) {
  const capCells = [...document.querySelectorAll('.cap-cell')];
  capCells.forEach((cell, i) => {
    cell.classList.add('is-reveal');
    cell.style.transitionDelay = `${(i % 3) * 45}ms`;
  });
  const revealIO = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          revealIO.unobserve(entry.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  capCells.forEach((cell) => revealIO.observe(cell));
}
