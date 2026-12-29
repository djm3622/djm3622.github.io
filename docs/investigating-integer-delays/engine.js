// Plucked strings, delay effects, the multi-resolution loss and Adam, as in the letter's fits.
// Used by the page (landscapes, sound) and by worker.js (live gradient descent).
"use strict";
(function (root) {
  const N_STRING = 8192, N_EFFECT = 16384, WC = 2 * Math.PI / 400;
  const FS_STRING = 22025, FS_EFFECT = 16000;
  const RESOLUTIONS = [[1024, 120, 600], [2048, 240, 1200], [512, 50, 240]]; // FFT size, hop, window
  const FORMS = ["std", "wlog", "lin", "tilt"];
  const sigmoid = (x) => 1 / (1 + Math.exp(-x)), logit = (x) => Math.log(x / (1 - x));

  /* ---------- FFT ---------- */
  const plans = new Map();
  function plan(n) {
    if (plans.has(n)) return plans.get(n);
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
    const p = { cos, sin, rev }; plans.set(n, p); return p;
  }
  function fft(re, im, n, sign) { // in place; sign -1 forward, +1 inverse without the 1/n
    const { cos, sin, rev } = plan(n);
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, stride = n / size;
      for (let k = 0; k < half; k++) {
        const c = cos[k * stride], s = sign * sin[k * stride];
        for (let i = k; i < n; i += size) {
          const j = i + half, xr = re[j] * c - im[j] * s, xi = re[j] * s + im[j] * c;
          re[j] = re[i] - xr; im[j] = im[i] - xi; re[i] += xr; im[i] += xi;
        }
      }
    }
  }

  /* ---------- multi-resolution loss: value and gradient with respect to the signal ---------- */
  class MultiResolutionLoss {
    constructor(form, target) {
      this.form = form; this.n = target.length;
      this.parts = RESOLUTIONS.map(([nfft, hop, size]) => {
        const window = new Float64Array(size), bins = nfft / 2 + 1, weight = new Float64Array(bins);
        for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
        for (let k = 0; k < bins; k++) { const w = 2 * Math.PI * k / nfft; weight[k] = 1 / (w * w + WC * WC); }
        const offset = (nfft - size) / 2 - nfft / 2; // first sample of the first frame, before the start of the signal
        const frames = Math.floor((this.n + nfft - 2 * ((nfft - size) / 2) - size) / hop) + 1;
        const part = { nfft, hop, size, bins, window, weight, offset, frames, M: new Float64Array(frames * bins), R: new Float64Array(frames * bins), I: new Float64Array(frames * bins), re: new Float64Array(nfft), im: new Float64Array(nfft) };
        this.magnitudes(part, target);
        part.Y = part.M.slice(); part.logY = new Float64Array(part.Y.length);
        const eps = form === "wlog" ? 1e-7 : 0; let energy = 0;
        for (let i = 0; i < part.Y.length; i++) { part.logY[i] = Math.log(part.Y[i] + eps); energy += part.Y[i] * part.Y[i]; }
        part.normY = Math.sqrt(energy);
        return part;
      });
    }
    index(i) { const n = this.n; if (i < 0) return -i; return i >= n ? 2 * (n - 1) - i : i; } // reflection at the ends
    magnitudes(p, x) {
      const { nfft, hop, size, bins, window, offset, frames, M, R, I, re, im } = p, n = this.n;
      for (let f = 0; f < frames; f += 2) { // two real frames per complex transform
        re.fill(0); im.fill(0);
        for (let half = 0; half < 2 && f + half < frames; half++) {
          const out = half ? im : re, s = offset + (f + half) * hop;
          if (s >= 0 && s + size <= n) for (let i = 0; i < size; i++) out[i] = x[s + i] * window[i];
          else for (let i = 0; i < size; i++) out[i] = x[this.index(s + i)] * window[i];
        }
        fft(re, im, nfft, -1);
        const a = f * bins, b = (f + 1) * bins, two = f + 1 < frames;
        for (let k = 0; k < bins; k++) {
          const m = k ? nfft - k : 0;
          const ar = (re[k] + re[m]) / 2, ai = (im[k] - im[m]) / 2, br = (im[k] + im[m]) / 2, bi = (re[m] - re[k]) / 2;
          R[a + k] = ar; I[a + k] = ai; M[a + k] = Math.sqrt(Math.max(ar * ar + ai * ai, 1e-8));
          if (two) { R[b + k] = br; I[b + k] = bi; M[b + k] = Math.sqrt(Math.max(br * br + bi * bi, 1e-8)); }
        }
      }
    }
    // value; if `gradient` is given it receives d value / d x
    evaluate(x, gradient) {
      let total = 0; if (gradient) gradient.fill(0);
      for (const p of this.parts) total += this.part(p, x, gradient) / 3;
      return total;
    }
    part(p, x, gradient) {
      this.magnitudes(p, x);
      const { M, Y, logY, R, I, weight, bins, frames, nfft, hop, size, window, offset, re, im } = p, count = M.length, form = this.form, n = this.n;
      let value = 0, square = 0;
      if (form === "std") {
        for (let i = 0; i < count; i++) { const d = M[i] - Y[i]; square += d * d; value += Math.abs(Math.log(M[i]) - logY[i]); }
        const norm = Math.sqrt(Math.max(square, 1e-24)); value = value / count + norm / p.normY; square = norm;
      } else {
        for (let f = 0, i = 0; f < frames; f++) for (let k = 0; k < bins; k++, i++) {
          if (form === "wlog") value += weight[k] * Math.abs(Math.log(M[i] + 1e-7) - logY[i]);
          else value += (form === "tilt" ? weight[k] : 1) * Math.abs(M[i] - Y[i]);
        }
        value /= count;
      }
      if (!gradient) return value;
      const slope = (i, k) => { // d value / d M, divided by M and by the 3 resolutions
        const m = M[i]; if (m <= 1.0000001e-4) return 0; let g;
        if (form === "std") g = (m - Y[i]) / (square * p.normY) + Math.sign(Math.log(m) - logY[i]) / (m * count);
        else if (form === "wlog") g = weight[k] * Math.sign(Math.log(m + 1e-7) - logY[i]) / ((m + 1e-7) * count);
        else g = (form === "tilt" ? weight[k] : 1) * Math.sign(m - Y[i]) / count;
        return g / m / 3;
      };
      for (let f = 0; f < frames; f += 2) {
        const a = f * bins, b = a + bins, two = f + 1 < frames;
        for (let k = 0; k < bins; k++) {
          const edge = k === 0 || k === nfft / 2, h = edge ? 1 : 0.5;
          const ga = slope(a + k, k) * h, gb = two ? slope(b + k, k) * h : 0;
          const ar = ga * R[a + k], ai = edge ? 0 : ga * I[a + k], br = two ? gb * R[b + k] : 0, bi = two && !edge ? gb * I[b + k] : 0;
          re[k] = ar - bi; im[k] = ai + br;
          if (!edge) { re[nfft - k] = ar + bi; im[nfft - k] = br - ai; }
        }
        fft(re, im, nfft, 1);
        for (let half = 0; half < 2 && f + half < frames; half++) {
          const from = half ? im : re, s = offset + (f + half) * hop;
          if (s >= 0 && s + size <= n) for (let i = 0; i < size; i++) gradient[s + i] += from[i] * window[i];
          else for (let i = 0; i < size; i++) gradient[this.index(s + i)] += from[i] * window[i];
        }
      }
      return value;
    }
  }

  /* ---------- plucked string, fifth-order Lagrange delays ---------- */
  function lagrange(delay) {
    const start = Math.max(0, Math.floor(delay) - 2), u = delay - start, w = new Float64Array(6), dw = new Float64Array(6);
    for (let k = 0; k < 6; k++) {
      let prod = 1, sum = 0;
      for (let j = 0; j < 6; j++) if (j !== k) prod *= (u - j) / (k - j);
      for (let i = 0; i < 6; i++) if (i !== k) { let t = 1 / (k - i); for (let j = 0; j < 6; j++) if (j !== k && j !== i) t *= (u - j) / (k - j); sum += t; }
      w[k] = prod; dw[k] = sum;
    }
    return { start, w, dw };
  }
  function pluck(kind, L, p, n) { // excitation and its derivatives in L and p
    const e = new Float64Array(n), eL = new Float64Array(n), ep = new Float64Array(n);
    if (kind === "flat") {
      const { start, w, dw } = lagrange(p); e[0] = 1;
      for (let k = 0; k < 6; k++) { e[start + k] -= w[k]; ep[start + k] -= dw[k]; }
    } else {
      for (let i = 0; i < n && i <= L; i++) {
        if (i <= p) { e[i] = i / p; ep[i] = -i / (p * p); }
        else { const s = L - p, v = (L - i) / s; e[i] = v; eL[i] = 1 / s - v / s; ep[i] = v / s; }
      }
    }
    return { e, eL, ep };
  }
  // x[n] = -a x[n-1] + K (N * (x[n-L] - e[n])), N = a/2, (a+1)/2, 1/2; T holds the derivatives in L, p, K, a
  function string(kind, L, p, K, a, n = N_STRING, T = null) {
    const x = new Float64Array(n), { start, w, dw } = lagrange(L), { e, eL, ep } = pluck(kind, L, p, n);
    const c0 = a / 2, c1 = (a + 1) / 2, c2 = 0.5;
    const tap = (y, i, h) => { let s = 0; for (let k = 0; k < 6; k++) { const j = i - start - k; if (j >= 0) s += h[k] * y[j]; } return s; };
    let u1 = 0, u2 = 0;
    if (!T) {
      for (let i = 0; i < n; i++) {
        const u = tap(x, i, w) - e[i];
        x[i] = (i ? -a * x[i - 1] : 0) + K * (c0 * u + c1 * u1 + c2 * u2); u2 = u1; u1 = u;
      }
      return x;
    }
    const [xL, xp, xK, xa] = T, v1 = [0, 0, 0, 0], v2 = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const u = tap(x, i, w) - e[i], filtered = c0 * u + c1 * u1 + c2 * u2, last = i ? x[i - 1] : 0;
      x[i] = -a * last + K * filtered;
      const v = [tap(xL, i, w) + tap(x, i, dw) - eL[i], tap(xp, i, w) - ep[i], tap(xK, i, w), tap(xa, i, w)];
      const extra = [0, 0, filtered, -last + K * (u / 2 + u1 / 2)];
      for (let q = 0; q < 4; q++) {
        const y = T[q];
        y[i] = (i ? -a * y[i - 1] : 0) + K * (c0 * v[q] + c1 * v1[q] + c2 * v2[q]) + extra[q];
        v2[q] = v1[q]; v1[q] = v[q];
      }
      u2 = u1; u1 = u;
    }
    return x;
  }

  /* ---------- delay effects at whole-number delays ---------- */
  function effect(name, input, D, g, d, n = N_EFFECT, T = null) {
    const y = new Float64Array(n), at = (i) => (i < input.length ? input[i] : 0);
    if (name === "reflection") {
      for (let i = 0; i < n; i++) { const r = i >= D ? at(i - D) : 0; y[i] = at(i) + g * r; if (T) T[0][i] = r; }
    } else if (name === "damped") {
      let v = 0, vg = 0, vd = 0;
      for (let i = 0; i < n; i++) {
        const r = i >= D ? y[i - D] : 0;
        if (T) { vg = d * vg + (1 - d) * (i >= D ? T[0][i - D] : 0); vd = v + d * vd - r + (1 - d) * (i >= D ? T[1][i - D] : 0); }
        v = d * v + (1 - d) * r; y[i] = at(i) + g * v;
        if (T) { T[0][i] = v + g * vg; T[1][i] = g * vd; }
      }
    } else {
      for (let i = 0; i < n; i++) { const r = i >= D ? y[i - D] : 0; y[i] = at(i) + g * r; if (T) T[0][i] = r + (i >= D ? g * T[0][i - D] : 0); }
    }
    return y;
  }
  const EFFECTS = { // delay range, rates [first, last] for the delay and for the gains, steps, range of the gain
    reflection: { D: [960, 4000], rate: [20, 0.1], gain: [0.5, 0.1], steps: 1200, g: [0.3, 0.8] },
    echo: { D: [960, 4000], rate: [20, 0.1], gain: [0.5, 0.1], steps: 1200, g: [0.3, 0.8] },
    schroeder: { D: [400, 1280], rate: [20, 0.1], gain: [0.5, 0.1], steps: 600, g: [0.7, 0.95] },
    damped: { D: [400, 1280], rate: [20, 0.1], gain: [0.5, 0.1], steps: 600, g: [0.7, 0.95] },
    pitch_predictor: { D: [40, 286], rate: [6, 0.03], gain: [0.15, 0.03], steps: 600, g: [0.3, 0.8] },
  };

  /* ---------- descent ---------- */
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  const cosine = ([hi, lo], step, last) => lo + 0.5 * (hi - lo) * (1 + Math.cos(Math.PI * step / last));
  class Adam {
    constructor(n) { this.m = new Float64Array(n); this.v = new Float64Array(n); this.t = 0; }
    step(x, g, rate) {
      this.t++;
      for (let i = 0; i < x.length; i++) {
        const q = Number.isFinite(g[i]) ? g[i] : 0;
        this.m[i] = 0.9 * this.m[i] + 0.1 * q; this.v[i] = 0.999 * this.v[i] + 0.001 * q * q;
        x[i] -= rate[i] * (this.m[i] / (1 - 0.9 ** this.t)) / (Math.sqrt(this.v[i] / (1 - 0.999 ** this.t)) + 1e-8);
      }
    }
  }
  // multiples of the learning rates, one per form, from the letter's rate search
  const STRING_RATE = { triangle: { std: 1 / 3, wlog: 1 / 3, lin: 1, tilt: 10 / 3 }, flat: { std: 1 / 3, wlog: 1, lin: 1 / 3, tilt: 1 } };
  const EFFECT_RATE = { std: 1 / 3, wlog: 1, lin: 1 / 3, tilt: 1 };

  class StringFit {
    constructor({ kind, form, truth, start, steps = 1500, low = 67, high = 269 }) {
      Object.assign(this, { kind, form, truth, steps, low, high, count: 0 });
      this.target = string(kind, truth.L, truth.p, truth.K, truth.a);
      this.loss = new MultiResolutionLoss(form, this.target);
      this.x = [start.L, start.p, logit((0.9 - 0.5) / 0.5), logit(0.5)];
      this.adam = new Adam(4); this.T = [0, 1, 2, 3].map(() => new Float64Array(N_STRING)); this.g = new Float64Array(N_STRING);
      this.project();
    }
    get state() { const [L, p, k, a] = this.x; return { L, p, K: 0.5 + 0.5 * sigmoid(k), a: sigmoid(a) }; }
    project() {
      const x = this.x;
      x[0] = Math.min(this.high, Math.max(this.low, x[0]));
      x[1] = Math.min(135, Math.min(Math.max(x[1], 3), Math.round(x[0]) - 3));
      x[2] = Math.min(x[2], logit((0.9995 - 0.5) / 0.5)); x[3] = Math.min(x[3], logit(0.99));
    }
    step() {
      const { L, p, K, a } = this.state, y = string(this.kind, L, p, K, a, N_STRING, this.T);
      const value = this.loss.evaluate(y, this.g), g = this.T.map((t) => dot(t, this.g));
      const sk = (K - 0.5) / 0.5; g[2] *= 0.5 * sk * (1 - sk); g[3] *= a * (1 - a);
      const r = STRING_RATE[this.kind][this.form], d = r * cosine([9, 0.3], this.count, this.steps - 1), q = r * cosine([0.3, 0.03], this.count, this.steps - 1);
      this.adam.step(this.x, g, [d, d, q, q]); this.project(); this.count++;
      return value;
    }
    get found() {
      const { L, p } = this.state, t = this.truth, sameL = Math.round(L) === t.L;
      return { delay: sameL, both: sameL && (Math.round(p) === t.p || (this.kind === "triangle" && Math.round(p) === t.L - t.p)) };
    }
    output() { const { L, p, K, a } = this.state; return string(this.kind, Math.round(L), Math.round(p), K, a); }
  }

  class EffectFit { // the slope in the delay is taken between the two neighbouring whole numbers
    constructor({ name, input, form, truth, start, steps }) {
      const e = EFFECTS[name]; Object.assign(this, { name, input, form, truth, e, steps: steps || e.steps, count: 0 });
      this.target = effect(name, input, truth.D, truth.g, truth.d); this.loss = new MultiResolutionLoss(form, this.target);
      this.x = name === "damped" ? [start.D, 0, -1] : [start.D, 0]; this.adam = new Adam(this.x.length);
      this.T = [new Float64Array(N_EFFECT), new Float64Array(N_EFFECT)]; this.g = new Float64Array(N_EFFECT);
    }
    get state() { return { D: this.x[0], g: 0.99 * sigmoid(this.x[1]), d: this.x.length > 2 ? 0.9 * sigmoid(this.x[2]) : 0 }; }
    step() {
      const { D, g, d } = this.state, n = Math.round(D), run = (m) => this.loss.evaluate(effect(this.name, this.input, m, g, d));
      const value = this.loss.evaluate(effect(this.name, this.input, n, g, d, N_EFFECT, this.T), this.g);
      const slope = [(run(n + 1) - run(n - 1)) / 2, dot(this.T[0], this.g) * g * (1 - g / 0.99)];
      if (this.x.length > 2) slope.push(dot(this.T[1], this.g) * d * (1 - d / 0.9));
      const r = EFFECT_RATE[this.form], a = r * cosine(this.e.rate, this.count, this.steps), b = r * cosine(this.e.gain, this.count, this.steps);
      this.adam.step(this.x, slope, [a, b, b]); this.x[0] = Math.min(this.e.D[1], Math.max(this.e.D[0], this.x[0])); this.count++;
      return value;
    }
    get found() { const same = Math.round(this.x[0]) === this.truth.D; return { delay: same, both: same }; }
    output() { const { D, g, d } = this.state; return effect(this.name, this.input, Math.round(D), g, d); }
  }

  root.Engine = { N_STRING, N_EFFECT, FS_STRING, FS_EFFECT, WC, FORMS, EFFECTS, STRING_RATE, EFFECT_RATE, fft, MultiResolutionLoss, pluck, string, effect, StringFit, EffectFit };
})(typeof self !== "undefined" ? self : globalThis);
