import { SUBJECTS } from "./spm.js";
import { planPaper, newSeed, decodeCode, parseChapters } from "./plan.js";
import { buildPapers } from "./pdf.js";
import { TEXT } from "./i18n.js";
import { startTour, tourSeen } from "./tour.js";

const $ = (id) => document.getElementById(id);
const STORE = "latihan-ikut-bab";

const state = { lang: "bm", subject: SUBJECTS[0], paper: 2, mode: "spm", picked: {}, seed: null };
for (const s of SUBJECTS) state.picked[s.id] = new Set();

let bank = null;     // question list once loaded
let has = new Set(); // "subject|paper|chapter" that have questions
let job = 0;         // increases whenever the choices change, so stale work is dropped
let urls = [];
let t = TEXT.bm;

// ---------- small helpers ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in el) el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.filter((k) => k != null));
  return el;
}
const name = (x) => x[state.lang];
const picked = () => state.picked[state.subject.id];
const available = (c) => !bank || has.has(`${state.subject.id}|${state.paper}|${c.id}`);
const chosen = () => new Set(state.subject.chapters.filter((c) => picked().has(c.id) && available(c)).map((c) => c.id));

function save() {
  try {
    localStorage.setItem(STORE, JSON.stringify({
      lang: state.lang, subject: state.subject.id, paper: state.paper, mode: state.mode,
      picked: Object.fromEntries(Object.entries(state.picked).map(([k, v]) => [k, [...v]])),
    }));
  } catch { /* private browsing */ }
}
function restore() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE));
    if (!d) return;
    if (TEXT[d.lang]) state.lang = d.lang;
    state.subject = SUBJECTS.find((s) => s.id === d.subject && !s.hidden) || state.subject;
    state.paper = d.paper === 1 && !state.subject.papers[1].soon ? 1 : 2;
    state.mode = d.mode === "all" ? "all" : "spm";
    for (const s of SUBJECTS)
      state.picked[s.id] = new Set((d.picked?.[s.id] || []).filter((id) => s.chapters.some((c) => c.id === id)));
  } catch { /* ignore broken data */ }
}

// ---------- drawing the choices ----------
function radios(box, group, items, value, onPick) {
  box.replaceChildren(...items.map((it) => {
    const input = h("input", { type: "radio", name: group, value: it.value, checked: it.value === value, disabled: !!it.off });
    input.addEventListener("change", () => onPick(it.value));
    return h("label", {}, input, h("span", { className: "face" },
      h("span", { className: "name" }, it.name), it.info ? h("span", { className: "info" }, it.info) : null));
  }));
}

function drawText() {
  t = TEXT[state.lang];
  document.documentElement.lang = state.lang === "bm" ? "ms" : "en";
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t[el.dataset.t];
  for (const b of document.querySelectorAll("[data-lang]")) b.setAttribute("aria-pressed", b.dataset.lang === state.lang);
  $("type-input").placeholder = t.typeHint;
  $("go-text").textContent = t.go;
}

function drawChoices() {
  drawPapers();
  radios($("modes"), "mode", [
    { value: "spm", name: t.spm, info: t.spmInfo },
    { value: "all", name: t.all, info: t.allInfo },
  ], state.mode, (m) => { state.mode = m; change(); });
  drawChapters();
}

function drawPapers() {
  radios($("papers"), "paper", [1, 2].map((n) => {
    const f = state.subject.papers[n];
    return { value: n, name: t.paperName(n), info: f.soon ? t.soon : t.paperInfo(f), off: f.soon };
  }), state.paper, (n) => { state.paper = n; change(); drawChapters(); });
}

function drawChapters() {
  const s = state.subject, set = picked();
  // Tingkatan 4 and 5 first, then 3 down to 1.
  const rank = (f) => (f > 3 ? f - 10 : -f);
  const forms = [...new Set(s.chapters.map((c) => c.form))].sort((a, b) => rank(a) - rank(b));
  $("chapters").replaceChildren(...forms.map((form) => {
    const list = s.chapters.filter((c) => c.form === form);
    const usable = list.filter(available);
    const id = `form-${form}`;
    const boxes = [];
    const all = h("button", { type: "button", className: "text-btn", hidden: !usable.length, "aria-describedby": id });
    const full = () => usable.every((c) => set.has(c.id));
    const label = () => { all.textContent = usable.length && full() ? t.selNone : t.selAll; };
    all.addEventListener("click", () => {
      const on = !full();
      for (const c of usable) on ? set.add(c.id) : set.delete(c.id);
      for (const b of boxes) if (!b.disabled) b.checked = on;
      label(); change();
    });
    label();
    const items = list.map((c) => {
      const off = !available(c);
      const box = h("input", { type: "checkbox", value: c.id, checked: set.has(c.id) && !off, disabled: off });
      boxes.push(box);
      box.addEventListener("change", () => { box.checked ? set.add(c.id) : set.delete(c.id); label(); change(); });
      return h("li", {}, h("label", { className: "chapter" }, box, h("span", { className: "bubble" }, String(c.no)),
        h("span", { className: "cname" }, name(c), off ? h("span", { className: "why" }, t.noQ) : null)));
    });
    return h("div", { className: "form", role: "group", "aria-labelledby": id },
      h("div", { className: "row" }, h("h3", { id }, t.form(form)), all), h("ul", { className: "ticks" }, ...items));
  }));
}

// ---------- the paper preview ----------
const cell = (tag, text, extra = {}) => h(tag, extra, String(text));

function buildCover() {
  const heads = ["Bahagian", "Soalan", "Jawab", "Markah"].map((x) => cell("th", x, { scope: "col" }));
  $("paper").replaceChildren(
    h("p", { className: "p-head" }, h("span", {}, "SULIT"), h("span", { id: "p-code" })),
    h("p", { className: "p-title", id: "p-title" }),
    h("p", { className: "p-sub", id: "p-sub" }),
    h("table", {}, h("thead", {}, h("tr", {}, ...heads)), h("tbody", { id: "p-rows" }),
      h("tfoot", {}, h("tr", {}, cell("th", "Jumlah", { colSpan: 3, scope: "row" }), h("td", { id: "p-total" })))),
    h("p", { className: "p-label" }, "Bab yang diuji"),
    h("ul", { id: "p-chapters" }),
    h("p", { id: "p-empty", className: "p-empty" }, "Bab yang anda tanda akan disenaraikan di sini."));
}

function drawPreview(plan) {
  const s = state.subject, fmt = s.papers[state.paper], spm = state.mode === "spm";
  const code = `${s.code}/${state.paper}`;
  $("p-code").textContent = code;
  $("skema-code").textContent = code;
  $("p-title").textContent = s.bm.toUpperCase();
  $("p-sub").textContent = spm ? `Kertas ${state.paper}, ${fmt.time.bm}` : `Kertas ${state.paper}, latihan penuh`;
  const rows = plan
    ? plan.sections.map((x) => [x.id, x.questions.length, x.answerAll ? "Semua" : x.answer, x.marks, spm && !x.full])
    : fmt.sections.map((x) => [x.id, x.count, x.count === x.answer ? "Semua" : x.answer, x.marks, false]);
  $("p-rows").replaceChildren(...rows.map(([id, n, a, m, low]) => h("tr", { className: low ? "low" : "" },
    cell("th", id, { scope: "row" }), cell("td", n), cell("td", n ? a : "Tiada"), cell("td", m))));
  $("p-total").textContent = plan ? plan.total : fmt.total;

  // Keep existing lines in place so only new ones animate in.
  const list = $("p-chapters");
  const want = plan ? plan.chapters : [];
  const old = new Map([...list.children].map((li) => [li.dataset.key, li]));
  const next = want.map((c) => {
    const key = `${s.id}-${c.id}`;
    return old.get(key) || h("li", { "data-key": key }, `T${c.form} Bab ${c.no} ${c.bm}`);
  });
  const keep = new Set(next);
  for (const li of old.values()) if (!keep.has(li)) li.remove();
  next.forEach((li, i) => { if (list.children[i] !== li) list.insertBefore(li, list.children[i] || null); });
  list.classList.toggle("many", want.length > 9);
  $("p-empty").hidden = want.length > 0;
}

function currentPlan(seed) {
  const chapters = chosen();
  if (!bank || !chapters.size) return null;
  return planPaper(bank, { subject: state.subject, paper: state.paper, mode: state.mode, chapters, seed });
}

const sectionChapters = (sec) => {
  const from = new Set(bank.filter((q) => q.s === state.subject.id && q.p === state.paper && q.sec === sec).map((q) => q.c));
  return state.subject.chapters.filter((c) => from.has(c.id));
};

function refresh() {
  const plan = currentPlan(state.seed || "0000");
  drawPreview(plan);
  $("clear").hidden = !picked().size;
  $("count").textContent = t.count(plan ? plan.chapters.length : 0, plan ? plan.count : 0);
  const note = [];
  const either = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} ${t.or} ${l.at(-1)}` : l[0]);
  if (plan?.short.length) note.push(...plan.short.map((x) => {
    const said = (x.questions.length < x.wanted ? t.short : t.shortMarks)(x);
    // Some sections only ever draw on a few chapters, so name them.
    const from = sectionChapters(x.id);
    const more = from.filter((c) => !picked().has(c.id));
    return `${said} ${from.length <= 5 && more.length ? t.shortFrom(either(more.map(name))) : t.shortTip}`;
  }));
  else if (plan && state.mode === "all" && plan.count > 60) note.push(t.allBig(plan.count));
  const text = note.join(" ");
  if ($("note").textContent !== text) $("note").textContent = text;
}

function reset() {
  job++;
  for (const u of urls) URL.revokeObjectURL(u);
  urls = [];
  $("result").hidden = true;
  $("go").hidden = false;
  $("go").removeAttribute("aria-busy");
  $("go-text").textContent = t.go;
  $("bar").style.transform = "scaleX(0)";
  $("go-msg").textContent = "";
  $("desk").classList.remove("done");
  $("action").classList.remove("done");
}

// Any change to the choices clears the finished paper.
function change({ keepSeed = false } = {}) {
  if (!keepSeed) {
    state.seed = null;
    $("code-msg").textContent = "";
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
  }
  $("type-msg").textContent = "";
  reset();
  refresh();
  save();
}

// ---------- generating ----------
async function generate() {
  if ($("go").hasAttribute("aria-busy")) return;
  if (!bank) { $("go-msg").textContent = t.noBank; return; }
  if (!chosen().size) {
    $("go-msg").textContent = t.pick;
    $("chapters").querySelector("input:not(:disabled)")?.focus();
    return;
  }
  reset();
  const mine = job;
  const seed = state.seed || newSeed();
  const plan = currentPlan(seed);
  $("go").setAttribute("aria-busy", "true");
  const progress = (p) => {
    if (mine !== job) return;
    $("bar").style.transform = `scaleX(${p})`;
    $("go-text").textContent = t.working(Math.round(p * 100));
  };
  progress(0);
  try {
    const { questions, answers } = await buildPapers(plan, progress);
    if (mine !== job) return;
    state.seed = seed;
    drawPreview(plan);
    const file = `${plan.subject.bm.replace(/ /g, "-")}-Kertas-${plan.paper}-${plan.code}`;
    urls = [questions, answers].map((b) => URL.createObjectURL(new Blob([b], { type: "application/pdf" })));
    Object.assign($("dl-q"), { href: urls[0], download: `${file}.pdf` });
    Object.assign($("dl-a"), { href: urls[1], download: `${file}-Skema.pdf` });
    $("code-out").textContent = plan.code;
    $("copy").textContent = t.copy;
    history.replaceState(null, "", `#${plan.code}`);
    $("go").hidden = true;
    $("result").hidden = false;
    $("desk").classList.add("done");
    $("action").classList.add("done");
    $("ready").focus({ preventScroll: true });
    if (matchMedia("(max-width: 899px)").matches) {
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      $("action").scrollIntoView({ block: "end", behavior: calm ? "auto" : "smooth" });
    }
  } catch (e) {
    console.error(e);
    if (mine !== job) return;
    reset();
    $("go-msg").textContent = t.fail;
  }
}

function openCode(text) {
  const d = decodeCode(text);
  if (!d || d.subject.hidden) return null;
  Object.assign(state, { subject: d.subject, paper: d.paper, mode: d.mode, seed: d.seed });
  state.picked[d.subject.id] = d.chapters;
  change({ keepSeed: true });
  drawChoices();
  return currentPlan(d.seed)?.code || text.trim().toUpperCase();
}
function showCode(open) {
  $("code-form").hidden = !open;
  $("code-toggle").setAttribute("aria-expanded", open);
}
function tryCode(text) {
  const code = openCode(text);
  $("code-input").setAttribute("aria-invalid", !code);
  $("code-msg").textContent = code ? t.codeOk(code) : decodeCode(text)?.subject.hidden ? t.codeHidden : t.codeBad;
}
function openFromHash() {
  const raw = location.hash.slice(1);
  if (!/^[am][12][sp]-/i.test(raw)) return;
  showCode(true);
  $("code-input").value = raw;
  tryCode(raw);
}

// ---------- events ----------
$("go").addEventListener("click", generate);
const tour = () => startTour(t, () => $("how").focus({ preventScroll: true }));
$("how").addEventListener("click", tour);
$("another").addEventListener("click", () => { state.seed = null; generate(); });
$("clear").addEventListener("click", () => {
  picked().clear();
  change(); drawChapters();
  $("type-input").focus({ preventScroll: true });
});
$("copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(location.href); $("copy").textContent = t.copied; }
  catch { $("copy").textContent = t.copyFail; }
});
$("code-toggle").addEventListener("click", () => {
  showCode($("code-form").hidden);
  if (!$("code-form").hidden) $("code-input").focus();
});
$("code-form").addEventListener("submit", (e) => { e.preventDefault(); tryCode($("code-input").value); });
$("type-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = $("type-input");
  if (!input.value.trim()) return;
  const { found, unknown } = parseChapters(input.value, state.subject);
  const list = state.subject.chapters.filter((c) => found.has(c.id));
  const ok = list.filter(available), none = list.filter((c) => !available(c));
  for (const c of ok) picked().add(c.id);
  if (ok.length) { change(); drawChapters(); }
  input.value = unknown.join(", ");
  input.setAttribute("aria-invalid", unknown.length > 0);
  $("type-msg").textContent = [
    ok.length && t.typeAdded(ok.map(name).join(", ")),
    none.length && t.typeNone(none.map(name).join(", ")),
    unknown.length && t.typeUnknown(unknown.join(", ")),
  ].filter(Boolean).join(" ");
});
for (const b of document.querySelectorAll("[data-lang]")) b.addEventListener("click", () => {
  state.lang = b.dataset.lang;
  drawText(); drawChoices(); refresh(); save();
  for (const id of ["code-msg", "type-msg", "go-msg"]) $(id).textContent = "";
});
addEventListener("hashchange", openFromHash);

// Keep the paper beside the chapter list. When it is taller than the window, stick by its lower edge.
const rail = document.querySelector(".rail");
const stick = () => { rail.style.top = `${Math.min(0, innerHeight - rail.offsetHeight)}px`; };
new ResizeObserver(stick).observe(rail);
addEventListener("resize", stick);

// ---------- start ----------
restore();
buildCover();
drawText();
drawChoices();
refresh();
try {
  const res = await fetch(new URL("../bank/bank.json", import.meta.url));
  if (!res.ok) throw new Error(String(res.status));
  bank = (await res.json()).questions;
  has = new Set(bank.map((q) => `${q.s}|${q.p}|${q.c}`));
  drawChapters();
  refresh();
  openFromHash();
  // First visit: show the way round, unless the student came to open a shared paper.
  if (!tourSeen() && !location.hash) document.fonts.ready.then(tour);
} catch (e) {
  console.error(e);
  $("go-msg").textContent = t.noBank;
}
