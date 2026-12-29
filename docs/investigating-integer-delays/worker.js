// Live descent and loss maps, off the main thread.
importScripts("engine.js");
const { StringFit, EffectFit, MultiResolutionLoss, string, effect } = Engine;
let current = 0;
const pause = () => new Promise((r) => setTimeout(r, 0));
onmessage = async ({ data: job }) => {
  if (job.type === "stop") { current++; return; }
  const id = ++current;
  if (job.type === "fit") {
    const fit = job.kind ? new StringFit(job) : new EffectFit(job);
    const every = 10; let losses = [], states = [fit.state], clock = performance.now();
    while (fit.count < fit.steps) {
      const value = fit.step();
      if (fit.count % every === 1) losses.push(value);
      if (fit.count % every === 0) states.push(fit.state);
      if (performance.now() - clock > 90 || fit.count === fit.steps) {
        const done = fit.count === fit.steps;
        postMessage({ type: "fit", run: job.run, form: job.form, step: fit.count, steps: fit.steps, losses, states, done, found: fit.found, state: fit.state });
        losses = []; states = []; await pause(); clock = performance.now();
        if (id !== current) return;
      }
    }
    return;
  }
  // a map: rows of loss values for the four forms, other parameters at the truth
  const target = job.kind ? string(job.kind, job.truth.L, job.truth.p, job.truth.K, job.truth.a) : effect(job.name, job.input, job.truth.D, job.truth.g, job.truth.d);
  const losses = Engine.FORMS.map((form) => new MultiResolutionLoss(form, target));
  let clock = performance.now(), out = [];
  for (const [index, u, v] of job.points) {
    const y = job.kind ? string(job.kind, u, v, job.truth.K, job.truth.a) : effect(job.name, job.input, u, job.truth.g, job.truth.d);
    out.push([index, ...losses.map((l) => l.evaluate(y))]);
    if (performance.now() - clock > 90) { postMessage({ type: "map", run: job.run, out }); out = []; await pause(); clock = performance.now(); if (id !== current) return; }
  }
  postMessage({ type: "map", run: job.run, out, done: true });
};
