// Choosing questions. Pure functions: the same inputs always give the same paper.

import { SUBJECTS } from "./spm.js";

// ---------- seeded randomness ----------
export function rng(text) {
  let a = 2166136261;
  for (const c of text) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shuffle = (list, r) => {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const sum = (list) => list.reduce((s, q) => s + q.m, 0);

// ---------- paper code: A2S-<chapters>-<seed> ----------
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // no I, L, O or U
export const newSeed = () => Array.from({ length: 4 }, () => B32[Math.floor(Math.random() * 32)]).join("");

export function encodeCode({ subject, paper, mode, chapters, seed }) {
  let bits = 0n;
  subject.chapters.forEach((c, i) => { if (chapters.has(c.id)) bits |= 1n << BigInt(i); });
  let out = "";
  do { out = B32[Number(bits & 31n)] + out; bits >>= 5n; } while (bits);
  return `${subject.letter}${paper}${mode === "all" ? "P" : "S"}-${out}-${seed}`;
}

export function decodeCode(text) {
  const clean = String(text).trim().toUpperCase().replace(/^#/, "").replace(/\s+/g, "");
  const m = clean.match(/^([AM])([12])([SP])-?([0-9A-Z]+)-([0-9A-Z]{4})$/);
  if (!m) return null;
  const fix = (s) => s.replace(/O/g, "0").replace(/[IL]/g, "1");
  const subject = SUBJECTS.find((s) => s.letter === m[1]);
  const paper = +m[2];
  if (subject.papers[paper].soon) return null;
  let bits = 0n;
  for (const c of fix(m[4])) {
    const v = B32.indexOf(c);
    if (v < 0) return null;
    bits = (bits << 5n) | BigInt(v);
  }
  if (bits === 0n || bits >> BigInt(subject.chapters.length)) return null;
  const seed = fix(m[5]);
  if ([...seed].some((c) => !B32.includes(c))) return null;
  const chapters = new Set(subject.chapters.filter((_, i) => (bits >> BigInt(i)) & 1n).map((c) => c.id));
  return { subject, paper, mode: m[3] === "P" ? "all" : "spm", chapters, seed };
}

// ---------- typed chapters: "T4 1, F5-2, vektor" ----------
export function parseChapters(text, subject) {
  const found = new Set();
  const unknown = [];
  for (const raw of text.split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean)) {
    const m = raw.match(/^(?:f|t|form|ting(?:katan)?)?\s*([1-5])\s*(?:[-.:/ ]|bab|b|chapter|c)+\s*(\d{1,2})$/i);
    if (m) {
      const id = `F${m[1]}-${+m[2]}`;
      if (subject.chapters.some((c) => c.id === id)) { found.add(id); continue; }
    }
    const needle = raw.toLowerCase();
    const exact = subject.chapters.filter((c) => c.bm.toLowerCase() === needle || c.en.toLowerCase() === needle);
    const hits = exact.length ? exact
      : needle.length >= 3 ? subject.chapters.filter((c) => `${c.bm}\n${c.en}`.toLowerCase().includes(needle)) : [];
    if (hits.length) hits.forEach((c) => found.add(c.id));
    else unknown.push(raw);
  }
  return { found, unknown };
}

// ---------- picking ----------
function levelTargets(count, ratio) {
  const keys = Object.keys(ratio);
  const total = keys.reduce((s, k) => s + ratio[k], 0);
  const raw = keys.map((k) => ({ k, v: (count * ratio[k]) / total }));
  const out = Object.fromEntries(raw.map((x) => [x.k, Math.floor(x.v)]));
  let left = count - Object.values(out).reduce((s, n) => s + n, 0);
  for (const x of raw.sort((a, b) => (b.v % 1) - (a.v % 1))) if (left-- > 0) out[x.k]++;
  return out;
}

// Pick `count` questions whose marks total `marks`, spread over the chapters
// and, where a ratio is given, close to the Rendah : Sederhana : Tinggi split.
// `before` holds the questions of earlier sections: their chapters come second, and
// a question that another trial paper repeats almost word for word (same `t`) is avoided.
export function pickSet(pool, count, marks, ratio, r, before = []) {
  if (pool.length <= count) return pool.slice();
  const target = ratio && levelTargets(count, ratio);
  const nChapters = new Set(pool.map((q) => q.c)).size;
  const fair = Math.ceil(count / nChapters);
  const used = {}, twins = before.filter((q) => q.t).map((q) => q.t);
  for (const q of before) used[q.c] = (used[q.c] || 0) + 1;
  const cost = (set) => {
    const per = {}, lev = { R: 0, S: 0, T: 0 };
    let c = marks == null ? 0 : Math.abs(sum(set) - marks) * 100;
    const seen = twins.slice();
    for (const q of set) {
      per[q.c] = (per[q.c] || 0) + 1; lev[q.l]++;
      c += used[q.c] || 0;
      if (q.t) { if (seen.includes(q.t)) c += 60; seen.push(q.t); }
    }
    for (const k in per) c += Math.max(0, per[k] - fair) * 6;
    c += (Math.min(count, nChapters) - Object.keys(per).length) * 5;
    if (target) for (const k in target) c += Math.abs(lev[k] - target[k]) * 3;
    return c;
  };
  let best = null, bestCost = Infinity;
  for (let start = 0; start < 6 && bestCost > 0; start++) {
    const mixed = shuffle(pool, r);
    const set = mixed.slice(0, count), rest = mixed.slice(count);
    let now = cost(set);
    for (let i = 0; i < 1500 && now > 0; i++) {
      const a = Math.floor(r() * set.length), b = Math.floor(r() * rest.length);
      [set[a], rest[b]] = [rest[b], set[a]];
      const next = cost(set);
      if (next <= now) now = next;
      else [set[a], rest[b]] = [rest[b], set[a]];
    }
    if (now < bestCost) { best = set; bestCost = now; }
  }
  return best;
}

// One Bahagian C question: parts that total `marks`, from one trial paper where possible.
function pickParts(pool, marks, r) {
  const groups = {};
  for (const q of pool) (groups[`${q.src}|${q.no}`] ||= []).push(q);
  const whole = Object.values(groups).filter((g) => sum(g) === marks);
  const inOrder = (g) => g.slice().sort((a, b) => a.part.localeCompare(b.part));
  if (whole.length) return inOrder(whole[Math.floor(r() * whole.length)]);
  let best = null, bestCost = Infinity;
  for (let i = 0; i < 600 && bestCost > 0; i++) {
    const set = [];
    let total = 0;
    for (const q of shuffle(pool, r)) {
      if (set.length < 5 && total + q.m <= marks) { set.push(q); total += q.m; }
      if (total === marks) break;
    }
    const cost = (marks - total) * 10 + (set.length - new Set(set.map((q) => q.c)).size);
    if (set.length && cost < bestCost) { best = set; bestCost = cost; }
  }
  return best;
}

const LEVEL = { R: 0, S: 1, T: 2 };

/**
 * @returns {{subject, paper, fmt, mode, seed, code, chapters, total, count, short,
 *   sections: {id, spec, questions: {number, marks, level, parts}[], answer, answerAll, marks, wanted, full}[]}}
 */
export function planPaper(bank, { subject, paper, mode, chapters, seed }) {
  const fmt = subject.papers[paper];
  const code = encodeCode({ subject, paper, mode, chapters, seed });
  const r = rng(code);
  const pool = bank.filter((q) => q.s === subject.id && q.p === paper && chapters.has(q.c));
  let number = 1;
  const before = [];
  const sections = fmt.sections.map((spec) => {
    const avail = pool.filter((q) => q.sec === spec.id);
    let items = [];
    if (spec.composite) {
      let rest = avail;
      while (rest.length && (mode === "all" || items.length < spec.count)) {
        const parts = pickParts(rest, spec.each, r);
        items.push(parts);
        rest = rest.filter((q) => !parts.includes(q));
      }
    } else if (mode === "all") {
      items = avail.map((q) => [q]);
    } else {
      // Sections where every question carries the same marks only need the count.
      const goal = spec.each ? null : spec.marks;
      items = pickSet(avail, spec.count, goal, subject.difficulty, r, before).map((q) => [q]);
    }
    before.push(...items.flat());
    const questions = items
      .map((parts) => ({ parts, marks: sum(parts), level: Math.max(...parts.map((p) => LEVEL[p.l])), key: r() }))
      .sort((a, b) => a.level - b.level || a.key - b.key)
      .map(({ parts, marks, level }) => ({ number: number++, parts, marks, level }));
    // Keep the SPM "answer any n" choice; shrink it only when questions are missing.
    const optional = spec.count - spec.answer;
    const answer = mode === "all" ? questions.length
      : questions.length === spec.count ? spec.answer
      : questions.length ? Math.max(1, questions.length - optional) : 0;
    const marks = questions.map((q) => q.marks).sort((a, b) => b - a).slice(0, answer).reduce((s, m) => s + m, 0);
    return {
      id: spec.id, spec, questions, answer, marks,
      answerAll: answer === questions.length,
      wanted: spec.count,
      full: questions.length === spec.count && marks === spec.marks,
    };
  });
  return {
    subject, paper, fmt, mode, seed, code, sections,
    chapters: subject.chapters.filter((c) => chapters.has(c.id)),
    total: sections.reduce((s, x) => s + x.marks, 0),
    count: sections.reduce((s, x) => s + x.questions.length, 0),
    short: mode === "spm" ? sections.filter((s) => !s.full) : [],
  };
}
