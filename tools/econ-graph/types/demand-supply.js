// Ch 2 and Ch 3: building demand and supply curves, movement vs shift, market curves.
// Each idea is written once below and registered twice, from the buyer's side and the seller's.

// Shared with types/equilibrium.js
const DemandSupplyKit = (() => {
  const EPS = 1e-9;
  const direction = x => (x > EPS ? 1 : x < -EPS ? -1 : 0);
  const isFlat = line => !line.vertical && Math.abs(line.slope) < EPS;
  const onAxes = pt => !!pt && pt.q >= -EPS && pt.p >= -EPS;
  // Some part of the curve has both a positive quantity and a positive price
  const inQuadrant = line => (line.vertical ? line.q > EPS : line.slope > EPS || line.intercept > EPS);
  const fmtQty = q => (q === Infinity ? 'unlimited' : String(fmtNum(q)));
  const qtyOn = (line, p) => Math.max(0, line.qAt(p));

  // What one side of the market wants at a price, never below zero. A horizontal curve takes
  // any amount at its own price (null), none on one side of it, and no limit on the other.
  function quantityAt(line, p, side) {
    if (!isFlat(line)) return qtyOn(line, p);
    const above = (p - line.intercept) * (side === 'supply' ? 1 : -1);
    return above > EPS ? Infinity : above < -EPS ? 0 : null;
  }

  function gapAt(supply, demand, p) {
    let qS = quantityAt(supply, p, 'supply');
    let qD = quantityAt(demand, p, 'demand');
    if (qS === null) qS = qD === null ? 0 : qD;
    if (qD === null) qD = qS;
    const gap = qS - qD;
    const kind = !(Math.abs(gap) > EPS) ? 'none' : gap > 0 ? 'surplus' : 'shortage';
    return { p, qS, qD, kind, gap: kind === 'none' ? 0 : Math.abs(gap), pressure: kind === 'surplus' ? -1 : kind === 'shortage' ? 1 : 0 };
  }

  // Points that fit a market on the axes: equilibria plus each curve's intercepts. Dividing
  // by a little over rangeFromPoints' margin lands an intercept on the last tick, not one past it.
  // Near-vertical curves have huge intercepts, so those stop at six times the equilibrium.
  function marketPoints(supplies, demands, eqs = []) {
    const seen = eqs.filter(onAxes);
    const capped = (x, values) => {
      const cap = 6 * Math.max(0, ...values);
      return cap > 0 ? Math.min(x, cap) : x;
    };
    const qCap = x => capped(x, seen.map(e => e.q));
    const pCap = x => capped(x, seen.map(e => e.p));
    const out = seen.map(e => [e.q, e.p]);
    demands.forEach(d => {
      if (d.vertical) {
        out.push([d.q, 0]);
      } else if (isFlat(d)) {
        out.push([0, d.intercept]);
      } else {
        if (d.intercept > 0) out.push([0, pCap(d.intercept)]);
        if (d.qAt(0) > 0) out.push([qCap(d.qAt(0)), 0]);
      }
    });
    // A vertical or horizontal demand curve has no intercepts to give supply room past the equilibrium
    if (demands.some(d => d.vertical || isFlat(d))) seen.forEach(e => out.push([e.q * 1.5, e.p * 1.5]));
    supplies.forEach(s => {
      if (s.vertical) out.push([s.q, 0]);
      else if (isFlat(s) || s.intercept > 0) out.push([0, pCap(s.intercept)]);
    });
    return out.map(([q, p]) => [q / 1.0501, p / 1.0501]);
  }

  // ---- Drawing ----

  // Long curve labels go on two lines so they stay between neighboring curves
  function wrapLabel(text) {
    const s = String(text || '');
    if (s.length <= 12 || !s.includes(' ')) return s;
    const mid = s.length / 2;
    const at = [...s].reduce((best, ch, i) => (ch === ' ' && Math.abs(i - mid) < Math.abs(best - mid) ? i : best), -1);
    return `${s.slice(0, at)}\n${s.slice(at + 1)}`;
  }

  // drawCurve, except a curve pushed off the plot draws nothing rather than a stray label
  function curve(svg, line, cfg, color, label, dashed = false) {
    const seen = line.vertical
      ? line.q >= cfg.qtyMin && line.q <= cfg.qtyMax
      : Math.max(line.evalAt(cfg.qtyMin), line.evalAt(cfg.qtyMax)) > cfg.priceMin + EPS
        && Math.min(line.evalAt(cfg.qtyMin), line.evalAt(cfg.qtyMax)) < cfg.priceMax - EPS;
    if (seen) drawCurve(svg, line, cfg, color, wrapLabel(label), dashed);
    return seen;
  }

  // markPoint that respects "Show dashed lines to axes" and can put its letter on the left,
  // which keeps it off an upward-sloping curve
  function point(svg, q, p, cfg, opts = {}) {
    const { label, labelLeft, color = C.ink } = opts;
    markPoint(svg, q, p, cfg, { guides: cfg.showDashed !== false, ...opts, label: labelLeft ? undefined : label });
    if (label && labelLeft) {
      const x = plotX(q, cfg), roomy = x - PAD.left > 24;
      textBg(svg, roomy ? x - 9 : x + 9, plotY(p, cfg) - 10, label, { 'font-size': 15, 'font-weight': 'bold', fill: color, 'text-anchor': roomy ? 'end' : 'start' });
    }
  }

  function arrow(svg, x1, y1, x2, y2, color, width = 2.5, head = 9) {
    el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width }, svg);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    [-0.45, 0.45].forEach(d => {
      el('line', {
        x1: x2, y1: y2, x2: x2 - head * Math.cos(angle + d), y2: y2 - head * Math.sin(angle + d),
        stroke: color, 'stroke-width': width, 'stroke-linecap': 'round',
      }, svg);
    });
  }

  // Sideways arrow from one curve to its shifted copy. fractions are places to try, measured up the price axis.
  function shiftArrow(svg, from, to, cfg, color, label, fractions = [0.5, 0.6, 0.4, 0.7, 0.3, 0.2, 0.8]) {
    if (isFlat(from)) return;
    const inside = q => q >= cfg.qtyMin && q <= cfg.qtyMax;
    for (const f of fractions) {
      const p = cfg.priceMin + f * (cfg.priceMax - cfg.priceMin);
      const q0 = from.qAt(p), q1 = to.qAt(p);
      if (!inside(q0) || !inside(q1) || Math.abs(q1 - q0) < EPS) continue;
      const x0 = plotX(q0, cfg), x1 = plotX(q1, cfg), y = plotY(p, cfg);
      const inset = Math.abs(x1 - x0) > 24 ? 6 * Math.sign(x1 - x0) : 0;
      arrow(svg, x0 + inset, y, x1 - inset, y, color);
      if (!label) return;
      // Centered between the curves at the label's own height, since sloped curves lean away from the arrow
      const pAbove = unplotY(y - 13, cfg);
      const mid = (plotX(from.qAt(pAbove), cfg) + plotX(to.qAt(pAbove), cfg)) / 2;
      textBg(svg, mid, y - 9, label, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: color });
      return;
    }
  }

  // Arrow beside a stretch of curve from A to B, on its right-hand side. Returns where a label can go.
  function alongArrow(svg, q0, p0, q1, p1, cfg, color) {
    const x0 = plotX(q0, cfg), y0 = plotY(p0, cfg), x1 = plotX(q1, cfg), y1 = plotY(p1, cfg);
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1) return { x: x0 + 16, y: y0 };
    const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
    const nx = uy > 0 || (uy === 0 && ux < 0) ? uy : -uy, ny = uy > 0 || (uy === 0 && ux < 0) ? -ux : ux;
    const off = 14, trim = len > 30 ? 9 : 0;
    arrow(svg, x0 + nx * off + ux * trim, y0 + ny * off + uy * trim, x1 + nx * off - ux * trim, y1 + ny * off - uy * trim, color);
    return { x: (x0 + x1) / 2 + nx * 26, y: (y0 + y1) / 2 + ny * 26 + 4 };
  }

  // Bar across the gap between two quantities at a price, labeled. Stays inside the plot.
  function gapBracket(svg, qA, qB, p, cfg, text, above, color = C.policy) {
    const xA = plotX(Math.min(qA, qB, cfg.qtyMax), cfg), xB = plotX(Math.min(Math.max(qA, qB), cfg.qtyMax), cfg);
    const lines = String(text).split('\n').length;
    const yLine = plotY(p, cfg);
    let up = above;
    if (up && yLine - 24 - lines * 15 < PAD.top) up = false;
    if (!up && yLine + 24 + lines * 15 > H - PAD.bottom) up = true;
    const y = yLine + (up ? -14 : 14);
    el('line', { x1: xA, y1: y, x2: xB, y2: y, stroke: color, 'stroke-width': 2.5 }, svg);
    [xA, xB].forEach(x => el('line', { x1: x, y1: y - 5, x2: x, y2: y + 5, stroke: color, 'stroke-width': 2 }, svg));
    const textY = up ? y - 8 - (lines - 1) * 15 : y + 18;
    textBg(svg, (xA + xB) / 2, textY, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: color });
    return up;
  }

  // Up or down arrow showing which way a gap pushes the price, with its label at the arrow's tail
  function pressureArrow(svg, q, pFrom, pTo, cfg, label, color = C.policy, labelGap = 0) {
    const x = plotX(q, cfg), y0 = plotY(pFrom, cfg), y1 = plotY(pTo, cfg);
    if (Math.abs(y1 - y0) < 18) return;
    const dir = Math.sign(y1 - y0);
    arrow(svg, x, y0 + 5 * dir, x, y1 - 9 * dir, color);
    if (!label) return;
    const lines = String(label).split('\n').length;
    textBg(svg, x + 8, dir > 0 ? y0 + 18 + labelGap : y0 - 8 - labelGap - (lines - 1) * 14, label, { 'font-size': 11, 'font-weight': 'bold', fill: color });
  }

  // Text beside a point, on the side asked for unless that would run off the plot
  function sideText(svg, x, y, text, gap, preferLeft, attrs) {
    const width = String(text).length * attrs['font-size'] * 0.62;
    const left = preferLeft ? x - gap - width >= PAD.left : x + gap + width > W - PAD.right;
    textBg(svg, left ? x - gap : x + gap, y, text, { ...attrs, 'text-anchor': left ? 'end' : 'start' });
  }

  // Second line under a panel's title, drawn into a layer so Question mode can hide it
  function panelNote(svg, text, color = C.ink) {
    textBg(svg, (PAD.left + W - PAD.right) / 2, 45, text, { 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: color });
  }

  function polyline(svg, pts, cfg, color, width = 2.5) {
    el('polyline', { points: pts.map(([q, p]) => `${plotX(q, cfg)},${plotY(p, cfg)}`).join(' '), fill: 'none', stroke: color, 'stroke-width': width }, svg);
  }

  // The "Auto-calculated" box in the shared Equilibrium section, which the originals kept current
  function showEq(eq, pricePrefix, prefix = '') {
    const box = document.getElementById('eqDisplay');
    if (box) box.textContent = eq ? `${prefix}Q = ${fmtNum(eq.q, 1)}, P = ${pricePrefix}${fmtNum(eq.p)}` : '—';
  }

  return {
    EPS, direction, isFlat, onAxes, inQuadrant, fmtQty, qtyOn, gapAt, marketPoints,
    curve, point, arrow, shiftArrow, alongArrow, gapBracket, pressureArrow, sideText, panelNote, polyline, showEq,
  };
})();

(() => {
  const { EPS, direction, isFlat, inQuadrant, qtyOn, curve, point, shiftArrow, alongArrow, sideText, panelNote, polyline } = DemandSupplyKit;

  // arrowAt: where shift arrows go on the price axis, low enough to clear labels near the top of each curve
  const DEMAND = {
    key: 'demand', Curve: 'Demand', curveName: 'demand', sym: 'D', group: 'Ch 2 Demand',
    color: C.demand, newColor: C.shiftDemand, sign: -1, qtyName: 'quantity demanded', arrowAt: [0.3, 0.2, 0.4, 0.5, 0.6, 0.7],
    line: [0, 10, 100, 0], prices: '10, 8, 6, 4, 2', quantities: '0, 2, 4, 6, 8', startPrice: 5, newPrice: 3,
    person: 'Buyer', lawName: 'Law of demand', lawText: 'quantity falls as price rises', low: 'd',
    marginal: { id: 'demand-mb', label: 'Demand as Marginal Benefit', short: 'MB', name: 'Marginal Benefit', unitStep: 'Value of each unit', stopStep: 'How many to buy',
      start: 12, startLabel: 'Price where the curve starts (quantity 0)', stepLabel: 'Marginal benefit falls per unit', price: 6 },
  };
  const SUPPLY = {
    key: 'supply', Curve: 'Supply', curveName: 'supply', sym: 'S', group: 'Ch 3 Supply',
    color: C.supply, newColor: C.shiftSupply, sign: 1, qtyName: 'quantity supplied', arrowAt: [0.45, 0.35, 0.55, 0.25, 0.65],
    line: [0, 2, 80, 10], prices: '2, 4, 6, 8, 10', quantities: '0, 2, 4, 6, 8', startPrice: 6, newPrice: 8,
    person: 'Seller', lawName: 'Law of supply', lawText: 'quantity rises as price rises', low: 's',
    marginal: { id: 'supply-mc', label: 'Supply as Marginal Cost', short: 'MC', name: 'Marginal Cost', unitStep: 'Cost of each unit', stopStep: 'How many to sell',
      start: 2, startLabel: 'Price where the curve starts (quantity 0)', stepLabel: 'Marginal cost rises per unit', price: 8 },
  };

  const lineFields = (title, [q1, p1, q2, p2], prefix = '') => [
    { type: 'header', label: title },
    { id: `${prefix}q1`, label: 'Point 1: quantity', type: 'number', value: q1 },
    { id: `${prefix}p1`, label: 'Point 1: price', type: 'number', value: p1, step: 0.5 },
    { id: `${prefix}q2`, label: 'Point 2: quantity', type: 'number', value: q2 },
    { id: `${prefix}p2`, label: 'Point 2: price', type: 'number', value: p2, step: 0.5 },
  ];
  const lineOf = (v, prefix = '') => lineFromPoints(v[`${prefix}q1`], v[`${prefix}p1`], v[`${prefix}q2`], v[`${prefix}p2`]);
  // Individual buyers and sellers don't trade "in thousands", so these axes leave off the unit
  const personAxis = v => `Quantity of ${v.goodName}`;
  const shiftWord = dq => (dq > 0 ? 'Shift right' : 'Shift left');

  // ---- A schedule typed in as two lists, plotted as points and connected ----

  // One entry per token. A token that isn't a usable number stays as null so the rows stay lined up.
  function parseList(text) {
    return String(text).split(/[\s,;]+/).filter(Boolean).map(token => {
      const clean = token.replace(/^[^\d.-]+/, '');
      const n = clean === '' ? NaN : Number(clean);
      return Number.isFinite(n) && n >= 0 ? n : null;
    });
  }

  function scheduleTable(svg, rows, atLeft) {
    const colW = 66, rowH = Math.min(20, (H - PAD.top - PAD.bottom - 20) / (rows.length + 1));
    const x = atLeft ? PAD.left + 14 : W - PAD.right - colW * 2 - 8, y = PAD.top + 8;
    el('rect', { x, y, width: colW * 2, height: rowH * (rows.length + 1), fill: 'white', stroke: C.guide, 'stroke-width': 1 }, svg);
    [['Price', 'Quantity'], ...rows].forEach(([a, b], i) => {
      const base = y + rowH * i + rowH * 0.72;
      const attrs = { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': i ? 'normal' : 'bold', fill: C.ink };
      el('text', { x: x + colW / 2, y: base, ...attrs }, svg).textContent = a;
      el('text', { x: x + colW * 1.5, y: base, ...attrs }, svg).textContent = b;
      if (i) el('line', { x1: x, y1: y + rowH * i, x2: x + colW * 2, y2: y + rowH * i, stroke: '#ddd', 'stroke-width': 1 }, svg);
    });
    el('line', { x1: x + colW, y1: y, x2: x + colW, y2: y + rowH * (rows.length + 1), stroke: '#ddd', 'stroke-width': 1 }, svg);
  }

  function scheduleType(s) {
    return {
      id: `${s.key}-schedule`,
      label: `${s.Curve} Schedule`,
      group: s.group,
      steps: ['The schedule', 'Plot the points', 'Connect them'],
      fields: [
        { type: 'header', label: 'Schedule: the first price goes with the first quantity' },
        { id: 'prices', label: 'Prices', type: 'text', value: s.prices },
        { id: 'quantities', label: `Quantities ${s.key === 'demand' ? 'demanded' : 'supplied'}`, type: 'text', value: s.quantities },
        { id: 'curveLabel', label: 'Curve label', type: 'text', value: s.Curve },
        { id: 'showTable', label: 'Show the schedule on the graph', type: 'checkbox', value: true },
      ],

      compute(v) {
        const prices = parseList(v.prices), quantities = parseList(v.quantities);
        const rows = prices.slice(0, quantities.length)
          .map((p, i) => ({ p, q: quantities[i] }))
          .filter(r => r.p !== null && r.q !== null);
        // Connect the points in price order, whatever order the rows were typed in
        const path = [...rows].sort((a, b) => a.p - b.p || s.sign * (a.q - b.q));
        return {
          rows, path,
          skipped: Math.min(prices.length, quantities.length) - rows.length,
          mismatch: prices.length !== quantities.length,
          followsLaw: path.every((r, i) => i === 0 || s.sign * (r.q - path[i - 1].q) >= 0),
          vertical: rows.length > 1 && rows.every(r => r.q === rows[0].q),
          horizontal: rows.length > 1 && rows.every(r => r.p === rows[0].p),
        };
      },

      panels(v, m) {
        return [{
          x: personAxis(v),
          points: m.rows.map(r => [r.q, r.p]),
          draw(svg, cfg) {
            const connect = layer(svg, 3), dots = layer(svg, 2), table = layer(svg, 1);
            polyline(connect, m.path.map(r => [r.q, r.p]), cfg, s.color);
            if (m.path.length && v.curveLabel) {
              const end = s.key === 'demand' ? m.path[0] : m.path[m.path.length - 1];
              textBg(connect, plotX(end.q, cfg) + 10, plotY(end.p, cfg) + (s.key === 'demand' ? 18 : 5), v.curveLabel, { 'font-size': 14, 'font-weight': 'bold', fill: s.color });
            }
            m.rows.forEach((r, i) => {
              const tag = i + 1;
              const firstQ = m.rows.findIndex(o => o.q === r.q) === i, firstP = m.rows.findIndex(o => o.p === r.p) === i;
              point(dots, r.q, r.p, cfg, {
                label: String.fromCharCode(65 + (i % 26)), color: s.color, labelLeft: s.key === 'supply',
                guides: !!cfg.symbolic, qLabel: firstQ ? `Q${tag}` : undefined, pLabel: firstP ? `P${tag}` : undefined,
              });
            });
            // Question mode needs the schedule even when the answer key leaves it off
            if (v.showTable || v.mode === 'question') {
              const rows = m.rows.map((r, i) => (cfg.symbolic ? [`P${i + 1}`, `Q${i + 1}`] : [`${v.pricePrefix}${r.p}`, String(r.q)]));
              scheduleTable(table, rows, s.key === 'supply');
            }
          },
        }];
      },

      summary(m, v) {
        const rows = [['Rows plotted', m.rows.length]];
        if (v.mode === 'question') { /* the shape and the law are for the student to find */ }
        else if (m.vertical) rows.push(['Shape', 'vertical: the same quantity at every price']);
        else if (m.horizontal) rows.push(['Shape', 'horizontal: every quantity at one price']);
        else if (m.rows.length > 1) rows.push([s.lawName, m.followsLaw ? `holds: ${s.lawText}` : `broken: check whether ${s.lawText}`]);
        if (m.mismatch) rows.push(['Check the lists', 'different numbers of prices and quantities']);
        if (m.skipped) rows.push(['Check the lists', `${m.skipped} row(s) skipped: not a number, or negative`]);
        return rows;
      },
    };
  }

  // ---- Movement along the curve versus a shift of the curve ----

  function moveShiftType(s) {
    const changeQty = `Change in\n${s.qtyName}`;
    return {
      id: `${s.key}-move-shift`,
      label: s.key === 'demand' ? 'Quantity Demanded vs Demand' : 'Quantity Supplied vs Supply',
      group: s.group,
      steps: ['The starting point', 'The change', 'What to call it'],
      questionStep: 1,
      fields: [
        ...lineFields(`${s.Curve} curve`, s.line),
        { type: 'header', label: 'Left panel: the price changes' },
        { id: 'pStart', label: 'Starting price', type: 'number', value: s.startPrice, step: 0.5 },
        { id: 'pNew', label: 'New price', type: 'number', value: s.newPrice, step: 0.5 },
        { type: 'header', label: 'Right panel: something else changes' },
        { id: 'shiftDir', label: 'Curve shifts', type: 'select', options: [['right', 'Right (increase)'], ['left', 'Left (decrease)']] },
        { id: 'shiftAmt', label: 'Shift amount (quantity units)', type: 'number', value: 30 },
      ],

      compute(v) {
        const line = lineOf(v);
        const amt = (v.shiftDir === 'left' ? -1 : 1) * v.shiftAmt;
        const shifted = shiftLine(line, amt);
        // A horizontal curve has one price and no single quantity, so it can show neither change
        const flat = isFlat(line);
        const p0 = flat ? line.intercept : v.pStart, p1 = flat ? line.intercept : v.pNew;
        const q0 = flat ? (v.q1 + v.q2) / 2 : qtyOn(line, p0);
        const q1 = flat ? q0 : qtyOn(line, p1);
        const qShifted = flat ? q0 : qtyOn(shifted, p0);
        return {
          line, shifted, amt, flat, p0, p1, q0, q1, qShifted,
          moveChange: q1 - q0, shiftChange: qShifted - q0, shiftedOnAxes: inQuadrant(shifted),
        };
      },

      panels(v, m) {
        const points = [[v.q1, v.p1], [v.q2, v.p2], [v.q1 + m.amt, v.p1], [v.q2 + m.amt, v.p2], [m.q0, m.p0], [m.q1, m.p1], [m.qShifted, m.p0]];
        const labelLeft = s.key === 'supply';
        const start = (svg, cfg) => {
          drawCurve(svg, m.line, cfg, s.color, `${s.sym}0`);
          point(svg, m.q0, m.p0, cfg, { label: 'A', labelLeft, qLabel: 'Q0', pLabel: 'P0' });
        };
        return [
          {
            title: 'A change in price',
            points,
            draw(svg, cfg) {
              const first = layer(svg, 1), change = layer(svg, 2), words = layer(svg, 3);
              start(first, cfg);
              const samePrice = Math.abs(m.p1 - m.p0) < EPS;
              if (!samePrice) point(change, m.q1, m.p1, cfg, { label: 'B', labelLeft, qLabel: Math.abs(m.moveChange) < EPS ? undefined : 'Q1', pLabel: 'P1' });
              panelNote(words, samePrice ? 'No price change, no movement' : 'A movement along the curve', s.newColor);
              if (samePrice) return;
              const at = alongArrow(change, m.q0, m.p0, m.q1, m.p1, cfg, s.newColor);
              const text = Math.abs(m.moveChange) < EPS ? `The ${s.qtyName}\nstays the same` : changeQty;
              textBg(words, at.x, at.y, text, { 'font-size': 13, 'font-weight': 'bold', fill: s.newColor });
            },
          },
          {
            title: 'A change in something other than price',
            points,
            draw(svg, cfg) {
              const first = layer(svg, 1), change = layer(svg, 2), words = layer(svg, 3);
              start(first, cfg);
              if (!m.flat) curve(change, m.shifted, cfg, s.newColor, `${s.sym}1`);
              panelNote(words, m.flat ? 'A sideways shift leaves a horizontal curve in place' : 'A shift of the whole curve', s.newColor);
              if (m.flat || Math.abs(m.shiftChange) < EPS) return;
              point(change, m.qShifted, m.p0, cfg, { label: 'B', labelLeft, qLabel: 'Q1' });
              const x0 = plotX(m.q0, cfg), x1 = plotX(m.qShifted, cfg), y = plotY(m.p0, cfg);
              const inset = 9 * Math.sign(x1 - x0);
              DemandSupplyKit.arrow(change, x0 + inset, y, x1 - inset, y, s.newColor);
              const right = Math.max(x0, x1) + 24;
              textBg(words, right, y + (s.key === 'demand' ? -12 : 20), `Change in ${s.curveName}`, { 'font-size': 13, 'font-weight': 'bold', fill: s.newColor });
            },
          },
        ];
      },

      summary(m, v) {
        if (v.mode === 'question') return [];
        const rows = [['Price change', `${v.pricePrefix}${fmtNum(m.p0)} to ${v.pricePrefix}${fmtNum(m.p1)}: change in ${s.qtyName} ${fmtNum(m.moveChange)}`]];
        rows.push([`Shift at ${v.pricePrefix}${fmtNum(m.p0)}`, `change in ${s.curveName} ${fmtNum(m.shiftChange)}`]);
        if (m.flat) rows.push(['Note', 'A horizontal curve has one price, so a price change leaves the curve and a sideways shift changes nothing']);
        if (!m.shiftedOnAxes) rows.push(['Note', 'The shifted curve is off the axes']);
        return rows;
      },
    };
  }

  // ---- Demand as marginal benefit, supply as marginal cost, unit by unit ----

  function marginalType(s) {
    const mg = s.marginal;
    const isDemand = s.key === 'demand';
    const ordinal = n => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
    return {
      id: mg.id,
      label: mg.label,
      group: s.group,
      steps: ['The curve', mg.unitStep, 'The price', mg.stopStep],
      fields: [
        { id: 'start', label: mg.startLabel, type: 'number', value: mg.start, step: 0.5 },
        { id: 'perUnit', label: mg.stepLabel, type: 'number', value: 2, step: 0.5, min: 0 },
        { id: 'price', label: 'Price', type: 'number', value: mg.price, step: 0.5 },
        { id: 'maxUnits', label: 'Units to show', type: 'number', value: 5, min: 1, max: 20 },
      ],

      compute(v) {
        const perUnit = Math.max(0, v.perUnit);
        const slope = s.sign * perUnit;
        const line = lineFromPoints(0, v.start, 1, v.start + slope);
        const valueOf = n => v.start + slope * n;
        const shown = Math.max(1, Math.min(20, Math.round(v.maxUnits)));
        const units = [];
        for (let n = 1; n <= shown; n++) {
          if (valueOf(n) >= 0) units.push({ n, value: valueOf(n) });
        }
        // Buy while the unit is worth at least the price; sell while it costs at most the price
        const room = isDemand ? v.start - v.price : v.price - v.start;
        const count = perUnit > EPS ? Math.max(0, Math.floor(room / perUnit + EPS)) : room >= -EPS ? Infinity : 0;
        const total = Number.isFinite(count) ? count * v.start + slope * count * (count + 1) / 2 : Infinity;
        const crossQ = perUnit > EPS ? Math.max(0, room / perUnit) : null;
        const exact = crossQ !== null && count > 0 && Math.abs(crossQ - count) < EPS;
        return {
          line, perUnit, units, count, total, crossQ, exact,
          atPrice: Number.isFinite(count) ? count * v.price : Infinity,
          changesEachUnit: perUnit > EPS,
        };
      },

      panels(v, m) {
        const last = m.units.length ? m.units[m.units.length - 1].n : 1;
        return [{
          x: personAxis(v),
          points: [[last + 0.5, 0], [0, v.start], [0, v.price], ...m.units.map(u => [u.n, u.value])],
          draw(svg, cfg) {
            const units = layer(svg, 2), base = layer(svg, 1), priceLine = layer(svg, 3), stop = layer(svg, 4);
            drawCurve(base, m.line, cfg, s.color, '');
            // The corner above the curve stays clear of the unit labels
            textBg(base, isDemand ? W - PAD.right - 6 : PAD.left + 12, PAD.top + 22, `${s.Curve} = ${mg.name}`, { 'font-size': 14, 'font-weight': 'bold', fill: s.color, 'text-anchor': isDemand ? 'end' : 'start' });
            const y0 = plotY(0, cfg);
            const bought = u => u.n <= m.count;
            m.units.forEach(u => {
              const x = plotX(u.n, cfg), y = plotY(u.value, cfg);
              el('line', { x1: x, y1: y0, x2: x, y2: y, stroke: s.color, 'stroke-width': 5, opacity: 0.4 }, units);
              el('circle', { cx: x, cy: y, r: 4.5, fill: s.color, stroke: 'white', 'stroke-width': 1.5 }, units);
              const text = cfg.symbolic ? `${mg.short}${u.n}` : `${v.pricePrefix}${fmtNum(u.value)}`;
              textBg(units, x + (isDemand ? 7 : -7), y - 8, text, { 'font-size': 12, 'font-weight': 'bold', fill: s.color, 'text-anchor': isDemand ? 'start' : 'end' });
              if (cfg.symbolic) el('text', { x, y: y0 + 20, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: C.ink }, units).textContent = ordinal(u.n);
              if (bought(u)) el('line', { x1: x, y1: y0, x2: x, y2: y, stroke: C.social, 'stroke-width': 6, opacity: 0.8 }, stop);
            });
            if (m.changesEachUnit) {
              panelNote(units, isDemand ? 'Each extra unit is worth less than the one before' : 'Each extra unit costs more than the one before', s.color);
            } else {
              panelNote(units, isDemand ? 'Every unit is worth the same here' : 'Every unit costs the same here', s.color);
            }
            drawHLine(priceLine, v.price, cfg, C.policy, cfg.symbolic ? 'Price' : `Price = ${v.pricePrefix}${fmtNum(v.price)}`);
            // Under the curve, a unit's bar runs through almost any spot. The corner above the curve is always open.
            const noteStyle = { 'font-size': 12, 'font-weight': 'bold', fill: C.social };
            const cornerNote = text => textBg(stop, isDemand ? W - PAD.right - 6 : PAD.left + 12, PAD.top + 44, text, { ...noteStyle, 'text-anchor': isDemand ? 'end' : 'start' });
            if (m.crossQ !== null && m.count > 0) {
              point(stop, m.crossQ, v.price, cfg, { pLabel: 'P', color: C.social });
              if (cfg.symbolic) el('text', { x: plotX(m.crossQ, cfg), y: y0 + 36, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: C.social }, stop).textContent = 'Q*';
              const stopAt = cfg.symbolic ? 'Stop at Q*' : `Stop at ${m.count} ${m.count === 1 ? 'unit' : 'units'}`;
              const why = m.exact ? `${mg.short} = price` : `the next unit ${isDemand ? 'is worth less' : 'costs more'}`;
              const text = `${stopAt}: ${why}`, x = plotX(m.crossQ, cfg), gap = cfg.symbolic ? 42 : 28;
              const width = text.length * noteStyle['font-size'] * 0.62;
              const fits = isDemand ? x + gap + width <= W - PAD.right : x - gap - width >= PAD.left;
              if (fits) sideText(stop, x, plotY(v.price, cfg) - 12, text, gap, !isDemand, noteStyle);
              else cornerNote(text);
            } else if (m.count === 0) {
              if (isDemand) textBg(stop, (PAD.left + W - PAD.right) / 2, plotY(v.price, cfg) + 18, 'Worth less than the price: buys nothing', { ...noteStyle, 'text-anchor': 'middle' });
              else cornerNote('Costs more than the price: sells nothing');
            }
          },
        }];
      },

      summary(m, v) {
        if (v.mode === 'question') return [];
        const money = n => `${v.pricePrefix}${fmtNum(n)}`;
        const each = m.units.map(u => `${u.n}: ${money(u.value)}`).join(', ');
        const rows = [[isDemand ? 'Value of each unit' : 'Cost of each unit', each]];
        if (Number.isFinite(m.count)) {
          rows.push([isDemand ? 'Units bought' : 'Units sold', m.count]);
          rows.push([isDemand ? 'Total value' : 'Total cost', money(m.total)]);
          rows.push([isDemand ? 'Total paid' : 'Total revenue', money(m.atPrice)]);
        } else {
          rows.push(['Note', `${mg.short} does not change, so nothing stops ${isDemand ? 'buying' : 'selling'} at this price`]);
        }
        return rows;
      },
    };
  }

  // ---- Market curve as the horizontal sum of individual curves ----

  function marketSumType(s) {
    const isDemand = s.key === 'demand';
    const letters = ['A', 'B', 'C'];
    const edgeWord = isDemand ? 'Highest price paid (quantity 0)' : 'Lowest price accepted (quantity 0)';
    const personFields = (letter, edge, rate) => [
      { type: 'header', label: `${s.person} ${letter}` },
      { id: `edge${letter}`, label: edgeWord, type: 'number', value: edge, step: 0.5 },
      { id: `rate${letter}`, label: `Units ${isDemand ? 'gained' : 'added'} per ${isDemand ? '$1 lower' : '$1 higher'} price`, type: 'number', value: rate, step: 0.5, min: 0 },
    ];
    const def = {
      id: `market-${s.key}`,
      label: `Market ${s.Curve}`,
      group: s.group,
      steps: ['Individual curves', 'Quantities at one price', 'Add them across'],
      fields: [
        ...personFields('A', isDemand ? 10 : 2, 1),
        ...personFields('B', 6, 2),
        { id: 'useC', label: `Add a third ${s.person.toLowerCase()}`, type: 'checkbox', value: false },
        ...personFields('C', isDemand ? 8 : 4, 1),
        { type: 'header', label: 'Reading the curves' },
        { id: 'pRead', label: 'Price to read', type: 'number', value: isDemand ? 4 : 8, step: 0.5 },
      ],

      compute(v) {
        const people = letters.slice(0, v.useC ? 3 : 2).map(letter => ({ letter, edge: v[`edge${letter}`], rate: Math.max(0, v[`rate${letter}`]) }));
        const qtyOf = (who, p) => Math.max(0, who.rate * s.sign * (p - who.edge));
        const marketAt = p => people.reduce((sum, who) => sum + qtyOf(who, p), 0);
        const maxEdge = Math.max(...people.map(who => who.edge));
        const topP = isDemand ? Math.max(maxEdge, v.pRead) : Math.max(maxEdge, v.pRead) * 1.25;
        // The market curve bends wherever someone enters, so its corners are those prices plus its far end
        const corners = [...new Set([...people.map(who => who.edge), isDemand ? 0 : topP])]
          .filter(p => p >= 0)
          .sort((a, b) => s.sign * (a - b));
        const path = corners.map(p => [marketAt(p), p]);
        return {
          people, topP, path,
          lines: people.map(who => [[0, who.edge], [qtyOf(who, isDemand ? 0 : topP), isDemand ? 0 : topP]]),
          reads: people.map(who => qtyOf(who, v.pRead)),
          total: marketAt(v.pRead),
          marketAt,
        };
      },

      panels(v, m) {
        // Three people and a market make a 4:3 grid; two and a market read better in one row
        def.cols = v.useC ? 2 : 3;
        const eachQ = Math.max(...m.lines.map(line => line[1][0]), ...m.reads, 1);
        const people = m.people.map((who, i) => ({
          title: `${s.person} ${who.letter}`,
          x: personAxis(v),
          points: [[eachQ, m.topP], [0, v.pRead]],
          draw(svg, cfg) {
            const reading = layer(svg, 2), curves = layer(svg, 1);
            polyline(curves, m.lines[i], cfg, s.color);
            const end = m.lines[i][isDemand ? 0 : 1];
            textBg(curves, plotX(end[0], cfg) + 8, plotY(end[1], cfg) + (isDemand ? -5 : -4), `${s.low}${who.letter}`, { 'font-size': 14, 'font-weight': 'bold', fill: s.color, 'text-anchor': isDemand ? 'start' : 'end' });
            drawHLine(reading, v.pRead, cfg, C.policy, '');
            point(reading, m.reads[i], v.pRead, cfg, { qLabel: `q${who.letter}`, pLabel: 'P' });
          },
        }));
        const market = {
          title: 'Market',
          points: [[Math.max(...m.path.map(pt => pt[0]), m.total, 1), m.topP], [0, v.pRead]],
          draw(svg, cfg) {
            const reading = layer(svg, 2), total = layer(svg, 3);
            drawHLine(reading, v.pRead, cfg, C.policy, '');
            polyline(total, m.path, cfg, s.color, 3);
            const end = m.path[isDemand ? 0 : m.path.length - 1];
            if (end) textBg(total, plotX(end[0], cfg) + 8, plotY(end[1], cfg) + (isDemand ? -5 : -4), s.Curve, { 'font-size': 14, 'font-weight': 'bold', fill: s.color, 'text-anchor': isDemand ? 'start' : 'end' });
            point(total, m.total, v.pRead, cfg, { qLabel: 'Q', pLabel: 'P', labelLeft: !isDemand });
            const sum = cfg.symbolic
              ? `Q = ${m.people.map(who => `q${who.letter}`).join(' + ')}`
              : `${m.reads.map(q => fmtNum(q)).join(' + ')} = ${fmtNum(m.total)}`;
            sideText(total, plotX(m.total, cfg), plotY(v.pRead, cfg) - 12, sum, 12, !isDemand, { 'font-size': 13, 'font-weight': 'bold', fill: C.ink });
          },
        };
        return [...people, market];
      },

      summary(m, v) {
        if (v.mode === 'question') return [];
        return [
          ...m.people.map((who, i) => [`${s.person} ${who.letter} at ${v.pricePrefix}${fmtNum(v.pRead)}`, fmtNum(m.reads[i])]),
          ['Market', fmtNum(m.total)],
          ['Market curve bends at', m.path.map(([q, p]) => `(${fmtNum(q)}, ${v.pricePrefix}${fmtNum(p)})`).join(', ')],
        ];
      },
    };
    return def;
  }

  // ---- Increases and decreases with labeled arrows ----

  function shiftCore(v, wanted) {
    const line = lineOf(v);
    const moves = wanted.map(dir => {
      const dq = dir * v.amt;
      const moved = shiftLine(line, dq);
      return { dq, line: moved, label: dir > 0 ? v.upLabel : v.downLabel, onAxes: inQuadrant(moved) };
    });
    const refP = (v.p1 + v.p2) / 2;
    const atRef = l => (isFlat(l) ? null : qtyOn(l, refP));
    return {
      line, moves, refP, qOld: atRef(line),
      qNew: moves.map(mv => atRef(mv.line)),
      noEffect: isFlat(line),
    };
  }

  function shiftPanels(s, v, m, title) {
    const lows = m.moves.flatMap(mv => [[v.q1 + mv.dq, v.p1], [v.q2 + mv.dq, v.p2]]);
    // A left-shifted supply curve can start far up the price axis and still needs to fit
    const starts = m.moves.filter(mv => mv.onAxes && !mv.line.vertical && !isFlat(mv.line) && mv.line.intercept > 0 && s.key === 'supply').map(mv => [0, mv.line.intercept]);
    return [{
      title,
      points: [[v.q1, v.p1], [v.q2, v.p2], ...lows, ...starts],
      draw(svg, cfg) {
        const first = layer(svg, 1), moved = layer(svg, 2), arrows = layer(svg, 3);
        curve(first, m.line, cfg, s.color, v.oldLabel);
        m.moves.forEach(mv => {
          if (m.noEffect || Math.abs(mv.dq) < EPS) return;
          if (curve(moved, mv.line, cfg, s.newColor, mv.label)) shiftArrow(arrows, m.line, mv.line, cfg, s.newColor, shiftWord(mv.dq), s.arrowAt);
          if (!mv.onAxes) panelNote(moved, `${mv.label} is off the axes`, s.newColor);
        });
        if (m.noEffect) panelNote(arrows, 'A sideways shift leaves a horizontal curve in place', s.newColor);
      },
    }];
  }

  const shiftSummary = (m, v) => {
    const rows = [];
    if (v.mode === 'question') return rows;
    if (m.qOld !== null) {
      rows.push([`Quantity at ${v.pricePrefix}${fmtNum(m.refP)}`, `${fmtNum(m.qOld)} before, ${m.qNew.map(q => fmtNum(q)).join(' or ')} after`]);
    }
    if (m.noEffect) rows.push(['Note', 'A horizontal curve looks the same after a sideways shift']);
    return rows;
  };

  function demandShiftType(s) {
    return {
      id: 'demand-shift',
      label: 'Demand Shifts',
      group: s.group,
      steps: ['The original curve', 'The new curve', 'Arrows'],
      fields: [
        ...lineFields('Original curve', s.line),
        { type: 'header', label: 'The shift' },
        { id: 'dir', label: 'Demand', type: 'select', options: [['increase', 'Increases (shift right)'], ['decrease', 'Decreases (shift left)'], ['both', 'Show both']] },
        { id: 'amt', label: 'Shift amount (quantity units)', type: 'number', value: 30, min: 0 },
        { id: 'cause', label: 'Cause, shown as the title (optional)', type: 'text', value: '' },
        { id: 'oldLabel', label: 'Original curve label', type: 'text', value: 'Old Demand' },
        { id: 'upLabel', label: 'Increased curve label', type: 'text', value: 'Increased Demand' },
        { id: 'downLabel', label: 'Decreased curve label', type: 'text', value: 'Decreased Demand' },
      ],
      presets: [
        { label: 'Increase', values: { dir: 'increase' } },
        { label: 'Decrease', values: { dir: 'decrease' } },
        { label: 'Both', values: { dir: 'both' } },
      ],
      compute(v) {
        return shiftCore(v, v.dir === 'both' ? [1, -1] : v.dir === 'decrease' ? [-1] : [1]);
      },
      panels(v, m) { return shiftPanels(s, v, m, v.cause || undefined); },
      summary(m, v) { return shiftSummary(m, v); },
    };
  }

  const SUPPLY_CAUSES = {
    inputUp: { text: 'Input prices rise', dirs: [-1] },
    inputDown: { text: 'Input prices fall', dirs: [1] },
    techUp: { text: 'Productivity or technology improves', dirs: [1] },
    techDown: { text: 'Productivity or technology worsens', dirs: [-1] },
    both: { text: '', dirs: [1, -1] },
  };

  function supplyShiftType(s) {
    return {
      id: 'supply-shift',
      label: 'Supply Shifts',
      group: s.group,
      steps: ['The original curve', 'The new curve', 'Arrows'],
      fields: [
        ...lineFields('Original curve', s.line),
        { type: 'header', label: 'The shift' },
        {
          id: 'cause', label: 'What changed', type: 'select',
          options: [['inputUp', 'Input prices rise'], ['inputDown', 'Input prices fall'], ['techUp', 'Productivity or technology improves'], ['techDown', 'Productivity or technology worsens'], ['both', 'Show both directions']],
        },
        { id: 'amt', label: 'Shift amount (quantity units)', type: 'number', value: 30, min: 0 },
        { id: 'oldLabel', label: 'Original curve label', type: 'text', value: 'Old Supply' },
        { id: 'upLabel', label: 'Increased curve label', type: 'text', value: 'Increased Supply' },
        { id: 'downLabel', label: 'Decreased curve label', type: 'text', value: 'Decreased Supply' },
      ],
      compute(v) {
        const cause = SUPPLY_CAUSES[v.cause] || SUPPLY_CAUSES.both;
        const m = shiftCore(v, cause.dirs);
        // A sideways shift of a sloped curve is the same as marginal cost moving at every quantity
        const costChange = m.moves.map(mv => (m.line.vertical || isFlat(m.line) ? null : -mv.dq * m.line.slope));
        return { ...m, cause, costChange };
      },
      panels(v, m) { return shiftPanels(s, v, m, m.cause.text || undefined); },
      summary(m, v) {
        const rows = shiftSummary(m, v);
        if (v.mode === 'question') return rows;
        m.moves.forEach((mv, i) => {
          if (m.costChange[i] !== null && Math.abs(mv.dq) > EPS) {
            const c = m.costChange[i];
            rows.push([`${shiftWord(mv.dq)}`, `marginal cost ${c > 0 ? 'rises' : 'falls'} ${v.pricePrefix}${fmtNum(Math.abs(c))} at every quantity`]);
          }
        });
        return rows;
      },
    };
  }

  // ---- A price change in one market shifts the other: related goods, related production ----

  function relatedType(s) {
    const isDemand = s.key === 'demand';
    const relationName = isDemand
      ? { complements: 'Complements', substitutes: 'Substitutes' }
      : { complements: 'Made together', substitutes: 'Substitutes in production' };
    return {
      id: isDemand ? 'related-goods' : 'related-production',
      label: isDemand ? 'Related Goods' : 'Related Production',
      group: s.group,
      steps: ['Both markets', 'The price changes in the first market', `${s.Curve} shifts in the second market`],
      questionStep: 2,
      usesLabels: false,
      fields: [
        { id: 'relation', label: 'How the goods relate', type: 'select', options: isDemand
          ? [['complements', 'Complements (used together)'], ['substitutes', 'Substitutes (one or the other)']]
          : [['substitutes', 'Substitutes in production (one or the other)'], ['complements', 'Made together']] },
        { id: 'goodA', label: 'First good, whose price changes', type: 'text', value: isDemand ? 'pickleball paddles' : 'mugs' },
        { id: 'goodB', label: 'Second good', type: 'text', value: isDemand ? 'pickleballs' : 'vases' },
        { id: 'pA0', label: 'First good: starting price', type: 'number', value: 6, step: 0.5 },
        { id: 'pA1', label: 'First good: new price', type: 'number', value: 8, step: 0.5 },
        { id: 'amt', label: 'Second good: shift amount (quantity units)', type: 'number', value: 30, min: 0 },
        ...lineFields(`${s.Curve} for the first good`, s.line, 'a_'),
        ...lineFields(`${s.Curve} for the second good`, s.line, 'b_'),
      ],
      presets: isDemand
        ? [
          { label: 'Complements', values: { relation: 'complements', goodA: 'pickleball paddles', goodB: 'pickleballs' } },
          { label: 'Substitutes', values: { relation: 'substitutes', goodA: 'oat milk', goodB: 'almond milk' } },
          { label: 'Price rises', values: { pA1: 8 } },
          { label: 'Price falls', values: { pA1: 4 } },
        ]
        : [
          { label: 'Substitutes', values: { relation: 'substitutes', goodA: 'mugs', goodB: 'vases' } },
          { label: 'Made together', values: { relation: 'complements', goodA: 'lumber', goodB: 'wood chips' } },
          { label: 'Price rises', values: { pA1: 8 } },
          { label: 'Price falls', values: { pA1: 4 } },
        ],

      compute(v) {
        const lineA = lineOf(v, 'a_'), lineB = lineOf(v, 'b_');
        const priceMove = direction(v.pA1 - v.pA0);
        // Which relationships move the second curve the same way the first price moved
        const sameWay = isDemand ? v.relation === 'substitutes' : v.relation === 'complements';
        const shift = priceMove * (sameWay ? 1 : -1);
        const newB = shiftLine(lineB, shift * v.amt);
        const refP = (v.b_p1 + v.b_p2) / 2;
        return {
          lineA, lineB, newB, priceMove, shift, refP,
          qA0: qtyOn(lineA, v.pA0), qA1: qtyOn(lineA, v.pA1),
          qB0: isFlat(lineB) ? null : qtyOn(lineB, refP), qB1: isFlat(lineB) ? null : qtyOn(newB, refP),
          noEffect: isFlat(lineB), newOnAxes: inQuadrant(newB),
        };
      },

      panels(v, m) {
        const labelLeft = !isDemand;
        const priceWord = m.priceMove > 0 ? 'rises' : m.priceMove < 0 ? 'falls' : 'stays the same';
        const qtyWord = m.qA1 > m.qA0 + EPS ? 'rises' : m.qA1 < m.qA0 - EPS ? 'falls' : 'stays the same';
        return [
          {
            title: `Market for ${v.goodA}`,
            x: `Quantity of ${v.goodA}`, y: `Price of ${v.goodA}`,
            points: [[v.a_q1, v.a_p1], [v.a_q2, v.a_p2], [m.qA0, v.pA0], [m.qA1, v.pA1]],
            draw(svg, cfg) {
              const first = layer(svg, 1), change = layer(svg, 2);
              drawCurve(first, m.lineA, cfg, s.color, s.sym);
              point(first, m.qA0, v.pA0, cfg, { label: 'A', labelLeft, qLabel: 'Q0', pLabel: 'P0' });
              if (m.priceMove === 0) { panelNote(change, 'The price stays the same', s.newColor); return; }
              point(change, m.qA1, v.pA1, cfg, { label: 'B', labelLeft, qLabel: 'Q1', pLabel: 'P1' });
              alongArrow(change, m.qA0, v.pA0, m.qA1, v.pA1, cfg, s.newColor);
              panelNote(change, `Price ${priceWord}, ${s.qtyName} ${qtyWord}`, s.newColor);
            },
          },
          {
            title: `Market for ${v.goodB}`,
            x: `Quantity of ${v.goodB}`, y: `Price of ${v.goodB}`,
            points: [[v.b_q1, v.b_p1], [v.b_q2, v.b_p2], [v.b_q1 + m.shift * v.amt, v.b_p1], [v.b_q2 + m.shift * v.amt, v.b_p2]],
            draw(svg, cfg) {
              const first = layer(svg, 1), after = layer(svg, 3);
              drawCurve(first, m.lineB, cfg, s.color, `${s.sym}0`);
              if (m.shift === 0 || !v.amt) { panelNote(after, `${s.Curve} stays where it is`, s.newColor); return; }
              curve(after, m.newB, cfg, s.newColor, `${s.sym}1`);
              shiftArrow(after, m.lineB, m.newB, cfg, s.newColor, shiftWord(m.shift), s.arrowAt);
              panelNote(after, `${relationName[v.relation]}: ${s.curveName} ${m.shift > 0 ? 'increases' : 'decreases'}`, s.newColor);
            },
          },
        ];
      },

      summary(m, v) {
        const rows = [['Relationship', relationName[v.relation]]];
        if (v.mode === 'question') return rows;
        const move = m.priceMove > 0 ? 'rises' : m.priceMove < 0 ? 'falls' : 'does not change';
        const result = m.shift > 0 ? 'increases (shift right)' : m.shift < 0 ? 'decreases (shift left)' : 'does not shift';
        rows.push(['Result', `Price of ${v.goodA} ${move}, so ${isDemand ? 'demand for' : 'supply of'} ${v.goodB} ${result}`]);
        if (m.qB0 !== null && m.shift !== 0) rows.push([`${v.goodB} at ${v.pricePrefix}${fmtNum(m.refP)}`, `${fmtNum(m.qB0)} before, ${fmtNum(m.qB1)} after`]);
        return rows;
      },
    };
  }

  // Every test below was worked by hand from the curve equations in its comment.
  const withTests = (def, tests) => GraphTypes.register(Object.assign(def, { tests }));

  // ---- Ch 2: demand ----

  withTests(scheduleType(DEMAND), [
    {
      name: 'rows pair up in order and connect from low price to high price',
      check(m, t) {
        t.near(m.rows.length, 5, 'rows');
        t.near(m.rows[0].p, 10, 'first price typed');
        t.near(m.rows[0].q, 0, 'first quantity typed');
        t.near(m.path[0].p, 2, 'lowest price comes first in the path');
        t.near(m.path[0].q, 8, 'quantity at the lowest price');
        t.ok(m.followsLaw, 'quantity falls as price rises');
      },
    },
    {
      name: 'rows typed out of order still connect in price order, with dollar signs ignored',
      v: { prices: '$4, $10, $6', quantities: '6 0 4' },
      check(m, t) {
        t.near(m.path[0].q, 6, 'at $4');
        t.near(m.path[1].q, 4, 'at $6');
        t.near(m.path[2].q, 0, 'at $10');
        t.ok(m.followsLaw, 'law of demand holds');
      },
    },
    {
      name: 'quantity rising with price is flagged as breaking the law of demand',
      v: { prices: '2, 4', quantities: '1, 3' },
      check(m, t) { t.ok(!m.followsLaw, 'flagged'); },
    },
    {
      name: 'uneven lists and bad entries drop rows without misaligning the others',
      v: { prices: '10, x, 6, 2', quantities: '1, 2, 3' },
      check(m, t) {
        t.near(m.rows.length, 2, 'x row dropped, the unmatched $2 ignored');
        t.near(m.rows[1].p, 6, 'row 3 price');
        t.near(m.rows[1].q, 3, 'row 3 quantity');
        t.near(m.skipped, 1, 'one row skipped');
        t.ok(m.mismatch, 'uneven lists flagged');
      },
    },
    {
      name: 'an empty schedule plots nothing and does not break',
      v: { prices: '', quantities: '' },
      check(m, t) { t.near(m.rows.length, 0, 'rows'); },
    },
    {
      name: 'the same quantity at every price is a vertical curve',
      v: { prices: '8, 4', quantities: '5, 5' },
      check(m, t) { t.ok(m.vertical, 'vertical'); t.ok(m.followsLaw, 'not a violation'); },
    },
    {
      name: 'every quantity at one price is a horizontal curve',
      v: { prices: '6, 6', quantities: '2, 8' },
      check(m, t) {
        t.ok(m.horizontal, 'horizontal');
        t.near(m.path[0].q, 8, 'larger quantity first, so the path keeps running leftward');
      },
    },
  ]);

  // Demand: Q = 100 - 10P
  withTests(moveShiftType(DEMAND), [
    {
      name: 'a price cut moves along the curve; a shift moves the curve at the same price',
      check(m, t) {
        t.near(m.q0, 50, 'at $5');
        t.near(m.q1, 70, 'at $3');
        t.near(m.moveChange, 20, 'change in quantity demanded');
        t.near(m.qShifted, 80, 'at $5 on Q = 130 - 10P');
        t.near(m.shiftChange, 30, 'change in demand equals the shift');
      },
    },
    {
      name: 'a decrease in demand gives less at the same price',
      v: { shiftDir: 'left' },
      check(m, t) { t.near(m.qShifted, 20, 'at $5 on Q = 70 - 10P'); t.near(m.shiftChange, -30, 'change'); },
    },
    {
      name: 'above the highest price the quantity is zero, not negative',
      v: { pNew: 12 },
      check(m, t) { t.near(m.q1, 0, 'at $12'); t.near(m.moveChange, -50, 'change'); },
    },
    {
      name: 'a vertical curve: price moves, quantity demanded does not',
      v: { q1: 50, p1: 10, q2: 50, p2: 0 },
      check(m, t) {
        t.near(m.q0, 50, 'at $5');
        t.near(m.moveChange, 0, 'no change in quantity demanded');
        t.near(m.shiftChange, 30, 'the shift still moves it');
      },
    },
    {
      name: 'a horizontal curve shows no change either way',
      v: { q1: 0, p1: 6, q2: 100, p2: 6 },
      check(m, t) { t.ok(m.flat, 'flat'); t.near(m.moveChange, 0, 'move'); t.near(m.shiftChange, 0, 'shift'); },
    },
    {
      name: 'a shift past the axes leaves nothing demanded',
      v: { shiftDir: 'left', shiftAmt: 200 },
      check(m, t) { t.ok(!m.shiftedOnAxes, 'off the axes'); t.near(m.qShifted, 0, 'quantity'); },
    },
    {
      name: 'no change in price means no movement',
      v: { pNew: 5 },
      check(m, t) { t.near(m.moveChange, 0, 'change'); },
    },
  ]);

  // MB of unit n = 12 - 2n
  withTests(marginalType(DEMAND), [
    {
      name: 'values fall unit by unit and buying stops where marginal benefit equals price',
      check(m, t) {
        t.ok(m.units.map(u => u.value).join() === '10,8,6,4,2', `values ${m.units.map(u => u.value).join()}`);
        t.near(m.count, 3, 'buys 3 at $6');
        t.ok(m.exact, 'the third unit is worth exactly the price');
        t.near(m.total, 24, 'total value 10 + 8 + 6');
        t.near(m.atPrice, 18, 'total paid 3 x $6');
      },
    },
    {
      name: 'between two values, the buyer stops before the unit worth less than the price',
      v: { price: 5 },
      check(m, t) {
        t.near(m.count, 3, 'third is worth $6, fourth $4');
        t.near(m.crossQ, 3.5, 'the curve reaches $5 at 3.5');
        t.ok(!m.exact, 'not exact');
      },
    },
    {
      name: 'a price above every value buys nothing',
      v: { price: 13 },
      check(m, t) { t.near(m.count, 0, 'count'); t.near(m.total, 0, 'value'); },
    },
    {
      name: 'at a zero price the buyer takes every unit worth anything',
      v: { price: 0 },
      check(m, t) { t.near(m.count, 6, 'unit 6 is worth $0'); t.near(m.total, 30, '10 + 8 + 6 + 4 + 2 + 0'); },
    },
    {
      name: 'flat marginal benefit has no stopping point below it and no sale above it',
      v: { perUnit: 0, start: 6, price: 5 },
      check(m, t) { t.ok(m.count === Infinity, 'no stopping point'); t.ok(!m.changesEachUnit, 'not diminishing'); },
    },
    {
      name: 'flat marginal benefit below the price buys nothing',
      v: { perUnit: 0, start: 6, price: 7 },
      check(m, t) { t.near(m.count, 0, 'count'); },
    },
  ]);

  // qA = 10 - P, qB = 12 - 2P, and qC = 8 - P when used
  withTests(marketSumType(DEMAND), [
    {
      name: 'market quantity adds individual quantities at each price',
      check(m, t) {
        t.near(m.reads[0], 6, 'A at $4');
        t.near(m.reads[1], 4, 'B at $4');
        t.near(m.total, 10, 'market at $4');
        t.near(m.marketAt(0), 22, 'market at $0');
      },
    },
    {
      name: 'the market curve bends where the second buyer enters',
      check(m, t) {
        t.near(m.path.length, 3, 'corners');
        t.near(m.path[0][0], 0, 'starts at no quantity');
        t.near(m.path[0][1], 10, 'at the highest price');
        t.near(m.path[1][0], 4, 'only A buys at $6');
        t.near(m.path[1][1], 6, 'B enters at $6');
        t.near(m.path[2][0], 22, 'everyone at $0');
      },
    },
    {
      name: 'a buyer priced out adds nothing, rather than a negative quantity',
      v: { pRead: 8 },
      check(m, t) { t.near(m.reads[1], 0, 'B at $8'); t.near(m.total, 2, 'A alone'); },
    },
    {
      name: 'a third buyer adds a corner and a quantity',
      v: { useC: true },
      check(m, t) {
        t.near(m.total, 14, '6 + 4 + 4 at $4');
        t.near(m.path.length, 4, 'corners');
        t.near(m.path[1][0], 2, 'at $8, A only');
        t.near(m.path[2][0], 6, 'at $6, A 4 and C 2');
        t.near(m.path[3][0], 30, 'at $0, 10 + 12 + 8');
      },
    },
    {
      name: 'above every buyer the market is empty',
      v: { pRead: 12 },
      check(m, t) { t.near(m.total, 0, 'nobody buys'); },
    },
    {
      name: 'a buyer who never buys leaves the market equal to the other one',
      v: { rateB: 0 },
      check(m, t) { t.near(m.total, 6, 'A alone at $4'); t.near(m.marketAt(0), 10, 'A alone at $0'); },
    },
  ]);

  // Demand: Q = 100 - 10P, read at $5
  withTests(demandShiftType(DEMAND), [
    {
      name: 'an increase moves the curve right by the amount',
      check(m, t) {
        t.near(m.qOld, 50, 'before');
        t.near(m.qNew[0], 80, 'after');
        t.near(m.moves[0].dq, 30, 'right');
      },
    },
    {
      name: 'a decrease moves the curve left by the amount',
      v: { dir: 'decrease' },
      check(m, t) { t.near(m.qNew[0], 20, 'after'); t.near(m.moves[0].dq, -30, 'left'); },
    },
    {
      name: 'showing both draws one curve each way',
      v: { dir: 'both' },
      check(m, t) {
        t.near(m.moves.length, 2, 'two curves');
        t.near(m.qNew[0], 80, 'increase');
        t.near(m.qNew[1], 20, 'decrease');
      },
    },
    {
      name: 'a decrease past the axes takes the curve off the graph',
      v: { dir: 'decrease', amt: 150 },
      check(m, t) { t.ok(!m.moves[0].onAxes, 'off the axes'); t.near(m.qNew[0], 0, 'quantity'); },
    },
    {
      name: 'a vertical curve moves with the shift',
      v: { q1: 50, p1: 10, q2: 50, p2: 0 },
      check(m, t) { t.near(m.qOld, 50, 'before'); t.near(m.qNew[0], 80, 'after'); },
    },
    {
      name: 'a horizontal curve is unchanged by a sideways shift',
      v: { q1: 0, p1: 6, q2: 100, p2: 6 },
      check(m, t) { t.ok(m.noEffect, 'flagged'); t.ok(m.qOld === null, 'no single quantity'); },
    },
    {
      name: 'a zero shift leaves the curve where it is',
      v: { amt: 0 },
      check(m, t) { t.near(m.qNew[0], m.qOld, 'same quantity'); },
    },
  ]);

  // Demand for each good: Q = 100 - 10P. First price goes $6 to $8; second curve read at $5.
  withTests(relatedType(DEMAND), [
    {
      name: 'complements: a price rise cuts demand for the other good',
      check(m, t) {
        t.near(m.qA0, 40, 'first good at $6');
        t.near(m.qA1, 20, 'first good at $8');
        t.near(m.shift, -1, 'shifts left');
        t.near(m.qB0, 50, 'second good before');
        t.near(m.qB1, 20, 'second good after');
      },
    },
    {
      name: 'complements: a price fall raises demand for the other good',
      v: { pA1: 4 },
      check(m, t) { t.near(m.shift, 1, 'shifts right'); t.near(m.qB1, 80, 'second good after'); },
    },
    {
      name: 'substitutes: a price rise raises demand for the other good',
      v: { relation: 'substitutes' },
      check(m, t) { t.near(m.shift, 1, 'shifts right'); t.near(m.qB1, 80, 'second good after'); },
    },
    {
      name: 'substitutes: a price fall cuts demand for the other good',
      v: { relation: 'substitutes', pA1: 4 },
      check(m, t) { t.near(m.shift, -1, 'shifts left'); t.near(m.qB1, 20, 'second good after'); },
    },
    {
      name: 'no price change means no shift',
      v: { pA1: 6 },
      check(m, t) { t.near(m.shift, 0, 'no shift'); t.near(m.qB1, m.qB0, 'same quantity'); },
    },
    {
      name: 'a large drop in demand can leave the second market off the axes',
      v: { amt: 200 },
      check(m, t) { t.ok(!m.newOnAxes, 'off the axes'); t.near(m.qB1, 0, 'nothing demanded'); },
    },
  ]);

  // ---- Ch 3: supply ----

  withTests(scheduleType(SUPPLY), [
    {
      name: 'rows pair up and quantity rises with price',
      check(m, t) {
        t.near(m.rows.length, 5, 'rows');
        t.near(m.path[0].p, 2, 'lowest price first');
        t.near(m.path[0].q, 0, 'nothing at $2');
        t.near(m.path[4].q, 8, 'eight at $10');
        t.ok(m.followsLaw, 'law of supply holds');
      },
    },
    {
      name: 'quantity falling as price rises is flagged as breaking the law of supply',
      v: { prices: '2, 4', quantities: '3, 1' },
      check(m, t) { t.ok(!m.followsLaw, 'flagged'); },
    },
    {
      name: 'the same quantity at every price is a vertical curve',
      v: { prices: '2, 8', quantities: '5, 5' },
      check(m, t) { t.ok(m.vertical, 'vertical'); },
    },
    {
      name: 'every quantity at one price is a horizontal curve, running rightward',
      v: { prices: '6, 6', quantities: '8, 2' },
      check(m, t) { t.ok(m.horizontal, 'horizontal'); t.near(m.path[0].q, 2, 'smaller quantity first'); },
    },
  ]);

  // Supply: Q = 10P - 20
  withTests(moveShiftType(SUPPLY), [
    {
      name: 'a price rise moves along the curve; a shift moves the curve at the same price',
      check(m, t) {
        t.near(m.q0, 40, 'at $6');
        t.near(m.q1, 60, 'at $8');
        t.near(m.moveChange, 20, 'change in quantity supplied');
        t.near(m.qShifted, 70, 'at $6 on Q = 10P + 10');
        t.near(m.shiftChange, 30, 'change in supply equals the shift');
      },
    },
    {
      name: 'a decrease in supply gives less at the same price',
      v: { shiftDir: 'left' },
      check(m, t) { t.near(m.qShifted, 10, 'at $6 on Q = 10P - 50'); },
    },
    {
      name: 'below the lowest price the quantity is zero, not negative',
      v: { pNew: 1 },
      check(m, t) { t.near(m.q1, 0, 'at $1'); t.near(m.moveChange, -40, 'change'); },
    },
    {
      name: 'a vertical curve: price moves, quantity supplied does not',
      v: { q1: 50, p1: 2, q2: 50, p2: 10 },
      check(m, t) { t.near(m.moveChange, 0, 'no change'); t.near(m.shiftChange, 30, 'shift'); },
    },
    {
      name: 'a horizontal curve shows no change either way',
      v: { q1: 0, p1: 6, q2: 100, p2: 6 },
      check(m, t) { t.ok(m.flat, 'flat'); t.near(m.shiftChange, 0, 'shift'); },
    },
  ]);

  // MC of unit n = 2 + 2n
  withTests(marginalType(SUPPLY), [
    {
      name: 'costs rise unit by unit and selling stops where marginal cost equals price',
      check(m, t) {
        t.ok(m.units.map(u => u.value).join() === '4,6,8,10,12', `values ${m.units.map(u => u.value).join()}`);
        t.near(m.count, 3, 'sells 3 at $8');
        t.ok(m.exact, 'the third unit costs exactly the price');
        t.near(m.total, 18, 'total cost 4 + 6 + 8');
        t.near(m.atPrice, 24, 'revenue 3 x $8');
      },
    },
    {
      name: 'between two costs, the seller stops before the unit that costs more than the price',
      v: { price: 7 },
      check(m, t) { t.near(m.count, 2, 'second costs $6, third $8'); t.near(m.crossQ, 2.5, 'crossing'); t.ok(!m.exact, 'not exact'); },
    },
    {
      name: 'a price below every cost sells nothing',
      v: { price: 3 },
      check(m, t) { t.near(m.count, 0, 'count'); },
    },
    {
      name: 'flat marginal cost has no stopping point above it and no sale below it',
      v: { perUnit: 0, start: 6, price: 7 },
      check(m, t) { t.ok(m.count === Infinity, 'no stopping point'); },
    },
    {
      name: 'flat marginal cost above the price sells nothing',
      v: { perUnit: 0, start: 6, price: 5 },
      check(m, t) { t.near(m.count, 0, 'count'); },
    },
  ]);

  // qA = P - 2, qB = 2P - 12, and qC = P - 4 when used
  withTests(marketSumType(SUPPLY), [
    {
      name: 'market quantity adds individual quantities at each price',
      check(m, t) {
        t.near(m.reads[0], 6, 'A at $8');
        t.near(m.reads[1], 4, 'B at $8');
        t.near(m.total, 10, 'market at $8');
      },
    },
    {
      name: 'the market curve bends where the second seller enters',
      check(m, t) {
        t.near(m.path.length, 3, 'corners');
        t.near(m.path[0][0], 0, 'starts at no quantity');
        t.near(m.path[0][1], 2, 'at the lowest price');
        t.near(m.path[1][0], 4, 'only A sells at $6');
        t.near(m.path[1][1], 6, 'B enters at $6');
        t.near(m.path[2][1], 10, 'top of the curve is 1.25 x $8');
        t.near(m.path[2][0], 16, 'A 8 and B 8 at $10');
      },
    },
    {
      name: 'a seller priced out adds nothing',
      v: { pRead: 4 },
      check(m, t) { t.near(m.reads[1], 0, 'B at $4'); t.near(m.total, 2, 'A alone'); },
    },
    {
      name: 'a third seller adds a corner and a quantity',
      v: { useC: true },
      check(m, t) {
        t.near(m.total, 14, '6 + 4 + 4 at $8');
        t.near(m.path[1][0], 2, 'at $4, A only');
        t.near(m.path[2][0], 6, 'at $6, A 4 and C 2');
        t.near(m.path[3][0], 22, 'at $10, 8 + 6 + 8');
      },
    },
    {
      name: 'below every seller the market is empty',
      v: { pRead: 1 },
      check(m, t) { t.near(m.total, 0, 'nobody sells'); },
    },
  ]);

  // Supply: Q = 10P - 20, read at $6, so a 30-unit shift moves marginal cost by $3
  withTests(supplyShiftType(SUPPLY), [
    {
      name: 'higher input prices shift supply left and raise marginal cost',
      check(m, t) {
        t.near(m.moves[0].dq, -30, 'left');
        t.near(m.qOld, 40, 'before');
        t.near(m.qNew[0], 10, 'after');
        t.near(m.costChange[0], 3, 'cost at each quantity');
      },
    },
    {
      name: 'lower input prices shift supply right and lower marginal cost',
      v: { cause: 'inputDown' },
      check(m, t) { t.near(m.moves[0].dq, 30, 'right'); t.near(m.qNew[0], 70, 'after'); t.near(m.costChange[0], -3, 'cost'); },
    },
    {
      name: 'better productivity shifts supply right',
      v: { cause: 'techUp' },
      check(m, t) { t.near(m.moves[0].dq, 30, 'right'); t.near(m.qNew[0], 70, 'after'); },
    },
    {
      name: 'worse productivity shifts supply left',
      v: { cause: 'techDown' },
      check(m, t) { t.near(m.moves[0].dq, -30, 'left'); },
    },
    {
      name: 'showing both draws one curve each way',
      v: { cause: 'both' },
      check(m, t) { t.near(m.moves.length, 2, 'two curves'); t.near(m.qNew[0], 70, 'right'); t.near(m.qNew[1], 10, 'left'); },
    },
    {
      name: 'a big decrease starts the curve high on the price axis instead of losing it',
      v: { amt: 200 },
      check(m, t) { t.ok(m.moves[0].onAxes, 'still on the graph'); t.near(m.moves[0].line.evalAt(0), 22, 'starts at $22'); t.near(m.qNew[0], 0, 'none at $6'); },
    },
    {
      name: 'a vertical curve moves with the shift and has no cost to report',
      v: { q1: 50, p1: 2, q2: 50, p2: 10 },
      check(m, t) { t.near(m.qNew[0], 20, 'after'); t.ok(m.costChange[0] === null, 'no cost change'); },
    },
    {
      name: 'a horizontal curve is unchanged by a sideways shift',
      v: { q1: 0, p1: 6, q2: 100, p2: 6 },
      check(m, t) { t.ok(m.noEffect, 'flagged'); },
    },
  ]);

  // Supply for each good: Q = 10P - 20. First price goes $6 to $8; second curve read at $6.
  withTests(relatedType(SUPPLY), [
    {
      name: 'substitutes in production: a price rise pulls output away from the other good',
      check(m, t) {
        t.near(m.qA0, 40, 'first good at $6');
        t.near(m.qA1, 60, 'first good at $8');
        t.near(m.shift, -1, 'shifts left');
        t.near(m.qB0, 40, 'second good before');
        t.near(m.qB1, 10, 'second good after');
      },
    },
    {
      name: 'substitutes in production: a price fall frees output for the other good',
      v: { pA1: 4 },
      check(m, t) { t.near(m.shift, 1, 'shifts right'); t.near(m.qB1, 70, 'second good after'); },
    },
    {
      name: 'made together: a price rise brings more of the other good',
      v: { relation: 'complements' },
      check(m, t) { t.near(m.shift, 1, 'shifts right'); t.near(m.qB1, 70, 'second good after'); },
    },
    {
      name: 'made together: a price fall brings less of the other good',
      v: { relation: 'complements', pA1: 4 },
      check(m, t) { t.near(m.shift, -1, 'shifts left'); t.near(m.qB1, 10, 'second good after'); },
    },
    {
      name: 'no price change means no shift',
      v: { pA1: 6 },
      check(m, t) { t.near(m.shift, 0, 'no shift'); },
    },
  ]);
})();
