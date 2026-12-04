// Practice: quick quizzes (4), formula cards (9), challenge of the week (10) and recommendations after marks (11).
// The question banks are static files (js/bank-C.js, js/bank-T.js) served by GitHub Pages: no Firestore reads.
// A lesson gets practice only when its title clearly names a topic of the bank; otherwise nothing is shown.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const banks = {};

export function loadBank(year) {
  if (!banks[year]) banks[year] = import(`./bank-${year}.js`).then(m => m.default || []).catch(() => []);
  return banks[year];
}

/* ---------- matching a lesson / week title to a topic ---------- */
export function norm(s) {
  return String(s || '').toLowerCase()
    .replace(/[ً-ْـ]/g, '')            // Arabic diacritics + tatweel
    .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/[’'`]/g, '').replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim();
}
function hit(text, key) {
  const k = norm(key); if (!k) return false;
  if (/^[a-z0-9 ]+$/.test(k)) return new RegExp(`(^| )${k.replace(/ /g, ' ')}( |$)`).test(text) || (k.length >= 6 && text.includes(k));
  return text.includes(k);
}
// Returns the best topic for a title, or null. Each key is worth its length, so specific names win over short ones.
export function matchTopic(bank, ...titles) {
  for (const t of titles) {
    const text = norm(t); if (!text) continue;
    let best = null, bestScore = 0;
    for (const tp of bank) {
      if ((tp.not || []).some(k => hit(text, k))) continue;
      const s = (tp.keys || []).reduce((a, k) => a + (hit(text, k) ? norm(k).length : 0), 0);
      if (s > bestScore) { best = tp; bestScore = s; }
    }
    if (best && bestScore >= 3) return best;
  }
  return null;
}

/* ---------- small helpers ---------- */
const shuffle = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } };
// Questions may carry light math markup: x^2 -> superscript, x_1 -> subscript (one token)
const fmtQ = s => esc(s).replace(/\^(\(?-?[\w.]+\)?)/g, '<sup>$1</sup>').replace(/_(\w+)/g, '<sub>$1</sub>').replace(/\n/g, '<br>');

function overlay(cls) {
  const o = document.createElement('div');
  o.className = 'pq ' + cls; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
  document.body.appendChild(o); document.body.classList.add('noscroll');
  const close = () => { o.remove(); if (!document.querySelector('.pq') && document.getElementById('viewer').hidden) document.body.classList.remove('noscroll'); };
  o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-x]')) close(); });
  const onKey = e => { if (e.key === 'Escape') { close(); removeEventListener('keydown', onKey); } };
  addEventListener('keydown', onKey);
  return { o, close };
}

/* ---------- quick quiz ---------- */
export function openQuiz(topic, { id, tracker, onCards, onEnd } = {}) {
  const qs = shuffle(topic.quiz || []).slice(0, 5).map(q => {
    const order = shuffle(q.o.map((t, i) => i));
    return { ...q, opts: order.map(i => q.o[i]), ans: order.indexOf(q.a) };
  });
  if (!qs.length) return;
  const { o, close } = overlay('quiz');
  let i = 0, score = 0, picked = -1;
  function draw() {
    if (i >= qs.length) return end();
    const q = qs[i];
    o.innerHTML = `<div class="pq-card">
      <header><span class="pq-tag">Quick quiz <span class="ar">اختبار سريع</span></span><b>${esc(topic.title)}</b><button type="button" class="pq-x" data-x aria-label="Close">×</button></header>
      <div class="pq-steps">${qs.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div>
      <p class="pq-q">${fmtQ(q.q)}</p>
      <div class="pq-opts">${q.opts.map((t, k) => `<button type="button" class="pq-o" data-k="${k}"><span>${'ABCD'[k]}</span><em>${fmtQ(t)}</em></button>`).join('')}</div>
      <div class="pq-why" hidden></div>
      <footer><span class="pq-n">${i + 1} / ${qs.length}</span><button type="button" class="btn small primary pq-next" hidden>${i + 1 === qs.length ? 'See my score' : 'Next'}</button></footer>
    </div>`;
    picked = -1;
    o.querySelectorAll('.pq-o').forEach(b => b.onclick = () => {
      if (picked >= 0) return;
      picked = +b.dataset.k;
      const ok = picked === q.ans; if (ok) score++;
      o.querySelectorAll('.pq-o').forEach((x, k) => { x.disabled = true; x.classList.toggle('right', k === q.ans); x.classList.toggle('wrong', k === picked && !ok); });
      const w = o.querySelector('.pq-why'); w.hidden = false;
      w.className = 'pq-why ' + (ok ? 'ok' : 'no');
      w.innerHTML = `<b>${ok ? 'Correct! <span class="ar">صح</span>' : 'Not quite. <span class="ar">مش مظبوطة</span>'}</b> ${fmtQ(q.why || '')}`;
      o.querySelector('.pq-next').hidden = false; o.querySelector('.pq-next').focus();
    });
    o.querySelector('.pq-next').onclick = () => { i++; draw(); };
  }
  function end() {
    const pct = Math.round(score / qs.length * 100);
    const best = lsGet('pa_quiz_' + id, {});
    const prev = best[topic.id] || 0; best[topic.id] = Math.max(prev, pct); lsSet('pa_quiz_' + id, best);
    if (pct >= 80 && tracker) tracker.flag('pq_' + topic.id);
    onEnd && onEnd(pct);
    const msg = pct === 100 ? 'Perfect! You own this lesson. <span class="ar">ممتاز</span>' : pct >= 80 ? 'Great work! <span class="ar">برافو</span>' : pct >= 50 ? 'Good start. Review the formula cards and try again. <span class="ar">راجع القوانين وجرّب تاني</span>' : 'Rewatch the lesson, then try again. <span class="ar">شوف الدرس تاني وجرّب</span>';
    o.innerHTML = `<div class="pq-card pq-end">
      <header><span class="pq-tag">Quick quiz</span><b>${esc(topic.title)}</b><button type="button" class="pq-x" data-x aria-label="Close">×</button></header>
      <div class="pq-score ${pct >= 80 ? 'hi' : pct >= 50 ? 'mid' : 'lo'}"><b>${score}/${qs.length}</b><span>${pct}%</span></div>
      <p class="pq-msg">${msg}</p>${prev && prev !== pct ? `<p class="pq-best">Your best: ${Math.max(prev, pct)}%</p>` : ''}
      <footer><button type="button" class="btn small ghost pq-cards">Formula cards <span class="ar">القوانين</span></button><button type="button" class="btn small primary pq-again">Try again <span class="ar">تاني</span></button></footer>
    </div>`;
    o.querySelector('.pq-again').onclick = () => { close(); openQuiz(topic, { id, tracker, onCards, onEnd }); };
    o.querySelector('.pq-cards').onclick = () => { close(); openCards(topic, { id }); };
  }
  draw();
}

/* ---------- formula cards (flip, "I know it" / "Not yet"; the not-yet cards come back) ---------- */
export function openCards(topic, { id } = {}) {
  const cards = topic.cards || []; if (!cards.length) return;
  const key = 'pa_cards_' + id, state = lsGet(key, {}), known = new Set(state[topic.id] || []);
  let queue = shuffle(cards.map((c, i) => i).filter(i => !known.has(i)));
  if (!queue.length) queue = shuffle(cards.map((c, i) => i));
  const { o } = overlay('cards');
  let flipped = false;
  function save() { state[topic.id] = [...known]; lsSet(key, state); }
  function draw() {
    if (!queue.length) {
      o.innerHTML = `<div class="pq-card pq-end"><header><span class="pq-tag">Formula cards</span><b>${esc(topic.title)}</b><button type="button" class="pq-x" data-x aria-label="Close">×</button></header>
        <div class="pq-score hi"><b>${known.size}/${cards.length}</b><span>cards known</span></div>
        <p class="pq-msg">You know every card of this lesson. <span class="ar">حافظ كل القوانين</span></p>
        <footer><button type="button" class="btn small ghost pq-reset">Start over <span class="ar">من الأول</span></button><button type="button" class="btn small primary" data-x>Done</button></footer></div>`;
      o.querySelector('.pq-reset').onclick = () => { known.clear(); save(); queue = shuffle(cards.map((c, i) => i)); draw(); };
      return;
    }
    const c = cards[queue[0]]; flipped = false;
    o.innerHTML = `<div class="pq-card">
      <header><span class="pq-tag">Formula cards <span class="ar">كروت القوانين</span></span><b>${esc(topic.title)}</b><button type="button" class="pq-x" data-x aria-label="Close">×</button></header>
      <div class="pq-steps wide"><i style="width:${Math.round(known.size / cards.length * 100)}%"></i></div>
      <p class="pq-n">${known.size} of ${cards.length} known · ${queue.length} left</p>
      <button type="button" class="fc"><span class="fc-in"><span class="fc-f">${fmtQ(c.f)}<small>Tap to flip <span class="ar">اضغط للقلب</span></small></span><span class="fc-b">${fmtQ(c.b)}</span></span></button>
      <footer class="fc-act" hidden><button type="button" class="btn small ghost fc-no">Not yet <span class="ar">لسه</span></button><button type="button" class="btn small primary fc-yes">I know it <span class="ar">عارفها</span></button></footer>
    </div>`;
    const fc = o.querySelector('.fc');
    fc.onclick = () => { flipped = !flipped; fc.classList.toggle('flip', flipped); o.querySelector('.fc-act').hidden = false; };
    o.querySelector('.fc-yes').onclick = () => { known.add(queue.shift()); save(); draw(); };
    o.querySelector('.fc-no').onclick = () => { const k = queue.shift(); queue.splice(Math.min(queue.length, 2), 0, k); draw(); };
  }
  draw();
}

/* ---------- challenge of the week: one try per week, automatic check ---------- */
export function weekKey(d = new Date()) {                 // the week runs Saturday to Friday, like the schedule
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  x.setDate(x.getDate() - ((x.getDay() + 1) % 7));
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function challengeState(id, topic) {
  const all = lsGet('pa_ch_' + id, {}); return all[weekKey() + '|' + topic.id] || null;
}
export function openChallenge(topic, { id, tracker, onDone } = {}) {
  const ch = topic.challenge; if (!ch) return;
  const k = weekKey() + '|' + topic.id, all = lsGet('pa_ch_' + id, {});
  const order = shuffle(ch.o.map((t, i) => i)), ans = order.indexOf(ch.a);
  const { o } = overlay('challenge');
  const done = all[k];
  o.innerHTML = `<div class="pq-card">
    <header><span class="pq-tag gold">Challenge of the week <span class="ar">تحدي الأسبوع</span></span><b>${esc(topic.title)}</b><button type="button" class="pq-x" data-x aria-label="Close">×</button></header>
    <p class="pq-rule">${done ? 'You already used your one try this week.' : 'One try only. Think it through before you answer. <span class="ar">محاولة واحدة بس</span>'}</p>
    <p class="pq-q">${fmtQ(ch.q)}</p>
    <div class="pq-opts">${order.map((i, n) => `<button type="button" class="pq-o" data-k="${n}" ${done ? 'disabled' : ''}><span>${'ABCD'[n]}</span><em>${fmtQ(ch.o[i])}</em></button>`).join('')}</div>
    <div class="pq-why" hidden></div>
  </div>`;
  const reveal = (pickedIdx, ok) => {
    o.querySelectorAll('.pq-o').forEach((x, n) => { x.disabled = true; x.classList.toggle('right', order[n] === ch.a); x.classList.toggle('wrong', n === pickedIdx && !ok); });
    const w = o.querySelector('.pq-why'); w.hidden = false; w.className = 'pq-why ' + (ok ? 'ok' : 'no');
    w.innerHTML = `<b>${ok ? 'You solved the challenge! <span class="ar">حليت التحدي</span>' : 'Not this time. <span class="ar">المرة الجاية</span>'}</b> ${fmtQ(ch.why || '')}`;
  };
  if (done) { reveal(order.indexOf(done.pick), done.ok); return; }
  o.querySelectorAll('.pq-o').forEach(b => b.onclick = () => {
    const n = +b.dataset.k, ok = n === ans;
    all[k] = { ok, pick: order[n], at: Date.now() }; lsSet('pa_ch_' + id, all);
    if (ok && tracker) tracker.flag('ch_' + weekKey().replace(/-/g, ''));
    reveal(n, ok); onDone && onDone(ok);
  });
}

/* ---------- 11) recommendation after marks: the weakest recent lesson that the bank knows ---------- */
export function recommend(bank, marks) {
  if (!marks || !Array.isArray(marks.chapters)) return null;
  const chs = marks.chapters.filter(c => (c.weeks || []).some(w => w.att !== 'absent' && w.max > 0 && w.earned !== null && w.earned !== undefined));
  const ch = chs[chs.length - 1]; if (!ch) return null;
  const weeks = (ch.weeks || []).map((w, i) => ({ w, i, pct: w.att === 'absent' ? -1 : (w.max > 0 ? w.earned / w.max * 100 : 101) }));
  const weak = weeks.filter(x => x.pct >= 0 && x.pct < 75).sort((a, b) => a.pct - b.pct || b.i - a.i);
  for (const x of weak) {
    const tp = matchTopic(bank, x.w.title);
    if (tp) return { topic: tp, why: `You scored ${Math.round(x.pct)}% in "${x.w.title}".` };
  }
  const absent = weeks.filter(x => x.pct < 0).reverse();
  for (const x of absent) {
    const tp = matchTopic(bank, x.w.title);
    if (tp) return { topic: tp, why: `You missed "${x.w.title}".` };
  }
  return null;
}
