// Signal-flow diagrams of the seven models: diagram(name) returns an SVG, equation(name) its transfer function.
"use strict";
const Diagrams = (function () {
  const INK = "#1f2329", BLUE = "#236b9e", ORANGE = "#c06a1c";
  const sup = (b, e) => `${b}<tspan dy="-6" font-size="11">${e}</tspan>`, sub = (b, e) => `${b}<tspan dy="4" font-size="11">${e}</tspan>`;
  const label = (x, y, s, size = 15, color = INK) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="${size}" fill="${color}">${s}</text>`;
  const box = (x, y, s, w = 46, mark) => `<rect x="${x - w / 2}" y="${y - 17}" width="${w}" height="34" fill="${mark ? (mark === BLUE ? "#edf5fb" : "#fdf3ea") : "#fff"}" stroke="${mark || INK}" stroke-width="${mark ? 2.2 : 1.3}"/>${label(x, y + 6, s)}`;
  const wire = (...p) => `<polyline points="${p.map((q) => q.join(",")).join(" ")}" fill="none" stroke="${INK}" stroke-width="1.3" marker-end="url(#arrow)"/>`;
  const node = (x, y) => `<circle cx="${x}" cy="${y}" r="2.8" fill="${INK}"/>`;
  const adder = (x, y, signs) => `<circle cx="${x}" cy="${y}" r="15" fill="#fff" stroke="${INK}" stroke-width="1.3"/>` + Object.entries(signs).map(([k, s]) => label(x + { l: -8, t: 0, b: 0 }[k], y + { l: 4, t: -3, b: 11 }[k], s, 12)).join("");
  const gain = (x, y, s, w = 38) => `<path d="M${x - w / 2} ${y - 19}V${y + 19}L${x + w / 2} ${y}z" fill="#fff" stroke="${INK}" stroke-width="1.3"/>${label(x - w * 0.13, y + 4.5, s, s.length > 5 ? 11 : 13)}`;
  const gainUp = (x, y, s) => `<path d="M${x - 19} ${y + 19}H${x + 19}L${x} ${y - 19}z" fill="#fff" stroke="${INK}" stroke-width="1.3"/>${label(x, y + 14, s, 13)}`;
  const source = (x, y) => `<rect x="${x - 19}" y="${y - 19}" width="38" height="38" fill="#fff" stroke="${INK}" stroke-width="1.3"/><path d="M${x - 12} ${y + 11}h24M${x - 5} ${y + 11}v-21" stroke="${INK}" stroke-width="1.6"/>`;
  const note = (x, y, s) => label(x, y, s, 12, "#67707c");

  function string(x) { // the loop of both strings, from its adder at x; main line at y = 90
    const y = 90, low = 152, out = [];
    out.push(wire([x + 15, y], [x + 61, y]), node(x + 36, y), gain(x + 80, y, "1/2"), wire([x + 99, y], [x + 155, y]), wire([x + 36, y], [x + 36, low], [x + 47, low]), box(x + 70, low, sup("z", "−1")), wire([x + 93, low], [x + 107, low]), gain(x + 126, low, "1/2"), wire([x + 145, low], [x + 170, low], [x + 170, y + 15]), adder(x + 170, y, { l: "+", b: "+" }), note(x + 104, low + 36, "low-pass"));
    out.push(wire([x + 185, y], [x + 226, y]), node(x + 204, y), gain(x + 245, y, "a"), wire([x + 264, y], [x + 300, y]), wire([x + 204, y], [x + 204, 32], [x + 222, 32]), box(x + 245, 32, sup("z", "−1")), wire([x + 268, 32], [x + 315, 32], [x + 315, y - 15]), adder(x + 315, y, { l: "+", t: "+", b: "+" }), note(x + 352, 26, "all-pass"));
    out.push(wire([x + 330, y], [x + 434, y]), node(x + 385, y), node(x + 408, y), wire([x + 385, y], [x + 385, low], [x + 374, low]), box(x + 354, low, sup("z", "−1"), 40), `<polyline points="${x + 334},${low} ${x + 315},${low} ${x + 315},${low - 8}" fill="none" stroke="${INK}" stroke-width="1.3"/>`, gainUp(x + 315, low - 26, "−a"));
    out.push(box(x + 460, y, "y[n]", 52), wire([x + 408, y], [x + 408, 222], [x + 236, 222]), box(x + 210, 222, sup("z", "−L"), 52, BLUE), wire([x + 184, 222], [x, 222], [x, 184]), gainUp(x, 165, "K"), wire([x, 146], [x, y + 15]), adder(x, y, { l: "+", b: "+" }));
    return out.join("");
  }
  let count = 0; const CUT = { 790: 268, 1024: 505 }; // a phone shows the wide diagrams in two rows, cut where the pluck enters the loop
  const svg = (w, h, name, body) => { const all = draw1(w, h, name, body, 0, w, ""), cut = CUT[w]; return cut ? draw1(w, h, name, body, 0, w, " whole") + draw1(w, h, name + ", first part", body, 0, cut, " part") + draw1(w, h, name + ", second part", body, cut - 8, w, " part") : all; };
  const draw1 = (w, h, name, body, from, to, kind) => { const id = `arrow${++count}`, scale = Math.min(1, (to - from) / 530); body = body.replaceAll("url(#arrow)", `url(#${id})`); return `<svg class="diagram${kind}" viewBox="${from} 0 ${to - from} ${h}"${kind === " part" ? ` style="width:${100 * scale}%"` : ""} role="img" aria-label="Signal flow of the ${name}"><defs><marker id="${id}" viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 .8L8 4L0 7.2z" fill="${INK}"/></marker></defs>${body}</svg>`; };

  const draw = {
    flat() {
      const y = 90; return svg(790, 250, "flat-pluck string", source(28, y) + wire([47, y], [71, y]) + gain(90, y, "−K") + wire([109, y], [207, y]) + node(132, y) + wire([132, y], [132, 152], [147, 152]) + box(172, 152, sup("z", "−p"), 50, ORANGE) + wire([197, 152], [222, 152], [222, y + 15]) + adder(222, y, { l: "+", b: "−" }) + wire([237, y], [285, y]) + string(300) + note(172, 188, "pluck"));
    },
    triangle() {
      const y = 90, rows = [[32, sup("z", "−1"), "L−p"], [90, sup("z", "−(p+1)"), "−L"], [148, sup("z", "−(L+1)"), "p"]];
      return svg(1024, 250, "triangle-pluck string", source(24, y) + wire([43, y], [61, y]) + gain(80, y, "−K") + wire([99, y], [131, y]) + node(114, y) + wire([114, y], [114, 32], [131, 32]) + wire([114, y], [114, 148], [131, 148])
        + rows.map(([v, s, g], i) => box(162, v, s, 62, i === 1 ? ORANGE : i === 2 ? BLUE : 0) + wire([193, v], [207, v]) + gain(230, v, g, 46)).join("") + wire([253, 32], [285, 32], [285, y - 15]) + wire([253, y], [270, y]) + wire([253, 148], [285, 148], [285, y + 15]) + adder(285, y, { l: "+", t: "+", b: "+" })
        + wire([300, y], [316, y]) + `<path d="M317 ${y - 32}V${y + 32}L378 ${y}z" fill="#fff" stroke="${INK}" stroke-width="1.3"/>` + label(337, y - 1, "1", 12) + `<path d="M320 ${y + 3}h34" stroke="${INK}"/>` + label(337, y + 15, "p(L−p)", 10.5) + wire([378, y], [392, y]) + box(414, y, "", 44) + wire([436, y], [448, y]) + box(470, y, "", 44)
        + [414, 470].map((x) => label(x, y - 3, "z", 13) + `<path d="M${x - 14} ${y + 1}h28" stroke="${INK}"/>` + label(x, y + 13, "z−1", 12)).join("") + wire([492, y], [510, y]) + note(442, y + 38, "double integrator") + string(525) + note(228, 184, "three taps"));
    },
    feedback(name) {
      const y = 50, low = 138, damped = name === "damped"; return svg(560, 180, MODELS_NAME[name], box(40, y, "x[n]", 56) + wire([68, y], [125, y]) + wire([155, y], [462, y]) + node(425, y) + box(490, y, "y[n]", 56)
        + (damped ? wire([425, y], [425, low], [386, low]) + box(360, low, sup("z", "−D"), 52, BLUE) + wire([334, low], [296, low]) + `<rect x="222" y="${low - 25}" width="74" height="50" fill="#fff" stroke="${INK}" stroke-width="1.3"/>` + label(259, low - 6, "1−d", 14) + `<path d="M230 ${low}h58" stroke="${INK}"/>` + label(259, low + 18, `1−d${sup("z", "−1")}`, 14) + wire([222, low], [140, low], [140, 116]) + note(259, low + 40, "low-pass")
          : wire([425, y], [425, low], [316, low]) + box(290, low, sup("z", "−D"), 52, BLUE) + wire([264, low], [140, low], [140, 116])) + gainUp(140, 97, "g") + wire([140, 78], [140, y + 15]) + adder(140, y, { l: "+", b: "+" }));
    },
    reflection() {
      const y = 50, low = 128; return svg(560, 180, "reflection", box(40, y, "x[n]", 56) + wire([68, y], [385, y]) + node(130, y) + wire([130, y], [130, low], [174, low]) + box(200, low, sup("z", "−D"), 52, BLUE) + wire([226, low], [281, low]) + gain(300, low, "g") + wire([319, low], [400, low], [400, y + 15]) + adder(400, y, { l: "+", b: "+" }) + wire([415, y], [462, y]) + box(490, y, "y[n]", 56));
    },
  };
  const MODELS_NAME = { echo: "echo", schroeder: "Schroeder comb", damped: "damped comb", pitch_predictor: "pitch predictor" };
  const loop = "\\frac{G(z)}{1-K\\,G(z)\\,z^{-L}}", equations = {
    flat: `Y(z)=-K\\,(1-z^{-p})\\,${loop}`,
    triangle: `Y(z)=-K\\,\\frac{(L-p)\\,z^{-1}-L\\,z^{-(p+1)}+p\\,z^{-(L+1)}}{p\\,(L-p)\\,(1-z^{-1})^2}\\,${loop}`,
    reflection: "H(z)=1+g\\,z^{-D}", damped: "H(z)=\\frac{1}{1-g\\,\\dfrac{1-d}{1-d\\,z^{-1}}\\,z^{-D}}",
  };
  const comb = "H(z)=\\frac{1}{1-g\\,z^{-D}}";
  return { svg: (name) => (draw[name] || (() => draw.feedback(name)))(), equation: (name) => equations[name] || comb,
    show(host, name) { host.innerHTML = `<div>${this.svg(name)}</div><div class="diagram-equation"></div>`; if (window.katex) katex.render(this.equation(name), host.lastChild, { displayMode: true, throwOnError: false }); if (window.fitMath) fitMath(host); } };
})();
