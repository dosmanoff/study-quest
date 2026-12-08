// Business Quest: quick-check items and generators, number parser, spaced
// repetition, pending answers left out of statistics, merging and the
// Firestore size limit.
//   node tests/business.test.mjs
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(root, 'business', 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1].replace(/^\.\.\//, ''))
  .filter((f) => !f.includes('/ui/') && !f.endsWith('main.js'));

export function loadBusiness() {
  const ctx = vm.createContext({ console, Math, Date, JSON });
  ctx.globalThis = ctx;
  ctx.window = ctx;
  for (const f of files) vm.runInContext(readFileSync(join(root, f), 'utf8'), ctx, { filename: f });
  return ctx;
}

const ctx = loadBusiness();
const { SQ, BQ, QUICK, BQ_QUESTIONS: QS } = ctx;
const DAY = 864e5;
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
// values from the vm come from another realm: compare them as plain JSON
const plain = (x) => (x === undefined || typeof x === 'number' ? x : JSON.parse(JSON.stringify(x)));
const eq = (a, b, msg) => { assert.deepStrictEqual(plain(a), plain(b), msg); checks++; };

/* ---------- the bank and the quick items ---------- */
const u1 = QS.filter((q) => q.n < 200);
eq(u1.length, 123, '123 Unit 1 questions');
eq(u1.reduce((s, q) => s + q.marks, 0), 521, '521 marks');
for (const u of ['2', '3', '4', '5']) {
  const qs = QS.filter((q) => q.sub[0] === u);
  if (!qs.length) continue; // units are added one by one
  ok(qs.every((q) => q.n > +u * 100 && q.n < +u * 100 + 100), 'Unit ' + u + ' numbered ' + u + '01–' + u + '99');
  for (const s of BQ.SUBS.filter((x) => x.unit === u)) ok(qs.filter((q) => q.sub === s.id).length >= 8, 'at least 8 questions on ' + s.id);
  ok(qs.filter((q) => q.marks === 10).length >= 4, 'Unit ' + u + ': ten-mark questions');
  ok(qs.every((q) => BQ.CT[q.ct]), 'Unit ' + u + ': known command terms');
  ok(qs.every((q) => !BQ.TOPICS[q.sub].hl || q.hl), 'Unit ' + u + ': HL-only subtopics are HL');
}
ok(new Set(QS.map((q) => q.n)).size === QS.length, 'numbers unique');
ok(QS.every((q) => !('ms' in q) && !('pts' in q) && !('notes' in q)), 'no markscheme in the site');
ok(QS.every((q) => BQ.CT[q.ct]), 'every command term is known');
eq(QS.filter((q) => q.hl && q.n < 200).map((q) => q.n), [86, 87, 122], 'HL questions in Unit 1');
ok(QS.filter((q) => BQ.hasCase(q)).length >= 5, 'cases are detected');
ok(BQ.questionText(QS.find((q) => q.n === 113)).includes('B | Ready-to-drink iced teas sold in its own shops | €1.5m | +30%'), 'tables become text rows');
ok(!BQ.hasCase(QS.find((q) => q.n === 101)) && BQ.hasCase(QS.find((q) => q.n === 103)) && BQ.hasCase(QS.find((q) => q.n === 114)), 'short exam items: no case vs case');
ok(QS.filter((q) => q.marks === 2 && q.ct === 'State').length >= 10, 'plenty of exam-style State [2] items');

const perUnit = {};
QUICK.items.forEach((it) => { const u = it.sub[0]; perUnit[u] = (perUnit[u] || 0) + 1; });
eq(perUnit['1'], 85, '85 Unit 1 quick items');
for (const u of ['2', '3', '4', '5']) ok(perUnit[u] >= 80, 'Unit ' + u + ' quick items: ' + perUnit[u]);
for (const s of BQ.SUBS.filter((x) => x.unit !== '1')) ok(QUICK.items.filter((it) => it.sub === s.id).length >= 10, 'at least 10 items on ' + s.id);
ok(QUICK.items.filter((it) => it.sub[0] !== '1').every((it) => (!BQ.TOPICS[it.sub].hl || it.hl)), 'items on HL-only subtopics are HL');
ok(!QUICK.items.some((it) => it.sub[0] === '1' && /fixed or variable|dividend per share|average cost per unit/i.test(it.q)), 'no Unit 3 cost or dividend items in Unit 1');
const ids = new Set();
for (const it of QUICK.items) {
  ok(!ids.has(it.id), 'unique id ' + it.id); ids.add(it.id);
  ok(BQ.SUBS.some((s) => s.id === it.sub), it.id + ' has a known subtopic');
  ok(!it.fam || QUICK.items.filter((x) => x.fam === it.fam).length <= 6, it.id + ': classification set of at most 6');
  ok(Array.isArray(it.opts) && it.opts.length >= 2, it.id + ' has options');
  ok(Number.isInteger(it.a) && it.a >= 0 && it.a < it.opts.length, `${it.id}: answer ${it.a} within ${it.opts.length} options`);
  ok(typeof it.why === 'string' && it.why.length > 5, it.id + ' explains');
}
for (const g of QUICK.gens) {
  ok(BQ.SUBS.some((s) => s.id === g.sub), g.id + ' has a subtopic');
  for (let i = 0; i < 1000; i++) {
    const m = g.make();
    if (!(typeof m.a === 'number' && Number.isFinite(m.a))) assert.fail(`${g.id} gave ${m.a} for: ${m.q}`);
    if (/NaN|undefined|Infinity/.test(m.q + m.steps.join(' '))) assert.fail(`${g.id} text: ${m.q} / ${m.steps}`);
    // the answer is the last number printed in bold in the working, to the cent
    const bold = /<b>([^<]+)<\/b>/.exec(m.steps.filter((x) => x.includes('<b>')).pop())[1];
    const shown = BQ.parseNumber(bold.replace(/\s*[a-z][a-z ()]*$/i, ''));
    if (!BQ.numberOk(shown, m.a)) assert.fail(`${g.id}: working shows ${bold}, answer ${m.a}`);
    if (!['$', '%', '', 'times', 'days', 'years', 'units', 'months', 'hours'].includes(m.unit == null ? '$' : m.unit)) assert.fail(`${g.id}: unit ${m.unit}`);
    if (m.unit === '%' && !/%$/.test(bold.trim())) assert.fail(`${g.id}: % answer shown as ${bold}`);
  }
  checks++;
}

/* ---------- number parser ---------- */
const P = BQ.parseNumber;
eq(P('1234'), 1234); eq(P('$1,234.50'), 1234.5); eq(P(' 12 345 '), 12345); eq(P('−86,000'), -86000);
eq(P('-$5'), -5); eq(P('$-5'), -5); eq(P('–3.5'), -3.5); eq(P('.5'), 0.5); eq(P('+7'), 7); eq(P('2.'), 2);
eq(P('12.5%'), 12.5); eq(P('12.5 %'), 12.5);
for (const bad of ['', 'abc', '1,23', '12a', '$', '%', '1.2.3', '--4', '5%%']) ok(Number.isNaN(P(bad)), 'rejects ' + bad);
ok(BQ.numberOk('2.505', 2.5), 'within 0.006'); ok(BQ.numberOk('2.506', 2.5), 'edge 0.006');
ok(!BQ.numberOk('2.507', 2.5), 'outside 0.006'); ok(!BQ.numberOk('x', 2.5), 'not a number');
ok(BQ.numberOk('12.5', 12.47, '%') && BQ.numberOk('12.5%', 12.47, '%'), 'percent rounded to 1 dp');
ok(!BQ.numberOk('12.4', 12.47, '%') && !BQ.numberOk('12', 12.47, '%'), 'wrong rounding rejected');
ok(!BQ.numberOk('1250.5', 1250.47, '$'), 'money: to the cent');
ok(BQ.numberOk('3.8', 3.75, 'years') && BQ.numberOk('1.5', 1.53, 'times'), 'years / ratios to 1 dp');

/* ---------- word ranges ---------- */
const q = (n) => QS.find((x) => x.n === n);
eq(BQ.wordRange({ marks: 2, ao: 1 }), [20, 60]);
eq(BQ.wordRange({ marks: 4, ao: 2 }), [50, 120]);
eq(BQ.wordRange({ marks: 4, ao: 3 }), [120, 240]);
eq(BQ.wordRange({ marks: 10, ao: 3 }), [300, 600]);
eq(BQ.wordRange({ marks: 6, ao: 2 }), [180, 360]);
eq(BQ.wordRange({ marks: 2, ao: 1, ct: 'State' }), [4, 20], 'State two features: a line per point');
eq(BQ.wordRange({ marks: 2, ao: 4, ct: 'Calculate' }), [4, 20]);
eq([BQ.wordsPerMark({ ct: 'State' }), BQ.wordsPerMark({ ct: 'Explain' })], [2, 5]);
eq([BQ.wordsPerMark({ ct: 'Classify' }), BQ.wordsPerMark({ ct: 'Identify' })], [2, 2], 'one word per item is a full answer');
eq(BQ.words('  one two\nthree  '), 3);

/* ---------- spaced repetition ---------- */
const mk = (score, max = 10) => ({ status: 'marked', mark: { score, max } });
eq(BQ.reviewDays([mk(4)]), 1, '<50% -> 1 day');
eq(BQ.reviewDays([mk(7)]), 3, '<80% -> 3 days');
eq(BQ.reviewDays([mk(8)]), 7, 'first >=80% -> 7');
eq(BQ.reviewDays([mk(8), mk(9)]), 14, 'second -> 14');
eq(BQ.reviewDays([mk(9), mk(8), mk(10)]), 28, 'third -> 28');
eq(BQ.reviewDays([mk(9), mk(9), mk(9), mk(9)]), 56, 'fourth -> 56');
eq(BQ.reviewDays([mk(9), mk(9), mk(9), mk(9), mk(10)]), 60, 'capped at 60');
eq(BQ.reviewDays([mk(9), mk(9), mk(3), mk(9)]), 7, 'run restarts after a weak result');
eq(BQ.reviewDays([mk(9), mk(9), mk(6)]), 3, 'latest result decides');

/* ---------- a student with history ---------- */
const NOW = Date.UTC(2026, 10, 13, 12);
function child() { return SQ.storage.blankChild('Yaroslav'); }
let seq = 0;
function attempt(n, ts, score, opts = {}) {
  const qq = q(n);
  const a = { id: 'a' + (++seq), n, ts, text: opts.text || 'Answer text '.repeat(10), words: 20, secs: 300, attempt: opts.attempt || 1,
    status: score == null ? 'pending' : 'marked', tries: 0, lease: 0, updatedAt: ts };
  a.mark = score == null ? null : { score, max: qq.marks, band: null, points: [], command_term: { met: true, comment: '' },
    application: { needed: false, met: true, comment: '' }, strengths: [], improve: [], better_sentence: '', flags: [], model: 'test', at: ts + 60000 };
  return a;
}

const c = child();
c.attempts.push(attempt(1, NOW - 10 * DAY, 2));          // 2/2, due in 7 days -> overdue
c.attempts.push(attempt(2, NOW - 5 * DAY, 1));           // 1/4 -> 1 day -> overdue, worst
c.attempts.push(attempt(3, NOW - 2 * DAY, 3));           // 3/4 -> 3 days -> not due yet
c.attempts.push(attempt(4, NOW - 1 * DAY, null));        // pending
c.attempts.push(attempt(5, NOW - 3 * DAY, 4));           // 4/4 -> 7 days -> not due
c.attempts.push(attempt(5, NOW - 1 * DAY, null, { attempt: 2 })); // resubmitted, pending

const st = BQ.questionStatus(c, QS, NOW);
ok(st[4].pending && !st[4].last && !st[4].isDue, 'pending only: no score, not due');
ok(st[5].pending && st[5].last.mark.score === 4 && !st[5].isDue, 'pending resubmission: the marked one is still the last, but not due');
eq(BQ.dueList(c, QS, null, NOW).map((s) => s.n), [2, 1], 'due: worst first');
eq(BQ.nextQuestion(c, QS, { now: NOW }), 2, 'next question: the worst overdue review');
eq(BQ.nextQuestion(c, QS, { now: NOW, skip: 2 }), 1, 'Different question skips it');
const subs11 = BQ.nextQuestion(c, QS, { now: NOW, subs: ['1.2'], rand: () => 0 });
eq(q(subs11).sub, '1.2', 'subtopic filter');
for (let i = 0; i < 300; i++) {
  const n = BQ.nextQuestion(c, QS, { now: NOW, skip: 2, rand: Math.random });
  ok(n !== 4 && n !== 5, 'a pending question is never offered');
}
// with nothing due and nothing new, the least recently practised comes first
const c2 = child();
QS.forEach((x, i) => c2.attempts.push(attempt(x.n, NOW - DAY + i * 1000, x.marks))); // all full marks, recent
eq(BQ.nextQuestion(c2, QS, { now: NOW }), 1, 'oldest practised next');
c2.settings.hl = false;
ok(BQ.stats(c2, QS, NOW).total === QS.filter((q) => !q.hl).length, 'HL off: SL questions in scope');

/* ---------- statistics leave pending answers out ---------- */
const s = BQ.stats(c, QS, NOW);
eq(s.practised, 4, 'practised = questions with a marked answer');
eq(s.pending.length, 2, 'two answers waiting');
eq(Math.round(s.average * 1000), Math.round(((2 + 1 + 3 + 4) / (2 + 4 + 4 + 4)) * 1000), 'average over latest marked only');
eq(s.needsWork.map((x) => x.n), [2], 'needs work: below 75%');
const def = s.byCt.find((x) => x.ct === 'Define');
ok(def && def.n === 1, 'by command term');
ok(s.byAo.every((x) => x.n > 0), 'by AO');
const sub11 = s.bySub.find((x) => x.id === '1.1');
eq([sub11.done, sub11.pend], [4, 2], 'subtopic counts');
// marking the pending answers changes the numbers, before that nothing moves
const before = JSON.stringify([s.average, s.practised, s.needsWork.map((x) => x.n)]);
c.attempts.push(attempt(6, NOW - 1000, null));
const s2 = BQ.stats(c, QS, NOW);
eq(JSON.stringify([s2.average, s2.practised, s2.needsWork.map((x) => x.n)]), before, 'a new pending answer changes nothing');

/* ---------- quick check ---------- */
const kid = child();
for (let i = 0; i < 200; i++) {
  const set = BQ.makeQuick(kid, QUICK, {});
  eq(set.length, 10, 'ten tasks');
  const nums = set.filter((t) => t.kind === 'num').length;
  const nG = QUICK.gens.length;
  ok(nums === Math.min(3, Math.round(nG / 2)), nums + ' calculations from ' + nG + ' generators');
  const fams = {};
  set.forEach((t) => { if (t.fam) fams[t.fam] = (fams[t.fam] || 0) + 1; });
  ok(Object.values(fams).every((n) => n <= 2), 'at most 2 from one classification set');
  ok(new Set(set.filter((t) => t.kind !== 'num').map((t) => t.id)).size === set.filter((t) => t.kind !== 'num').length, 'no repeats');
}
kid.settings.hl = false;
for (let i = 0; i < 200; i++) ok(!BQ.makeQuick(kid, QUICK, {}).some((t) => t.id === 'g-ev'), 'no HL generator with HL off');
kid.settings.hl = true;
// mistakes come back first, at most three
kid.quick.push({ id: 'q1', ts: NOW - 2 * DAY, items: ['m1', 'm2', 'm3', 'm4', 'c10a'].map((k) => ({ k, ok: false })) });
kid.quick.push({ id: 'q2', ts: NOW - DAY, items: [{ k: 'm1', ok: true }] }); // m1 put right since
eq(BQ.quickMissed(kid, QUICK.items).sort(), ['c10a', 'm2', 'm3', 'm4'], 'last answer per item decides');
for (let i = 0; i < 100; i++) {
  const set = BQ.makeQuick(kid, QUICK, {});
  const retry = set.filter((t) => t.retry);
  eq(retry.length, 3, 'three missed items');
  ok(set.slice(0, 3).every((t) => t.retry), 'missed items come first');
  ok(retry.every((t) => ['c10a', 'm2', 'm3', 'm4'].includes(t.id)), 'the right ones');
}
for (let i = 0; i < 50; i++) {
  const set = BQ.makeQuick(child(), QUICK, { subs: ['2.1', '2.2'] });
  ok(set.length === 10 && set.every((t) => t.sub === '2.1' || t.sub === '2.2'), 'topics 2.1 + 2.2 only');
}
const hlOff = child(); hlOff.settings.hl = false;
for (let i = 0; i < 50; i++) ok(BQ.makeQuick(hlOff, QUICK, { subs: ['2.4', '2.5'] }).every((t) => t.sub === '2.4' && !t.hl), 'SL: no HL-only 2.5, no HL items');
const only16 = BQ.makeQuick(child(), QUICK, { subs: ['1.6'] });
ok(only16.length === 8 && only16.every((t) => t.sub === '1.6'), 'subtopic quick check uses what there is');

/* ---------- merging ---------- */
const famA = SQ.storage.blank();
famA.family.pinHash = SQ.hashPin('1234');
const y = child();
y.attempts.push(attempt(7, NOW - 5000, null));
famA.children.push(y);
const famB = JSON.parse(JSON.stringify(famA));
// the marker marks it in copy B; meanwhile copy A writes a new answer and a quick check
const yB = famB.children[0];
Object.assign(yB.attempts[0], { status: 'marked', mark: attempt(7, NOW, 3).mark, updatedAt: NOW });
yB.reveal['7'] = { ms: 'Model answer', notes: [], at: NOW };
yB.marker = { day: '2026-11-13', calls: 1, lastRun: NOW, lastError: '', updatedAt: NOW };
y.attempts.push(attempt(8, NOW - 1000, null));
y.attempts[0].updatedAt = NOW + 5000; // a newer but still pending copy must not win
y.quick.push({ id: 'qq', ts: NOW, items: [] });
const m1 = SQ.storage.merge(famA, famB), m2 = SQ.storage.merge(famB, famA);
eq(JSON.stringify(m1), JSON.stringify(m2), 'merge is symmetric');
const mc = m1.children[0];
eq(mc.attempts.map((a) => [a.n, a.status]), [[7, 'marked'], [8, 'pending']], 'marked beats pending; new answer kept');
eq(mc.reveal['7'].ms, 'Model answer', 'model answer kept');
eq(mc.quick.length, 1, 'quick sets joined');
eq(mc.marker.calls, 1, 'marker counters kept');
ok(!('rewards' in mc) && !('dailyLimit' in mc.settings) && !('setsRequired' in mc.settings) && !('onMistake' in mc.settings) && !('rewardMinutes' in mc.settings), 'no game-time fields');
eq(SQ.storage.merge(m1, m1), m1, 'merging with itself changes nothing');
// a reset on any device drops older work everywhere
const famR = JSON.parse(JSON.stringify(m1));
famR.children[0].resetAt = NOW + 10;
famR.children[0].attempts = []; famR.children[0].reveal = {};
const mr = SQ.storage.merge(m1, famR).children[0];
eq([mr.attempts.length, mr.quick.length, Object.keys(mr.reveal).length], [0, 0, 0], 'reset wins');

/* ---------- size limit for one Firestore document ---------- */
const big = child();
const long = 'x'.repeat(3000);
QS.forEach((x) => { for (let k = 0; k < 4; k++) big.attempts.push(attempt(x.n, NOW - (40 - k) * DAY + x.n, k % x.marks, { text: long, attempt: k + 1 })); });
big.attempts.push(attempt(1, NOW, null, { text: long, attempt: 5 }));
const fam = SQ.storage.blank(); fam.children.push(big);
const merged = SQ.storage.merge(fam, fam);
const size = JSON.stringify(merged).length;
ok(size < 800000, 'whole state fits in one Firestore document: ' + size);
const mb = merged.children[0];
ok(mb.attempts.length >= QS.length + 1, 'latest and best of every question kept, ' + mb.attempts.length + ' of ' + (QS.length * 4 + 1) + ' attempts');
ok(mb.attempts.some((a) => a.slim) && mb.attempts.filter((a) => a.slim).every((a) => a.text === '' && a.mark && Number.isFinite(a.mark.score)), 'slimmed attempts keep their score');
const stB = BQ.questionStatus(mb, QS, NOW);
ok(QS.every((x) => stB[x.n].last && Number.isFinite(stB[x.n].last.mark.score)), 'every question keeps its latest mark');
const recent = mb.attempts.filter((a) => a.status !== 'pending').sort((a, b) => b.ts - a.ts).slice(0, 40);
ok(recent.every((a) => !a.slim && a.text === long), 'the 40 most recent marked answers keep their text and feedback');
const rv = child();
for (let n = 1; n <= 600; n++) rv.reveal[String(n)] = { ms: 'm'.repeat(800), notes: [], at: NOW - (700 - n) * 60000 };
const famV = SQ.storage.blank(); famV.children.push(rv);
const rvm = SQ.storage.merge(famV, famV).children[0];
ok(JSON.stringify(rvm.reveal).length <= BQ.limits.REVEAL_BUDGET && rvm.reveal['600'] && !rvm.reveal['1'], 'model answers capped, the newest kept');
const fewQ = child();
QS.slice(0, 60).forEach((x) => { for (let k = 0; k < 4; k++) fewQ.attempts.push(attempt(x.n, NOW - (40 - k) * DAY + x.n, k % x.marks, { text: long, attempt: k + 1 })); });
const famF = SQ.storage.blank(); famF.children.push(fewQ);
const stF = BQ.questionStatus(SQ.storage.merge(famF, famF).children[0], QS, NOW);
ok(QS.slice(0, 60).every((x) => !stF[x.n].last.slim && !stF[x.n].best.slim), '60 questions: latest and best answers all keep their text');
ok(stB[1].pending && stB[1].pending.text === long, 'pending answers are never slimmed');
eq(JSON.stringify(SQ.storage.merge(merged, fam)), JSON.stringify(merged), 'devices agree after slimming');

console.log(`\nOK: Business Quest logic, ${checks} checks (items, 6000 generated calculations, parser, schedule, stats, merge, size).`);
