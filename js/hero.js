import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const $ = (s, r = document) => r.querySelector(s);
const BASE = 'assets/hero/';
export const HEROES = [
  { id: 'captain-america', name: 'Captain America', ar: 'كابتن أمريكا', tag: 'Disciplined & loyal', arTag: 'منضبط ومخلص' },
  { id: 'doctor-strange', name: 'Doctor Strange', ar: 'دكتور سترينج', tag: 'Sharp & curious', arTag: 'ذكي وفضولي' },
  { id: 'hulk', name: 'Hulk', ar: 'هالك', tag: 'Strong & stubborn', arTag: 'قوي وعنيد' },
  { id: 'iron-man', name: 'Iron Man', ar: 'آيرون مان', tag: 'Genius & inventive', arTag: 'عبقري ومبتكر' },
  { id: 'spider-man', name: 'Spider-Man', ar: 'سبايدرمان', tag: 'Quick & friendly', arTag: 'سريع ودود' },
  { id: 'thor', name: 'Thor', ar: 'ثور', tag: 'Bold & powerful', arTag: 'جريء وقوي' }
];
const FALLBACK_QUOTES = ['ذاكر بضمير', 'ركز في المطلوب'];
const DUR = { idle: 1.3, walk: 0.8, run: 0.6, jump: 0.8, sit: 1.8, sleep: 2.2, special: 1.0 };
const findHero = id => HEROES.find(h => h.id === id) || null;
const rnd = (a, b) => a + Math.random() * (b - a);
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
    const all = Array.isArray(j.all) ? j.all.filter(x => typeof x === 'string' && x.trim()) : [];
    return { all: all.length ? all : FALLBACK_QUOTES, byHero: j || {} };
  } catch { return { all: FALLBACK_QUOTES, byHero: {} }; }
}

/* The hero tab: choose one hero once (saved in Firestore, hero/{ID}), then he lives on a small night-city stage. */
export function initHero({ db, id }) {
  const root = $('#heroRoot');
  let choice;                       // undefined = not loaded yet, null = nothing chosen
  let stopStage = null, opening = 0;

  function stopAll() { if (stopStage) { stopStage(); stopStage = null; } }
  function close() { opening++; stopAll(); root.innerHTML = ''; }
  function dispose() { close(); }

  async function open() {
    const token = ++opening;
    stopAll();
    if (choice === undefined) {
      root.innerHTML = '<div class="empty"><div class="orbit"><i></i><i></i></div><p>Loading your hero...</p></div>';
      try {
        const snap = await getDoc(doc(db, 'hero', id));
        const c = snap.exists() ? snap.data().hero : null;
        choice = findHero(c) ? c : null;
      } catch {
        if (token !== opening) return;
        root.innerHTML = '<div class="empty"><p>Could not load your hero.</p><small>Check your internet connection, then open this tab again.</small></div>';
        return;
      }
    }
    if (token !== opening) return;                          // the student already left this tab
    const h = findHero(choice);
    if (h) stage(h, false); else pick();
  }

  async function save(heroId) {
    await setDoc(doc(db, 'hero', id), { hero: heroId, atMs: Date.now() });
    choice = heroId;
  }

  function pick() {
    stopAll();
    root.innerHTML = '';
    const wrap = el('div', 'hero-tab');
    wrap.appendChild(el('p', 'hero-sub', 'Pick one hero. He stays with you for good, so choose carefully. <span class="ar">اختار هيرو واحد، هيفضل معاك على طول، فاختار صح.</span>'));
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
    wrap.appendChild(grid);
    root.appendChild(wrap);
  }

  function confirmPick(h) {
    const m = el('div', 'hero-modal');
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
    const close = () => m.remove();
    no.onclick = close;
    m.addEventListener('click', e => { if (e.target === m) close(); });
    ok.onclick = async () => {
      ok.disabled = true;
      try { await save(h.id); close(); stage(h, true); }
      catch { ok.disabled = false; ok.innerHTML = 'Try again <span class="ar">حاول تاني</span>'; }
    };
    ok.focus();
  }

  function stage(h, celebrate) {
    stopAll();
    root.innerHTML = '';
    const wrap = el('div', 'hero-tab');
    wrap.appendChild(el('div', 'hero-who', 'Your hero: <b>' + h.name + '</b> <span class="ar">' + h.ar + '</span>'));
    const st = el('div', 'hero-stage');
    st.appendChild(el('div', 'hero-moon'));
    const actor = el('div', 'hero-actor');
    const sprite = makeSprite(h.id, 'idle');
    actor.appendChild(sprite);
    const bubble = el('div', 'hero-bubble');
    bubble.dir = 'auto';
    bubble.setAttribute('aria-live', 'polite');
    st.append(actor, bubble);
    wrap.appendChild(st);
    wrap.appendChild(el('div', 'hero-tip', 'Tap your hero to hear what he has to say. <span class="ar">اضغط عليه وشوف بيقول إيه.</span>'));
    root.appendChild(wrap);

    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let quotes = { all: FALLBACK_QUOTES, byHero: {} };
    let lastQuote = '', x = 0, y = 0, dir = 1, state = 'idle', speed = 0, target = null;
    let timer = null, bubbleTimer = null, jumpT = null, alive = true, last = performance.now(), autoTalkAt = 0;

    const stageW = () => st.clientWidth;
    const place = () => { actor.style.left = x + 'px'; actor.style.transform = `translateX(-50%) translateY(${y}px)`; };
    const face = d => { dir = d; actor.classList.toggle('flip', d < 0); };
    const set = (s, once) => { state = s; setSprite(sprite, h.id, s, once); };

    function say(text) {
      bubble.textContent = text;
      bubble.classList.add('show');
      const w = st.clientWidth, bw = bubble.offsetWidth;
      const left = Math.max(10, Math.min(w - bw - 10, x - bw / 2));
      bubble.style.left = left + 'px';
      bubble.style.top = Math.max(10, st.clientHeight - 28 - 146 - bubble.offsetHeight - 6) + 'px';
      bubble.style.setProperty('--tail', Math.max(14, Math.min(bw - 14, x - left)) + 'px');
      clearTimeout(bubbleTimer);
      bubbleTimer = setTimeout(() => bubble.classList.remove('show'), 4800);
    }
    function nextQuote() {
      const pool = quotes.all.concat(Array.isArray(quotes.byHero[h.id]) ? quotes.byHero[h.id] : []);
      let q = pool[Math.floor(Math.random() * pool.length)];
      if (pool.length > 1 && q === lastQuote) return nextQuote();
      lastQuote = q; return q;
    }
    function schedule(sec) { clearTimeout(timer); if (alive) timer = setTimeout(decide, sec * 1000); }
    function idle() { speed = 0; target = null; set('idle'); schedule(rnd(2.2, 5)); }
    function decide() {
      if (!alive || document.hidden) return schedule(2);
      if (reduce) return schedule(6);
      const r = Math.random();
      if (r < 0.5) walkTo(rnd(70, stageW() - 70));
      else if (r < 0.68) { speed = 0; set('sit'); schedule(rnd(4, 7)); }
      else if (r < 0.78) { speed = 0; set('sleep'); schedule(rnd(6, 10)); }
      else if (r < 0.86) jump();
      else idle();
    }
    function walkTo(tx) {
      const d = tx - x;
      if (Math.abs(d) < 24) return idle();
      target = tx; face(d > 0 ? 1 : -1);
      const far = Math.abs(d) > stageW() * 0.45;
      speed = far ? 120 : 42; set(far ? 'run' : 'walk');
    }
    function jump() { speed = 0; set('jump', true); jumpT = 0; clearTimeout(timer); schedule(1.1); }
    function special() { speed = 0; jumpT = null; y = 0; place(); set('special', true); clearTimeout(timer); schedule(1.4); }
    actor.addEventListener('click', () => {
      if (state === 'sleep' || state === 'sit') { speed = 0; set('idle'); }
      say(nextQuote());
      if (Math.random() < 0.3) special(); else if (state !== 'idle') idle(); else schedule(rnd(3, 5));
    });
    actor.addEventListener('dblclick', special);

    function tick(now) {
      if (!alive) return;
      const dt = Math.min(0.06, (now - last) / 1000); last = now;
      if (speed && target != null) {
        x += dir * speed * dt;
        if ((dir > 0 && x >= target) || (dir < 0 && x <= target)) { x = target; idle(); }
      }
      if (jumpT != null) {
        jumpT += dt / 0.8;
        y = -Math.sin(Math.min(1, jumpT) * Math.PI) * 54;
        if (jumpT >= 1) { jumpT = null; y = 0; }
      }
      x = Math.max(56, Math.min(stageW() - 56, x));
      place();
      if (!reduce && now > autoTalkAt && state === 'idle' && !document.hidden) { autoTalkAt = now + rnd(45000, 80000); say(nextQuote()); }
      requestAnimationFrame(tick);
    }

    x = stageW() / 2; place();
    autoTalkAt = performance.now() + rnd(15000, 25000);
    loadQuotes().then(q => { if (!alive) return; quotes = q; if (celebrate) say(nextQuote()); });
    if (celebrate) special(); else schedule(rnd(1.5, 3));
    requestAnimationFrame(tick);
    stopStage = () => { alive = false; clearTimeout(timer); clearTimeout(bubbleTimer); };
  }

  return { open, close, dispose };
}
