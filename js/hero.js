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
function setSprite(node, heroId, state, once) {
  node.style.backgroundImage = `url("${BASE}${heroId}/${state}.webp")`;
  node.style.setProperty('--dur', (DUR[state] || 1) + 's');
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
  let x = 0, y = 0, dir = 1, state = 'idle', speed = 0, target = null, jumpT = null;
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
    mk('Talk to me <span class="ar">كلمني</span>', () => { if (hidden) setHidden(false); wakeUp(true); say(choose(q.all), true); if (!reduce) special(); });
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
        say('', false); wakeUp(true); special();
        setTimeout(() => say(choose(q.greet).replace('{name}', firstName), true), 400);
      } catch { ok.disabled = false; ok.innerHTML = 'Try again <span class="ar">حاول تاني</span>'; }
    };
    ok.focus();
  }

  /* ---------------------------------------------------------------- the hero on the page */
  function buildHero() {
    if (layer || !hero) return;
    layer = el('div', 'hero-layer' + (hidden ? ' gone' : ''));
    actor = el('div', 'hero-actor');
    sprite = makeSprite(hero.id, 'idle');
    actor.appendChild(sprite);
    bubble = el('div', 'hero-bubble');
    bubble.dir = 'auto';
    bubble.setAttribute('aria-live', 'polite');
    layer.append(actor, bubble);
    document.body.appendChild(layer);
    x = W() * (0.25 + Math.random() * 0.5);
    place();
    actor.addEventListener('click', e => { e.stopPropagation(); onTapSelf(); }, sig);
    actor.addEventListener('dblclick', e => { e.stopPropagation(); special(); }, sig);
    last = performance.now();
    raf = requestAnimationFrame(tick);
    schedule(rnd(1.5, 3));
  }
  function place() {
    const hw = half();
    x = Math.max(hw + 4, Math.min(W() - hw - 4, x));
    actor.style.left = x + 'px';
    actor.style.transform = `translateX(-50%) translateY(${y}px)`;
  }
  const face = d => { dir = d; actor.classList.toggle('flip', d < 0); };
  const set = (s, once) => { state = s; setSprite(sprite, hero.id, s, once); };

  function say(text, force) {
    if (!bubble) return;
    if (!text) { bubble.classList.remove('show'); return; }
    const now = Date.now();
    if (!force && now - lastSay < 3500) return;
    lastSay = now;
    bubble.textContent = text;
    bubble.classList.add('show');
    const bw = bubble.offsetWidth, hw = half();
    const left = Math.max(10, Math.min(W() - bw - 10, x - bw / 2));
    bubble.style.left = left + 'px';
    bubble.style.setProperty('--tail', Math.max(14, Math.min(bw - 14, x - left)) + 'px');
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
  function idle() { speed = 0; target = null; set('idle'); schedule(rnd(2.5, 6)); }
  function decide() {
    if (!alive || !hero) return;
    if (hidden || document.hidden || lessonOpen) return schedule(3);
    if (asleep) return schedule(4);
    if (Date.now() - lastActive > 90000) return goSleep();
    if (reduce) return schedule(8);
    const r = Math.random();
    if (r < 0.45) walkTo(rnd(half() + 10, W() - half() - 10));
    else if (r < 0.65) { speed = 0; set('sit'); schedule(rnd(4, 8)); }
    else if (r < 0.75) jump();
    else idle();
  }
  function walkTo(tx) {
    const d = tx - x;
    if (Math.abs(d) < 24) return idle();
    target = tx; face(d > 0 ? 1 : -1);
    const far = Math.abs(d) > W() * 0.4;
    speed = far ? 130 : 46; set(far ? 'run' : 'walk');
  }
  function jump() { if (reduce) return; speed = 0; set('jump', true); jumpT = 0; clearTimeout(timer); schedule(1.2); }
  function special() { if (!hero) return; speed = 0; jumpT = null; y = 0; place(); set('special', true); clearTimeout(timer); schedule(1.5); }
  function goSleep() { asleep = true; speed = 0; set('sleep'); }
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
    if (state === 'sit') { speed = 0; set('idle'); }
    say(nextQuote(), true);
    if (Math.random() < 0.3) special(); else if (state !== 'idle') idle(); else schedule(rnd(3, 5));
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
    if (opts.act === 'special') special(); else if (opts.act === 'jump' && Math.random() < 0.6) jump();
  }

  function tick(now) {
    if (!alive) return;
    const dt = Math.min(0.06, (now - last) / 1000); last = now;
    if (speed && target != null) {
      x += dir * speed * dt;
      if ((dir > 0 && x >= target) || (dir < 0 && x <= target)) { x = target; idle(); }
    }
    if (jumpT != null) {
      jumpT += dt / 0.8;
      y = -Math.sin(Math.min(1, jumpT) * Math.PI) * 46;
      if (jumpT >= 1) { jumpT = null; y = 0; }
    }
    place();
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
        walkTo(Math.max(half() + 10, Math.min(W() - half() - 10, e.clientX)));   // he comes toward where the student tapped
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
  function onTab(tab) { react('tab', tab, { act: tab === 'achievements' ? 'special' : 'jump' }); }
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
      setTimeout(() => { if (alive && !hidden) { say(choose(q.greet).replace('{name}', firstName), true); if (!reduce) special(); } }, 900);
    } else {
      ready = true;
      let seen = false;
      try { seen = sessionStorage.getItem('pa_hero_picker') === '1'; sessionStorage.setItem('pa_hero_picker', '1'); } catch {}
      if (!seen) setTimeout(() => { if (alive && !hero) openPicker(); }, 700);   // first time: let him choose
    }
  })();

  return { onTab, dispose, open: openPicker };
}
