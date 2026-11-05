// Ch 15 and the supplement: cost curves, the competitive firm's five short-run cases, entry and exit.

// Shared by the firm-theory files: costs-competition.js, market-power.js, price-discrimination.js.
const FirmKit = (() => {
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

  // ---- Economics (pure) ----

  // TC(q) = FC + a*q - b*q^2 + c*q^3, with a, b, c set from FC and the minimum of AC, as the
  // original cost curves did. MC then crosses AC at AC's minimum and AVC at AVC's minimum. AVC
  // bottoms out at half of AC's minimum quantity, and MC at a third of it.
  function cubicCosts(fixedCost, acMinQ, acMinP) {
    const Q = acMinQ > 0 ? acMinQ : 1, P = acMinP > 0 ? acMinP : 1;
    // Below this range AC loses its U shape. Above it MC dips below zero.
    const fc = clamp(fixedCost, 0.05 * P * Q, 0.75 * P * Q);
    const b = fc / (Q * Q), c = fc / (Q * Q * Q), a = P - fc / Q;
    const mc = q => a - 2 * b * q + 3 * c * q * q;
    const avc = q => a - b * q + c * q * q;
    const afc = q => fc / q;
    const ac = q => afc(q) + avc(q);
    return {
      fc, a, b, c, mc, avc, afc, ac,
      tc: q => fc + q * avc(q),
      acMinQ: Q, acMinP: P,
      avcMinQ: Q / 2, avcMinP: avc(Q / 2),
      mcMinQ: Q / 3, mcMinP: mc(Q / 3),
      // Where MC = p on MC's rising stretch; null when p is below all of MC
      qAtMC(p) {
        const disc = 4 * b * b - 12 * c * (a - p);
        return disc < 0 ? null : (2 * b + Math.sqrt(disc)) / (6 * c);
      },
      note: fc === fixedCost && Q === acMinQ && P === acMinP ? ''
        : `Inputs adjusted to keep AC U-shaped and MC positive: FC = ${fmtNum(fc)}, minimum AC ${fmtNum(P)} at Q = ${fmtNum(Q)}`,
    };
  }

  const FIRM_CASES = {
    profit: { label: 'Positive profit', why: 'P is above AC at Q*' },
    breakeven: { label: 'Breakeven', why: 'P equals minimum AC' },
    loss: { label: 'Negative profit, stay open', why: 'P is between AVC and AC at Q*' },
    'shutdown-point': { label: 'Shutdown point', why: 'P equals minimum AVC' },
    shutdown: { label: 'Shutdown', why: 'P is below minimum AVC, so the firm produces nothing' },
  };

  // A price-taker's choice. Below minimum AVC it produces nothing and loses its fixed cost.
  function priceTaker(costs, price) {
    const tol = 1e-6 * Math.max(1, costs.acMinP);
    let id = 'shutdown';
    if (Math.abs(price - costs.acMinP) <= tol) id = 'breakeven';
    else if (Math.abs(price - costs.avcMinP) <= tol) id = 'shutdown-point';
    else if (price > costs.acMinP) id = 'profit';
    else if (price > costs.avcMinP) id = 'loss';
    const q = id === 'shutdown' ? 0
      : id === 'breakeven' ? costs.acMinQ
      : id === 'shutdown-point' ? costs.avcMinQ
      : costs.qAtMC(price);
    const out = { id, ...FIRM_CASES[id], price, q };
    if (q > 0) {
      out.ac = costs.ac(q);
      out.avc = costs.avc(q);
      out.profit = (price - out.ac) * q;
    } else {
      out.profit = -costs.fc;
    }
    return out;
  }

  // A firm facing demand P = A - B*q: MR = MC on MC's rising stretch, then the shutdown check.
  function priceSetter(costs, A, B) {
    const { a, b, c } = costs;
    const qa = 3 * c, qb = 2 * B - 2 * b, qc = a - A;
    const disc = qb * qb - 4 * qa * qc;
    const q = disc >= 0 ? (-qb + Math.sqrt(disc)) / (2 * qa) : 0;
    const shutdown = { q: 0, p: A, profit: -costs.fc, shutdown: true };
    if (!(q > 0)) return shutdown;
    const p = A - B * q, avc = costs.avc(q), ac = costs.ac(q);
    if (p < avc) return shutdown;
    return { q, p, ac, avc, mc: costs.mc(q), mr: A - 2 * B * q, profit: (p - ac) * q, shutdown: false };
  }

  // Linear market: demand P = A - B*q, marginal cost MC = c + d*q. Competition sets P = MC, and a
  // single seller sets MR = MC. Surplus areas are worked out for both.
  function linearMarket(A, slopeD, c0, slopeS) {
    const B = Math.abs(slopeD), d = Math.abs(slopeS), c = Math.max(0, c0);
    const demand = lineFromPoints(0, A, 1, A - B);
    const mr = lineFromPoints(0, A, 1, A - 2 * B);
    const mc = lineFromPoints(0, c, 1, c + d);
    const base = { A, B, c, d, demand, mr, mc, served: false };
    if (!(A > c) || B + d === 0) return base;
    const qc = (A - c) / (B + d), pc = A - B * qc;
    const qm = (A - c) / (2 * B + d), pm = A - B * qm, mcAtQm = c + d * qm;
    const polys = {
      csComp: [[0, A], [qc, pc], [0, pc]],
      psComp: [[0, pc], [qc, pc], [0, c]],
      csMono: [[0, A], [qm, pm], [0, pm]],
      psMono: [[0, pm], [qm, pm], [qm, mcAtQm], [0, c]],
      transfer: [[0, pm], [qm, pm], [qm, pc], [0, pc]],
      psKept: [[0, pc], [qm, pc], [qm, mcAtQm], [0, c]],
      dwl: [[qm, pm], [qc, pc], [qm, mcAtQm]],
      all: [[0, A], [qc, pc], [0, c]],
    };
    const areas = {};
    Object.keys(polys).forEach(k => { areas[k] = polyArea(polys[k]); });
    return { ...base, served: true, qc, pc, qm, pm, mcAtQm, polys, areas };
  }

  // Where the names of a linear market's areas go, clear of the MR line that cuts through them
  function marketSpots(m) {
    const { A, B, c, d, pm, pc, qm, qc } = m;
    const pCS = pm + 0.2 * (A - pm), pMid = (pm + pc) / 2, qLeft = 0.35 * qm;
    return {
      cs: [0.75 * (A - pCS) / (B || 1), pCS],
      transfer: [(A - pMid) / (4 * (B || 1)), pMid],
      psKept: [qLeft, (pc + c + d * qLeft) / 2],
      psMono: [qLeft, (pm + c + d * qLeft) / 2],
      dwl: [qm + 0.22 * (qc - qm), pc + 0.35 * (pm - pc)],
    };
  }

  const marketFields = (A = 14, B = 0.1, c = 2, d = 0.1) => [
    { type: 'header', label: 'Demand: P = top - slope x Q' },
    { id: 'demandTop', label: 'Price at zero quantity', type: 'number', value: A, step: 1 },
    { id: 'demandSlope', label: 'Demand slope', type: 'number', value: B, step: 0.01 },
    { type: 'header', label: 'Marginal cost: MC = start + slope x Q' },
    { id: 'mcStart', label: 'MC at zero quantity', type: 'number', value: c, step: 0.5 },
    { id: 'mcSlope', label: 'MC slope', type: 'number', value: d, step: 0.01 },
  ];

  const costFields = (fc = 360, q = 30, p = 25) => [
    { id: 'fixedCost', label: 'Fixed cost (FC)', type: 'number', value: fc, step: 10 },
    { id: 'acMinQ', label: 'AC minimum (quantity)', type: 'number', value: q },
    { id: 'acMinP', label: 'AC minimum (price)', type: 'number', value: p, step: 0.5 },
  ];

  const finiteMax = (...xs) => Math.max(...xs.filter(Number.isFinite));

  // ---- Drawing ----

  const shortNum = (n, digits) => (Math.abs(n - Math.round(n)) < 0.01 ? String(Math.round(n)) : n.toFixed(digits));

  // Axis tags remember where they went in cfg, which is per panel, so nearby values don't overprint
  const tagsOf = cfg => cfg.firmTags || (cfg.firmTags = { q: [], p: [] });

  function axisP(svg, p, cfg, pLabel, color = C.ink) {
    if (!(p > cfg.priceMin && p < cfg.priceMax)) return;
    const prefix = cfg.yTickPrefix !== undefined ? cfg.yTickPrefix : (cfg.pricePrefix || '');
    const text = cfg.symbolic ? pLabel : cfg.showInterceptLabels === false ? null : prefix + shortNum(p, 2);
    if (!text) return;
    const tags = tagsOf(cfg).p, yTrue = plotY(p, cfg), x0 = plotX(cfg.qtyMin, cfg);
    if (tags.some(t => Math.abs(t.yTrue - yTrue) < 1)) return;
    const free = y => !tags.some(t => Math.abs(t.y - y) < 13);
    const y = [0, -13, 13, -26, 26].map(off => yTrue + off).find(free);
    if (y === undefined) return;
    tags.push({ yTrue, y });
    el('line', { x1: x0 - 5, y1: yTrue, x2: x0, y2: yTrue, stroke: color, 'stroke-width': 1.5 }, svg);
    if (!cfg.symbolic) {
      // Cover any axis tick label this one would overprint
      tickValues(cfg.priceMin, cfg.priceMax, cfg.priceStep).slice(1).forEach(t => {
        const ty = plotY(t, cfg);
        if (Math.abs(ty - y) < 13) el('rect', { x: x0 - 52, y: ty - 8, width: 42, height: 15, fill: 'white' }, svg);
      });
    }
    el('text', { x: x0 - 10, y: y + 4, 'text-anchor': 'end', 'font-size': cfg.symbolic ? 13 : 11, 'font-weight': 'bold', fill: color }, svg).textContent = text;
  }

  function axisQ(svg, q, cfg, qLabel, color = C.ink) {
    if (!(q > cfg.qtyMin && q < cfg.qtyMax)) return;
    const text = cfg.symbolic ? qLabel : cfg.showInterceptLabels === false ? null : shortNum(q, 1);
    if (!text) return;
    const tags = tagsOf(cfg).q, x = plotX(q, cfg), y0 = plotY(cfg.priceMin, cfg);
    if (tags.some(t => Math.abs(t.x - x) < 1)) return;
    const w = text.length * (cfg.symbolic ? 9 : 7) + 6;
    const row = [0, 1].find(r => !tags.some(t => t.row === r && Math.abs(t.x - x) < (t.w + w) / 2));
    if (row === undefined) return;
    tags.push({ x, w, row });
    el('line', { x1: x, y1: y0, x2: x, y2: y0 + 5, stroke: color, 'stroke-width': 1.5 }, svg);
    if (!cfg.symbolic && row === 0) {
      tickValues(cfg.qtyMin, cfg.qtyMax, cfg.qtyStep).slice(1).forEach(t => {
        const tx = plotX(t, cfg);
        if (Math.abs(tx - x) < w / 2 + 14) el('rect', { x: tx - 16, y: y0 + 9, width: 32, height: 14, fill: 'white' }, svg);
      });
    }
    el('text', { x, y: y0 + 20 + row * 14, 'text-anchor': 'middle', 'font-size': cfg.symbolic ? 13 : 11, 'font-weight': 'bold', fill: color }, svg).textContent = text;
  }

  // Dot with dashed guides and axis tags: values on a numeric graph, qLabel and pLabel on a conceptual one
  function pin(svg, q, p, cfg, opts = {}) {
    const { label, qLabel, pLabel, color = C.ink, guideQ = true, guideP = true, dot = true, dx = 8, dy = -12, anchor = 'start' } = opts;
    const x = plotX(q, cfg), y = plotY(p, cfg);
    const guide = (x2, y2) => el('line', { x1: x, y1: y, x2, y2, stroke: C.guide, 'stroke-width': 1, 'stroke-dasharray': '5,4' }, svg);
    if (guideQ) { guide(x, plotY(cfg.priceMin, cfg)); axisQ(svg, q, cfg, qLabel, color); }
    if (guideP) { guide(plotX(cfg.qtyMin, cfg), y); axisP(svg, p, cfg, pLabel, color); }
    if (dot) el('circle', { cx: x, cy: y, r: 5.5, fill: color, stroke: 'white', 'stroke-width': 2 }, svg);
    if (label) textBg(svg, x + dx, y + dy, label, { 'font-size': 15, 'font-weight': 'bold', fill: color, 'text-anchor': anchor });
  }

  // Text at a point on the graph
  function tag(svg, q, p, cfg, text, opts = {}) {
    const { color = C.ink, dx = 0, dy = 0, anchor = 'start', size = 13, keepIn = false, weight = 'bold' } = opts;
    let x = plotX(q, cfg) + dx;
    const y = plotY(p, cfg) + dy;
    if (keepIn && anchor === 'middle') {
      const half = Math.max(...String(text).split('\n').map(l => l.length)) * size * 0.3;
      x = clamp(x, plotX(cfg.qtyMin, cfg) + half + 4, plotX(cfg.qtyMax, cfg) - half - 4);
    }
    return textBg(svg, x, y, text, { 'font-size': size, 'font-weight': weight, fill: color, 'text-anchor': anchor });
  }

  // Horizontal line with its name above one end and a tag on the price axis
  function priceLine(svg, p, cfg, color, label, opts = {}) {
    const { side = 'left', dashed = false, pLabel, width = 2.5, below = false } = opts;
    const y = plotY(p, cfg), x0 = plotX(cfg.qtyMin, cfg), x1 = plotX(cfg.qtyMax, cfg);
    const attrs = { x1: x0, y1: y, x2: x1, y2: y, stroke: color, 'stroke-width': width };
    if (dashed) attrs['stroke-dasharray'] = '10,5';
    el('line', attrs, svg);
    axisP(svg, p, cfg, pLabel, color);
    if (label) {
      textBg(svg, side === 'left' ? x0 + 10 : x1 - 6, y + (below ? 17 : -7), label, {
        'font-size': 13, 'font-weight': 'bold', fill: color, 'text-anchor': side === 'left' ? 'start' : 'end',
      });
    }
  }

  function arrow(svg, q1, p1, q2, p2, cfg, color = C.ink, width = 2) {
    const x1 = plotX(q1, cfg), y1 = plotY(p1, cfg), x2 = plotX(q2, cfg), y2 = plotY(p2, cfg);
    const angle = Math.atan2(y2 - y1, x2 - x1), head = 9;
    el('line', { x1, y1, x2, y2, stroke: color, 'stroke-width': width }, svg);
    [-0.45, 0.45].forEach(turn => {
      el('line', { x1: x2, y1: y2, x2: x2 - head * Math.cos(angle + turn), y2: y2 - head * Math.sin(angle + turn), stroke: color, 'stroke-width': width }, svg);
    });
  }

  // A cost curve from near zero quantity to qEnd, or to the edge of the plot. A curve that runs out
  // the top is named just inside the plot, so it clears anything above the panel. Names at the right
  // end move apart when curves finish close together.
  function costLine(svg, fn, cfg, color, label, qEnd) {
    const start = cfg.qtyMax / 300, end = qEnd === undefined ? cfg.qtyMax : qEnd;
    drawCostCurve(svg, fn, cfg, color, undefined, [start, end]);
    if (!label) return;
    let q = end;
    for (let i = 300; i >= 0; i--) {
      q = start + (end - start) * i / 300;
      if (fn(q) <= cfg.priceMax && fn(q) >= cfg.priceMin) break;
    }
    const atTop = q < end - 1e-9, tags = tagsOf(cfg);
    const x = plotX(q, cfg) + (atTop ? -14 : 5);
    let y = plotY(fn(q), cfg) + (atTop ? 14 : 4);
    tags.ends = tags.ends || [];
    for (let tries = 0; tries < 4; tries++) {
      const clash = tags.ends.find(t => Math.abs(t.x - x) < 45 && Math.abs(t.y - y) < 14);
      if (!clash) break;
      y = clash.y + (y >= clash.y ? 15 : -15);
    }
    tags.ends.push({ x, y });
    textBg(svg, x, y, label, { 'font-size': 13, 'font-weight': 'bold', fill: color, 'text-anchor': atTop ? 'end' : 'start' });
  }

  function rectangle(q, p1, p2) {
    const hi = Math.max(p1, p2), lo = Math.min(p1, p2);
    return [[0, hi], [q, hi], [q, lo], [0, lo]];
  }

  // A shaded rectangle with its name inside, or just above it when it is too thin to hold one
  function shadeRect(svg, poly, cfg, kind, text, along = 0.3) {
    shade(svg, poly, cfg, kind, '');
    const hi = poly[0][1], lo = poly[2][1], q = poly[1][0], color = REGIONS[kind].color;
    const tall = plotY(lo, cfg) - plotY(hi, cfg) >= 20;
    if (tall && plotX(q, cfg) - plotX(0, cfg) < text.length * 7.5) {
      tag(svg, q, (hi + lo) / 2, cfg, text, { color, dx: 6, dy: 4, size: 12 });
      return;
    }
    tag(svg, q * along, tall ? (hi + lo) / 2 : hi, cfg, text, { color, anchor: 'middle', dy: tall ? 4 : -6, size: 12, keepIn: true });
  }

  // A verdict across the top of the panel, inside a layer so Question mode can leave it out
  function headline(svg, text, y = 26, size = 14) {
    el('text', { x: (PAD.left + W - PAD.right) / 2, y, 'text-anchor': 'middle', 'font-size': size, 'font-weight': 'bold', fill: C.ink }, svg).textContent = text;
  }

  // A sloped line's name beside it, near the end that leaves the plot. Falling lines are named to
  // their upper right, and rising lines to their upper left.
  function nameLine(svg, line, cfg, text, color, where = 0.86) {
    if (line.vertical) {
      tag(svg, line.q, cfg.priceMax, cfg, text, { color, dx: 6, dy: 16 });
      return;
    }
    if (Math.abs(line.slope) < 1e-9) {
      tag(svg, cfg.qtyMax, line.evalAt(0), cfg, text, { color, anchor: 'end', dx: -6, dy: -7 });
      return;
    }
    const falling = line.slope < 0;
    const atEdge = falling ? line.qAt(cfg.priceMin) : line.qAt(cfg.priceMax);
    const qEnd = Math.min(cfg.qtyMax, Number.isFinite(atEdge) ? atEdge : cfg.qtyMax);
    const q = where * qEnd;
    tag(svg, q, line.evalAt(q), cfg, text, { color, anchor: falling ? 'start' : 'end', dx: falling ? 6 : -6, dy: -6 });
  }

  // Which end of a horizontal line has room for its name: curves listed in fns must miss the name's box
  function freeSide(cfg, price, text, fns, size = 13) {
    const w = text.length * size * 0.62 + 10, above = (size + 4) / (H - PAD.top - PAD.bottom) * (cfg.priceMax - cfg.priceMin);
    const toQ = px => unplotX(px, cfg);
    const clear = (x1, x2) => fns.every(fn => {
      for (let i = 0; i <= 12; i++) {
        const p = fn(toQ(x1 + (x2 - x1) * i / 12));
        if (p >= price - above * 0.2 && p <= price + above * 1.1) return false;
      }
      return true;
    });
    const x0 = plotX(cfg.qtyMin, cfg), x1 = plotX(cfg.qtyMax, cfg);
    if (clear(x0 + 10, x0 + 10 + w)) return 'left';
    return clear(x1 - 6 - w, x1 - 6) ? 'right' : 'left';
  }

  // An area's name in its region's color; the neutral region's own color is too pale for text
  function areaName(svg, spot, cfg, kind, text) {
    tag(svg, spot[0], spot[1], cfg, text, { color: kind === 'neutral' ? C.policy : REGIONS[kind].color, anchor: 'middle', dy: 4, size: 12, keepIn: true });
  }

  return {
    clamp, cubicCosts, priceTaker, priceSetter, linearMarket, marketSpots, areaName, marketFields, costFields, finiteMax,
    pin, tag, nameLine, priceLine, freeSide, arrow, costLine, rectangle, shadeRect, headline,
  };
})();

(() => {
  const { cubicCosts, priceTaker, priceSetter, costFields, finiteMax, pin, tag, nameLine, priceLine, freeSide, arrow, costLine, rectangle, shadeRect, headline } = FirmKit;
  const money = (v, n) => `${v.pricePrefix}${fmtNum(n)}`;
  const signedMoney = (v, n) => `${n < 0 ? '-' : ''}${v.pricePrefix}${fmtNum(Math.abs(n))}`;

  // The price line's name goes on whichever end the cost curves leave free
  const lineSide = (costs, price, cfg, text) => freeSide(cfg, price, text, [costs.mc, costs.ac, costs.avc]);

  // Dots at the firm's choice: the price, and AC and AVC at that quantity
  function markChoice(svg, firm, cfg, opts = {}) {
    if (firm.q > 0) {
      pin(svg, firm.q, firm.price, cfg, { guideP: false, qLabel: opts.qLabel || 'Q*' });
      pin(svg, firm.q, firm.ac, cfg, { guideQ: false, pLabel: 'AC*' });
      if (opts.avc !== false) pin(svg, firm.q, firm.avc, cfg, { guideQ: false, pLabel: 'AVC*' });
    } else {
      pin(svg, 0, firm.price, cfg, { guideQ: false, guideP: false });
      tag(svg, 0, firm.price, cfg, 'Q* at zero', { dx: 10, dy: 18 });
    }
  }

  // ---- Average cost as average fixed cost plus average variable cost ----

  GraphTypes.register({
    id: 'ac-components',
    label: 'AC = AFC + AVC',
    group: 'Ch 15 Costs',
    usesLabels: false,
    steps: ['AFC and AVC', 'Add them: AC = AFC + AVC', 'Why AC is U-shaped'],
    fields: [
      ...costFields(),
      { id: 'probeQ', label: 'Quantity to add up at', type: 'number', value: 15 },
      { id: 'showMC', label: 'Show MC', type: 'checkbox', value: false },
    ],

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const q = v.probeQ > 0 ? v.probeQ : costs.avcMinQ;
      const afcSlope = -costs.fc / (q * q), avcSlope = -costs.b + 2 * costs.c * q;
      const qHi = 1.7 * costs.acMinQ;
      return {
        costs, qHi,
        pTop: finiteMax(costs.ac(costs.acMinQ / 3), costs.ac(Math.max(q, qHi)), costs.ac(q)),
        probe: { q, afc: costs.afc(q), avc: costs.avc(q), ac: costs.ac(q) },
        afcSlope, avcSlope, acFalling: afcSlope + avcSlope < -1e-9,
      };
    },

    panels(v, m) {
      const { costs, probe } = m, Q = costs.acMinQ;
      return [{
        x: 'Quantity',
        y: 'Cost per unit',
        points: [[Math.max(m.qHi, probe.q * 1.1), m.pTop]],
        draw(svg, cfg) {
          const parts = layer(svg, 1), total = layer(svg, 2), why = layer(svg, 3);
          costLine(parts, costs.afc, cfg, C.policy, 'AFC');
          costLine(parts, costs.avc, cfg, C.tax, 'AVC');
          pin(parts, probe.q, probe.avc, cfg, { guideP: false, qLabel: 'Q1' });
          pin(parts, probe.q, probe.afc, cfg, { guideQ: false, guideP: false });

          costLine(total, costs.ac, cfg, C.demand, 'AC');
          if (v.showMC) costLine(total, costs.mc, cfg, C.shiftSupply, 'MC');
          pin(total, probe.q, probe.ac, cfg, { guideP: false, guideQ: true, qLabel: 'Q1' });
          const amount = n => (cfg.symbolic ? '' : ` = ${money(v, n)}`);
          drawBracket(total, probe.q, probe.ac, probe.avc, '', cfg, C.policy, 'right');
          const room = 1.35 * probe.q;
          tag(total, probe.q, (costs.afc(room) + costs.ac(room)) / 2, cfg, `AFC${amount(probe.afc)}`, { color: C.policy, size: 12, dx: 14 });
          drawBracket(total, probe.q, probe.avc, 0, `AVC${amount(probe.avc)}`, cfg, C.tax, 'right');

          // The left of the U is where spreading FC wins; the right is where rising AVC wins
          const leftQ = 0.55 * Q, rightQ = 1.45 * Q, topP = cfg.priceMax;
          tag(why, 0.72 * Q, 0.9 * topP, cfg, 'Spreading fixed costs\npulls AC down', { color: C.policy, size: 12 });
          arrow(why, 0.85 * Q, 0.8 * topP, leftQ + 0.04 * Q, costs.ac(leftQ) + 0.03 * topP, cfg, C.policy);
          tag(why, cfg.qtyMax, 0.9 * topP, cfg, 'Rising variable costs\npush AC up', { color: C.tax, size: 12, anchor: 'end', dx: -4 });
          arrow(why, 1.62 * Q, 0.8 * topP, rightQ, costs.ac(rightQ) + 0.03 * topP, cfg, C.tax);
          pin(why, Q, costs.acMinP, cfg, { qLabel: 'Qmin', pLabel: 'ACmin' });
        },
      }];
    },

    summary(m, v) {
      const { probe, costs } = m;
      const rows = [
        [`At Q = ${fmtNum(probe.q)}`, `AFC ${money(v, probe.afc)} + AVC ${money(v, probe.avc)} = AC ${money(v, probe.ac)}`],
        ['AC there is', m.acFalling ? 'falling: spreading FC wins' : 'not falling: rising AVC wins'],
        ['AC minimum', `${money(v, costs.acMinP)} at Q = ${fmtNum(costs.acMinQ)}`],
      ];
      return costs.note ? [...rows, ['Note', costs.note]] : rows;
    },

    tests: [
      {
        name: 'AC adds up on the falling side: FC 360, a = 13, b = 0.4, c = 1/75, at Q = 15',
        check(m, t) {
          t.near(m.probe.afc, 24, 'AFC = 360/15');
          t.near(m.probe.avc, 10, 'AVC = 13 - 6 + 3');
          t.near(m.probe.ac, 34, 'AC = 24 + 10');
          t.ok(m.acFalling, 'AC falls here');
          t.near(m.afcSlope, -1.6, 'AFC slope = -360/225');
          t.near(m.avcSlope, 0, 'AVC slope is zero at its minimum');
        },
      },
      {
        name: 'on the rising side AVC outruns the spreading of FC: Q = 45',
        v: { probeQ: 45 },
        check(m, t) {
          t.near(m.probe.afc, 8, 'AFC = 360/45');
          t.near(m.probe.avc, 22, 'AVC = 13 - 18 + 27');
          t.near(m.probe.ac, 30, 'AC = 8 + 22');
          t.ok(!m.acFalling, 'AC rises here');
        },
      },
      {
        name: 'at minimum AC the two pulls cancel exactly: Q = 30',
        v: { probeQ: 30, showMC: true },
        check(m, t) {
          t.near(m.probe.ac, 25, 'AC minimum');
          t.near(m.afcSlope, -0.4, 'AFC slope = -360/900');
          t.near(m.avcSlope, 0.4, 'AVC slope = -0.4 + 2(30)/75');
          t.near(m.costs.mc(30), 25, 'MC = AC at the minimum');
        },
      },
      {
        name: 'zero fixed cost cannot make a U, so it is raised and reported, and a zero probe falls back',
        v: { fixedCost: 0, probeQ: 0 },
        check(m, t) {
          t.near(m.costs.fc, 37.5, 'FC floor = 5% of 25 x 30');
          t.ok(m.costs.note.length > 0, 'the change is reported');
          t.near(m.probe.q, 15, 'probe falls back to the AVC minimum');
          t.near(m.costs.ac(30), 25, 'AC minimum still as asked');
        },
      },
    ],
  });

  // ---- The competitive firm's five short-run cases ----

  // Prices for the presets, worked out from whatever costs are on the form. As the original presets
  // did, prefer a Q* where the price comes out a whole number.
  function casePrice(kind, costs) {
    const Q = costs.acMinQ;
    const whole = (lo, hi, id) => {
      const found = [];
      for (let q = Math.ceil(lo); q <= Math.floor(hi); q++) {
        const p = costs.mc(q);
        if (Math.abs(p - Math.round(p)) <= 0.03 && priceTaker(costs, Math.round(p)).id === id) found.push(Math.round(p));
      }
      return found;
    };
    const profits = whole(1.05 * Q, 1.6 * Q, 'profit'), losses = whole(0.6 * Q, 0.95 * Q, 'loss');
    switch (kind) {
      case 'profit': return profits.length ? profits[0] : fmtNum(costs.mc(1.25 * Q));
      case 'profit-large': return profits.length ? profits[profits.length - 1] : fmtNum(costs.mc(1.5 * Q));
      case 'breakeven': return costs.acMinP;
      case 'loss': return losses.length ? losses[losses.length - 1] : fmtNum(costs.mc(0.85 * Q));
      case 'loss-large': return losses.length ? losses[0] : fmtNum(costs.mc(0.65 * Q));
      case 'shutdown-point': return costs.avcMinP;
      default: return Math.floor(0.7 * costs.avcMinP) || fmtNum(0.7 * costs.avcMinP);
    }
  }

  const FIVE_CASES_ID = 'firm-cases';

  function formCosts() {
    const read = (id, fallback) => {
      const input = typeof document !== 'undefined' && document.getElementById(`${FIVE_CASES_ID}__${id}`);
      return input ? parseFloat(input.value) || 0 : fallback;
    };
    return cubicCosts(read('fixedCost', 360), read('acMinQ', 30), read('acMinP', 25));
  }

  // Worked out on each click, so a preset suits the cost inputs on the form
  const casePreset = (label, kind) => ({
    label,
    get values() { return { price: casePrice(kind, formCosts()) }; },
  });

  GraphTypes.register({
    id: FIVE_CASES_ID,
    label: 'Cost Curves: Five Firm Cases',
    group: 'Ch 15 Competitive firm',
    replaces: 'cost-curves',
    usesLabels: false,
    steps: ['Cost curves', 'Price line and Q*', 'Profit or loss'],
    questionStep: 2,
    fields: [
      ...costFields(),
      { id: 'price', label: 'MR / Price (horizontal line)', type: 'number', value: 25, step: 0.5 },
      { id: 'showRect', label: 'Show profit/loss rectangle', type: 'checkbox', value: true },
    ],
    presets: [
      casePreset('Positive profit', 'profit'),
      casePreset('Larger profit', 'profit-large'),
      casePreset('Breakeven', 'breakeven'),
      casePreset('Loss, stay open', 'loss'),
      casePreset('Larger loss, stay open', 'loss-large'),
      casePreset('Shutdown point', 'shutdown-point'),
      casePreset('Shutdown', 'shutdown'),
    ],

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const firm = priceTaker(costs, v.price);
      const rect = firm.q > 0 && Math.abs(firm.price - firm.ac) > 1e-6 ? rectangle(firm.q, firm.price, firm.ac) : null;
      const rectArea = rect ? polyArea(rect) : 0;
      return {
        costs, firm, rect, rectArea,
        qHi: Math.max(1.6 * costs.acMinQ, 1.2 * firm.q),
        pTop: finiteMax(1.12 * v.price, costs.mc(1.3 * costs.acMinQ), firm.ac),
      };
    },

    panels(v, m) {
      const { costs, firm } = m;
      const student = v.mode === 'question';
      const ink = color => (student ? C.ink : color);
      return [{
        x: 'Quantity',
        y: 'Cost / Revenue ($)',
        points: [[m.qHi, m.pTop]],
        draw(svg, cfg) {
          if (m.rect && v.showRect) {
            shadeRect(layer(svg, 3), m.rect, cfg, firm.profit > 0 ? 'profit' : 'loss', firm.profit > 0 ? 'Profit' : 'Loss');
          }
          const curves = layer(svg, 1), choice = layer(svg, 2), verdict = layer(svg, 3);
          costLine(curves, costs.mc, cfg, ink(C.shiftSupply), 'MC');
          costLine(curves, costs.ac, cfg, ink(C.demand), 'AC');
          costLine(curves, costs.avc, cfg, ink(C.tax), 'AVC');
          pin(curves, costs.acMinQ, costs.acMinP, cfg, { qLabel: 'Qbe', pLabel: 'Pbe' });
          pin(curves, costs.avcMinQ, costs.avcMinP, cfg, { qLabel: 'Qsd', pLabel: 'Psd' });

          const lineName = student ? 'MR' : 'D = P = AR = MR';
          priceLine(choice, firm.price, cfg, C.ink, lineName, { side: lineSide(costs, firm.price, cfg, lineName), pLabel: 'P' });
          markChoice(choice, firm, cfg);

          headline(verdict, `${firm.label}: ${firm.why}`);
          if (!cfg.symbolic) {
            const detail = {
              profit: `Profit = ${money(v, firm.profit)}`,
              breakeven: `Profit = ${money(v, 0)}`,
              loss: `Loss = ${money(v, -firm.profit)}, less than the ${money(v, costs.fc)} fixed cost lost by shutting down`,
              'shutdown-point': `Loss = ${money(v, costs.fc)} whether it stays open or shuts down`,
              shutdown: `Loss = fixed cost = ${money(v, costs.fc)}`,
            }[firm.id];
            headline(verdict, detail, 44, 12);
          }
        },
      }];
    },

    summary(m, v) {
      const { costs, firm } = m;
      const rows = [
        ['Case', firm.label],
        ['Q*', fmtNum(firm.q)],
        ['P', money(v, firm.price)],
      ];
      if (firm.q > 0) rows.push(['AC at Q*', money(v, firm.ac)], ['AVC at Q*', money(v, firm.avc)]);
      rows.push(
        [firm.profit > 1e-9 ? 'Profit' : firm.profit < -1e-9 ? 'Loss' : 'Profit', money(v, Math.abs(firm.profit))],
        ['Loss if shut down', money(v, costs.fc)],
        ['AC min', `${money(v, costs.acMinP)} at Q = ${fmtNum(costs.acMinQ)}`],
        ['AVC min', `${money(v, costs.avcMinP)} at Q = ${fmtNum(costs.avcMinQ)}`],
      );
      return costs.note ? [...rows, ['Note', costs.note]] : rows;
    },

    // Hand work: FC 360, AC min 25 at Q 30 give a = 13, b = 0.4, c = 1/75, so
    // MC = 13 - 0.8q + 0.04q^2, AVC = 13 - 0.4q + q^2/75, TC = 360 + 13q - 0.4q^2 + q^3/75
    tests: [
      {
        name: 'the curves: MC crosses AVC and AC at their minimums, and MC bottoms out at $9',
        check(m, t) {
          t.near(m.costs.avcMinQ, 15, 'AVC min quantity');
          t.near(m.costs.avcMinP, 10, 'AVC min = 13 - 6 + 3');
          t.near(m.costs.mc(15), 10, 'MC = AVC at its minimum');
          t.near(m.costs.mcMinQ, 10, 'MC min quantity');
          t.near(m.costs.mcMinP, 9, 'MC min = 13 - 8 + 4');
          t.near(m.costs.mc(30), 25, 'MC = AC at its minimum');
          t.near(m.costs.tc(30), 750, 'TC(30) = 360 + 390 - 360 + 360');
        },
      },
      {
        name: 'case 1, positive profit: P = 34 gives Q = 35 since MC(35) = 13 - 28 + 49',
        v: { price: 34 },
        check(m, t) {
          t.ok(m.firm.id === 'profit', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 35, 'Q*');
          t.near(m.firm.ac, 25.6190476, 'AC = 10.2857 + 15.3333', 1e-5);
          t.near(m.firm.avc, 15.3333333, 'AVC', 1e-5);
          t.near(m.firm.profit, 293.3333333, 'TR 1190 - TC 896.67', 1e-5);
          t.near(m.rectArea, 293.3333333, 'rectangle area = profit', 1e-5);
        },
      },
      {
        name: 'case 2, breakeven: P = minimum AC gives Q = 30 and zero profit',
        v: { price: 25 },
        check(m, t) {
          t.ok(m.firm.id === 'breakeven', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 30, 'Q*');
          t.near(m.firm.profit, 0, 'TR 750 - TC 750');
          t.ok(m.rect === null, 'no rectangle at zero profit');
        },
      },
      {
        name: 'case 3, negative profit but open: P = 18 gives Q = 25, losing less than FC',
        v: { price: 18 },
        check(m, t) {
          t.ok(m.firm.id === 'loss', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 25, 'Q*, since MC(25) = 13 - 20 + 25');
          t.near(m.firm.ac, 25.7333333, 'AC', 1e-5);
          t.near(m.firm.avc, 11.3333333, 'AVC', 1e-5);
          t.near(m.firm.profit, -193.3333333, 'TR 450 - TC 643.33', 1e-5);
          t.ok(-m.firm.profit < m.costs.fc, 'loses less than shutting down would');
          t.near(m.costs.fc + m.firm.profit, (18 - m.firm.avc) * 25, 'savings = (P - AVC) x Q', 1e-6);
          t.near(m.rectArea, 193.3333333, 'rectangle area = loss', 1e-5);
        },
      },
      {
        name: 'case 4, shutdown point: P = minimum AVC, and the loss rectangle equals FC',
        v: { price: 10 },
        check(m, t) {
          t.ok(m.firm.id === 'shutdown-point', `labeled ${m.firm.id}`);
          t.near(m.firm.price, m.costs.avcMinP, 'P = minimum AVC');
          t.near(m.firm.q, 15, 'Q*');
          t.near(m.firm.profit, -360, 'TR 150 - TC 510');
          t.near(m.rectArea, 360, '(34 - 10) x 15');
        },
      },
      {
        name: 'case 5, shutdown: P = 7 is below minimum AVC, so Q = 0 and the loss is FC',
        v: { price: 7 },
        check(m, t) {
          t.ok(m.firm.id === 'shutdown', `labeled ${m.firm.id}`);
          t.ok(m.firm.label === 'Shutdown', 'the label says Shutdown');
          t.near(m.firm.q, 0, 'Q*');
          t.near(m.firm.profit, -360, 'loss = FC');
          t.ok(m.rect === null, 'no rectangle at zero quantity');
        },
      },
      {
        name: 'old bug: above minimum MC but below minimum AVC, the original still showed a positive Q',
        v: { price: 9.5 },
        check(m, t) {
          t.ok(m.firm.id === 'shutdown', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 0, 'Q*');
          t.near(m.firm.profit, -360, 'loss = FC, not more');
        },
      },
      {
        name: 'old bug: below minimum MC, the original fell back to Q* = 30',
        v: { price: 8 },
        check(m, t) {
          t.ok(m.firm.id === 'shutdown', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 0, 'Q*, not 30');
          t.near(m.firm.profit, -360, 'loss = FC');
        },
      },
      {
        name: 'a price of zero still shuts down cleanly',
        v: { price: 0 },
        check(m, t) {
          t.near(m.firm.q, 0, 'Q*');
          t.near(m.firm.profit, -360, 'loss = FC');
        },
      },
      {
        name: 'labels agree with the numbers, and no other quantity earns more, at every price from 0 to 60',
        check(m, t) {
          const { costs } = m;
          for (let p = 0; p <= 60; p += 0.5) {
            const firm = priceTaker(costs, p);
            const agrees = {
              profit: firm.profit > 0 && firm.q > 0,
              breakeven: Math.abs(firm.profit) < 1e-6 && firm.q > 0,
              loss: firm.profit < 0 && firm.profit > -costs.fc && firm.q > 0,
              'shutdown-point': Math.abs(firm.profit + costs.fc) < 1e-6 && firm.q > 0,
              shutdown: firm.q === 0 && firm.profit === -costs.fc,
            }[firm.id];
            t.ok(agrees, `P = ${p} labeled ${firm.id} with Q = ${firm.q}, profit ${firm.profit}`);
            for (let q = 0.5; q <= 120; q += 0.5) {
              t.ok(p * q - costs.tc(q) <= firm.profit + 1e-6, `P = ${p}: Q = ${q} would beat the choice`);
            }
          }
        },
      },
      {
        name: 'presets land in the case they are named for, on these costs and on others',
        check(m, t) {
          const expect = {
            profit: 'profit', 'profit-large': 'profit', breakeven: 'breakeven', loss: 'loss',
            'loss-large': 'loss', 'shutdown-point': 'shutdown-point', shutdown: 'shutdown',
          };
          t.near(casePrice('profit', m.costs), 34, 'same as the original: Q = 35');
          t.near(casePrice('profit-large', m.costs), 58, 'same as the original: Q = 45');
          t.near(casePrice('loss', m.costs), 18, 'same as the original: Q = 25');
          t.near(casePrice('loss-large', m.costs), 13, 'same as the original: Q = 20');
          t.near(casePrice('shutdown', m.costs), 7, 'below minimum AVC');
          GraphTypes.get(FIVE_CASES_ID).presets.forEach(preset => t.ok(Number.isFinite(preset.values.price), `${preset.label} gives a price`));
          [[360, 30, 25], [100, 20, 15], [77, 13, 9.5], [1000, 50, 40]].forEach(([fc, q, p]) => {
            const costs = cubicCosts(fc, q, p);
            Object.keys(expect).forEach(kind => {
              const got = priceTaker(costs, casePrice(kind, costs)).id;
              t.ok(got === expect[kind], `FC ${fc}, Q ${q}, P ${p}: ${kind} lands in ${got}`);
            });
          });
        },
      },
      {
        name: 'fixed cost too large for MC to stay positive is limited and reported',
        v: { fixedCost: 2000, price: 15 },
        check(m, t) {
          t.near(m.costs.fc, 562.5, 'limit = 75% of 25 x 30');
          t.ok(m.costs.note.length > 0, 'reported');
          t.near(m.costs.mcMinP, 0, 'MC touches zero at the limit');
          t.ok(m.firm.id === 'loss', `labeled ${m.firm.id}`);
        },
      },
      {
        name: 'a very high price still leaves the curves on the graph',
        v: { price: 58 },
        check(m, t) {
          t.near(m.firm.q, 45, 'MC(45) = 13 - 36 + 81');
          t.near(m.firm.profit, 58 * 45 - m.costs.tc(45), 'profit = TR - TC');
          t.ok(m.pTop >= 58, 'range holds the price');
        },
      },
    ],
  });

  // ---- Market and firm side by side ----

  GraphTypes.register({
    id: 'market-and-firm',
    label: 'Market and Firm',
    group: 'Ch 15 Competitive firm',
    usesSD: true,
    steps: ['Market and firm costs', 'The firm takes the price', 'Profit or loss'],
    fields: [{ type: 'header', label: 'The firm' }, ...costFields(36, 30, 5)],

    compute(v) {
      const eq = intersect(v.supply, v.demand);
      const ok = !!eq && eq.q > 0 && eq.p > 0;
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const firm = priceTaker(costs, ok ? eq.p : 0);
      const dTop = finiteMax(v.demand.evalAt(0), eq ? eq.p * 1.5 : 0, 1);
      const pTop = finiteMax(dTop, costs.mc(1.6 * costs.acMinQ), firm.ac, costs.acMinP * 1.5);
      const rect = firm.q > 0 && Math.abs(firm.price - firm.ac) > 1e-6 ? rectangle(firm.q, firm.price, firm.ac) : null;
      return { eq, ok, costs, firm, rect, pTop, dTop, qHi: Math.max(1.8 * costs.acMinQ, 1.2 * firm.q) };
    },

    panels(v, m) {
      const { costs, firm } = m;
      const marketQ = finiteMax(v.demand.qAt(0), v.supply.qAt(m.dTop), m.eq ? m.eq.q * 1.5 : 0, 1);
      return [
        {
          title: 'Market',
          y: 'Price',
          points: [[marketQ, m.pTop]],
          draw(svg, cfg) {
            const market = layer(svg, 1);
            drawCurve(market, v.supply, cfg, C.supply, v.s0Label);
            drawCurve(market, v.demand, cfg, C.demand, v.d0Label);
            if (m.ok) pin(market, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'QM', pLabel: 'P*' });
            else tag(market, 0.5 * cfg.qtyMax, 0.9 * cfg.priceMax, cfg, 'Supply and demand must cross at a positive price', { anchor: 'middle', size: 12 });
          },
        },
        {
          title: 'Firm',
          x: 'Firm quantity',
          y: 'Price and cost',
          points: [[m.qHi, m.pTop]],
          draw(svg, cfg) {
            if (m.rect) shadeRect(layer(svg, 3), m.rect, cfg, firm.profit > 0 ? 'profit' : 'loss', firm.profit > 0 ? 'Profit' : 'Loss');
            const curves = layer(svg, 1), choice = layer(svg, 2), verdict = layer(svg, 3);
            costLine(curves, costs.mc, cfg, C.shiftSupply, 'MC');
            costLine(curves, costs.ac, cfg, C.demand, 'AC');
            if (!m.ok) return;
            priceLine(choice, firm.price, cfg, C.ink, 'D = P = AR = MR', { side: lineSide(costs, firm.price, cfg, 'D = P = AR = MR'), pLabel: 'P*' });
            if (firm.q > 0) {
              pin(choice, firm.q, firm.price, cfg, { guideP: false, qLabel: 'q*' });
              pin(verdict, firm.q, firm.ac, cfg, { guideQ: false, pLabel: 'AC*' });
            } else {
              tag(verdict, 0.5 * cfg.qtyMax, firm.price, cfg, 'Below minimum AVC: the firm shuts down', { anchor: 'middle', dy: 18, size: 12 });
            }
          },
        },
      ];
    },

    summary(m, v) {
      const { firm, costs } = m;
      const rows = m.ok
        ? [['Market', `Q = ${fmtNum(m.eq.q)}, P = ${money(v, m.eq.p)}`], ['Firm', `${firm.label}: q = ${fmtNum(firm.q)}`], ['Firm profit', signedMoney(v, firm.profit)]]
        : [['Market', 'Supply and demand do not cross at a positive price']];
      return costs.note ? [...rows, ['Note', costs.note]] : rows;
    },

    // Hand work: FC 36, AC min 5 at Q 30 give a = 3.8, b = 0.04, c = 1/750, so MC = 3.8 - 0.08q + 0.004q^2
    tests: [
      {
        name: 'market price 7 passes to the firm: MC(40) = 3.8 - 3.2 + 6.4 = 7',
        check(m, t) {
          t.near(m.eq.q, 175, 'market quantity');
          t.near(m.eq.p, 7, 'market price');
          t.near(m.firm.price, 7, 'firm takes it');
          t.near(m.firm.q, 40, 'firm quantity');
          t.near(m.firm.ac, 5.2333333, 'AC = 0.9 + 4.3333', 1e-5);
          t.near(m.firm.profit, 70.6666667, 'TR 280 - TC 209.33', 1e-5);
          t.ok(m.firm.id === 'profit', 'positive profit');
        },
      },
      {
        name: 'market price at minimum AC leaves the firm breaking even',
        v: { supply: lineFromPoints(0, 1, 100, 5), demand: lineFromPoints(0, 9, 100, 5) },
        check(m, t) {
          t.near(m.eq.p, 5, 'market price');
          t.ok(m.firm.id === 'breakeven', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 30, 'firm quantity');
          t.near(m.firm.profit, 0, 'profit');
        },
      },
      {
        name: 'market price below minimum AVC shuts the firm: AVC min = 3.8 - 0.3 = 3.5',
        v: { supply: lineFromPoints(0, 1, 100, 3), demand: lineFromPoints(0, 5, 100, 3) },
        check(m, t) {
          t.near(m.costs.avcMinP, 3.5, 'AVC min');
          t.near(m.eq.p, 3, 'market price');
          t.ok(m.firm.id === 'shutdown', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 0, 'firm quantity');
          t.near(m.firm.profit, -36, 'loss = FC');
        },
      },
      {
        name: 'vertical market supply still sets a price: S at 200 meets D at 6',
        v: { supply: lineFromPoints(200, 0, 200, 10) },
        check(m, t) {
          t.near(m.eq.p, 6, 'market price');
          t.near(m.costs.mc(m.firm.q), 6, 'firm sets MC = P');
          t.ok(m.firm.id === 'profit', `labeled ${m.firm.id}`);
        },
      },
      {
        name: 'curves that never cross leave no market price',
        v: { supply: lineFromPoints(0, 12, 100, 14), demand: lineFromPoints(0, 10, 100, 12) },
        check(m, t) {
          t.ok(!m.ok, 'no market');
          t.near(m.firm.q, 0, 'firm makes nothing');
        },
      },
    ],
  });

  // ---- Map of the zones along marginal cost ----

  GraphTypes.register({
    id: 'mc-zones',
    label: 'Zones Along MC',
    group: 'Ch 15 Competitive firm',
    usesLabels: false,
    steps: ['Cost curves', 'Breakeven and shutdown points', 'Zones along MC'],
    fields: costFields(),

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const qEnd = 1.5 * costs.acMinQ;
      return {
        costs, qEnd,
        pTop: finiteMax(costs.mc(1.3 * costs.acMinQ), costs.acMinP * 1.6),
        qHi: 2.2 * costs.acMinQ,
        // What the firm does at a price: the same rule the five cases use
        zoneAt: p => priceTaker(costs, p).id,
        bands: [
          { id: 'shutdown', from: 0, to: costs.avcMinP },
          { id: 'loss', from: costs.avcMinP, to: costs.acMinP },
          { id: 'profit', from: costs.acMinP, to: Infinity },
        ],
      };
    },

    panels(v, m) {
      const { costs } = m;
      return [{
        x: 'Quantity',
        y: 'Price and cost',
        points: [[m.qHi, m.pTop]],
        draw(svg, cfg) {
          const curves = layer(svg, 1), supply = layer(svg, 3), points = layer(svg, 2), zones = layer(svg, 3);
          costLine(curves, costs.mc, cfg, C.shiftSupply, 'MC', m.qEnd);
          costLine(curves, costs.ac, cfg, C.demand, 'AC', m.qEnd);
          costLine(curves, costs.avc, cfg, C.tax, 'AVC', m.qEnd);

          // Bands run across the plot, and their names sit in the free column to the right of the curves
          priceLine(points, costs.acMinP, cfg, C.guide, null, { width: 1, dashed: true, pLabel: 'Pbe' });
          priceLine(points, costs.avcMinP, cfg, C.guide, null, { width: 1, dashed: true, pLabel: 'Psd' });
          pin(points, costs.acMinQ, costs.acMinP, cfg, { guideP: false, qLabel: 'Qbe' });
          pin(points, costs.avcMinQ, costs.avcMinP, cfg, { guideP: false, qLabel: 'Qsd' });
          const column = 1.56 * costs.acMinQ;
          tag(points, column, costs.acMinP, cfg, 'Breakeven point\nP = minimum AC', { dy: -22, color: C.ink });
          tag(points, column, costs.avcMinP, cfg, 'Shutdown point\nP = minimum AVC', { dy: -22, color: C.ink });

          // The firm's supply: MC above minimum AVC, then the price axis below it
          const thick = (lo, hi, color) => {
            const pts = [];
            for (let i = 0; i <= 40; i++) {
              const q = costs.qAtMC(lo + (hi - lo) * i / 40);
              pts.push(`${plotX(q, cfg)},${plotY(lo + (hi - lo) * i / 40, cfg)}`);
            }
            el('polyline', { points: pts.join(' '), fill: 'none', stroke: color, 'stroke-width': 6, opacity: 0.85 }, supply);
          };
          thick(costs.acMinP, cfg.priceMax, C.social);
          thick(costs.avcMinP, costs.acMinP, C.policy);
          el('line', { x1: plotX(0, cfg), y1: plotY(0, cfg), x2: plotX(0, cfg), y2: plotY(costs.avcMinP, cfg), stroke: C.guide, 'stroke-width': 6 }, supply);
          tag(zones, column, (costs.acMinP + cfg.priceMax) / 2, cfg, 'Stay open:\npositive profit', { color: C.social });
          tag(zones, column, costs.avcMinP + 0.6 * (costs.acMinP - costs.avcMinP), cfg, 'Stay open:\nnegative profit', { color: C.policy });
          tag(zones, column, costs.avcMinP / 2, cfg, 'Shut down: produce\nnothing, lose FC', { color: C.ink, dy: 2 });
        },
      }];
    },

    summary(m, v) {
      const { costs } = m;
      const rows = [
        ['Positive profit', `P above ${money(v, costs.acMinP)}`],
        ['Breakeven', `P = ${money(v, costs.acMinP)}, Q = ${fmtNum(costs.acMinQ)}`],
        ['Negative profit, stay open', `P from ${money(v, costs.avcMinP)} to ${money(v, costs.acMinP)}`],
        ['Shutdown point', `P = ${money(v, costs.avcMinP)}, Q = ${fmtNum(costs.avcMinQ)}`],
        ['Shut down', `P below ${money(v, costs.avcMinP)}`],
      ];
      return costs.note ? [...rows, ['Note', costs.note]] : rows;
    },

    tests: [
      {
        name: 'zones at hand-picked prices: AC min 25 at Q 30, AVC min 10 at Q 15',
        check(m, t) {
          const expected = { 30: 'profit', 25.01: 'profit', 25: 'breakeven', 18: 'loss', 10.01: 'loss', 10: 'shutdown-point', 9.5: 'shutdown', 5: 'shutdown', 0: 'shutdown' };
          Object.keys(expected).forEach(p => t.ok(m.zoneAt(+p) === expected[p], `P = ${p} lands in ${m.zoneAt(+p)}`));
          t.near(m.costs.mc(30), 25, 'band edge sits on MC at the breakeven point');
          t.near(m.costs.mc(15), 10, 'band edge sits on MC at the shutdown point');
        },
      },
      {
        name: 'bands fill the price axis with no gaps',
        check(m, t) {
          t.near(m.bands[0].from, 0, 'starts at zero');
          t.near(m.bands[0].to, m.bands[1].from, 'bottom meets middle');
          t.near(m.bands[1].to, m.bands[2].from, 'middle meets top');
        },
      },
      {
        name: 'other costs: FC 90, AC min 12 at Q 15 give AVC min 4.5 at Q 7.5',
        v: { fixedCost: 90, acMinQ: 15, acMinP: 12 },
        check(m, t) {
          t.near(m.costs.a, 6, 'a = 12 - 90/15');
          t.near(m.costs.avcMinQ, 7.5, 'AVC min quantity');
          t.near(m.costs.avcMinP, 4.5, 'AVC min = 6 - 3 + 1.5');
          t.ok(m.zoneAt(4.5) === 'shutdown-point', 'shutdown point');
          t.ok(m.zoneAt(12) === 'breakeven', 'breakeven');
        },
      },
    ],
  });

  // ---- Long-run adjustment: market and firm ----

  GraphTypes.register({
    id: 'long-run-adjustment',
    label: 'Long-Run Adjustment',
    group: 'Ch 15 Long run',
    usesSD: true,
    steps: ['Long-run equilibrium', 'Demand shifts: profit or loss at the firm', 'Entry or exit: price returns to minimum AC'],
    fields: [
      { type: 'header', label: 'Demand shift' },
      { id: 'direction', label: 'Demand', type: 'select', options: [['fall', 'Falls'], ['rise', 'Rises']] },
      { id: 'shift', label: 'Shift (market quantity)', type: 'number', value: 75, step: 5 },
      { type: 'header', label: 'The firm (minimum AC is the starting price)' },
      { id: 'fixedCost', label: 'Fixed cost (FC)', type: 'number', value: 45, step: 5 },
      { id: 'acMinQ', label: 'AC minimum (quantity)', type: 'number', value: 30 },
    ],
    presets: [
      { label: 'Demand falls', values: { direction: 'fall', shift: 75 } },
      { label: 'Demand rises', values: { direction: 'rise', shift: 125 } },
      { label: 'Falls past shutdown', values: { direction: 'fall', shift: 125 } },
    ],

    compute(v) {
      const eq0 = intersect(v.supply, v.demand);
      if (!eq0 || !(eq0.q > 0) || !(eq0.p > 0)) {
        const costs = cubicCosts(v.fixedCost, v.acMinQ, 1);
        return { ok: false, costs, pTop: finiteMax(v.demand.evalAt(0), v.supply.evalAt(0), 1), qHi: 2 * costs.acMinQ };
      }
      // The market starts in long-run equilibrium, so the firm's minimum AC is the starting price
      const costs = cubicCosts(v.fixedCost, v.acMinQ, eq0.p);
      const rising = v.direction === 'rise';
      // Demand can shrink a lot, but the market must still be there for firms to exit from
      const room = 0.9 * eq0.q, asked = Math.abs(v.shift);
      const dq = rising ? asked : Math.min(asked, room);
      const demand1 = shiftLine(v.demand, rising ? dq : -dq);
      const met = intersect(v.supply, demand1);
      const eq1 = met && met.q > 0 ? met : { q: 0, p: Math.max(0, demand1.evalAt(0)) };
      const firm = priceTaker(costs, eq1.p);
      const rect = firm.q > 0 && Math.abs(firm.price - firm.ac) > 1e-6 ? rectangle(firm.q, firm.price, firm.ac) : null;
      // Entry or exit moves supply until it meets the new demand at the old price
      const q2 = demand1.qAt(eq0.p);
      const supplyShift = q2 - v.supply.qAt(eq0.p);
      const supply2 = shiftLine(v.supply, supplyShift);
      const top = finiteMax(v.demand.evalAt(0), demand1.evalAt(0), eq0.p * 1.5);
      const qTop = finiteMax(v.demand.qAt(0), demand1.qAt(0), v.supply.qAt(top), supply2.qAt(top));
      return {
        ok: true, costs, eq0, eq1, demand1, supply2, supplyShift, q2, firm, rect, rising, dq, top, qTop,
        pTop: finiteMax(top, costs.mc(1.5 * costs.acMinQ)),
        qHi: Math.max(1.7 * costs.acMinQ, 1.2 * firm.q),
        note: dq < asked && !rising ? `Demand fall limited to ${fmtNum(dq)} so the market still exists` : '',
      };
    },

    panels(v, m) {
      const { costs, firm } = m;
      if (!m.ok) {
        return [{
          title: 'Market',
          points: [[finiteMax(v.demand.qAt(0), 1), m.pTop]],
          draw(svg, cfg) {
            drawCurve(svg, v.supply, cfg, C.supply, v.s0Label);
            drawCurve(svg, v.demand, cfg, C.demand, v.d0Label);
            tag(svg, 0.5 * cfg.qtyMax, 0.9 * cfg.priceMax, cfg, 'Supply and demand must cross at a positive price', { anchor: 'middle', size: 12 });
          },
        }];
      }
      const moved = m.dq > 0;
      return [
        {
          title: 'Market',
          y: 'Price',
          points: [[m.qTop, m.pTop]],
          draw(svg, cfg) {
            const start = layer(svg, 1), shock = layer(svg, 2), adjust = layer(svg, 3);
            drawCurve(start, v.supply, cfg, C.supply, 'S0');
            drawCurve(start, v.demand, cfg, C.demand, 'D0');
            pin(start, m.eq0.q, m.eq0.p, cfg, { label: 'A', qLabel: 'Q0', pLabel: 'P0' });
            if (!moved) return;
            drawCurve(shock, m.demand1, cfg, C.shiftDemand, 'D1');
            pin(shock, m.eq1.q, m.eq1.p, cfg, { label: 'B', qLabel: 'Q1', pLabel: 'P1' });
            const pArrow = m.eq0.p + (m.rising ? 0.55 : -0.3) * Math.abs(m.eq1.p - m.eq0.p);
            arrow(shock, v.demand.qAt(pArrow), pArrow, m.demand1.qAt(pArrow), pArrow, cfg, C.shiftDemand);
            drawCurve(adjust, m.supply2, cfg, C.shiftSupply, 'S1');
            pin(adjust, m.q2, m.eq0.p, cfg, { label: 'C', qLabel: 'Q2' });
            const pS = m.eq0.p + (m.rising ? -0.45 : 1.1) * Math.abs(m.eq1.p - m.eq0.p);
            const fromQ = v.supply.qAt(pS), toQ = m.supply2.qAt(pS);
            arrow(adjust, fromQ, pS, toQ, pS, cfg, C.shiftSupply);
            tag(adjust, (fromQ + toQ) / 2, pS, cfg, m.rising ? 'Entry' : 'Exit', { color: C.shiftSupply, anchor: 'middle', dy: m.rising ? 18 : -8 });
          },
        },
        {
          title: 'Firm',
          x: 'Firm quantity',
          y: 'Price and cost',
          points: [[m.qHi, m.pTop]],
          draw(svg, cfg) {
            if (m.rect && moved) shadeRect(layer(svg, 2), m.rect, cfg, firm.profit > 0 ? 'profit' : 'loss', firm.profit > 0 ? 'Profit' : 'Loss');
            const start = layer(svg, 1), shock = layer(svg, 2), adjust = layer(svg, 3);
            costLine(start, costs.mc, cfg, C.shiftSupply, 'MC');
            costLine(start, costs.ac, cfg, C.demand, 'AC');
            // Right of minimum AC, nothing runs just below this line
            priceLine(start, m.eq0.p, cfg, C.ink, 'P0 = minimum AC', { side: 'right', below: true, dashed: true, width: 2, pLabel: 'P0' });
            pin(start, costs.acMinQ, costs.acMinP, cfg, { guideP: false, qLabel: 'q0' });
            if (!moved) return;
            priceLine(shock, firm.price, cfg, C.shiftDemand, 'P1 = AR = MR', { side: lineSide(costs, firm.price, cfg, 'P1 = AR = MR'), pLabel: 'P1' });
            if (firm.q > 0) {
              pin(shock, firm.q, firm.price, cfg, { guideP: false, qLabel: 'q1' });
              pin(shock, firm.q, firm.ac, cfg, { guideQ: false, pLabel: 'AC1' });
            } else {
              tag(shock, 0.6 * cfg.qtyMax, firm.price, cfg, 'P1 below minimum AVC: shut down', { anchor: 'middle', dy: 18, size: 12, color: C.shiftDemand });
            }
            headline(adjust, m.rising ? 'Profit draws entry until price is back at minimum AC' : 'Losses drive exit until price is back at minimum AC', 44, 12);
            pin(adjust, costs.acMinQ, costs.acMinP, cfg, { guideQ: false, guideP: false, label: 'Zero profit', dx: 10, dy: 20 });
          },
        },
      ];
    },

    summary(m, v) {
      if (!m.ok) return [['Market', 'Supply and demand do not cross at a positive price']];
      const rows = [
        ['Start', `Q = ${fmtNum(m.eq0.q)}, P = ${money(v, m.eq0.p)} = minimum AC`],
        ['Short run', `Q = ${fmtNum(m.eq1.q)}, P = ${money(v, m.eq1.p)}`],
        ['Firm', `${m.firm.label}: q = ${fmtNum(m.firm.q)}, profit ${signedMoney(v, m.firm.profit)}`],
        ['Long run', `Q = ${fmtNum(m.q2)}, P = ${money(v, m.eq0.p)}, ${m.rising ? 'entry' : 'exit'} moves supply ${fmtNum(Math.abs(m.supplyShift))}`],
      ];
      if (m.note) rows.push(['Note', m.note]);
      return m.costs.note ? [...rows, ['Note', m.costs.note]] : rows;
    },

    // Hand work: S is P = 0.04Q and D is P = 14 - 0.04Q. FC 45, AC min 7 at Q 30 give a = 5.5, b = 0.05,
    // c = 1/600, so MC = 5.5 - 0.1q + q^2/200 and AVC min = 5.5 - 0.375 = 5.125
    tests: [
      {
        name: 'demand falls by 75: price 5.5, firm makes 20 at a loss, exit returns price to 7',
        check(m, t) {
          t.near(m.eq0.q, 175, 'start quantity');
          t.near(m.eq0.p, 7, 'start price');
          t.near(m.costs.acMinP, 7, 'minimum AC is the start price');
          t.near(m.eq1.q, 137.5, 'short-run quantity: 0.08Q = 11');
          t.near(m.eq1.p, 5.5, 'short-run price');
          t.near(m.firm.q, 20, 'MC(20) = 5.5 - 2 + 2');
          t.ok(m.firm.id === 'loss', `labeled ${m.firm.id}`);
          t.near(m.firm.profit, -38.3333333, 'TR 110 - TC 148.33', 1e-5);
          t.near(m.q2, 100, 'long-run quantity = 175 - 75');
          t.near(m.supply2.evalAt(m.q2), 7, 'new supply meets new demand at minimum AC');
          t.near(m.demand1.evalAt(m.q2), 7, 'long-run price = minimum AC');
          t.near(m.supplyShift, -75, 'supply moves by what demand moved');
        },
      },
      {
        name: 'demand rises by 125: price 9.5, firm makes 40 at a profit, entry returns price to 7',
        v: { direction: 'rise', shift: 125 },
        check(m, t) {
          t.near(m.eq1.q, 237.5, 'short-run quantity: 0.08Q = 19');
          t.near(m.eq1.p, 9.5, 'short-run price');
          t.near(m.firm.q, 40, 'MC(40) = 5.5 - 4 + 8');
          t.ok(m.firm.id === 'profit', `labeled ${m.firm.id}`);
          t.near(m.firm.profit, 88.3333333, 'TR 380 - TC 291.67', 1e-5);
          t.near(m.q2, 300, 'long-run quantity = 175 + 125');
          t.near(m.supply2.evalAt(300), 7, 'long-run price = minimum AC');
          t.near(m.supplyShift, 125, 'supply moves by what demand moved');
        },
      },
      {
        name: 'a fall past the shutdown price: P = 4.5 is below AVC min 5.125, so the firm stops',
        v: { shift: 125 },
        check(m, t) {
          t.near(m.costs.avcMinP, 5.125, 'AVC min');
          t.near(m.eq1.p, 4.5, 'short-run price');
          t.ok(m.firm.id === 'shutdown', `labeled ${m.firm.id}`);
          t.near(m.firm.q, 0, 'firm quantity');
          t.near(m.firm.profit, -45, 'loss = FC');
          t.near(m.q2, 50, 'long-run quantity');
          t.near(m.supply2.evalAt(50), 7, 'long-run price still returns to minimum AC');
        },
      },
      {
        name: 'no shift: nothing moves and the firm breaks even',
        v: { shift: 0 },
        check(m, t) {
          t.near(m.eq1.p, 7, 'price');
          t.ok(m.firm.id === 'breakeven', `labeled ${m.firm.id}`);
          t.near(m.supplyShift, 0, 'no entry or exit');
          t.ok(m.rect === null, 'no rectangle');
        },
      },
      {
        name: 'demand cannot fall past the market: limited to 90% of 175',
        v: { shift: 400 },
        check(m, t) {
          t.near(m.dq, 157.5, 'limit');
          t.ok(m.note.length > 0, 'reported');
          t.near(m.q2, 17.5, 'long-run market is small but exists');
        },
      },
      {
        name: 'curves that never cross leave nothing to adjust',
        v: { supply: lineFromPoints(0, 12, 100, 14), demand: lineFromPoints(0, 10, 100, 12) },
        check(m, t) { t.ok(!m.ok, 'no market'); },
      },
    ],
  });

  // ---- Average revenue and firm demand against average cost ----

  // Where AR = A - B*q is above AC. AC is convex and AR is a line, so AR - AC has one peak and
  // crosses zero at most twice.
  function profitRange(costs, A, B) {
    const gap = q => A - B * q - costs.ac(q);
    // The peak is where AC's slope equals AR's slope
    const slopeAC = q => -costs.fc / (q * q) - costs.b + 2 * costs.c * q;
    let lo = costs.acMinQ * 1e-4, hi = costs.acMinQ;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (slopeAC(mid) < -B) lo = mid; else hi = mid;
    }
    const peakQ = (lo + hi) / 2, peak = gap(peakQ);
    if (peak < -1e-7) return { state: 'none', peakQ, peak };
    if (peak <= 1e-7) return { state: 'tangent', peakQ, peak, qLo: peakQ, qHi: peakQ };
    const root = (from, to) => {
      let a = from, b = to;
      for (let i = 0; i < 200; i++) {
        const mid = (a + b) / 2;
        if ((gap(mid) > 0) === (gap(a) > 0)) a = mid; else b = mid;
      }
      return (a + b) / 2;
    };
    let far = Math.max(peakQ * 2, costs.acMinQ);
    while (gap(far) > 0 && far < 1e9) far *= 2;
    return { state: 'range', peakQ, peak, qLo: root(costs.acMinQ * 1e-6, peakQ), qHi: root(peakQ, far) };
  }

  GraphTypes.register({
    id: 'ar-versus-ac',
    label: 'AR and Firm Demand vs AC',
    group: 'Competition and Monopoly',
    usesLabels: false,
    steps: ['Firm demand (AR) and AC', 'Where AR equals AC', 'Quantities that earn positive profit'],
    fields: [
      { id: 'demandTop', label: 'Price at zero quantity', type: 'number', value: 36, step: 1 },
      { id: 'demandQ', label: 'Quantity at zero price (0 = flat demand)', type: 'number', value: 270, step: 10 },
      ...costFields(),
    ],
    presets: [
      { label: 'Some quantities earn profit', values: { demandTop: 36, demandQ: 270 } },
      { label: 'Just touches AC', values: { demandTop: 58, demandQ: 36.25 } },
      { label: 'Below AC everywhere', values: { demandTop: 28, demandQ: 150 } },
      { label: 'Flat demand', values: { demandTop: 34, demandQ: 0 } },
    ],

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const A = v.demandTop, B = v.demandQ > 0 ? A / v.demandQ : 0;
      const ar = lineFromPoints(0, A, 1, A - B);
      const found = profitRange(costs, A, B);
      const out = { costs, A, B, ar, ...found };
      if (found.state === 'range') {
        const top = [], bottom = [];
        for (let i = 0; i <= 30; i++) {
          const q = found.qLo + (found.qHi - found.qLo) * i / 30;
          top.push([q, ar.evalAt(q)]);
          bottom.unshift([q, costs.ac(q)]);
        }
        out.poly = [...top, ...bottom];
        out.midQ = (found.qLo + found.qHi) / 2;
      }
      out.qEnd = Math.max(1.7 * costs.acMinQ, found.qHi ? 1.15 * found.qHi : 0);
      out.pTop = finiteMax(A, costs.ac(costs.acMinQ / 3), costs.ac(out.qEnd));
      return out;
    },

    panels(v, m) {
      const { costs, ar } = m;
      return [{
        x: 'Firm quantity',
        y: 'Price and cost',
        points: [[m.qEnd, m.pTop]],
        draw(svg, cfg) {
          if (m.poly) {
            const area = layer(svg, 3);
            shade(area, m.poly, cfg, 'profit', '');
          }
          const curves = layer(svg, 1), cross = layer(svg, 2), verdict = layer(svg, 3);
          costLine(curves, costs.ac, cfg, C.tax, 'AC');
          drawCurve(curves, ar, cfg, C.demand, undefined);
          nameLine(curves, ar, cfg, 'D = AR', C.demand);
          if (m.state === 'range') {
            pin(cross, m.qLo, ar.evalAt(m.qLo), cfg, { guideP: false, qLabel: 'Q1' });
            pin(cross, m.qHi, ar.evalAt(m.qHi), cfg, { guideP: false, qLabel: 'Q2' });
            tag(verdict, m.midQ, (ar.evalAt(m.midQ) + costs.ac(m.midQ)) / 2, cfg, 'AR > AC', { color: REGIONS.profit.color, anchor: 'middle', dy: 4 });
            const y = 0.09 * cfg.priceMax;
            arrow(verdict, m.midQ, y, m.qLo, y, cfg, REGIONS.profit.color);
            arrow(verdict, m.midQ, y, m.qHi, y, cfg, REGIONS.profit.color);
            tag(verdict, m.midQ, y, cfg, 'Positive profit', { color: REGIONS.profit.color, anchor: 'middle', dy: -8 });
          } else if (m.state === 'tangent') {
            pin(cross, m.qLo, ar.evalAt(m.qLo), cfg, { qLabel: 'Q*', pLabel: 'P*' });
            headline(verdict, 'AR touches AC at one quantity: the best the firm can do is zero profit', 26, 13);
          } else {
            headline(verdict, 'AR is below AC at every quantity: no quantity earns a profit', 26, 13);
          }
        },
      }];
    },

    summary(m, v) {
      const rows = m.state === 'range'
        ? [['Positive profit between', `Q = ${fmtNum(m.qLo)} and Q = ${fmtNum(m.qHi)}`], ['Largest margin', `${money(v, m.peak)} per unit at Q = ${fmtNum(m.peakQ)}`]]
        : m.state === 'tangent'
          ? [['Zero profit at', `Q = ${fmtNum(m.qLo)}, P = ${money(v, m.ar.evalAt(m.qLo))}`]]
          : [['Positive profit', 'at no quantity']];
      return m.costs.note ? [...rows, ['Note', m.costs.note]] : rows;
    },

    // Hand work on AC = 360/q + 13 - 0.4q + q^2/75: AC(15) = 34 and AC(45) = 30
    tests: [
      {
        name: 'AR = 36 - (2/15)Q meets AC at 15 and 45, with a margin of 7 at Q = 30',
        check(m, t) {
          t.ok(m.state === 'range', `state ${m.state}`);
          t.near(m.ar.evalAt(15), 34, 'AR(15)');
          t.near(m.ar.evalAt(45), 30, 'AR(45)');
          t.near(m.qLo, 15, 'lower quantity', 1e-6);
          t.near(m.qHi, 45, 'upper quantity', 1e-6);
          t.near(m.ar.evalAt(30) - m.costs.ac(30), 7, 'AR 32 - AC 25');
          t.ok(m.peak >= 7, 'the peak margin is at least that');
        },
      },
      {
        name: 'demand just touching AC: AR = 58 - 1.6Q is tangent at Q = 15, P = 34',
        v: { demandTop: 58, demandQ: 36.25 },
        check(m, t) {
          t.ok(m.state === 'tangent', `state ${m.state}, peak ${m.peak}`);
          t.near(m.qLo, 15, 'quantity', 1e-6);
          t.near(m.ar.evalAt(m.qLo), 34, 'price', 1e-6);
        },
      },
      {
        name: 'flat demand at minimum AC touches at the bottom of the U',
        v: { demandTop: 25, demandQ: 0 },
        check(m, t) {
          t.ok(m.state === 'tangent', `state ${m.state}`);
          t.near(m.qLo, 30, 'quantity', 1e-6);
        },
      },
      {
        name: 'flat demand at 34: AC = 34 at Q = 15 and at the root of q^2 - 15q - 1800, 50.58',
        v: { demandTop: 34, demandQ: 0 },
        check(m, t) {
          t.ok(m.state === 'range', `state ${m.state}`);
          t.near(m.qLo, 15, 'lower', 1e-6);
          t.near(m.qHi, (15 + Math.sqrt(225 + 7200)) / 2, 'upper', 1e-6);
        },
      },
      {
        name: 'demand below AC everywhere earns no profit',
        v: { demandTop: 28, demandQ: 150 },
        check(m, t) {
          t.ok(m.state === 'none', `state ${m.state}`);
          t.ok(m.peak < 0, 'the best gap is negative');
          t.ok(m.poly === undefined, 'nothing to shade');
        },
      },
    ],
  });

  // ---- Free entry: firm demand shifts until it is tangent to AC ----

  GraphTypes.register({
    id: 'free-entry',
    label: 'Free Entry and Zero Profit',
    group: 'Competition and Monopoly',
    usesLabels: false,
    steps: ['Starting demand and AC', 'Profit or loss', 'Entry or exit shifts firm demand', 'Tangent: zero profit', 'A lower-cost firm keeps a margin'],
    fields: [
      { type: 'header', label: 'Firm demand: P = top - slope x Q' },
      { id: 'demandTop', label: 'Starting price at zero quantity', type: 'number', value: 77, step: 1 },
      { id: 'demandSlope', label: 'Demand slope (0 = price taker)', type: 'number', value: 1.6, step: 0.1 },
      { type: 'header', label: 'Costs' },
      ...costFields(),
      { id: 'costEdge', label: 'Lower-cost firm: fixed cost it saves', type: 'number', value: 180, step: 10 },
      { id: 'showMR', label: 'Show MC and MR', type: 'checkbox', value: false },
    ],
    presets: [
      { label: 'Profit draws entry', values: { demandTop: 77, demandSlope: 1.6 } },
      { label: 'Losses drive exit', values: { demandTop: 41, demandSlope: 1.6 } },
      { label: 'Price takers', values: { demandTop: 34, demandSlope: 0 } },
    ],

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const B = Math.abs(v.demandSlope);
      // Tangency is where AC's slope equals demand's, somewhere at or left of AC's minimum
      const slopeAC = q => -costs.fc / (q * q) - costs.b + 2 * costs.c * q;
      let lo = costs.acMinQ * 1e-4, hi = costs.acMinQ;
      for (let i = 0; i < 200; i++) {
        const mid = (lo + hi) / 2;
        if (slopeAC(mid) < -B) lo = mid; else hi = mid;
      }
      const qT = (lo + hi) / 2, pT = costs.ac(qT), topT = pT + B * qT;
      const A0 = v.demandTop;
      const start = priceSetter(costs, A0, B);
      const dir = Math.abs(A0 - topT) < 1e-6 ? 'none' : A0 > topT ? 'enter' : 'exit';
      const demand0 = lineFromPoints(0, A0, 1, A0 - B), demand1 = lineFromPoints(0, topT, 1, topT - B);
      const mr0 = lineFromPoints(0, A0, 1, A0 - 2 * B), mr1 = lineFromPoints(0, topT, 1, topT - 2 * B);
      // Same MC with a lower fixed cost: the same Q and P stay best, with all the saving kept as profit
      const edge = FirmKit.clamp(v.costEdge, 0, costs.fc);
      const acLow = q => costs.ac(q) - edge / q;
      const qEnd = Math.max(1.7 * costs.acMinQ, start.q * 1.3);
      return {
        costs, B, A0, topT, qT, pT, start, dir, demand0, demand1, mr0, mr1, edge, acLow,
        lowMargin: pT - acLow(qT),
        lowProfit: (pT - acLow(qT)) * qT,
        rect0: start.q > 0 && Math.abs(start.p - start.ac) > 1e-6 ? rectangle(start.q, start.p, start.ac) : null,
        rectLow: edge > 0 ? rectangle(qT, pT, acLow(qT)) : null,
        qEnd,
        pTop: finiteMax(A0, topT, costs.ac(costs.acMinQ / 3), pT * 1.3),
      };
    },

    panels(v, m) {
      const { costs, start } = m;
      const points = [[m.qEnd, m.pTop]];
      const flat = m.B === 0;
      return [
        {
          title: 'Free entry',
          x: 'Firm quantity',
          y: 'Price and cost',
          points,
          draw(svg, cfg) {
            if (m.rect0 && m.dir !== 'none') shadeRect(layer(svg, 2), m.rect0, cfg, start.profit > 0 ? 'profit' : 'loss', start.profit > 0 ? 'Profit' : 'Loss');
            const curves = layer(svg, 1), profit = layer(svg, 2), shift = layer(svg, 3), end = layer(svg, 4);
            costLine(curves, costs.ac, cfg, C.tax, 'AC');
            if (v.showMR) costLine(curves, costs.mc, cfg, C.shiftSupply, 'MC');
            drawCurve(curves, m.demand0, cfg, C.demand, undefined);
            nameLine(curves, m.demand0, cfg, 'D0', C.demand);
            if (v.showMR && !flat) {
              drawCurve(curves, m.mr0, cfg, C.demand, undefined, true, 1.5);
              nameLine(curves, m.mr0, cfg, 'MR0', C.demand);
            }
            if (start.q > 0) {
              pin(profit, start.q, start.p, cfg, { qLabel: 'Q0', pLabel: 'P0' });
              pin(profit, start.q, start.ac, cfg, { guideQ: false, pLabel: 'AC0' });
            }
            if (m.dir !== 'none') {
              drawCurve(shift, m.demand1, cfg, C.shiftDemand, undefined);
              nameLine(shift, m.demand1, cfg, 'D1', C.shiftDemand);
              if (v.showMR && !flat) drawCurve(shift, m.mr1, cfg, C.shiftDemand, undefined, true, 1.5);
              const lower = m.dir === 'enter' ? m.demand1 : m.demand0;
              const q = flat ? 0.45 * cfg.qtyMax : 0.75 * lower.qAt(0), from = m.demand0.evalAt(q), to = m.demand1.evalAt(q);
              const size = Math.abs(from - to);
              if (size > 0.06 * cfg.priceMax) {
                arrow(shift, q, from - Math.sign(from - to) * 0.015 * cfg.priceMax, q, to + Math.sign(from - to) * 0.015 * cfg.priceMax, cfg, C.shiftDemand);
                tag(shift, q, (from + to) / 2, cfg, m.dir === 'enter' ? 'Entry' : 'Exit', { color: C.shiftDemand, dx: 8, dy: 4 });
              }
            }
            pin(end, m.qT, m.pT, cfg, { qLabel: 'QLR', pLabel: 'PLR' });
            headline(end, 'D tangent to AC: zero economic profit', 44, 12);
          },
        },
        {
          title: 'A lower-cost firm at the long-run price',
          x: 'Firm quantity',
          y: 'Price and cost',
          points,
          draw(svg, cfg) {
            if (m.rectLow) shadeRect(layer(svg, 5), m.rectLow, cfg, 'profit', 'Margin', 0.4);
            const curves = layer(svg, 1), low = layer(svg, 5);
            costLine(curves, costs.ac, cfg, C.tax, 'Market AC');
            drawCurve(low, m.demand1, cfg, C.shiftDemand, undefined);
            nameLine(low, m.demand1, cfg, 'D1', C.shiftDemand);
            costLine(low, m.acLow, cfg, C.social, 'Lower AC');
            priceLine(low, m.pT, cfg, C.ink, 'Long-run price', { side: freeSide(cfg, m.pT, 'Long-run price', [costs.ac, m.acLow, q => m.demand1.evalAt(q)]), dashed: true, width: 1.5, pLabel: 'PLR' });
            pin(low, m.qT, m.pT, cfg, { guideP: false, qLabel: 'QLR' });
            if (m.edge > 0) pin(low, m.qT, m.acLow(m.qT), cfg, { guideQ: false, pLabel: 'ACL' });
            headline(low, 'Rivals with the market AC would earn nothing here, so they stay out', 44, 12);
          },
        },
      ];
    },

    summary(m, v) {
      const { start } = m;
      const rows = [
        ['Start', start.q > 0 ? `Q = ${fmtNum(start.q)}, P = ${money(v, start.p)}, profit ${signedMoney(v, start.profit)}` : `Shut down, loss ${money(v, -start.profit)}`],
        ['Firms', { enter: 'enter, demand shifts down', exit: 'exit, demand shifts up', none: 'no reason to enter or exit' }[m.dir]],
        ['Long run', `Q = ${fmtNum(m.qT)}, P = ${money(v, m.pT)} = AC, profit ${money(v, 0)}`],
        ['Lower-cost firm', `margin ${money(v, m.lowMargin)} per unit, profit ${money(v, m.lowProfit)}`],
      ];
      return m.costs.note ? [...rows, ['Note', m.costs.note]] : rows;
    },

    // Hand work on AC = 360/q + 13 - 0.4q + q^2/75, whose slope is -360/q^2 - 0.4 + 2q/75
    tests: [
      {
        name: 'demand with slope 1.6 is tangent at Q = 15: AC slope = -1.6 - 0.4 + 0.4, AC = 34, so top = 58',
        check(m, t) {
          t.near(m.qT, 15, 'tangent quantity', 1e-6);
          t.near(m.pT, 34, 'tangent price', 1e-6);
          t.near(m.topT, 58, 'demand top = 34 + 1.6 x 15', 1e-6);
          t.near(m.demand1.evalAt(m.qT) - m.costs.ac(m.qT), 0, 'zero profit at the tangency', 1e-6);
          t.near(m.mr1.evalAt(m.qT), m.costs.mc(m.qT), 'MR = MC there too: 58 - 48 = 10 = MC(15)', 1e-6);
        },
      },
      {
        name: 'profit draws entry: top 77 gives Q = 20, P = 45, AC = 28.33, profit 333.33',
        check(m, t) {
          t.ok(m.dir === 'enter', `direction ${m.dir}`);
          t.near(m.start.q, 20, 'MR = 77 - 64 = 13 = MC(20)', 1e-6);
          t.near(m.start.p, 45, 'price', 1e-6);
          t.near(m.start.ac, 28.3333333, 'AC', 1e-5);
          t.near(m.start.profit, 333.3333333, 'TR 900 - TC 566.67', 1e-5);
          t.ok(m.demand1.evalAt(10) < m.demand0.evalAt(10), 'entry moves firm demand down');
        },
      },
      {
        name: 'losses drive exit: top 41 gives Q = 10, P = 25, AC = 46.33, loss 213.33',
        v: { demandTop: 41 },
        check(m, t) {
          t.ok(m.dir === 'exit', `direction ${m.dir}`);
          t.near(m.start.q, 10, 'MR = 41 - 32 = 9 = MC(10)', 1e-6);
          t.near(m.start.p, 25, 'price', 1e-6);
          t.near(m.start.profit, -213.3333333, 'TR 250 - TC 463.33', 1e-5);
          t.ok(m.demand1.evalAt(10) > m.demand0.evalAt(10), 'exit moves firm demand up');
          t.near(m.pT, 34, 'the long-run price does not depend on where demand started', 1e-6);
        },
      },
      {
        name: 'a lower-cost firm saving 180 of fixed cost keeps 12 a unit: AC 22 at Q = 15, profit 180',
        check(m, t) {
          t.near(m.acLow(15), 22, '34 - 180/15', 1e-6);
          t.near(m.lowMargin, 12, 'margin at the long-run price', 1e-6);
          t.near(m.lowProfit, 180, 'profit = the fixed cost it saves', 1e-6);
          t.ok(m.acLow(30) < m.costs.ac(30), 'its curve is below the market curve');
        },
      },
      {
        name: 'price takers: flat demand is tangent at minimum AC, and top 34 starts at Q = 35',
        v: { demandTop: 34, demandSlope: 0 },
        check(m, t) {
          t.near(m.qT, 30, 'tangent at the bottom of the U', 1e-6);
          t.near(m.pT, 25, 'long-run price = minimum AC', 1e-6);
          t.near(m.start.q, 35, 'MC(35) = 34', 1e-6);
          t.ok(m.dir === 'enter', 'profit draws entry');
        },
      },
      {
        name: 'already tangent: no one enters or exits',
        v: { demandTop: 58 },
        check(m, t) {
          t.ok(m.dir === 'none', `direction ${m.dir}`);
          t.near(m.start.profit, 0, 'zero profit', 1e-5);
        },
      },
      {
        name: 'a starting demand too weak to cover AVC shuts the firm, and exit still ends at the tangency',
        v: { demandTop: 12 },
        check(m, t) {
          t.ok(m.start.shutdown, 'shut down');
          t.near(m.start.profit, -360, 'loss = FC');
          t.ok(m.dir === 'exit', 'exit');
        },
      },
      {
        name: 'no cost edge leaves no margin',
        v: { costEdge: 0 },
        check(m, t) {
          t.near(m.lowProfit, 0, 'no margin');
          t.ok(m.rectLow === null, 'nothing to shade');
        },
      },
      {
        name: 'an edge beyond FC stops at FC: AC falls to AVC, so the margin at Q = 15 is 34 - 10',
        v: { costEdge: 1000 },
        check(m, t) {
          t.near(m.edge, 360, 'limited to FC');
          t.near(m.acLow(15), 10, 'AVC at 15', 1e-6);
          t.near(m.lowMargin, 24, 'margin', 1e-6);
          t.near(m.lowProfit, 360, 'profit = FC', 1e-6);
        },
      },
    ],
  });
})();
