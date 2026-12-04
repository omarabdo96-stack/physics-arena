import { loadBank, matchTopic, openQuiz, openCards } from './practice.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { TYPES, TYPE_ORDER } from './content.js';
import { SITE } from './config.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  video: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m10 8.5 5 3.5-5 3.5z"/></svg>',
  sim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.5"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(35 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="4" transform="rotate(-35 12 12)"/></svg>',
  file: '<svg viewBox="0 0 24 24"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>',
  assess: '<svg viewBox="0 0 24 24"><path d="M9 11l2 2 4-4"/><rect x="4" y="4" width="16" height="16" rx="3"/></svg>'
};
const fmt = t => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
/* saved on this device only (no Firestore cost): where each video stopped, the last video, and the student's bookmarks */
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };
const BM_ICON = '<svg viewBox="0 0 24 24"><path d="M6 4h12v17l-6-4-6 4z"/></svg>';

let ytPromise;
function loadYT() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  return (ytPromise ||= new Promise(res => {
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    window.onYouTubeIframeAPIReady = res; document.head.appendChild(s);
  }));
}

export function createViewer({ id, name, tracker }) {
  const viewer = $('#viewer'), vBody = $('#vBody');
  let player = null, tick = 0, wmTimer = 0, shieldOn = true, current = null;
  const POS = 'pa_pos_' + id, RES = 'pa_resume_' + id, BM = 'pa_bm_' + id;
  const ac = new AbortController(), sig = { signal: ac.signal };   // lets us remove every listener on sign-out

  function openItem(it) {
    tracker && tracker.opened(it);
    if (it.type === 'assess') { window.open(it.ref, '_blank', 'noopener,noreferrer'); return; }
    $('#vTitle').textContent = it.title;
    current = it;
    shieldOn = it.type !== 'sim';                 // simulations are interactive: no hide-on-blur there
    const label = `${id} - ${name}`.slice(0, 26);
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='190'><text x='24' y='110' transform='rotate(-22 150 95)' font-family='sans-serif' font-size='15' font-weight='700' fill='white' fill-opacity='0.14'>${label.replace(/[<>&'"]/g, '')}</text></svg>`;
    viewer.style.setProperty('--wm', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
    $('#vFloat').textContent = id;
    viewer.hidden = false; document.body.classList.add('noscroll');
    if (it.type === 'video') buildVideo(it);
    else {
      vBody.innerHTML = `<div class="frame-wrap"><iframe src="${esc(it.ref)}" title="${esc(it.title)}" sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock" allow="fullscreen" loading="eager"></iframe>${it.type === 'file' ? '<div class="corner-block" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></div>' : ''}</div>`;
    }
    moveFloat(); wmTimer = setInterval(moveFloat, 6000);
    $('#vClose').focus();
  }
  function moveFloat() {
    const f = $('#vFloat'); f.style.left = (8 + Math.random() * 70) + '%'; f.style.top = (14 + Math.random() * 68) + '%';
  }
  function closeViewer() {
    if (viewer.hidden) return;
    clearInterval(tick); clearInterval(wmTimer);
    try { if (current && current.type === 'video' && window.__paSaveVideo) window.__paSaveVideo(); } catch { /* ignore */ }
    window.__paSaveVideo = null;
    try { player && player.destroy(); } catch { /* ignore */ }
    player = null; vBody.innerHTML = ''; viewer.hidden = true; $('#vShield').classList.remove('on');
    document.body.classList.remove('noscroll');
  }
  $('#vClose').addEventListener('click', closeViewer, sig);
  /* Ask Mr Omar: WhatsApp with the student, the lesson and the minute already written */
  $('#vAsk') && $('#vAsk').addEventListener('click', e => {
    e.preventDefault();
    if (!current || !SITE.WHATSAPP) return;
    let at = '';
    try { if (current.type === 'video' && player && player.getCurrentTime) at = fmt(player.getCurrentTime()); } catch { /* ignore */ }
    const text = `سؤال من ${name} (${id})\nالدرس: ${current.title}${at ? `\nالدقيقة: ${at}` : ''}\n\nسؤالي: `;
    window.open(`https://wa.me/${SITE.WHATSAPP}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  }, sig);

  function buildVideo(it) {
    vBody.innerHTML = `<div class="vid paused" id="vid">
      <div class="vid-stage">
        <div id="ytHost"></div>
        <div class="vid-thumb" id="vidThumb"><img id="vidThumbImg" alt="" draggable="false"><span class="vid-thumb-play"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span></div>
        <div class="vid-click" id="vidClick"></div>
        <div class="vid-mark"></div>
        <div class="vid-end" id="vidEnd"><button type="button" id="vidReplay">Play again</button></div>
        <div class="vid-load" id="vidLoad">Loading video...</div>
      </div>
      <div class="vid-ctl">
        <button type="button" id="cPlay" aria-label="Play or pause"><svg viewBox="0 0 24 24" id="icPlay"><path d="M8 5v14l11-7z"/></svg></button>
        <input type="range" id="cSeek" min="0" max="1000" value="0" aria-label="Seek">
        <span class="time" id="cTime">0:00</span>
        <button type="button" id="cMark" aria-label="Bookmark this minute" title="Bookmark this minute">${BM_ICON}</button>
        <button type="button" id="cRate" class="txt" aria-label="Speed">1x</button>
        <div class="qwrap"><button type="button" id="cQual" class="txt" aria-label="Video quality">720p</button><div class="qmenu" id="qMenu" hidden></div></div>
        <button type="button" id="cMute" aria-label="Mute"><svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg></button>
        <button type="button" id="cFull" aria-label="Fullscreen"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
      </div></div>
      <div class="vid-bm" id="vidBm"></div>`;
    const vid = $('#vid'), rates = [1, 1.25, 1.5, 1.75, 2, 0.75]; let ri = 0, dragging = false, qApplied = false, wanted = 'hd720';
    /* poster: YouTube's own thumbnail covers the picture whenever the video is paused or the student leaves the tab */
    (() => {
      const img = $('#vidThumbImg'), base = `https://i.ytimg.com/vi/${encodeURIComponent(it.ref)}/`;
      img.onerror = () => { img.onerror = null; img.src = base + 'mqdefault.jpg'; };
      img.onload = () => { if (img.naturalWidth && img.naturalWidth <= 120) { img.onload = null; img.src = base + 'mqdefault.jpg'; } };   // maxres missing -> YouTube sends a tiny grey image
      img.src = base + 'maxresdefault.jpg';
    })();
    const saved = (lsGet(POS, {})[it.id]) || 0;
    const startAt = saved > 15 ? Math.floor(saved) : 0;
    let lastSave = 0;
    function savePos(cur, dur, force) {
      if (!dur || (!force && Date.now() - lastSave < 4000)) return;
      lastSave = Date.now();
      const all = lsGet(POS, {});
      const finished = cur >= dur - 20 || cur / dur >= 0.97;
      if (finished) delete all[it.id]; else if (cur > 5) all[it.id] = Math.floor(cur);
      const keys = Object.keys(all); if (keys.length > 80) keys.slice(0, keys.length - 80).forEach(k => delete all[k]);
      lsSet(POS, all);
      const r = lsGet(RES, null);
      if (finished) { if (r && r.it && r.it.id === it.id) { localStorage.removeItem(RES); dispatchEvent(new Event('pa:resume')); } }
      else if (cur > 5) { lsSet(RES, { it: { id: it.id, type: 'video', ref: it.ref, title: it.title }, t: Math.floor(cur), d: Math.floor(dur), at: Date.now() }); dispatchEvent(new Event('pa:resume')); }
    }
    loadYT().then(() => {
      if (viewer.hidden || !$('#ytHost')) return;
      player = new YT.Player('ytHost', {
        host: 'https://www.youtube-nocookie.com', videoId: it.ref,
        playerVars: { controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, origin: location.origin, ...(startAt ? { start: startAt } : {}) },
        events: {
          onReady: () => {
            $('#vidLoad').remove(); tick = setInterval(update, 250);
            if (startAt) {
              const n = document.createElement('div'); n.className = 'vid-resumed';
              n.innerHTML = `Resumes at ${fmt(startAt)} <button type="button">Start over <span class="ar">من الأول</span></button>`;
              n.querySelector('button').onclick = ev => { ev.stopPropagation(); player.seekTo(0, true); player.playVideo(); n.remove(); };
              $('.vid-stage', vid).appendChild(n); setTimeout(() => n.remove(), 12000);
            }
          },
          onStateChange: ev => {
            const s = ev.data;
            vid.classList.toggle('paused', s === 2 || s === 5 || s === -1);
            vid.classList.toggle('ended', s === 0);
            $('#icPlay').innerHTML = s === 1 ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
            if (s === 1) { if (!qApplied) { qApplied = true; applyQuality(); } setTimeout(showQuality, 1600); }
            if (s === 0 && tracker) tracker.videoDone(it);
            if (s === 2 || s === 0) { try { savePos(s === 0 ? player.getDuration() : player.getCurrentTime(), player.getDuration(), true); } catch { /* ignore */ } }
          }
        }
      });
    });
    const saveNow = () => { try { if (player && player.getCurrentTime) savePos(player.getCurrentTime(), player.getDuration(), true); } catch { /* ignore */ } };
    window.__paSaveVideo = saveNow;
    function update() {
      if (!player || !player.getCurrentTime) return;
      const cur = player.getCurrentTime(), dur = player.getDuration() || 0;
      if (!dragging && dur) $('#cSeek').value = Math.round(cur / dur * 1000);
      $('#cTime').textContent = `${fmt(cur)} / ${fmt(dur)}`;
      if (tracker && dur > 30 && cur / dur >= 0.9) tracker.videoDone(it);
      if (player.getPlayerState && player.getPlayerState() === 1) savePos(cur, dur, false);
    }
    /* bookmarks: mark a minute, add a short note, jump back to it later (this device) */
    const bmAll = () => lsGet(BM, {});
    function bmList() { const e = bmAll()[it.id]; return (e && e.marks) || []; }
    function bmSave(marks) {
      const all = bmAll();
      if (marks.length) all[it.id] = { title: it.title, ref: it.ref, marks }; else delete all[it.id];
      lsSet(BM, all);
    }
    function bmRender(editIdx) {
      const marks = bmList(), box = $('#vidBm'); if (!box) return;
      $('#cMark').classList.toggle('on', marks.length > 0);
      box.innerHTML = marks.length ? `<div class="bm-h">My bookmarks <span class="ar">علاماتي</span></div>` + marks.map((m, i) => `
        <div class="bm-row" data-i="${i}">
          <button type="button" class="bm-t" data-go="${i}">${fmt(m.t)}</button>
          ${i === editIdx ? `<input class="bm-in" maxlength="120" placeholder="Write a note (optional)... اكتب ملاحظة" value="${esc(m.note || '')}">` : `<span class="bm-n" data-edit="${i}">${m.note ? esc(m.note) : '<i>Add a note</i>'}</span>`}
          <button type="button" class="bm-x" data-del="${i}" aria-label="Delete">×</button>
        </div>`).join('') : '';
      const inp = $('.bm-in', box);
      if (inp) {
        inp.focus();
        const done = () => { const ms = bmList(); if (ms[editIdx]) { ms[editIdx].note = inp.value.trim(); bmSave(ms); } bmRender(); };
        inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(); if (e.key === 'Escape') bmRender(); });
        inp.addEventListener('blur', done);
      }
    }
    $('#cMark').onclick = () => {
      if (!player || !player.getCurrentTime) return;
      const t = Math.floor(player.getCurrentTime()), ms = bmList();
      if (ms.some(m => Math.abs(m.t - t) < 3)) return;
      ms.push({ t, note: '', at: Date.now() }); ms.sort((a, b) => a.t - b.t); bmSave(ms);
      try { player.pauseVideo(); } catch { /* ignore */ }
      bmRender(ms.findIndex(m => m.t === t));
    };
    $('#vidBm').onclick = e => {
      const g = e.target.closest('[data-go]'), d = e.target.closest('[data-del]'), ed = e.target.closest('[data-edit]');
      if (g && player) { player.seekTo(bmList()[+g.dataset.go].t, true); player.playVideo(); }
      else if (d) { const ms = bmList(); ms.splice(+d.dataset.del, 1); bmSave(ms); bmRender(); }
      else if (ed) bmRender(+ed.dataset.edit);
    };
    bmRender();
    const toggle = () => { if (!player || !player.getPlayerState) return; player.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo(); };
    $('#vidClick').onclick = toggle; $('#cPlay').onclick = toggle;
    $('#vidReplay').onclick = () => { tracker && tracker.flag('replay'); player.seekTo(0, true); player.playVideo(); };
    $('#cSeek').oninput = e => { dragging = true; const d = player.getDuration() || 0; player.seekTo(d * e.target.value / 1000, true); };
    $('#cSeek').onchange = () => { dragging = false; };
    $('#cRate').onclick = () => { ri = (ri + 1) % rates.length; player.setPlaybackRate(rates[ri]); $('#cRate').textContent = rates[ri] + 'x'; if (rates[ri] >= 2 && tracker) tracker.flag('speed'); };
    /* quality: defaults to 720p; the student can pick another level (YouTube may still lower it on a slow connection) */
    const QLABEL = { highres: '4K', hd2160: '4K', hd1440: '1440p', hd1080: '1080p', hd720: '720p', large: '480p', medium: '360p', small: '240p', tiny: '144p', default: 'Auto', auto: 'Auto' };
    function applyQuality() { try { player.setPlaybackQuality(wanted); } catch { /* ignore */ } }
    function showQuality() {
      try { const q = player.getPlaybackQuality(); $('#cQual').textContent = (wanted === 'default' ? 'Auto ' : '') + (QLABEL[q] || QLABEL[wanted] || 'Auto'); } catch { /* ignore */ }
    }
    $('#cQual').onclick = e => {
      e.stopPropagation();
      const menu = $('#qMenu');
      if (!menu.hidden) { menu.hidden = true; return; }
      let levels = []; try { levels = (player.getAvailableQualityLevels() || []).filter(l => QLABEL[l] && l !== 'auto' && l !== 'default'); } catch { /* ignore */ }
      if (!levels.length) levels = ['hd1080', 'hd720', 'large', 'medium', 'small'];
      menu.innerHTML = [...levels, 'default'].map(l => `<button type="button" data-q="${l}" class="${l === wanted ? 'on' : ''}">${QLABEL[l]}</button>`).join('') + '<small>Higher quality needs a faster connection.</small>';
      menu.hidden = false;
    };
    $('#qMenu').onclick = e => {
      const b = e.target.closest('button[data-q]'); if (!b) return;
      wanted = b.dataset.q; applyQuality(); $('#qMenu').hidden = true;
      $('#cQual').textContent = QLABEL[wanted]; setTimeout(showQuality, 1800);
    };
    vid.addEventListener('pointerdown', e => { if (!e.target.closest('.qwrap')) $('#qMenu').hidden = true; });
    $('#cMute').onclick = () => { player.isMuted() ? player.unMute() : player.mute(); $('#cMute').classList.toggle('off', player.isMuted()); };
    let idleT;
    const setFs = on => { vid.classList.toggle('fs', on); wake(); };
    const wake = () => {
      vid.classList.remove('idle'); clearTimeout(idleT);
      if (vid.classList.contains('fs')) idleT = setTimeout(() => vid.classList.add('idle'), 2200);
    };
    ['pointermove', 'pointerdown', 'touchstart'].forEach(ev => vid.addEventListener(ev, wake, { passive: true }));
    const onFsChange = () => setFs((document.fullscreenElement || document.webkitFullscreenElement) === vid);
    vid.addEventListener('fullscreenchange', onFsChange);
    vid.addEventListener('webkitfullscreenchange', onFsChange);
    $('#cFull').onclick = () => {
      const fs = document.fullscreenElement || document.webkitFullscreenElement;
      if (fs) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
      if (vid.classList.contains('pseudo')) { vid.classList.remove('pseudo'); setFs(false); return; }
      const req = vid.requestFullscreen || vid.webkitRequestFullscreen;
      if (req) req.call(vid); else { vid.classList.add('pseudo'); setFs(true); }
    };
  }

  /* ---------- protection (deterrents, not a vault) ---------- */
  const shield = $('#vShield');
  const hideContent = () => {
    if (viewer.hidden || !shieldOn) return;
    try { player && player.pauseVideo && player.pauseVideo(); } catch { /* ignore */ }
    const v = $('#vid');
    if (v) v.classList.add('away');            // video: thumbnail appears at once (no dark shield)
    else shield.classList.add('on');           // files / other content: dark shield as before
  };
  const showContent = () => { shield.classList.remove('on'); const v = $('#vid'); v && v.classList.remove('away'); };
  document.addEventListener('visibilitychange', () => (document.hidden ? hideContent() : showContent()), sig);
  addEventListener('blur', hideContent, sig);
  addEventListener('focus', showContent, sig);
  shield.addEventListener('click', showContent, sig);
  viewer.addEventListener('contextmenu', e => e.preventDefault(), sig);
  viewer.addEventListener('dragstart', e => e.preventDefault(), sig);
  addEventListener('keydown', e => {
    if (viewer.hidden) return;
    if (e.key === 'Escape') { closeViewer(); return; }
    if (shieldOn && (e.ctrlKey || e.metaKey) && ['s', 'p', 'u', 'c', 'a'].includes(e.key.toLowerCase())) e.preventDefault();
  }, sig);
  addEventListener('keyup', e => {
    if (viewer.hidden || !shieldOn || e.key !== 'PrintScreen') return;
    try { navigator.clipboard.writeText(''); } catch { /* ignore */ }
    hideContent(); setTimeout(showContent, 1800);
  }, sig);

  return { openItem, close: closeViewer, dispose() { closeViewer(); ac.abort(); } };
}

// Weeks > lessons > items list, used by My Study and by an unlocked revision.
export function mountWeeks({ root, viewer, sig, emptyHTML, practice }) {
  let shown = [], openIdx = 0, ver = 0, topics = {};
  // Quick quiz + formula cards under a lesson whose title clearly names a topic of the year's bank (nothing otherwise).
  async function decorate(v) {
    if (!practice || !practice.id) return;
    const bank = await loadBank(practice.id[0]);
    if (v !== ver || !bank.length) return;
    root.querySelectorAll('.sw').forEach(sw => {
      const w = shown[+sw.dataset.w]; if (!w) return;
      sw.querySelectorAll('.sl').forEach((el, li) => {
        const l = (w.lessons || [])[li]; if (!l || el.querySelector('.sl-pr')) return;
        const tp = matchTopic(bank, l.title) || ((w.lessons || []).length === 1 ? matchTopic(bank, w.title) : null);
        if (!tp) return;
        topics[tp.id] = tp;
        const best = (() => { try { return (JSON.parse(localStorage.getItem('pa_quiz_' + practice.id) || '{}') || {})[tp.id]; } catch { return 0; } })();
        el.insertAdjacentHTML('beforeend', `<div class="sl-pr" data-t="${esc(tp.id)}"><span class="grp-l">Practice <i class="ar">تدريب</i></span>
          <div class="its"><button type="button" class="it pr-q"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7V15M12 18.5v.01"/><circle cx="12" cy="12" r="9.5"/></svg><span>Quick quiz</span>${best ? `<em>Best ${best}%</em>` : '<em>5 questions</em>'}</button>
          <button type="button" class="it pr-c"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="13" height="14" rx="2.5"/><path d="M7.5 3.5h10a3 3 0 0 1 3 3V17"/></svg><span>Formula cards</span><em>${(tp.cards || []).length} cards</em></button></div></div>`);
      });
    });
  }
  function render(weeks) {
    const v = ++ver;
    setTimeout(() => decorate(v), 0);
    shown = (weeks || []).filter(w => w.visible !== false);
    if (!shown.length) { root.innerHTML = emptyHTML; return; }
    if (openIdx >= shown.length) openIdx = 0;
    root.innerHTML = shown.map((w, wi) => `
      <article class="sw ${wi === openIdx ? 'open' : ''}" data-w="${wi}">
        <button type="button" class="sw-h" aria-expanded="${wi === openIdx}"><span>${esc(w.title)}</span><i class="chev"></i></button>
        <div class="sw-b">
          ${(w.lessons || []).map((l, li) => `
            <div class="sl"><h4>${esc(l.title)}</h4>
              ${TYPE_ORDER.map(t => {
                const its = (l.items || []).map((it, ii) => [it, ii]).filter(([it]) => it.type === t);
                return its.length ? `<div class="grp"><span class="grp-l">${TYPES[t].group} <i class="ar">${TYPES[t].groupAr}</i></span>
                  <div class="its">${its.map(([it, ii]) => `<button type="button" class="it it-${t}" data-l="${li}" data-i="${ii}">${ICON[t]}<span>${esc(it.title)}</span>${t === 'assess' ? '<em>opens in a new tab</em>' : ''}</button>`).join('')}</div></div>` : '';
              }).join('') || '<small class="none">No items yet.</small>'}
            </div>`).join('') || '<small class="none">No lessons in this week yet.</small>'}
        </div>
      </article>`).join('');
  }
  root.addEventListener('click', e => {
    const pr = e.target.closest('.sl-pr button');
    if (pr) {
      const tp = topics[pr.closest('.sl-pr').dataset.t]; if (!tp) return;
      const again = () => render(shown);
      if (pr.classList.contains('pr-q')) openQuiz(tp, { id: practice.id, tracker: practice.tracker, onEnd: again });
      else openCards(tp, { id: practice.id });
      return;
    }
    const h = e.target.closest('.sw-h');
    if (h) { const wi = +h.closest('.sw').dataset.w; openIdx = openIdx === wi ? -1 : wi; render(shown); return; }
    const b = e.target.closest('button.it'); if (!b) return;
    const w = shown[+b.closest('.sw').dataset.w];
    viewer.openItem(w.lessons[+b.dataset.l].items[+b.dataset.i]);
  }, sig);
  return { render };
}

export function initStudy({ db, id, name, viewer, data, tracker }) {
  const yearKey = id[0];
  const root = $('#studyRoot');
  let loaded = false, loadedAt = 0;
  const ac = new AbortController(), sig = { signal: ac.signal };
  const list = mountWeeks({ root, viewer, sig, practice: { id, tracker }, emptyHTML: '<div class="empty"><div class="orbit"><i></i><i></i></div><p>Your weeks will appear here.</p><small>Mr Omar has not published any lessons yet.</small></div>' });

  async function open(force) {
    if (!force && loaded && Date.now() - loadedAt < 5 * 60 * 1000) return;
    root.innerHTML = '<div class="empty"><div class="orbit"><i></i><i></i></div><p>Loading your weeks...</p></div>';
    try {
      if (data) list.render(await data.content(force));          // shared cache: Home's weekly mission reads the same document
      else { const snap = await getDoc(doc(db, 'content', yearKey)); list.render(snap.exists() ? (snap.data().weeks || []) : []); }
      loaded = true; loadedAt = Date.now();
    } catch {
      loaded = false;
      root.innerHTML = '<div class="empty"><p>Could not load your content.</p><small>Check your internet connection and press Refresh.</small></div>';
    }
  }
  $('#studyRefresh').addEventListener('click', () => open(true), sig);
  return { open, dispose() { ac.abort(); } };
}
