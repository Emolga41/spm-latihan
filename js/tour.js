// A short guided tour: darkens the page except one area at a time and explains it.
// Skipping, Esc or finishing all end it. It is remembered, and can be replayed.

const SEEN = "latihan-ikut-bab-tour";
const PAD = 8, GAP = 14, EDGE = 16, MS = 320;
const $ = (s) => document.querySelector(s);
const phone = () => innerWidth < 700;

// One entry per step, in the order a student uses the page. The words are in i18n.js.
const TARGETS = [
  () => $("#papers"),
  () => $("#modes"),
  () => (phone() ? $("#chapters .form") : $("#chapters")),
  () => $("#paper"),
  () => $("#go"),
  () => $("#code-toggle"),
];

export const tourSeen = () => { try { return localStorage.getItem(SEEN) === "1"; } catch { return false; } };
const remember = () => { try { localStorage.setItem(SEEN, "1"); } catch { /* private browsing */ } };

let running = false;

export function startTour(t, onEnd = () => {}) {
  if (running) return;
  running = true;
  const make = (tag, className, text = "", props = {}) => Object.assign(document.createElement(tag), { className, textContent: text, ...props });
  const box = make("div", "tour");
  const spot = make("div", "tour-spot");
  const card = make("div", "tour-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "tour-title");
  card.setAttribute("aria-describedby", "tour-text");
  const words = make("div", "");
  words.setAttribute("aria-live", "polite");
  const count = make("p", "tour-count"), title = make("h2", "", "", { id: "tour-title" }), text = make("p", "tour-text", "", { id: "tour-text" });
  words.append(count, title, text);
  const buttons = make("div", "tour-buttons");
  const skip = make("button", "text-btn", t.tourSkip, { type: "button" });
  const back = make("button", "btn quiet", t.tourBack, { type: "button" });
  const next = make("button", "btn main", "", { type: "button" });
  buttons.append(skip, back, next);
  card.append(words, buttons);
  box.append(spot, card);

  const behind = [...document.body.children].filter((el) => el.tagName !== "SCRIPT");
  behind.forEach((el) => { el.inert = true; });
  document.body.append(box);

  let step = 0, now = null, frame = 0;

  // Where the light and the card belong, for the current scroll position.
  function layout() {
    const r = TARGETS[step]().getBoundingClientRect();
    const cw = card.offsetWidth, chh = card.offsetHeight, vw = document.documentElement.clientWidth, vh = innerHeight;
    const s = { x: r.left - PAD, y: r.top - PAD, w: r.width + 2 * PAD, h: r.height + 2 * PAD };
    // Never let the light run off the window.
    const x1 = Math.min(s.x + s.w, vw - 4), y1 = Math.min(s.y + s.h, vh - 4);
    s.x = Math.max(4, s.x); s.y = Math.max(4, s.y); s.w = Math.max(0, x1 - s.x); s.h = Math.max(0, y1 - s.y);
    const clampY = (y) => Math.max(EDGE, Math.min(y, vh - chh - EDGE));
    const clampX = (x) => Math.max(EDGE, Math.min(x, vw - cw - EDGE));
    const below = vh - (s.y + s.h) - GAP - EDGE >= chh, above = s.y - GAP - EDGE >= chh;
    let cx, cy;
    if (phone()) {
      cx = (vw - cw) / 2;
      const low = vh - chh - EDGE;
      cy = s.y + s.h + GAP <= low || s.y > vh / 2 === false ? low : EDGE;
      if (cy === low && !(s.y + s.h + GAP <= low)) { s.h = Math.max(60, low - GAP - s.y); } // a long area is lit down to the card
    } else if (below && s.w < vw * 0.75) { cx = clampX(s.x); cy = s.y + s.h + GAP; }
    else if (vw - (s.x + s.w) - GAP - EDGE >= cw) { cx = s.x + s.w + GAP; cy = clampY(s.y); }
    else if (s.x - GAP - EDGE >= cw) { cx = s.x - GAP - cw; cy = clampY(s.y); }
    else if (above) { cx = clampX(s.x); cy = s.y - GAP - chh; }
    else { cx = vw - cw - EDGE; cy = vh - chh - EDGE; }
    return { ...s, cx, cy };
  }
  function place(p) {
    now = p;
    spot.style.transform = `translate(${p.x}px, ${p.y}px)`;
    spot.style.width = `${p.w}px`;
    spot.style.height = `${p.h}px`;
    card.style.transform = `translate(${p.cx}px, ${p.cy}px)`;
  }
  // The scroll position that shows the area and leaves room for the card.
  function goal() {
    const r = TARGETS[step]().getBoundingClientRect(), y = r.top + scrollY;
    const room = innerHeight - (phone() ? card.offsetHeight + GAP : 0);
    const top = r.height + 48 < room ? y - (room - r.height) / 2 : y - 24;
    return Math.max(0, Math.min(top, document.documentElement.scrollHeight - innerHeight));
  }

  function show() {
    const last = step === TARGETS.length - 1, [head, body] = t.tour[step];
    count.textContent = t.tourCount(step + 1, TARGETS.length);
    title.textContent = head;
    text.textContent = body;
    back.hidden = step === 0;
    skip.hidden = last;
    next.textContent = last ? t.tourDone : t.tourNext;
    cancelAnimationFrame(frame);
    frame = 0;
    const from = now, s0 = scrollY, s1 = goal();
    scrollTo(0, s1);
    const to = layout();
    if (!from || matchMedia("(prefers-reduced-motion: reduce)").matches) return place(to);
    scrollTo(0, s0);
    const t0 = performance.now();
    const tick = (time) => {
      const p = Math.min(1, Math.max(0, (time - t0) / MS)), e = 1 - (1 - p) ** 4;
      scrollTo(0, s0 + (s1 - s0) * e);
      place(Object.fromEntries(Object.keys(to).map((k) => [k, from[k] + (to[k] - from[k]) * e])));
      frame = p < 1 ? requestAnimationFrame(tick) : 0;
      if (!frame) place(layout());
    };
    frame = requestAnimationFrame(tick);
  }

  const follow = () => { if (!frame) place(layout()); };
  const go = (d) => {
    if (step + d >= TARGETS.length) return end();
    if (step + d < 0) return;
    step += d;
    show();
    if (document.activeElement === document.body) next.focus();
  };
  const keys = (e) => {
    if (e.key === "Escape") { e.preventDefault(); end(); }
    else if (e.key === "ArrowRight") go(1);
    else if (e.key === "ArrowLeft") go(-1);
  };
  function end() {
    cancelAnimationFrame(frame);
    removeEventListener("scroll", follow);
    removeEventListener("resize", follow);
    removeEventListener("keydown", keys);
    behind.forEach((el) => { el.inert = false; });
    box.remove();
    remember();
    running = false;
    scrollTo(0, 0);
    onEnd();
  }
  skip.addEventListener("click", end);
  back.addEventListener("click", () => { go(-1); if (back.hidden) next.focus(); });
  next.addEventListener("click", () => go(1));
  addEventListener("scroll", follow, { passive: true });
  addEventListener("resize", follow);
  addEventListener("keydown", keys);
  show();
  next.focus({ preventScroll: true });
}
