// Consumer choice: budget lines, indifference curves, utility schedules, MU per dollar, deriving demand.

(() => {
  // ---- Pure helpers (no page access) ----

  const finite = Number.isFinite;
  const nonNeg = n => Math.max(0, +n || 0);
  const same = (a, b) => a === b || Math.abs(a - b) < 1e-9;
  const weight = a => Math.min(0.95, Math.max(0.05, +a || 0));
  const countOf = n => Math.min(5, Math.max(0, Math.round(+n || 0)));
  const show = (n, digits = 2) => {
    if (Number.isNaN(n)) return 'undefined';
    if (!finite(n)) return n > 0 ? '∞' : '-∞';
    return String(fmtNum(n, digits));
  };
  const money = (v, n) => `${v.pricePrefix}${show(n)}`;

  // Numbers out of whatever was typed: "10, 18 24;30" gives [10, 18, 24, 30]
  function parseList(text) {
    return String(text === undefined ? '' : text).split(/[\s,;]+/).filter(Boolean).map(Number).filter(finite);
  }

  // "4,16; 8,8" gives [[4, 16], [8, 8]]. Anything without two numbers, or with a negative one, is dropped.
  function parsePairs(text) {
    return String(text === undefined ? '' : text).split(';').map(parseList)
      .filter(pair => pair.length >= 2 && pair[0] >= 0 && pair[1] >= 0).map(pair => [pair[0], pair[1]]);
  }

  const runningTotal = list => list.reduce((out, n) => [...out, out[out.length - 1] + n], [0]);

  function midpointElasticity(q0, p0, q1, p1) {
    const midQ = (q0 + q1) / 2, midP = (p0 + p1) / 2;
    if (p1 === p0 || !midQ || !midP) return NaN;
    return ((q1 - q0) / midQ) / ((p1 - p0) / midP);
  }

  // Even steps in the ratio rather than the distance, because a hyperbola bends hardest near the axis
  function ratioSteps(from, to, count = 200) {
    return Array.from({ length: count + 1 }, (_, i) => (i === count ? to : from * (to / from) ** (i / count)));
  }

  // ---- A budget, with a free good handled honestly ----
  // A price of zero puts that intercept at infinity, so the line is horizontal or vertical.

  function makeBudget(pxIn, pyIn, incomeIn) {
    const px = nonNeg(pxIn), py = nonNeg(pyIn), income = nonNeg(incomeIn);
    const xInt = px > 0 ? income / px : Infinity;
    const yInt = py > 0 ? income / py : Infinity;
    let line = null;
    if (income > 0 && px > 0 && py > 0) line = lineFromPoints(0, yInt, xInt, 0);
    else if (income > 0 && py > 0) line = lineFromPoints(0, yInt, 1, yInt);
    else if (income > 0 && px > 0) line = verticalLine(xInt);
    const slope = py > 0 ? (px > 0 ? -px / py : 0) : (px > 0 ? -Infinity : NaN);
    return { px, py, income, xInt, yInt, line, slope };
  }

  function bundleStatus(budget, x, y) {
    const cost = budget.px * x + budget.py * y;
    const where = same(cost, budget.income) ? 'on' : cost < budget.income ? 'inside' : 'outside';
    return { cost, where };
  }

  // Price changes pivot the line on one intercept; income changes (or both prices moving together) shift it
  function describeChange(a, b) {
    const xSame = same(a.xInt, b.xInt), ySame = same(a.yInt, b.yInt);
    const out = (xSame || b.xInt > a.xInt) && (ySame || b.yInt > a.yInt);
    const dir = out ? 'out' : 'in';
    if (xSame && ySame) return { kind: 'none', short: 'No change', text: 'Same line: nothing the consumer can afford changes' };
    if (ySame) return { kind: 'rotate-x', short: `Rotates ${dir}`, text: `Rotates ${dir} around the Y-intercept; the X-intercept moves` };
    if (xSame) return { kind: 'rotate-y', short: `Rotates ${dir}`, text: `Rotates ${dir} around the X-intercept; the Y-intercept moves` };
    if (same(a.slope, b.slope)) return { kind: 'shift', short: `Shifts ${dir}`, text: `Parallel shift ${dir}: the slope stays the same` };
    return { kind: 'both', short: 'Rotates and shifts', text: 'Rotates and shifts: both intercepts move, and the slope changes' };
  }

  const placedLabels = ['P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z'];

  // Points set above, on, or below the line, spread evenly along it
  function placedPoints(budget, counts, xShown, yShown) {
    const kinds = [
      ...Array(counts.above).fill('above'), ...Array(counts.on).fill('on'), ...Array(counts.below).fill('below'),
    ];
    if (!budget.line) return [];
    return kinds.map((kind, i) => {
      const t = (i + 1) / (kinds.length + 1);
      const label = placedLabels[i % placedLabels.length];
      if (budget.line.vertical) {
        // Y is free, so being past the line means more X
        const off = 0.1 * budget.xInt;
        return { label, kind, x: Math.max(0, budget.xInt + (kind === 'above' ? off : kind === 'below' ? -off : 0)), y: t * yShown };
      }
      const x = t * (finite(budget.xInt) ? budget.xInt : xShown);
      const onLine = budget.line.evalAt(x);
      const off = 0.1 * budget.yInt;
      return { label, kind, x, y: kind === 'above' ? onLine + off : kind === 'below' ? Math.max(0, onLine - off) : onLine };
    });
  }

  // ---- Preferences ----
  // Each kind of utility knows its value, its best affordable bundle, the curve through a utility
  // level (cut exactly at the plot edges), and the demand curve for X that it implies.
  // Every form scales with the bundle: doubling both goods doubles U.

  const PREFS = {
    // U = X^a Y^(1-a): bowed curves, tangent to the budget line at the best bundle
    cobb: {
      name: a => `U = X^${show(a)} Y^${show(1 - a)}`,
      value: (x, y, a) => (x > 0 && y > 0 ? x ** a * y ** (1 - a) : 0),
      mrs: (x, y, a) => (x > 0 ? (a / (1 - a)) * (y / x) : Infinity),
      mrsText: (x, y, a) => `(a/(1-a))(Y/X) = (${show(a)}/${show(1 - a)})(${show(y)}/${show(x)})`,
      best(a, px, py, income) {
        if (px > 0 && py > 0) return { x: a * income / px, y: (1 - a) * income / py, kind: 'interior' };
        // With no money and a good that costs something, utility is stuck at zero whatever is free
        if (income <= 0 && (px > 0 || py > 0)) return { x: 0, y: 0, kind: 'interior' };
        return { x: NaN, y: NaN, kind: 'unbounded' };
      },
      curve(a, u, box) {
        if (!(u > 0)) return [];
        const yAt = x => (u / x ** a) ** (1 / (1 - a));
        const xAt = y => (u / y ** (1 - a)) ** (1 / a);
        const lo = Math.max(box.xMin, xAt(box.yMax));
        const hi = box.yMin > 0 ? Math.min(box.xMax, xAt(box.yMin)) : box.xMax;
        if (!(lo < hi)) return [];
        return ratioSteps(lo, hi).map(x => [x, Math.min(box.yMax, Math.max(box.yMin, yAt(x)))]);
      },
      // X = a I / P, so spending on X never changes
      demand(a, py, income, box) {
        const k = a * income;
        if (!(k > 0) || !(py > 0)) return [];
        const lo = Math.max(box.yMin, k / box.xMax);
        if (!(lo < box.yMax)) return [];
        return ratioSteps(box.yMax, lo).map(p => [k / p, p]);
      },
    },

    // U = aX + (1-a)Y: straight curves, so the best bundle is a corner unless the slopes match
    subs: {
      name: a => `U = ${show(a)}X + ${show(1 - a)}Y`,
      value: (x, y, a) => a * x + (1 - a) * y,
      mrs: (x, y, a) => a / (1 - a),
      mrsText: (x, y, a) => `a/(1-a) = ${show(a)}/${show(1 - a)}`,
      best(a, px, py, income) {
        if (!(px > 0) || !(py > 0)) return { x: NaN, y: NaN, kind: 'unbounded' };
        const mrs = a / (1 - a), ratio = px / py;
        if (same(mrs, ratio)) return { x: income / px / 2, y: income / py / 2, kind: 'tie' };
        return mrs > ratio ? { x: income / px, y: 0, kind: 'corner-x' } : { x: 0, y: income / py, kind: 'corner-y' };
      },
      curve(a, u, box) {
        if (!(u > 0)) return [];
        const lo = Math.max(box.xMin, (u - (1 - a) * box.yMax) / a);
        const hi = Math.min(box.xMax, (u - (1 - a) * box.yMin) / a);
        if (!(lo < hi)) return [];
        return [lo, hi].map(x => [x, (u - a * x) / (1 - a)]);
      },
      // Nothing above the switch price, indifferent at it, all income on X below it
      demand(a, py, income, box) {
        const pSwitch = py * a / (1 - a);
        if (!(income > 0) || !(py > 0)) return [];
        const top = Math.min(pSwitch, box.yMax);
        const pts = pSwitch < box.yMax ? [[0, box.yMax], [0, pSwitch]] : [];
        const lo = Math.max(box.yMin, income / box.xMax);
        if (lo < top) return [...pts, ...ratioSteps(top, lo).map(p => [income / p, p])];
        return [...pts, [box.xMax, pSwitch]];
      },
    },

    // U = min(X/a, Y/(1-a)): L-shaped curves, a vertical piece and a horizontal piece, no tangency at all
    comp: {
      name: a => `U = min(X/${show(a)}, Y/${show(1 - a)})`,
      value: (x, y, a) => Math.min(x / a, y / (1 - a)),
      mrs: () => NaN,
      mrsText: () => 'undefined at the kink',
      best(a, px, py, income) {
        const unitCost = a * px + (1 - a) * py;
        if (!(unitCost > 0)) return { x: NaN, y: NaN, kind: 'unbounded' };
        return { x: a * income / unitCost, y: (1 - a) * income / unitCost, kind: 'kink' };
      },
      curve(a, u, box) {
        if (!(u > 0)) return [];
        const kinkX = a * u, kinkY = (1 - a) * u;
        if (kinkX >= box.xMax || kinkY >= box.yMax) return [];
        const pts = [];
        if (kinkX >= box.xMin) pts.push([kinkX, box.yMax]);
        pts.push([Math.max(kinkX, box.xMin), Math.max(kinkY, box.yMin)]);
        if (kinkY >= box.yMin) pts.push([box.xMax, kinkY]);
        return pts;
      },
      // X = a I / (a P + (1-a) Py), which meets the quantity axis because X stays finite at a zero price
      demand(a, py, income, box) {
        if (!(income > 0)) return [];
        const xAt = p => a * income / (a * p + (1 - a) * py);
        if (!(py > 0)) return ratioSteps(box.yMax, Math.max(box.yMin, income / box.xMax)).map(p => [xAt(p), p]);
        const lo = Math.max(box.yMin, (a * income / box.xMax - (1 - a) * py) / a, 0);
        if (!(lo < box.yMax)) return [];
        return Array.from({ length: 101 }, (_, i) => box.yMax + (lo - box.yMax) * i / 100).map(p => [xAt(p), p]);
      },
    },
  };

  const formOf = v => PREFS[v.form] || PREFS.cobb;

  function bestBundle(pref, a, px, py, income) {
    const best = pref.best(a, px, py, income);
    const ok = finite(best.x) && finite(best.y);
    return {
      ...best,
      ok,
      u: ok ? pref.value(best.x, best.y, a) : Infinity,
      mrs: ok ? pref.mrs(best.x, best.y, a) : NaN,
      kind: ok && income <= 0 ? 'no-income' : best.kind,
    };
  }

  // The bundle on the budget line with utility u, walking from one point on the line to another
  function crossing(pref, a, from, to, u) {
    if (!finite(to[0]) || !finite(to[1])) return null;
    const at = t => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    const utility = t => pref.value(...at(t), a);
    if (!(utility(0) > u) || !(utility(1) < u)) return null;
    let lo = 0, hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (utility(mid) > u) lo = mid; else hi = mid;
    }
    return at((lo + hi) / 2);
  }

  // How the best bundle follows from MRS and the price ratio, in words, for the readout
  function optimumReason(best, budget, goodX, goodY) {
    const ratio = budget.py > 0 ? budget.px / budget.py : Infinity;
    switch (best.kind) {
      case 'interior': return `MRS = ${show(best.mrs)} = Px/Py = ${show(ratio)}: the curve is tangent to the budget line`;
      case 'corner-x': return `Corner: MRS ${show(best.mrs)} > Px/Py ${show(ratio)}, so all income goes to ${goodX}`;
      case 'corner-y': return `Corner: MRS ${show(best.mrs)} < Px/Py ${show(ratio)}, so all income goes to ${goodY}`;
      case 'tie': return `MRS = Px/Py = ${show(ratio)}: the curve lies on the budget line, so every bundle on it is equally good (the midpoint is shown)`;
      case 'kink': return 'Kink: no tangency, because the goods are used in a fixed ratio';
      case 'no-income': return 'No income, so the only bundle is nothing at all';
      default: return 'No finite best bundle: a free good that always adds utility can be taken without limit';
    }
  }

  // ---- Drawing helpers ----

  const boxOf = cfg => ({ xMin: cfg.qtyMin, xMax: cfg.qtyMax, yMin: cfg.priceMin, yMax: cfg.priceMax });

  // Axes are drawn before a panel's draw() runs. This replaces them with a different range, for a
  // scale shared between panels or a range that goes below zero.
  function setAxes(svg, cfg, range) {
    svg.querySelectorAll('.axes, .grid').forEach(node => node.remove());
    Object.assign(cfg, range);
    if (cfg.showGrid && !cfg.symbolic) drawGrid(svg, cfg);
    drawAxes(svg, cfg);
  }

  const X_RANGE = ['qtyMin', 'qtyMax', 'qtyStep'];
  const ALL_RANGE = [...X_RANGE, 'priceMin', 'priceMax', 'priceStep'];
  // Later panels follow the first, even when its axes were set by hand
  function matchAxes(svg, cfg, first, keys = ALL_RANGE) {
    if (keys.some(k => cfg[k] !== first[k])) setAxes(svg, cfg, Object.fromEntries(keys.map(k => [k, first[k]])));
  }

  // A range that takes in negative values, or null when the usual one starting at zero will do
  function rangeBelowZero(values) {
    const lo = Math.min(...values, 0), hi = Math.max(...values, 1);
    if (lo >= 0) return null;
    const step = niceStep(hi - lo);
    return { priceMin: Math.floor(lo / step) * step, priceMax: Math.ceil(hi * 1.05 / step) * step, priceStep: step };
  }

  // drawAxes skips the first tick; below zero that tick needs a number, and zero needs a line
  function drawZeroLine(svg, cfg) {
    el('line', { x1: PAD.left, y1: plotY(0, cfg), x2: W - PAD.right, y2: plotY(0, cfg), stroke: C.ink, 'stroke-width': 1.5 }, svg);
    if (cfg.symbolic) return;
    el('text', { x: PAD.left - 10, y: plotY(cfg.priceMin, cfg) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#333' }, svg).textContent = cfg.priceMin;
  }

  function drawPath(svg, pts, cfg, color, width = 2.5, dashed = false) {
    if (pts.length < 2) return;
    const attrs = {
      points: pts.map(([x, y]) => `${plotX(x, cfg)},${plotY(y, cfg)}`).join(' '),
      fill: 'none', stroke: color, 'stroke-width': width, 'stroke-linejoin': 'round',
    };
    if (dashed) attrs['stroke-dasharray'] = '8,5';
    el('polyline', attrs, svg);
  }

  function dot(svg, x, y, cfg, color, label) {
    const cx = plotX(x, cfg), cy = plotY(y, cfg);
    el('circle', { cx, cy, r: 5, fill: color, stroke: 'white', 'stroke-width': 1.5 }, svg);
    if (label) textBg(svg, cx + 8, cy - 8, label, { 'font-size': 14, 'font-weight': 'bold', fill: color });
  }

  // The pixel position on a curve a given height above where it ends
  function aboveCurveEnd(pts, cfg, lift) {
    const last = pts[pts.length - 1];
    const target = plotY(last[1], cfg) - lift;
    for (let i = pts.length - 1; i > 0; i--) {
      const yUpper = plotY(pts[i - 1][1], cfg), yLower = plotY(pts[i][1], cfg);
      if (yUpper <= target && yLower >= target) {
        const t = yLower === yUpper ? 0 : (target - yUpper) / (yLower - yUpper);
        return [plotX(pts[i - 1][0], cfg) + (plotX(pts[i][0], cfg) - plotX(pts[i - 1][0], cfg)) * t, target];
      }
    }
    return [plotX(last[0], cfg), plotY(last[1], cfg)];
  }

  // Curve labels go where each curve ends: in the right margin if it reached the edge. A curve that
  // ends on the X axis gets its label a little way up, clear of whatever marks that spot. Labels in
  // the margin that come too close are spread apart so they stay readable.
  function labelCurveEnds(entries, cfg) {
    const right = W - PAD.right, floor = H - PAD.bottom;
    const placed = entries.filter(e => e.pts.length > 1).map(e => {
      const [x, y] = e.pts[e.pts.length - 1];
      return { ...e, px: plotX(x, cfg), py: plotY(y, cfg) };
    });
    const margin = placed.filter(e => e.px >= right - 1).sort((a, b) => a.py - b.py);
    margin.forEach((e, i) => { if (i && e.py - margin[i - 1].py < 16) e.py = margin[i - 1].py + 16; });
    for (let i = margin.length - 1; i >= 0; i--) {
      const limit = i === margin.length - 1 ? floor : margin[i + 1].py - 16;
      if (margin[i].py > limit) margin[i].py = limit;
    }
    placed.forEach(e => {
      const inMargin = e.px >= right - 1;
      const [x, y] = inMargin ? [right + 6, e.py + 4] : aboveCurveEnd(e.pts, cfg, 44);
      textBg(e.svg, inMargin ? x : x + 8, inMargin ? y : y + 4, e.text, { 'font-size': 14, 'font-weight': 'bold', fill: e.color });
    });
  }

  // A bold value on an axis in the curve's color, with a white box hiding any tick number beneath it
  function axisMark(svg, axis, value, text, cfg, color, nudge = 0) {
    if (!finite(value) || !(value > 0)) return;
    const size = 12, width = String(text).length * size * 0.62;
    if (axis === 'x') {
      if (value > cfg.qtyMax) return;
      const x = plotX(value, cfg), y0 = H - PAD.bottom, y = y0 + 20 + nudge;
      el('line', { x1: x, y1: y0, x2: x, y2: y0 + 5, stroke: color, 'stroke-width': 1.5 }, svg);
      el('rect', { x: x - width / 2 - 2, y: y - size, width: width + 4, height: size + 4, fill: 'white' }, svg);
      el('text', { x, y, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 'bold', fill: color }, svg).textContent = text;
    } else {
      if (value > cfg.priceMax) return;
      const x0 = PAD.left, py = plotY(value, cfg), y = py + 4 + nudge;
      el('line', { x1: x0 - 5, y1: py, x2: x0, y2: py, stroke: color, 'stroke-width': 1.5 }, svg);
      el('rect', { x: x0 - 10 - width - 2, y: y - size, width: width + 4, height: size + 4, fill: 'white' }, svg);
      el('text', { x: x0 - 10, y, 'text-anchor': 'end', 'font-size': size, 'font-weight': 'bold', fill: color }, svg).textContent = text;
    }
  }

  // Nudges so a second intercept's label clears the first
  const xNudge = (a, b, cfg) => (finite(a) && finite(b) && Math.abs(plotX(a, cfg) - plotX(b, cfg)) < 44 ? 14 : 0);
  function yNudge(a, b, cfg) {
    if (!finite(a) || !finite(b)) return 0;
    const gap = plotY(b, cfg) - plotY(a, cfg);
    if (Math.abs(gap) >= 15) return 0;
    return gap < 0 ? -(15 + gap) : 15 - gap;
  }

  function drawArrow(svg, x1, y1, x2, y2, color) {
    const angle = Math.atan2(y2 - y1, x2 - x1), head = 9;
    el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': 2 }, svg);
    [-0.45, 0.45].forEach(turn => {
      el('line', {
        x1: x2, y1: y2, x2: x2 - head * Math.cos(angle + turn), y2: y2 - head * Math.sin(angle + turn),
        stroke: color, 'stroke-width': 2,
      }, svg);
    });
  }

  // An arrow between two budget lines, showing how the second came from the first
  function drawChangeArrow(svg, first, second, change, cfg) {
    if (!first.line || !second.line || change.kind === 'none') return;
    let from, to;
    if (change.kind === 'rotate-x') {
      const y = 0.14 * first.yInt;
      from = [first.line.qAt(y), y]; to = [second.line.qAt(y), y];
    } else if (change.kind === 'rotate-y') {
      const x = 0.14 * first.xInt;
      from = [x, first.line.evalAt(x)]; to = [x, second.line.evalAt(x)];
    } else {
      from = [first.xInt / 2, first.yInt / 2]; to = [second.xInt / 2, second.yInt / 2];
    }
    if (![...from, ...to].every(finite) || first.line.vertical || second.line.vertical
      || !finite(first.xInt) || !finite(second.xInt)) return;
    const x1 = plotX(from[0], cfg), y1 = plotY(from[1], cfg), x2 = plotX(to[0], cfg), y2 = plotY(to[1], cfg);
    const length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 24) return;
    const ux = (x2 - x1) / length, uy = (y2 - y1) / length, inset = 7;
    drawArrow(svg, x1 + ux * inset, y1 + uy * inset, x2 - ux * inset, y2 - uy * inset, C.shiftSupply);
    // A slanted arrow's name goes to its upper left, between the two lines
    const slanted = change.kind === 'shift' || change.kind === 'both';
    textBg(svg, (x1 + x2) / 2 + (slanted ? -10 : 8), (y1 + y2) / 2 - 8, change.short, { 'font-size': 13, 'font-weight': 'bold', fill: C.shiftSupply, 'text-anchor': slanted ? 'end' : 'start' });
  }

  // Text rows in the plot's top-right corner, which a downward-sloping line leaves empty
  function cornerText(svg, rows, startRow) {
    rows.forEach((text, i) => {
      textBg(svg, W - PAD.right - 8, PAD.top + 16 + (startRow + i) * 17, text, { 'font-size': 13, fill: C.ink, 'text-anchor': 'end' });
    });
  }

  // The slope as the price ratio, or what a free good does to it. Empty when there is no line.
  function slopeRow(budget, name, symbols, symbolic) {
    if (!budget.line) return [];
    if (budget.px === 0) return [`${name}: flat, price of X is zero`];
    if (budget.py === 0) return [`${name}: vertical, price of Y is zero`];
    return [symbolic ? `${name} = -${symbols}` : `${name} = -Px/Py = ${show(budget.slope)}`];
  }

  // A short name beside a budget line. t runs from the Y-intercept (0) to the X-intercept (1).
  function nameBudgetLine(svg, budget, text, t, cfg, color) {
    if (!budget.line) return;
    let x, y;
    if (budget.line.vertical) { x = budget.xInt; y = (1 - t) * cfg.priceMax; }
    else if (!finite(budget.xInt)) { x = 0.1 * cfg.qtyMax; y = budget.yInt; }
    else { x = t * budget.xInt; y = (1 - t) * budget.yInt; }
    textBg(svg, plotX(x, cfg) + 7, plotY(y, cfg) - 7, text, { 'font-size': 13, 'font-weight': 'bold', fill: color });
  }

  // Just past where a sloped line meets the X axis is the emptiest spot beside it. When the best
  // bundle is on that spot, the name goes partway along the line instead, on the origin side.
  function nameAtXIntercept(svg, budget, best, text, cfg, color) {
    if (!budget.line || budget.line.vertical || !finite(budget.xInt)) {
      nameBudgetLine(svg, budget, text, 0.5, cfg, color);
    } else if (best.ok && best.y <= 1e-9) {
      textBg(svg, plotX(0.75 * budget.xInt, cfg) - 8, plotY(0.25 * budget.yInt, cfg) + 16, text, { 'font-size': 13, 'font-weight': 'bold', fill: color, 'text-anchor': 'end' });
    } else {
      textBg(svg, plotX(budget.xInt, cfg) + 8, plotY(0, cfg) - 8, text, { 'font-size': 13, 'font-weight': 'bold', fill: color });
    }
  }

  // Shared fields for the types that use a utility function
  const prefFields = [
    { id: 'form', label: 'Preferences', type: 'select', options: [['cobb', 'Typical goods (Cobb-Douglas)'], ['subs', 'Perfect substitutes'], ['comp', 'Perfect complements']] },
    { id: 'a', label: 'Weight on X, a (0.05 to 0.95)', type: 'number', value: 0.5, step: 0.05, min: 0.05, max: 0.95 },
  ];
  const prefPresets = [
    { label: 'Typical goods', values: { form: 'cobb', a: 0.5 } },
    { label: 'Perfect substitutes', values: { form: 'subs', a: 0.5 } },
    { label: 'Perfect complements', values: { form: 'comp', a: 0.5 } },
  ];

  // ---- Budget line ----

  const BUNDLES = ['A', 'B', 'C', 'D', 'E', 'F'];
  const BUNDLE_COLORS = [C.supply, C.demand, C.social, C.tax, C.policy, C.ink];
  const PLACED_COLORS = { above: C.social, on: C.tax, below: C.shiftSupply };
  const WHERE_TEXT = { on: 'on the line', inside: 'affordable, money left over', outside: 'not affordable' };

  GraphTypes.register({
    id: 'budget-line',
    label: 'Budget Line',
    group: 'Consumer Choice',
    rangeLabels: ['Good X', 'Good Y'],
    replaces: 'budget',
    usesLabels: false,
    steps: ['Prices, income and bundles', 'Budget line', 'Price or income change'],
    questionStep: 1,
    fields: [
      { id: 'goodX', label: 'Good X name', type: 'text', value: 'sandwiches' },
      { id: 'goodY', label: 'Good Y name', type: 'text', value: 'smoothies' },
      { id: 'px', label: 'Price of X', type: 'number', value: 6, step: 0.5, min: 0 },
      { id: 'py', label: 'Price of Y', type: 'number', value: 3, step: 0.5, min: 0 },
      { id: 'income', label: 'Income', type: 'number', value: 60, step: 5, min: 0 },
      { id: 'showInfo', label: 'Show income and prices on the graph', type: 'checkbox', value: true },
      { type: 'header', label: 'Second budget line' },
      { id: 'showSecond', label: 'Show second budget line', type: 'checkbox', value: false },
      { id: 'px2', label: 'New price of X', type: 'number', value: 3, step: 0.5, min: 0 },
      { id: 'py2', label: 'New price of Y', type: 'number', value: 3, step: 0.5, min: 0 },
      { id: 'income2', label: 'New income', type: 'number', value: 60, step: 5, min: 0 },
      { type: 'header', label: 'Bundles: X, Y (blank hides one)' },
      { id: 'bundleA', label: 'Bundle A', type: 'text', value: '3, 14' },
      { id: 'bundleB', label: 'Bundle B', type: 'text', value: '4, 6' },
      { id: 'bundleC', label: 'Bundle C', type: 'text', value: '8, 12' },
      { id: 'bundleD', label: 'Bundle D', type: 'text', value: '' },
      { id: 'bundleE', label: 'Bundle E', type: 'text', value: '' },
      { id: 'bundleF', label: 'Bundle F', type: 'text', value: '' },
      { type: 'header', label: 'Point placement' },
      { id: 'ptsAbove', label: 'Points above the line', type: 'number', value: 0, min: 0, max: 5, step: 1 },
      { id: 'ptsOn', label: 'Points on the line', type: 'number', value: 0, min: 0, max: 5, step: 1 },
      { id: 'ptsBelow', label: 'Points below the line', type: 'number', value: 0, min: 0, max: 5, step: 1 },
    ],
    presets: [
      { label: 'Price of X falls', values: { showSecond: true, px2: 3, py2: 3, income2: 60 } },
      { label: 'Price of Y rises', values: { showSecond: true, px2: 6, py2: 6, income2: 60 } },
      { label: 'Income rises', values: { showSecond: true, px2: 6, py2: 3, income2: 90 } },
      { label: 'Income falls', values: { showSecond: true, px2: 6, py2: 3, income2: 30 } },
      { label: 'One line only', values: { showSecond: false } },
    ],

    compute(v) {
      const first = makeBudget(v.px, v.py, v.income);
      const second = v.showSecond ? makeBudget(v.px2, v.py2, v.income2) : null;
      const change = second ? describeChange(first, second) : null;
      const bundles = BUNDLES.map((name, i) => {
        const pair = parsePairs(v[`bundle${name}`])[0];
        if (!pair || (pair[0] === 0 && pair[1] === 0)) return null;
        return { name, x: pair[0], y: pair[1], color: BUNDLE_COLORS[i], ...bundleStatus(first, pair[0], pair[1]) };
      }).filter(Boolean);
      const lines = second ? [first, second] : [first];
      const xs = [...lines.map(b => b.xInt), ...bundles.map(b => b.x)].filter(finite);
      const ys = [...lines.map(b => b.yInt), ...bundles.map(b => b.y)].filter(finite);
      const biggestY = Math.max(...ys, 0), biggestX = Math.max(...xs, 0);
      // A free good has no intercept to fit, so its axis borrows the other axis's size
      const xShown = biggestX || biggestY || 10, yShown = biggestY || biggestX || 10;
      const counts = { above: countOf(v.ptsAbove), on: countOf(v.ptsOn), below: countOf(v.ptsBelow) };
      const placed = placedPoints(first, counts, xShown, yShown).map(pt => ({ ...pt, ...bundleStatus(first, pt.x, pt.y) }));
      return { first, second, change, bundles, placed, xShown, yShown };
    },

    panels(v, m) {
      const points = [[m.xShown, m.yShown], ...m.bundles.map(b => [b.x, b.y]), ...m.placed.map(pt => [pt.x, pt.y])];
      return [{
        x: `Quantity of ${v.goodX}`,
        y: `Quantity of ${v.goodY}`,
        yPrefix: '',
        points,
        draw(svg, cfg) {
          const { first, second, change } = m;
          const lines = layer(svg, 2), moved = layer(svg, 3), given = layer(svg, 1);

          if (first.line) drawCurve(lines, first.line, cfg, C.demand, '', false, 2.5);
          axisMark(lines, 'x', first.xInt, cfg.symbolic ? 'I/Px' : show(first.xInt), cfg, C.demand);
          axisMark(lines, 'y', first.yInt, cfg.symbolic ? 'I/Py' : show(first.yInt), cfg, C.demand);
          const nameAt = change && change.kind === 'rotate-y' ? 0.14 : 0.82;

          if (second) {
            if (first.line) nameBudgetLine(moved, first, change.kind === 'none' ? 'BL1 = BL2' : 'BL1', nameAt, cfg, C.demand);
            if (second.line) drawCurve(moved, second.line, cfg, C.shiftSupply, '', true, 2.5);
            if (change.kind !== 'none') nameBudgetLine(moved, second, 'BL2', nameAt, cfg, C.shiftSupply);
            const iMark = same(first.income, second.income) ? 'I' : "I'";
            const pxMark = same(first.px, second.px) ? 'Px' : "Px'", pyMark = same(first.py, second.py) ? 'Py' : "Py'";
            // A pivot shares one intercept with the first line, and that value already has its label
            if (!same(first.xInt, second.xInt)) {
              axisMark(moved, 'x', second.xInt, cfg.symbolic ? `${iMark}/${pxMark}` : show(second.xInt), cfg, C.shiftSupply, xNudge(first.xInt, second.xInt, cfg));
            }
            if (!same(first.yInt, second.yInt)) {
              axisMark(moved, 'y', second.yInt, cfg.symbolic ? `${iMark}/${pyMark}` : show(second.yInt), cfg, C.shiftSupply, yNudge(first.yInt, second.yInt, cfg));
            }
            drawChangeArrow(moved, first, second, change, cfg);
            cornerText(moved, slopeRow(second, 'New slope', `${pxMark}/${pyMark}`, cfg.symbolic), 4);
          }

          if (v.showInfo) {
            const rows = cfg.symbolic
              ? ['Budget: Px X + Py Y = I']
              : [`Income: ${money(v, first.income)}`, `P(${v.goodX}): ${money(v, first.px)}`, `P(${v.goodY}): ${money(v, first.py)}`];
            cornerText(given, rows, 0);
          }
          cornerText(lines, slopeRow(first, 'Slope', 'Px/Py', cfg.symbolic), 3);

          m.placed.forEach(pt => dot(given, pt.x, pt.y, cfg, PLACED_COLORS[pt.kind], pt.label));
          m.bundles.forEach(b => dot(given, b.x, b.y, cfg, b.color, b.name));
        },
      }];
    },

    summary(m, v) {
      const b = m.first;
      const rows = [
        ['Budget', `${money(v, b.px)} x ${v.goodX} + ${money(v, b.py)} x ${v.goodY} = ${money(v, b.income)}`],
        ['Intercepts', `${v.goodX} ${show(b.xInt)}, ${v.goodY} ${show(b.yInt)}`],
      ];
      if (!b.line) rows.push(['Budget line', b.income > 0 ? 'None: both goods are free, so everything is affordable' : 'No income, so the only bundle is nothing']);
      else if (b.px === 0) rows.push(['Slope', `0: the price of ${v.goodX} is zero, so the line is horizontal`]);
      else if (b.py === 0) rows.push(['Slope', `Undefined: the price of ${v.goodY} is zero, so the line is vertical`]);
      else rows.push(['Slope', `-Px/Py = -${show(b.px)}/${show(b.py)} = ${show(b.slope)}`]);
      if (m.second) {
        rows.push(['New intercepts', `${v.goodX} ${show(m.second.xInt)}, ${v.goodY} ${show(m.second.yInt)}`]);
        rows.push(['New slope', show(m.second.slope)]);
        rows.push(['Change', m.change.text]);
      }
      m.bundles.forEach(pt => rows.push([`Bundle ${pt.name} (${show(pt.x)}, ${show(pt.y)})`, `costs ${money(v, pt.cost)}, ${WHERE_TEXT[pt.where]}`]));
      return rows;
    },

    tests: [
      {
        name: 'intercepts are income over price, the slope is the price ratio, and bundles are sorted by cost',
        check(m, t) {
          t.near(m.first.xInt, 10, 'X-intercept: 60 / 6');
          t.near(m.first.yInt, 20, 'Y-intercept: 60 / 3');
          t.near(m.first.slope, -2, 'slope: -6 / 3');
          t.near(m.first.line.evalAt(5), 10, 'halfway along the line');
          const [a, b, c] = m.bundles;
          t.near(a.cost, 60, 'A: 6*3 + 3*14'); t.ok(a.where === 'on', 'A is on the line');
          t.near(b.cost, 42, 'B: 6*4 + 3*6'); t.ok(b.where === 'inside', 'B is affordable');
          t.near(c.cost, 84, 'C: 6*8 + 3*12'); t.ok(c.where === 'outside', 'C is not affordable');
        },
      },
      {
        name: 'a lower price of X rotates the line out around the Y-intercept, and both intercepts are reported',
        v: { showSecond: true, px2: 3, py2: 3, income2: 60 },
        check(m, t) {
          t.ok(m.change.kind === 'rotate-x', `rotation, got ${m.change.kind}`);
          t.ok(m.change.short === 'Rotates out', 'outward');
          t.near(m.second.xInt, 20, 'new X-intercept: 60 / 3');
          t.near(m.second.yInt, 20, 'Y-intercept stays: 60 / 3');
          t.near(m.second.slope, -1, 'new slope: -3 / 3');
        },
      },
      {
        name: 'a higher price of Y rotates the line in around the X-intercept',
        v: { showSecond: true, px2: 6, py2: 6, income2: 60 },
        check(m, t) {
          t.ok(m.change.kind === 'rotate-y', `rotation, got ${m.change.kind}`);
          t.ok(m.change.short === 'Rotates in', 'inward');
          t.near(m.second.xInt, 10, 'X-intercept stays');
          t.near(m.second.yInt, 10, 'new Y-intercept: 60 / 6');
        },
      },
      {
        name: 'more income is a parallel shift out',
        v: { showSecond: true, px2: 6, py2: 3, income2: 90 },
        check(m, t) {
          t.ok(m.change.kind === 'shift', `shift, got ${m.change.kind}`);
          t.ok(m.change.short === 'Shifts out', 'outward');
          t.near(m.second.xInt, 15, 'X-intercept: 90 / 6');
          t.near(m.second.yInt, 30, 'Y-intercept: 90 / 3');
          t.near(m.second.slope, m.first.slope, 'same slope');
        },
      },
      {
        name: 'both prices doubling is a parallel shift in, the same as income halving',
        v: { showSecond: true, px2: 12, py2: 6, income2: 60 },
        check(m, t) {
          t.ok(m.change.kind === 'shift', `shift, got ${m.change.kind}`);
          t.ok(m.change.short === 'Shifts in', 'inward');
          t.near(m.second.xInt, 5, 'X-intercept: 60 / 12');
          t.near(m.second.yInt, 10, 'Y-intercept: 60 / 6');
        },
      },
      {
        name: 'prices and income doubling together leave the line where it was',
        v: { showSecond: true, px2: 12, py2: 6, income2: 120 },
        check(m, t) { t.ok(m.change.kind === 'none', `no change, got ${m.change.kind}`); },
      },
      {
        name: 'a price and income change at once rotates and shifts',
        v: { showSecond: true, px2: 4, py2: 3, income2: 90 },
        check(m, t) {
          t.ok(m.change.kind === 'both', `both, got ${m.change.kind}`);
          t.near(m.second.xInt, 22.5, 'X-intercept: 90 / 4');
          t.near(m.second.yInt, 30, 'Y-intercept: 90 / 3');
        },
      },
      {
        name: 'a free X makes the line horizontal: only Y is limited',
        v: { px: 0, bundleA: '100, 5', bundleB: '', bundleC: '' },
        check(m, t) {
          t.ok(m.first.xInt === Infinity, 'no X-intercept');
          t.near(m.first.yInt, 20, 'Y-intercept');
          t.near(m.first.slope, 0, 'flat');
          t.near(m.first.line.evalAt(100), 20, 'still 20 at any X');
          t.near(m.bundles[0].cost, 15, 'A: 0*100 + 3*5');
          t.ok(m.bundles[0].where === 'inside', '100 free units are still affordable');
        },
      },
      {
        name: 'a free Y makes the line vertical: only X is limited',
        v: { py: 0 },
        check(m, t) {
          t.ok(m.first.line.vertical, 'vertical');
          t.near(m.first.xInt, 10, 'X-intercept');
          t.ok(m.first.yInt === Infinity, 'no Y-intercept');
          t.near(m.first.line.q, 10, 'stands at X = 10');
        },
      },
      {
        name: 'two free goods mean no constraint, and no income means only the origin',
        v: { px: 0, py: 0 },
        check(m, t) {
          t.ok(m.first.line === null, 'no line with both goods free');
          t.ok(m.bundles.every(b => b.where === 'inside'), 'everything is affordable');
          t.ok(makeBudget(6, 3, 0).line === null, 'no line with no income');
          t.near(makeBudget(6, 3, 0).xInt, 0, 'no income: X-intercept');
        },
      },
      {
        name: 'points placed above, on, and below the line land on those sides of it',
        v: { ptsAbove: 2, ptsOn: 1, ptsBelow: 2, bundleA: '', bundleB: '', bundleC: '' },
        check(m, t) {
          t.near(m.placed.length, 5, 'five points');
          const wanted = { above: 'outside', on: 'on', below: 'inside' };
          m.placed.forEach(pt => t.ok(pt.where === wanted[pt.kind], `${pt.label} (${pt.kind}) is ${pt.where}`));
          // Five points divide X = 10 into six equal parts; the on-line point is the third
          t.near(m.placed[2].x, 5, 'on-line X');
          t.near(m.placed[2].y, 10, 'on-line Y: 20 - 2*5');
        },
      },
      {
        name: 'placed points keep to the right sides of horizontal and vertical lines',
        v: { px: 0, ptsAbove: 1, ptsOn: 1, ptsBelow: 1, bundleA: '', bundleB: '', bundleC: '' },
        check(m, t) {
          const wanted = { above: 'outside', on: 'on', below: 'inside' };
          m.placed.forEach(pt => t.ok(pt.where === wanted[pt.kind], `horizontal: ${pt.kind} is ${pt.where}`));
          const b = makeBudget(6, 0, 60);
          placedPoints(b, { above: 1, on: 1, below: 1 }, 10, 10).forEach(pt => {
            t.ok(bundleStatus(b, pt.x, pt.y).where === wanted[pt.kind], `vertical: ${pt.kind}`);
          });
        },
      },
      {
        name: 'question mode leaves the lines for the student',
        v: { showSecond: true, mode: 'question' },
        check(m, t) { t.ok(m.second.xInt > 0, 'second line exists in the model'); },
      },
    ],
  });

  // ---- Indifference map ----

  GraphTypes.register({
    id: 'indifference-map',
    label: 'Indifference Map',
    group: 'Consumer Choice',
    rangeLabels: ['Good X', 'Good Y'],
    usesLabels: false,
    steps: ['Bundles', 'Indifference curves', 'Direction of preference'],
    questionStep: 1,
    fields: [
      { id: 'goodX', label: 'Good X name', type: 'text', value: 'sandwiches' },
      { id: 'goodY', label: 'Good Y name', type: 'text', value: 'smoothies' },
      ...prefFields,
      { id: 'levels', label: 'Utility levels, one curve each', type: 'text', value: '4, 6, 8, 10, 12' },
      { id: 'bundles', label: 'Bundles: X, Y; X, Y; ...', type: 'text', value: '4, 16; 8, 8; 16, 4' },
    ],
    presets: prefPresets,

    compute(v) {
      const a = weight(v.a), pref = formOf(v);
      const levels = [...new Set(parseList(v.levels).filter(u => u > 0))].sort((p, q) => p - q);
      const bundles = parsePairs(v.bundles).map(([x, y], i) => ({
        name: String.fromCharCode(65 + i % 26), x, y, u: pref.value(x, y, a), mrs: pref.mrs(x, y, a),
      }));
      const top = levels.length ? levels[levels.length - 1] : 0;
      const size = Math.max(1.6 * top, ...bundles.map(b => Math.max(b.x, b.y)), 1);
      return { a, levels, bundles, xShown: size, yShown: size };
    },

    panels(v, m) {
      const pref = formOf(v);
      return [{
        x: `Quantity of ${v.goodX}`,
        y: `Quantity of ${v.goodY}`,
        yPrefix: '',
        points: [[m.xShown, m.yShown]],
        draw(svg, cfg) {
          const box = boxOf(cfg);
          const curves = layer(svg, 2), direction = layer(svg, 3), given = layer(svg, 1);
          const colors = [C.social, C.demand, C.supply, C.tax, C.policy];
          const entries = m.levels.map((u, i) => {
            const pts = pref.curve(m.a, u, box), color = colors[i % colors.length];
            drawPath(curves, pts, cfg, color);
            return { svg: curves, pts, color, text: cfg.symbolic ? `U${i + 1}` : `U = ${show(u)}` };
          });
          labelCurveEnds(entries, cfg);
          if (m.levels.length > 1) {
            // Utility grows in proportion along any ray from the origin. This one leans toward Y
            // so it misses a bundle in the middle of the map.
            const unit = pref.value(0.6 * m.a, 1.4 * (1 - m.a), m.a);
            const along = u => [0.6 * m.a * u / unit, 1.4 * (1 - m.a) * u / unit];
            const [x1, y1] = along(m.levels[0]), [x2, y2] = along(m.levels[m.levels.length - 1]);
            if (x2 <= cfg.qtyMax && y2 <= cfg.priceMax) {
              drawArrow(direction, plotX(x1, cfg), plotY(y1, cfg), plotX(x2, cfg), plotY(y2, cfg), C.ink);
              textBg(direction, plotX(x2, cfg) + 8, plotY(y2, cfg) - 4, 'More preferred', { 'font-size': 13, 'font-weight': 'bold', fill: C.ink });
            }
          }
          m.bundles.forEach(b => dot(given, b.x, b.y, cfg, C.ink, b.name));
        },
      }];
    },

    summary(m, v) {
      const pref = formOf(v);
      const rows = [['Utility', pref.name(m.a)]];
      m.bundles.forEach(b => {
        rows.push([`${b.name} (${show(b.x)}, ${show(b.y)})`, `U = ${show(b.u)}, MRS = ${show(b.mrs)}`]);
      });
      return rows;
    },

    tests: [
      {
        name: 'bundles on the same curve have equal utility and a falling MRS',
        check(m, t) {
          // U = sqrt(XY): sqrt(4*16) = sqrt(8*8) = sqrt(16*4) = 8
          m.bundles.forEach(b => t.near(b.u, 8, `U(${b.name})`));
          // MRS = Y/X when a = 0.5
          t.near(m.bundles[0].mrs, 4, 'MRS at A: 16/4');
          t.near(m.bundles[1].mrs, 1, 'MRS at B: 8/8');
          t.near(m.bundles[2].mrs, 0.25, 'MRS at C: 4/16');
          t.near(m.levels.length, 5, 'five curves');
        },
      },
      {
        name: 'a curve is cut exactly where it meets the plot edges and stays inside them',
        check(m, t) {
          const box = { xMin: 0, xMax: 25, yMin: 0, yMax: 25 };
          const pts = PREFS.cobb.curve(0.5, 8, box);
          // XY = 64, so the curve enters at Y = 25, X = 64/25 and leaves at X = 25, Y = 64/25
          t.near(pts[0][0], 2.56, 'enters at X'); t.near(pts[0][1], 25, 'enters at the top');
          t.near(pts[pts.length - 1][0], 25, 'leaves at the right edge'); t.near(pts[pts.length - 1][1], 2.56, 'leaves at Y');
          t.ok(pts.every(([x, y]) => x >= 0 && x <= 25 + 1e-9 && y >= 0 && y <= 25), 'all inside the box');
          t.ok(pts.every(([x, y]) => Math.abs(x * y - 64) < 1e-6), 'every point is on the curve');
          const steepest = Math.max(...pts.slice(1).map(([x, y], i) => Math.hypot(x - pts[i][0], y - pts[i][1])));
          t.ok(steepest < 0.5, `no long straight pieces, longest step ${steepest}`);
        },
      },
      {
        name: 'a curve past the plot edges draws nothing, and U = 0 is not a curve',
        check(m, t) {
          t.near(PREFS.cobb.curve(0.5, 100, { xMin: 0, xMax: 25, yMin: 0, yMax: 25 }).length, 0, 'far off the plot');
          t.near(PREFS.cobb.curve(0.5, 0, { xMin: 0, xMax: 25, yMin: 0, yMax: 25 }).length, 0, 'zero utility');
        },
      },
      {
        name: 'perfect substitutes draw a straight line with a constant MRS',
        v: { form: 'subs', levels: '8', bundles: '4, 12; 12, 4' },
        check(m, t) {
          // U = 0.5X + 0.5Y = 8 meets each axis at 16
          const pts = PREFS.subs.curve(0.5, 8, { xMin: 0, xMax: 25, yMin: 0, yMax: 25 });
          t.near(pts[0][0], 0, 'starts on the Y axis'); t.near(pts[0][1], 16, 'Y-intercept');
          t.near(pts[1][0], 16, 'X-intercept'); t.near(pts[1][1], 0, 'ends on the X axis');
          m.bundles.forEach(b => { t.near(b.u, 8, `U(${b.name})`); t.near(b.mrs, 1, `MRS(${b.name})`); });
        },
      },
      {
        name: 'perfect complements draw a vertical piece and a horizontal piece that meet at a kink',
        v: { form: 'comp', levels: '8', bundles: '4, 4; 4, 20; 20, 4' },
        check(m, t) {
          // U = min(X/0.5, Y/0.5) = 8 kinks at X = Y = 4, and extra of one good alone adds nothing
          const pts = PREFS.comp.curve(0.5, 8, { xMin: 0, xMax: 25, yMin: 0, yMax: 25 });
          t.near(pts.length, 3, 'three corners');
          t.near(pts[0][0], 4, 'vertical piece X'); t.near(pts[0][1], 25, 'vertical piece reaches the top');
          t.near(pts[1][0], 4, 'kink X'); t.near(pts[1][1], 4, 'kink Y');
          t.near(pts[2][0], 25, 'horizontal piece reaches the edge'); t.near(pts[2][1], 4, 'horizontal piece Y');
          m.bundles.forEach(b => t.near(b.u, 8, `U(${b.name})`));
          t.ok(Number.isNaN(m.bundles[0].mrs), 'MRS is undefined at the kink');
        },
      },
      {
        name: 'unusable levels and bundles are dropped without failing',
        v: { levels: 'none, -3, 0', bundles: 'x; -1, 4; 5' },
        check(m, t) {
          t.near(m.levels.length, 0, 'no levels');
          t.near(m.bundles.length, 0, 'no bundles');
          t.near(m.xShown, 1, 'axis still has a size');
        },
      },
      {
        name: 'a weight of 0 or 1 is held inside the range where the curves exist',
        v: { a: 1 },
        check(m, t) { t.near(m.a, 0.95, 'held at 0.95'); t.near(weight(0), 0.05, 'held at 0.05'); },
      },
      {
        name: 'question mode keeps only the bundles',
        v: { mode: 'question' },
        check(m, t) { t.near(m.bundles.length, 3, 'three bundles to work from'); },
      },
    ],
  });

  // ---- Consumer optimum: the three-curve picture ----

  GraphTypes.register({
    id: 'consumer-optimum',
    label: 'Consumer Optimum',
    group: 'Consumer Choice',
    rangeLabels: ['Good X', 'Good Y'],
    usesLabels: false,
    steps: ['Budget line', 'Three indifference curves', 'Optimum'],
    questionStep: 2,
    fields: [
      { id: 'goodX', label: 'Good X name', type: 'text', value: 'sandwiches' },
      { id: 'goodY', label: 'Good Y name', type: 'text', value: 'smoothies' },
      { id: 'px', label: 'Price of X', type: 'number', value: 6, step: 0.5, min: 0 },
      { id: 'py', label: 'Price of Y', type: 'number', value: 3, step: 0.5, min: 0 },
      { id: 'income', label: 'Income', type: 'number', value: 60, step: 5, min: 0 },
      ...prefFields,
      { id: 'gap', label: 'Gap between curves, % of utility', type: 'number', value: 30, step: 5, min: 5, max: 90 },
    ],
    presets: prefPresets,

    compute(v) {
      const a = weight(v.a), pref = formOf(v);
      const budget = makeBudget(v.px, v.py, v.income);
      const best = bestBundle(pref, a, budget.px, budget.py, budget.income);
      const hasCurves = best.ok && best.u > 0;
      const gap = Math.min(0.9, Math.max(0.05, (+v.gap || 0) / 100));
      const uLow = hasCurves ? best.u * (1 - gap) : NaN, uHigh = hasCurves ? best.u * (1 + gap) : NaN;
      const from = [best.x, best.y];
      // The low curve cuts the budget line on either side of the optimum: affordable, not the best
      const crossToY = hasCurves ? crossing(pref, a, from, [0, budget.yInt], uLow) : null;
      const crossToX = hasCurves ? crossing(pref, a, from, [budget.xInt, 0], uLow) : null;
      // More of both goods in proportion lands on the high curve, since utility scales with the bundle.
      // At a corner that stays on the axis, so step along the straight high curve instead.
      let beyond = null;
      if (hasCurves && best.kind === 'corner-x') {
        const x = best.x * 0.8;
        beyond = { x, y: (uHigh - a * x) / (1 - a) };
      } else if (hasCurves && best.kind === 'corner-y') {
        const y = best.y * 0.8;
        beyond = { x: (uHigh - (1 - a) * y) / a, y };
      } else if (hasCurves) {
        beyond = { x: best.x * (1 + gap), y: best.y * (1 + gap) };
      }
      if (beyond) Object.assign(beyond, bundleStatus(budget, beyond.x, beyond.y));
      const xs = [budget.xInt, beyond && beyond.x * 1.25].filter(finite), ys = [budget.yInt, beyond && beyond.y * 1.25].filter(finite);
      const biggestX = Math.max(...xs, 0), biggestY = Math.max(...ys, 0);
      return {
        a, budget, best, hasCurves, gap, uLow, uHigh, crossToY, crossToX, beyond,
        ratio: budget.py > 0 ? budget.px / budget.py : Infinity,
        spend: best.ok ? budget.px * best.x + budget.py * best.y : NaN,
        xShown: biggestX || biggestY || 10,
        yShown: biggestY || biggestX || 10,
      };
    },

    panels(v, m) {
      const pref = formOf(v);
      return [{
        x: `Quantity of ${v.goodX}`,
        y: `Quantity of ${v.goodY}`,
        yPrefix: '',
        points: [[m.xShown, m.yShown]],
        draw(svg, cfg) {
          const box = boxOf(cfg);
          const curves = layer(svg, 2), line = layer(svg, 1), optimum = layer(svg, 3);
          if (m.budget.line) drawCurve(line, m.budget.line, cfg, C.demand, '', false, 3);
          axisMark(line, 'x', m.budget.xInt, cfg.symbolic ? 'I/Px' : show(m.budget.xInt), cfg, C.demand);
          axisMark(line, 'y', m.budget.yInt, cfg.symbolic ? 'I/Py' : show(m.budget.yInt), cfg, C.demand);
          nameAtXIntercept(line, m.budget, m.best, 'Budget line', cfg, C.demand);
          if (m.best.kind === 'unbounded') cornerText(optimum, ['No finite optimum: one good is free'], 0);

          if (m.hasCurves) {
            const entries = [[m.uLow, C.social, 'U1'], [m.best.u, C.supply, 'U2'], [m.uHigh, C.tax, 'U3']].map(([u, color, text]) => {
              const pts = pref.curve(m.a, u, box);
              drawPath(curves, pts, cfg, color);
              return { svg: curves, pts, color, text };
            });
            labelCurveEnds(entries, cfg);
            if (m.crossToY) dot(optimum, m.crossToY[0], m.crossToY[1], cfg, C.social, 'A');
            if (m.crossToX) dot(optimum, m.crossToX[0], m.crossToX[1], cfg, C.social, m.crossToY ? 'B' : 'A');
            if (m.beyond.x <= cfg.qtyMax && m.beyond.y <= cfg.priceMax) dot(optimum, m.beyond.x, m.beyond.y, cfg, C.tax, 'C');
          }
          if (m.best.ok && m.best.u > 0) {
            markPoint(optimum, m.best.x, m.best.y, cfg, {
              label: 'Optimum',
              // On an axis the intercept already has its label
              qLabel: m.best.x > 0 && !same(m.best.x, m.budget.xInt) ? 'X*' : '',
              pLabel: m.best.y > 0 && !same(m.best.y, m.budget.yInt) ? 'Y*' : '',
            });
          }
        },
      }];
    },

    summary(m, v) {
      const pref = formOf(v);
      const rows = [
        ['Utility', pref.name(m.a)],
        ['Budget', `${money(v, m.budget.px)} x ${v.goodX} + ${money(v, m.budget.py)} x ${v.goodY} = ${money(v, m.budget.income)}`],
      ];
      if (m.best.ok) {
        rows.push(['Best bundle', `${show(m.best.x)} ${v.goodX}, ${show(m.best.y)} ${v.goodY}`]);
        rows.push(['MRS', `${pref.mrsText(m.best.x, m.best.y, m.a)}${finite(m.best.mrs) ? ` = ${show(m.best.mrs)}` : ''}`]);
        rows.push(['Px/Py', `${show(m.budget.px)}/${show(m.budget.py)} = ${show(m.ratio)}`]);
        rows.push(['Spending', `${money(v, m.budget.px)} x ${show(m.best.x)} + ${money(v, m.budget.py)} x ${show(m.best.y)} = ${money(v, m.spend)}`]);
      }
      rows.push(['Why', optimumReason(m.best, m.budget, v.goodX, v.goodY)]);
      if (m.hasCurves) {
        rows.push(['Curves', `U1 = ${show(m.uLow)} affordable but too low; U2 = ${show(m.best.u)} the best affordable; U3 = ${show(m.uHigh)} better but unaffordable`]);
        rows.push(['C on U3', `costs ${money(v, m.beyond.cost)}, more than income`]);
      }
      return rows;
    },

    tests: [
      {
        name: 'the optimum spends each good\'s share of income, where MRS equals the price ratio',
        check(m, t) {
          t.near(m.best.x, 5, 'X* = 0.5 * 60 / 6');
          t.near(m.best.y, 10, 'Y* = 0.5 * 60 / 3');
          t.near(m.best.u, Math.sqrt(50), 'U* = sqrt(5 * 10)');
          t.near(m.best.mrs, 2, 'MRS = Y/X = 10/5');
          t.near(m.ratio, 2, 'Px/Py = 6/3');
          t.near(m.spend, 60, 'spends all income');
          t.ok(m.best.kind === 'interior', 'interior');
        },
      },
      {
        name: 'the three curves are too low, tangent, and unaffordable',
        check(m, t) {
          t.near(m.uLow, 0.7 * Math.sqrt(50), 'low curve');
          t.near(m.uHigh, 1.3 * Math.sqrt(50), 'high curve');
          // On the low curve XY = 0.49*50 = 24.5 and on the line Y = 20 - 2X, so 2X^2 - 20X + 24.5 = 0,
          // X = (20 +/- sqrt(204)) / 4 = 1.4293 or 8.5707
          t.near(m.crossToY[0], 1.42929, 'A, X', 1e-4);
          t.near(m.crossToY[1], 20 - 2 * 1.42929, 'A, Y', 1e-4);
          t.near(m.crossToX[0], 8.57071, 'B, X', 1e-4);
          // C = 1.3 * (5, 10) costs 1.3 * 60
          t.near(m.beyond.x, 6.5, 'C, X');
          t.near(m.beyond.y, 13, 'C, Y');
          t.near(m.beyond.cost, 78, 'C costs more than income');
          t.ok(m.beyond.where === 'outside', 'C is unaffordable');
        },
      },
      {
        name: 'a lower weight on X moves spending to Y, with MRS still equal to the price ratio',
        v: { a: 0.25 },
        check(m, t) {
          t.near(m.best.x, 2.5, 'X* = 0.25 * 60 / 6');
          t.near(m.best.y, 15, 'Y* = 0.75 * 60 / 3');
          t.near(m.best.mrs, 2, 'MRS = (0.25/0.75)(15/2.5)');
        },
      },
      {
        name: 'perfect substitutes with X relatively dear: a corner, all Y',
        v: { form: 'subs' },
        check(m, t) {
          t.ok(m.best.kind === 'corner-y', `corner, got ${m.best.kind}`);
          t.near(m.best.x, 0, 'no X');
          t.near(m.best.y, 20, 'Y = 60 / 3');
          t.near(m.best.u, 10, 'U = 0.5 * 20');
          t.near(m.best.mrs, 1, 'MRS 1 is below Px/Py 2');
          t.ok(m.crossToX !== null, 'the low curve still cuts the line');
          // U3 = 13. At Y = 16, X = (13 - 0.5*16) / 0.5 = 10, which costs 60 + 48
          t.near(m.beyond.x, 10, 'C sits off the axis, X');
          t.near(m.beyond.y, 16, 'C sits off the axis, Y');
          t.near(PREFS.subs.value(m.beyond.x, m.beyond.y, 0.5), 13, 'C is on the high curve');
          t.near(m.beyond.cost, 108, 'C is unaffordable');
        },
      },
      {
        name: 'perfect substitutes with X relatively cheap: a corner, all X',
        v: { form: 'subs', px: 2 },
        check(m, t) {
          t.ok(m.best.kind === 'corner-x', `corner, got ${m.best.kind}`);
          t.near(m.best.x, 30, 'X = 60 / 2');
          t.near(m.best.y, 0, 'no Y');
          t.near(m.best.u, 15, 'U = 0.5 * 30');
          // U3 = 19.5. At X = 24, Y = (19.5 - 12) / 0.5 = 15, which costs 48 + 45
          t.near(m.beyond.y, 15, 'C sits off the axis');
          t.near(m.beyond.cost, 93, 'C is unaffordable');
        },
      },
      {
        name: 'perfect substitutes with matching slopes: every bundle on the line ties',
        v: { form: 'subs', px: 3 },
        check(m, t) {
          t.ok(m.best.kind === 'tie', `tie, got ${m.best.kind}`);
          // The line is X + Y = 20, so U = 0.5X + 0.5Y = 10 anywhere on it
          t.near(m.best.u, 10, 'at the midpoint');
          t.near(PREFS.subs.value(20, 0, 0.5), 10, 'at one intercept');
          t.near(PREFS.subs.value(0, 20, 0.5), 10, 'at the other');
        },
      },
      {
        name: 'perfect complements: a kink in the fixed ratio, with an undefined MRS',
        v: { form: 'comp' },
        check(m, t) {
          t.ok(m.best.kind === 'kink', `kink, got ${m.best.kind}`);
          // One pair costs 6 + 3 = 9, and 60 / 9 = 6.667 pairs
          t.near(m.best.x, 60 / 9, 'X');
          t.near(m.best.y, 60 / 9, 'Y');
          t.near(m.spend, 60, 'spends all income');
          t.ok(Number.isNaN(m.best.mrs), 'no MRS at a kink');
        },
      },
      {
        name: 'a free good with Cobb-Douglas preferences has no finite optimum',
        v: { px: 0 },
        check(m, t) {
          t.ok(m.best.kind === 'unbounded', `unbounded, got ${m.best.kind}`);
          t.ok(!m.best.ok, 'nothing to mark');
          t.ok(!m.hasCurves, 'no curves');
          t.near(m.budget.yInt, 20, 'the line is still there');
          t.near(m.xShown, 20, 'the X axis borrows its size');
        },
      },
      {
        name: 'a free Y with Cobb-Douglas preferences also has no finite optimum, and the line is vertical',
        v: { py: 0 },
        check(m, t) {
          t.ok(m.best.kind === 'unbounded', `unbounded, got ${m.best.kind}`);
          t.ok(m.budget.line.vertical, 'vertical');
          t.ok(m.ratio === Infinity, 'infinite price ratio');
        },
      },
      {
        name: 'a free good with complements is still limited by the other good',
        v: { form: 'comp', px: 0 },
        check(m, t) {
          // A pair costs 0 + 3, so 20 pairs
          t.near(m.best.x, 20, 'X');
          t.near(m.best.y, 20, 'Y = 60 / 3');
          t.ok(m.best.kind === 'kink', 'kink on the horizontal line');
        },
      },
      {
        name: 'both goods free with substitutes has no finite optimum',
        v: { form: 'subs', px: 0, py: 0 },
        check(m, t) {
          t.ok(m.best.kind === 'unbounded', 'unbounded');
          t.ok(m.budget.line === null, 'no budget line');
        },
      },
      {
        name: 'no income: nothing to buy, nothing to draw',
        v: { income: 0 },
        check(m, t) {
          t.ok(m.best.kind === 'no-income', `no income, got ${m.best.kind}`);
          t.near(m.best.x, 0, 'X');
          t.near(m.best.u, 0, 'U');
          t.ok(!m.hasCurves, 'no curves');
          t.near(m.budget.xInt, 0, 'intercept at the origin');
        },
      },
      {
        name: 'question mode leaves the optimum for the student',
        v: { mode: 'question' },
        check(m, t) { t.near(m.best.x, 5, 'the model still knows it'); },
      },
    ],
  });

  // ---- Total and marginal utility ----

  GraphTypes.register({
    id: 'utility-schedule',
    label: 'Total & Marginal Utility',
    group: 'Consumer Choice',
    cols: 1,
    steps: ['Total utility', 'Marginal utility', 'Peak and zero MU'],
    questionStep: 1,
    fields: [
      { id: 'schedule', label: 'Schedule, unit by unit', type: 'text', value: '10, 18, 24, 28, 30, 30, 28' },
      { id: 'kind', label: 'The schedule lists', type: 'select', options: [['tu', 'Total utility'], ['mu', 'Marginal utility']] },
    ],
    presets: [
      { label: 'Falls past the peak', values: { kind: 'tu', schedule: '10, 18, 24, 28, 30, 30, 28' } },
      { label: 'Rising MU first', values: { kind: 'tu', schedule: '4, 12, 18, 22, 24, 24' } },
      { label: 'Never reaches a peak', values: { kind: 'tu', schedule: '12, 22, 30, 36, 40' } },
    ],

    compute(v) {
      const typed = parseList(v.schedule);
      const fromMu = v.kind === 'mu';
      const tu = fromMu ? runningTotal(typed) : [0, ...typed];
      const mu = fromMu ? typed : typed.map((n, i) => n - tu[i]);
      const units = typed.length;
      const peak = Math.max(...tu);
      const qPeak = tu.lastIndexOf(peak);
      const stillRising = units > 0 && mu[units - 1] > 0;
      // The unit after which every extra unit adds less than the one before
      let fallsAfter = units;
      while (fallsAfter > 1 && mu[fallsAfter - 1] < mu[fallsAfter - 2]) fallsAfter--;
      return {
        units, tu, mu, peak, qPeak, stillRising, fallsAfter,
        diminishing: units > 1 && fallsAfter < units,
        tuRange: rangeBelowZero(tu),
        muRange: rangeBelowZero(mu),
        muTop: Math.max(...mu, 1),
      };
    },

    panels(v, m) {
      const qHi = Math.max(m.units, 1);
      let first;
      const markable = m.units > 0 && !m.stillRising && m.qPeak > 0;
      return [
        {
          title: 'Total utility',
          y: 'Total utility',
          yPrefix: '',
          points: [[qHi, Math.max(m.peak, 1)]],
          draw(svg, cfg) {
            first = cfg;
            if (m.tuRange) setAxes(svg, cfg, m.tuRange);
            const curve = layer(svg, 1), marks = layer(svg, 3);
            if (m.tuRange) drawZeroLine(svg, cfg);
            const pts = m.tu.map((u, q) => [q, u]);
            drawPath(curve, pts, cfg, C.demand);
            pts.slice(1).forEach(([q, u]) => dot(curve, q, u, cfg, C.demand));
            if (m.units) textBg(curve, plotX(m.units, cfg) + 9, plotY(m.tu[m.units], cfg) + 16, 'TU', { 'font-size': 14, 'font-weight': 'bold', fill: C.demand });
            if (markable) markPoint(marks, m.qPeak, m.peak, cfg, { label: 'Highest TU', qLabel: 'Q*', pLabel: 'TU*' });
          },
        },
        {
          title: 'Marginal utility',
          y: 'Marginal utility',
          yPrefix: '',
          points: [[qHi, m.muTop]],
          draw(svg, cfg) {
            if (m.muRange) setAxes(svg, cfg, m.muRange);
            matchAxes(svg, cfg, first, X_RANGE);
            const curve = layer(svg, 2), marks = layer(svg, 3);
            if (m.muRange) drawZeroLine(svg, cfg);
            const pts = m.mu.map((u, i) => [i + 1, u]);
            drawPath(curve, pts, cfg, C.supply);
            pts.forEach(([q, u]) => dot(curve, q, u, cfg, C.supply));
            if (m.units) textBg(curve, plotX(m.units, cfg) + 9, plotY(m.mu[m.units - 1], cfg) + 4, 'MU', { 'font-size': 14, 'font-weight': 'bold', fill: C.supply });
            if (markable) {
              const at = m.mu[m.qPeak - 1];
              markPoint(marks, m.qPeak, at, cfg, { label: same(at, 0) ? 'MU = 0' : 'Last unit that adds utility', qLabel: 'Q*' });
            }
          },
        },
      ];
    },

    summary(m) {
      if (!m.units) return [['Schedule', 'Type at least one number']];
      const rows = [
        ['TU by unit', m.tu.slice(1).map(u => show(u)).join(', ')],
        ['MU by unit', m.mu.map(u => show(u)).join(', ')],
      ];
      if (!m.diminishing) rows.push(['Diminishing MU', 'No: MU does not fall from one unit to the next at the end of this schedule']);
      else rows.push(['Diminishing MU', m.fallsAfter === 1 ? 'Yes, from the first unit on' : `Yes, after unit ${m.fallsAfter}`]);
      if (m.stillRising) rows.push(['Peak', 'Not reached: MU is still positive at the last unit, so TU is still rising']);
      else rows.push(['Peak', `TU reaches its highest value, ${show(m.peak)}, at ${m.qPeak} units, where MU stops being positive`]);
      return rows;
    },

    tests: [
      {
        name: 'MU is the change in TU, and it falls unit by unit',
        check(m, t) {
          t.near(m.units, 7, 'units');
          [10, 8, 6, 4, 2, 0, -2].forEach((mu, i) => t.near(m.mu[i], mu, `MU of unit ${i + 1}`));
          t.near(m.peak, 30, 'highest TU');
          t.near(m.qPeak, 6, 'last unit at the highest TU');
          t.near(m.mu[m.qPeak - 1], 0, 'MU is zero there');
          t.ok(m.diminishing, 'diminishing');
          t.near(m.fallsAfter, 1, 'from the first unit');
          t.ok(!m.stillRising, 'TU has peaked');
          t.near(m.muRange.priceMin, -2, 'the MU axis reaches below zero');
        },
      },
      {
        name: 'a schedule of MU adds up to TU',
        v: { kind: 'mu', schedule: '10, 8, 6, 4, 2' },
        check(m, t) {
          [10, 18, 24, 28, 30].forEach((u, i) => t.near(m.tu[i + 1], u, `TU at ${i + 1}`));
          t.ok(m.stillRising, 'the last MU is still positive');
        },
      },
      {
        name: 'MU that rises first starts diminishing only after it turns',
        v: { schedule: '5, 15, 22, 26' },
        check(m, t) {
          [5, 10, 7, 4].forEach((mu, i) => t.near(m.mu[i], mu, `MU of unit ${i + 1}`));
          t.near(m.fallsAfter, 2, 'falls after unit 2');
          t.ok(m.diminishing, 'diminishing later on');
        },
      },
      {
        name: 'constant MU never diminishes, and TU never peaks',
        v: { schedule: '5, 10, 15' },
        check(m, t) {
          t.ok(!m.diminishing, 'not diminishing');
          t.ok(m.stillRising, 'still rising');
          t.ok(m.muRange === null, 'no negative MU');
        },
      },
      {
        name: 'MU that jumps past zero peaks at the last unit that adds utility',
        v: { schedule: '6, 9, 10, 8' },
        check(m, t) {
          [6, 3, 1, -2].forEach((mu, i) => t.near(m.mu[i], mu, `MU of unit ${i + 1}`));
          t.near(m.qPeak, 3, 'peak');
          t.near(m.peak, 10, 'peak value');
        },
      },
      {
        name: 'TU falling from the start: best not to consume at all',
        v: { schedule: '-4, -10' },
        check(m, t) {
          t.near(m.qPeak, 0, 'best not to consume at all');
          t.near(m.peak, 0, 'zero is the highest');
          t.near(m.mu[1], -6, 'MU of unit 2');
          t.near(m.tuRange.priceMin, -10, 'the TU axis reaches below zero');
        },
      },
      {
        name: 'nothing usable typed leaves empty axes, not a failure',
        v: { schedule: 'lots, then some' },
        check(m, t) {
          t.near(m.units, 0, 'no units');
          t.ok(!m.diminishing, 'nothing to diminish');
          t.ok(!m.stillRising, 'nothing rising');
        },
      },
      {
        name: 'question mode shows TU alone',
        v: { mode: 'question' },
        check(m, t) { t.near(m.mu[0], 10, 'the model still has MU'); },
      },
    ],
  });

  // ---- Marginal utility per dollar ----

  GraphTypes.register({
    id: 'mu-per-dollar',
    label: 'MU per Dollar',
    group: 'Consumer Choice',
    usesLabels: false,
    steps: ['MU per dollar', 'Level at the last unit bought', 'Chosen bundle'],
    questionStep: 1,
    fields: [
      { id: 'goodX', label: 'Good X name', type: 'text', value: 'pretzels' },
      { id: 'goodY', label: 'Good Y name', type: 'text', value: 'lemonades' },
      { id: 'px', label: 'Price of X', type: 'number', value: 2, step: 0.5, min: 0 },
      { id: 'py', label: 'Price of Y', type: 'number', value: 3, step: 0.5, min: 0 },
      { id: 'income', label: 'Income', type: 'number', value: 18, min: 0 },
      { id: 'muX', label: 'MU of X, unit by unit', type: 'text', value: '12, 10, 8, 6, 4, 2' },
      { id: 'muY', label: 'MU of Y, unit by unit', type: 'text', value: '21, 18, 15, 12, 9, 6' },
    ],
    presets: [
      { label: 'Equal MU per dollar', values: { px: 2, py: 3, income: 18 } },
      { label: 'Whole units cannot equalize', values: { px: 2, py: 3, income: 19 } },
      { label: 'Low income: a corner', values: { px: 2, py: 3, income: 3 } },
    ],

    compute(v) {
      const px = nonNeg(v.px), py = nonNeg(v.py), income = nonNeg(v.income);
      const muX = parseList(v.muX), muY = parseList(v.muY);
      const tuX = runningTotal(muX), tuY = runningTotal(muY);
      const perDollar = (list, price) => list.map(mu => (price > 0 ? mu / price : NaN));
      const perX = perDollar(muX, px), perY = perDollar(muY, py);

      // Try every affordable whole-unit bundle. Most total utility wins; on a tie, the MU per
      // dollar that is closest to equal, then the smaller bill.
      const beats = (a, b) => {
        if (!same(a.total, b.total)) return a.total > b.total;
        if (!same(a.gap, b.gap)) return a.gap < b.gap;
        return a.spend < b.spend;
      };
      let best = null;
      for (let qx = 0; qx <= muX.length; qx++) {
        for (let qy = 0; qy <= muY.length; qy++) {
          const spend = px * qx + py * qy;
          if (spend > income + 1e-9) continue;
          const bothPriced = qx > 0 && qy > 0 && px > 0 && py > 0;
          const gap = bothPriced ? Math.abs(perX[qx - 1] - perY[qy - 1]) : Infinity;
          const candidate = { qx, qy, spend, gap, total: tuX[qx] + tuY[qy] };
          if (!best || beats(candidate, best)) best = candidate;
        }
      }
      const { qx, qy, spend, total, gap } = best;
      let kind = 'closest';
      if (qx === 0 && qy === 0) kind = 'nothing';
      else if (px === 0 || py === 0) kind = 'free';
      else if (qx === 0) kind = 'corner-y';
      else if (qy === 0) kind = 'corner-x';
      else if (gap < 1e-9) kind = 'equal';
      const nextX = qx < muX.length ? perX[qx] : NaN, nextY = qy < muY.length ? perY[qy] : NaN;
      return {
        px, py, income, muX, muY, tuX, tuY, perX, perY, qx, qy, spend, total, gap, kind,
        left: income - spend,
        lastX: qx > 0 ? perX[qx - 1] : NaN, lastY: qy > 0 ? perY[qy - 1] : NaN, nextX, nextY,
      };
    },

    panels(v, m) {
      const unitsHi = Math.max(m.muX.length, m.muY.length, 1);
      const top = Math.max(...[...m.perX, ...m.perY].filter(finite), 1);
      let first;
      const panel = (name, per, price, bought, last, color) => ({
        x: `Units of ${name}`,
        y: 'Marginal utility per dollar',
        yPrefix: '',
        points: [[unitsHi, top]],
        title: `${name}: MU per dollar`,
        draw(svg, cfg) {
          if (first) matchAxes(svg, cfg, first); else first = cfg;
          // Shading first, so the curve sits on top of it
          const bars = layer(svg, 3), curve = layer(svg, 1), level = layer(svg, 2), chosen = layer(svg, 3);
          if (!(price > 0)) {
            textBg(curve, (PAD.left + W - PAD.right) / 2, H / 2, `A price of zero: MU per dollar has no meaning`, { 'font-size': 14, 'font-weight': 'bold', fill: C.ink, 'text-anchor': 'middle' });
            textBg(chosen, (PAD.left + W - PAD.right) / 2, H / 2 + 22, `Take units while MU is above zero${cfg.symbolic ? '' : `: ${bought}`}`, { 'font-size': 14, fill: C.ink, 'text-anchor': 'middle' });
            return;
          }
          per.forEach((value, i) => {
            if (i < bought && value > 0) {
              shade(bars, [[i + 0.5, 0], [i + 1.5, 0], [i + 1.5, value], [i + 0.5, value]], cfg, 'neutral', '');
            }
          });
          const pts = per.map((value, i) => [i + 1, value]).filter(([, value]) => value >= 0);
          drawPath(curve, pts, cfg, color);
          pts.forEach(([q, value]) => dot(curve, q, value, cfg, color));
          if (bought > 0 && last >= 0) {
            drawHLine(level, last, cfg, C.policy, '', true);
            markPoint(chosen, bought, last, cfg, {
              label: cfg.symbolic ? 'Buy Q*' : `Buy ${bought}: MU/P = ${show(last)}`, qLabel: 'Q*', pLabel: 'MU/P', color: C.ink,
            });
          }
        },
      });
      return [
        panel(v.goodX, m.perX, m.px, m.qx, m.lastX, C.demand),
        panel(v.goodY, m.perY, m.py, m.qy, m.lastY, C.supply),
      ];
    },

    summary(m, v) {
      const listed = (per, price) => (price > 0 ? per.map((value, i) => `${i + 1}: ${show(value)}`).join(', ') : 'free, so no MU per dollar');
      const lastText = (name, mu, price, q, per) => `${name} unit ${q}: ${show(mu[q - 1])} / ${money(v, price)} = ${show(per)}`;
      const rows = [
        [`MU per dollar, ${v.goodX}`, listed(m.perX, m.px)],
        [`MU per dollar, ${v.goodY}`, listed(m.perY, m.py)],
        ['Best bundle', `${m.qx} ${v.goodX}, ${m.qy} ${v.goodY}`],
      ];
      if (m.kind === 'equal') {
        rows.push(['Equal MU per dollar', `${lastText(v.goodX, m.muX, m.px, m.qx, m.lastX)} and ${lastText(v.goodY, m.muY, m.py, m.qy, m.lastY)}`]);
      } else if (m.kind === 'closest') {
        rows.push(['Closest whole units', `${lastText(v.goodX, m.muX, m.px, m.qx, m.lastX)} and ${lastText(v.goodY, m.muY, m.py, m.qy, m.lastY)}. Whole units cannot make these equal with this income`]);
      } else if (m.kind === 'corner-y') {
        rows.push(['Corner', `No ${v.goodX}: its first unit gives ${show(m.perX[0])} per dollar, not worth giving up ${v.goodY} at ${show(m.lastY)} per dollar`]);
      } else if (m.kind === 'corner-x') {
        rows.push(['Corner', `No ${v.goodY}: its first unit gives ${show(m.perY[0])} per dollar, not worth giving up ${v.goodX} at ${show(m.lastX)} per dollar`]);
      } else if (m.kind === 'free') {
        rows.push(['Free good', 'A free good is taken up to the point where its MU reaches zero; income then goes to the other good']);
      } else {
        rows.push(['Nothing bought', 'No unit that adds utility is affordable']);
      }
      rows.push(['Spending', `${money(v, m.px)} x ${m.qx} + ${money(v, m.py)} x ${m.qy} = ${money(v, m.spend)} of ${money(v, m.income)}`]);
      if (m.left > 1e-9) rows.push(['Left over', `${money(v, m.left)}, not enough for another unit that adds utility`]);
      rows.push(['Total utility', `${show(m.tuX[m.qx])} + ${show(m.tuY[m.qy])} = ${show(m.total)}`]);
      return rows;
    },

    tests: [
      {
        name: 'the bundle that spends all income has equal MU per dollar, and beats its neighbors',
        check(m, t) {
          [6, 5, 4, 3, 2, 1].forEach((value, i) => t.near(m.perX[i], value, `X unit ${i + 1}`));
          [7, 6, 5, 4, 3, 2].forEach((value, i) => t.near(m.perY[i], value, `Y unit ${i + 1}`));
          t.near(m.qx, 3, 'X');
          t.near(m.qy, 4, 'Y');
          t.ok(m.kind === 'equal', `equal, got ${m.kind}`);
          t.near(m.lastX, 4, 'X: 8 / 2');
          t.near(m.lastY, 4, 'Y: 12 / 3');
          t.near(m.spend, 18, '2*3 + 3*4');
          t.near(m.left, 0, 'nothing left');
          // TU: 12+10+8 = 30 and 21+18+15+12 = 66
          t.near(m.total, 96, 'total utility');
          // Other bundles that spend about all of it: (6,2) 42+39, (0,6) 81, (4,3) 36+54, (1,5) 12+75
          [[6, 2], [0, 6], [4, 3], [1, 5]].forEach(([qx, qy]) => t.ok(m.tuX[qx] + m.tuY[qy] < m.total, `(${qx},${qy}) is worse`));
        },
      },
      {
        name: 'a smaller income finds the equal MU per dollar higher up the schedules',
        v: { income: 13 },
        check(m, t) {
          t.near(m.qx, 2, 'X');
          t.near(m.qy, 3, 'Y');
          t.ok(m.kind === 'equal', 'equal');
          t.near(m.lastX, 5, 'X: 10 / 2');
          t.near(m.lastY, 5, 'Y: 15 / 3');
        },
      },
      {
        name: 'when whole units cannot equalize, the best bundle is still found',
        v: { income: 19 },
        check(m, t) {
          // (3,4) costs 18 for U = 96; (2,5) costs 19 for U = 22 + 75 = 97
          t.near(m.qx, 2, 'X');
          t.near(m.qy, 5, 'Y');
          t.near(m.total, 97, 'total utility');
          t.ok(m.kind === 'closest', `closest, got ${m.kind}`);
          t.near(m.lastX, 5, 'X: 10 / 2');
          t.near(m.lastY, 3, 'Y: 9 / 3');
        },
      },
      {
        name: 'low income gives a corner: only the good with the higher first MU per dollar',
        v: { income: 3 },
        check(m, t) {
          // One Y is worth 21; one X is worth 12 and is all else the money could buy
          t.near(m.qx, 0, 'no X');
          t.near(m.qy, 1, 'one Y');
          t.ok(m.kind === 'corner-y', `corner, got ${m.kind}`);
          t.ok(Number.isNaN(m.lastX), 'no last unit of X');
        },
      },
      {
        name: 'the corner can fall on the other good too',
        v: { income: 2 },
        check(m, t) {
          t.near(m.qx, 1, 'one X is all that is affordable');
          t.near(m.qy, 0, 'no Y');
          t.ok(m.kind === 'corner-x', `corner, got ${m.kind}`);
        },
      },
      {
        name: 'a free good is taken until its MU runs out, and income goes to the other good',
        v: { px: 0 },
        check(m, t) {
          t.near(m.qx, 6, 'all six X have positive MU');
          t.near(m.qy, 6, '18 / 3 = 6 Y');
          t.near(m.total, 42 + 81, 'all of TU for both');
          t.ok(m.kind === 'free', `free, got ${m.kind}`);
          t.ok(m.perX.every(Number.isNaN), 'no MU per dollar for a free good');
        },
      },
      {
        name: 'a free good stops short of a unit with zero MU',
        v: { px: 0, muX: '5, 2, 0, -1' },
        check(m, t) {
          t.near(m.qx, 2, 'stops at the last unit that adds utility');
          t.near(m.tuX[m.qx], 7, 'TU of X');
        },
      },
      {
        name: 'no income buys nothing',
        v: { income: 0 },
        check(m, t) {
          t.near(m.qx, 0, 'X');
          t.near(m.qy, 0, 'Y');
          t.ok(m.kind === 'nothing', `nothing, got ${m.kind}`);
        },
      },
      {
        name: 'both goods free: everything that adds utility, at no cost',
        v: { px: 0, py: 0 },
        check(m, t) {
          t.near(m.qx, 6, 'all of X');
          t.near(m.qy, 6, 'all of Y');
          t.near(m.spend, 0, 'costs nothing');
          t.near(m.total, 123, '42 + 81');
          t.ok(m.kind === 'free', `free, got ${m.kind}`);
        },
      },
      {
        name: 'money left over when the schedules run out',
        v: { income: 100 },
        check(m, t) {
          t.near(m.qx, 6, 'all of X');
          t.near(m.qy, 6, 'all of Y');
          t.near(m.spend, 30, '2*6 + 3*6');
          t.near(m.left, 70, 'left over');
        },
      },
      {
        name: 'empty schedules buy nothing',
        v: { muX: '', muY: 'none' },
        check(m, t) {
          t.near(m.total, 0, 'no utility');
          t.ok(m.kind === 'nothing', 'nothing');
        },
      },
      {
        name: 'question mode leaves the choice to the student',
        v: { mode: 'question' },
        check(m, t) { t.near(m.qx, 3, 'the model still knows it'); },
      },
    ],
  });

  // ---- Deriving a demand curve ----

  GraphTypes.register({
    id: 'demand-derivation',
    label: 'Deriving Demand',
    group: 'Consumer Choice',
    rangeLabels: ['Good X', 'Good Y'],
    usesLabels: false,
    cols: 1,
    steps: ['Budget lines at two prices', 'Best bundle at each price', 'Matching points on the demand graph', 'Demand curve'],
    questionStep: 2,
    fields: [
      { id: 'goodX', label: 'Good X name (the demand curve is for X)', type: 'text', value: 'sandwiches' },
      { id: 'goodY', label: 'Good Y name', type: 'text', value: 'smoothies' },
      { id: 'px0', label: 'First price of X', type: 'number', value: 6, step: 0.5, min: 0 },
      { id: 'px1', label: 'Second price of X', type: 'number', value: 2, step: 0.5, min: 0 },
      { id: 'py', label: 'Price of Y', type: 'number', value: 3, step: 0.5, min: 0 },
      { id: 'income', label: 'Income', type: 'number', value: 60, step: 5, min: 0 },
      ...prefFields,
    ],
    presets: [
      { label: 'Price falls', values: { px0: 6, px1: 2 } },
      { label: 'Price rises', values: { px0: 2, px1: 6 } },
      ...prefPresets,
    ],

    compute(v) {
      const a = weight(v.a), pref = formOf(v);
      const py = nonNeg(v.py), income = nonNeg(v.income), p0 = nonNeg(v.px0), p1 = nonNeg(v.px1);
      const b0 = makeBudget(p0, py, income), b1 = makeBudget(p1, py, income);
      const first = bestBundle(pref, a, p0, py, income), second = bestBundle(pref, a, p1, py, income);
      const xs = [b0.xInt, b1.xInt, first.x, second.x].filter(finite);
      const ys = [b0.yInt, b1.yInt, first.y, second.y].filter(finite);
      const biggestX = Math.max(...xs, 0), biggestY = Math.max(...ys, 0);
      return {
        a, py, income, p0, p1, b0, b1, first, second,
        hasDemand: income > 0 && bestBundle(pref, a, 1, py, income).ok,
        elasticity: first.ok && second.ok ? midpointElasticity(first.x, p0, second.x, p1) : NaN,
        xShown: biggestX || biggestY || 10,
        yShown: biggestY || biggestX || 10,
        pShown: Math.max(p0, p1) * 1.5 || 1,
      };
    },

    panels(v, m) {
      const pref = formOf(v);
      let top;
      const color = [C.demand, C.shiftSupply];
      return [
        {
          x: `Quantity of ${v.goodX}`,
          y: `Quantity of ${v.goodY}`,
          yPrefix: '',
          points: [[m.xShown, m.yShown]],
          draw(svg, cfg) {
            top = cfg;
            const box = boxOf(cfg);
            const curves = layer(svg, 2), lines = layer(svg, 1), points = layer(svg, 2);
            // An intercept that lands near a bundle's quantity moves down a row, clear of its label.
            // A bundle exactly on the intercept has no label of its own, so nothing needs to move.
            const bundleXs = [m.first.x, m.second.x].filter(finite);
            const interceptNudge = x => (finite(x) && bundleXs.some(q => !same(q, x) && Math.abs(plotX(q, cfg) - plotX(x, cfg)) < 34) ? 14 : 0);
            // Equal prices are one line and one bundle
            const bothPrices = [[m.b0, m.p0, m.first, 'A', 'Q0'], [m.b1, m.p1, m.second, 'B', 'Q1']];
            bothPrices.slice(0, same(m.p0, m.p1) ? 1 : 2).forEach(([b, price, best, name, qLabel], i) => {
              if (b.line) drawCurve(lines, b.line, cfg, color[i], '', i === 1, 2.5);
              axisMark(lines, 'x', b.xInt, cfg.symbolic ? `I/P${i}` : show(b.xInt), cfg, color[i], interceptNudge(b.xInt));
              nameAtXIntercept(lines, b, best, cfg.symbolic ? `P${i}` : `Price ${money(v, price)}`, cfg, color[i]);
              if (best.ok && best.u > 0) {
                markPoint(points, best.x, best.y, cfg, { label: name, qLabel: !same(best.x, b.xInt) && best.x > 0 ? qLabel : '', color: color[i] });
              }
            });
            axisMark(lines, 'y', m.b0.yInt, cfg.symbolic ? 'I/Py' : show(m.b0.yInt), cfg, C.ink);
            const entries = [[m.first, 'U1'], ...(same(m.p0, m.p1) ? [] : [[m.second, 'U2']])].filter(([best]) => best.ok).map(([best, text]) => {
              const pts = pref.curve(m.a, best.u, box);
              drawPath(curves, pts, cfg, C.social);
              return { svg: curves, pts, color: C.social, text };
            });
            labelCurveEnds(entries, cfg);
          },
        },
        {
          x: `Quantity of ${v.goodX}`,
          y: `Price of ${v.goodX}`,
          points: [[m.xShown, m.pShown]],
          draw(svg, cfg) {
            matchAxes(svg, cfg, top, X_RANGE);
            const curve = layer(svg, 4), points = layer(svg, 3);
            if (m.hasDemand) {
              const pts = pref.demand(m.a, m.py, m.income, boxOf(cfg));
              drawPath(curve, pts, cfg, C.demand);
              labelCurveEnds([{ svg: curve, pts, color: C.demand, text: 'Demand' }], cfg);
            }
            const bothPoints = [[m.first, m.p0, 'A', 'Q0', 'P0'], [m.second, m.p1, 'B', 'Q1', 'P1']];
            bothPoints.slice(0, same(m.p0, m.p1) ? 1 : 2).forEach(([best, price, name, qLabel, pLabel], i) => {
              if (!best.ok) return;
              // A guide up from the point, so the eye carries it to the bundle in the panel above
              el('line', { x1: plotX(best.x, cfg), y1: PAD.top, x2: plotX(best.x, cfg), y2: plotY(price, cfg), stroke: C.guide, 'stroke-width': 1, 'stroke-dasharray': '5,4' }, points);
              markPoint(points, best.x, price, cfg, { label: name, qLabel: best.x > 0 ? qLabel : '', pLabel, color: color[i] });
            });
          },
        },
      ];
    },

    summary(m, v) {
      const line = (price, best) => (best.ok
        ? `at ${money(v, price)}, buy ${show(best.x)} ${v.goodX} and ${show(best.y)} ${v.goodY}`
        : `at ${money(v, price)}, no finite best bundle`);
      const rows = [
        ['Bundle A', line(m.p0, m.first)],
        ['Bundle B', line(m.p1, m.second)],
      ];
      if (same(m.p0, m.p1)) rows.push(['Note', 'The two prices match, so there is only one point']);
      else if (m.first.ok && m.second.ok) {
        const lawHolds = (m.p1 < m.p0) === (m.second.x > m.first.x);
        rows.push(['Demand', lawHolds ? 'Quantity moves opposite to price' : 'Quantity does not respond between these two prices']);
        rows.push(['Midpoint elasticity', `Ed = | ${show(m.elasticity)} |`]);
      }
      return rows;
    },

    tests: [
      {
        name: 'a lower price means more X, and each bundle becomes one point on demand',
        check(m, t) {
          t.near(m.first.x, 5, 'at $6: 0.5 * 60 / 6');
          t.near(m.second.x, 15, 'at $2: 0.5 * 60 / 2');
          t.near(m.first.y, 10, 'Y at the first price: 0.5 * 60 / 3');
          t.near(m.second.y, 10, 'half of income still goes to Y');
          t.near(m.first.mrs, 2, 'MRS = Px/Py at the first price: 10/5 = 6/3');
          t.near(m.second.mrs, 2 / 3, 'MRS = Px/Py at the second price: 10/15 = 2/3');
          // Spending on X is 30 either way, which makes demand unit elastic
          t.near(m.elasticity, -1, 'midpoint elasticity: (10/10) / (-4/4)');
        },
      },
      {
        name: 'the demand curve passes through both matching points and stays inside the plot',
        check(m, t) {
          const box = { xMin: 0, xMax: 25, yMin: 0, yMax: 10 };
          const pts = PREFS.cobb.demand(0.5, 3, 60, box);
          // X = 30 / P
          t.near(pts[0][0], 3, 'top of the curve: 30 / 10');
          t.near(pts[0][1], 10, 'starts at the top edge');
          t.near(pts[pts.length - 1][0], 25, 'ends at the right edge');
          t.near(pts[pts.length - 1][1], 1.2, 'P = 30 / 25');
          t.ok(pts.every(([x, p]) => Math.abs(x * p - 30) < 1e-9), 'X P = 30 all along it');
        },
      },
      {
        name: 'perfect complements: X = I / (P + Py) when the goods pair one to one',
        v: { form: 'comp' },
        check(m, t) {
          t.near(m.first.x, 60 / 9, 'at $6: 60 / (6 + 3)');
          t.near(m.second.x, 12, 'at $2: 60 / (2 + 3)');
          // Formula with a = 0.5: X = 30 / (0.5P + 1.5)
          const pts = PREFS.comp.demand(0.5, 3, 60, { xMin: 0, xMax: 25, yMin: 0, yMax: 10 });
          t.ok(pts.every(([x, p]) => Math.abs(x - 30 / (0.5 * p + 1.5)) < 1e-9), 'every point fits the formula');
          t.near(pts[pts.length - 1][1], 0, 'reaches the price of zero');
          t.near(pts[pts.length - 1][0], 20, 'X = 20 at a price of zero: 60 / 3');
        },
      },
      {
        name: 'perfect substitutes jump from none to all at the switch price',
        v: { form: 'subs', px0: 6, px1: 2 },
        check(m, t) {
          t.near(m.first.x, 0, 'above $3: none');
          t.near(m.first.y, 20, 'all Y');
          t.near(m.second.x, 30, 'below $3: 60 / 2');
          t.near(m.second.y, 0, 'no Y');
          const pts = PREFS.subs.demand(0.5, 3, 60, { xMin: 0, xMax: 40, yMin: 0, yMax: 9 });
          t.near(pts[0][0], 0, 'on the price axis up top');
          t.near(pts[1][1], 3, 'down to the switch price');
          t.near(pts[2][0], 20, 'the jump: 60 / 3');
          t.near(pts[2][1], 3, 'flat at the switch price');
        },
      },
      {
        name: 'a price of zero with Cobb-Douglas leaves the other point standing',
        v: { px1: 0 },
        check(m, t) {
          t.ok(m.first.ok, 'first point');
          t.ok(!m.second.ok, 'no finite bundle at a zero price');
          t.ok(Number.isNaN(m.elasticity), 'no elasticity');
          t.ok(m.b1.line.slope === 0, 'the second budget line is flat');
        },
      },
      {
        name: 'equal prices give one point',
        v: { px1: 6 },
        check(m, t) {
          t.near(m.first.x, m.second.x, 'same bundle');
          t.ok(Number.isNaN(m.elasticity), 'no change to measure');
        },
      },
      {
        name: 'no income gives no demand curve',
        v: { income: 0 },
        check(m, t) {
          t.ok(!m.hasDemand, 'nothing to draw');
          t.near(m.first.x, 0, 'buys nothing');
        },
      },
      {
        name: 'a free Y with Cobb-Douglas gives no demand curve',
        v: { py: 0 },
        check(m, t) {
          t.ok(!m.hasDemand, 'no finite bundles');
          t.ok(!m.first.ok, 'none at the first price');
        },
      },
      {
        name: 'question mode leaves the bottom panel for the student',
        v: { mode: 'question' },
        check(m, t) { t.near(m.second.x, 15, 'the model still knows it'); },
      },
    ],
  });
})();
