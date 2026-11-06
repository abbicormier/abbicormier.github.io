// ==============================================================
// GRAPH TYPE REGISTRY
// New graph types plug in through GraphTypes.register().
// tools/econ-graph/README.md documents the contract.
// ==============================================================

const SD_DEFAULTS = { supply: [50, 2, 300, 12], demand: [50, 12, 300, 2] };

const C = {
  supply: '#c0392b', demand: '#2471a3', shiftSupply: '#e74c3c', shiftDemand: '#3498db',
  social: '#27ae60', policy: '#d35400', tax: '#8e44ad', ink: '#222', guide: '#999',
};

// Areas with economic meaning. Exports and themes read data-region, so shade these by
// name with shade() rather than by a raw color.
const REGIONS = {
  cs: { color: '#2471a3', label: 'CS' },
  ps: { color: '#c0392b', label: 'PS' },
  dwl: { color: '#7f8c8d', label: 'DWL' },
  revenue: { color: '#8e44ad', label: 'Tax revenue' },
  cost: { color: '#d35400', label: 'Govt cost' },
  profit: { color: '#27ae60', label: 'Profit' },
  loss: { color: '#e74c3c', label: 'Loss' },
  gain: { color: '#27ae60', label: 'Gains' },
  neutral: { color: '#f39c12', label: '' },
};

// ---- Pure math (no DOM), safe to call from compute() and from the Node tests ----

// Area of a simple polygon given as [[q, p], ...]
function polyArea(points) {
  let sum = 0;
  points.forEach(([q, p], i) => {
    const [qNext, pNext] = points[(i + 1) % points.length];
    sum += q * pNext - qNext * p;
  });
  return Math.abs(sum) / 2;
}

// Axis ranges that show every point. Economics graphs start at the origin.
function rangeFromPoints(points) {
  const qs = points.map(pt => pt[0]).filter(Number.isFinite);
  const ps = points.map(pt => pt[1]).filter(Number.isFinite);
  const qHi = Math.max(...qs, 1) * 1.05, pHi = Math.max(...ps, 1) * 1.05;
  const qtyStep = niceStep(qHi), priceStep = niceStep(pHi);
  return {
    qtyMin: 0, qtyMax: +(Math.ceil(qHi / qtyStep) * qtyStep).toFixed(10), qtyStep,
    priceMin: 0, priceMax: +(Math.ceil(pHi / priceStep) * priceStep).toFixed(10), priceStep,
  };
}

function fmtNum(n, digits = 2) { return +(+n).toFixed(digits); }

// The course chapters in teaching order, which is the order the picker shows them. A type's
// `group` text finds its chapter by leading name, then chapter number, then name, then keyword.
const PICKER_GROUPS = [
  { name: 'Demand and Supply', chapter: 'Ch 2-3', numbers: [2, 3], aliases: ['supply and demand', 'demand & supply', 'supply & demand'], keywords: ['demand', 'supply'] },
  { name: 'Equilibrium', chapter: 'Ch 4', numbers: [4], keywords: ['equilibri', 'shift'] },
  { name: 'Consumer Choice', chapter: '', numbers: [], keywords: ['consumer', 'budget', 'indifference', 'utility'] },
  { name: 'Elasticity', chapter: 'Ch 5', numbers: [5], keywords: ['elastic'] },
  { name: 'Taxes and Price Controls', chapter: 'Ch 6', numbers: [6], keywords: ['tax', 'price control', 'floor', 'ceiling', 'subsid', 'quota', 'government'] },
  { name: 'Welfare', chapter: 'Ch 7', numbers: [7], keywords: ['welfare', 'surplus'] },
  { name: 'International Trade', chapter: 'Ch 9', numbers: [9], keywords: ['trade', 'tariff', 'import', 'export'] },
  { name: 'Externalities', chapter: 'Ch 10', numbers: [10], keywords: ['externalit', 'pigou', 'coase'] },
  { name: 'Labor', chapter: 'Ch 12', numbers: [12], keywords: ['labor', 'labour', 'wage'] },
  { name: 'Market Structure', chapter: 'Ch 14', numbers: [14], keywords: ['cost', 'firm'] },
  { name: 'Entry and Exit', chapter: 'Ch 15', numbers: [15], keywords: ['entry', 'exit', 'long run', 'long-run'] },
  { name: 'Competition and Monopoly', chapter: 'supplement', numbers: [], aliases: ['supplement'], keywords: ['competition', 'monopoly', 'monopolist', 'duopoly'] },
  { name: 'Price Discrimination', chapter: 'Ch 16', numbers: [16], keywords: ['discriminat'] },
  { name: 'Blank Graph Paper', chapter: '', numbers: [], keywords: ['graph paper', 'worksheet'] },
];
const OTHER_GROUP = { name: 'Other', chapter: '', numbers: [], keywords: [] };

// Anything that matches no chapter goes under Other, so a type is never hidden by its label
function pickerGroup(text) {
  const group = String(text === undefined || text === null ? '' : text).toLowerCase();
  const names = g => [g.name, ...(g.aliases || [])].map(name => name.toLowerCase());
  const num = group.match(/^\s*(?:ch(?:apter|\.)?\s*)?(\d+)/);
  const rest = group.replace(/^\s*(?:ch(?:apter|\.)?\s*)?\d*[\s\d:.\-\u2013]*/, '');
  const leading = PICKER_GROUPS.find(g => names(g).some(name => rest.startsWith(name)));
  if (leading) return leading;
  const numbered = num && PICKER_GROUPS.find(g => g.numbers.includes(+num[1]));
  if (numbered) return numbered;
  const named = PICKER_GROUPS.find(g => names(g).some(name => group.includes(name)));
  if (named) return named;
  // Later chapters build on earlier words ("monopoly demand"), so they get the first look
  const keyed = [...PICKER_GROUPS].reverse().find(g => g.keywords.some(word => group.includes(word)));
  return keyed || OTHER_GROUP;
}

// A graph's state as a URL fragment, readable and editable: type=tax&taxAmt=2.5&showGrid=1
function encodeGraphState(state) {
  const pairs = Object.entries(state.fields || {}).map(([name, value]) => {
    const text = value === true ? '1' : value === false ? '0' : String(value);
    return `${encodeURIComponent(name)}=${encodeURIComponent(text)}`;
  });
  return [`type=${encodeURIComponent(state.type)}`, ...pairs].join('&');
}

// Returns null for a fragment that isn't a graph. A pair that won't decode is skipped.
function decodeGraphState(fragment) {
  const fields = {};
  let type = null;
  String(fragment || '').replace(/^#/, '').split('&').forEach(pair => {
    const eq = pair.indexOf('=');
    if (eq < 1) return;
    try {
      const name = decodeURIComponent(pair.slice(0, eq));
      const value = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, ' '));
      if (name === 'type') type = value;
      else fields[name] = value;
    } catch (e) { /* malformed percent-escape */ }
  });
  return type ? { type, fields } : null;
}

// ---- Drawing helpers for registered types ----

// Everything drawn into a layer belongs to one build step. Steps are cumulative and
// numbered from 1; anything drawn straight onto the panel always shows.
function layer(svg, step) { return el('g', { 'data-step': step }, svg); }

function shade(svg, points, cfg, kind, label) {
  const region = REGIONS[kind];
  const pts = points.map(([q, p]) => `${plotX(q, cfg)},${plotY(p, cfg)}`).join(' ');
  el('polygon', { points: pts, fill: region.color, stroke: 'none', opacity: 0.25, 'data-region': kind }, svg);
  const text = label === undefined ? region.label : label;
  if (text) {
    const cq = points.reduce((s, pt) => s + pt[0], 0) / points.length;
    const cp = points.reduce((s, pt) => s + pt[1], 0) / points.length;
    textBg(svg, plotX(cq, cfg), plotY(cp, cfg) + 4, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: region.color });
  }
}

// Dot at (q, p) with dashed guides to both axes. The axes get the values, or qLabel and
// pLabel (Q0, P0) on conceptual graphs.
function markPoint(svg, q, p, cfg, opts = {}) {
  const { label, qLabel, pLabel, color = C.ink, guides = true } = opts;
  const x = plotX(q, cfg), y = plotY(p, cfg);
  const x0 = plotX(cfg.qtyMin, cfg), y0 = plotY(cfg.priceMin, cfg);
  if (guides) {
    el('line', { x1: x, y1: y, x2: x, y2: y0, stroke: C.guide, 'stroke-width': 1, 'stroke-dasharray': '5,4' }, svg);
    el('line', { x1: x, y1: y, x2: x0, y2: y, stroke: C.guide, 'stroke-width': 1, 'stroke-dasharray': '5,4' }, svg);
    if (cfg.symbolic) {
      // Two points can share a quantity or a price (Q0 and Q1 on a vertical curve); list both rather than print one on the other
      const row = qLabel ? axisLabelSlot('x', x, qLabel.length * 9, qLabel) : null;
      const height = pLabel ? axisLabelSlot('y', y, pLabel.length * 9, pLabel) : null;
      if (row !== null) el('text', { x, y: y0 + 20 + row * 14, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: color }, svg).textContent = qLabel;
      if (height !== null) el('text', { x: x0 - 10, y: height + 4, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 'bold', fill: color }, svg).textContent = pLabel;
    } else {
      drawInterceptLabels(svg, q, p, cfg, { color: C.supply });
    }
  }
  el('circle', { cx: x, cy: y, r: 5.5, fill: color, stroke: 'white', 'stroke-width': 2 }, svg);
  if (label) textBg(svg, x + 8, y - 12, label, { 'font-size': 15, 'font-weight': 'bold', fill: color });
}

// ---- Moving labels clear of what's drawn ----

// A label's offset from its point or curve is a rule of thumb, and no rule works for every set
// of numbers. So once a panel is drawn, any label on a curve, a point, or another label moves
// to the nearest clear spot on the plot. The drawing isn't in the document yet, so getBBox
// isn't available and text sizes are estimated from Arial's letter widths.
function estimateWidth(text, fontSize, bold) {
  let em = 0;
  for (const ch of String(text)) em += /[ilj.,:;'!|ftI ()]/.test(ch) ? 0.3 : /[A-Z]/.test(ch) ? 0.72 : 0.56;
  return em * fontSize * (bold ? 1.06 : 1);
}

// The inked area of each line of a <text>, shifted by (dx, dy)
function estimateLabelBoxes(node, dx = 0, dy = 0) {
  const size = parseFloat(node.getAttribute('font-size')) || 13;
  const bold = node.getAttribute('font-weight') === 'bold';
  const anchor = node.getAttribute('text-anchor') || 'start';
  const x = +node.getAttribute('x') + dx, y = +node.getAttribute('y') + dy;
  const tspans = [...node.querySelectorAll('tspan')];
  const lines = tspans.length ? tspans.map(t => t.textContent) : [node.textContent];
  return lines.map((line, i) => {
    const w = estimateWidth(line, size, bold);
    const left = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    return { x: left, y: y + i * size * 1.25 - size * 0.8, w, h: size * 0.95 };
  });
}

function relaxLabels(panel) {
  const hitsBox = (a, b, box) => {
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    for (const [p, q] of [[-dx, a.x - box.x], [dx, box.x + box.w - a.x], [-dy, a.y - box.y], [dy, box.y + box.h - a.y]]) {
      if (p === 0) { if (q < 0) return false; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return true;
  };
  const touch = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const grow = (b, m) => ({ x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m });

  const segments = [];
  panel.querySelectorAll('line, polyline').forEach(n => {
    if (n.closest('.axes, .grid') || !(parseFloat(n.getAttribute('stroke-width')) >= 1.5)) return;
    const pts = n.localName === 'line'
      ? [{ x: +n.getAttribute('x1'), y: +n.getAttribute('y1') }, { x: +n.getAttribute('x2'), y: +n.getAttribute('y2') }]
      : n.getAttribute('points').trim().split(/\s+/).map(pair => { const [x, y] = pair.split(',').map(Number); return { x, y }; });
    for (let i = 1; i < pts.length; i++) segments.push([pts[i - 1], pts[i]]);
  });
  const dots = [...panel.querySelectorAll('circle')].map(c => {
    const r = +c.getAttribute('r') || 0;
    return { x: +c.getAttribute('cx') - r, y: +c.getAttribute('cy') - r, w: 2 * r, h: 2 * r };
  });

  const plot = { x: PAD.left, y: PAD.top, w: W - PAD.left - PAD.right, h: H - PAD.top - PAD.bottom };
  const labels = [...panel.querySelectorAll('text')].filter(n => !n.closest('.axes') && !n.getAttribute('transform'));
  const placed = new Map(labels.map(n => [n, estimateLabelBoxes(n)]));
  const inPlot = b => b.x >= plot.x && b.y >= plot.y && b.x + b.w <= plot.x + plot.w && b.y + b.h <= plot.y + plot.h;

  const clear = (node, boxes) => boxes.every(raw => {
    const box = grow(raw, 2);
    if (segments.some(([a, b]) => hitsBox(a, b, box)) || dots.some(d => touch(box, d))) return false;
    return labels.every(other => other === node || placed.get(other).every(b => !touch(box, b)));
  });

  // Nearest first. A long label can need a bigger slide sideways than a short one needs up or down.
  const across = [0, 4, 8, 12, 16, 20, 26, 32, 40, 50, 65, 80, 100, 125, 150, 180];
  const down = [0, 4, 8, 12, 16, 20, 26, 32, 40, 50, 60];
  const moves = down.flatMap(dy => across.flatMap(dx => [[dx, dy], [-dx, dy], [dx, -dy], [-dx, -dy]]))
    .sort((a, b) => Math.hypot(a[0], a[1] * 1.3) - Math.hypot(b[0], b[1] * 1.3));

  labels.forEach(node => {
    const start = placed.get(node);
    if (!start.every(inPlot) || clear(node, start)) return; // margin labels stay where the axes put them
    const move = moves.find(([dx, dy]) => {
      const boxes = estimateLabelBoxes(node, dx, dy);
      return boxes.every(inPlot) && clear(node, boxes);
    });
    if (!move) return;
    const [dx, dy] = move;
    const shift = (n, attr, d) => n.setAttribute(attr, +n.getAttribute(attr) + d);
    shift(node, 'x', dx);
    shift(node, 'y', dy);
    node.querySelectorAll('tspan').forEach(t => shift(t, 'x', dx));
    placed.set(node, estimateLabelBoxes(node));
  });
}

// ---- The registry ----

const GraphTypes = (() => {
  const types = new Map();
  const domId = (def, fieldId) => `${def.id}__${fieldId}`;

  function register(def) {
    if (types.has(def.id)) throw new Error(`Duplicate graph type: ${def.id}`);
    types.set(def.id, def);
  }
  const get = id => types.get(id);
  const all = () => [...types.values()];
  const replacedIds = def => (def.replaces ? [].concat(def.replaces) : []);

  // The registered type that took over from an id, following chains, or null if none did
  function replacementFor(id) {
    let found = null, current = id;
    for (let hops = 0; hops < 20; hops++) {
      const next = all().find(def => def.id !== current && replacedIds(def).includes(current));
      if (!next) break;
      found = next;
      current = next.id;
    }
    return found;
  }

  // Types grouped for the picker, in chapter order, leaving out chapters with nothing in them
  function pickerSections(entries) {
    const sections = [...PICKER_GROUPS, OTHER_GROUP].map(group => ({ group, types: [] }));
    entries.forEach(entry => sections.find(s => s.group === pickerGroup(entry.group)).types.push(entry));
    return sections.filter(s => s.types.length);
  }

  function fieldDefault(f) {
    if (f.value !== undefined) return f.value;
    if (f.options) return f.options[0][0];
    return f.type === 'checkbox' ? false : f.type === 'number' ? 0 : '';
  }

  // Field values with nothing read from the page, for tests and scripted builds
  function defaults(def) {
    const v = { goodName: 'the good', qtyUnit: '', pricePrefix: '$' };
    (def.fields || []).forEach(f => { if (f.id) v[f.id] = fieldDefault(f); });
    if (def.steps) { v.mode = 'answer'; v.step = def.steps.length; }
    if (def.usesSD) {
      v.supply = lineFromPoints(...SD_DEFAULTS.supply);
      v.demand = lineFromPoints(...SD_DEFAULTS.demand);
      v.s0Label = 'S0'; v.d0Label = 'D0'; v.eqLabel = 'A';
    }
    return v;
  }

  // A preset's values as compute() sees them. A preset may set the shared S0/D0 fields by their form ids.
  function presetValues(def, preset) {
    const v = defaults(def);
    const line = (prefix, start) => ['q1', 'p1', 'q2', 'p2'].map((k, i) => {
      const value = preset.values[`${prefix}_${k}`];
      return value === undefined ? start[i] : value;
    });
    Object.entries(preset.values).forEach(([id, value]) => { if (!/^[sd]0_/.test(id)) v[id] = value; });
    if (def.usesSD) {
      v.supply = lineFromPoints(...line('s0', SD_DEFAULTS.supply));
      v.demand = lineFromPoints(...line('d0', SD_DEFAULTS.demand));
      if (preset.values.s0_label !== undefined) v.s0Label = preset.values.s0_label;
      if (preset.values.d0_label !== undefined) v.d0Label = preset.values.d0_label;
    }
    return v;
  }

  function readValues(def, base) {
    const v = { goodName: base.goodName, qtyUnit: base.qtyUnit, pricePrefix: base.pricePrefix };
    (def.fields || []).forEach(f => {
      if (!f.id) return;
      v[f.id] = f.type === 'toggle' ? toggleVal(domId(def, f.id)) : val(domId(def, f.id));
    });
    if (def.steps) {
      v.mode = toggleVal(domId(def, '__mode'));
      v.step = +val(domId(def, '__step'));
    }
    if (def.usesSD) {
      v.supply = base.supply; v.demand = base.demand;
      v.s0Label = base.s0Label; v.d0Label = base.d0Label; v.eqLabel = base.eqLabel;
    }
    return v;
  }

  function panelConfig(panel, base, i) {
    const useAuto = val('autoRange') !== false;
    const range = rangeFromPoints(panel.points || []);
    const cfg = { ...base, ...(useAuto || i > 0 ? range : {}) };
    if (panel.x) cfg.xAxisTitle = panel.x;
    if (panel.y) cfg.yAxisTitle = panel.y;
    if (panel.yPrefix !== undefined) cfg.yTickPrefix = panel.yPrefix;
    applyAxisOverrides(cfg, i);
    if (useAuto && i === 0) {
      const fields = { qtyMin: 'qtyMin', qtyMax: 'qtyMax', qtyStep: 'qtyStep', priceMin: 'priceMin', priceMax: 'priceMax', priceStep: 'priceStep' };
      Object.keys(fields).forEach(k => { const e = document.getElementById(fields[k]); if (e) e.value = range[k]; });
    }
    return cfg;
  }

  // opts.values builds from given values instead of the form; opts.stepLimit overrides the step shown
  function build(def, base, forExport, opts = {}) {
    const v = opts.values || readValues(def, base);
    const model = def.compute(v);
    const panels = def.panels(v, model);
    // The preview limits panels per row to what the screen can show readably. Exports keep the type's own layout.
    const ownCols = Math.max(1, Math.min(def.cols || panels.length, panels.length));
    const cols = !forExport && base.previewCols ? Math.min(ownCols, base.previewCols) : ownCols;
    const rows = Math.ceil(panels.length / cols);
    const cw = cols * W, ch = rows * H;

    const root = document.createElementNS(SVG_NS, 'svg');
    root.setAttribute('xmlns', SVG_NS);
    root.setAttribute('viewBox', `0 0 ${cw} ${ch}`);
    const font = `font-family: ${base.font}, Arial, sans-serif;`;
    if (forExport) {
      root.setAttribute('width', cw);
      root.setAttribute('height', ch);
      root.setAttribute('style', font);
    } else {
      root.setAttribute('width', '100%');
      root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      root.setAttribute('style', `${font} max-width: ${cw}px;`);
      root.setAttribute('aria-label', [def.label, ...panels.map(p => p.title).filter(Boolean)].join(': '));
    }
    el('rect', { x: 0, y: 0, width: cw, height: ch, fill: 'white' }, root);

    // Each panel is a nested svg with the usual W x H coordinates, so the drawing helpers work unchanged
    panels.forEach((panel, i) => {
      const inner = el('svg', { x: (i % cols) * W, y: Math.floor(i / cols) * H, width: W, height: H, viewBox: `0 0 ${W} ${H}` }, root);
      const cfg = panelConfig(panel, base, i);
      if (cfg.showGrid && !cfg.symbolic) drawGrid(inner, cfg);
      drawAxes(inner, cfg);
      if (panel.title) {
        el('text', { x: (PAD.left + W - PAD.right) / 2, y: 28, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold', fill: C.ink }, inner).textContent = panel.title;
      }
      resetEqLabels();
      resetInterceptLabels(true);
      panel.draw(inner, cfg, model, v);
      relaxLabels(inner);
    });

    if (def.steps) {
      const limit = opts.stepLimit !== undefined ? opts.stepLimit
        : v.mode === 'question' ? (def.questionStep || 1) : v.step;
      root.querySelectorAll('[data-step]').forEach(g => {
        if (+g.getAttribute('data-step') > limit) g.remove();
      });
    }

    if (base.annotation) {
      textBg(root, cw - PAD.right - 8, ch - PAD.bottom - 10, base.annotation, { 'font-size': 15, 'font-weight': 'bold', fill: '#2563eb', 'text-anchor': 'end' });
    }
    if (!forExport && def.summary) showReadout(def.summary(model, v));
    return root;
  }

  function showReadout(rows) {
    const box = document.getElementById('graph-readout');
    if (!box) return;
    box.textContent = rows.map(([label, value]) => `${label}: ${value}`).join('   |   ');
  }

  // ---- Form generation ----

  function fieldNode(def, f) {
    const wrap = document.createElement(f.type === 'header' ? 'h3' : 'div');
    if (f.type === 'header') {
      wrap.className = 'section-header';
      wrap.textContent = f.label;
      return wrap;
    }
    const id = domId(def, f.id);
    const initial = fieldDefault(f);
    if (f.type === 'checkbox') {
      wrap.className = 'checkbox-row';
      const input = document.createElement('input');
      input.type = 'checkbox'; input.id = id; input.checked = initial;
      const label = document.createElement('label');
      label.htmlFor = id; label.textContent = f.label;
      wrap.append(input, label);
      return wrap;
    }
    wrap.className = 'form-group';
    if (f.type === 'toggle') {
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = f.label;
      const group = document.createElement('div');
      group.className = 'toggle-group';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', f.label);
      f.options.forEach(([value, text]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toggle-btn' + (value === initial ? ' active' : '');
        btn.setAttribute('aria-pressed', String(value === initial));
        btn.dataset.field = id; btn.dataset.val = value; btn.textContent = text;
        group.appendChild(btn);
      });
      wrap.append(label, group);
      return wrap;
    }
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = f.label;
    wrap.appendChild(label);
    if (f.type === 'select') {
      const select = document.createElement('select');
      select.id = id;
      f.options.forEach(([value, text]) => select.add(new Option(text, value, false, value === initial)));
      wrap.appendChild(select);
    } else {
      const input = document.createElement('input');
      input.type = f.type || 'number'; input.id = id; input.value = initial;
      ['step', 'min', 'max'].forEach(k => { if (f[k] !== undefined) input.setAttribute(k, f[k]); });
      wrap.appendChild(input);
    }
    return wrap;
  }

  function sectionNode(def) {
    const section = document.createElement('div');
    section.id = `section-${def.id}`;
    section.className = 'hidden';
    section.appendChild(fieldNode(def, { type: 'header', label: def.label }));
    if (def.steps) {
      section.appendChild(fieldNode(def, { type: 'toggle', id: '__mode', label: 'Mode', options: [['answer', 'Answer Key'], ['question', 'Question (blank)']] }));
      section.appendChild(fieldNode(def, {
        type: 'select', id: '__step', label: 'Show through step', value: String(def.steps.length),
        options: def.steps.map((name, i) => [String(i + 1), `${i + 1}. ${name}`]),
      }));
    }
    (def.fields || []).forEach(f => section.appendChild(fieldNode(def, f)));
    if (def.presets) {
      const row = document.createElement('div');
      row.className = 'form-group';
      const label = document.createElement('span');
      label.className = 'field-label';
      label.textContent = 'Quick presets';
      const btns = document.createElement('div');
      btns.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px;';
      btns.setAttribute('role', 'group');
      btns.setAttribute('aria-label', 'Quick presets');
      def.presets.forEach(preset => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toggle-btn';
        btn.textContent = preset.label;
        btn.addEventListener('click', () => {
          Object.entries(preset.values).forEach(([id, value]) => {
            const e = document.getElementById(domId(def, id)) || document.getElementById(id);
            if (!e) { setToggle(domId(def, id), value); return; }
            if (e.type === 'checkbox') e.checked = value; else e.value = value;
          });
          render();
        });
        btns.appendChild(btn);
      });
      row.append(label, btns);
      section.appendChild(row);
    }
    return section;
  }

  // Adds the form sections. ui.js builds the picker from pickerSections().
  function mount() {
    const sections = document.getElementById('registered-sections');
    all().forEach(def => {
      // A type whose id matches a form section already on the page takes it over
      const existing = document.getElementById(`section-${def.id}`);
      if (existing) existing.remove();
      sections.appendChild(sectionNode(def));
    });
  }

  // ---- Economics tests: run compute() and check the numbers, with no drawing ----

  function assertions(failures) {
    return {
      near(actual, expected, label = 'value', tol = 1e-6) {
        if (!(Math.abs(actual - expected) <= tol)) failures.push(`${label}: expected ${expected}, got ${actual}`);
      },
      ok(condition, label = 'condition') {
        if (!condition) failures.push(`${label}: not true`);
      },
    };
  }

  function runEconTests() {
    const results = [];
    all().forEach(def => {
      // A type with no economics tests is a failure, not a pass
      if (!def.tests || !def.tests.length) {
        results.push({ type: def.id, name: '(no tests)', failures: ['Every graph type needs at least one economics test'] });
        return;
      }
      def.tests.forEach(t => {
        const failures = [];
        try {
          const v = { ...defaults(def), ...(t.v || {}) };
          t.check(def.compute(v), assertions(failures), v);
        } catch (e) {
          failures.push(`threw: ${e.message}`);
        }
        results.push({ type: def.id, name: t.name, failures });
      });
    });
    return results;
  }

  return { register, get, all, defaults, build, mount, runEconTests, assertions, replacementFor, replacedIds, pickerSections, presetValues };
})();
