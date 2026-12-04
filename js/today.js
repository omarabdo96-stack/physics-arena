import { computePlan, fmtDate } from './schedule-core.js';
import { loadBank, matchTopic, openQuiz, openCards, openChallenge, challengeState, recommend } from './practice.js';

// Home additions: day streak, "continue watching", and this week's mission.
// No extra Firestore reads: uses the shared data cache (content + schedule) and the activity tracker.
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => { t = Math.max(0, Math.floor(t || 0)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; };
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const FLAME = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"/></svg>';
const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const TICK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 12.5 4 4 8-9"/></svg>';
const KIND = { video: ['Watch', 'شاهد'], sim: ['Try the simulation', 'جرّب'], file: ['Open', 'افتح'], assess: ['Solve', 'حل'] };

/* ---------- streak: consecutive visit days ending today (or yesterday, if not back yet today) ---------- */
export function streakOf(loginDays, now = new Date()) {
  const set = new Set(loginDays || []);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (!set.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return { n, today: set.has(dayKey(now)) };
}

/* ---------- resume: the last video, saved on this device by the player ---------- */
export const resumeKey = id => 'pa_resume_' + id;
export function readResume(id) { try { return JSON.parse(localStorage.getItem(resumeKey(id)) || 'null'); } catch { return null; } }

export function initToday({ data, tracker, viewer, id }) {
  const root = $('#todayRoot'), chip = $('#streakChip');
  const ac = new AbortController(), sig = { signal: ac.signal };
  let weeks = null, plan = null, missionItems = [], bank = [], marksDoc = null, marksTried = false, prTopics = {};

  function streakHTML() {
    const { n, today } = streakOf(tracker.data.loginDays);
    if (chip) {
      chip.hidden = n < 1;
      chip.innerHTML = `${FLAME}<b>${n}</b>`;
      chip.title = `${n}-day streak`;
    }
    const goal = [2, 7, 30, 60, 100].find(g => g > n) || n + 1;
    const msg = n <= 1
      ? 'Come back tomorrow to start your streak. <span class="ar">ارجع بكرة عشان تبدأ السلسلة</span>'
      : today
        ? `${goal - n} more day${goal - n === 1 ? '' : 's'} to reach ${goal}. Don't break it! <span class="ar">متقطعش السلسلة</span>`
        : 'Open a lesson today to keep it going. <span class="ar">ادخل النهارده عشان السلسلة متقطعش</span>';
    return `<article class="td-card td-streak ${n >= 7 ? 'hot' : ''}">
      <div class="td-flame">${FLAME}</div>
      <div><div class="td-big">${n} <small>day${n === 1 ? '' : 's'} streak</small></div><p>${msg}</p></div>
    </article>`;
  }

  function resumeHTML() {
    const r = readResume(id);
    if (!r || !r.it || !r.it.ref) return '';
    const pct = r.d ? Math.min(100, Math.round(r.t / r.d * 100)) : 0;
    return `<article class="td-card td-resume">
      <div class="td-head"><span class="td-tag">Continue watching <span class="ar">كمّل من مكان ما وقفت</span></span></div>
      <button type="button" class="td-resume-btn" data-resume="1">
        <span class="td-play">${PLAY}</span>
        <span class="td-r-body"><b>${esc(r.it.title)}</b><small>Stopped at ${fmt(r.t)}${r.d ? ' of ' + fmt(r.d) : ''}</small>
          <i class="td-bar"><i style="width:${pct}%"></i></i></span>
      </button>
    </article>`;
  }

  function isDone(it) {
    const p = tracker.data;
    if (it.type === 'video') return !!(p.videos[it.id] && p.videos[it.id].done);
    const b = p.opened[it.type];
    return !!(b && b[it.id]);
  }

  function missionHTML() {
    const shown = (weeks || []).filter(w => w.visible !== false);
    const week = [...shown].reverse().find(w => (w.lessons || []).some(l => (l.items || []).length));
    missionItems = [];
    let ctx = '';
    if (plan) {
      const { rows } = computePlan(plan);
      const cur = rows.find(r => r.status === 'current' && r.kind === 'lesson');
      if (cur) {
        const left = Math.max(0, Math.ceil((cur.end.getTime() - Date.now()) / 864e5));
        ctx = `<p class="td-ctx">This week in class: <b>${esc(cur.name)}</b> · ends ${fmtDate(cur.end)} (${left === 0 ? 'today' : left + ' day' + (left === 1 ? '' : 's') + ' left'})</p>`;
      }
    }
    if (!week) {
      return `<article class="td-card td-mission"><div class="td-head"><span class="td-tag">This week's mission <span class="ar">مهمة الأسبوع</span></span></div>
        ${ctx}<p class="td-none">Your mission shows up here as soon as Mr Omar adds this week's lessons.</p></article>`;
    }
    (week.lessons || []).forEach(l => (l.items || []).forEach(it => missionItems.push(it)));
    const done = missionItems.filter(isDone).length, total = missionItems.length;
    const pct = total ? Math.round(done / total * 100) : 0;
    const full = total && done === total;
    return `<article class="td-card td-mission ${full ? 'full' : ''}">
      <div class="td-head"><span class="td-tag">This week's mission <span class="ar">مهمة الأسبوع</span></span>
        <span class="td-count"><b>${done}</b>/${total}</span></div>
      <h4>${esc(week.title)}</h4>
      ${ctx}
      <div class="td-prog"><i style="width:${pct}%"></i></div>
      ${full ? '<p class="td-win">Mission complete! You are ready for the next class. <span class="ar">خلصت مهمة الأسبوع، برافو عليك</span></p>' : ''}
      <ul class="td-list">${missionItems.map((it, i) => {
        const ok = isDone(it), k = KIND[it.type] || KIND.file;
        return `<li><button type="button" class="td-it ${ok ? 'ok' : ''}" data-mi="${i}">
          <span class="td-box">${ok ? TICK : ''}</span><span class="td-it-t">${esc(it.title)}</span><em>${ok ? 'Done' : k[0]}${it.type === 'assess' && !ok ? ' ↗' : ''}</em></button></li>`;
      }).join('')}</ul>
    </article>`;
  }

  /* ---------- practice on Home: this week's quiz/cards, challenge of the week, recommendation after marks ---------- */
  function weekTopics() {
    const shown = (weeks || []).filter(w => w.visible !== false);
    const week = [...shown].reverse().find(w => (w.lessons || []).some(l => (l.items || []).length));
    if (!week || !bank.length) return [];
    const out = [];
    (week.lessons || []).forEach(l => { const tp = matchTopic(bank, l.title); if (tp && !out.includes(tp)) out.push(tp); });
    if (!out.length) { const tp = matchTopic(bank, week.title); if (tp) out.push(tp); }
    return out;
  }
  function practiceHTML() {
    if (!bank.length || !weeks) return '';
    prTopics = {};
    const tps = weekTopics(), rec = recommend(bank, marksDoc);
    tps.forEach(t => prTopics[t.id] = t); if (rec) prTopics[rec.topic.id] = rec.topic;
    const cards = [];
    if (tps.length) {
      cards.push(`<article class="td-card td-prac">
        <div class="td-head"><span class="td-tag">Practice this week <span class="ar">تدريب الأسبوع</span></span></div>
        ${tps.slice(0, 2).map(t => `<div class="td-pr-row"><b>${esc(t.title)}</b><div class="td-pr-btns">
          <button type="button" class="btn small primary" data-pq="${esc(t.id)}">Quick quiz <span class="ar">اختبار سريع</span></button>
          <button type="button" class="btn small ghost" data-pc="${esc(t.id)}">Formula cards <span class="ar">القوانين</span></button></div></div>`).join('')}
      </article>`);
      const ct = tps[0], st = challengeState(id, ct);
      cards.push(`<article class="td-card td-chal ${st ? (st.ok ? 'won' : 'tried') : ''}">
        <div class="td-head"><span class="td-tag gold">Challenge of the week <span class="ar">تحدي الأسبوع</span></span></div>
        <h4>${esc(ct.title)}</h4>
        <p>${st ? (st.ok ? 'Solved! Come back next Saturday for a new one. <span class="ar">حليته، استنى تحدي السبت الجاي</span>' : 'Not this time. A new challenge comes on Saturday. <span class="ar">تحدي جديد يوم السبت</span>') : 'One harder question, one try only. Can you solve it? <span class="ar">سؤال أصعب ومحاولة واحدة</span>'}</p>
        <button type="button" class="btn small ${st ? 'ghost' : 'primary'}" data-ch="${esc(ct.id)}">${st ? 'See the answer' : 'Take the challenge'}</button>
      </article>`);
    }
    if (rec) {
      cards.push(`<article class="td-card td-rec">
        <div class="td-head"><span class="td-tag">Recommended for you <span class="ar">مقترح ليك</span></span></div>
        <h4>${esc(rec.topic.title)}</h4><p>${esc(rec.why)} Practise it to get stronger. <span class="ar">راجعه واتمرن عليه</span></p>
        <div class="td-pr-btns"><button type="button" class="btn small primary" data-pq="${esc(rec.topic.id)}">Quick quiz</button><button type="button" class="btn small ghost" data-pc="${esc(rec.topic.id)}">Formula cards</button></div>
      </article>`);
    }
    return cards.length ? `<div class="td-grid td-prgrid">${cards.join('')}</div>` : '';
  }

  function render() {
    if (!root) return;
    root.innerHTML = `<div class="td-grid">${streakHTML()}${resumeHTML()}</div>${weeks ? missionHTML() : '<article class="td-card td-mission"><p class="td-none">Loading your mission...</p></article>'}${practiceHTML()}`;
  }

  async function open(force) {
    render();
    try {
      const [w, s] = await Promise.all([data.content(force), data.schedule(force).catch(() => null)]);
      weeks = w || []; plan = s;
    } catch { weeks = weeks || []; }
    render();
    try {
      bank = await loadBank(id[0]);
      if (bank.length && !marksTried) { marksTried = true; marksDoc = await data.marks().catch(() => null); }
    } catch { /* practice is optional */ }
    render();
  }

  root && root.addEventListener('click', e => {
    if (e.target.closest('[data-resume]')) { const r = readResume(id); if (r && r.it) viewer.openItem(r.it); return; }
    const pq = e.target.closest('[data-pq]'), pc = e.target.closest('[data-pc]'), ch = e.target.closest('[data-ch]');
    if (pq) { const t = prTopics[pq.dataset.pq]; t && openQuiz(t, { id, tracker }); return; }
    if (pc) { const t = prTopics[pc.dataset.pc]; t && openCards(t, { id }); return; }
    if (ch) { const t = prTopics[ch.dataset.ch]; t && openChallenge(t, { id, tracker, onDone: () => render() }); return; }
    const b = e.target.closest('[data-mi]');
    if (b) { const it = missionItems[+b.dataset.mi]; if (it) viewer.openItem(it); }
  }, sig);
  const off = tracker.onChange(() => render());
  addEventListener('pa:resume', () => render(), sig);

  return { open, render, dispose() { ac.abort(); off && off(); if (chip) chip.hidden = true; } };
}
