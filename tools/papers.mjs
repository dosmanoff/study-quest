// Business Quest past papers: real IB papers for one family's practice.
//
// The papers are IB copyright, so the repository and the site carry them only
// encrypted:
//   src/subjects/business/papers.json   plain papers + markscheme (NOT committed)
//   src/subjects/business/papers.enc.js
//       what the site shows (no markscheme), gzip, then AES-256-GCM with a random content
//       key; that key is wrapped once per family code (PBKDF2-SHA256 of the
//       code). A device that has joined the family (its sync code) can open it,
//       nobody else can.
//   marker/papers.enc
//       the full papers incl. markscheme, encrypted with the bank key
//       (BQ_BANK_KEY / .bank-key) like marker/bank.enc; loadBank() adds them.
//
//   node tools/papers.mjs import a.json b.json   merge session files into papers.json
//   node tools/papers.mjs build                  papers.json -> both encrypted files
//   node tools/papers.mjs decrypt                marker/papers.enc -> papers.json
//   node tools/papers.mjs check                  both files decrypt and agree
//
// Family codes come from BQ_FAMILY_CODES (comma separated), as for the marker.
// When a family's code changes, run build again.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, createCipheriv, createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import vm from 'node:vm';
import { bankKey, encrypt, decrypt, loadBank } from './bank.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PLAIN = join(root, 'src/subjects/business/papers.json');
export const SITE = join(root, 'src/subjects/business/papers.enc.js');
export const ENC = join(root, 'marker/papers.enc');

export const KDF = { alg: 'PBKDF2-SHA256', salt: 'bq-papers-v1', iter: 150000 };
export const FIRST_N = 1001;

let BQ = null;
function core() {
  if (BQ) return BQ;
  const ctx = vm.createContext({ console, Math, JSON });
  ctx.window = ctx;
  vm.runInContext(readFileSync(join(root, 'src/subjects/business/command-terms.js'), 'utf8'), ctx);
  return (BQ = ctx.BQ);
}

export function normCode(c) { return String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 12).replace(/(.{4})(?=.)/g, '$1-'); }
export function familyCodes(env = process.env) {
  return String(env.BQ_FAMILY_CODES || '').split(/[\s,;]+/).map(normCode).filter(Boolean);
}
export function codeKey(code) { return pbkdf2Sync(normCode(code), KDF.salt, KDF.iter, 32, 'sha256'); }

// WebCrypto's AES-GCM output is ciphertext followed by the 16-byte tag.
function seal(buf, key) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(buf), c.final(), c.getAuthTag()]);
  return { iv: iv.toString('base64'), data: data.toString('base64') };
}
function open(box, key) {
  const raw = Buffer.from(box.data, 'base64');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
  d.setAuthTag(raw.subarray(raw.length - 16));
  return Buffer.concat([d.update(raw.subarray(0, raw.length - 16)), d.final()]);
}

/** Questions with these command terms need no application to the case. */
const NO_CASE = ['Define', 'State', 'Calculate', 'Identify', 'Classify', 'Complete', 'Determine', 'Prepare', 'Construct'];

/** Plain text of case blocks for the marking prompt. */
function blocksText(blocks) {
  const B = core();
  return B.questionText({ q: blocks || [] });
}

/** One past-paper part as a marker bank question (with markscheme). */
export function bankQuestion(p, x) {
  const B = core();
  const ct = B.CT[x.ct] ? x.ct : 'Explain';
  const ctx = p.paper === 2 ? '' : [p.case && p.case.title ? 'Case: ' + p.case.title : '', blocksText(p.case && p.case.blocks)].filter(Boolean).join('\n');
  return {
    n: x.n, sub: B.topicId(x.topic), marks: x.marks, ct, ao: B.CT[ct].ao, hl: p.level === 'HL',
    q: (x.stem || []).concat(x.q), ms: x.ms, pts: x.pts, any: x.any || null, notes: x.notes || [],
    case: NO_CASE.indexOf(ct) === -1, paper: p.id, num: x.num, ctx,
  };
}
export function bankQuestions(papers) { return papers.flatMap((p) => p.questions.map((x) => bankQuestion(p, x))); }

/** What the site gets after decrypting: the papers without markscheme. */
export function sitePart(papers) {
  const B = core();
  return { v: 1, papers: papers.map((p) => ({
    id: p.id, session: p.session, paper: p.paper, tz: p.tz || '', level: p.level, minutes: p.minutes, marks: p.marks,
    instructions: p.instructions || [], prerelease: p.prerelease || [], case: p.case && p.case.blocks && p.case.blocks.length ? p.case : null,
    questions: p.questions.map((x) => {
      const b = bankQuestion(p, x);
      return { n: x.n, num: x.num, section: x.section || '', choice: x.choice || '', stem: x.stem || [], qq: x.q,
        marks: x.marks, ct: b.ct, ao: b.ao, sub: b.sub, hl: b.hl, case: b.case, any: b.any, figure: x.figure || '', needsPdf: !!x.needsPdf, paper: p.id };
    }),
  })) };
}

/** Tables are shown as HTML: only plain table markup is allowed. */
export function badHtml(line) {
  if (typeof line !== 'string') return 'not text';
  if (line.indexOf('<table') !== 0) return /<[a-z!/]/i.test(line) ? 'HTML outside a table' : '';
  const tags = line.match(/<[^>]*>/g) || [];
  for (const t of tags) {
    if (!/^<\/?(table|thead|tbody|tfoot|tr|th|td|b|i|em|strong|br|sup|sub|caption)(\s+(class="qt"|colspan="\d+"|rowspan="\d+"))*\s*\/?>$/i.test(t)) return 'tag ' + t.slice(0, 40);
  }
  return '';
}

export function validate(papers) {
  const B = core();
  if (!Array.isArray(papers) || !papers.length) throw new Error('papers.json must be a non-empty array');
  const ids = new Set(), ns = new Set(), errs = [];
  for (const p of papers) {
    if (!/^\d{4}-(05|11)-P[123](-TZ\d)?$/.test(p.id || '')) errs.push(`bad paper id ${p.id}`);
    if (ids.has(p.id)) errs.push(`${p.id} twice`);
    ids.add(p.id);
    for (const l of [...((p.case && p.case.blocks) || []), ...(p.prerelease || [])]) { const b = badHtml(l); if (b) errs.push(`${p.id} case: ${b}`); }
    if (!Array.isArray(p.questions) || !p.questions.length) { errs.push(`${p.id}: no questions`); continue; }
    for (const x of p.questions) {
      const w = `${p.id} ${x.num}`;
      if (!Number.isInteger(x.n) || x.n < FIRST_N) errs.push(`${w}: no n`);
      else if (ns.has(x.n)) errs.push(`${w}: n ${x.n} twice`);
      ns.add(x.n);
      if (!Array.isArray(x.q) || !x.q.length) errs.push(`${w}: no question text`);
      if (!(x.marks > 0)) errs.push(`${w}: no marks`);
      if (!B.CT[x.ct]) errs.push(`${w}: unknown command term ${x.ct}`);
      if (!x.ms) errs.push(`${w}: no markscheme`);
      if (!Array.isArray(x.pts)) errs.push(`${w}: pts must be an array`);
      for (const l of [...(x.stem || []), ...(x.q || [])]) { const b = badHtml(l); if (b) errs.push(`${w}: ${b}`); }
    }
  }
  if (errs.length) throw new Error(errs.slice(0, 30).join('\n'));
}

/**
 * Tidy a shown line: <br> -> new line, a fully bold line -> "## heading",
 * other inline <b>/<i> dropped. Tables stay HTML (checked by badHtml).
 */
export function cleanLine(l) {
  if (typeof l !== 'string' || l.indexOf('<table') === 0) return l;
  let t = l.replace(/<br\s*\/?>/gi, '\n').trim();
  const m = /^<(b|strong)>([\s\S]*)<\/\1>$/i.exec(t);
  if (m && !/<\/?(b|strong)>/i.test(m[2])) t = '## ' + m[2].trim();
  return t.replace(/<\/?(b|i|em|strong|u|sup|sub)>/gi, '');
}
/** Markscheme text for the marker and the model answer: plain text, tables as rows. */
export function plainText(s) {
  if (typeof s !== 'string') return s;
  return s.replace(/<\/(td|th)>\s*<(td|th)[^>]*>/gi, ' | ').replace(/<\/tr>/gi, '\n').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(table|thead|tbody|tfoot|tr|td|th|caption)[^>]*>/gi, '').replace(/<\/?(b|i|em|strong|u|sup|sub)>/gi, '')
    .replace(/\n{3,}/g, '\n\n').trim();
}
function tidy(p) {
  const lines = (a) => (Array.isArray(a) ? a.map(cleanLine) : a);
  p.prerelease = lines(p.prerelease || []);
  if (!p.case || Array.isArray(p.case)) p.case = { title: '', blocks: [] };
  p.case.blocks = lines(p.case.blocks || []);
  for (const x of p.questions) {
    x.stem = lines(x.stem || []);
    x.q = lines(x.q);
    x.ms = plainText(x.ms);
    x.pts = (x.pts || []).map(plainText);
    x.notes = (x.notes || []).map(plainText);
  }
  return p;
}

/**
 * Merge session files ({session, papers}) into the list. A paper already in the
 * list is replaced, but each part keeps its question number n (answers are
 * stored by n), matched by paper id + part number.
 */
export function merge(papers, files) {
  const out = papers.slice();
  let next = Math.max(FIRST_N - 1, ...out.flatMap((p) => p.questions.map((x) => x.n || 0))) + 1;
  for (const f of files) {
    for (const p of f.papers || []) {
      const i = out.findIndex((o) => o.id === p.id);
      const old = new Map(i >= 0 ? out[i].questions.map((x) => [x.num, x.n]) : []);
      const used = new Set();
      p.questions.forEach((x) => {
        const n = old.get(x.num);
        x.n = n && !used.has(n) ? n : next++;
        used.add(x.n);
      });
      tidy(p);
      if (i >= 0) out[i] = p; else out.push(p);
    }
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function siteFile(papers, codes) {
  if (!codes.length) throw new Error('No family codes: set BQ_FAMILY_CODES');
  const k = randomBytes(32);
  const body = seal(gzipSync(Buffer.from(JSON.stringify(sitePart(papers)), 'utf8'), { level: 9 }), k);
  return '/* Business Quest past papers, encrypted (tools/papers.mjs): only a device in the family can open them. */\n' +
    'window.BQ_PAPERS_ENC = ' + JSON.stringify({ v: 1, z: 'gzip', kdf: KDF, wraps: codes.map((c) => seal(k, codeKey(c))), iv: body.iv, data: body.data }) + ';\n';
}

/** Open the site file with a family code (what the browser does). -> object | null */
export function openSite(text, code) {
  const f = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  const kek = codeKey(code);
  for (const w of f.wraps) {
    let k;
    try { k = open(w, kek); } catch (e) { continue; }
    return JSON.parse(gunzipSync(open(f, k)).toString('utf8'));
  }
  return null;
}

/** The full papers from marker/papers.enc ([] if there is none). */
export function loadPapers(key) {
  if (!existsSync(ENC)) return [];
  return JSON.parse(decrypt(readFileSync(ENC, 'utf8'), key || bankKey()));
}

/** Everything the marker can mark: the question bank plus the past-paper parts. */
export function loadAll(key) {
  const k = key || bankKey();
  return loadBank(k).concat(bankQuestions(loadPapers(k)));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [cmd, ...args] = process.argv.slice(2);
  const plain = () => (existsSync(PLAIN) ? JSON.parse(readFileSync(PLAIN, 'utf8')) : []);
  const sum = (ps) => `${ps.length} papers, ${ps.reduce((s, p) => s + p.questions.length, 0)} parts`;
  if (cmd === 'import') {
    const ps = merge(plain(), args.map((f) => JSON.parse(readFileSync(f, 'utf8'))));
    validate(ps);
    writeFileSync(PLAIN, JSON.stringify(ps, null, 1) + '\n');
    console.log(`${sum(ps)} -> papers.json`);
  } else if (cmd === 'build') {
    const ps = plain();
    validate(ps);
    writeFileSync(SITE, siteFile(ps, familyCodes()));
    writeFileSync(ENC, encrypt(JSON.stringify(ps), bankKey()));
    console.log(`${sum(ps)} -> papers.enc.js (${familyCodes().length} family code(s)) + marker/papers.enc`);
  } else if (cmd === 'decrypt') {
    writeFileSync(PLAIN, JSON.stringify(loadPapers(), null, 1) + '\n');
    console.log('Wrote ' + PLAIN);
  } else if (cmd === 'check') {
    const ps = loadPapers();
    validate(ps);
    const want = JSON.stringify(sitePart(ps));
    for (const [i, c] of familyCodes().entries()) {
      const got = openSite(readFileSync(SITE, 'utf8'), c);
      if (!got) throw new Error(`family ${i + 1} cannot open papers.enc.js: run build`);
      if (JSON.stringify(got) !== want) throw new Error('papers.enc.js is out of date: run build');
    }
    console.log(`OK: ${sum(ps)}; papers.enc.js opens with ${familyCodes().length} family code(s)`);
  } else {
    console.log('Usage: node tools/papers.mjs import <files…> | build | decrypt | check');
    process.exit(1);
  }
}
