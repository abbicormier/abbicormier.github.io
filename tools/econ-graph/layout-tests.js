// ==============================================================
// LAYOUT CHECKS
// Geometry a person would object to: labels on top of each other or on a curve, marks off the
// plot, numbers on a conceptual graph. tests/index.html and the "Run Auto-Tests" button share them.
// ==============================================================

const LayoutChecks = (() => {
  const PLOT = { left: PAD.left, right: W - PAD.right, top: PAD.top, bottom: H - PAD.bottom };
  const SLACK = 1.5;           // grace on an edge test, in SVG units
  const LINE_MIN = 1.5;        // a stroke this wide counts as a curve or bracket; guides are 1
  const CURVE_MIN = 2;         // a stroke this wide is a curve and has to stay on the plot
  const BASE = { font: 'Arial', showGrid: true, showInterceptLabels: true, showDashed: true, pricePrefix: '$', goodName: 'the good', qtyUnit: '', symbolic: false, annotation: '' };

  const panelsOf = svg => {
    const inner = [...svg.children].filter(c => c.localName === 'svg');
    return inner.length ? inner : [svg];
  };

  // Maps a node's own coordinates to its panel's
  function matrixTo(panel, node) {
    let m = new DOMMatrix();
    for (let n = node; n && n !== panel; n = n.parentNode) {
      const list = n.transform && n.transform.baseVal;
      if (!list) continue;
      for (let i = list.numberOfItems - 1; i >= 0; i--) {
        const t = list.getItem(i).matrix;
        m = new DOMMatrix([t.a, t.b, t.c, t.d, t.e, t.f]).multiply(m);
      }
    }
    return m;
  }

  const apply = (m, x, y) => { const p = m.transformPoint({ x, y }); return { x: p.x, y: p.y }; };

  function boxTo(m, b) {
    const corners = [apply(m, b.x, b.y), apply(m, b.x + b.width, b.y), apply(m, b.x, b.y + b.height), apply(m, b.x + b.width, b.y + b.height)];
    const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }

  // getBBox spans the font's full ascent and descent, which is taller than the letters.
  // Comparing that would flag labels that visibly clear each other.
  const inkOf = b => ({ x: b.x + 0.5, y: b.y + b.h * 0.2, w: Math.max(b.w - 1, 0), h: b.h * 0.62 });

  // Each line of a multi-line label separately, so a short line doesn't claim the width of a long one
  function textBoxes(node, m) {
    const lines = [...node.querySelectorAll('tspan')];
    const boxes = lines.map(line => { try { return line.getBBox(); } catch (e) { return null; } }).filter(b => b && b.width > 0);
    return (boxes.length ? boxes : [node.getBBox()]).map(b => boxTo(m, b));
  }

  function collectText(panel) {
    return [...panel.querySelectorAll('text')].map(node => {
      const inAxes = node.closest('.axes');
      const kind = !inAxes ? 'label' : node.getAttribute('font-weight') === 'bold' ? 'axis-title' : 'tick';
      const m = matrixTo(panel, node);
      return { node, kind, text: node.textContent.trim(), full: boxTo(m, node.getBBox()), lines: textBoxes(node, m) };
    });
  }

  function linePoints(node, m) {
    if (node.localName === 'line') {
      const a = name => +node.getAttribute(name);
      return [apply(m, a('x1'), a('y1')), apply(m, a('x2'), a('y2'))];
    }
    if (node.localName === 'polyline' || node.localName === 'polygon') {
      return (node.getAttribute('points') || '').trim().split(/\s+/).filter(Boolean)
        .map(pair => { const [x, y] = pair.split(',').map(Number); return apply(m, x, y); });
    }
    const length = node.getTotalLength(), steps = 60, out = [];
    for (let i = 0; i <= steps; i++) {
      const p = node.getPointAtLength(length * i / steps);
      out.push(apply(m, p.x, p.y));
    }
    return out;
  }

  function collectLines(panel) {
    const out = [];
    panel.querySelectorAll('line, polyline, path').forEach(node => {
      if (node.closest('.axes, .grid, .debug-overlay')) return;
      const style = getComputedStyle(node);
      const width = parseFloat(style.strokeWidth);
      if (style.stroke === 'none' || !(width >= LINE_MIN)) return;
      out.push({ node, width, stroke: node.getAttribute('stroke') || style.stroke, points: linePoints(node, matrixTo(panel, node)) });
    });
    return out;
  }

  // Liang-Barsky: does the segment from a to b pass through the box?
  function segmentHitsBox(a, b, box) {
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    const edges = [[-dx, a.x - box.x], [dx, box.x + box.w - a.x], [-dy, a.y - box.y], [dy, box.y + box.h - a.y]];
    for (const [p, q] of edges) {
      if (p === 0) { if (q < 0) return false; continue; }
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
    }
    return true;
  }

  const overlaps = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
  const onPlot = p => p.x >= PLOT.left - SLACK && p.x <= PLOT.right + SLACK && p.y >= PLOT.top - SLACK && p.y <= PLOT.bottom + SLACK;
  const quote = t => `"${t.text.slice(0, 25)}"`;
  // A money amount, a bare number, or a value after a colon or equals sign. "|E| = 1" and "MU = 0" are
  // statements of the concept rather than data, so 0 and 1 are allowed there.
  const NUMBER = /\$\s?\d|^\s*\d+(\.\d+)?\s*$|[:=]\s*(?![01](?![\d.]))\d/;

  function checkPanel(panel, opts, where) {
    const issues = [];
    const texts = collectText(panel);
    const lines = collectLines(panel);
    const circles = [...panel.querySelectorAll('circle')].filter(c => !c.closest('.debug-overlay'));
    const polygons = [...panel.querySelectorAll('polygon')].filter(p => !p.closest('.debug-overlay'));
    const marks = texts.filter(t => t.kind === 'label' || t.kind === 'axis-title');
    const inPanelSize = { w: +panel.getAttribute('width') || W, h: +panel.getAttribute('height') || H };
    const add = msg => issues.push(`${where}${msg}`);

    // Nothing should be cut off at the panel's edge, the rotated Y axis title included
    texts.forEach(t => {
      const b = t.full;
      if (b.x < -2 || b.y < -2 || b.x + b.w > inPanelSize.w + 2 || b.y + b.h > inPanelSize.h + 2) {
        add(`${quote(t)} falls outside its panel`);
      }
    });

    // Labels on labels. Tick numbers are exempt against labels because intercept labels sit
    // on an opaque patch on purpose; two ticks colliding is still a real problem.
    for (let i = 0; i < marks.length; i++) {
      for (let j = i + 1; j < marks.length; j++) {
        const a = marks[i], b = marks[j];
        // The same text in the same spot reads as one label, even if its size differs slightly
        const center = t => ({ x: t.full.x + t.full.w / 2, y: t.full.y + t.full.h / 2 });
        if (a.text === b.text && Math.hypot(center(a).x - center(b).x, center(a).y - center(b).y) < 3) continue;
        if (a.lines.some(x => b.lines.some(y => overlaps(inkOf(x), inkOf(y))))) add(`labels overlap: ${quote(a)} and ${quote(b)}`);
      }
    }
    const ticks = texts.filter(t => t.kind === 'tick');
    for (let i = 0; i < ticks.length; i++) {
      for (let j = i + 1; j < ticks.length; j++) {
        if (overlaps(inkOf(ticks[i].full), inkOf(ticks[j].full))) add(`tick labels collide: ${quote(ticks[i])} and ${quote(ticks[j])}`);
      }
    }

    // Labels on curves and on points
    texts.filter(t => t.kind === 'label').forEach(t => {
      const inks = t.lines.map(inkOf);
      const hit = lines.find(l => l.points.some((p, i) => i > 0 && inks.some(ink => segmentHitsBox(l.points[i - 1], p, ink))));
      if (hit) add(`label ${quote(t)} sits on a ${hit.stroke} line`);
      circles.forEach(c => {
        const r = +c.getAttribute('r') || 0;
        const p = apply(matrixTo(panel, c), +c.getAttribute('cx'), +c.getAttribute('cy'));
        const dot = { x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r };
        if (inks.some(ink => overlaps(ink, dot))) add(`label ${quote(t)} covers the point at (${Math.round(p.x)}, ${Math.round(p.y)})`);
      });
    });

    // Marks off the plot usually mean panel.points left something out
    circles.forEach(c => {
      const p = apply(matrixTo(panel, c), +c.getAttribute('cx'), +c.getAttribute('cy'));
      if (!onPlot(p)) add(`a point at (${Math.round(p.x)}, ${Math.round(p.y)}) is off the plot`);
    });
    polygons.forEach(node => {
      if (linePoints(node, matrixTo(panel, node)).some(p => !onPlot(p))) add(`a shaded ${node.getAttribute('data-region') || 'region'} runs off the plot`);
    });
    lines.filter(l => l.width >= CURVE_MIN).forEach(l => {
      const off = l.points.find(p => !onPlot(p));
      if (off) add(`a ${l.stroke} line runs off the plot at (${Math.round(off.x)}, ${Math.round(off.y)})`);
    });

    // Broken numbers
    panel.querySelectorAll('*').forEach(n => {
      [...n.attributes].forEach(a => {
        if (a.name !== 'aria-label' && /NaN|Infinity|undefined/.test(a.value)) add(`<${n.localName}> has ${a.name}="${a.value.slice(0, 30)}"`);
      });
    });
    texts.forEach(t => { if (/\b(NaN|undefined|null|Infinity)\b/.test(t.text)) add(`a label reads ${quote(t)}`); });

    // README rule 6
    if (opts.symbolic) texts.forEach(t => { if (NUMBER.test(t.text)) add(`conceptual graph prints a number: ${quote(t)}`); });

    return issues;
  }

  // Every problem in a drawn graph. The svg has to be in the document, or getBBox has nothing to
  // measure. It's measured at full size, because the browser's text metrics go wrong on a thumbnail.
  function check(svg, opts = {}) {
    const panels = panelsOf(svg);
    const width = svg.style.width;
    const box = svg.viewBox.baseVal;
    if (box && box.width) svg.style.width = `${box.width}px`;
    const issues = panels.flatMap((panel, i) => checkPanel(panel, opts, panels.length > 1 ? `panel ${i + 1}: ` : ''));
    svg.style.width = width;
    return issues;
  }

  // The values each type gets drawn with: defaults, every tested set, every preset, and question mode
  function cases(def) {
    const start = () => GraphTypes.defaults(def);
    const out = [{ name: 'defaults', values: start() }];
    (def.tests || []).filter(t => t.v).forEach(t => out.push({ name: t.name, values: { ...start(), ...t.v } }));
    (def.presets || []).forEach(p => out.push({ name: `preset: ${p.label}`, values: GraphTypes.presetValues(def, p) }));
    if (def.steps) out.push({ name: 'question mode', values: { ...start(), mode: 'question' } });
    return out;
  }

  // Draws every registered type in number and conceptual mode into holder. keep leaves the drawings there.
  function runRegistered(holder, keep = false) {
    const results = [];
    GraphTypes.all().forEach(def => {
      cases(def).forEach(c => {
        [false, true].forEach(symbolic => {
          let failures = [];
          let svg = null;
          try {
            svg = GraphTypes.build(def, { ...BASE, symbolic }, false, { values: c.values });
            holder.appendChild(svg);
            failures = check(svg, { symbolic });
          } catch (e) {
            failures = [`threw: ${e.message}`];
          }
          if (svg && !keep) svg.remove();
          results.push({ type: def.id, name: `layout${symbolic ? ' (conceptual)' : ''}: ${c.name}`, failures });
        });
      });
    });
    return results;
  }

  return { check, cases, runRegistered };
})();

// ==============================================================
// AUTOMATED TEST HARNESS
// ==============================================================

function runAllTests() {
  const results = [];
  const log = (msg, pass) => results.push({ msg, pass });

  // Save current state, and start each case from the page's defaults rather than from what's typed in
  const savedType = currentType;
  const savedValues = readControls();

  // Force auto-range on for testing
  const arEl = document.getElementById('autoRange');
  if (arEl) arEl.checked = true;

  // Test configurations: [type, overrides, description]
  const tests = [
    ['supply-demand', {}, 'Basic S&D (defaults)'],
    ['supply-demand', { s0_q1: 20, s0_p1: 1, s0_q2: 200, s0_p2: 10, d0_q1: 20, d0_p1: 10, d0_q2: 200, d0_p2: 1 }, 'Basic S&D (small range)'],
    ['supply-demand', { s0_q1: 100, s0_p1: 5, s0_q2: 500, s0_p2: 25, d0_q1: 100, d0_p1: 25, d0_q2: 500, d0_p2: 5 }, 'Basic S&D (large range)'],
    ['shift', {}, 'Shift (defaults)'],
    ['shift', { shiftAmt: 100 }, 'Shift (large shift)'],
    ['tax', {}, 'Tax (defaults)'],
    ['tax', { taxAmt: 5 }, 'Tax (large tax)'],
    ['subsidy', {}, 'Subsidy (defaults)'],
    ['subsidy', { subsidyAmt: 5 }, 'Subsidy (large)'],
    ['price-control', {}, 'Price Floor (defaults)'],
    ['price-control', { controlPrice: 4, controlType: 'ceiling' }, 'Price Ceiling'],
    ['price-control', { controlPrice: 5 }, 'Price Floor (non-binding)'],
    ['quota', {}, 'Quota (defaults)'],
    ['externality', {}, 'Externality neg-prod (defaults)'],
    ['externality', { extType: 'neg-cons' }, 'Externality neg-cons'],
    ['externality', { extType: 'pos-prod' }, 'Externality pos-prod'],
    ['externality', { extType: 'pos-cons' }, 'Externality pos-cons'],
    ['externality', { extAmt: 5 }, 'Externality (large)'],
    ['budget', {}, 'Budget (defaults)'],
    ['budget', { budgetShowSecond: true }, 'Budget (two lines)'],
    ['trade', {}, 'Trade (defaults)'],
    ['trade', { worldPrice: 10 }, 'Trade (high wp)'],
    ['cost-curves', {}, 'Cost Curves (defaults)'],
  ];

  // Also test with annotation
  tests.push(['supply-demand', { annotationText: 'Spring 2025 - ECON 101' }, 'S&D + long annotation']);

  const plotLeft = PAD.left, plotRight = W - PAD.right;
  const plotTop = PAD.top, plotBot = H - PAD.bottom;

  // Must attach to DOM briefly for getBBox to work
  const temp = document.createElement('div');
  temp.style.position = 'absolute';
  temp.style.left = '-9999px';
  document.body.appendChild(temp);

  // Only the original types still on the page. Registered types get the fuller checks below.
  const originals = new Set(pickerEntries().filter(t => !GraphTypes.get(t.id)).map(t => t.id));

  tests.filter(([type]) => originals.has(type)).forEach(([type, overrides, desc]) => {
    // Reset to defaults
    writeControls(pristineControls);
    // Apply overrides
    writeControls(overrides);
    currentType = type;

    // Force auto-range
    if (arEl) arEl.checked = true;

    // Build SVG in memory
    const cfg = getConfig();
    const svg = buildSVG(cfg);
    temp.appendChild(svg);

    let issues = [];

    // CHECK 1: All <text> elements within SVG bounds (skip rotated labels)
    svg.querySelectorAll('text').forEach(t => {
      if (t.getAttribute('transform')) return; // skip rotated Y-axis title
      try {
        const bbox = t.getBBox();
        const txt = t.textContent.substring(0, 25);
        if (bbox.x < -5) issues.push(`"${txt}" off left`);
        if (bbox.x + bbox.width > W + 5) issues.push(`"${txt}" off right`);
        if (bbox.y < -5) issues.push(`"${txt}" off top`);
        if (bbox.y + bbox.height > H + 5) issues.push(`"${txt}" off bottom`);
      } catch (e) {}
    });

    // CHECK 2: Curve lines — endpoints shouldn't be AT the very edge of the plot
    svg.querySelectorAll('line').forEach(ln => {
      const sw = parseFloat(ln.getAttribute('stroke-width'));
      if (sw < 2) return; // skip grid/axis lines
      const color = ln.getAttribute('stroke') || '';
      if (color === '#222') return; // skip axis lines
      const y1 = +ln.getAttribute('y1'), y2 = +ln.getAttribute('y2');
      const x1 = +ln.getAttribute('x1'), x2 = +ln.getAttribute('x2');
      if (Math.abs(x1 - x2) < 2) return; // skip vertical lines (quota, etc.)
      if (Math.abs(y1 - plotTop) < 1) issues.push(`Curve ${color} clipped at TOP`);
      if (Math.abs(y2 - plotTop) < 1) issues.push(`Curve ${color} clipped at TOP`);
    });

    // CHECK 3: Text overlaps with other text
    const textBoxes = [];
    svg.querySelectorAll('text').forEach(t => {
      try {
        const bbox = t.getBBox();
        const txt = t.textContent.substring(0, 20);
        // Skip axis tick labels (they're expected to be close together)
        if (bbox.width < 30 && bbox.height < 15 && txt.match(/^\$?\d/)) return;
        textBoxes.push({ txt, x: bbox.x, y: bbox.y, w: bbox.width, h: bbox.height });
      } catch (e) {}
    });
    for (let i = 0; i < textBoxes.length; i++) {
      for (let j = i + 1; j < textBoxes.length; j++) {
        const a = textBoxes[i], b = textBoxes[j];
        const overlapX = a.x < b.x + b.w && a.x + a.w > b.x;
        const overlapY = a.y < b.y + b.h && a.y + a.h > b.y;
        if (overlapX && overlapY) {
          // Calculate overlap area
          const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
          const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
          const area = ox * oy;
          const minArea = Math.min(a.w * a.h, b.w * b.h);
          if (area > minArea * 0.3) { // >30% overlap
            issues.push(`Overlap: "${a.txt}" + "${b.txt}"`);
          }
        }
      }
    }

    // CHECK 4: Auto-range produced valid values
    if (cfg.qtyMin >= cfg.qtyMax) issues.push(`Bad Q range: ${cfg.qtyMin} >= ${cfg.qtyMax}`);
    if (cfg.priceMin >= cfg.priceMax) issues.push(`Bad P range: ${cfg.priceMin} >= ${cfg.priceMax}`);
    if (cfg.qtyStep <= 0) issues.push(`Bad Q step: ${cfg.qtyStep}`);
    if (cfg.priceStep <= 0) issues.push(`Bad P step: ${cfg.priceStep}`);

    // CHECK 5: Reasonable tick count
    const qTicks = (cfg.qtyMax - cfg.qtyMin) / cfg.qtyStep;
    const pTicks = (cfg.priceMax - cfg.priceMin) / cfg.priceStep;
    if (qTicks < 3) issues.push(`Too few Q ticks: ${qTicks}`);
    if (qTicks > 15) issues.push(`Too many Q ticks: ${qTicks}`);
    if (pTicks < 3) issues.push(`Too few P ticks: ${pTicks}`);
    if (pTicks > 15) issues.push(`Too many P ticks: ${pTicks}`);

    temp.innerHTML = '';

    if (issues.length === 0) {
      log(`✅ ${desc}: Q[${cfg.qtyMin},${cfg.qtyMax}]/${cfg.qtyStep} P[${cfg.priceMin},${cfg.priceMax}]/${cfg.priceStep}`, true);
    } else {
      log(`❌ ${desc}: ${issues.join('; ')}`, false);
    }
  });

  // Registered types: every set of values, in number and conceptual mode, drawn without touching the form
  writeControls(pristineControls);
  if (arEl) arEl.checked = true;
  LayoutChecks.runRegistered(temp).forEach(r => {
    const label = `${r.type}: ${r.name}`;
    if (r.failures.length) log(`❌ ${label}: ${r.failures.join('; ')}`, false);
    else log(`✅ ${label}`, true);
  });

  document.body.removeChild(temp);

  // Restore state
  writeControls(savedValues);
  currentType = savedType;
  render();

  // Display results, failures first
  const container = document.getElementById('testResults');
  const passed = results.filter(r => r.pass).length;
  const total = results.length;
  const safe = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  let html = `<div style="font-weight:bold; margin-bottom:4px; color:${passed === total ? '#22c55e' : '#ef4444'}">${passed}/${total} passed</div>`;
  [...results.filter(r => !r.pass), ...results.filter(r => r.pass)].forEach(r => {
    html += `<div style="color:${r.pass ? '#22c55e' : '#ef4444'}; margin:1px 0;">${safe(r.msg)}</div>`;
  });
  container.innerHTML = html;
  return { passed, total, results };
}
