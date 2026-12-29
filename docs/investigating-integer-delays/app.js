// The page's figures. Models, loss and descent are in engine.js; numbers from the letter are in data.js.
"use strict";
const $ = (id) => document.getElementById(id);
const FORMS = Engine.FORMS;
const COLOR = { std: "#2e86ab", wlog: "#7db9d3", lin: "#f18f01", tilt: "#a23b72" };
const NAME = { std: "Published", wlog: "Tilted log", lin: "Linear", tilt: "Tilted linear" };
const CURVE = { ...NAME, std: "Log" }; // a single spectrum has no published form
const INK = "#30333a", MUTED = "#67707c", GRID = "#e4e8ec", GOOD = "#2f8a4f", BAD = "#e6b8ae";
const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const STILL = matchMedia("(prefers-reduced-motion: reduce)").matches;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const sum = (a) => a.reduce((s, x) => s + x, 0);
const pick = (lo, hi) => Math.round(lo + (hi - lo) * Math.random());
const TRUTH = { L: 140, p: 50, K: 0.77, a: 0.2 }; // the string of Fig. 1
const LOW = 67, HIGH = 269;

/* ---------- canvas helpers ---------- */
const painters = new Map();
const resized = new ResizeObserver((entries) => entries.forEach((e) => painters.get(e.target)?.()));
function canvasOf(el, draw) { painters.set(el, draw); resized.observe(el); }
function begin(el) {
  const ratio = Math.min(3, devicePixelRatio || 1), h = el.dataset.h ? +el.dataset.h : (el.dataset.h = el.getAttribute("height"), +el.dataset.h), w = el.clientWidth || 300;
  if (el.width !== Math.round(w * ratio) || el.height !== Math.round(h * ratio)) { el.width = Math.round(w * ratio); el.height = Math.round(h * ratio); el.style.height = h + "px"; }
  const c = el.getContext("2d"); c.setTransform(ratio, 0, 0, ratio, 0, 0); c.clearRect(0, 0, w, h); c.font = `12px ${FONT}`; c.lineJoin = "round";
  return { c, w, h };
}
function text(c, s, x, y, { color = MUTED, align = "left", base = "alphabetic", size = 12, weight = 400 } = {}) {
  c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = base; c.fillText(s, x, y);
}
function axes(c, box, { xt = [], yt = [], xf = String, yf = String, X, Y, xl, yl }) {
  c.strokeStyle = GRID; c.lineWidth = 1; c.beginPath();
  for (const v of yt) { c.moveTo(box.l, Y(v)); c.lineTo(box.r, Y(v)); }
  c.stroke();
  for (const v of yt) text(c, yf(v), box.l - 6, Y(v), { align: "right", base: "middle", size: 11 });
  for (const v of xt) text(c, xf(v), X(v), box.b + 14, { align: "center", size: 11 });
  if (xl) text(c, xl, (box.l + box.r) / 2, box.b + 30, { align: "center" });
  if (yl) { c.save(); c.translate(11, (box.t + box.b) / 2); c.rotate(-Math.PI / 2); text(c, yl, 0, 0, { align: "center" }); c.restore(); }
  c.strokeStyle = "#aab2bb"; c.beginPath(); c.moveTo(box.l, box.b); c.lineTo(box.r, box.b); c.stroke();
}
function line(c, n, x, y, color, width = 1.6, dash = []) {
  c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash); c.beginPath();
  for (let i = 0; i < n; i++) i ? c.lineTo(x(i), y(i)) : c.moveTo(x(i), y(i));
  c.stroke(); c.setLineDash([]);
}
function dot(c, x, y, r, fill, stroke = "#fff", width = 1.5) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill(); if (stroke) { c.strokeStyle = stroke; c.lineWidth = width; c.stroke(); } }
function animateWhenVisible(el, frame) { // frame(ms since last) runs only while the element is on screen
  let on = false, last = 0;
  const loop = (t) => { if (!on) return; frame(Math.min(60, t - last)); last = t; requestAnimationFrame(loop); };
  new IntersectionObserver(([e]) => { const was = on; on = e.isIntersecting; if (on && !was) { last = performance.now(); requestAnimationFrame(loop); } }).observe(el);
}
function onceVisible(el, run) { const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); run(); } }, { rootMargin: "120px" }); o.observe(el); }

/* ---------- controls ---------- */
function segment(id, onChange) {
  const el = $(id); el.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b)); onChange(b.dataset.value);
  });
  return (value) => el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.value === value));
}
function sliders(host, specs, state, onInput) { // specs: key, label, min, max, step, format
  host.innerHTML = "";
  const rows = specs.map((s) => {
    const id = `${host.id}-${s.key}`, row = document.createElement("div"); row.className = "slider-row";
    row.innerHTML = `<label for="${id}">${s.label}</label><input id="${id}" type="range" min="${s.min}" max="${s.max}" step="${s.step}"><output for="${id}"></output>`;
    host.append(row); const input = row.querySelector("input"), out = row.querySelector("output");
    const show = () => { if (s.maxOf) input.max = s.maxOf(state); input.value = state[s.key]; out.textContent = s.format(state[s.key], state); };
    input.addEventListener("input", () => { state[s.key] = +input.value; onInput(s.key); rows.forEach((r) => r()); });
    show(); return show;
  });
  typeset(host); return () => rows.forEach((r) => r());
}
const fitMath = window.fitMath = (el = document) => el.querySelectorAll(".katex-display").forEach((d) => { // shrink a displayed equation that is wider than its panel
  d.style.fontSize = ""; const k = d.querySelector(".katex"), html = d.querySelector(".katex-html"); if (!html || !d.clientWidth) return; const wide = Math.max(d.scrollWidth, html.scrollWidth); if (wide > d.clientWidth + 1) d.style.fontSize = `${Math.floor(98 * d.clientWidth / wide)}%`; });
let fitTimer; addEventListener("resize", () => { clearTimeout(fitTimer); fitTimer = setTimeout(fitMath, 150); }); addEventListener("load", () => document.fonts.ready.then(() => fitMath()));
function typeset(el) { if (window.renderMathInElement) renderMathInElement(el, { delimiters: [{ left: "\\(", right: "\\)", display: false }, { left: "\\[", right: "\\]", display: true }], throwOnError: false }); }

/* ---------- sound and spectrograms ---------- */
let audio, playing;
function play(x, fs) {
  audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); playing?.stop();
  let peak = 1e-9, loud = 1e-9; for (const v of x) peak = Math.max(peak, Math.abs(v)); // similar loudness for all sounds, as far as the peaks allow
  for (let i = 0, n = Math.floor(fs / 5); i + n <= x.length; i += n) { let s = 0; for (let j = i; j < i + n; j++) s += x[j] * x[j]; loud = Math.max(loud, Math.sqrt(s / n)); }
  const level = Math.min(0.95 / peak, 0.09 / loud), buffer = audio.createBuffer(1, x.length, fs), y = buffer.getChannelData(0), fade = 400;
  for (let i = 0; i < x.length; i++) y[i] = level * x[i] * Math.min(1, (x.length - i) / fade);
  playing = audio.createBufferSource(); playing.buffer = buffer; playing.connect(audio.destination); playing.start();
}
const STOPS = [[252, 253, 191], [254, 176, 120], [241, 96, 93], [183, 55, 121], [114, 31, 129], [44, 17, 95], [8, 6, 24]].reverse();
function heat(t) { const u = clamp(t, 0, 0.9999) * (STOPS.length - 1), i = Math.floor(u), f = u - i; return [0, 1, 2].map((k) => STOPS[i][k] * (1 - f) + STOPS[i + 1][k] * f); }
const PALETTE = Array.from({ length: 256 }, (_, i) => heat(i / 255));
function spectrogram(x, fs, top, size = 1024, columns = 180) { // image of the spectrogram up to `top` Hz
  const rows = Math.floor(size * top / fs), img = document.createElement("canvas"); img.width = columns; img.height = rows;
  const c = img.getContext("2d"), data = c.createImageData(columns, rows), re = new Float64Array(size), im = new Float64Array(size), M = new Float64Array(columns * rows); let max = 1e-12;
  for (let t = 0; t < columns; t++) {
    const s = Math.round(t / (columns - 1) * (x.length - 1)) - size / 2; re.fill(0); im.fill(0);
    for (let i = 0; i < size; i++) { const j = s + i; if (j >= 0 && j < x.length) re[i] = x[j] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / size)); }
    Engine.fft(re, im, size, -1);
    for (let k = 0; k < rows; k++) { const m = re[k] * re[k] + im[k] * im[k]; M[(rows - 1 - k) * columns + t] = m; if (m > max) max = m; }
  }
  for (let i = 0; i < M.length; i++) { const q = PALETTE[Math.round(255 * clamp(1 + 10 * Math.log10(M[i] / max + 1e-12) / 75, 0, 1))]; data.data.set([q[0], q[1], q[2], 255], 4 * i); }
  c.putImageData(data, 0, 0); return img;
}
function drawSpectrogram(el, x, fs, top, size, img = spectrogram(x, fs, top, size)) {
  const paint = () => {
    const { c, w, h } = begin(el), box = { l: 38, r: w - 2, t: 4, b: h - 20 };
    c.imageSmoothingEnabled = true; c.drawImage(img, box.l, box.t, box.r - box.l, box.b - box.t);
    text(c, `${top / 1000} kHz`, box.l - 4, box.t + 9, { align: "right", size: 10 }); text(c, "0", box.l - 4, box.b, { align: "right", size: 10 });
    text(c, "0", box.l, h - 6, { size: 10 }); text(c, `${(x.length / fs).toFixed(2)} s`, box.r, h - 6, { align: "right", size: 10 });
    return { c, box };
  };
  canvasOf(el, paint); return paint;
}

/* ---------- loss of one spectrum against L, infinite response ---------- */
const BINS = 4096, STEP = 0.25, COUNT = Math.round((HIGH - LOW) / STEP) + 1;
const W = Float64Array.from({ length: BINS }, (_, i) => (i + 0.5) * Math.PI / BINS), TILT = W.map((w) => 1 / (w * w + Engine.WC ** 2));
function stringSpectra(kind, { p, K, a }, visit) { // visit(index, magnitudes) for every L of the grid
  const zr = W.map(Math.cos), zi = W.map((w) => -Math.sin(w)), nr = new Float64Array(BINS), ni = new Float64Array(BINS), scale = new Float64Array(BINS);
  const pr = W.map((w) => Math.cos(w * p)), pi = W.map((w) => -Math.sin(w * p)), cr = W.map((w) => Math.cos(w * LOW)), ci = W.map((w) => -Math.sin(w * LOW)), dr = W.map((w) => Math.cos(w * STEP)), di = W.map((w) => -Math.sin(w * STEP));
  for (let i = 0; i < BINS; i++) {
    const r2 = zr[i] * zr[i] - zi[i] * zi[i], i2 = 2 * zr[i] * zi[i];
    nr[i] = K * (a / 2 + (a + 1) / 2 * zr[i] + r2 / 2); ni[i] = K * ((a + 1) / 2 * zi[i] + i2 / 2);
    scale[i] = Math.sqrt(nr[i] ** 2 + ni[i] ** 2) / (kind === "flat" ? 1 : 2 - 2 * zr[i]);
  }
  const M = new Float64Array(BINS);
  for (let q = 0; q < COUNT; q++) {
    const L = LOW + q * STEP, P = Math.min(p, L - 1);
    for (let i = 0; i < BINS; i++) {
      const c = cr[i], s = ci[i], ur = 1 + a * zr[i] - (nr[i] * c - ni[i] * s), ui = a * zi[i] - (nr[i] * s + ni[i] * c); let er, ei;
      if (kind === "flat") { er = 1 - pr[i]; ei = -pi[i]; }
      else { const f = 1 / (P * (L - P)); er = ((L - P) - L * pr[i] + P * c) * f; ei = (-L * pi[i] + P * s) * f; }
      M[i] = scale[i] * Math.sqrt((er * er + ei * ei) / (ur * ur + ui * ui));
      cr[i] = c * dr[i] - s * di[i]; ci[i] = c * di[i] + s * dr[i];
    }
    visit(q, M);
  }
}
function landscape(kind, { L, p, K, a }) {
  const at = Math.round((L - LOW) / STEP); let Y, logY; const out = Object.fromEntries(FORMS.map((f) => [f, new Float64Array(COUNT)]));
  const rows = []; stringSpectra(kind, { p, K, a }, (q, M) => { if (q === at) Y = M.slice(); rows.push(Float32Array.from(M)); });
  logY = Y.map((v) => Math.log(v + 1e-7));
  rows.forEach((M, q) => {
    let s = 0, w = 0, l = 0, t = 0;
    for (let i = 0; i < BINS; i++) { const e = Math.abs(Math.log(M[i] + 1e-7) - logY[i]), d = Math.abs(M[i] - Y[i]); s += e; w += e * TILT[i]; l += d; t += d * TILT[i]; }
    out.std[q] = s; out.wlog[q] = w; out.lin[q] = l; out.tilt[q] = t;
  });
  for (const f of FORMS) { const m = Math.max(...out[f]); for (let q = 0; q < COUNT; q++) out[f][q] /= m; }
  return out;
}
const at = (curve, L) => { const u = clamp((L - LOW) / STEP, 0, COUNT - 1.001), i = Math.floor(u); return curve[i] + (u - i) * (curve[i + 1] - curve[i]); };
const slope = (curve, L) => { const i = clamp(Math.floor((L - LOW) / STEP), 0, COUNT - 2); return (curve[i + 1] - curve[i]) / STEP; };
const share = (curve, L0) => { let n = 0, good = 0; for (let i = 0; i < COUNT - 1; i++) { const L = LOW + (i + 0.5) * STEP; if (Math.abs(L - L0) < 2) continue; n++; good += (curve[i + 1] - curve[i]) * (L - L0) > 0; } return good / n; };

/* ---------- 1. marbles ---------- */
(function hero() {
  const forms = ["std", "lin", "tilt"], count = 36, last = 230; let kind = "triangle", curves, marbles, step = last;
  $("hero").innerHTML = forms.map((f) => `<div class="panel form-panel" style="--c:${COLOR[f]}"><div class="panel-title"><span>${CURVE[f]} loss</span><span class="score" id="hero-score-${f}"></span></div><canvas id="hero-${f}" height="230" role="img" aria-label="Marbles on the ${CURVE[f].toLowerCase()} loss"></canvas></div>`).join("");
  const captions = {
    triangle: "Each marble is one guess of a string's delay, and it rolls down the slope of its loss. For a triangle pluck, the log leaves most marbles stranded, and plain linear magnitudes already form a funnel. Now try the flat pluck.",
    flat: "For a flat pluck, removing the log is not enough: both the log and the linear loss are level with a narrow notch at the true delay (dotted line). A weight on the low frequencies opens the funnel, although far starts still fail. The weight on the log loss, not shown, makes an even wider funnel here. Yet once all parameters are learned with this one-spectrum loss, the tilted log finds 3% of flat plucks, against 29% for the tilted linear loss.",
  };
  const cache = {};
  function load() { curves = cache[kind] ||= landscape(kind, TRUTH); $("hero-caption").textContent = captions[kind]; drop(); }
  function drop() {
    const xs = Array.from({ length: count }, (_, i) => LOW + 4 + (HIGH - LOW - 8) * (i + 0.2 + 0.6 * Math.random()) / count);
    marbles = Object.fromEntries(forms.map((f) => [f, xs.map((x) => ({ x, m: 0, v: 0 }))])); step = 0; if (STILL) while (step < last) advance(); paint();
  }
  function advance() {
    step++; const rate = 0.08 + 1.4 * (1 + Math.cos(Math.PI * step / last));
    for (const f of forms) for (const b of marbles[f]) {
      const g = slope(curves[f], b.x); b.m = 0.9 * b.m + 0.1 * g; b.v = 0.99 * b.v + 0.01 * g * g;
      b.x = clamp(b.x - rate * (b.m / (1 - 0.9 ** step)) / (Math.sqrt(b.v / (1 - 0.99 ** step)) + 1e-9), LOW, HIGH);
    }
  }
  function paint() {
    for (const f of forms) {
      const { c, w, h } = begin($(`hero-${f}`)), box = { l: 8, r: w - 8, t: 16, b: h - 34 }, X = (L) => box.l + (L - LOW) / (HIGH - LOW) * (box.r - box.l), Y = (v) => box.b - v * (box.b - box.t);
      const cv = curves[f]; c.fillStyle = COLOR[f] + "1c"; c.beginPath(); c.moveTo(box.l, box.b); for (let i = 0; i < COUNT; i++) c.lineTo(X(LOW + i * STEP), Y(cv[i])); c.lineTo(box.r, box.b); c.fill();
      c.setLineDash([2, 3]); c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(X(TRUTH.L), box.t - 8); c.lineTo(X(TRUTH.L), box.b); c.stroke(); c.setLineDash([]);
      line(c, COUNT, (i) => X(LOW + i * STEP), (i) => Y(cv[i]), COLOR[f], 1.5);
      let won = 0; for (const b of marbles[f]) { const ok = Math.abs(b.x - TRUTH.L) < 0.75; won += ok; dot(c, X(b.x), Y(at(cv, b.x)) - 5, 5, ok ? GOOD : INK); }
      c.strokeStyle = "#aab2bb"; c.beginPath(); c.moveTo(box.l, box.b); c.lineTo(box.r, box.b); c.stroke();
      text(c, "too short", box.l, h - 18, { size: 11 }); text(c, "true delay", X(TRUTH.L), h - 18, { align: "center", size: 11, color: INK }); text(c, "too long", box.r, h - 18, { align: "right", size: 11 });
      const s = $(`hero-score-${f}`); s.textContent = `${won} of ${count} home`; s.className = "score" + (step >= last ? (won > count / 2 ? " win" : " lose") : "");
    }
  }
  segment("hero-pluck", (v) => { kind = v; load(); }); $("hero-drop").addEventListener("click", drop); load();
  forms.forEach((f) => canvasOf($(`hero-${f}`), paint));
  animateWhenVisible($("hero"), () => { if (step < last) { advance(); paint(); } });
})();

/* ---------- 2. the string ---------- */
(function stringSection() {
  const s = { kind: "triangle", L: 150, q: 0.3, K: 0.95, a: 0.3 }, fs = Engine.FS_STRING; let x, position = 0, peak = 1, paintSpec, head = -1, started = 0;
  const p = () => Math.max(3, Math.round(s.q * s.L));
  function build() {
    x = Engine.string(s.kind, s.L, p(), s.K, s.a, Math.round(1.5 * fs)); peak = 1e-9; for (const v of x) peak = Math.max(peak, Math.abs(v)); position = 0;
    $("loop-key").textContent = `L = ${s.L} samples`; $("spec-key").textContent = `about ${Math.round(fs / (s.L + 0.5 + (1 - s.a) / (1 + s.a)))} Hz`;
    paintSpec = drawSpectrogram($("string-spec"), x, fs, 6000); paintSpec(); shapes(); loop();
  }
  function loop() {
    const { c, w, h } = begin($("loop")), cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.32, A = R * 0.42;
    c.strokeStyle = GRID; c.lineWidth = 10; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
    const n = Math.max(1, Math.floor(position)), level = Math.max(...Array.from({ length: s.L }, (_, j) => Math.abs(x[n - j] || 0)), 1e-9) / peak;
    c.strokeStyle = "#236b9e"; c.lineWidth = 2.2; c.beginPath();
    for (let j = 0; j <= s.L; j++) { const v = n - j >= 0 ? x[n - j] / peak : 0, r = R + A * v, t = 2 * Math.PI * j / s.L - Math.PI / 2; const X = cx + r * Math.cos(t), Y = cy + r * Math.sin(t); j ? c.lineTo(X, Y) : c.moveTo(X, Y); }
    c.stroke(); dot(c, cx, cy - R, 6, "#c7783c"); text(c, "filter and pickup", cx + 12, cy - R - 12, { color: "#a35a24" });
    text(c, `trip ${Math.floor(n / s.L) + 1}`, cx, cy - 4, { align: "center", color: INK, size: 15, weight: 600 }); text(c, `${Math.round(100 * level)}% of the peak`, cx, cy + 15, { align: "center" });
  }
  function shapes() {
    const { e } = Engine.pluck(s.kind, s.L, p(), 300);
    canvasOf($("pluck-shape"), () => {
      const { c, w, h } = begin($("pluck-shape")), box = { l: 12, r: w - 12, t: 12, b: h - 22 }, X = (i) => box.l + i / (s.L + 12) * (box.r - box.l), m = (box.t + box.b) / 2, Y = (v) => s.kind === "flat" ? m - v * (m - box.t) : box.b - v * (box.b - box.t);
      c.strokeStyle = "#aab2bb"; c.beginPath(); c.moveTo(box.l, Y(0)); c.lineTo(box.r, Y(0)); c.stroke();
      if (s.kind === "flat") { c.strokeStyle = COLOR.tilt; c.lineWidth = 2; for (let i = 0; i <= s.L; i++) if (Math.abs(e[i]) > 1e-6) { c.beginPath(); c.moveTo(X(i), Y(0)); c.lineTo(X(i), Y(e[i])); c.stroke(); dot(c, X(i), Y(e[i]), 4, COLOR.tilt); } text(c, "impulse", X(0) + 9, Y(1) + 6); text(c, "reflection", X(p()) + 9, Y(-1)); }
      else { line(c, s.L + 12, X, (i) => Y(e[i]), "#c97700", 2.2); text(c, "0", X(0), h - 6, { align: "center", size: 11 }); text(c, "L", X(s.L), h - 6, { align: "center", size: 11 }); }
      text(c, "p", X(p()), h - 6, { align: "center", size: 11, color: INK });
    }); painters.get($("pluck-shape"))();
    const n = 1024, re = new Float64Array(n), im = new Float64Array(n); re.set(e); Engine.fft(re, im, n, -1);
    $("slope-key").textContent = s.kind === "flat" ? "no slope, only notches" : "falls with frequency";
    canvasOf($("pluck-spectrum"), () => {
      const { c, w, h } = begin($("pluck-spectrum")), box = { l: 44, r: w - 8, t: 8, b: h - 22 }, X = (k) => box.l + k / (n / 2) * (box.r - box.l), top = s.kind === "flat" ? 10 : 40, low = top - 90, Y = (v) => box.b - (clamp(v, low, top) - low) / 90 * (box.b - box.t);
      axes(c, box, { X, Y, yt: [top - 10, top - 40, top - 70], yf: (v) => `${v} dB`, xt: [] });
      line(c, n / 2, X, (k) => Y(10 * Math.log10(re[k] ** 2 + im[k] ** 2 + 1e-12)), s.kind === "flat" ? COLOR.tilt : "#c97700", 1.6); text(c, "0", box.l, h - 6, { size: 11 }); text(c, `${(fs / 2000).toFixed(0)} kHz`, box.r, h - 6, { align: "right", size: 11 });
    }); painters.get($("pluck-spectrum"))();
  }
  sliders($("string-sliders"), [
    { key: "L", label: "Loop delay \\(L\\)", min: 67, max: 269, step: 1, format: (v) => `${v} samples` }, { key: "q", label: "Pluck at \\(p/L\\)", min: 0.05, max: 0.5, step: 0.01, format: (v) => v.toFixed(2) },
    { key: "K", label: "Loop gain \\(K\\)", min: 0.7, max: 0.999, step: 0.001, format: (v) => v.toFixed(3) }, { key: "a", label: "All-pass \\(a\\)", min: 0.1, max: 0.9, step: 0.01, format: (v) => v.toFixed(2) },
  ], s, build);
  const drawn = () => Diagrams.show($("string-diagram"), s.kind);
  segment("string-pluck", (v) => { s.kind = v; build(); drawn(); }); drawn();
  $("string-play").addEventListener("click", () => { play(x, fs); position = 0; head = 0; started = performance.now(); });
  build(); canvasOf($("loop"), loop);
  if (!STILL) animateWhenVisible($("loop"), (dt) => {
    position += s.L * dt / 1300; const alive = Math.abs(s.K) ** (position / s.L) > 0.04 && position < 14 * s.L; if (!alive) position = 0; loop();
    if (head >= 0) { const t = (performance.now() - started) / 1000, { c, box } = paintSpec(); if (t > 1.5) { head = -1; paintSpec(); } else { const X = box.l + t / 1.5 * (box.r - box.l); c.strokeStyle = "#fff"; c.lineWidth = 2; c.beginPath(); c.moveTo(X, box.t); c.lineTo(X, box.b); c.stroke(); } }
  });
})();

/* ---------- 3. why ---------- */
(function cancel() {
  const el = $("cancel"), n = 700, top = 0.3 * Math.PI; let input = "slope";
  const w = Array.from({ length: n }, (_, i) => (i + 0.5) / n * top);
  const cx = (r, i = 0) => ({ r, i });
  const loopGain = (v, L, K = 0.85, a = 0.2) => { // |KG / (1 - KG z^L)|
    const mul = (x, y) => cx(x.r * y.r - x.i * y.i, x.r * y.i + x.i * y.r), e = (t) => cx(Math.cos(t), -Math.sin(t)), z = e(v), num = cx(K * (a / 2 + (a + 1) / 2 * z.r + e(2 * v).r / 2), K * ((a + 1) / 2 * z.i + e(2 * v).i / 2)), loop = mul(num, e(v * L));
    return Math.hypot(num.r, num.i) / Math.hypot(1 + a * z.r - loop.r, a * z.i - loop.i);
  };
  const A = w.map((v) => loopGain(v, 60)), B = w.map((v) => loopGain(v, 66));
  const E = { flat: w.map((v) => Math.abs(2 * Math.sin(v * 21 / 2))), slope: w.map((v) => 0.12 / (4 * Math.sin(v / 2) ** 2 + 0.01)), impulse: w.map(() => 1) }; let shown = E.slope.slice(), from, t = 1;
  function paint() {
    const { c, w: width, h } = begin(el), l = 12, r = width - 10, X = (i) => l + i / (n - 1) * (r - l), rows = [[24, 128], [160, 222], [256, 316]];
    const db = (v) => 20 * Math.log10(v + 1e-4), Y1 = (v) => rows[0][1] - clamp((db(v) + 34) / 62, 0, 1) * (rows[0][1] - rows[0][0]);
    text(c, "Two strings, in dB", l, 15, { color: INK, weight: 600 }); text(c, "input", r - (width < 420 ? 84 : 116), 15, { align: "right", color: "#8d979f" }); text(c, "- -", r - (width < 420 ? 116 : 150), 15, { align: "right", color: "#8d979f" }); text(c, "target", r - (width < 420 ? 40 : 62), 15, { align: "right" }); text(c, "model", r, 15, { align: "right", color: "#236b9e" });
    line(c, n, X, (i) => Y1(shown[i]), "#c3cad1", 1.2, [4, 3]); line(c, n, X, (i) => Y1(A[i] * shown[i]), MUTED, 1.4); line(c, n, X, (i) => Y1(B[i] * shown[i]), "#236b9e", 1.4);
    const linear = A.map((v, i) => (B[i] - v) * shown[i]), log = A.map((v, i) => Math.log(B[i] / v)), ml = Math.max(...linear.map(Math.abs)), mg = Math.max(...log.map(Math.abs));
    [[linear, ml, "Linear difference: keeps the input's shape", COLOR.lin], [log, mg, "Log difference: the input is gone", COLOR.std]].forEach(([d, m, label, color], k) => {
      const [y0, y1] = rows[k + 1], mid = (y0 + y1) / 2, Y = (v) => mid - v / m * (y1 - y0) / 2; text(c, label, l, y0 - 8, { color: INK, weight: 600 });
      c.fillStyle = color + "40"; c.beginPath(); c.moveTo(l, mid); d.forEach((v, i) => c.lineTo(X(i), Y(v))); c.lineTo(r, mid); c.fill(); line(c, n, X, (i) => Y(d[i]), color, 1.4);
    });
    text(c, "frequency →", r, h - 2, { align: "right", size: 11 });
  }
  segment("cancel-input", (v) => { input = v; from = shown.slice(); t = STILL ? 0.999 : 0; if (STILL) { shown = E[v].slice(); paint(); } });
  canvasOf(el, paint);
  animateWhenVisible(el, (dt) => { if (t >= 1 || !from) return; t = Math.min(1, t + dt / 600); const u = t * t * (3 - 2 * t); shown = from.map((v, i) => v ** (1 - u) * (E[input][i] + 1e-6) ** u); paint(); });
})();

(function lobes() {
  const el = $("lobes"), K = 0.9, M = 4, choose = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = r * (n - k + i) / i; return r; }; let delta = 0, timer;
  const terms = 60, nodes = 256, S = (d) => { let s = 0; for (let m = 1; m < terms; m++) { let q = 0; for (let i = 0; i < nodes; i++) { const v = (i + 0.5) * Math.PI / nodes; q += Math.cos(v / 2) ** (2 * m) * (1 - Math.cos(v * m * d)); } s += K ** (2 * m) / (m * m) * q / nodes; } return s; };
  const values = Array.from({ length: 17 }, (_, i) => S(i - 8)), P = values[0];
  function paint() {
    const { c, w, h } = begin(el), small = w < 480, right = small ? w * 0.6 : w * 0.62, l = small ? 26 : 62, X = (v) => l + (v + 34) / 72 * (right - l), rowH = (h - 50) / M;
    text(c, small ? "Target and model" : "Lobes of the target and the model", 4, 14, { color: INK, weight: 600 });
    for (let m = 1; m <= M; m++) {
      const base = 22 + m * rowH - 6, H = rowH - 20, max = Math.max(...Array.from({ length: m + 1 }, (_, j) => choose(m, j)));
      c.strokeStyle = GRID; c.lineWidth = 1; c.beginPath(); c.moveTo(l, base); c.lineTo(right, base); c.stroke(); text(c, small ? `${m}` : `near ${m === 1 ? "" : m}L`, 4, base - 4, { size: 11 });
      const wide = Math.max(3, X(1) - X(0) - 1);
      for (const [shift, color] of [[0, "#8b95a0"], [m * delta, "#236b9e"]]) for (let j = 0; j <= m; j++) { const x = X(shift + j), y = choose(m, j) / max * H; if (x < l - 2 || x > right) continue; c.fillStyle = color + "b0"; c.fillRect(x - wide / 2, base - y, wide, y); }
      for (let j = 0; j <= m; j++) { const o = j - m * delta; if (o >= 0 && o <= m) { const y = Math.min(choose(m, j), choose(m, o)) / max * H; c.fillStyle = GOOD; c.fillRect(X(j) - wide / 2, base - y, wide, y); } }
      if (m * Math.abs(delta) > 34) text(c, m * delta > 0 ? "→" : "←", m * delta > 0 ? right - 4 : l + 4, base - 6, { align: "center", color: "#236b9e", size: 15 });
    }
    text(c, "green: overlap", l, h - 6, { size: 11, color: GOOD }); 
    const box = { l: right + 34, r: w - 10, t: 34, b: h - 48 }, U = (d) => box.l + (d + 8) / 16 * (box.r - box.l), Y = (v) => box.b - v * (box.b - box.t);
    text(c, "Log distance", box.l - 20, 14, { color: INK, weight: 600 }); axes(c, box, { X: U, Y, xt: [-8, 0, 8], yt: [0, 0.5, 1], xl: "error Δ" });
    line(c, 17, (i) => U(i - 8), (i) => Y(values[i] / P), COLOR.std, 1.5); values.forEach((v, i) => dot(c, U(i - 8), Y(v / P), 2.6, COLOR.std, null)); dot(c, U(delta), Y(values[delta + 8] / P), 7, INK);
  }
  const set = (d) => { delta = d; $("lobe-delta").value = d; $("lobe-out").textContent = (d > 0 ? "+" : "") + d; paint(); };
  const stop = () => { clearInterval(timer); timer = 0; $("lobe-play").textContent = "Slide it"; };
  $("lobe-delta").addEventListener("input", (e) => { stop(); set(+e.target.value); });
  $("lobe-play").addEventListener("click", () => { if (timer) return stop(); $("lobe-play").textContent = "Stop"; let d = -8; set(d); timer = setInterval(() => { if (++d > 8) return stop(); set(d); }, 420); });
  canvasOf(el, paint); set(0);
})();

(function weight() {
  const el = $("weight"), n = 700, lo = 0.004, w = Array.from({ length: n }, (_, i) => lo * (Math.PI / lo) ** (i / (n - 1))), cache = {}; let kind = "flat", on = false, u = 0;
  const p = TRUTH.p, L = TRUTH.L, spectrum = {
    flat: (v) => Math.abs(2 * Math.sin(v * p / 2)),
    triangle: (v) => { const r = (L - p) - L * Math.cos(v * p) + p * Math.cos(v * L), i = L * Math.sin(v * p) - p * Math.sin(v * L); return Math.hypot(r, i) / (p * (L - p)) / (4 * Math.sin(v / 2) ** 2); } };
  const db = (y) => { const m = Math.max(...y); return y.map((v) => 20 * Math.log10(v / m + 1e-9)); }, W0 = w.map((v) => 1 / (v * v + Engine.WC ** 2)), WD = db(W0);
  const S = Object.fromEntries(Object.entries(spectrum).map(([k, f]) => { const e = w.map(f); return [k, [db(e), db(e.map((v, i) => v * W0[i]))]]; }));
  function paint() {
    const { c, w: width, h } = begin(el), l = 34, r = width - 10, X = (i) => l + i / (n - 1) * (r - l), top = { t: 26, b: 176 }, Y = (v) => top.t - clamp(v, -90, 0) / 90 * (top.b - top.t), [a, b] = S[kind], mix = a.map((v, i) => v + u * (b[i] - v)), color = u > 0.5 ? COLOR.tilt : COLOR.lin;
    text(c, u > 0.5 ? "Pluck × weight, in dB" : "Spectrum of the pluck, in dB", 6, 14, { color: INK, weight: 600 }); text(c, "- - weight W", r, 14, { align: "right", color: COLOR.tilt });
    for (const v of [0, -30, -60, -90]) { c.strokeStyle = GRID; c.lineWidth = 1; c.beginPath(); c.moveTo(l, Y(v)); c.lineTo(r, Y(v)); c.stroke(); text(c, `${v}`, l - 5, Y(v), { align: "right", base: "middle", size: 10 }); }
    c.fillStyle = color + "22"; c.beginPath(); c.moveTo(l, top.b); mix.forEach((v, i) => c.lineTo(X(i), Y(v))); c.lineTo(r, top.b); c.fill();
    if (u > 0) { c.globalAlpha = 0.45; line(c, n, X, (i) => Y(a[i]), "#8d979f", 1); c.globalAlpha = 1; }
    line(c, n, X, (i) => Y(mix[i]), color, 1.4); c.globalAlpha = on ? 1 : 0.4; line(c, n, X, (i) => Y(WD[i]), COLOR.tilt, 1.6, [6, 4]); c.globalAlpha = 1;
    text(c, "low frequencies", l, top.b + 15, { size: 11 }); text(c, "high →", r, top.b + 15, { align: "right", size: 11 });
    const box = { l, r, t: 232, b: h - 32 }, curves = cache[kind], XL = (q) => box.l + (q - LOW) / (HIGH - LOW) * (box.r - box.l); text(c, u > 0.5 ? "Tilted linear loss" : "Linear loss", 6, 218, { color: INK, weight: 600 });
    axes(c, box, { X: XL, Y: (v) => box.b - v * (box.b - box.t), xt: [70, L, 210, 260], yt: [0, 1], xl: "" }); text(c, "loop delay L of the model", (box.l + box.r) / 2 + 30, h - 3, { align: "center", size: 11 });
    if (curves) { const y = (i) => box.b - (curves.lin[i] + u * (curves.tilt[i] - curves.lin[i])) * (box.b - box.t); c.fillStyle = color + "1c"; c.beginPath(); c.moveTo(box.l, box.b); for (let i = 0; i < COUNT; i++) c.lineTo(XL(LOW + i * STEP), y(i)); c.lineTo(box.r, box.b); c.fill(); line(c, COUNT, (i) => XL(LOW + i * STEP), y, color, 1.6); }
  }
  const load = () => { cache[kind] ||= landscape(kind, TRUTH); paint(); };
  segment("weight-pluck", (v) => { kind = v; load(); }); segment("weight-on", (v) => { on = v === "on"; if (STILL) u = +on; paint(); });
  canvasOf(el, paint); onceVisible(el, load); animateWhenVisible(el, (dt) => { const goal = +on; if (u === goal) return; u = clamp(u + Math.sign(goal - u) * dt / 700, 0, 1); paint(); });
})();

/* ---------- 4. losses ---------- */
(function losses() {
  const el = $("landscape"), s = { ...TRUTH, kind: "flat" }, on = new Set(FORMS); let model = 180, curves, shares, queued;
  $("loss-chips").innerHTML = FORMS.map((f) => `<button type="button" data-form="${f}" aria-pressed="true" style="--c:${COLOR[f]}">${CURVE[f]}</button>`).join("");
  $("loss-chips").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const f = b.dataset.form; on.has(f) ? on.delete(f) : on.add(f); b.setAttribute("aria-pressed", on.has(f)); paint(); });
  const geometry = (w, h) => ({ l: w < 560 ? 86 : 112, r: w - 12, t: 14, b: h - 146 });
  function compute() { curves = landscape(s.kind, s); shares = Object.fromEntries(FORMS.map((f) => [f, share(curves[f], s.L)])); paint(); }
  function paint() {
    if (!curves) return; const { c, w, h } = begin(el), box = geometry(w, h), X = (L) => box.l + (L - LOW) / (HIGH - LOW) * (box.r - box.l), Y = (v) => box.b - v * (box.b - box.t) / 1.04;
    axes(c, box, { X, Y, xt: [70, 105, 140, 175, 210, 245], yt: [0, 0.5, 1], xl: "" }); text(c, "Loss / maximum", box.l + 4, box.t + 4, { size: 11 });
    c.setLineDash([2, 3]); c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(X(s.L), box.t); c.lineTo(X(s.L), h - 6); c.stroke(); c.setLineDash([]);
    for (const f of FORMS) if (on.has(f)) line(c, COUNT, (i) => X(LOW + i * STEP), (i) => Y(curves[f][i]), COLOR[f], f === "std" ? 1.2 : 1.9);
    c.strokeStyle = "#236b9e"; c.lineWidth = 2; c.beginPath(); c.moveTo(X(model), box.t); c.lineTo(X(model), h - 6); c.stroke();
    for (const f of FORMS) if (on.has(f)) dot(c, X(model), Y(at(curves[f], model)), 5, COLOR[f]);
    const top = box.b + 36; text(c, "Does the slope point to the truth?", box.l, top - 8, { size: 11 }); text(c, "L", box.r, top - 8, { size: 12, align: "right", color: INK });
    FORMS.forEach((f, k) => {
      const y = top + k * 26; c.globalAlpha = on.has(f) ? 1 : 0.25; text(c, CURVE[f], box.l - 8, y + 7, { align: "right", color: INK, size: 11 }); text(c, `${Math.round(100 * shares[f])}%`, box.l - 8, y + 19, { align: "right", size: 10 });
      for (let i = 0; i < COUNT - 1; i++) { const L = LOW + (i + 0.5) * STEP; c.fillStyle = (curves[f][i + 1] - curves[f][i]) * (L - s.L) > 0 ? "#5aa877" : BAD; c.fillRect(X(LOW + i * STEP), y, X(LOW + (i + 1) * STEP) - X(LOW + i * STEP) + 0.4, 18); }
      const d = -Math.sign(slope(curves[f], model)), mx = X(model); c.fillStyle = INK; c.beginPath(); c.moveTo(mx + d * 13, y + 9); c.lineTo(mx + d * 3, y + 3); c.lineTo(mx + d * 3, y + 15); c.fill(); c.globalAlpha = 1;
    });
    const off = model - s.L, right = FORMS.filter((f) => slope(curves[f], model) * off > 0).map((f) => CURVE[f].toLowerCase()); el.setAttribute("aria-valuenow", model);
    $("loss-readout").innerHTML = Math.abs(off) < 0.5 ? "<strong>The model is at the true delay.</strong> Every loss is zero here." : `The model is <strong>${Math.abs(off).toFixed(0)} samples too ${off > 0 ? "long" : "short"}</strong>. Right here, ${right.length ? `the ${right.join(", ").replace(/, ([^,]*)$/, " and $1")} loss${right.length > 1 ? "es push" : " pushes"} it the right way` : "every loss pushes it the wrong way"}. The percentages count this over all delays.`;
    $("loss-letter").textContent = LETTER[s.kind]; $("loss-note").hidden = s.kind !== "flat"; soon();
  }
  const LETTER = { // the letter's Fig. 1(d)
    triangle: "These percentages are for this one string. On average over the letter's 32 triangle plucks, the slope points to the truth at 55% of the delays with the log, 80% with the tilted log, 81% with the linear and 92% with the tilted linear loss. A coin toss gives 50%.",
    flat: "These percentages are for this one string. On average over the letter's 32 flat plucks, the slope points to the truth at 49% of the delays with the log, 74% with the tilted log, 50% with the linear and 64% with the tilted linear loss. A coin toss gives 50%." };
  let hearing; const soon = () => { clearTimeout(hearing); hearing = setTimeout(() => { for (const [id, L] of [["loss-target-spec", s.L], ["loss-model-spec", model]]) { const x = Engine.string(s.kind, L, s.p, s.K, s.a, 9000); drawSpectrogram($(id), x, Engine.FS_STRING, 2000, 1024)(); } }, 120); };
  let cost = 0, wait; const later = () => { // a slow device redraws once the slider rests
    clearTimeout(wait); if (cost > 80) { wait = setTimeout(() => { const t = performance.now(); compute(); cost = performance.now() - t; }, 140); return; }
    if (queued) return; queued = requestAnimationFrame(() => { queued = 0; const t = performance.now(); compute(); cost = performance.now() - t; }); };
  const refresh = sliders($("loss-sliders"), [
    { key: "L", label: "True delay \\(L_0\\)", min: 80, max: 250, step: 1, format: (v) => `${v} samples` }, { key: "p", label: "Pluck at \\(p\\)", min: 5, max: 65, step: 1, format: (v) => `${v} samples` },
    { key: "K", label: "Loop gain \\(K\\)", min: 0.7, max: 0.95, step: 0.01, format: (v) => v.toFixed(2) }, { key: "a", label: "All-pass \\(a\\)", min: 0.1, max: 0.9, step: 0.05, format: (v) => v.toFixed(2) },
  ], s, later);
  segment("loss-pluck", (v) => { s.kind = v; later(); });
  const move = (e) => { const b = el.getBoundingClientRect(), g = geometry(b.width, +el.dataset.h); model = Math.round(clamp(LOW + (e.clientX - b.left - g.l) / (g.r - g.l) * (HIGH - LOW), LOW, HIGH)); paint(); };
  el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); move(e); }); el.addEventListener("pointermove", (e) => { if (e.buttons) move(e); });
  el.addEventListener("keydown", (e) => { const d = { ArrowLeft: -1, ArrowRight: 1, PageDown: -10, PageUp: 10 }[e.key]; if (d) { e.preventDefault(); model = clamp(model + d, LOW, HIGH); paint(); } });
  const hear = (L) => play(Engine.string(s.kind, L, s.p, s.K, s.a, 18000), Engine.FS_STRING);
  $("loss-target").addEventListener("click", () => hear(s.L)); $("loss-model").addEventListener("click", () => hear(model));
  canvasOf(el, paint); onceVisible(el, compute); refresh();
})();

/* ---------- delay models ---------- */
const NOISE = Float64Array.from(DATA.noise, (v) => v / 1e4), INPUT = { impulse: Float64Array.of(1), noise: NOISE };
const MODELS = {
  triangle: { name: "Triangle pluck", string: true }, flat: { name: "Flat pluck", string: true },
  reflection: { name: "Reflection", text: "One copy of the sound comes back once, as from a wall.", D: 2400, g: 0.7, d: 0 },
  echo: { name: "Echo", text: "The delayed sound is fed back, so it repeats and fades.", D: 2400, g: 0.7, d: 0 },
  schroeder: { name: "Schroeder comb", text: "An echo so short that the repeats blend. It is the building block of classic digital reverberation.", D: 760, start: 830, g: 0.88, d: 0 },
  damped: { name: "Damped comb", text: "A Schroeder comb with a low-pass filter in the loop: each repeat is duller than the last, as in a real room.", D: 760, start: 830, g: 0.88, d: 0.3 },
  pitch_predictor: { name: "Pitch predictor", text: "The long-term predictor of speech codecs. Its delay is the period of the voice.", D: 150, g: 0.75, d: 0 },
};
const EFFECTS = Object.keys(MODELS).filter((k) => !MODELS[k].string);
const ms = (D) => `${(D / 16).toFixed(D < 400 ? 1 : 0)} ms`;

/* ---------- 5. live descent ---------- */
const live = (function () {
  const fsOf = () => (MODELS[model].string ? Engine.FS_STRING : Engine.FS_EFFECT), isString = () => MODELS[model].string;
  let model = "triangle", input = "impulse", truth, start, run = 0, fits = {}, map, mapRun = 0, workers = [], mapWorkers = [], refresh = () => {}, tally = {}, active = false, debounce, visible = false;
  const defaults = { triangle: [{ L: 140, p: 42, K: 0.92, a: 0.4 }, { L: 195, p: 80 }], flat: [{ L: 140, p: 42, K: 0.85, a: 0.4 }, { L: 175, p: 60 }] };
  $("live-models").innerHTML = `<div class="seg wrap" id="live-model" role="group" aria-label="Model">${Object.entries(MODELS).map(([k, m]) => `<button type="button" data-value="${k}" aria-pressed="${k === model}">${m.name}</button>`).join("")}</div>`;
  $("live-panels").innerHTML = FORMS.map((f) => `<div class="panel form-panel" style="--c:${COLOR[f]}"><div class="panel-title"><span>${NAME[f]}</span><span class="score" id="live-score-${f}"></span></div><canvas class="pick" id="live-map-${f}" height="190" role="img" aria-label="Path of the ${NAME[f].toLowerCase()} fit on its loss"></canvas><canvas id="live-spec-${f}" height="84" role="img" aria-label="Spectrogram of the ${NAME[f].toLowerCase()} fit"></canvas><p class="live-values" id="live-values-${f}"></p><p class="live-values letter-rate" id="live-letter-${f}"></p><button type="button" class="link-button" id="live-play-${f}">▶ Play this fit</button></div>`).join("");
  const longer = (o) => isString() ? Engine.string(model, Math.round(o.L), Math.round(o.p), o.K, o.a, 20000) : Engine.effect(model, INPUT[input], Math.round(o.D), o.g, o.d);
  const startState = () => (isString() ? { ...start, K: 0.9, a: 0.5 } : { ...start, g: 0.495, d: model === "damped" ? 0.9 * 0.2689 : 0 });
  const range = () => (isString() ? [LOW, HIGH] : Engine.EFFECTS[model].D), P_MAX = 135;
  const top = () => (isString() ? (model === "triangle" ? 2000 : 5000) : 8000), size = () => (isString() ? 1024 : 512);

  function spec(el, o, img) { const x = isString() ? longer(o).subarray(0, 9000) : longer(o); img ||= spectrogram(x, fsOf(), top(), size()); drawSpectrogram(el, x, fsOf(), top(), size(), img)(); return img; }
  function reset() { // new target or start: forget the finished fits
    stop(); fits = Object.fromEntries(FORMS.map((f) => [f, { path: [startState()], losses: [], step: 0 }]));
    FORMS.forEach((f) => { $(`live-score-${f}`).textContent = tally[f] ? `${tally[f][0]} of ${tally[f][1]} runs` : ""; $(`live-score-${f}`).className = "score"; values(f); paint(f); });
    $("live-status").textContent = ""; FORMS.forEach((f) => { $(`live-play-${f}`).textContent = "▶ Play the start"; });
    FORMS.forEach((f) => { $(`live-letter-${f}`).textContent = `In the letter: ${Math.round(isString() ? DATA.strings[model].mr[f][0] : DATA.effects[f][model][input])}% of fits`; });
  }
  function setup(changed) {
    clearTimeout(debounce);
    if (changed !== "start") { spec($("live-target-spec"), truth); debounce = setTimeout(computeMap, 250); map = null; }
    const same = spec($("live-start-spec"), startState());
    reset(); FORMS.forEach((f) => spec($(`live-spec-${f}`), startState(), same));
  }
  function controls() {
    const [lo, hi] = range(), delay = (v) => (isString() ? `${v} samples` : `${v} (${ms(v)})`), g = !isString() && Engine.EFFECTS[model].g;
    const target = isString() ? [
      { key: "L", label: "Loop delay \\(L\\)", min: lo + 3, max: hi - 3, step: 1, format: delay }, { key: "p", label: "Pluck at \\(p\\)", min: 5, max: P_MAX, maxOf: (s) => Math.floor(s.L / 2), step: 1, format: (v) => `${v} samples` },
      { key: "K", label: "Loop gain \\(K\\)", min: 0.7, max: 0.999, step: 0.001, format: (v) => v.toFixed(3) }, { key: "a", label: "All-pass \\(a\\)", min: 0.1, max: 0.9, step: 0.01, format: (v) => v.toFixed(2) }] : [
      { key: "D", label: "Delay \\(D\\)", min: lo + 1, max: hi - 1, step: 1, format: delay }, { key: "g", label: "Gain \\(g\\)", min: g[0], max: g[1], step: 0.01, format: (v) => v.toFixed(2) },
      ...(model === "damped" ? [{ key: "d", label: "Damping \\(d\\)", min: 0.1, max: 0.5, step: 0.01, format: (v) => v.toFixed(2) }] : [])];
    const begin = isString() ? [
      { key: "L", label: "Loop delay \\(L\\)", min: lo, max: hi, step: 1, format: delay }, { key: "p", label: "Pluck at \\(p\\)", min: 3, max: P_MAX, maxOf: (s) => Math.min(P_MAX, s.L - 3), step: 1, format: (v) => `${v} samples` }] : [
      { key: "D", label: "Delay \\(D\\)", min: lo, max: hi, step: 1, format: delay }];
    const r1 = sliders($("live-target-sliders"), target, truth, () => { if (isString()) truth.p = Math.min(truth.p, Math.floor(truth.L / 2)); setup("truth"); });
    const r2 = sliders($("live-start-sliders"), begin, start, () => { if (isString()) start.p = Math.min(start.p, start.L - 3); setup("start"); });
    refresh = () => { r1(); r2(); };
  }
  function choose(name, keepInput) {
    model = name; tally = {}; const m = MODELS[name], [lo, hi] = range(); $("live-input-row").hidden = !!m.string; setModel(name); $("live-diagram-name").textContent = m.name; Diagrams.show($("live-diagram"), name); if (keepInput) { input = keepInput; setInput(input); }
    if (m.string) [truth, start] = structuredClone(defaults[name]); else { truth = { D: m.D, g: m.g, d: m.d }; start = { D: m.start || Math.round(m.D + (hi - lo) * 0.14) }; }
    $("live-caption").innerHTML = m.string ? "The maps show each loss over the loop delay \\(L\\) (across) and the plucking position \\(p\\) (up); dark is low, and \\(K\\) and \\(a\\) are held at the truth. The cross marks the truth and the ring the start: tap a map to move it. Below each map is the spectrogram of the current fit." + (name === "triangle" ? " For a triangle, \\(p\\) and \\(L-p\\) sound the same, so there are two crosses." : "")
      : "Each curve is the loss against the delay \\(D\\), at whole-number delays and the true gain. The trail below it shows the path of the fit, with time running down. The slope in \\(D\\) is taken between the two neighboring whole numbers. Tap a curve to move the start.";
    typeset($("live-caption")); controls(); if (visible) setup();
  }
  /* maps */
  function grid() {
    const [lo, hi] = range();
    if (!isString()) { const n = 150, xs = new Set([truth.D, truth.D - 1, truth.D + 1]); for (let i = 0; i < n; i++) xs.add(Math.round(lo + (hi - lo) * i / (n - 1))); return { xs: [...xs].sort((a, b) => a - b), ys: [0] }; }
    const near = (min, max, step, t) => { const v = []; for (let x = t - Math.floor((t - min) / step) * step; x <= max; x += step) v.push(x); return v; };
    return { xs: near(lo, hi, 5, truth.L), ys: near(3, P_MAX, 6, truth.p) };
  }
  function computeMap() {
    const id = ++mapRun, { xs, ys } = grid(), points = []; map = { id, xs, ys, v: FORMS.map(() => new Float64Array(xs.length * ys.length).fill(NaN)) };
    ys.forEach((y, j) => xs.forEach((x, i) => { if (!isString() || y <= x - 3) points.push([j * xs.length + i, x, y]); }));
    if (isString()) for (let i = points.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [points[i], points[j]] = [points[j], points[i]]; }
    if (!mapWorkers.length) mapWorkers = Array.from({ length: clamp((navigator.hardwareConcurrency || 4) - 1, 1, 4) }, () => { const w = new Worker("worker.js"); w.onmessage = onMap; return w; });
    const base = isString() ? { kind: model } : { name: model, input: INPUT[input] };
    mapWorkers.forEach((w, k) => w.postMessage({ type: "map", run: id, ...base, truth: { ...truth }, points: points.filter((_, i) => i % mapWorkers.length === k) }));
  }
  function onMap({ data }) { if (!map || data.run !== map.id) return; for (const [i, ...v] of data.out) v.forEach((x, k) => (map.v[k][i] = x)); map.image = null; FORMS.forEach(paint); }
  function image(k) { // dark: low loss
    const { xs, ys, v } = map, im = document.createElement("canvas"); im.width = xs.length; im.height = ys.length; const c = im.getContext("2d"), d = c.createImageData(xs.length, ys.length), ok = v[k].filter((x) => !Number.isNaN(x)), max = Math.max(...ok), rgb = [1, 3, 5].map((i) => parseInt(COLOR[FORMS[k]].slice(i, i + 2), 16));
    for (let j = 0; j < ys.length; j++) for (let i = 0; i < xs.length; i++) {
      const x = v[k][j * xs.length + i], o = 4 * ((ys.length - 1 - j) * xs.length + i); if (Number.isNaN(x)) { d.data.set([244, 246, 248, 255], o); continue; }
      const t = x / max; d.data.set(rgb.map((q) => t < 0.5 ? 20 + (q - 20) * t * 2 : q + (250 - q) * (t - 0.5) * 2).concat(255), o);
    }
    c.putImageData(d, 0, 0); return im;
  }
  const box = (w, h) => ({ l: 30, r: w - 6, t: 6, b: h - 20 });
  function paint(f) {
    const el = $(`live-map-${f}`), k = FORMS.indexOf(f), { c, w, h } = begin(el), b = box(w, h), [lo, hi] = range(), X = (v) => b.l + (v - lo) / (hi - lo) * (b.r - b.l), fit = fits[f]; if (!fit) return;
    if (isString()) {
      const Y = (v) => b.b - (v - 3) / (P_MAX - 3) * (b.b - b.t); c.fillStyle = "#f4f6f8"; c.fillRect(b.l, b.t, b.r - b.l, b.b - b.t);
      if (map) { map.image ||= {}; const im = (map.image[f] ||= image(k)), { xs, ys } = map, hx = (xs[1] - xs[0]) / 2, hy = (ys[1] - ys[0]) / 2; c.save(); c.beginPath(); c.rect(b.l, b.t, b.r - b.l, b.b - b.t); c.clip(); c.imageSmoothingEnabled = false; c.drawImage(im, X(xs[0] - hx), Y(ys.at(-1) + hy), X(xs.at(-1) + hx) - X(xs[0] - hx), Y(ys[0] - hy) - Y(ys.at(-1) + hy)); c.restore(); }
      const cross = (x, y) => { for (const [s, q] of [["#fff", 4.5], [INK, 2]]) { c.strokeStyle = s; c.lineWidth = q; c.beginPath(); c.moveTo(X(x) - 6, Y(y) - 6); c.lineTo(X(x) + 6, Y(y) + 6); c.moveTo(X(x) + 6, Y(y) - 6); c.lineTo(X(x) - 6, Y(y) + 6); c.stroke(); } };
      line(c, fit.path.length, (i) => X(fit.path[i].L), (i) => Y(fit.path[i].p), "#fff", 3.6); line(c, fit.path.length, (i) => X(fit.path[i].L), (i) => Y(fit.path[i].p), INK, 1.5);
      cross(truth.L, truth.p); if (model === "triangle" && truth.L - truth.p <= P_MAX) cross(truth.L, truth.L - truth.p);
      const s = fit.path[0], e = fit.path.at(-1); dot(c, X(s.L), Y(s.p), 6, "#ffffffb0", INK, 2); if (fit.path.length > 1) dot(c, X(e.L), Y(e.p), 5.5, fit.found?.both ? GOOD : INK);
      text(c, "p", 14, b.t + 10, { size: 11 }); text(c, `${P_MAX}`, b.l - 4, b.t + 24, { align: "right", size: 10 }); text(c, "3", b.l - 4, b.b, { align: "right", size: 10 });
    } else {
      const mid = b.t + (b.b - b.t) * 0.56, v = map?.v[k], ok = v ? [...v].filter((x) => !Number.isNaN(x)) : [], max = Math.max(...ok, 1e-12), Y = (q) => mid - q / max * (mid - b.t - 4), T = (i) => mid + 8 + i * 10 / (Engine.EFFECTS[model].steps) * (b.b - mid - 12);
      c.setLineDash([2, 3]); c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(X(truth.D), b.t); c.lineTo(X(truth.D), b.b); c.stroke(); c.setLineDash([]);
      if (map) { const known = map.xs.map((x, i) => [x, v[i]]).filter((q) => !Number.isNaN(q[1])); line(c, known.length, (i) => X(known[i][0]), (i) => Y(known[i][1]), COLOR[f], 1.7); }
      line(c, fit.path.length, (i) => X(fit.path[i].D), T, INK, 1.5); const s = fit.path[0], e = fit.path.at(-1); dot(c, X(s.D), T(0), 6, "#fff", INK, 2); if (fit.path.length > 1) dot(c, X(e.D), T(fit.path.length - 1), 5.5, fit.found?.both ? GOOD : INK);
      text(c, "loss", 2, b.t + 10, { size: 10 }); text(c, "time", 2, mid + 14, { size: 10 }); text(c, "↓", 8, mid + 28, { size: 12 });
    }
    text(c, `${lo}`, b.l, h - 6, { size: 10 }); text(c, isString() ? "L" : "D", (b.l + b.r) / 2, h - 6, { size: 11, align: "center" }); text(c, `${hi}`, b.r, h - 6, { size: 10, align: "right" });
  }
  function values(f) {
    const o = fits[f].path.at(-1), t = truth; $(`live-values-${f}`).textContent = isString() ? `L ${o.L.toFixed(1)} (true ${t.L}), p ${o.p.toFixed(1)} (${t.p}), K ${o.K.toFixed(2)}, a ${o.a.toFixed(2)}` : `D ${o.D.toFixed(1)} (true ${t.D}), g ${o.g.toFixed(2)} (${t.g.toFixed(2)})${model === "damped" ? `, d ${o.d.toFixed(2)}` : ""}`;
  }
  /* runs */
  function stop() { if (!active) return; active = false; run++; workers.forEach((w) => w.postMessage({ type: "stop" })); $("live-run").textContent = "Run all four"; $("live-status").textContent = "Stopped."; }
  function go() {
    if (active) return stop(); reset(); if (!map) { clearTimeout(debounce); computeMap(); } active = true; FORMS.forEach((f) => { $(`live-play-${f}`).textContent = "▶ Play this fit"; }); const id = ++run; let left = FORMS.length; $("live-run").textContent = "Stop";
    if (!workers.length) workers = FORMS.map(() => new Worker("worker.js"));
    FORMS.forEach((f, k) => {
      const w = workers[k], fit = fits[f]; let painted = 0;
      w.onmessage = ({ data }) => {
        if (id !== run) return; fit.path.push(...data.states); fit.step = data.step; paint(f); values(f);
        const s = $(`live-score-${f}`); s.textContent = `step ${data.step.toLocaleString("en-US")} of ${data.steps.toLocaleString("en-US")}`; const now = performance.now(); if (now - painted > 350 || data.done) { painted = now; spec($(`live-spec-${f}`), data.state); }
        if (data.done) {
          fit.found = data.found; s.textContent = data.found.both ? "found it" : data.found.delay && isString() ? "loop only" : "missed"; s.className = "score " + (data.found.both ? "win" : "lose"); paint(f);
          if (!--left) { FORMS.forEach((q) => { tally[q] ||= [0, 0]; tally[q][1]++; tally[q][0] += fits[q].found.both; }); active = false; $("live-run").textContent = "Run all four"; const n = tally[f][1]; $("live-status").textContent = `After ${n} run${n > 1 ? "s" : ""}: ` + FORMS.map((q) => `${NAME[q].toLowerCase()} ${tally[q][0]}`).join(", ") + ". Try another start."; }
        }
      };
      w.postMessage({ type: "fit", run: id, form: f, ...(isString() ? { kind: model } : { name: model, input: INPUT[input] }), truth: { ...truth }, start: { ...start } });
    });
    $("live-status").textContent = isString() ? "1,500 steps each. This takes some seconds." : `${Engine.EFFECTS[model].steps.toLocaleString("en-US")} steps each. This can take a minute.`;
  }
  const setModel = segment("live-model", choose), setInput = segment("live-input", (v) => { input = v; tally = {}; setup(); });
  $("live-run").addEventListener("click", go);
  $("live-target-play").addEventListener("click", () => play(longer(truth), fsOf())); $("live-start-play").addEventListener("click", () => play(longer(startState()), fsOf()));
  FORMS.forEach((f) => {
    $(`live-play-${f}`).addEventListener("click", () => play(longer(fits[f].path.at(-1)), fsOf()));
    $(`live-map-${f}`).addEventListener("click", (e) => {
      const r = e.currentTarget.getBoundingClientRect(), b = box(r.width, r.height), [lo, hi] = range(), v = clamp(Math.round(lo + (e.clientX - r.left - b.l) / (b.r - b.l) * (hi - lo)), lo, hi);
      if (isString()) { start.L = v; start.p = clamp(Math.round(3 + (b.b - (e.clientY - r.top)) / (b.b - b.t) * (P_MAX - 3)), 3, Math.min(P_MAX, v - 3)); } else start.D = v; refresh(); setup("start");
    });
    canvasOf($(`live-map-${f}`), () => fits[f] && paint(f));
  });
  const randomStart = () => { const [lo, hi] = range(); if (isString()) { start.L = pick(lo, hi); start.p = pick(3, Math.min(P_MAX, start.L - 3)); } else start.D = pick(lo, hi); };
  $("live-random").addEventListener("click", () => { randomStart(); refresh(); setup("start"); });
  $("live-new").addEventListener("click", () => {
    const [lo, hi] = range(); if (isString()) { const T = DATA.targets[model]; [truth.L, truth.p, truth.K, truth.a] = T[pick(0, T.length - 1)]; } // one of the letter's strings
    else { const [a, b] = Engine.EFFECTS[model].g; truth.D = pick(lo + 1, hi - 1); truth.g = +(a + (b - a) * Math.random()).toFixed(2); if (model === "damped") truth.d = +(0.1 + 0.4 * Math.random()).toFixed(2); } refresh(); setup("truth");
  });
  choose(model); onceVisible($("live"), () => { visible = true; setup(); });
  return { open(name, inp) { visible = true; choose(name, inp); setup(); $(innerWidth < 720 ? "live-run" : "live").scrollIntoView({ block: innerWidth < 720 ? "center" : "start" }); } };
})();

/* ---------- 6. the letter's fits ---------- */
(function swarm() {
  const S = DATA.swarm, frames = S.frames, raw = atob(S.paths), bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0)), ratios = new Uint16Array(bytes.buffer); let kind = "triangle", t = STILL ? frames - 1 : 0;
  const decode = (v) => Math.pow(2, v / 65535 * 5 - 2.5); let offset = 0; const cells = {};
  for (const cell of S.cells) { cells[`${cell.kind}-${cell.form}`] = { ...cell, at: offset }; offset += cell.count * frames; }
  $("swarm").innerHTML = FORMS.map((f) => `<div class="panel form-panel" style="--c:${COLOR[f]}"><div class="panel-title"><span>${NAME[f]}</span><span class="score" id="swarm-score-${f}"></span></div><canvas id="swarm-${f}" height="230" role="img" aria-label="Paths of the ${NAME[f].toLowerCase()} fits"></canvas></div>`).join("");
  function paint() {
    const now = Math.min(frames - 1, Math.floor(t)); for (const f of FORMS) {
      const cell = cells[`${kind}-${f}`], { c, w, h } = begin($(`swarm-${f}`)), b = { l: 34, r: w - 6, t: 8, b: h - 30 }, X = (i) => b.l + i / (frames - 1) * (b.r - b.l), Y = (r) => (b.t + b.b) / 2 - Math.log2(r) / 2 * (b.b - b.t) / 2;
      c.setLineDash([2, 3]); c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(b.l, Y(1)); c.lineTo(b.r, Y(1)); c.stroke(); c.setLineDash([]);
      let home = 0; for (const wins of [0, 1]) for (let i = 0; i < cell.count; i++) {
        if (+cell.found[i] !== wins) continue; const o = cell.at + i * frames, y = (k) => clamp(Y(decode(ratios[o + k])), b.t, b.b);
        line(c, now + 1, X, y, wins ? COLOR[f] : "#9aa3ad66", wins ? 1.1 : 0.8); if (now < frames - 1) dot(c, X(now), y(now), 1.7, wins ? COLOR[f] : "#8b95a0", null); if (wins && Math.abs(y(now) - Y(1)) < 1) home++;
      }
      for (const r of [0.25, 0.5, 1, 2, 4]) text(c, r < 1 ? `1/${1 / r}` : `${r}`, b.l - 5, Y(r), { align: "right", base: "middle", size: 10 });
      if (kind === "triangle" && (f === "std" || f === "wlog")) text(c, "our rerun", b.r, b.t + 8, { size: 11, align: "right" }); text(c, "steps", (b.l + b.r) / 2, h - 4, { align: "center", size: 11 }); text(c, "0", b.l, h - 16, { size: 10 }); text(c, "1,500", b.r, h - 16, { size: 10, align: "right" });
      $(`swarm-score-${f}`).textContent = now >= frames - 1 ? `${sum([...cell.found].map(Number))} of ${cell.count} (${Math.round(100 * sum([...cell.found].map(Number)) / cell.count)}%)` : `${home} of ${cell.count}`;
    }
  }
  const caption = () => { $("swarm-caption").innerHTML = `Loop delay of each fit divided by the true one, for the multi-resolution loss. Colored lines find both delays, gray ones do not. ${kind === "triangle" ? "Removing the log is what matters here. Many published fits reach the right loop but the wrong plucking position. The published and tilted log fits were run again to record their paths, so their counts differ by a few fits from the letter's rates below (21 and 32 of 120, or 18% and 27%)." : "Here neither remedy is enough alone: the best result needs linear magnitudes and the weight."}`; };
  segment("swarm-pluck", (v) => { kind = v; t = STILL ? frames - 1 : 0; caption(); paint(); }); $("swarm-play").addEventListener("click", () => { t = 0; paint(); });
  caption(); FORMS.forEach((f) => canvasOf($(`swarm-${f}`), paint)); animateWhenVisible($("swarm"), (dt) => { if (t < frames - 1) { t = Math.min(frames - 1, t + dt * frames / 4500); paint(); } });
})();

(function families() {
  const F = { mr: "Multi-resolution", ddsp: "DDSP", smooth: "Smooth", one: "Single spectrum" }, notes = {
    mr: "Three window lengths; as published, a linear term (spectral convergence) plus a log term. We suggest one linear ℓ₁ term per window in its place, weighted for flat inputs.",
    ddsp: "Six window lengths; as published, linear plus log magnitudes. It never finds both delays as published.",
    smooth: "The squared error of ln(1 + |X|), which is nearly linear for quiet bins. Linear magnitudes still help the triangle, but the weight does not help the flat pluck.",
    one: "One spectrum of the whole sound, the case closest to the theory.",
  };
  $("family-tabs").innerHTML = Object.entries(F).map(([k, n]) => `<button type="button" data-value="${k}" aria-pressed="${k === "mr"}">${n}</button>`).join("");
  $("family-bars").innerHTML = [["triangle", "Triangle pluck"], ["flat", "Flat pluck"]].map(([k, n]) => `<div><h4>${n}</h4>${FORMS.map((f) => `<div class="bar" style="--c:${COLOR[f]}"><span>${NAME[f]}</span><div class="track"><i class="loop"></i><i class="fill"></i><i class="ci"></i></div><b id="bar-${k}-${f}"></b></div>`).join("")}</div>`).join("");
  function show(family) {
    $("family-note").textContent = notes[family];
    for (const k of ["triangle", "flat"]) for (const f of FORMS) { const [m, lo, hi, loop] = DATA.strings[k][family][f], out = $(`bar-${k}-${f}`), row = out.parentElement; out.textContent = `${Math.round(m)}%`; row.querySelector(".fill").style.width = m + "%"; row.querySelector(".loop").style.width = loop > m ? loop + "%" : 0; row.querySelector(".loop").style.visibility = loop > m ? "visible" : "hidden"; const ci = row.querySelector(".ci"); ci.style.left = lo + "%"; ci.style.width = hi - lo + "%"; ci.style.visibility = hi > lo ? "visible" : "hidden"; }
  }
  segment("family-tabs", show); show("mr");
})();

(function offsets() {
  const el = $("offset-plot"), O = DATA.offset, names = ["log", "0.001", "0.01", "0.1", "1", "10", "100", "linear"]; let i = 0;
  const paint = () => {
    const { c, w, h } = begin(el), b = { l: 48, r: w - 20, t: 22, b: h - 40 }, X = (k) => b.l + 12 + k / 7 * (b.r - b.l - 24), Y = (v) => b.b - v / 100 * (b.b - b.t);
    axes(c, b, { X, Y, xt: names.map((_, k) => k), xf: (k) => names[k], yt: [0, 50, 100], yf: (v) => `${v}%`, xl: "offset ε" }); text(c, "Finds both delays, single spectrum", b.l, 12, { color: INK, weight: 600 });
    c.fillStyle = "#236b9e14"; c.fillRect(X(i) - 14, b.t, 28, b.b - b.t);
    for (const [key, color, dash] of [["triangle", "#c97700", []], ["flat", COLOR.tilt, [5, 4]]]) {
      line(c, 8, X, (k) => Y(O[key][k][0]), color, 1.8, dash); O[key].forEach(([m, lo, hi], k) => { c.strokeStyle = color; c.lineWidth = 1; c.beginPath(); c.moveTo(X(k), Y(lo)); c.lineTo(X(k), Y(hi)); c.stroke(); dot(c, X(k), Y(m), k === i ? 6 : 3.5, color); });
    }
    text(c, "triangle", X(7), Y(O.triangle[7][0]) - 42 * (b.b - b.t) / 198, { align: "right", color: "#a86200" }); text(c, "flat", X(7), Y(0) - 10, { align: "right", color: COLOR.tilt }); $("offset-out").innerHTML = i === 0 ? "log" : i === 7 ? "linear" : `ε = ${names[i]}`; $("offset-found").innerHTML = `Found: <strong>${Math.round(O.triangle[i][0])}%</strong> of triangle plucks, <strong>${Math.round(O.flat[i][0])}%</strong> of flat plucks.`;
  };
  $("offset").addEventListener("input", (e) => { i = +e.target.value; paint(); }); canvasOf(el, paint);
})();

(function reach() {
  const bins = ["below 10%", "10 to 25%", "25 to 50%", "50 to 100%", "above 100%"];
  $("reach").innerHTML = [["triangle", "Triangle pluck, linear loss", COLOR.lin], ["flat", "Flat pluck, tilted linear loss", COLOR.tilt]].map(([k, n, color]) => `<div><h4>${n}</h4>${DATA.reach[k].map(([m, lo, hi], i) => `<div class="bar" style="--c:${color}"><span>${bins[i]}</span><div class="track"><i class="fill" style="width:${m}%"></i><i class="ci" style="left:${lo}%;width:${hi - lo}%"></i></div><b>${Math.round(m)}%</b></div>`).join("")}</div>`).join("");
})();

/* ---------- 7. delay models ---------- */
(function models() {
  let name = "pitch_predictor", input = "impulse";
  $("model-tabs").innerHTML = EFFECTS.map((k) => `<button type="button" data-value="${k}" aria-pressed="${k === name}">${MODELS[k].name}</button>`).join("");
  const about = { // what each plot shows
    "reflection-impulse": "All four losses form a wide funnel around the truth and level off far from it.",
    "reflection-noise": "All four losses fall toward the truth from almost anywhere.",
    "echo-impulse": "All four losses form a funnel around the truth. Farther out they are bumpy, with a false dip at half the true delay.",
    "echo-noise": "All four losses form a funnel around the truth. Below it they soon level off, above it they keep rising unevenly.",
    "schroeder-impulse": "All four losses form a narrow funnel at the truth and slope toward it only weakly from farther away. The published loss and the tilted log have a ridge on either side of the funnel.",
    "schroeder-noise": "All four losses fall toward the truth from below. Above it, the published loss and the tilted log are almost flat, while the other two rise. At the truth, the two weighted losses open into a narrow funnel. The published and the linear loss drop in a needle.",
    "damped-impulse": "All four losses form a funnel at the truth and slope toward it weakly from farther away. The funnel of the tilted log is the narrowest and has a ridge on either side.",
    "damped-noise": "All four losses fall toward the truth from below. Above it, the tilted log stays almost flat and the other three rise. The published and the linear loss still end in a needle, and when the gain and the damping are learned too, each finds only 4% of the delays.",
    "pitch_predictor-impulse": "The two weighted losses fall to zero in a wide funnel. The published and the linear loss also slope toward the truth, but they stay high and reach zero only in a needle.",
    "pitch_predictor-noise": "The two weighted losses fall to zero in a wide funnel. The published loss slopes toward the truth but stays high, the linear loss is almost flat and jagged, and both reach zero only in a needle." };
  const enough = " On these four models, removing the log is enough for an impulse. We have not tested why.";
  let y; function show() {
    $("model-caption").textContent = about[`${name}-${input}`] + (input === "impulse" && name !== "pitch_predictor" ? enough : ""); bars();
    const m = MODELS[name], fs = Engine.FS_EFFECT; $("model-text").textContent = m.text; $("model-key").textContent = `D = ${m.D} samples (${ms(m.D)})`; y = Engine.effect(name, INPUT[input], m.D, m.g, m.d); Diagrams.show($("model-diagram"), name);
    canvasOf($("model-wave"), () => { const { c, w, h } = begin($("model-wave")), n = Math.min(y.length, name === "pitch_predictor" && input === "impulse" ? 2400 : y.length), l = 38, r = w - 2, mid = h / 2; let peak = 0; for (const v of y) peak = Math.max(peak, Math.abs(v)); c.strokeStyle = "#236b9e"; c.lineWidth = 1; c.beginPath(); for (let px = 0; px < r - l; px++) { const a = Math.floor(px / (r - l) * n), b = Math.max(a + 1, Math.floor((px + 1) / (r - l) * n)); let lo = 0, hi = 0; for (let i = a; i < b; i++) { lo = Math.min(lo, y[i]); hi = Math.max(hi, y[i]); } c.moveTo(l + px + 0.5, mid - hi / peak * (mid - 4) - 0.5); c.lineTo(l + px + 0.5, mid - lo / peak * (mid - 4) + 0.5); } c.stroke(); }); painters.get($("model-wave"))();
    drawSpectrogram($("model-spec"), y, fs, 8000, name === "pitch_predictor" ? 1024 : 256)();
    const G = DATA.landscapes[`${name}-${input}`]; canvasOf($("model-landscape"), () => {
      const { c, w, h } = begin($("model-landscape")), b = { l: 44, r: w - 12, t: w < 520 ? 40 : 24, b: h - 38 }, lo = G.D[0], hi = G.D.at(-1), X = (v) => b.l + (v - lo) / (hi - lo) * (b.r - b.l), Y = (v) => b.b - v * (b.b - b.t); axes(c, b, { X, Y, xt: [lo, G.truth, hi], yt: [0, 0.5, 1], xl: "delay D (samples)" });
      c.setLineDash([2, 3]); c.strokeStyle = INK; c.lineWidth = 1; c.beginPath(); c.moveTo(X(G.truth), b.t); c.lineTo(X(G.truth), b.b); c.stroke(); c.setLineDash([]); FORMS.forEach((f) => line(c, G.D.length, (i) => X(G.D[i]), (i) => Y(G[f][i]), COLOR[f], f === "tilt" ? 2.2 : 1.6, f === "tilt" ? [7, 5] : []));
      const small = w < 520; FORMS.forEach((f, k) => { const x = b.l + (small ? k % 2 : k) * 112, y = small && k > 1 ? 16 : 0; c.fillStyle = COLOR[f]; if (f === "tilt") { c.fillRect(x, y + 7, 5, 4); c.fillRect(x + 7, y + 7, 5, 4); } else c.fillRect(x, y + 7, 12, 4); text(c, NAME[f], x + 15, y + 13, { size: 12, color: INK }); });
    }); painters.get($("model-landscape"))();
  }
  function bars() { // rates of the selected model
    const R = DATA.effects, host = $("model-bars"); if (!host) return;
    host.innerHTML = [["impulse", "impulse"], ["noise", "noise burst"]].map(([i, n]) => `<div><h4>${MODELS[name].name}, ${n}</h4>${FORMS.map((f) => `<div class="bar" style="--c:${COLOR[f]}"><span>${NAME[f]}</span><div class="track"><i class="fill" style="width:${R[f][name][i]}%"></i></div><b>${R[f][name][i]}%</b></div>`).join("")}</div>`).join("");
  }
  segment("model-tabs", (v) => { name = v; show(); }); segment("model-input", (v) => { input = v; show(); });
  $("model-play").addEventListener("click", () => play(y, Engine.FS_EFFECT)); $("model-live").addEventListener("click", () => live.open(name, input)); show();
  const R = DATA.effects; if (R) { // Table I
    const host = $("model-results"), cols = ["average", ...EFFECTS]; host.hidden = false;
    host.innerHTML = `<h3 class="subhead">How often each loss finds the delay</h3><div class="bars-2 average" id="model-bars"></div><div class="table-scroll"><table class="results-table"><thead><tr><th rowspan="2">Loss</th>${cols.map((k) => `<th colspan="2">${MODELS[k]?.name || "Average"}</th>`).join("")}</tr><tr>${cols.map(() => "<th>Impulse</th><th>Noise</th>").join("")}</tr></thead><tbody>${FORMS.map((f) => `<tr class="${f === "tilt" ? "ours" : ""}"><th>${NAME[f]}</th>${cols.map((k) => ["impulse", "noise"].map((i) => { const v = R[f][k][i], best = Math.max(...FORMS.map((q) => R[q][k][i])); return `<td class="${v === best ? "best" : ""}">${v}%</td>`; }).join("")).join("")}</tr>`).join("")}</tbody></table></div><p class="figure-caption">${R.note}</p>`;
    typeset(host); bars();
  }
})();

typeset(document.body);

/* ---------- section menu: appears once the header has scrolled away ---------- */
(function menu() {
  const bar = $("section-menu"), links = [...bar.querySelectorAll("a")], parts = links.map((a) => document.querySelector(a.hash)); let now, queued;
  const update = () => {
    queued = 0; const shown = document.querySelector(".link-row").getBoundingClientRect().bottom < 0; bar.classList.toggle("shown", shown); bar.inert = !shown;
    const i = parts.findLastIndex((p) => p.getBoundingClientRect().top < innerHeight * 0.35); if (i === now) return; now = i;
    links.forEach((a, k) => { if (k === i) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); }); const a = links[i]; if (a) bar.scrollTo({ left: a.offsetLeft - (bar.clientWidth - a.offsetWidth) / 2 });
  };
  addEventListener("scroll", () => { queued ||= requestAnimationFrame(update); }, { passive: true }); update();
})();
