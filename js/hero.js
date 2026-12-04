import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const BASE = 'assets/hero/';
export const HEROES = [
  { id: 'captain-america', name: 'Captain America', ar: 'كابتن أمريكا', tag: 'Disciplined & loyal', arTag: 'منضبط ومخلص' },
  { id: 'doctor-strange', name: 'Doctor Strange', ar: 'دكتور سترينج', tag: 'Sharp & curious', arTag: 'ذكي وفضولي' },
  { id: 'hulk', name: 'Hulk', ar: 'هالك', tag: 'Strong & stubborn', arTag: 'قوي وعنيد' },
  { id: 'iron-man', name: 'Iron Man', ar: 'آيرون مان', tag: 'Genius & inventive', arTag: 'عبقري ومبتكر' },
  { id: 'spider-man', name: 'Spider-Man', ar: 'سبايدرمان', tag: 'Quick & friendly', arTag: 'سريع ودود' },
  { id: 'thor', name: 'Thor', ar: 'ثور', tag: 'Bold & powerful', arTag: 'جريء وقوي' }
];
const DUR = { idle: 1.3, walk: 0.8, run: 0.6, jump: 0.8, sit: 1.8, sleep: 2.2, special: 1.0 };
/* how each hero gets around and where he likes to hang out on the sides */
const SIG = {
  'captain-america': { travel: 'leap', side: null },
  'doctor-strange': { travel: 'float', side: 'air' },
  'hulk': { travel: 'leap', side: null },
  'iron-man': { travel: 'fly', side: 'air' },
  'spider-man': { travel: 'web', side: 'wall' },
  'thor': { travel: 'fly', side: 'air' }
};
const FALLBACK = {
  all: ['ذاكر بضمير', 'ركز في المطلوب'],
  greet: ['أهلاً يا {name}!'],
  wake: ['صحيت صحيت'],
  tabs: {}, marks: [], viewerClose: [], trophy: ['مبروك!'], redeemed: []
};
const findHero = id => HEROES.find(h => h.id === id) || null;
const rnd = (a, b) => a + Math.random() * (b - a);
const choose = a => a[Math.floor(Math.random() * a.length)];
function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
function setSprite(node, heroId, state, once, dur) {
  node.style.backgroundImage = `url("${BASE}${heroId}/${state}.webp")`;
  node.style.setProperty('--dur', (dur || DUR[state] || 1) + 's');
  node.classList.remove('play', 'once');
  void node.offsetWidth;                                   // restart the animation
  node.classList.add(once ? 'once' : 'play');
}
function makeSprite(heroId, state, once) {
  const s = el('div', 'hero-sprite');
  s.setAttribute('role', 'img');
  setSprite(s, heroId, state, once);
  return s;
}
async function loadQuotes() {
  try {
    const j = await (await fetch(BASE + 'quotes.json', { cache: 'no-cache' })).json();
    const ok = a => Array.isArray(a) ? a.filter(x => typeof x === 'string' && x.trim()) : [];
    const ctx = j.ctx || {};
    const tabs = {};
    Object.keys(ctx.tabs || {}).forEach(k => { tabs[k] = ok(ctx.tabs[k]); });
    return {
      all: ok(j.all).length ? ok(j.all) : FALLBACK.all, byHero: j,
      greet: ok(ctx.greet).length ? ok(ctx.greet) : FALLBACK.greet, wake: ok(ctx.wake).length ? ok(ctx.wake) : FALLBACK.wake,
      tabs, marks: ok(ctx.marks), viewerClose: ok(ctx.viewerClose), trophy: ok(ctx.trophy).length ? ok(ctx.trophy) : FALLBACK.trophy,
      redeemed: ok(ctx.redeemed)
    };
  } catch { return { ...FALLBACK, byHero: {} }; }
}

/* A hero who lives on the whole site. The student picks one hero once (hero/{ID}); after that he walks along the bottom of
   every page and reacts to what the student does. A small round button on the right edge opens the hero menu. */
export function initHero({ db, id, name }) {
  const ac = new AbortController();
  const sig = { signal: ac.signal };
  const KEY_HIDE = 'pa_hero_hidden_' + id, KEY_QUIET = 'pa_hero_quiet_' + id;
  const lsGet = k => { try { return localStorage.getItem(k) === '1'; } catch { return false; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch {} };
  const firstName = String(name || '').trim().split(/\s+/)[0] || '';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let hero = null;                         // chosen hero (object) or null
  let q = { ...FALLBACK, byHero: {} };
  let hidden = lsGet(KEY_HIDE), quiet = lsGet(KEY_QUIET);
  let layer = null, actor = null, sprite = null, bubble = null, fab = null, menu = null, modal = null;
  let y = 0, dir = 1, state = 'idle', speed = 0, jumpT = null;
  let timer = null, bubbleTimer = null, raf = 0, last = performance.now(), lastSay = 0, lastReact = 0, lastWalk = 0, lastActive = Date.now();
  let lastQuote = '', alive = true, asleep = false, lessonOpen = false, ready = false;

  const W = () => innerWidth;
  const half = () => (actor ? actor.offsetWidth : 96) / 2;

  /* ---------------------------------------------------------------- storage */
  async function load() {
    try {
      const snap = await getDoc(doc(db, 'hero', id));
      const c = snap.exists() ? snap.data().hero : null;
      hero = findHero(c);
    } catch { hero = null; }
  }
  async function save(heroId) {
    await setDoc(doc(db, 'hero', id), { hero: heroId, atMs: Date.now() });
    hero = findHero(heroId);
  }

  /* ---------------------------------------------------------------- button + menu */
  function buildFab() {
    fab = el('button', 'hero-fab');
    fab.type = 'button';
    fab.setAttribute('aria-label', 'Hero');
    document.body.appendChild(fab);
    fab.addEventListener('click', e => { e.stopPropagation(); if (!hero) openPicker(); else toggleMenu(); }, sig);
    paintFab();
  }
  function paintFab() {
    if (!fab) return;
    fab.classList.toggle('pulse', !hero);
    fab.classList.toggle('off', !!hero && hidden);
    if (!hero) { fab.style.backgroundImage = ''; fab.innerHTML = '<svg viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>'; fab.title = 'Pick your hero'; }
    else { fab.innerHTML = ''; fab.style.backgroundImage = `url("${BASE}${hero.id}/idle.webp")`; fab.title = hero.name; }
  }
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function toggleMenu() {
    if (menu) return closeMenu();
    menu = el('div', 'hero-menu');
    menu.setAttribute('role', 'menu');
    const mk = (html, fn) => { const b = el('button', 'hero-mi', html); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.onclick = () => { closeMenu(); fn(); }; menu.appendChild(b); };
    mk(hidden ? 'Show my hero <span class="ar">اظهر الهيرو</span>' : 'Hide my hero <span class="ar">اخفي الهيرو</span>', () => setHidden(!hidden));
    mk('Talk to me <span class="ar">كلمني</span>', () => { if (hidden) setHidden(false); wakeUp(true); say(choose(q.all), true); if (!reduce) signature(); });
    mk(quiet ? 'Let him talk on his own <span class="ar">خليه يتكلم لوحده</span>' : 'Quiet mode <span class="ar">وضع الهدوء</span>', () => { quiet = !quiet; lsSet(KEY_QUIET, quiet); });
    document.body.appendChild(menu);
  }
  function setHidden(v) {
    hidden = v; lsSet(KEY_HIDE, v);
    if (layer) layer.classList.toggle('gone', v);
    paintFab();
    if (!v) { wakeUp(true); schedule(1.2); }
  }

  /* ---------------------------------------------------------------- picker */
  function openPicker() {
    if (modal) return;
    modal = el('div', 'hero-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    const box = el('div', 'box wide');
    box.appendChild(el('h4', '', 'Choose your hero <span class="ar">اختار هيروك</span>'));
    box.appendChild(el('p', 'sub', 'He stays with you for good and walks around the site with you. <span class="ar">هيفضل معاك على طول وهيتمشى معاك في الموقع كله.</span>'));
    const grid = el('div', 'hero-grid');
    HEROES.forEach(h => {
      const card = el('div', 'hero-card');
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', 'Choose ' + h.name);
      card.appendChild(makeSprite(h.id, 'idle'));
      card.appendChild(el('b', '', h.name + ' <span class="ar">' + h.ar + '</span>'));
      card.appendChild(el('small', '', h.tag + ' <span class="ar">' + h.arTag + '</span>'));
      const go = () => confirmPick(h);
      card.addEventListener('click', go);
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      grid.appendChild(card);
    });
    box.appendChild(grid);
    const later = el('button', 'btn ghost small', 'Later <span class="ar">بعدين</span>');
    later.type = 'button'; later.style.marginTop = '14px';
    later.onclick = closePicker;
    box.appendChild(later);
    modal.appendChild(box);
    modal.addEventListener('click', e => { if (e.target === modal) closePicker(); });
    document.body.appendChild(modal);
  }
  function closePicker() { if (modal) { modal.remove(); modal = null; } }
  function confirmPick(h) {
    const m = el('div', 'hero-modal top');
    m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    const box = el('div', 'box');
    box.appendChild(makeSprite(h.id, 'special'));
    box.appendChild(el('h4', '', h.name + ' <span class="ar">' + h.ar + '</span>'));
    box.appendChild(el('p', '', 'Make <b>' + h.name + '</b> your hero? You can\'t change him later. <span class="ar">تثبّت ' + h.ar + ' هيرو ليك؟ مش هتقدر تغيّره بعدين.</span>'));
    const row = el('div', 'row');
    const ok = el('button', 'btn primary small', 'Yes, he\'s mine <span class="ar">أيوه هو بتاعي</span>');
    const no = el('button', 'btn ghost small', 'Back <span class="ar">رجوع</span>');
    ok.type = no.type = 'button';
    row.append(ok, no); box.appendChild(row); m.appendChild(box);
    document.body.appendChild(m);
    no.onclick = () => m.remove();
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
    ok.onclick = async () => {
      ok.disabled = true;
      try {
        await save(h.id);
        m.remove(); closePicker();
        hidden = false; lsSet(KEY_HIDE, false);
        paintFab(); buildHero();
        say('', false); wakeUp(true); setTimeout(signature, 300);
        setTimeout(() => say(choose(q.greet).replace('{name}', firstName), true), 400);
      } catch { ok.disabled = false; ok.innerHTML = 'Try again <span class="ar">حاول تاني</span>'; }
    };
    ok.focus();
  }

  /* ---------------------------------------------------------------- the hero on the page
     He stands on a "surface": the bottom of the screen (floor), the top edge of a box on the page (ledge), a side
     wall (Spider-Man) or the air beside a side edge (the flyers). He only picks a spot when the area his body would
     cover there is free of text, buttons and pictures, and he hops off as soon as that stops being true. */
  const sigOf = () => SIG[hero && hero.id] || SIG['captain-america'];
  const H = () => (actor ? actor.offsetHeight : 110);
  let safeB = 0;
  function measureSafe() {
    const p = el('div');
    p.style.cssText = 'position:fixed;bottom:0;left:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
    document.body.appendChild(p); safeB = p.offsetHeight || 0; p.remove();
  }
  const floorY = () => innerHeight - 4 - safeB;
  const LEDGE_SEL = '.block, .block h3, .study-head, .hero h2, .card, .news-item, .ann, #newsRoot > *, #newsRoot > * > *, ' +
    '#studyRoot > *, #studyRoot > * > *, #marksRoot > *, #marksRoot > * > *, #achRoot > *, #revRoot > *, #revRoot > * > *, ' +
    '#schedRoot > *, #schedRoot > * > *, #parentRoot > *, #parentRoot > * > *';

  /* where his feet are for a surface + position along it ({x, y, rot}); null when that surface is gone */
  function foot(s, p) {
    if (!s) return null;
    if (s.k === 'floor') return { x: p, y: floorY(), rot: 0 };
    if (s.k === 'ledge') {
      if (!s.el.isConnected) return null;
      const r = s.el.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { x: r.left + p, y: r.top + 1, rot: 0 };
    }
    if (s.k === 'wall') return { x: s.side < 0 ? 0 : W(), y: p, rot: s.side < 0 ? 90 : -90 };
    if (s.k === 'air') return { x: s.side < 0 ? half() + 8 : W() - half() - 8, y: p, rot: 0 };
    return null;
  }
  /* is the screen free of content where his body would be? (sampled; the hero himself is ignored) */
  const busyCache = new Map();
  function busyEl(n) {
    if (!n) return true;
    if (busyCache.has(n)) return busyCache.get(n);
    let b = false;
    if (n === document.body || n === document.documentElement) b = false;
    else if (n.closest('.hero-layer')) b = false;
    else if (/^(IMG|BUTTON|INPUT|TEXTAREA|SELECT|A|VIDEO|IFRAME|CANVAS|TD|TH|LABEL|svg|path|circle|rect|line|polyline|polygon|text|use|g|I|B|SPAN|SMALL|STRONG|EM|P|H1|H2|H3|H4|H5|H6|LI)$/.test(n.tagName) || n.closest('svg, button, a, .hero-fab, .hero-menu, .hero-modal, #viewer')) b = true;
    else for (const c of n.childNodes) if (c.nodeType === 3 && c.textContent.trim()) { b = true; break; }
    busyCache.set(n, b);
    return b;
  }
  function freeBox(l, t, r, b) {
    if (l < 0 || t < -2 || r > W() || b > innerHeight + 2) return false;
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) {
      const px = l + (r - l) * (i + 0.5) / 3, py = t + (b - t) * (j + 0.5) / 4;
      if (busyEl(document.elementFromPoint(px, py))) return false;
    }
    return true;
  }
  function freeAt(f) {
    const hw = half() * 0.62, h = H();
    if (f.rot === 90) return freeBox(4, f.y - hw, h * 0.9, f.y + hw);
    if (f.rot === -90) return freeBox(W() - h * 0.9, f.y - hw, W() - 4, f.y + hw);
    return freeBox(f.x - hw, f.y - h * 0.88, f.x + hw, f.y - 8);
  }
  function probe(fn) {                                    // hit-testing must look through the hero himself
    busyCache.clear();
    const pe = actor.style.pointerEvents; actor.style.pointerEvents = 'none';
    try { return fn(); } finally { actor.style.pointerEvents = pe; }
  }
  /* every free stretch on top of a box: [{s, a, b}] with a..b = where his feet can be, measured from the box's left */
  function findLedges() {
    const panel = document.querySelector('.panel:not([hidden])');
    if (!panel) return [];
    const hw = half(), h = H(), out = [];
    const seen = new Set();
    const els = [...panel.querySelectorAll(LEDGE_SEL)].slice(0, 80);
    for (const e of els) {
      const r = e.getBoundingClientRect();
      if (r.width < hw * 2 + 16 || r.height < 18) continue;
      if (r.top < h + 6 || r.top > floorY() - 60) continue;
      const key = Math.round(r.top / 6) + ':' + Math.round(r.left / 6);
      if (seen.has(key)) continue;
      seen.add(key);
      const s = { k: 'ledge', el: e };
      const lo = hw + 6, hi = r.width - hw - 6, n = Math.max(2, Math.min(8, Math.floor((hi - lo) / (hw * 0.8)) + 1));
      let runA = null, runB = null;
      for (let i = 0; i < n; i++) {
        const p = lo + (hi - lo) * i / (n - 1);
        const ok = freeAt({ x: r.left + p, y: r.top + 1, rot: 0 });
        if (ok) { if (runA == null) runA = p; runB = p; }
        if ((!ok || i === n - 1) && runA != null) { out.push({ s, a: runA, b: runB }); runA = runB = null; }
      }
    }
    return out;
  }
  function findSides() {
    const kind = sigOf().side;
    if (!kind) return [];
    const out = [], h = H(), hw = half();
    for (const side of [-1, 1]) {
      const s = { k: kind, side };
      for (let i = 0; i < 5; i++) {
        const p = kind === 'wall' ? rnd(hw + 70, floorY() - hw - 20) : rnd(h + 70, floorY() - 40);
        if (freeAt(foot(s, p))) { out.push({ s, a: p, b: p }); break; }
      }
    }
    return out;
  }

  let surf = { k: 'floor' }, pos = 0, walkTo_ = null, hop = null, lift = 0, liftGoal = 0, sway = 0, fxBusy = 0, lastCheck = 0;
  let cur = { x: 0, y: 0, rot: 0 };
  const preloaded = [];
  function preload() {
    Object.keys(DUR).forEach(st => { const i = new Image(); i.src = `${BASE}${hero.id}/${st}.webp`; preloaded.push(i); });
  }

  function buildHero() {
    if (layer || !hero) return;
    measureSafe();
    preload();
    layer = el('div', 'hero-layer' + (hidden ? ' gone' : ''));
    actor = el('div', 'hero-actor sig-' + hero.id);
    fxWrap = el('div', 'hero-fx');
    sprite = makeSprite(hero.id, 'idle');
    actor.append(fxWrap, sprite);
    bubble = el('div', 'hero-bubble');
    bubble.dir = 'auto';
    bubble.setAttribute('aria-live', 'polite');
    layer.append(actor, bubble);
    document.body.appendChild(layer);
    surf = { k: 'floor' }; pos = W() * (0.25 + Math.random() * 0.5);
    place();
    actor.addEventListener('click', e => { e.stopPropagation(); onTapSelf(); }, sig);
    actor.addEventListener('dblclick', e => { e.stopPropagation(); signature(); }, sig);
    last = performance.now();
    raf = requestAnimationFrame(tick);
    schedule(rnd(1.5, 3));
  }
  let fxWrap = null;

  function range() {
    const hw = half();
    if (surf.k === 'floor') return [hw + 4, W() - hw - 4];
    if (surf.k === 'ledge') return [surf.a, surf.b];
    if (surf.k === 'wall') return [hw + 70, floorY() - hw - 10];
    return [pos, pos];
  }
  function place() {
    if (!actor) return;
    let f;
    if (hop) f = hopPoint();
    else {
      const [lo, hi] = range();
      if (surf.k !== 'air') pos = Math.max(lo, Math.min(hi, pos));
      f = foot(surf, pos);
      if (!f) { fallToFloor(); f = cur; }
    }
    cur = f;
    const h = H(), hw = half();
    const bob = surf.k === 'air' && !hop ? Math.sin(performance.now() / 420) * 4 : 0;
    actor.classList.toggle('air', surf.k === 'air' && !hop);
    actor.style.transform = `translate3d(${f.x - hw}px,${f.y - h}px,0) rotate(${f.rot + sway}deg) translateY(${-(lift + bob)}px)`;
    if (bubble && bubble.classList.contains('show')) placeBubble();
  }
  /* the speech bubble rides along with him (above him, or below when there is no room above) */
  let bw = 0, bh = 0, bSide = 'up';
  function heroBox() {
    const h = H(), hw = half();
    if (cur.rot === 90 || cur.rot === -90) { const cx = cur.rot === 90 ? h / 2 : W() - h / 2; return { cx, l: cx - h / 2, r: cx + h / 2, top: cur.y - hw, bot: cur.y + hw }; }
    return { cx: cur.x, l: cur.x - hw * 0.6, r: cur.x + hw * 0.6, top: cur.y - h - lift + 10, bot: cur.y - lift };
  }
  function bubbleAt(side) {
    const b = heroBox();
    if (side === 'r') return { left: b.r + 12, top: b.top + 4 };
    if (side === 'l') return { left: b.l - bw - 12, top: b.top + 4 };
    return { left: Math.max(10, Math.min(W() - bw - 10, b.cx - bw / 2)), top: b.top - bh - 12 };
  }
  /* above him when that space is free; otherwise beside him; never stuck to the spot where he started talking */
  function pickBubbleSide() {
    if (surf.k === 'floor' && !hop) return 'up';
    const fits = s => { const a = bubbleAt(s); return a.left >= 6 && a.left + bw <= W() - 6 && a.top >= 6 && a.top + bh <= innerHeight - 6; };
    const free = s => { const a = bubbleAt(s); return fits(s) && probe(() => freeBox(a.left, a.top, a.left + bw, a.top + bh)); };
    const order = cur.x > W() / 2 ? ['up', 'l', 'r'] : ['up', 'r', 'l'];
    return order.find(free) || order.find(fits) || 'up';
  }
  function placeBubble() {
    const b = heroBox();
    let { left, top } = bubbleAt(bSide), cls = bSide === 'r' ? 'side-r' : bSide === 'l' ? 'side-l' : '';
    if (!cls && top < 6) { top = Math.min(innerHeight - bh - 6, b.bot + 12); cls = 'below'; }
    left = Math.max(6, Math.min(W() - bw - 6, left)); top = Math.max(6, Math.min(innerHeight - bh - 6, top));
    bubble.style.transform = `translate3d(${left}px,${top}px,0)`;
    bubble.className = 'hero-bubble show' + (cls ? ' ' + cls : '');
    if (cls === 'side-r' || cls === 'side-l') bubble.style.setProperty('--tail', Math.max(12, Math.min(bh - 12, b.top + 22 - top)) + 'px');
    else bubble.style.setProperty('--tail', Math.max(14, Math.min(bw - 14, b.cx - left)) + 'px');
  }
  const face = d => { dir = d; actor.classList.toggle('flip', d < 0); };
  const set = (s, once, dur) => { state = s; setSprite(sprite, hero.id, s, once, dur); };

  function say(text, force) {
    if (!bubble) return;
    if (!text) { bubble.classList.remove('show'); return; }
    const now = Date.now();
    if (!force && now - lastSay < 3500) return;
    lastSay = now;
    bubble.textContent = text;
    bubble.classList.add('show');
    bw = bubble.offsetWidth; bh = bubble.offsetHeight;
    bSide = pickBubbleSide();
    placeBubble();
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 4800);
  }
  function nextQuote() {
    const pool = q.all.concat(Array.isArray(q.byHero[hero.id]) ? q.byHero[hero.id] : []);
    let t = choose(pool);
    if (pool.length > 1 && t === lastQuote) return nextQuote();
    lastQuote = t; return t;
  }
  function schedule(sec) { clearTimeout(timer); if (alive) timer = setTimeout(decide, sec * 1000); }
  function idle() { speed = 0; walkTo_ = null; set('idle'); schedule(rnd(2.5, 6)); }
  const busyNow = () => hop || fxBusy > performance.now();
  function decide() {
    if (!alive || !hero) return;
    if (hidden || document.hidden || lessonOpen) return schedule(3);
    if (asleep) return schedule(4);
    if (busyNow()) return schedule(1);
    if (Date.now() - lastActive > 90000) return goSleep();
    if (reduce) return schedule(8);
    const r = Math.random(), onEdge = surf.k === 'wall' || surf.k === 'air';
    if (r < 0.30 && !onEdge) { const [lo, hi] = range(); if (hi - lo > 30) return walkTo(rnd(lo, hi)); }
    if (r < 0.30 && surf.k === 'wall') return walkTo(rnd(...range()));
    if (r < 0.58 || (onEdge && r < 0.8)) return travel();
    if (r < 0.70 && !onEdge) { speed = 0; set('sit'); return schedule(rnd(4, 8)); }
    if (r < 0.77 && !onEdge) return jump();
    if (r < 0.88) return signature();
    idle();
  }
  function walkTo(tp) {
    const d = tp - pos;
    if (Math.abs(d) < 24) return idle();
    walkTo_ = tp;
    const along = surf.k === 'wall' ? (surf.side < 0 ? 1 : -1) : 1;   // on a wall "forward" is down (left wall) or up (right wall)
    face(d * along > 0 ? 1 : -1); dir = d > 0 ? 1 : -1;
    const far = Math.abs(d) > W() * 0.4;
    speed = far ? 130 : 46; set(far ? 'run' : 'walk');
  }

  /* ---- hopping between surfaces */
  function travel(prefer) {
    const opts = probe(() => {
      const ledges = findLedges().filter(o => !(surf.k === 'ledge' && o.s.el === surf.el));
      const sides = findSides();
      return { ledges, sides };
    });
    let pick = null;
    const r = Math.random();
    if (prefer === 'ledge' && opts.ledges.length) pick = choose(opts.ledges);
    else if (surf.k === 'floor') {
      if (r < 0.7 && opts.ledges.length) pick = choose(opts.ledges);
      else if (opts.sides.length) pick = choose(opts.sides);
      else if (opts.ledges.length) pick = choose(opts.ledges);
    } else {
      if (r < 0.4) pick = null;                                        // back down to the floor
      else if (r < 0.8 && opts.ledges.length) pick = choose(opts.ledges);
      else if (opts.sides.length) pick = choose(opts.sides);
    }
    if (!pick) {
      if (surf.k === 'floor') return walkTo(rnd(...range()));
      const f = foot(surf, pos) || cur;
      return hopTo({ k: 'floor' }, Math.max(half() + 4, Math.min(W() - half() - 4, f.x + rnd(-120, 120))));
    }
    const s = pick.s;
    if (s.k === 'ledge') { s.a = pick.a; s.b = pick.b; }
    hopTo(s, rnd(pick.a, pick.b));
  }
  function hopTo(s, p, style) {
    const to = foot(s, p);
    if (!to) return idle();
    const from = { ...cur };
    const st = style || sigOf().travel;
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    const slow = st === 'float' ? 1.6 : st === 'fly' ? 1.25 : 1;
    const dur = Math.max(0.5, Math.min(1.5, 0.45 + dist / 900)) * slow;
    const up = Math.max(0, from.y - to.y);
    const arc = st === 'leap' ? 46 + up * 0.25 : st === 'web' ? 18 : st === 'fall' ? 12 : 26;
    hop = { from, s, p, t: 0, dur, arc, st };
    speed = 0; walkTo_ = null; lift = liftGoal = 0;
    if (Math.abs(to.x - from.x) > 4) face(to.x > from.x ? 1 : -1);
    actor.classList.add('hop', 'hop-' + st);
    if (st === 'float' || st === 'fly') set(st === 'float' ? 'idle' : 'jump');
    else set('jump', true, dur);
    if (st === 'web') webLine(true);
    clearTimeout(timer);
  }
  function hopPoint() {
    let to = foot(hop.s, hop.p);
    if (!to) { hop.s = { k: 'floor' }; hop.p = Math.max(half() + 4, Math.min(W() - half() - 4, cur.x)); to = foot(hop.s, hop.p); }
    const t = Math.min(1, hop.t);
    const e = hop.st === 'leap' || hop.st === 'fall' ? t : t * t * (3 - 2 * t);
    let rot = hop.from.rot + (to.rot - hop.from.rot) * e;
    return {
      x: hop.from.x + (to.x - hop.from.x) * e,
      y: hop.from.y + (to.y - hop.from.y) * e - hop.arc * 4 * e * (1 - e),
      rot
    };
  }
  function land() {
    const st = hop.st;
    surf = hop.s; pos = hop.p; hop = null;
    actor.classList.remove('hop', 'hop-leap', 'hop-fly', 'hop-float', 'hop-web', 'hop-fall');
    webLine(false);
    if (surf.k === 'ledge') { surf.a = Math.min(surf.a, pos); surf.b = Math.max(surf.b, pos); }
    if (hero.id === 'hulk' && st === 'leap') burst('shock');
    if (bubble.classList.contains('show')) bSide = pickBubbleSide();
    idle();
  }
  function fallToFloor() {
    if (hop) return;
    hopTo({ k: 'floor' }, Math.max(half() + 4, Math.min(W() - half() - 4, cur.x)), 'fall');
  }
  /* is where he stands still fine? (box gone, scrolled away, or something now sits where he stands → hop down) */
  function checkSpot(now) {
    if (hop || surf.k === 'floor' || now - lastCheck < 450) return;
    lastCheck = now;
    const f = foot(surf, pos);
    const h = H();
    if (!f || f.y < h * 0.55 || f.y > floorY() - 30 || (surf.k === 'ledge' && !surf.el.closest('.panel:not([hidden]), #tabs'))) return fallToFloor();
    if (!probe(() => freeAt(f))) fallToFloor();
  }

  /* ---- signature moves: small, quick, one per hero */
  function burst(kind, ms = 900) {
    const n = el('i', 'hfx ' + kind);
    fxWrap.appendChild(n);
    setTimeout(() => n.remove(), ms);
    return n;
  }
  let web = null;
  function webLine(on) {
    if (web) { web.remove(); web = null; }
    if (on) { web = el('i', 'hfx web'); fxWrap.appendChild(web); }
  }
  function signature() {
    if (!hero || busyNow()) return;
    lastActive = Date.now();
    if (reduce || surf.k === 'wall') return special();
    speed = 0; walkTo_ = null;
    const id = hero.id, now = performance.now();
    clearTimeout(timer);
    const room = px => surf.k === 'air' || probe(() => freeBox(cur.x - half() * 0.5, cur.y - H() - px, cur.x + half() * 0.5, cur.y - H() + 10));
    const up = px => (room(px) ? px : room(px / 2) ? px / 2 : 0);   // never float up over text
    const end = (ms) => { fxBusy = now + ms; setTimeout(() => { liftGoal = 0; setTimeout(() => { if (!hop && alive) { webLine(false); sway = 0; idle(); } }, 450); }, ms - 450); };
    if (id === 'doctor-strange') {                  // levitates on a glowing spell circle
      set('special'); liftGoal = up(38); burst('ring', 3000); end(3000);
    } else if (id === 'iron-man') {                 // thrusters on, hovers for a bit
      set('jump'); liftGoal = up(44); burst('thrust', 2600); end(2600);
    } else if (id === 'spider-man') {               // shoots a web up and hangs from it for a moment
      set('special', true); setTimeout(() => { if (!hop) { webLine(true); liftGoal = up(40); set('idle'); } }, 450); end(2600);
    } else if (id === 'thor') {                     // calls a bolt of lightning down on himself
      set('special', true); setTimeout(() => burst('bolt', 700), 250); setTimeout(() => burst('flash', 600), 280); end(1500);
    } else if (id === 'hulk') {                     // jumps and smashes the ground
      set('jump', true, 0.5); liftGoal = up(34);
      setTimeout(() => { liftGoal = 0; lift = 0; set('special', true); burst('shock'); burst('dust'); shake(); }, 380);
      fxBusy = now + 1500; setTimeout(() => { if (!hop && alive) idle(); }, 1500);
    } else {                                        // Captain America: quick shield dash and back
      set('special', true); burst('glint', 900);
      const p0 = pos, d = dir * (surf.k === 'wall' ? 0 : 36);
      const [lo, hi] = range();
      pos = Math.max(lo, Math.min(hi, p0 + d)); setTimeout(() => { pos = p0; }, 380);
      actor.classList.add('dash'); setTimeout(() => actor.classList.remove('dash'), 700);
      fxBusy = now + 1200; setTimeout(() => { if (!hop && alive) idle(); }, 1200);
    }
  }
  function shake() {                                // a light thump on the box he stands on (or the whole page when on the floor)
    const t = surf.k === 'ledge' ? surf.el : document.querySelector('.panels');
    try { t && t.animate([{ translate: '0 0' }, { translate: '0 3px' }, { translate: '0 -2px' }, { translate: '0 1px' }, { translate: '0 0' }], { duration: 320 }); } catch {}
  }
  function jump() {
    if (reduce || busyNow() || surf.k === 'wall' || surf.k === 'air') return;
    speed = 0; set('jump', true); jumpT = 0; clearTimeout(timer); schedule(1.2);
  }
  function special() { if (!hero || hop) return; speed = 0; jumpT = null; y = 0; set('special', true); clearTimeout(timer); schedule(1.5); }
  function goSleep() {
    if (surf.k === 'wall' || surf.k === 'air') { fallToFloor(); return schedule(2); }
    asleep = true; speed = 0; set('sleep');
  }
  function wakeUp(silent) {
    lastActive = Date.now();
    if (!asleep) return;
    asleep = false;
    if (!hero) return;
    set('idle'); schedule(2);
    if (!silent && !quiet) say(choose(q.wake), true);
  }
  function onTapSelf() {
    lastActive = Date.now();
    if (asleep) wakeUp(true);
    if (hop) return say(nextQuote(), true);
    if (state === 'sit') { speed = 0; set('idle'); }
    say(nextQuote(), true);
    const r = Math.random();
    if (r < 0.2) signature(); else if (r < 0.4) special(); else if (state !== 'idle') idle(); else schedule(rnd(3, 5));
  }
  function line(kind, sub) {
    const pool = kind === 'tab' ? (q.tabs[sub] || []) : (q[kind] || []);
    return pool.length ? choose(pool).replace('{name}', firstName) : '';
  }
  /* something happened on the site: react to it (rate-limited so he never nags) */
  function react(kind, sub, opts = {}) {
    if (!hero || hidden || !ready) return;
    lastActive = Date.now();
    if (asleep) wakeUp(true);
    const now = Date.now();
    if (!opts.force && now - lastReact < 5000) return;
    lastReact = now;
    const t = line(kind, sub);
    if (t) say(t, true);
    if (opts.act === 'special') signature(); else if (opts.act === 'jump' && Math.random() < 0.6) jump();
  }

  function tick(now) {
    if (!alive) return;
    const dt = Math.min(0.06, (now - last) / 1000); last = now;
    if (hop) {
      hop.t += dt / hop.dur;
      if (hop.t >= 1) { hop.t = 1; place(); land(); }
    } else if (speed && walkTo_ != null) {
      pos += dir * speed * dt;
      if ((dir > 0 && pos >= walkTo_) || (dir < 0 && pos <= walkTo_)) { pos = walkTo_; idle(); }
    }
    lift += (liftGoal - lift) * Math.min(1, dt * 5);
    if (liftGoal && (hero.id === 'doctor-strange' || hero.id === 'iron-man')) lift += Math.sin(now / 300) * 0.35;
    if (web && !hop && hero.id === 'spider-man') { sway = Math.sin(now / 380) * 6 * Math.min(1, lift / 30); }
    if (jumpT != null) {
      jumpT += dt / 0.8;
      lift = Math.sin(Math.min(1, jumpT) * Math.PI) * 46;
      if (jumpT >= 1) { jumpT = null; lift = 0; }
    }
    if (web) web.style.height = Math.max(0, (hop ? hopPoint().y : cur.y) - H() - lift + 10) + 'px';
    place();
    checkSpot(now);
    if (state === 'idle' && !quiet && !reduce && !hidden && !lessonOpen && !document.hidden && now > autoTalkAt) {
      autoTalkAt = now + rnd(60000, 110000);
      say(nextQuote());
    }
    raf = requestAnimationFrame(tick);
  }
  let autoTalkAt = performance.now() + rnd(40000, 70000);
  /* ---------------------------------------------------------------- page listeners */
  function wirePage() {
    document.addEventListener('pointerdown', e => {
      const t = e.target;
      if (!t || !t.closest) return;
      if (t.closest('.hero-actor, .hero-fab, .hero-menu, .hero-modal')) return;
      if (menu && !menu.contains(t)) closeMenu();
      lastActive = Date.now();
      if (!hero || hidden) return;
      if (asleep) { wakeUp(false); return; }
      if (t.closest('#panel-marks')) react('marks', null, { act: 'jump' });
      else if (t.closest('#panel-exams .btn, #panel-exams a')) react('exams', null, { act: 'jump' });
      else if (!reduce && !lessonOpen && Date.now() - lastWalk > 6000 && Math.random() < 0.3 && (state === 'idle' || state === 'sit' || state === 'walk')) {
        lastWalk = Date.now();
        if (surf.k === 'floor' && !busyNow()) walkTo(Math.max(half() + 10, Math.min(W() - half() - 10, e.clientX)));   // he comes toward where the student tapped
      }
    }, { capture: true, passive: true, signal: ac.signal });
    document.addEventListener('keydown', e => { lastActive = Date.now(); if (asleep && hero && !hidden) wakeUp(false); if (e.key === 'Escape') closeMenu(); }, sig);
    addEventListener('resize', () => { if (actor) place(); }, sig);
    addEventListener('pa:redeemed', () => react('redeemed', null, { act: 'special', force: true }), sig);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastActive = Date.now(); last = performance.now(); } }, sig);
  }
  const observers = [];
  function watchSite() {
    const viewer = document.querySelector('#viewer');
    if (viewer) {
      lessonOpen = !viewer.hidden;
      const mo = new MutationObserver(() => {
        const open = !viewer.hidden;
        if (open === lessonOpen) return;
        lessonOpen = open;
        if (layer) layer.classList.toggle('quiet', open);
        if (!open) react('viewerClose', null, { act: 'jump', force: true });
      });
      mo.observe(viewer, { attributes: true, attributeFilter: ['hidden'] });
      observers.push(mo);
    }
    const mo2 = new MutationObserver(list => {
      for (const m of list) for (const n of m.addedNodes) {
        if (n.nodeType === 1 && n.classList && n.classList.contains('ttoast') && !n.classList.contains('more')) { react('trophy', null, { act: 'special', force: true }); return; }
      }
    });
    mo2.observe(document.body, { childList: true, subtree: true });
    observers.push(mo2);
  }

  /* ---------------------------------------------------------------- public */
  function onTab(tab) {
    react('tab', tab, { act: tab === 'achievements' ? 'special' : 'jump' });
    // new page under him: now and then he hops up onto it
    if (hero && !hidden && !reduce && Math.random() < 0.45) setTimeout(() => { if (alive && !hidden && !lessonOpen && !asleep && !busyNow() && state !== 'sleep') travel('ledge'); }, 1400);
  }
  function dispose() {
    alive = false; ac.abort();
    clearTimeout(timer); clearTimeout(bubbleTimer); cancelAnimationFrame(raf);
    observers.forEach(o => o.disconnect());
    [layer, fab, menu, modal].forEach(n => n && n.remove());
    document.querySelectorAll('.hero-modal').forEach(n => n.remove());
  }

  (async () => {
    buildFab();
    wirePage();
    watchSite();
    const [, quotes] = await Promise.all([load(), loadQuotes()]);
    if (!alive) return;
    q = quotes;
    paintFab();
    if (hero) {
      buildHero();
      ready = true;
      setTimeout(() => { if (alive && !hidden) { say(choose(q.greet).replace('{name}', firstName), true); if (!reduce) signature(); } }, 900);
    } else {
      ready = true;
      let seen = false;
      try { seen = sessionStorage.getItem('pa_hero_picker') === '1'; sessionStorage.setItem('pa_hero_picker', '1'); } catch {}
      if (!seen) setTimeout(() => { if (alive && !hero) openPicker(); }, 700);   // first time: let him choose
    }
  })();

  return { onTab, dispose, open: openPicker, hop: travel, signature };
}
