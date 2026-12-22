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

// ---------- paper code ----------
// A2S-<chapters>-<seed> is enough when the paper depends on nothing but the choices.
// A2N-<chapters>-<questions> lists the questions themselves, for a paper that skipped
// what one student had already downloaded. It opens the same paper for everyone.
const B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // no I, L, O or U
export const newSeed = () => Array.from({ length: 4 }, () => B32[Math.floor(Math.random() * 32)]).join("");

export function encodeCode({ subject, paper, mode, chapters, seed, picks }) {
  let bits = 0n;
  subject.chapters.forEach((c, i) => { if (chapters.has(c.id)) bits |= 1n << BigInt(i); });
  let out = "";
  do { out = B32[Number(bits & 31n)] + out; bits >>= 5n; } while (bits);
  return `${subject.letter}${paper}${mode === "all" ? "P" : picks ? "N" : "S"}-${out}-${picks || seed}`;
}

export function decodeCode(text) {
  const clean = String(text).trim().toUpperCase().replace(/^#/, "").replace(/\s+/g, "");
  const m = clean.match(/^([AM])([12])(?:([SP])-?([0-9A-Z]+)-([0-9A-Z]{4})|N-?([0-9A-Z]+)-([0-9A-Z]{3,}))$/);
  if (!m) return null;
  const fix = (s) => s.replace(/O/g, "0").replace(/[IL]/g, "1");
  const subject = SUBJECTS.find((s) => s.letter === m[1]);
  const paper = +m[2];
  if (subject.papers[paper].soon) return null;
  let bits = 0n;
  for (const c of fix(m[4] || m[6])) {
    const v = B32.indexOf(c);
    if (v < 0) return null;
    bits = (bits << 5n) | BigInt(v);
  }
  if (bits === 0n || bits >> BigInt(subject.chapters.length)) return null;
  const tail = fix(m[5] || m[7]);
  if ([...tail].some((c) => !B32.includes(c))) return null;
  if (m[7] && checkLetter(tail.slice(0, -1)) !== tail.at(-1)) return null;
  const chapters = new Set(subject.chapters.filter((_, i) => (bits >> BigInt(i)) & 1n).map((c) => c.id));
  return { subject, paper, mode: m[3] === "P" ? "all" : "spm", chapters, ...(m[7] ? { picks: tail } : { seed: tail }) };
}

// Two letters for each question: its place among all questions of that section.
const shelf = (bank, subject, paper, sec) => bank
  .filter((q) => q.s === subject.id && q.p === paper && q.sec === sec)
  .sort((a, b) => (a.id < b.id ? -1 : 1));
// A long code is easy to mistype, so its last letter checks the others.
const checkLetter = (text) => B32[[...text].reduce((n, c, i) => n + B32.indexOf(c) * ((i % 30) + 1), 0) % 31];

function encodePicks(bank, plan) {
  let out = "";
  for (const s of plan.sections) {
    const all = shelf(bank, plan.subject, plan.paper, s.id);
    for (const q of s.questions) {
      const n = all.indexOf(q.parts[0]);
      out += B32[n >> 5] + B32[n & 31];
    }
  }
  return out + checkLetter(out);
}
// The questions of each section, or null when the code does not fit these chapters.
function decodePicks(bank, { subject, paper, chapters, picks }) {
  let at = 0;
  const out = subject.papers[paper].sections.map((spec) => {
    const all = shelf(bank, subject, paper, spec.id);
    const n = Math.min(spec.count, all.filter((q) => chapters.has(q.c)).length);
    return Array.from({ length: n }, () => {
      const q = all[B32.indexOf(picks[at++]) * 32 + B32.indexOf(picks[at++])];
      return q && chapters.has(q.c) ? q : null;
    });
  });
  const flat = out.flat();
  return at === picks.length - 1 && !flat.includes(null) && new Set(flat).size === flat.length ? out : null;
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
// `old` maps the ids of downloaded questions to how recent they are, from 0 to 1.
export function pickSet(pool, count, marks, ratio, r, before = [], old = null) {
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
      if (old?.has(q.id)) c += 40 + 15 * old.get(q.id);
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

// New questions only, as long as they still make a proper section.
// After that, the new ones that are left and the ones downloaded longest ago.
function pickNew(pool, count, marks, ratio, r, before, old) {
  const fresh = pool.filter((q) => !old.has(q.id));
  if (fresh.length >= count) {
    const set = pickSet(fresh, count, marks, ratio, r, before);
    const twins = [...before, ...set].map((q) => q.t).filter(Boolean);
    if ((marks == null || sum(set) === marks) && new Set(twins).size === twins.length) return set;
  }
  return pickSet(pool, count, marks, ratio, r, before, old);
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
 * `seed` or `picks` decides the questions. Returns null when `picks` does not fit the chapters.
 * @returns {{subject, paper, fmt, mode, seed, code, chapters, total, count, short,
 *   sections: {id, spec, questions: {number, marks, level, parts}[], answer, answerAll, marks, wanted, full}[]}}
 */
export function planPaper(bank, { subject, paper, mode, chapters, seed, picks, old }) {
  const fmt = subject.papers[paper];
  const code = encodeCode({ subject, paper, mode, chapters, seed, picks });
  const given = picks ? decodePicks(bank, { subject, paper, chapters, picks }) : null;
  if (picks && !given) return null;
  const r = rng(code);
  const pool = bank.filter((q) => q.s === subject.id && q.p === paper && chapters.has(q.c));
  let number = 1;
  const before = [];
  const sections = fmt.sections.map((spec, at) => {
    const avail = pool.filter((q) => q.sec === spec.id);
    let items = [];
    if (given) {
      items = given[at].map((q) => [q]);
    } else if (spec.composite) {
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
      items = (old ? pickNew : pickSet)(avail, spec.count, goal, subject.difficulty, r, before, old).map((q) => [q]);
    }
    before.push(...items.flat());
    const questions = items
      .map((parts) => ({ parts, marks: sum(parts), level: Math.max(...parts.map((p) => LEVEL[p.l])), key: r() }))
      .sort((a, b) => (given ? 0 : a.level - b.level || a.key - b.key))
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

// ---------- not repeating what a student has downloaded ----------
export const planIds = (plan) => plan.sections.flatMap((s) => s.questions.flatMap((q) => q.parts.map((p) => p.id)));

// `seen` lists downloaded ids, oldest first. A near copy from another trial counts as downloaded too.
export function recency(bank, seen) {
  const old = new Map(), twin = new Map();
  const at = new Map(seen.map((id, i) => [id, seen.length > 1 ? i / (seen.length - 1) : 0]));
  for (const q of bank) if (q.t && at.has(q.id)) twin.set(q.t, Math.max(twin.get(q.t) ?? 0, at.get(q.id)));
  for (const q of bank) {
    const v = at.get(q.id) ?? (q.t ? twin.get(q.t) : undefined);
    if (v !== undefined) old.set(q.id, v);
  }
  return old;
}

// A paper made of questions this student has not downloaded, as far as the bank allows.
export function newPaper(bank, choice, seen = [], seed = newSeed()) {
  const plan = planPaper(bank, { ...choice, seed });
  const old = recency(bank, seen);
  if (choice.mode === "all" || plan.fmt.sections.some((s) => s.composite)) return plan;
  if (!planIds(plan).some((id) => old.has(id))) return plan;
  return planPaper(bank, { ...choice, picks: encodePicks(bank, planPaper(bank, { ...choice, seed, old })) });
}
