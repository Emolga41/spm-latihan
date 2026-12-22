// Builds the question paper and the skema as PDFs, laid out like an SPM paper.
// pdf-lib is loaded on demand from vendor/.

import { INSTRUCTIONS } from "./spm.js";

const W = 595.28, H = 841.89, MM = 72 / 25.4;
const X = 54, RIGHT = W - 54, TOP = H - 68, BOTTOM = 62;
const NUM = 28;               // width of the question number column
const PX = 72 / 150;          // snapshots are stored at 150 dpi
const REF_PX = 72 / 170;      // formula pages at 170 dpi
const PARTS = "abcdefgh";
const source = (part, paper) => `Percubaan SPM ${part.src}, Kertas ${paper}, soalan ${part.no}${part.part ? `(${part.part})` : ""}`;
const BANK = new URL("../bank/", import.meta.url);

let libReady;
const loadLib = () => (libReady ||= new Promise((ok, fail) => {
  if (window.PDFLib) return ok(window.PDFLib);
  const s = document.createElement("script");
  s.src = new URL("../vendor/pdf-lib.min.js", import.meta.url);
  s.onload = () => ok(window.PDFLib);
  s.onerror = () => { libReady = null; fail(new Error("pdf-lib")); };
  document.head.append(s);
}));

async function getBytes(path) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(new URL(path, BANK));
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      return await res.arrayBuffer();
    } catch (e) {
      if (attempt === 2) throw e;
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}

// Fetch in small batches so a phone connection is not flooded.
async function fetchAll(paths, onStep) {
  const out = new Map();
  const queue = [...new Set(paths)];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const p = queue.shift();
      out.set(p, await getBytes(p));
      onStep();
    }
  }));
  return out;
}

// Our snapshots are small-palette PNGs, and a PDF can hold that compressed data
// as it is. pdf-lib's own embedPng unpacks and repacks every image, which is slow on phones.
function embedSnapshot(lib, doc, buffer) {
  const view = new DataView(buffer), data = [];
  let palette;
  const width = view.getUint32(16), height = view.getUint32(20), depth = view.getUint8(24);
  if (view.getUint8(25) !== 3 || view.getUint8(28) !== 0) throw new Error("Snapshots must be palette PNGs (tools/export.py makes them)");
  for (let p = 8; p < buffer.byteLength;) {
    const size = view.getUint32(p);
    const type = view.getUint32(p + 4), body = new Uint8Array(buffer, p + 8, size);
    if (type === 0x504c5445) palette = body; // PLTE
    if (type === 0x49444154) data.push(body); // IDAT
    p += size + 12;
  }
  const bytes = new Uint8Array(data.reduce((n, d) => n + d.length, 0));
  let at = 0;
  for (const d of data) { bytes.set(d, at); at += d.length; }
  const hex = Array.from(palette, (v) => v.toString(16).padStart(2, "0")).join("");
  const ref = doc.context.register(doc.context.stream(bytes, {
    Type: "XObject", Subtype: "Image", Width: width, Height: height,
    ColorSpace: ["Indexed", "DeviceRGB", palette.length / 3 - 1, lib.PDFHexString.of(hex)], BitsPerComponent: depth, Filter: "FlateDecode",
    DecodeParms: { Predictor: 15, Colors: 1, BitsPerComponent: depth, Columns: width },
  }));
  return { ref, width, height };
}

// pdf-lib measures with kerning but draws without it, so add up the letters instead.
const widthOf = (font, str, size) => [...str].reduce((w, c) => w + font.widthOfTextAtSize(c, size), 0);

class Sheet {
  static async create(lib, title, images) {
    const s = new Sheet();
    s.lib = lib;
    s.doc = await lib.PDFDocument.create();
    s.doc.setTitle(title);
    s.doc.setCreator("Latihan Ikut Bab");
    const F = lib.StandardFonts;
    [s.reg, s.bold, s.ital] = await Promise.all([F.TimesRoman, F.TimesRomanBold, F.TimesRomanItalic].map((f) => s.doc.embedFont(f)));
    s.black = lib.rgb(0, 0, 0);
    s.grey = lib.rgb(0.42, 0.42, 0.42);
    s.images = images;
    s.pages = [];
    return s;
  }
  page() {
    this.p = this.doc.addPage([W, H]);
    this.pages.push(this.p);
    this.y = TOP;
  }
  room() { return this.y - BOTTOM; }
  need(h) { if (this.room() < h) this.page(); }
  text(str, x, size = 11, font = this.reg, color = this.black, y = this.y) {
    this.p.drawText(str, { x, y, size, font, color });
  }
  right(str, x, size, font = this.reg, y = this.y) { this.text(str, x - widthOf(font, str, size), size, font, this.black, y); }
  mid(str, size, font = this.reg, color = this.black, x0 = X, x1 = RIGHT) {
    this.text(str, (x0 + x1) / 2 - font.widthOfTextAtSize(str, size) / 2, size, font, color);
  }
  line(x0, y0, x1, y1, thickness = 0.6, color = this.black) {
    this.p.drawLine({ start: { x: x0, y: y0 }, end: { x: x1, y: y1 }, thickness, color });
  }
  para(str, x, width, size = 10, font = this.reg, color = this.black) {
    let line = "";
    const flush = () => { this.text(line, x, size, font, color); this.y -= size * 1.22; line = ""; };
    for (const w of str.split(" ")) {
      const t = line ? `${line} ${w}` : w;
      if (line && font.widthOfTextAtSize(t, size) > width) { flush(); line = w; } else line = t;
    }
    if (line) flush();
  }
  async image(path) {
    this.cache ||= new Map();
    if (!this.cache.has(path)) this.cache.set(path, embedSnapshot(this.lib, this.doc, this.images.get(path)));
    return this.cache.get(path);
  }
  put(img, x, y, width, height) {
    const { pushGraphicsState, concatTransformationMatrix, drawObject, popGraphicsState } = this.lib;
    const key = this.p.node.newXObject("Im", img.ref);
    this.p.pushOperators(pushGraphicsState(), concatTransformationMatrix(width, 0, 0, height, x, y), drawObject(key), popGraphicsState());
  }
  // Draw a snapshot at its printed size, shrunk only if it would not fit.
  async snapshot([path], { x = X + NUM, keep = 0, cap = TOP - BOTTOM, label, number } = {}) {
    const img = await this.image(path);
    const full = TOP - BOTTOM;
    let k = Math.min(PX, (RIGHT - x) / img.width);
    k = Math.min(k, (cap - 4) / img.height);
    const w = img.width * k, h = img.height * k;
    this.need(Math.min(full, h + keep));
    if (number) this.text(String(number), X, 12, this.bold, this.black, this.y - 11);
    if (label) this.text(`(${label})`, x - 20, 11.5, this.reg, this.black, this.y - 11);
    this.put(img, x, this.y - h, w, h);
    this.y -= h + 10;
  }
}

function furniture(s, plan, isSkema) {
  const code = `${plan.subject.code}/${plan.paper}`;
  s.pages.forEach((p, i) => {
    s.p = p;
    const n = String(i + 1), last = i === s.pages.length - 1;
    s.text("SULIT", X, 10.5, s.bold, s.black, H - 40);
    s.right(code, RIGHT, 10.5, s.bold, H - 40);
    if (i) s.text(n, W / 2 - s.reg.widthOfTextAtSize(n, 10.5) / 2, 10.5, s.reg, s.black, H - 40);
    s.text(`${code}   ${isSkema ? "Skema jawapan" : "Kertas latihan"} ${plan.code}`, X, 8, s.reg, s.grey, 32);
    const end = isSkema ? "SKEMA JAWAPAN TAMAT" : "KERTAS SOALAN TAMAT";
    s.right(last ? end : "[Lihat halaman sebelah", RIGHT, 9.5, s.bold, 40);
    s.right("SULIT", RIGHT, 9.5, s.bold, 28);
  });
}

function cover(s, plan, isSkema) {
  const { subject, fmt, paper } = plan;
  s.page();
  s.y = H - 92; s.mid("KERTAS LATIHAN SPM MENGIKUT BAB", 13, s.bold);
  s.y -= 30;
  s.text(subject.bm.toUpperCase(), X, 15, s.bold); s.right(`${subject.code}/${paper}`, RIGHT, 15, s.bold);
  s.y -= 17; s.text(subject.en, X, 11, s.ital);
  s.y -= 18; s.text(`Kertas ${paper}`, X, 12, s.bold);
  if (isSkema) s.right("SKEMA JAWAPAN", RIGHT, 12, s.bold);
  else if (plan.mode === "all") s.right("Latihan penuh", RIGHT, 12, s.bold);
  else { s.y -= 16; s.text(fmt.time.bm, X, 12); s.right(fmt.time.words, RIGHT, 12, s.bold); }
  s.y -= 12; s.line(X, s.y, RIGHT, s.y, 1.2);
  if (!isSkema && plan.mode === "spm") {
    s.y -= 19; s.mid("JANGAN BUKA KERTAS SOALAN INI SEHINGGA DIBERITAHU", 11.5, s.bold);
    s.y -= 11; s.line(X, s.y, RIGHT, s.y, 1.2);
  }
  const top = s.y - 26;

  // Right: the examiner's table. One row per question, or per section when there are many.
  const perQ = plan.count <= 17;
  const tw = 214, tx = RIGHT - tw, rh = perQ ? 17 : 20;
  const cols = [tx, tx + 66, tx + 140, RIGHT];
  const centre = (str, a, b, y, font = s.reg, size = 10) => s.text(str, (a + b) / 2 - font.widthOfTextAtSize(str, size) / 2, size, font, s.black, y);
  let y = top + 12;
  const t0 = y;
  s.line(tx, y, RIGHT, y);
  const rule = () => s.line(tx, y, RIGHT, y);
  const rows = [];
  y -= rh; centre(isSkema ? "Agihan markah" : "Untuk Kegunaan Pemeriksa", tx, RIGHT, y + 5, s.bold); rule();
  const g0 = y;
  y -= 28;
  centre(perQ ? "Soalan" : "Bahagian", cols[0], cols[1], y + 10, s.bold);
  centre("Markah", cols[1], cols[2], y + 16, s.bold); centre("Penuh", cols[1], cols[2], y + 5, s.bold);
  if (isSkema) centre(perQ ? "Sumber" : "Jawab", cols[2], cols[3], y + 10, s.bold);
  else { centre("Markah", cols[2], cols[3], y + 16, s.bold); centre("Diperoleh", cols[2], cols[3], y + 5, s.bold); }
  rule();
  let g = g0;
  const verticals = (from, to) => { for (const c of [cols[1], cols[2]]) s.line(c, from, c, to); };
  for (const sec of plan.sections) {
    if (!sec.questions.length) continue;
    if (perQ) {
      verticals(g, y);
      y -= rh; centre(`Bahagian ${sec.id}`, tx, RIGHT, y + 5, s.bold); rule(); g = y;
      for (const q of sec.questions) {
        y -= rh; centre(String(q.number), cols[0], cols[1], y + 5); centre(String(q.marks), cols[1], cols[2], y + 5); rule();
        const from = new Set(q.parts.map((p) => p.src));
        if (isSkema) {
          const name = from.size > 1 ? "Pelbagai" : [...from][0];
          centre(name, cols[2], cols[3], y + 5.5, s.reg, Math.min(8, (8 * (cols[3] - cols[2] - 6)) / s.reg.widthOfTextAtSize(name, 8)));
        }
      }
    } else {
      y -= rh; centre(sec.id, cols[0], cols[1], y + 6); centre(String(sec.marks), cols[1], cols[2], y + 6); rule();
      if (isSkema) centre(sec.answerAll ? "Semua" : String(sec.answer), cols[2], cols[3], y + 6);
    }
    rows.push(sec);
  }
  y -= rh; centre("Jumlah", cols[0], cols[1], y + 5, s.bold); centre(String(plan.total), cols[1], cols[2], y + 5, s.bold); rule();
  verticals(g, y);
  s.line(tx, t0, tx, y); s.line(RIGHT, t0, RIGHT, y);

  // Left: name, instructions, chapters.
  const lw = tx - X - 22;
  s.y = top;
  if (!isSkema) {
    INSTRUCTIONS.forEach(([bm, en], i) => {
      s.text(`${i + 1}.`, X, 10.5);
      s.para(bm, X + 18, lw - 18, 10.5);
      s.para(en, X + 18, lw - 18, 9.5, s.ital);
      s.y -= 5;
    });
    s.y -= 4;
  }
  s.text("Bahagian dan pilihan soalan", X, 10.5, s.bold); s.y -= 14;
  for (const sec of rows) {
    const n = sec.questions.length;
    s.para(`Bahagian ${sec.id}: ${n} soalan, jawab ${sec.answerAll ? "semua" : sec.answer} (${sec.marks} markah)`, X, lw, 10);
  }
  if (isSkema) {
    s.y -= 8;
    s.text("Cara membaca skema", X, 10.5, s.bold); s.y -= 14;
    s.para("Setiap 1, K1, N1 atau P1 di tepi langkah bernilai 1 markah. Skema ini dipetik terus daripada kertas percubaan yang tertulis di atas setiap jawapan.", X, lw, 10);
  }
  s.y -= 8;
  s.text("Bab yang diuji", X, 10.5, s.bold); s.y -= 14;
  const small = plan.chapters.length > 12 ? 8.5 : 10;
  const forms = Map.groupBy ? Map.groupBy(plan.chapters, (c) => c.form) : plan.chapters.reduce((m, c) => m.set(c.form, [...(m.get(c.form) || []), c]), new Map());
  for (const [form, list] of forms) s.para(`Tingkatan ${form}: ${list.map((c) => `${c.no} ${c.bm}`).join(", ")}`, X, lw, small);
  if (plan.short.length) {
    s.y -= 8;
    const names = plan.short.map((x) => `${x.id} (${x.questions.length} daripada ${x.wanted} soalan)`).join(", ");
    s.para(`Nota: soalan bagi bab yang dipilih tidak mencukupi untuk Bahagian ${names}.`, X, lw, 9, s.ital);
  }
  if (!isSkema) {
    s.y = Math.min(s.y, y) - 34;
    if (s.y < 78) s.y = 78;
    s.text("NAMA:", X, 11, s.bold); s.line(X + 80, s.y - 2, X + 300, s.y - 2);
    s.text("TINGKATAN:", X + 316, 11, s.bold); s.line(X + 396, s.y - 2, RIGHT, s.y - 2);
  }
}

async function reference(s, plan) {
  for (let i = 1; i <= plan.subject.refPages; i++) {
    s.page();
    const img = await s.image(`ref/${plan.subject.id}${i}.png`);
    const k = Math.min(REF_PX, (RIGHT - X) / img.width, (TOP - BOTTOM) / img.height);
    s.put(img, W / 2 - (img.width * k) / 2, TOP - img.height * k, img.width * k, img.height * k);
  }
}

function sectionHead(s, sec) {
  s.page();
  s.mid(`Bahagian ${sec.id}`, 12.5, s.bold); s.y -= 14;
  s.mid(`Section ${sec.id}`, 11, s.ital); s.y -= 17;
  s.mid(`[${sec.marks} markah / marks]`, 11); s.y -= 17;
  s.mid(sec.answerAll ? "Jawab semua soalan." : sec.spec.instr.bm, 11.5); s.y -= 14;
  s.mid(sec.answerAll ? "Answer all questions." : sec.spec.instr.en, 10.5, s.ital); s.y -= 26;
}

// Writing room: about two handwritten lines a mark, never less than 45 mm.
const answerHeight = (marks) => Math.min(Math.max(marks * 17, 45), 215) * MM;

function answerSpace(s, marks, number, from) {
  let h = answerHeight(marks);
  if (s.room() < 38 * MM) s.page();
  s.text("Jawapan / ", X + NUM, 11, s.reg, s.black, s.y - 10);
  s.text("Answer:", X + NUM + s.reg.widthOfTextAtSize("Jawapan / ", 11), 11, s.ital, s.black, s.y - 10);
  s.text(from, RIGHT - widthOf(s.ital, from, 9), 9, s.ital, s.grey, s.y - 10);
  // Continue on a clean page when this one runs out well before the space is used.
  if (h - s.room() > 60 * MM) {
    h -= s.room();
    s.page();
    const more = `Jawapan Soalan ${number} (sambungan) / `;
    s.text(more, X + NUM, 11, s.reg, s.black, s.y - 10);
    s.text(`Answer to Question ${number} (continued)`, X + NUM + s.reg.widthOfTextAtSize(more, 11), 11, s.ital, s.black, s.y - 10);
  }
  s.y -= Math.min(h, s.room());
  s.y -= 14;
}

function graphPaper(s, number) {
  s.page();
  s.mid(`Graf untuk Soalan ${number} / Graph for Question ${number}`, 11, s.bold);
  const w = 180 * MM > RIGHT - X ? 160 * MM : 180 * MM, h = 220 * MM;
  const x0 = W / 2 - w / 2, y0 = s.y - 14 - h;
  const fine = s.lib.rgb(0.8, 0.8, 0.8), bold = s.lib.rgb(0.52, 0.52, 0.52);
  for (const strong of [false, true]) {
    for (let i = 0; i * 2 * MM <= w + 0.1; i++) if ((i % 5 === 0) === strong) s.line(x0 + i * 2 * MM, y0, x0 + i * 2 * MM, y0 + h, strong ? 0.6 : 0.25, strong ? bold : fine);
    for (let i = 0; i * 2 * MM <= h + 0.1; i++) if ((i % 5 === 0) === strong) s.line(x0, y0 + i * 2 * MM, x0 + w, y0 + i * 2 * MM, strong ? 0.6 : 0.25, strong ? bold : fine);
  }
}

async function questionPaper(lib, plan, images) {
  const s = await Sheet.create(lib, `${plan.subject.bm} Kertas ${plan.paper} ${plan.code}`, images);
  cover(s, plan, false);
  await reference(s, plan);
  for (const sec of plan.sections) {
    if (!sec.questions.length) continue;
    sectionHead(s, sec);
    let first = true;
    for (const q of sec.questions) {
      // A long question starts on its own page, as it does in the exam.
      if (!first && s.room() < 0.55 * (TOP - BOTTOM) && q.marks >= 6) s.page();
      // Keep the section heading and its first question on one page, a little smaller if it must be.
      const head = await s.image(q.parts[0].q[0][0]);
      const tall = head.height * Math.min(PX, (RIGHT - X - NUM) / head.width) + 4;
      const squeeze = first && tall + 38 * MM > s.room() && s.room() / tall > 0.8;
      first = false;
      for (const [i, part] of q.parts.entries()) {
        const labelled = q.parts.length > 1;
        for (const [k, img] of part.q.entries())
          await s.snapshot(img, {
            x: X + NUM + (labelled ? 22 : 0),
            keep: k === part.q.length - 1 && !(squeeze && i === 0 && k === 0) ? 38 * MM : 0,
            cap: squeeze && i === 0 && k === 0 ? s.room() : undefined,
            number: i === 0 && k === 0 && q.number,
            label: labelled && k === 0 && PARTS[i],
          });
        answerSpace(s, part.m, q.number, source(part, plan.paper));
        if (part.g) { graphPaper(s, q.number); s.y = 0; }
      }
    }
  }
  furniture(s, plan, false);
  return s.doc.save();
}

async function skema(lib, plan, images) {
  const s = await Sheet.create(lib, `Skema ${plan.subject.bm} Kertas ${plan.paper} ${plan.code}`, images);
  cover(s, plan, true);
  for (const sec of plan.sections) {
    if (!sec.questions.length) continue;
    s.page();
    s.mid(`Bahagian ${sec.id}`, 12.5, s.bold); s.y -= 26;
    for (const q of sec.questions) {
      for (const [i, part] of q.parts.entries()) {
        const img = await s.image(part.a[0][0]);
        const HEAD = 36, cap = TOP - BOTTOM - HEAD;
        const k = Math.min(PX, (RIGHT - X) / img.width, cap / img.height);
        s.need(Math.min(cap, img.height * k) + HEAD - 4); // the heading stays with its first image
        const tag = q.parts.length > 1 ? `Soalan ${q.number}(${PARTS[i]})` : `Soalan ${q.number}`;
        s.text(tag, X, 12, s.bold);
        s.right(`${part.m} markah`, RIGHT, 11, s.bold);
        s.y -= 13;
        s.text(source(part, plan.paper), X, 9, s.ital, s.grey);
        s.y -= 10;
        for (const [k, a] of part.a.entries()) await s.snapshot(a, { x: X, cap: k ? undefined : cap });
        s.y -= 12;
      }
    }
  }
  furniture(s, plan, true);
  return s.doc.save();
}

/** Build both PDFs. onProgress gets 0..1. */
export async function buildPapers(plan, onProgress = () => {}) {
  const lib = await loadLib();
  const parts = plan.sections.flatMap((s) => s.questions.flatMap((q) => q.parts));
  const paths = parts.flatMap((p) => [...p.q, ...p.a].map(([f]) => f));
  for (let i = 1; i <= plan.subject.refPages; i++) paths.push(`ref/${plan.subject.id}${i}.png`);
  const total = new Set(paths).size;
  let done = 0;
  const images = await fetchAll(paths, () => onProgress((++done / total) * 0.7));
  const questions = await questionPaper(lib, plan, images);
  onProgress(0.88);
  await new Promise((r) => setTimeout(r)); // let the page repaint
  const answers = await skema(lib, plan, images);
  onProgress(1);
  return { questions, answers };
}
