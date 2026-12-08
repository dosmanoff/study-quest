// Business Quest past papers: encryption by family code, the marker bank, the
// prompt for case-study and 17-mark questions, and the "Past papers" screens in
// a browser (topics 2.1 + 2.2, answer, marking, feedback, locked device).
// Uses made-up papers, so it runs without the real (gitignored) papers.json.
//   node build.mjs && node tests/business-papers.test.mjs [screenshotDir]
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { startFirestore, startClaude, markJson } from './helpers/mocks.mjs';
import { drain, loadConfig, buildPrompt, cleanMark, listPending, firestore, blobDocId, familyDocId, parseImage } from '../marker/lib.mjs';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { merge, validate, siteFile, openSite, sitePart, bankQuestions, badHtml, normCode } from '../tools/papers.mjs';
import { testBank } from './helpers/bank.mjs';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shots = process.argv[2] || join(root, 'dist', 'screens-papers');
mkdirSync(shots, { recursive: true });
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); checks++; };
const step = (m) => console.log('•', m);

/* ---------- made-up papers ---------- */
const MS = 'SECRET-MARKSCHEME-TEXT';
const part = (num, ct, marks, topic, extra = {}) => ({ num, section: '', choice: '', stem: [], q: [`${ct} the point in ${num} (made-up question).`], marks, ct, topic, ms: `${MS} ${num}`, pts: ['point one', 'point two'], any: null, notes: [`note ${num}`], figure: '', needsPdf: false, ...extra });
const session = { session: 'May 2024', papers: [
  { id: '2024-05-P1-TZ1', session: 'May 2024', paper: 1, tz: 'TZ1', level: 'HL/SL', minutes: 90, marks: 30, instructions: ['Answer all questions.'], prerelease: ['Pre-released statement text.'],
    case: { title: 'Made-up Ltd', blocks: ['[1] Made-up Ltd makes sails in Valencia.', '<table class="qt"><thead><tr><th>Year</th><th>Sales</th></tr></thead><tbody><tr><td>2023</td><td>$4m</td></tr></tbody></table>', '[Figure 1: sales rising. Data: 2022 $3m, 2023 $4m]'] },
    questions: [part('1(a)', 'Define', 2, '2.1'), part('1(b)', 'Explain', 4, '2.2 Organizational structure'), part('2', 'Discuss', 10, '1.5'), part('3', 'Calculate', 2, 'toolkit: decision tree')] },
  { id: '2024-05-P2-TZ1', session: 'May 2024', paper: 2, tz: 'TZ1', level: 'HL', minutes: 105, marks: 50, instructions: [], prerelease: [], case: { title: '', blocks: [] },
    questions: [part('1(a)', 'Comment', 4, '3.5', { stem: ['Short case for question 1: sales < costs & more.'] }), part('1(b)', 'Outline', 2, '2.1'),
      part('2', 'Construct', 4, '5.5', { q: ['Construct a fully labelled break-even chart, to scale, for Made-up Ltd.'], stem: ['Fixed costs $40 000, price $20, variable cost $12.'] })] },
  { id: '2024-05-P3', session: 'May 2024', paper: 3, tz: '', level: 'HL', minutes: 75, marks: 25, instructions: [], prerelease: [], case: { title: 'A social enterprise', blocks: ['Resource 1 text.'] },
    questions: [part('3', 'Recommend', 17, 'synoptic: 2.4 and 4.2', { notes: ['Criterion A: knowledge 0–2', 'Criterion B: application 0–2'] })] },
] };

step('import keeps question numbers stable');
let papers = merge([], [JSON.parse(JSON.stringify(session))]);
validate(papers);
const ns = papers.flatMap((p) => p.questions.map((q) => q.n));
eq(ns.length, 8, 'eight parts');
ok(ns.every((n) => n >= 1001) && new Set(ns).size === 8, 'n from 1001, unique');
const again = JSON.parse(JSON.stringify(session));
again.papers[0].questions.splice(1, 0, part('1(a)(ii)', 'State', 2, '2.1'));
const p2 = merge(papers, [again]);
const nOf = (ps, id, num) => ps.find((p) => p.id === id).questions.find((q) => q.num === num).n;
eq(nOf(p2, '2024-05-P1-TZ1', '1(b)'), nOf(papers, '2024-05-P1-TZ1', '1(b)'), 're-import keeps n of an existing part');
ok(nOf(p2, '2024-05-P1-TZ1', '1(a)(ii)') > Math.max(...ns), 'a new part gets a new n');

step('only plain table markup');
eq(badHtml('<table class="qt"><tr><td colspan="2">x</td></tr></table>'), '');
ok(badHtml('<table class="qt"><tr><td onclick="x()">x</td></tr></table>'), 'attributes refused');
ok(badHtml('<table><script>alert(1)</script></table>'), 'script refused');
ok(badHtml('text <img src=x>'), 'HTML outside tables refused');
eq(badHtml('profit < 0 and > 5'), '');
const bad = JSON.parse(JSON.stringify(papers));
bad[0].case.blocks.push('<table><tr><td><a href="x">x</a></td></tr></table>');
assert.throws(() => validate(bad), /tag/);
checks++;

step('encrypted for the family: right code opens, others do not, no markscheme');
const CODE_A = 'K7P2-9XQM-4HDT', CODE_B = 'ABCD-EFGH-JKMN';
const file = siteFile(papers, [CODE_A, CODE_B]);
ok(!file.includes('made-up question') && !file.includes(MS) && !file.includes('Made-up Ltd'), 'no plain text in the site file');
const opened = openSite(file, 'k7p2 9xqm 4hdt');
ok(opened && opened.papers.length === 3, 'code A opens (any spelling)');
ok(openSite(file, CODE_B), 'code B opens');
eq(openSite(file, 'ZZZZ-ZZZZ-ZZZZ'), null, 'another code does not');
const siteText = JSON.stringify(opened);
ok(!siteText.includes(MS) && !siteText.includes('point one') && !siteText.includes('note 1'), 'no markscheme, points or notes in what the site gets');
eq(JSON.stringify(opened), JSON.stringify(sitePart(papers)));
eq(normCode('k7p2-9xqm-4hdt'), CODE_A);
assert.throws(() => siteFile(papers, []), /No family codes/);
checks++;

step('marker bank: topics, case, application');
const bq = bankQuestions(papers);
const by = (num, paper) => bq.find((q) => q.num === num && q.paper === paper);
const d = by('1(a)', '2024-05-P1-TZ1'), e = by('1(b)', '2024-05-P1-TZ1'), calc = by('3', '2024-05-P1-TZ1'), c17 = by('3', '2024-05-P3'), cm = by('1(a)', '2024-05-P2-TZ1');
eq([d.sub, e.sub, calc.sub, c17.sub, cm.sub], ['2.1', '2.2', 'toolkit', 'other', '3.5']);
eq([d.case, e.case, calc.case, c17.case], [false, true, false, true], 'Define / Calculate need no application');
eq([d.ao, e.ao, cm.ao, c17.ao], [1, 2, 2, 3]);
ok(e.ctx.includes('Made-up Ltd makes sails') && e.ctx.includes('2023 | $4m'), 'Paper 1 case goes with the question');
eq(cm.ctx, '', 'Paper 2: the stimulus is in the question itself');
eq(cm.q[0], 'Short case for question 1: sales < costs & more.');
eq(c17.hl, true);

step('drawn answers: which questions, prompt, no too-short cap');
const loadBQ = (await import('../marker/lib.mjs')).loadCore().BQ;
const draw = by('2', '2024-05-P2-TZ1');
eq([loadBQ.drawing(draw), loadBQ.drawing(e), loadBQ.drawing(calc)], [true, false, false], 'break-even chart is a drawing');
ok(loadBQ.drawing({ ct: 'Construct', q: ['Using Table 4, construct a fully labelled decision tree.'] }) && loadBQ.drawing({ ct: 'Complete', qq: ['(i) complete and label the critical path diagram'] }));
ok(!loadBQ.drawing({ ct: 'Construct', q: ['Construct a statement of profit or loss for SP.'] }), 'a statement is typed, not drawn');
ok(!loadBQ.drawing({ ct: 'Explain', q: ['(a) Construct a decision tree (describe it in words).', '(c) Explain whether the decision changes.'] }), 'a mixed question stays a written answer');
const pdraw = buildPrompt(draw, '', { photos: 2 });
ok(pdraw.user.includes('DRAWN ANSWER') && pdraw.user.includes('+ 2 photos of the drawing'), 'prompt tells about the photos');
ok(!buildPrompt(draw, 'x').user.includes('DRAWN ANSWER'));
eq(cleanMark({ score: 3 }, draw, '', 'test', { photos: 1 }).score, 3, 'a photo answer is not capped for few words');
eq(cleanMark({ score: 3 }, draw, '', 'test').score, 0, 'without the photo it would be');
eq(parseImage('data:image/jpeg;base64,QUJD'), { mime: 'image/jpeg', data: 'QUJD' });
eq(parseImage('data:text/html;base64,QUJD'), null);

step('prompt and marks');
const pe = buildPrompt(e, 'An answer about Made-up Ltd and its structure.');
ok(pe.user.includes('<case>') && pe.user.includes('Made-up Ltd makes sails') && pe.user.includes('2024-05-P1-TZ1 question 1(b)'), 'prompt has the case and the paper');
ok(pe.user.includes('Application to the case is needed'), 'application needed');
const pd = buildPrompt(d, 'A definition.');
ok(pd.user.includes('CASE: no case is given'), 'Define: no application');
const p17 = buildPrompt(c17, 'x');
ok(p17.user.includes('ASSESSMENT CRITERIA (17-mark question)') && !p17.user.includes('MARKBANDS'), '17 marks: criteria, not markbands');
ok(p17.user.includes('Criterion A: knowledge'), 'criteria from the notes');
const m17 = cleanMark({ score: 14, points: [{ point: 'Criterion A', status: 'hit' }] }, c17, 'word '.repeat(600), 'test');
eq([m17.score, m17.max, m17.band], [14, 17, null], '17-mark question: no 10-mark band');
const m10 = cleanMark({ score: 8 }, by('2', '2024-05-P1-TZ1'), 'word '.repeat(400), 'test');
eq(m10.band, '7–8');

/* ---------- browser ---------- */
const { chromium } = require('playwright');
const { bank: mainBank } = testBank();
const fsMock = await startFirestore('test-project');
const claude = await startClaude(() => ({ text: markJson(3) }));
process.env.ANTHROPIC_BASE_URL = claude.url;
const page0 = readFileSync(join(root, 'dist', 'pages', 'business', 'index.html'), 'utf8');
const ENC_RE = /window\.BQ_PAPERS_ENC = [^\n]*;\n/;
ok(ENC_RE.test(page0), 'the built page carries the encrypted papers');
const base = page0
  .replace("firebase: { projectId: 'study-quest-1b14b' },", `firebase: { projectId: 'test-project', baseUrl: '${fsMock.url}' },`)
  .replace('pollPendingMs: 30000', 'pollPendingMs: 1000');
let html = base;
const web = createServer((req, res) => {
  if (req.url.split('?')[0] === '/business/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(html); }
  res.writeHead(404); res.end();
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const URL = `http://localhost:${web.address().port}/business/`;
const browser = await chromium.launch();
const errors = [];
async function open(label, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 380, height: 820 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, ...opts });
  const page = await ctx.newPage();
  page.on('pageerror', (x) => errors.push(`${label}: ${x.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${label} console: ${m.text()}`); });
  return page;
}
const shot = (page, name) => page.screenshot({ path: join(shots, name + '.png'), fullPage: true });
async function noSideScroll(page, where) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  ok(w <= 380, `${where}: page is ${w}px wide at 380px`);
}

step('set up a family on the phone');
const phone = await open('phone', { colorScheme: 'dark' });
await phone.goto(URL);
await phone.waitForSelector('#setup-form');
await phone.fill('#setup-pin', '2468');
await phone.fill('#setup-pin2', '2468');
await phone.click('#setup-form button[type=submit]');
await phone.waitForSelector('.family-code');
const CODE = (await phone.textContent('.family-code')).trim();
await phone.waitForFunction(() => window.SQ.sync.status === 'ok');

step('papers built for this family open on its device');
html = base.replace(ENC_RE, () => siteFile(papers, [CODE]).split('\n')[1] + '\n');
ok(!html.includes(MS) && !html.includes('made-up question'), 'page has no plain paper text');
await phone.goto(URL);
await phone.waitForSelector('.modes');
await phone.waitForFunction(() => window.BQ.pp.status === 'ready');
await phone.click('.modes [data-act="papers"]');
await phone.waitForSelector('.pp-topics');
const chipSubs = await phone.$$eval('.chip-btn', (b) => b.map((x) => x.dataset.sub));
eq(chipSubs, ['1.5', '2.1', '2.2', '3.5', '5.5', 'toolkit', 'other'], 'only topics that have questions');
eq(await phone.$$eval('.q-list .level-row', (r) => r.length), 8, 'nothing ticked: all parts');
eq(await phone.$$eval('.unit-set[open]', (d) => d.length), 0, 'units start closed');
await phone.click('.unit-set[data-unit="2"] summary');
await phone.click('.chip-btn[data-sub="2.1"]');
await phone.click('.chip-btn[data-sub="2.2"]');
eq(await phone.$$eval('.chip-btn.on', (b) => b.map((x) => x.dataset.sub)), ['2.1', '2.2']);
eq(await phone.$$eval('.unit-set[open]', (d) => d.map((x) => x.dataset.unit)), ['2'], 'the unit with ticked topics stays open');
ok((await phone.textContent('.unit-set[data-unit="2"] summary')).includes('2 ticked'));
eq(await phone.$$eval('.q-list .level-row', (r) => r.length), 3, '2.1 + 2.2: three parts');
eq(await phone.evaluate(() => window.BQ.pp.chosen()), ['2.1', '2.2'], 'choice remembered');
ok(JSON.stringify(await phone.evaluate(() => window.SQ.storage.load())).includes('"topics":["2.1","2.2"]'), 'kept in the child settings (synced)');
await noSideScroll(phone, 'past papers by topic');
await shot(phone, 'p1-topics');
await phone.click('.brand');
await phone.waitForSelector('.topics-card');
const card = await phone.textContent('.topics-card');
ok(card.includes('2.1') && card.includes('2.2'), 'home shows the same topics');
eq(await phone.$$eval('details.unit-grid[open]', (d) => d.map((x) => x.dataset.unit)), ['2'], 'home: only the unit with the chosen topics is open');
await shot(phone, 'p1-home-topics');
await phone.click('.modes [data-act="quick"]');
await phone.waitForSelector('.quiz-label');
ok((await phone.textContent('.quiz-label')).includes('2.1, 2.2'), 'quick check on the chosen topics');
ok(/^2\.[12]$/.test((await phone.textContent('.qtext-card .ask')).replace(/^.*· /, '').trim()), 'a 2.1 / 2.2 task');
await phone.click('[data-act="quick-stop"]');
await phone.waitForSelector('.topics-card');
await phone.click('.modes [data-act="papers"]');
await phone.waitForSelector('.pp-topics');

step('answer a 2.2 part with the case study above it');
const nE = nOf(papers, '2024-05-P1-TZ1', '1(b)');
await phone.click(`[data-act="pp-write"][data-n="${nE}"]`);
await phone.waitForSelector('#ans');
ok(await phone.isVisible('.case-box summary'), 'case study shown');
await phone.click('.case-box summary');
ok((await phone.textContent('.case-text')).includes('Made-up Ltd makes sails'), 'case text decrypted');
ok(await phone.isVisible('.case-text table.qt'), 'case table');
ok((await phone.textContent('.q-meta')).includes('May 24 P1 TZ1 · Q1(b)'), 'paper label');
await noSideScroll(phone, 'past-paper question');
await shot(phone, 'p2-write');
await phone.fill('#ans', 'Made-up Ltd has a tall structure with many layers, so decisions from Valencia take long and communication is slow.');
await phone.click('[data-act="submit"]');
await phone.waitForSelector('.result .stamp.wait');
ok((await phone.textContent('.lead')).includes('May 24 P1 TZ1 · Q1(b)'));
await phone.waitForFunction(() => window.SQ.sync.status === 'ok');
const pend = fsMock.state().children[0].attempts.find((a) => a.n === nE);
ok(pend && pend.status === 'pending', 'answer saved for marking by its n');

step('Paper 2 stimulus is text, not HTML');
await phone.click('[data-act="papers"]');
await phone.click('[data-act="pp-tab"][data-tab="exams"]');
await phone.waitForSelector('.paper-card');
eq(await phone.$$eval('.paper-card .t-title', (t) => t.map((x) => x.textContent)), ['May 2024 · Paper 3', 'May 2024 · Paper 2 TZ1', 'May 2024 · Paper 1 TZ1']);
await shot(phone, 'p3-exams');
await phone.click('.paper-card[data-id="2024-05-P2-TZ1"]');
await phone.waitForSelector('.q-list');
await phone.click(`[data-act="pp-write"][data-n="${nOf(papers, '2024-05-P2-TZ1', '1(a)')}"]`);
await phone.waitForSelector('.stem');
ok((await phone.textContent('.stem')).includes('sales < costs & more.'), 'stimulus escaped');
await phone.click('.back');

step('marking: case in the prompt, mark arrives, feedback under the paper label');
const cfg = { ...loadConfig({}), firestoreBaseUrl: fsMock.url, firebaseProjectId: 'test-project', maxRetries: 0 };
const r = await drain({ codes: [CODE], bank: mainBank.concat(bankQuestions(papers)), cfg, apiKey: 'test-key' });
eq(r.marked, 1, 'marked');
ok(claude.requests.at(-1).body.messages[0].content.includes('Made-up Ltd makes sails'), 'the case went to the marker');
await phone.waitForSelector('.marks-card, .q-status .pill.good, .q-status .pill.warn, .q-status .pill.bad', { timeout: 15000 }).catch(() => {});
await phone.goto(URL);
await phone.waitForFunction(() => window.BQ.pp.status === 'ready');
await phone.waitForSelector('.marks-card');
ok((await phone.textContent('.marks-card')).includes('May 24 P1 TZ1 · Q1(b)'), 'new mark labelled with the paper');
await phone.click('.marks-card [data-act="review"]');
await phone.waitForSelector('.mark-head .stamp');
eq((await phone.textContent('.mark-head .stamp')).trim(), '3/4');
ok((await phone.textContent('.ms')).length > 0);
ok(await phone.isVisible('.back[data-act="papers"]'), 'back to past papers');
await shot(phone, 'p4-review');

step('drawn answer: photo from the phone, no text, marked with the image');
const nDraw = nOf(papers, '2024-05-P2-TZ1', '2');
await phone.evaluate((n) => window.SQ.ui.show('write', { n, pp: true }), nDraw);
await phone.waitForSelector('.photo-box');
ok(await phone.isVisible('.photo-add'), 'Add photo button');
ok((await phone.textContent('.answer-box .eyebrow')).includes('Notes and workings'));
await phone.click('[data-act="submit"]');
ok((await phone.textContent('#toast')).includes('Add a photo'), 'no submit without the photo or text');
const pic = await phone.screenshot({ type: 'png' });
await phone.setInputFiles('#photo-in', { name: 'chart.png', mimeType: 'image/png', buffer: pic });
await phone.waitForSelector('.photo-box .photos img[src^="data:image/jpeg"]');
await phone.setInputFiles('#photo-in', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
await phone.waitForFunction(() => /not a photo/.test(document.getElementById('photo-note').textContent));
eq(await phone.$$eval('.photo-box .photos img', (i) => i.length), 1, 'one photo');
await noSideScroll(phone, 'photo answer');
await shot(phone, 'p6-photo');
await phone.click('[data-act="submit"]');
await phone.waitForSelector('.result .stamp.wait');
ok((await phone.textContent('.lead')).includes('(1 photo)'), 'saved: 1 photo');
await phone.waitForSelector('details.ms .photos img[src^="data:image/jpeg"]');
await phone.waitForFunction(() => window.SQ.sync.status === 'ok');
const pa = fsMock.state(familyDocId(CODE)).children[0].attempts.find((a) => a.n === nDraw);
ok(pa && pa.photos && pa.photos.length === 1 && pa.words === 0, 'attempt keeps the photo id');
ok(fsMock.docs.has(blobDocId(CODE, pa.photos[0])), 'photo stored in its own document');
const blob = fsMock.docs.get(blobDocId(CODE, pa.photos[0])).fields.state.stringValue;
ok(/^data:image\/jpeg;base64,/.test(blob) && blob.length < 650000, 'a JPEG under 650 kB');
const dir = join(tmpdir(), 'bq-photos-test-' + Date.now());
const pend2 = await listPending(firestore(cfg), [CODE], bankQuestions(papers), { photoDir: dir });
const it = pend2.find((x) => x.n === nDraw);
ok(it && it.photos.length === 1 && existsSync(it.photos[0]) && it.user.includes('DRAWN ANSWER'), 'manual marking gets the photo as a file');
const r2 = await drain({ codes: [CODE], bank: mainBank.concat(bankQuestions(papers)), cfg, apiKey: 'test-key' });
eq(r2.marked, 1, 'photo answer marked');
const sent = claude.requests.at(-1).body.messages[0].content;
ok(Array.isArray(sent) && sent[0].type === 'image' && sent[0].source.media_type === 'image/jpeg' && sent.at(-1).type === 'text', 'the image went to the marker');
const done = fsMock.state(familyDocId(CODE)).children[0].attempts.find((a) => a.n === nDraw);
eq([done.status, done.mark.score, done.mark.flags.includes('too_short'), done.photos.length], ['marked', 3, false, 1], 'marked 3/4, not capped, photo kept');
await phone.goto(URL);
await phone.waitForFunction(() => window.BQ.pp.status === 'ready');
await phone.evaluate((id) => window.SQ.ui.show('review', { id }), done.id);
await phone.waitForSelector('details.ms .photos img[src^="data:image/jpeg"]');
await shot(phone, 'p7-photo-review');

step('a device that is not in the family cannot open them');
const other = await open('other', { colorScheme: 'light' });
await other.goto(URL);
await other.waitForSelector('#setup-form');
ok(await other.evaluate(() => !!window.BQ_PAPERS_ENC && window.BQ.pp.status !== 'ready'), 'not opened');
await other.evaluate(() => { window.SQ.ui.show('papers', {}); });
await other.waitForSelector('.notice');
ok(/connected to your family/.test(await other.textContent('.screen')), 'asks to connect the device');
await shot(other, 'p5-locked');

eq(errors.filter((x) => !/status of (404|409|400)/.test(x)), [], 'no page errors');
await browser.close();
web.close(); fsMock.close && fsMock.close(); claude.close && claude.close();
console.log(`\nOK: past papers, ${checks} checks (import, HTML check, family-code encryption, marker bank, prompt, 17-mark criteria, topics 2.1 + 2.2 in the browser, marking, locked device). Screenshots in ${shots}`);
process.exit(0);
