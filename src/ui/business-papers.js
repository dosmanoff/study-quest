/*
 * Business Quest — past papers: real IB exam questions, picked by topic
 * (e.g. 2.1 + 2.2, what the class is doing now) or as a whole paper.
 *
 * The papers are IB copyright, so the page carries them only encrypted
 * (BQ_PAPERS_ENC, made by tools/papers.mjs). A device that has joined the
 * family (SQ.sync.family holds the code) opens them with WebCrypto; nobody
 * else can. Answers are saved and marked like bank questions (n >= 1001):
 * the markscheme stays in the marker's encrypted bank.
 */
(function (root) {
  'use strict';
  const SQ = root.SQ, BQ = root.BQ, ui = SQ.ui, app = SQ.app, esc = ui.esc, ICON = ui.ICON;
  const screens = ui.screens, actions = ui.actions;
  const doc = root.document;

  // status: none (no papers in this page) | locked (device not in a family) |
  //         loading | ready | denied (the family code cannot open them) | error
  const P = (BQ.pp = { status: root.BQ_PAPERS_ENC ? 'idle' : 'none', papers: [], byId: {}, qs: [], code: null, busy: null });
  const MON = { '05': 'May', '11': 'Nov' };

  function bytes(b64) {
    const s = root.atob(b64), out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  /** Open the encrypted papers with a family code. -> data | null (wrong code) */
  function decrypt(f, code) {
    const subtle = root.crypto && root.crypto.subtle;
    if (!subtle) return Promise.reject(new Error('no WebCrypto'));
    const te = new root.TextEncoder();
    const gcm = function (key, box) { return subtle.decrypt({ name: 'AES-GCM', iv: bytes(box.iv) }, key, bytes(box.data)); };
    return subtle.importKey('raw', te.encode(code), 'PBKDF2', false, ['deriveKey'])
      .then(function (base) {
        return subtle.deriveKey({ name: 'PBKDF2', salt: te.encode(f.kdf.salt), iterations: f.kdf.iter, hash: 'SHA-256' },
          base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      })
      .then(function (kek) {
        let i = 0;
        const next = function () {
          if (i >= f.wraps.length) return null;
          return gcm(kek, f.wraps[i++]).then(function (raw) { return raw; }, next);
        };
        return next();
      })
      .then(function (raw) {
        if (!raw) return null;
        return subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt'])
          .then(function (k) { return gcm(k, f); })
          .then(function (plain) {
            if (f.z !== 'gzip') return new root.TextDecoder().decode(plain);
            if (!root.DecompressionStream) throw new Error('no DecompressionStream');
            const stream = new root.Blob([plain]).stream().pipeThrough(new root.DecompressionStream('gzip'));
            return new root.Response(stream).text();
          })
          .then(function (text) { return JSON.parse(text); });
      });
  }

  function sessionName(id) { const m = /^(\d{4})-(\d\d)/.exec(id); return m ? MON[m[2]] + ' ' + m[1] : id; }
  function paperName(p) { return sessionName(p.id) + ' · Paper ' + p.paper + (p.tz ? ' ' + p.tz : ''); }
  function shortName(p) { const m = /^(\d{4})-(\d\d)/.exec(p.id); return MON[m[2]] + ' ' + m[1].slice(2) + ' P' + p.paper + (p.tz ? ' ' + p.tz : ''); }
  P.paperName = paperName;

  function install(data) {
    P.papers = (data.papers || []).slice().sort(function (a, b) { return a.id < b.id ? 1 : a.id > b.id ? -1 : 0; }); // newest first
    P.byId = {};
    P.qs = [];
    P.papers.forEach(function (p) {
      P.byId[p.id] = p;
      p.questions.forEach(function (q) {
        q.q = q.stem.concat(q.qq);
        q.label = shortName(p) + ' · Q' + q.num;
        q.paperRef = p;
        ui.byN[q.n] = q;
        P.qs.push(q);
      });
    });
  }

  /** Open the papers if this device can. -> Promise<boolean> */
  P.unlock = function () {
    const f = root.BQ_PAPERS_ENC;
    if (!f) { P.status = 'none'; return Promise.resolve(false); }
    const code = SQ.sync.family;
    if (!code) { P.status = 'locked'; return Promise.resolve(false); }
    if (P.status === 'ready' && P.code === code) return Promise.resolve(true);
    if (P.busy && P.code === code) return P.busy;
    P.code = code;
    P.status = 'loading';
    P.busy = decrypt(f, code).then(function (data) {
      P.busy = null;
      if (!data) { P.status = 'denied'; return false; }
      install(data);
      P.status = 'ready';
      return true;
    }, function () { P.busy = null; P.status = 'error'; return false; });
    return P.busy.then(function (ok) { ui.refresh(); return ok; });
  };

  /* ---------- the student's choice of topics (this device) ---------- */

  const openUnits = {}; // units opened by hand stay open while the list is re-drawn
  doc.addEventListener('toggle', function (e) {
    const d = e.target;
    if (d && d.classList && d.classList.contains('unit-set')) openUnits[d.dataset.unit] = d.open;
  }, true);

  function chosen() { const t = SQ.storage.getMeta('pp-topics'); return Array.isArray(t) ? t : []; }
  function setChosen(t) { SQ.storage.setMeta('pp-topics', t); }
  P.chosen = chosen;

  function inScope(q) { return BQ.inScope(q, ui.kid()); }
  /** Parts for the chosen topics (all parts if none is chosen). */
  function pool() {
    const t = chosen();
    return P.qs.filter(function (q) { return inScope(q) && (!t.length || t.indexOf(q.sub) !== -1); });
  }
  P.pool = pool;

  /* ---------- pieces used by the question screens ---------- */

  function br(t) { return esc(t).replace(/\n/g, '<br>'); }
  function blocksHtml(blocks) {
    return (blocks || []).map(function (l) {
      if (l.indexOf('<table') === 0) return '<div class="table-wrap q-table">' + l + '</div>';
      if (/^\[Figure/.test(l)) return '<p class="figure-note">' + esc(l) + '</p>';
      if (l.indexOf('## ') === 0) return '<h3 class="case-h">' + esc(l.slice(3)) + '</h3>';
      const m = /^\[(\d+)\]\s*/.exec(l);
      return '<p>' + (m ? '<span class="ln">' + m[1] + '</span>' + br(l.slice(m[0].length)) : br(l)) + '</p>';
    }).join('');
  }

  /** Case study / resources above a past-paper question. */
  ui.ppContext = function (q) {
    const p = q.paperRef;
    if (!p) return '';
    let h = '';
    if (p.case) {
      h += '<details class="case-box"' + (p.paper === 3 ? ' open' : '') + '><summary>' + (p.paper === 3 ? 'Resources' : 'Case study') + ': ' + esc(p.case.title || paperName(p)) + '</summary>' +
        '<div class="case-text">' + blocksHtml(p.case.blocks) + '</div></details>';
    }
    if (q.figure) h += '<p class="notice small">' + esc(q.figure) + '</p>';
    if (q.needsPdf) h += '<p class="notice warn-note small">This part needs a chart or diagram from the printed paper. Draw it on paper; here write what you would show and the key figures.</p>';
    if (q.choice) h += '<p class="muted small">' + esc(q.choice) + '</p>';
    return h;
  };

  /** Question body: the stimulus (Paper 2) set apart from the question itself. */
  ui.ppQuestion = function (q) {
    return (q.stem.length ? '<div class="stem">' + blocksHtml(q.stem) + '</div>' : '') +
      ui.qHtml({ q: q.qq }) + (q.any ? '<p class="muted small">Markscheme: ' + esc(q.any) + '.</p>' : '');
  };

  /* ---------- screens ---------- */

  function gate() {
    if (P.status === 'ready') return '';
    if (P.status === 'none') return '<p class="notice">No past papers in this version of the site.</p>';
    if (P.status === 'locked') return '<p class="notice warn-note">Past papers open only on a device connected to your family. Ask your parent to connect this device: <b>For parents → Devices</b>.</p>';
    if (P.status === 'denied') return '<p class="notice warn-note">This family can’t open the past papers yet. Ask your parent to turn them on.</p>';
    if (P.status === 'error') return '<p class="notice warn-note">This browser can’t open the past papers. Try an up-to-date Chrome or Safari.</p>';
    return '<section class="loading"><span class="spinner" aria-hidden="true"></span><p>Opening the past papers…</p></section>';
  }

  function counts() {
    const n = {};
    P.qs.forEach(function (q) { if (inScope(q)) n[q.sub] = (n[q.sub] || 0) + 1; });
    return n;
  }

  function qRow(q, st, from) {
    const s = st[q.n];
    return '<li class="level-row"><div class="level-info"><span class="level-name"><span class="level-no">' + esc(q.label) + '</span> ' + esc(q.ct) + ' · ' + ui.plural(q.marks, 'mark', 'marks') +
      (from === 'paper' ? '' : ' <span class="chip">' + esc(q.sub === 'other' ? 'mixed' : q.sub) + '</span>') + '</span>' +
      '<span class="level-acc">' + esc(ui.shortQ({ q: q.qq }, 140)) + '</span><span class="q-status">' + ui.statusPills(s) + '</span></div>' +
      '<div class="row-btns">' +
      (s.pending ? '' : '<button class="btn small" data-act="pp-write" data-n="' + q.n + '">' + (s.attempts.length ? 'Try again' : 'Answer') + '</button>') +
      (s.last ? '<button class="btn small ghost" data-act="review" data-id="' + esc(s.last.id) + '">Feedback</button>' : '') +
      '</div></li>';
  }

  screens.papers = function (args) {
    const tab = args.tab || SQ.storage.getMeta('pp-tab') || 'topics';
    if (P.status === 'idle' || (P.status === 'locked' && SQ.sync.family)) P.unlock();
    let h = '<button class="back" data-act="home">' + ICON.back + 'Home</button>' +
      '<section class="topic-head"><p class="eyebrow">Real IB exams · May 2024 – Nov 2025</p><h1>Past papers</h1>' +
      '<p class="muted">Questions from the real papers, marked against the official markscheme. Pick the topics you are doing in class.</p></section>';
    const g = gate();
    if (g) return ui.set(h + g);
    const st = BQ.questionStatus(ui.kid(), P.qs);
    h += '<div class="tabs" role="tablist">' +
      '<button class="tab' + (tab === 'topics' ? ' on' : '') + '" role="tab" aria-selected="' + (tab === 'topics') + '" data-act="pp-tab" data-tab="topics">By topic</button>' +
      '<button class="tab' + (tab === 'exams' ? ' on' : '') + '" role="tab" aria-selected="' + (tab === 'exams') + '" data-act="pp-tab" data-tab="exams">Whole papers</button></div>';
    if (tab === 'exams') {
      h += '<section class="levels">' + P.papers.map(function (p) {
        const qs = p.questions.filter(inScope);
        const done = qs.filter(function (q) { return st[q.n].last; }).length;
        const pend = qs.filter(function (q) { return st[q.n].pending; }).length;
        let got = 0, max = 0;
        qs.forEach(function (q) { const l = st[q.n].last; if (l) { got += l.mark.score; max += l.mark.max; } });
        return '<button class="topic-card paper-card" data-act="pp-paper" data-id="' + esc(p.id) + '"><span class="t-sub">' + esc(p.level) + ' · ' + p.minutes + ' min · ' + p.marks + ' marks</span>' +
          '<span class="t-title">' + esc(paperName(p)) + '</span>' +
          '<span class="t-meta">' + done + ' of ' + qs.length + ' parts answered' + (pend ? ' · ' + pend + ' waiting' : '') + '</span>' +
          (max ? ui.meter(got / max) : '') + '</button>';
      }).join('') + '</section>';
      return ui.set(h);
    }
    const n = counts(), t = chosen();
    h += '<section class="pp-topics"><h2>Your topics</h2><p class="muted small">Open a unit and tick what you are studying now. Nothing ticked = all topics.</p>' +
      BQ.UNITS.map(function (u) {
        const subs = u.subs.filter(function (s) { return n[s.id]; });
        if (!subs.length) return '';
        const total = subs.reduce(function (a, s) { return a + n[s.id]; }, 0);
        const ticked = subs.filter(function (s) { return t.indexOf(s.id) !== -1; }).length;
        const isOpen = ticked > 0 || openUnits[u.id];
        return '<details class="unit-set" data-unit="' + esc(u.id) + '"' + (isOpen ? ' open' : '') + '><summary><b>' + (u.id === 'T' ? '' : 'Unit ' + esc(u.id) + ': ') + esc(u.title) + '</b>' +
          ' <span class="muted small">' + ui.plural(total, 'question', 'questions') + (ticked ? ' · ' + ticked + ' ticked' : '') + '</span></summary><div class="chips">' +
          subs.map(function (s) {
            const on = t.indexOf(s.id) !== -1;
            return '<button class="chip-btn' + (on ? ' on' : '') + '" aria-pressed="' + on + '" data-act="pp-topic" data-sub="' + esc(s.id) + '">' +
              (u.id === 'T' ? '' : '<b>' + esc(s.id) + '</b> ') + esc(s.title) + ' <span class="cnt">' + n[s.id] + '</span></button>';
          }).join('') + '</div></details>';
      }).join('') +
      (t.length ? '<p><button class="link" data-act="pp-clear">Clear the choice</button></p>' : '') + '</section>';
    const qs = pool();
    const left = qs.filter(function (q) { return !st[q.n].attempts.length; }).length;
    h += '<div class="actions"><button class="btn primary big" data-act="pp-next">' + ICON.pen + 'Answer a question</button></div>' +
      '<section class="levels"><h2>' + ui.plural(qs.length, 'question', 'questions') + (t.length ? ' on ' + esc(t.join(', ')) : '') +
      ' <span class="muted small">· ' + left + ' not tried</span></h2>' +
      '<ul class="level-list q-list">' + qs.map(function (q) { return qRow(q, st, 'topics'); }).join('') + '</ul></section>';
    ui.set(h);
  };

  screens.paper = function (args) {
    const p = P.byId[args.id];
    if (!p) return ui.show('papers', {});
    const st = BQ.questionStatus(ui.kid(), P.qs);
    let h = '<button class="back" data-act="papers" data-tab="exams">' + ICON.back + 'Past papers</button>' +
      '<section class="topic-head"><p class="eyebrow">' + esc(p.level) + ' · ' + p.minutes + ' minutes · ' + p.marks + ' marks</p><h1>' + esc(paperName(p)) + '</h1>' +
      (p.instructions.length ? '<ul class="plain-list small">' + p.instructions.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '') + '</section>';
    if (p.prerelease.length) h += '<details class="case-box"><summary>Pre-released statement</summary><div class="case-text">' + blocksHtml(p.prerelease) + '</div></details>';
    if (p.case) h += '<details class="case-box"><summary>' + (p.paper === 3 ? 'Resources' : 'Case study') + ': ' + esc(p.case.title || '') + '</summary><div class="case-text">' + blocksHtml(p.case.blocks) + '</div></details>';
    let sec = null;
    h += '<section class="levels"><ul class="level-list q-list">' + p.questions.filter(inScope).map(function (q) {
      let head = '';
      if (q.section && q.section !== sec) { sec = q.section; head = '<li class="sec-row"><h2>Section ' + esc(sec) + '</h2></li>'; }
      return head + qRow(q, st, 'paper');
    }).join('') + '</ul></section>';
    ui.set(h);
  };

  /* ---------- actions ---------- */

  actions.papers = function (el) { app.session = null; ui.show('papers', { tab: el && el.dataset.tab }); };
  actions['pp-tab'] = function (el) { SQ.storage.setMeta('pp-tab', el.dataset.tab); ui.show('papers', { tab: el.dataset.tab }); };
  actions['pp-paper'] = function (el) { ui.show('paper', { id: el.dataset.id }); };
  actions['pp-topic'] = function (el) {
    const t = chosen(), s = el.dataset.sub, i = t.indexOf(s);
    if (i === -1) t.push(s); else t.splice(i, 1);
    t.sort();
    setChosen(t);
    const y = root.scrollY;
    screens.papers({ tab: 'topics' });
    try { root.scrollTo(0, y); } catch (e) { /* ignore */ }
  };
  actions['pp-clear'] = function () { setChosen([]); screens.papers({ tab: 'topics' }); };
  actions['pp-write'] = function (el) { ui.show('write', { n: Number(el.dataset.n), pp: true }); };
  /** Next part on the chosen topics: due for review, then not tried, then the oldest. */
  actions['pp-next'] = function (el) {
    if (P.status !== 'ready') return ui.show('papers', {});
    const skip = Number(el && el.dataset.skip) || null;
    let n = BQ.nextQuestion(ui.kid(), pool(), { skip: skip });
    if (!n && skip) n = BQ.nextQuestion(ui.kid(), pool(), {});
    if (!n) { ui.toast('Every question here is waiting for marking'); return; }
    ui.show('write', { n: n, pp: true });
  };

  // Screens that only show data are re-drawn when marks arrive by sync.
  ui.passive.push('papers', 'paper');
})(typeof window !== 'undefined' ? window : globalThis);
