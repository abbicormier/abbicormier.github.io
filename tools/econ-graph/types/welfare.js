// Ch 7 welfare: consumer surplus, producer surplus, deadweight loss.
// WelfareKit holds the surplus math and drawing shared with government.js and externalities.js.

const WelfareKit = (() => {
  const EPS = 1e-9;
  const isFlat = line => !line.vertical && Math.abs(line.slope) < EPS;

  // ---- Curves as economics ----

  // What the q-th unit is worth to buyers and costs sellers. Prices can't go below zero, so a curve
  // that reaches the quantity axis runs along it from there. Buyers on a vertical demand curve would
  // pay anything up to its quantity and nothing past it; sellers on a vertical supply curve give up
  // nothing up to its quantity and can't go past it.
  const mb = (d, q) => (d.vertical ? (q < d.q - EPS ? Infinity : 0) : Math.max(0, d.evalAt(q)));
  const mc = (s, q) => (s.vertical ? (q > s.q + EPS ? Infinity : 0) : Math.max(0, s.evalAt(q)));

  function qDemanded(d, p) {
    if (d.vertical) return d.q;
    if (isFlat(d)) return p <= d.intercept + EPS ? Infinity : 0;
    return Math.max(0, d.qAt(p));
  }

  function qSupplied(s, p) {
    if (s.vertical) return s.q;
    if (isFlat(s)) return p >= s.intercept - EPS ? Infinity : 0;
    return Math.max(0, s.qAt(p));
  }

  // Where the market settles when buyers pay t more than sellers receive (a subsidy is a negative t).
  // Returns null when the curves never give one answer: both vertical, or parallel.
  function settle(d, s, t = 0) {
    if (d.vertical && s.vertical) return null;
    let q, buyerP, sellerP;
    if (d.vertical) {
      q = d.q;
      buyerP = Math.max(0, mc(s, q) + t);
      sellerP = buyerP - t;
    } else if (s.vertical) {
      buyerP = mb(d, s.q);
      sellerP = buyerP - t;
      if (sellerP < 0) { sellerP = 0; buyerP = t; }
      q = Math.min(s.q, qDemanded(d, buyerP));
    } else {
      const run = s.slope - d.slope;
      if (Math.abs(run) < EPS) return null;
      q = (d.intercept - s.intercept - t) / run;
      buyerP = d.evalAt(q);
      sellerP = s.evalAt(q);
      if (t <= 0 && buyerP < 0) {
        // Buyers won't take more even for free, however much sellers are paid
        buyerP = 0; sellerP = -t; q = d.qAt(0);
      } else if (sellerP < 0) {
        // Sellers won't accept less than nothing, so buyers pay the whole tax
        sellerP = 0; buyerP = t; q = qDemanded(d, t);
      }
    }
    if (!(q > EPS)) return { q: 0, buyerP: mb(d, 0), sellerP: mc(s, 0), noTrade: true };
    return { q, buyerP, sellerP };
  }

  // ---- Areas: a polygon, or null when the area has no upper limit ----

  const clean = pts => pts.filter((pt, i) => {
    const prev = pts[(i + pts.length - 1) % pts.length];
    return Math.abs(pt[0] - prev[0]) > EPS || Math.abs(pt[1] - prev[1]) > EPS;
  });

  const area = poly => (poly ? polyArea(poly) : Infinity);
  const raise = (pts, dp) => pts.map(([q, p]) => [q, p + dp]);

  // Points along each curve from quantity a to b, bending where it reaches the quantity axis
  function demandEdge(d, a, b) {
    if (!(b > a)) return [];
    if (d.vertical) return a >= d.q - EPS ? [[a, 0], [b, 0]] : null;
    const zero = isFlat(d) ? Infinity : d.qAt(0);
    return [[a, mb(d, a)], ...(zero > a && zero < b ? [[zero, 0]] : []), [b, mb(d, b)]];
  }

  function supplyEdge(s, a, b) {
    if (!(b > a)) return [];
    if (s.vertical) return b <= s.q + EPS ? [[a, 0], [b, 0]] : null;
    const zero = isFlat(s) ? -Infinity : s.qAt(0);
    return [[a, mc(s, a)], ...(zero > a && zero < b ? [[zero, 0]] : []), [b, mc(s, b)]];
  }

  // Under demand and above a price, over the first q units
  function csPoly(d, q, price) {
    const top = demandEdge(d, 0, q);
    return top && clean([...top, [q, price], [0, price]]);
  }

  // Above supply and below a price, over the first q units
  function psPoly(s, q, price) {
    const bottom = supplyEdge(s, 0, q);
    return bottom && clean([...bottom, [q, price], [0, price]]);
  }

  // Between the curves from quantity a to b. dpD and dpS move them, for social curves.
  function gapPoly(d, s, a, b, dpD = 0, dpS = 0) {
    const top = demandEdge(d, a, b), bottom = supplyEdge(s, a, b);
    return top && bottom && clean([...raise(top, dpD), ...raise(bottom, dpS).reverse()]);
  }

  // A strip from the price axis out to quantity q, between two prices
  function rectPoly(q, p1, p2) {
    if (!(q > 0) || !Number.isFinite(p1) || !Number.isFinite(p2)) return null;
    return clean([[0, p2], [q, p2], [q, p1], [0, p1]]);
  }

  // ---- Markets and policies ----

  function market(d, s) {
    const eq = settle(d, s);
    if (!eq) return null;
    const cs = csPoly(d, eq.q, eq.buyerP), ps = psPoly(s, eq.q, eq.buyerP);
    return { q: eq.q, p: eq.buyerP, noTrade: !!eq.noTrade, csPoly: cs, psPoly: ps, cs: area(cs), ps: area(ps), total: area(cs) + area(ps) };
  }

  // The areas when q units trade with buyers paying buyerP and sellers receiving sellerP.
  // wedge is positive for money the government collects and negative for money it pays.
  function outcome(d, s, base, q, buyerP, sellerP) {
    const cs = csPoly(d, q, buyerP), ps = psPoly(s, q, sellerP);
    const dwl = q < base.q ? gapPoly(d, s, q, base.q) : gapPoly(d, s, base.q, q);
    return {
      q, buyerP, sellerP,
      csPoly: cs, cs: area(cs),
      psPoly: ps, ps: area(ps),
      wedgePoly: rectPoly(q, buyerP, sellerP), wedge: q > 0 ? (buyerP - sellerP) * q : 0,
      dwlPoly: dwl, dwl: area(dwl),
    };
  }

  // A per-unit tax (t above zero) or subsidy (t below zero), and each side's share of it
  function withWedge(d, s, base, t) {
    const eq = settle(d, s, t);
    const out = outcome(d, s, base, eq.q, eq.buyerP, eq.sellerP);
    const shared = t !== 0 && !eq.noTrade && !base.noTrade;
    return {
      ...out,
      noTrade: !!eq.noTrade,
      buyerShare: shared ? (eq.buyerP - base.p) / t : null,
      sellerShare: shared ? (base.p - eq.sellerP) / t : null,
    };
  }

  // What each side gains when a wedge pushes quantity above the market's. These two areas plus the
  // deadweight loss fill the wedge's rectangle exactly.
  function gains(d, s, base, out) {
    const up = demandEdge(d, base.q, out.q) || [], down = supplyEdge(s, base.q, out.q) || [];
    const buyerGainPoly = clean([[0, base.p], [base.q, base.p], ...up, [out.q, out.buyerP], [0, out.buyerP]]);
    const sellerGainPoly = clean([[0, out.sellerP], [out.q, out.sellerP], ...down.reverse(), [base.q, base.p], [0, base.p]]);
    return { buyerGainPoly, sellerGainPoly, buyerGain: polyArea(buyerGainPoly), sellerGain: polyArea(sellerGainPoly) };
  }

  // Price ceiling or floor. Whoever still trades is assumed to be the buyers who value the good most
  // and the sellers with the lowest costs. Returns null when the curves have no equilibrium.
  function priceControl(d, s, kind, rawPrice) {
    const base = market(d, s);
    if (!base) return null;
    const price = Math.max(0, rawPrice);
    const qd = qDemanded(d, price), qs = qSupplied(s, price);
    const binding = !base.noTrade && (kind === 'floor' ? price > base.p + EPS : price < base.p - EPS);
    if (!binding) {
      return {
        ...outcome(d, s, base, base.q, base.p, base.p),
        base, kind, price, binding, qd, qs, excess: 0, transfer: 0, transferPoly: null,
        csShownPoly: base.csPoly, csShownFloor: base.p, psShownPoly: base.psPoly,
      };
    }
    const q = Math.min(qd, qs);
    const hi = Math.max(price, base.p), lo = Math.min(price, base.p);
    const out = outcome(d, s, base, q, price, price);
    return {
      ...out,
      base, kind, price, binding, qd, qs,
      excess: Math.abs(qd - qs),
      // The areas are drawn apart: what each side keeps, and the strip that moves between them
      transfer: (hi - lo) * q,
      transferPoly: rectPoly(q, lo, hi),
      csShownPoly: csPoly(d, q, hi), csShownFloor: hi,
      psShownPoly: psPoly(s, q, lo),
    };
  }

  // ---- Drawing ----

  // Everything needed to keep both curves on screen, plus any extra points
  function marketPoints(d, s, extra = []) {
    const pts = [];
    if (d.vertical) pts.push([d.q * 1.4, 0]);
    else if (isFlat(d)) pts.push([0, d.intercept * 1.4]);
    else pts.push([0, d.evalAt(0)], [d.qAt(0), 0]);
    if (s.vertical) pts.push([s.q * 1.4, 0]);
    else if (isFlat(s)) pts.push([0, s.intercept * 1.4]);
    else pts.push([0, s.evalAt(0)], [s.qAt(0), 0]);
    const eq = settle(d, s);
    if (eq) pts.push([eq.q * 1.3, eq.buyerP * 1.3]);
    // Supply climbs toward the top of the plot, but needn't reach it if that would squash everything else
    const top = Math.max(...pts.map(pt => pt[1]).filter(Number.isFinite), 1);
    const wide = Math.max(eq ? eq.q * 1.5 : 0, !d.vertical && !isFlat(d) ? d.qAt(0) : 0);
    if (!s.vertical && !isFlat(s)) {
      const q = Math.min(s.qAt(top), wide || Infinity);
      pts.push([q, s.evalAt(q)]);
    }
    return [...pts, ...extra];
  }

  // Cut off anything below the quantity axis: social curves can go negative, the plot can't
  function aboveAxis(poly) {
    const out = [];
    poly.forEach((pt, i) => {
      const next = poly[(i + 1) % poly.length];
      if (pt[1] >= 0) out.push(pt);
      if ((pt[1] < 0) !== (next[1] < 0)) out.push([pt[0] + (pt[1] / (pt[1] - next[1])) * (next[0] - pt[0]), 0]);
    });
    return out;
  }

  // Is a point inside a polygon? Counts how many edges a ray going right from the point crosses.
  function inside([x, y], pts) {
    let odd = false;
    pts.forEach(([x1, y1], i) => {
      const [x2, y2] = pts[(i + 1) % pts.length];
      if ((y1 > y) !== (y2 > y) && x < x1 + (y - y1) / (y2 - y1) * (x2 - x1)) odd = !odd;
    });
    return odd;
  }

  // Balance point of a polygon, given in pixels
  function centroid(pts) {
    let sum = 0, x = 0, y = 0;
    pts.forEach(([x1, y1], i) => {
      const [x2, y2] = pts[(i + 1) % pts.length];
      const cross = x1 * y2 - x2 * y1;
      sum += cross; x += (x1 + x2) * cross; y += (y1 + y2) * cross;
    });
    return [x / (3 * sum), y / (3 * sum)];
  }

  // shade(), skipping empty areas and leaving out a label too big for the area. The label sits just
  // above the middle, because the guide to the equilibrium price so often runs through it.
  function fill(svg, poly, cfg, kind, label, dx = 0) {
    if (!poly || poly.length < 3) return;
    const shown = aboveAxis(poly);
    const pixelPts = shown.map(([q, p]) => [plotX(q, cfg), plotY(p, cfg)]);
    const pixels = polyArea(pixelPts);
    if (pixels < 1) return;
    shade(svg, shown, cfg, kind, '');
    const text = label === undefined ? REGIONS[kind].label : label;
    if (!text) return;
    const [cx, cy] = centroid(pixelPts);
    const x = cx + dx, y = cy - 4, half = text.length * 2.8;
    const corners = [[x - half, y - 9], [x + half, y - 9], [x - half, y + 2], [x + half, y + 2]];
    if (!corners.every(pt => inside(pt, pixelPts))) return;
    textBg(svg, x, y, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: REGIONS[kind].color });
  }

  // Consumer surplus on a vertical demand curve has no top, so shade to the top of the plot and say so
  function fillCS(svg, poly, q, price, cfg, label) {
    if (poly) fill(svg, poly, cfg, 'cs', label);
    else fill(svg, rectPoly(q, price, cfg.priceMax), cfg, 'cs', `${label} (no upper limit)`);
  }

  // A line of text just above the plot, clear of the curves and under any panel title
  function note(svg, text, color = C.ink, y = PAD.top - 6) {
    textBg(svg, (PAD.left + W - PAD.right) / 2, y, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: color });
  }

  // Horizontal bracket from q1 to q2 at pixel height y, for shortages and the like
  function span(svg, q1, q2, y, cfg, text, color, above) {
    const x1 = plotX(q1, cfg), x2 = plotX(Math.min(q2, cfg.qtyMax), cfg);
    el('line', { x1, y1: y, x2, y2: y, stroke: color, 'stroke-width': 2.5 }, svg);
    [x1, x2].forEach(x => el('line', { x1: x, y1: y - 5, x2: x, y2: y + 5, stroke: color, 'stroke-width': 2 }, svg));
    textBg(svg, (x1 + x2) / 2, above ? y - 8 : y + 18, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: color });
  }

  // An arrow marking a vertical gap between two prices, or a bracket when there's no room for one
  function gapMark(svg, q, p1, p2, text, cfg, color, side = 'right', dir = 'both') {
    const height = Math.abs(plotY(p1, cfg) - plotY(p2, cfg));
    // A short gap has no room for a stacked label
    const label = height < 80 ? String(text).replace(/\n/g, ' ') : text;
    if (height >= 24) drawVerticalArrow(svg, q, p1, p2, label, cfg, color, side, dir);
    else drawBracket(svg, q, p1, p2, label, cfg, color, side);
  }

  // A price named on the price axis: its value, or a name on conceptual axes
  function axisPrice(svg, p, text, cfg, color) {
    drawInterceptLabels(svg, 0, p, cfg, { color, skipX: true });
    if (cfg.symbolic) el('text', { x: PAD.left - 10, y: plotY(p, cfg) + 4, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 'bold', fill: color }, svg).textContent = text;
  }

  // A dashed box around an area that other shading already fills
  function outline(svg, poly, cfg, color) {
    if (!poly || poly.length < 3) return;
    const pts = [...poly, poly[0]].map(([q, p]) => `${plotX(q, cfg)},${plotY(p, cfg)}`).join(' ');
    el('polyline', { points: pts, fill: 'none', stroke: color, 'stroke-width': 1.5, 'stroke-dasharray': '6,4' }, svg);
  }

  // drawCurve, except a horizontal curve gets its label at the far right, away from the action near
  // the price axis
  function curve(svg, line, cfg, color, label, labelBelow = false) {
    if (!isFlat(line) || !label) { drawCurve(svg, line, cfg, color, label, false, 2.5, labelBelow); return; }
    drawCurve(svg, line, cfg, color, '');
    const y = plotY(line.evalAt(0), cfg);
    const lines = String(label).split('\n').length;
    textBg(svg, W - PAD.right - 6, labelBelow ? y + 18 : y - 8 - (lines - 1) * 17, label, { 'font-size': 14, 'font-weight': 'bold', fill: color, 'text-anchor': 'end' });
  }

  // Supply raised by dp. One that starts on the quantity axis costs nothing up to there, so with
  // the tax on top it runs flat at dp before it starts to climb.
  function drawRaisedSupply(svg, s, dp, cfg, color, label) {
    if (s.vertical) return;
    const raised = shiftLine(s, 0, dp);
    const zero = isFlat(s) ? -Infinity : s.qAt(0);
    if (!(dp > 0 && zero > 0)) { curve(svg, raised, cfg, color, label); return; }
    const qEnd = Math.min(cfg.qtyMax, raised.qAt(cfg.priceMax));
    const pts = [[0, dp], [zero, dp], [qEnd, raised.evalAt(qEnd)]].map(([q, p]) => `${plotX(q, cfg)},${plotY(p, cfg)}`);
    el('polyline', { points: pts.join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5 }, svg);
    // The label sits just above the climbing part, where nothing else tends to be
    const qLabel = zero + (qEnd - zero) * 0.5;
    const lines = String(label).split('\n').length;
    if (label) textBg(svg, plotX(qLabel, cfg) - 10, plotY(raised.evalAt(qLabel), cfg) - 10 - (lines - 1) * 17, label, { 'font-size': 14, 'font-weight': 'bold', fill: color, 'text-anchor': 'end' });
  }

  // Demand moved down. Its label goes low on the curve, clear of the price labels by the axis, on
  // the right or, when another curve runs close on that side, under the curve on the left.
  function drawLoweredDemand(svg, d, dp, cfg, color, label, labelLeft = false) {
    if (d.vertical) return;
    const lowered = shiftLine(d, 0, dp);
    if (isFlat(d) || !label) { curve(svg, lowered, cfg, color, label, true); return; }
    drawCurve(svg, lowered, cfg, color, '');
    const q = Math.max(0, Math.min(lowered.qAt(0), cfg.qtyMax)) * 0.72;
    const x = plotX(q, cfg), y = plotY(lowered.evalAt(q), cfg);
    const text = { 'font-size': 14, 'font-weight': 'bold', fill: color };
    if (labelLeft) textBg(svg, x - 10, y + 14, label, { ...text, 'text-anchor': 'end' });
    else textBg(svg, x + 34, y - 2, label, text);
  }

  // Labels drop their numbers on conceptual axes
  const money = (cfg, text, amount, sep = ': ') => (cfg.symbolic ? text : `${text}${sep}${cfg.pricePrefix}${(+amount).toFixed(2)}`);
  const units = (cfg, text, amount, unit = 'units') => {
    if (cfg.symbolic) return text;
    return Number.isFinite(amount) ? `${text}: ${fmtNum(amount)} ${unit}` : `${text}: no limit`;
  };

  // A readout value, which may have no upper limit
  const show = n => (n === null || n === undefined ? 'n/a' : Number.isFinite(n) ? fmtNum(n) : 'no upper limit');
  const percent = share => (share === null ? 'n/a' : `${fmtNum(share * 100, 1)}%`);

  // Field values for a preset that sets the shared supply and demand inputs
  const sdInputs = ([sq1, sp1, sq2, sp2], [dq1, dp1, dq2, dp2]) => ({
    s0_q1: sq1, s0_p1: sp1, s0_q2: sq2, s0_p2: sp2, d0_q1: dq1, d0_p1: dp1, d0_q2: dq2, d0_p2: dp2,
  });

  return {
    isFlat, mb, mc, qDemanded, qSupplied, settle,
    area, csPoly, psPoly, gapPoly, rectPoly,
    market, outcome, withWedge, gains, priceControl,
    marketPoints, fill, fillCS, note, span, gapMark, axisPrice, outline, curve, drawRaisedSupply, drawLoweredDemand,
    money, units, show, percent, sdInputs,
  };
})();

(() => {
  const Kit = WelfareKit;

  GraphTypes.register({
    id: 'surplus',
    label: 'Surplus',
    group: 'Ch 7 Welfare',
    usesSD: true,
    steps: ['Supply and demand', 'Consumer surplus', 'Producer surplus', 'Total surplus'],
    presets: [
      { label: 'Even split', values: Kit.sdInputs([50, 2, 300, 12], [50, 12, 300, 2]) },
      { label: 'Buyers get more', values: Kit.sdInputs([50, 2, 300, 12], [50, 17, 200, 5]) },
      { label: 'Supply starts on the quantity axis', values: Kit.sdInputs([100, 0, 300, 8], [50, 12, 300, 2]) },
    ],

    compute(v) {
      const base = Kit.market(v.demand, v.supply);
      if (!base) return { none: true };
      return { ...base, eq: { q: base.q, p: base.p } };
    },

    panels(v, m) {
      return [{
        points: Kit.marketPoints(v.demand, v.supply),
        draw(svg, cfg) {
          if (m.none) {
            Kit.curve(svg, v.supply, cfg, C.supply, v.s0Label);
            Kit.curve(svg, v.demand, cfg, C.demand, v.d0Label);
            Kit.note(svg, 'These curves have no single equilibrium', C.policy);
            return;
          }
          // Shading goes in first so the curves sit on top of it
          Kit.fillCS(layer(svg, 2), m.csPoly, m.q, m.p, cfg, 'Consumer surplus');
          Kit.fill(layer(svg, 3), m.psPoly, cfg, 'ps', 'Producer surplus');
          const market = layer(svg, 1);
          Kit.curve(market, v.supply, cfg, C.supply, v.s0Label);
          Kit.curve(market, v.demand, cfg, C.demand, v.d0Label);
          if (!m.noTrade) markPoint(market, m.q, m.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: 'P*' });
          const text = cfg.symbolic || !Number.isFinite(m.total) ? 'Total surplus\n= CS + PS' : `Total surplus\n= CS + PS = ${fmtNum(m.total)}`;
          textBg(layer(svg, 4), plotX(m.q, cfg) + 36, plotY(m.p, cfg) - 2, text, { 'font-size': 12, 'font-weight': 'bold', fill: C.ink });
        },
      }];
    },

    summary(m, v) {
      if (m.none) return [['Equilibrium', 'none']];
      return [
        ['Equilibrium', `Q = ${fmtNum(m.q)}, P = ${v.pricePrefix}${fmtNum(m.p)}`],
        ['Consumer surplus', Kit.show(m.cs)],
        ['Producer surplus', Kit.show(m.ps)],
        ['Total surplus', Kit.show(m.total)],
      ];
    },

    tests: [
      {
        name: 'default market splits surplus evenly',
        check(m, t) {
          t.near(m.eq.q, 175, 'equilibrium quantity');
          t.near(m.eq.p, 7, 'equilibrium price');
          t.near(m.cs, 612.5, 'consumer surplus');
          t.near(m.ps, 612.5, 'producer surplus');
          t.near(m.total, 1225, 'total surplus');
        },
      },
      {
        name: 'supply with a negative price intercept gives a trapezoid of producer surplus',
        v: { supply: lineFromPoints(100, 0, 300, 4), demand: lineFromPoints(0, 10, 500, 0) },
        check(m, t) {
          t.near(m.eq.q, 300, 'equilibrium quantity');
          t.near(m.eq.p, 4, 'equilibrium price');
          t.near(m.cs, 900, 'consumer surplus');
          t.near(m.ps, 800, 'producer surplus');
        },
      },
      {
        // S = 0.04(Q - 100), D = 14 - 0.04Q: Q = 225, P = 5. PS = 5(100 + 225)/2, CS = 225(14 - 5)/2
        name: 'the preset with supply starting on the quantity axis',
        v: { supply: lineFromPoints(100, 0, 300, 8), demand: lineFromPoints(50, 12, 300, 2) },
        check(m, t) {
          t.near(m.q, 225, 'quantity');
          t.near(m.p, 5, 'price');
          t.near(m.ps, 812.5, 'producer surplus');
          t.near(m.cs, 1012.5, 'consumer surplus');
        },
      },
      {
        name: 'steeper demand gives buyers more surplus',
        v: { demand: lineFromPoints(50, 17, 200, 5) },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.cs, 1225, 'consumer surplus');
          t.near(m.ps, 612.5, 'producer surplus');
        },
      },
      {
        name: 'vertical demand: consumer surplus has no upper limit, producer surplus is a triangle',
        v: { demand: verticalLine(100) },
        check(m, t) {
          t.near(m.q, 100, 'quantity');
          t.near(m.p, 4, 'price');
          t.ok(m.cs === Infinity, 'consumer surplus is unbounded');
          t.near(m.ps, 200, 'producer surplus');
        },
      },
      {
        name: 'horizontal demand: buyers get no surplus',
        v: { demand: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.cs, 0, 'consumer surplus');
          t.near(m.ps, 612.5, 'producer surplus');
        },
      },
      {
        // Sellers give up nothing to supply a fixed quantity, so PS is the whole 175 x 7 rectangle
        name: 'vertical supply: producer surplus is a rectangle',
        v: { supply: verticalLine(175) },
        check(m, t) {
          t.near(m.p, 7, 'price');
          t.near(m.ps, 1225, 'producer surplus');
          t.near(m.cs, 612.5, 'consumer surplus');
        },
      },
      {
        name: 'horizontal supply: sellers get no surplus',
        v: { supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.ps, 0, 'producer surplus');
          t.near(m.cs, 612.5, 'consumer surplus');
        },
      },
      {
        name: 'curves that would cross below the axis: the good is free and sellers get nothing',
        v: { demand: lineFromPoints(0, 10, 200, 0), supply: lineFromPoints(300, 0, 400, 4) },
        check(m, t) {
          t.near(m.q, 200, 'quantity');
          t.near(m.p, 0, 'price');
          t.near(m.cs, 1000, 'consumer surplus');
          t.near(m.ps, 0, 'producer surplus');
        },
      },
      {
        name: 'demand entirely below supply: nothing trades',
        v: { demand: lineFromPoints(0, 5, 100, 0), supply: lineFromPoints(0, 10, 100, 20) },
        check(m, t) {
          t.ok(m.noTrade, 'no trade');
          t.near(m.q, 0, 'quantity');
          t.near(m.total, 0, 'total surplus');
        },
      },
      {
        name: 'two vertical curves have no single equilibrium',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'no equilibrium'); },
      },
    ],
  });

  GraphTypes.register({
    id: 'dwl-quantity',
    label: 'DWL: Too Little or Too Much',
    group: 'Ch 7 Welfare',
    usesSD: true,
    steps: ['MB and MC', 'Actual quantity', 'Efficient quantity', 'Deadweight loss'],
    questionStep: 2,
    fields: [
      { id: 'show', label: 'Show', type: 'select', options: [['both', 'Too little and too much'], ['low', 'Too little'], ['high', 'Too much']] },
      { id: 'qLow', label: 'Actual quantity, too little', type: 'number', value: 125 },
      { id: 'qHigh', label: 'Actual quantity, too much', type: 'number', value: 250 },
    ],
    presets: [
      { label: 'Close to efficient', values: { qLow: 150, qHigh: 200 } },
      { label: 'Far from efficient', values: { qLow: 50, qHigh: 300 } },
    ],

    compute(v) {
      const d = v.demand, s = v.supply;
      const base = Kit.market(d, s);
      if (!base) return { none: true };
      const at = raw => {
        const q = Math.max(0, raw);
        const poly = q < base.q ? Kit.gapPoly(d, s, q, base.q) : Kit.gapPoly(d, s, base.q, q);
        const dwl = Kit.area(poly);
        const verdict = Math.abs(q - base.q) < 1e-9 ? 'efficient' : q < base.q ? 'too little' : 'too much';
        return { q, mb: Kit.mb(d, q), mc: Kit.mc(s, q), poly, dwl, surplus: base.total - dwl, verdict };
      };
      return { ...base, low: at(v.qLow), high: at(v.qHigh) };
    },

    panels(v, m) {
      const curves = (svg, cfg) => {
        Kit.curve(svg, v.supply, cfg, C.supply, 'Marginal cost');
        Kit.curve(svg, v.demand, cfg, C.demand, 'Marginal benefit');
      };
      if (m.none) {
        return [{
          points: Kit.marketPoints(v.demand, v.supply),
          draw(svg, cfg) {
            curves(svg, cfg);
            Kit.note(svg, 'These curves have no single efficient quantity', C.policy);
          },
        }];
      }
      const points = Kit.marketPoints(v.demand, v.supply, [m.low, m.high].flatMap(a => [[a.q, a.mb], [a.q, a.mc], [a.q * 1.1, 0]]));
      const panel = a => ({
        points,
        draw(svg, cfg) {
          // Drawn with step 3 instead of as the panel title, which would answer the question
          const verdict = { 'too little': 'Producing too little', 'too much': 'Producing too much', efficient: 'Producing the efficient quantity' }[a.verdict];
          el('text', { x: (PAD.left + W - PAD.right) / 2, y: 28, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold', fill: C.ink }, layer(svg, 3)).textContent = verdict;
          Kit.fill(layer(svg, 4), a.poly, cfg, 'dwl', 'DWL');
          curves(layer(svg, 1), cfg);
          const actual = layer(svg, 2);
          const hasMB = Number.isFinite(a.mb);
          if (hasMB) markPoint(actual, a.q, a.mb, cfg, { qLabel: 'Q1', pLabel: 'MB1', color: C.demand });
          if (Number.isFinite(a.mc)) markPoint(actual, a.q, a.mc, cfg, { qLabel: hasMB ? '' : 'Q1', pLabel: 'MC1', color: C.supply });
          markPoint(layer(svg, 3), m.q, m.p, cfg, { label: 'E', qLabel: 'Q*', pLabel: 'P*' });
          const why = {
            'too little': 'MB > MC: the missing units are worth more than they cost',
            'too much': 'MC > MB: the extra units cost more than they are worth',
            efficient: 'MB = MC: no deadweight loss',
          }[a.verdict];
          Kit.note(layer(svg, 4), why);
        },
      });
      if (v.show === 'low') return [panel(m.low)];
      if (v.show === 'high') return [panel(m.high)];
      return [panel(m.low), panel(m.high)];
    },

    summary(m) {
      if (m.none) return [['Efficient quantity', 'none']];
      return [
        ['Efficient quantity', fmtNum(m.q)],
        ['Total surplus at the efficient quantity', Kit.show(m.total)],
        [`At Q = ${fmtNum(m.low.q)} (${m.low.verdict})`, `DWL ${Kit.show(m.low.dwl)}`],
        [`At Q = ${fmtNum(m.high.q)} (${m.high.verdict})`, `DWL ${Kit.show(m.high.dwl)}`],
      ];
    },

    tests: [
      {
        // MB = 14 - 0.04Q, MC = 0.04Q, Q* = 175. At 125 the gap is 9 - 5. At 250 it is 10 - 4.
        name: 'too little and too much, worked by hand',
        check(m, t) {
          t.near(m.q, 175, 'efficient quantity');
          t.ok(m.low.verdict === 'too little', 'verdict at 125');
          t.near(m.low.mb, 9, 'MB at 125');
          t.near(m.low.mc, 5, 'MC at 125');
          t.near(m.low.dwl, 100, 'DWL at 125 is 50 x 4 / 2');
          t.ok(m.high.verdict === 'too much', 'verdict at 250');
          t.near(m.high.mb, 4, 'MB at 250');
          t.near(m.high.mc, 10, 'MC at 250');
          t.near(m.high.dwl, 225, 'DWL at 250 is 75 x 6 / 2');
        },
      },
      {
        // Integrating MB - MC = 14 - 0.08Q: 14(125) - 0.04(125^2) and 14(250) - 0.04(250^2)
        name: 'total surplus at the actual quantity plus DWL is the efficient total',
        check(m, t) {
          t.near(m.total, 1225, 'efficient total');
          t.near(m.low.surplus, 1125, 'surplus at 125');
          t.near(m.high.surplus, 1000, 'surplus at 250');
        },
      },
      {
        name: 'the efficient quantity has no deadweight loss',
        v: { qLow: 175, qHigh: 175 },
        check(m, t) {
          t.ok(m.low.verdict === 'efficient', 'verdict');
          t.near(m.low.dwl, 0, 'DWL');
          t.near(m.high.dwl, 0, 'DWL');
        },
      },
      {
        name: 'producing nothing loses all the surplus',
        v: { qLow: 0 },
        check(m, t) {
          t.near(m.low.dwl, 1225, 'DWL');
          t.near(m.low.surplus, 0, 'surplus left');
        },
      },
      {
        // MC = 0.04(Q - 100), zero up to Q = 100. Q* = 225, P* = 5.
        // Under MB from 50 to 225: 175 x (12 + 5) / 2 = 1487.5. Under MC: 125 x 5 / 2 = 312.5.
        name: 'MC runs along the axis: the area is no longer a triangle',
        v: { supply: lineFromPoints(100, 0, 300, 8), qLow: 50 },
        check(m, t) {
          t.near(m.q, 225, 'efficient quantity');
          t.near(m.low.mc, 0, 'MC at 50');
          t.near(m.low.mb, 12, 'MB at 50');
          t.near(m.low.dwl, 1175, 'DWL');
          t.near(polyArea(m.low.poly), 1175, 'shaded polygon');
          t.ok(m.low.poly.length === 4, 'the shaded polygon has four corners');
        },
      },
      {
        // MB reaches zero at 350. From 175 to 400, under MC: 225 x (7 + 16) / 2 = 2587.5.
        // Under MB: 175 x 7 / 2 = 612.5.
        name: 'MB runs along the axis: too much past where buyers stop',
        v: { qHigh: 400 },
        check(m, t) {
          t.near(m.high.mb, 0, 'MB at 400');
          t.near(m.high.mc, 16, 'MC at 400');
          t.near(m.high.dwl, 1975, 'DWL');
        },
      },
      {
        // Sellers give up nothing on a vertical MC, so the loss is all the value of the missing units
        name: 'vertical MC: too little is a trapezoid and too much is impossible',
        v: { supply: verticalLine(175) },
        check(m, t) {
          t.near(m.low.dwl, 400, 'DWL at 125 is 50 x (9 + 7) / 2');
          t.ok(m.high.dwl === Infinity, 'no finite cost past a vertical MC');
        },
      },
      {
        name: 'horizontal MB: the loss is a triangle under a flat line',
        v: { demand: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 175, 'efficient quantity');
          t.near(m.low.dwl, 50, 'DWL at 125 is 50 x 2 / 2');
          t.near(m.high.dwl, 112.5, 'DWL at 250 is 75 x 3 / 2');
        },
      },
      {
        name: 'two vertical curves have no efficient quantity',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'no answer'); },
      },
    ],
  });
})();
