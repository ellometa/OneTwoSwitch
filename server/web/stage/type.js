// Kinetic type over the 3D stage. createType(container).say(text, { kind, color }) / clear().
// Only fonts that ship with macOS; only transform, opacity and clip-path are animated.

// Which zone each kind lives in; a new item replaces whatever is in its zone.
const ZONES = { title: "title", count: "middle", cue: "middle", verdict: "middle", sub: "sub" };

// Mud splatter and grit, drawn once as inline SVG (no files, no network).
const svg = (body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 100'>${body}</svg>`)}")`;
const dots = (list, fill) => list.map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}' fill='${fill}'/>`).join("");
// A ragged star: uneven spikes around an ellipse, plus stray drops.
const BURST = Array.from({ length: 46 }, (_, i) => {
  const a = (i / 46) * Math.PI * 2;
  const r = i % 2 ? 0.72 + 0.08 * Math.sin(i * 5) : 0.9 + 0.22 * Math.sin(i * 2.7) * Math.sin(i * 1.3);
  return `${(100 + Math.cos(a) * r * 76).toFixed(1)},${(50 + Math.sin(a) * r * 39).toFixed(1)}`;
}).join(" ");
const SPLAT = svg(
  `<polygon fill='#1d140c' points='${BURST}'/>` +
    dots([[24, 22, 4], [14, 34, 1.5], [36, 9, 2], [178, 20, 2.5], [188, 66, 4.5], [172, 88, 1.5], [146, 95, 3], [60, 93, 1.5], [22, 78, 3], [122, 5, 2], [195, 44, 1.2], [6, 60, 1.2]], "#1d140c"),
);
// Speckle knocked out of the lettering so it reads as stamped, not typeset.
const GRIT =
  "url(\"data:image/svg+xml," +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.5' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -14 10.7'/></filter><rect width='240' height='240' filter='url(#f)'/></svg>",
  ) +
  "\")";

const CSS = `
.kt { position: fixed; inset: 0; z-index: 2; pointer-events: none; overflow: hidden; container-type: size;
  --cream: #fff4dc; --ink: #17100a; --tape: #c9c4b8; }
/* One column, three zones stacked in flow, so a long line pushes the next down instead of covering it. */
.kt-column { position: absolute; left: 25%; width: 50%; top: 9cqh; display: flex; flex-direction: column; gap: 2cqh; }
.kt-slot { display: flex; justify-content: center; align-items: center; text-align: center; }
.kt-slot[data-zone=title] { min-height: 16cqh; }
.kt-slot[data-zone=middle] { min-height: 40cqh; }
.kt-item { position: relative; max-width: 100%; }
.kt-text { position: relative; display: block; overflow-wrap: break-word; text-wrap: balance;
  font-family: Impact, "Haettenschweiler", "Avenir Next Condensed", "Arial Narrow", sans-serif;
  font-weight: 400; line-height: 1.02; text-transform: uppercase; letter-spacing: .015em; color: var(--c, var(--cream)); }
/* Two layers: a solid ink outline and drop underneath (contrast on grey sky or dark mud), grit only on the face. */
.kt-back { position: absolute; inset: 0; color: var(--ink); -webkit-text-stroke: .13em var(--ink); translate: .025em .06em;
  filter: drop-shadow(0 0 .12em #000a); }
.kt-face:not(.kt-sub *) { -webkit-mask-image: ${GRIT}; mask-image: ${GRIT}; -webkit-mask-size: 240px; mask-size: 240px; }
.kt-splat { position: absolute; z-index: -1; inset: -22% -16%; background: ${SPLAT} center / 100% 100% no-repeat; opacity: .72; }

.kt-title .kt-text { font-size: calc(clamp(48px, 7.4cqw, 150px) * var(--k)); }
.kt-count .kt-text { font-size: min(21cqw, 34cqh); line-height: 1; }
.kt-cue .kt-text { font-size: min(13cqw, 30cqh); }
.kt-count .kt-splat { inset: 2% -85%; }
.kt-cue .kt-splat { inset: -62% -22%; opacity: .9; }

/* Gaffer-tape strips: winner line and instruction line. */
.kt-verdict, .kt-sub { padding: .35em .9em .4em; isolation: isolate; }
.kt-verdict::before, .kt-sub::before { content: ""; position: absolute; inset: 0; z-index: -1;
  background: repeating-linear-gradient(90deg, #0000 0 3px, #ffffff0d 3px 4px), var(--strip);
  clip-path: polygon(1% 4%, 18% 0, 47% 3%, 76% 0, 99% 5%, 97.5% 22%, 100% 39%, 98% 58%, 100% 78%, 98.5% 97%, 72% 100%, 41% 96%, 16% 100%, .5% 95%, 2.5% 76%, 0 57%, 2% 38%, 0 19%); }
.kt-verdict { --strip: #1d1a17; font-size: calc(clamp(40px, 6cqw, 120px) * var(--k)); rotate: -2deg; }
.kt-verdict .kt-text { font-size: 1em; }
.kt-verdict::after { content: ""; position: absolute; left: 6%; right: 6%; bottom: .08em; height: .1em; background: var(--c, var(--cream)); rotate: .6deg; }
.kt-sub { --strip: var(--tape); font-size: calc(clamp(22px, 2.7cqw, 52px) * var(--k)); rotate: 1deg; }
.kt-sub .kt-text { font-family: "Marker Felt", "Chalkboard SE", "Bradley Hand", cursive; font-weight: 700; font-size: 1em; line-height: 1.15;
  text-transform: none; letter-spacing: 0; color: var(--ink); }
/* Player colour on tape would be low contrast, so it becomes an underline bar. */
.kt-sub.kt-tinted::after { content: ""; position: absolute; left: 4%; right: 4%; bottom: 0; height: .2em; background: var(--c); }
`;

const OUT = "cubic-bezier(.16, 1, .3, 1)";
const f = (transform, extra) => ({ transform, ...extra });

// Entrances. Every one ends at the element's resting style.
const ENTER = {
  // stamped down from above the page
  title: (el) => el.animate([f("scale(1.5)", { opacity: 0 }), f("scale(.96)", { opacity: 1, offset: 0.6 }), f("none")], { duration: 380, easing: OUT }),
  // drops in and squashes
  count: (el) => el.animate([f("translateY(-45%) scale(.9, 1.15)", { opacity: 0 }), f("translateY(3%) scale(1.08, .9)", { opacity: 1, offset: 0.55 }), f("none")], { duration: 320, easing: "cubic-bezier(.5, 0, .3, 1)" }),
  // fully opaque on the first frame; only a short slam and shake after that
  cue: (el) =>
    el.animate(
      [f("scale(1.18)"), f("scale(.97) translate(-1.2%, 1%)"), f("scale(1.02) translate(1%, -.8%)"), f("translate(-.6%, .4%)"), f("translate(.3%, 0)"), f("none")],
      { duration: 240, easing: "linear" },
    ),
  // wiped on like a strip of tape being pulled
  verdict: (el) => el.animate([{ clipPath: "inset(-40% 120% -40% -20%)" }, { clipPath: "inset(-40% -20% -40% -20%)" }], { duration: 520, easing: "cubic-bezier(.7, 0, .2, 1)", fill: "backwards" }),
  // calm: fade up, then drift for as long as it stays
  sub: (el) => {
    el.animate([f("translateY(.5em)", { opacity: 0 }), f("none", { opacity: 1 })], { duration: 500, easing: OUT });
    el.firstChild.animate([f("translateY(-.07em)"), f("translateY(.07em)")], { duration: 2600, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
  },
};

export function createType(container) {
  const root = document.createElement("div");
  root.className = "kt";
  root.setAttribute("aria-hidden", "true");
  const style = document.createElement("style");
  style.textContent = CSS;
  root.append(style);
  const column = document.createElement("div");
  column.className = "kt-column";
  const slots = {};
  for (const zone of ["title", "middle", "sub"]) {
    const slot = (slots[zone] = document.createElement("div"));
    slot.className = "kt-slot";
    slot.dataset.zone = zone;
    column.append(slot);
  }
  root.append(column);
  container.append(root);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  function say(text, { kind = "title", color } = {}) {
    if (!Object.hasOwn(ZONES, kind)) kind = "title";
    const slot = slots[ZONES[kind]];
    text = String(text ?? "");
    // Empty text removes only its own kind, so an expired cue or count cannot wipe a verdict.
    if (!text) return slot.querySelector(`.kt-${kind}`)?.remove();
    slot.replaceChildren();

    const item = document.createElement("div");
    item.className = `kt-item kt-${kind}`;
    // Long strings shrink (to 60% at most), then wrap.
    item.style.setProperty("--k", String(Math.max(0.6, Math.min(1, (kind === "sub" ? 40 : 16) / text.length))));
    if (color) {
      item.style.setProperty("--c", color);
      item.classList.add("kt-tinted");
    }
    const inner = document.createElement("div"); // carries the Zen drift, apart from the entrance
    if (kind === "count" || kind === "cue") inner.append(Object.assign(document.createElement("i"), { className: "kt-splat" }));
    const words = document.createElement("div");
    words.style.position = "relative";
    const face = Object.assign(document.createElement("span"), { className: "kt-text kt-face", textContent: text });
    if (kind !== "sub") words.append(Object.assign(document.createElement("span"), { className: "kt-text kt-back", textContent: text }));
    words.append(face);
    inner.append(words);
    item.append(inner);
    slot.append(item);
    if (!reduced.matches) ENTER[kind](item);
  }

  return {
    say,
    clear() {
      for (const slot of Object.values(slots)) slot.replaceChildren();
    },
  };
}
