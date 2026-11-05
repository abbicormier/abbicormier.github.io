// Ch 4: market equilibrium, surplus and shortage away from it, one and both curves shifting.

(() => {
  const { EPS, direction, isFlat, onAxes, inQuadrant, fmtQty, gapAt, marketPoints, curve, point, shiftArrow, gapBracket, pressureArrow, panelNote, showEq } = DemandSupplyKit;

  const GROUP = 'Ch 4 Equilibrium';
  const shiftWord = dq => (dq > 0 ? 'Shift right' : 'Shift left');
  const eqText = (eq, v) => `Q = ${fmtNum(eq.q, 1)}, P = ${v.pricePrefix}${fmtNum(eq.p)}`;
  const WORD = { 1: 'rises', '-1': 'falls', 0: 'does not change' };

  // Default market in the tests below: supply Q = 25P, demand Q = 350 - 25P, equilibrium (175, $7)

  GraphTypes.register({
    id: 'market-equilibrium',
    label: 'Supply & Demand',
    group: GROUP,
    replaces: 'supply-demand',
    usesSD: true,
    steps: ['Supply and demand', 'Equilibrium'],

    compute(v) {
      const eq = intersect(v.supply, v.demand);
      return { eq, eqOnAxes: onAxes(eq), points: marketPoints([v.supply], [v.demand], [eq]) };
    },

    panels(v, m) {
      return [{
        points: m.points,
        draw(svg, cfg) {
          const curves = layer(svg, 1), result = layer(svg, 2);
          curve(curves, v.supply, cfg, C.supply, v.s0Label);
          curve(curves, v.demand, cfg, C.demand, v.d0Label);
          if (m.eqOnAxes) point(result, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: 'P*' });
          else panelNote(result, m.eq ? 'The curves meet off the axes: no trade' : 'The curves never meet: no equilibrium');
        },
      }];
    },

    summary(m, v) {
      const hidden = v.mode === 'question';
      showEq(m.eqOnAxes && !hidden ? m.eq : null, v.pricePrefix);
      if (hidden) return [];
      if (m.eqOnAxes) return [['Equilibrium', eqText(m.eq, v)]];
      return [['No equilibrium', m.eq ? `the curves meet at ${eqText(m.eq, v)}, off the axes` : 'the curves are parallel and never meet']];
    },

    tests: [
      {
        name: 'default market clears at 175 and $7, with both curves ending on the last ticks',
        check(m, t) {
          t.near(m.eq.q, 175, 'quantity');
          t.near(m.eq.p, 7, 'price');
          const range = rangeFromPoints(m.points);
          t.near(range.qtyMax, 350, 'quantity axis');
          t.near(range.priceMax, 14, 'price axis');
        },
      },
      {
        name: 'vertical supply sets the quantity and demand sets the price',
        v: { supply: lineFromPoints(100, 0, 100, 10) },
        check(m, t) { t.near(m.eq.q, 100, 'quantity'); t.near(m.eq.p, 10, '14 - 0.04 x 100'); },
      },
      {
        name: 'horizontal supply sets the price and demand sets the quantity',
        v: { supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) { t.near(m.eq.p, 7, 'price'); t.near(m.eq.q, 175, '350 - 25 x 7'); },
      },
      {
        name: 'vertical demand sets the quantity and supply sets the price',
        v: { demand: verticalLine(100) },
        check(m, t) { t.near(m.eq.q, 100, 'quantity'); t.near(m.eq.p, 4, '0.04 x 100'); },
      },
      {
        name: 'parallel curves have no equilibrium',
        v: { supply: lineFromPoints(0, 20, 500, 0) },
        check(m, t) { t.ok(m.eq === null, 'no intersection'); t.ok(!m.eqOnAxes, 'nothing to mark'); },
      },
      {
        name: 'curves that meet at a negative quantity are not an equilibrium on the graph',
        v: { supply: lineFromPoints(0, 15, 100, 19) },
        check(m, t) {
          t.near(m.eq.q, -12.5, '15 + 0.04Q = 14 - 0.04Q');
          t.near(m.eq.p, 14.5, 'price');
          t.ok(!m.eqOnAxes, 'off the axes');
        },
      },
    ],
  });

  // The page opens on the original type, whose button the type above now hides
  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
      const btn = document.querySelector('.graph-type-btn[data-type="market-equilibrium"]');
      if (btn && currentType === 'supply-demand') btn.click();
    });
  }

  // ---- Surplus above equilibrium, shortage below it ----

  // What the axes need so a gap shows in full. An unlimited quantity runs to the edge instead.
  const gapPoints = g => [g.qS, g.qD].filter(Number.isFinite).map(q => [q, g.p]);

  // The price on the axis: its value on a numeric graph, a name on a conceptual one
  function priceTag(svg, p, cfg, text, color) {
    if (cfg.symbolic) {
      el('text', { x: plotX(cfg.qtyMin, cfg) - 10, y: plotY(p, cfg) + 4, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 'bold', fill: color }, svg).textContent = text;
    } else {
      drawInterceptLabels(svg, 0, p, cfg, { color, skipX: true });
    }
  }

  GraphTypes.register({
    id: 'surplus-shortage',
    label: 'Surplus & Shortage',
    group: GROUP,
    usesSD: true,
    steps: ['Market at equilibrium', 'A price away from equilibrium', 'Quantity demanded and supplied', 'Surplus or shortage', 'Pressure on the price'],
    questionStep: 2,
    fields: [
      { id: 'show', label: 'Show', type: 'select', options: [['both', 'Both at once'], ['surplus', 'Price above equilibrium'], ['shortage', 'Price below equilibrium']] },
      { id: 'pHigh', label: 'Price above equilibrium', type: 'number', value: 10, step: 0.5 },
      { id: 'pLow', label: 'Price below equilibrium', type: 'number', value: 5, step: 0.5 },
    ],
    presets: [
      { label: 'Surplus', values: { show: 'surplus' } },
      { label: 'Shortage', values: { show: 'shortage' } },
      { label: 'Both', values: { show: 'both' } },
    ],

    compute(v) {
      const eq = intersect(v.supply, v.demand);
      const high = gapAt(v.supply, v.demand, v.pHigh), low = gapAt(v.supply, v.demand, v.pLow);
      const prices = v.show === 'surplus' ? [high] : v.show === 'shortage' ? [low] : [high, low];
      return { eq, eqOnAxes: onAxes(eq), high, low, prices, points: [...marketPoints([v.supply], [v.demand], [eq]), ...prices.flatMap(gapPoints)] };
    },

    panels(v, m) {
      return [{
        points: m.points,
        draw(svg, cfg) {
          const start = layer(svg, 1), priceLines = layer(svg, 2), quantities = layer(svg, 3), gaps = layer(svg, 4), pressure = layer(svg, 5);
          curve(start, v.supply, cfg, C.supply, v.s0Label);
          curve(start, v.demand, cfg, C.demand, v.d0Label);
          if (m.eqOnAxes) point(start, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: 'P*' });
          else panelNote(start, m.eq ? 'The curves meet off the axes' : 'The curves never meet');

          m.prices.forEach((g, i) => {
            const tag = m.prices.length > 1 ? String(i + 1) : '';
            const color = g.kind === 'shortage' ? C.tax : C.policy;
            const money = `${v.pricePrefix}${fmtNum(g.p)}`;
            drawHLine(priceLines, g.p, cfg, color, cfg.symbolic ? '' : `Price = ${money}`);
            if (!m.eqOnAxes || Math.abs(g.p - m.eq.p) > EPS) priceTag(priceLines, g.p, cfg, `P${tag}`, color);

            // Each quantity's name sits on the side of its dot away from the curve running through it
            const above = g.kind === 'shortage';
            const leftIsDemand = g.qD <= g.qS;
            const mark = (q, name, dotColor, isLeft) => {
              if (!Number.isFinite(q)) return;
              // Already named: the equilibrium quantity, or zero at the origin
              if (q < EPS || (m.eqOnAxes && Math.abs(q - m.eq.q) < EPS)) { point(quantities, q, g.p, cfg, { color: dotColor, guides: false }); return; }
              point(quantities, q, g.p, cfg, { qLabel: name, color: dotColor });
              textBg(quantities, plotX(q, cfg) + (isLeft ? -7 : 7), plotY(g.p, cfg) + (above ? -9 : 18), name, { 'font-size': 12, 'font-weight': 'bold', fill: dotColor, 'text-anchor': isLeft ? 'end' : 'start' });
            };
            mark(g.qD, `Qd${tag}`, C.demand, leftIsDemand);
            mark(g.qS, `Qs${tag}`, C.supply, !leftIsDemand);

            if (g.kind === 'none') { panelNote(gaps, 'At this price the market clears'); return; }
            const word = g.kind === 'surplus' ? 'Surplus' : 'Shortage';
            const size = g.gap === Infinity ? 'unlimited' : `${fmtQty(g.gap)} units`;
            const wantUp = g.kind === 'surplus';
            const up = gapBracket(gaps, Math.min(g.qS, g.qD), Math.max(g.qS, g.qD), g.p, cfg, cfg.symbolic ? word : `${word}: ${size}`, wantUp, color);
            // Near the edge of the plot the bracket flips to the arrow's side, so its label moves past it
            if (m.eqOnAxes) pressureArrow(pressure, m.eq.q, g.p, m.eq.p, cfg, `Pushes\nprice ${g.pressure > 0 ? 'up' : 'down'}`, color, up === wantUp ? 0 : 36);
          });
        },
      }];
    },

    summary(m, v) {
      if (v.mode === 'question') return [];
      const rows = m.eqOnAxes ? [['Equilibrium', eqText(m.eq, v)]] : [['No equilibrium', m.eq ? 'the curves meet off the axes' : 'the curves are parallel']];
      m.prices.forEach(g => {
        const money = `${v.pricePrefix}${fmtNum(g.p)}`;
        const quantities = `demanded ${fmtQty(g.qD)}, supplied ${fmtQty(g.qS)}`;
        const result = g.kind === 'none' ? 'the market clears' : `${g.kind} of ${fmtQty(g.gap)}, pushing the price ${g.pressure > 0 ? 'up' : 'down'}`;
        rows.push([`At ${money}`, `${quantities}: ${result}`]);
      });
      return rows;
    },

    tests: [
      {
        name: 'above equilibrium is a surplus pushing down; below is a shortage pushing up',
        check(m, t) {
          t.near(m.high.qS, 250, 'supplied at $10');
          t.near(m.high.qD, 100, 'demanded at $10');
          t.near(m.high.gap, 150, 'surplus');
          t.ok(m.high.kind === 'surplus', 'kind at $10');
          t.near(m.high.pressure, -1, 'pushes down');
          t.near(m.low.qS, 125, 'supplied at $5');
          t.near(m.low.qD, 225, 'demanded at $5');
          t.near(m.low.gap, 100, 'shortage');
          t.ok(m.low.kind === 'shortage', 'kind at $5');
          t.near(m.low.pressure, 1, 'pushes up');
          t.near(m.prices.length, 2, 'both prices shown');
        },
      },
      {
        name: 'one price at a time when asked',
        v: { show: 'shortage' },
        check(m, t) { t.near(m.prices.length, 1, 'one price'); t.ok(m.prices[0].kind === 'shortage', 'shortage'); },
      },
      {
        name: 'the equilibrium price itself has no gap and no pressure',
        v: { pHigh: 7 },
        check(m, t) { t.ok(m.high.kind === 'none', 'clears'); t.near(m.high.gap, 0, 'gap'); t.near(m.high.pressure, 0, 'pressure'); },
      },
      {
        name: 'a "high" price typed below equilibrium is called what it is',
        v: { pHigh: 5 },
        check(m, t) { t.ok(m.high.kind === 'shortage', 'shortage'); t.near(m.high.gap, 100, 'gap'); },
      },
      {
        name: 'above the highest price nobody buys, so quantity demanded is zero and not negative',
        v: { pHigh: 15 },
        check(m, t) { t.near(m.high.qD, 0, 'demanded'); t.near(m.high.qS, 375, 'supplied'); t.near(m.high.gap, 375, 'surplus'); },
      },
      {
        name: 'at a price of zero nothing is supplied and the shortage is all of demand',
        v: { pLow: 0 },
        check(m, t) { t.near(m.low.qS, 0, 'supplied'); t.near(m.low.qD, 350, 'demanded'); t.near(m.low.gap, 350, 'shortage'); },
      },
      {
        name: 'vertical supply: the gap comes only from demand moving',
        v: { supply: lineFromPoints(175, 0, 175, 10) },
        check(m, t) { t.near(m.high.gap, 75, '175 - 100'); t.near(m.low.gap, 50, '225 - 175'); },
      },
      {
        name: 'horizontal supply: unlimited above its price, nothing below',
        v: { supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.ok(m.high.qS === Infinity, 'unlimited at $10');
          t.ok(m.high.kind === 'surplus', 'surplus');
          t.near(m.low.qS, 0, 'nothing at $5');
          t.near(m.low.gap, 225, 'shortage');
        },
      },
      {
        name: 'horizontal supply at its own price supplies what is demanded',
        v: { supply: lineFromPoints(0, 7, 300, 7), pHigh: 7 },
        check(m, t) { t.ok(m.high.kind === 'none', 'clears'); t.near(m.high.qS, 175, 'supplied matches demanded'); },
      },
      {
        name: 'parallel curves have no equilibrium, and the gap is still measured',
        v: { supply: lineFromPoints(0, 20, 500, 0) },
        check(m, t) { t.ok(m.eq === null, 'no equilibrium'); t.near(m.high.qS, 250, '(20 - 10) / 0.04'); t.near(m.high.gap, 150, 'surplus'); },
      },
    ],
  });

  // ---- One curve shifts, built in steps ----

  // Bar along the old price between the two quantities, with its text in the open space to the right.
  // A surplus ending on the new supply curve climbs away from text set below the line; a shortage
  // ending on the new demand curve falls away from text set above it. Ending at the old equilibrium,
  // the two old curves spread apart from there, so the text goes between them past the point's letter.
  function gapBar(svg, g, cfg, text, endsAtEq) {
    const left = plotX(Math.min(g.qS, g.qD, cfg.qtyMax), cfg), right = plotX(Math.min(Math.max(g.qS, g.qD), cfg.qtyMax), cfg);
    const y = plotY(g.p, cfg);
    el('line', { x1: plotX(cfg.qtyMin, cfg), y1: y, x2: left, y2: y, stroke: C.policy, 'stroke-width': 1.5, 'stroke-dasharray': '5,4' }, svg);
    el('line', { x1: left, y1: y, x2: right, y2: y, stroke: C.policy, 'stroke-width': 3.5 }, svg);
    [left, right].forEach(x => el('line', { x1: x, y1: y - 7, x2: x, y2: y + 7, stroke: C.policy, 'stroke-width': 2 }, svg));
    const textX = Math.min(right + (endsAtEq ? 30 : 12), W - PAD.right - 118);
    const textY = endsAtEq ? y - 2 : g.kind === 'surplus' ? y + 15 : y - 17;
    textBg(svg, textX, textY, text, { 'font-size': 12, 'font-weight': 'bold', fill: C.policy });
  }

  GraphTypes.register({
    id: 'curve-shift',
    label: 'Curve Shift',
    group: GROUP,
    replaces: 'shift',
    usesSD: true,
    steps: ['Original market', 'New curve', 'Shortage or surplus at the old price', 'New equilibrium'],
    questionStep: 1,
    fields: [
      { id: 'shiftCurve', label: 'Which curve shifts?', type: 'select', options: [['supply', 'Supply'], ['demand', 'Demand']] },
      { id: 'shiftDir', label: 'Shift direction', type: 'select', options: [['right', 'Right (increase)'], ['left', 'Left (decrease)']] },
      { id: 'shiftAmt', label: 'Shift amount (quantity units)', type: 'number', value: 75 },
      { id: 'shiftLabel', label: 'New curve label (blank for S1 or D1)', type: 'text', value: '' },
      { id: 'shiftEqLabel', label: 'New equilibrium label', type: 'text', value: 'B' },
    ],
    presets: [
      { label: 'Demand increases', values: { shiftCurve: 'demand', shiftDir: 'right' } },
      { label: 'Demand decreases', values: { shiftCurve: 'demand', shiftDir: 'left' } },
      { label: 'Supply increases', values: { shiftCurve: 'supply', shiftDir: 'right' } },
      { label: 'Supply decreases', values: { shiftCurve: 'supply', shiftDir: 'left' } },
    ],

    compute(v) {
      const moved = v.shiftCurve === 'demand' ? 'demand' : 'supply';
      const amt = (v.shiftDir === 'left' ? -1 : 1) * v.shiftAmt;
      const newS = moved === 'supply' ? shiftLine(v.supply, amt) : v.supply;
      const newD = moved === 'demand' ? shiftLine(v.demand, amt) : v.demand;
      const oldLine = moved === 'supply' ? v.supply : v.demand;
      const eq = intersect(v.supply, v.demand), newEq = intersect(newS, newD);
      const eqOnAxes = onAxes(eq), newOnAxes = onAxes(newEq);
      return {
        moved, amt, newS, newD, oldLine, eq, newEq, eqOnAxes, newOnAxes,
        newLine: moved === 'supply' ? newS : newD,
        label: v.shiftLabel || (moved === 'supply' ? 'S1' : 'D1'),
        atOldPrice: eqOnAxes ? gapAt(newS, newD, eq.p) : null,
        priceDir: eqOnAxes && newEq ? direction(newEq.p - eq.p) : null,
        qtyDir: eqOnAxes && newEq ? direction(newEq.q - eq.q) : null,
        noEffect: isFlat(oldLine) && Math.abs(amt) > EPS,
        // Nothing moved, so there is no second curve or second equilibrium to draw
        unchanged: isFlat(oldLine) || Math.abs(amt) < EPS,
        points: [...marketPoints([v.supply, newS], [v.demand, newD], [eq, newEq]), ...(eqOnAxes ? gapPoints(gapAt(newS, newD, eq.p)) : [])],
      };
    },

    panels(v, m) {
      return [{
        points: m.points,
        draw(svg, cfg) {
          const start = layer(svg, 1), moved = layer(svg, 2), gap = layer(svg, 3), after = layer(svg, 4);
          curve(start, v.supply, cfg, C.supply, v.s0Label);
          curve(start, v.demand, cfg, C.demand, v.d0Label);
          if (m.eqOnAxes) point(start, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q0', pLabel: 'P0' });

          const color = m.moved === 'supply' ? C.shiftSupply : C.shiftDemand;
          if (!m.unchanged) curve(moved, m.newLine, cfg, color, m.label);
          if (m.noEffect) panelNote(moved, 'A sideways shift leaves a horizontal curve in place', color);
          else if (Math.abs(m.amt) > EPS) {
            shiftArrow(moved, m.oldLine, m.newLine, cfg, color, shiftWord(m.amt), m.moved === 'supply' ? [0.2, 0.3, 0.15, 0.4, 0.5] : [0.2, 0.15, 0.25, 0.3, 0.4]);
          }

          const g = m.atOldPrice;
          if (g && g.kind !== 'none') {
            const word = g.kind === 'surplus' ? 'Surplus' : 'Shortage';
            const size = g.gap === Infinity ? 'unlimited' : `${fmtQty(g.gap)} units`;
            const head = cfg.symbolic ? word : `${word}: ${size}`;
            if (m.newOnAxes) pressureArrow(gap, (Math.min(g.qS, cfg.qtyMax) + Math.min(g.qD, cfg.qtyMax)) / 2, g.p, m.newEq.p, cfg, '');
            gapBar(gap, g, cfg, `${head}\npushes price ${g.pressure > 0 ? 'up' : 'down'}`, Math.abs(Math.max(g.qS, g.qD) - m.eq.q) < EPS);
          }

          if (m.unchanged) return;
          if (m.newOnAxes) {
            point(after, m.newEq.q, m.newEq.p, cfg, {
              label: v.shiftEqLabel,
              qLabel: m.qtyDir === 0 ? undefined : 'Qnew',
              pLabel: m.priceDir === 0 ? undefined : 'Pnew',
            });
          } else if (m.newEq) panelNote(after, 'The new curves meet off the axes: no trade');
          else panelNote(after, 'The new curves never meet: no equilibrium');
        },
      }];
    },

    summary(m, v) {
      const hidden = v.mode === 'question';
      showEq(hidden ? (m.eqOnAxes ? m.eq : null) : (m.newOnAxes ? m.newEq : null), v.pricePrefix, hidden ? '' : 'New ');
      const rows = [['Original', m.eqOnAxes ? eqText(m.eq, v) : 'no equilibrium on the axes']];
      if (hidden) return rows;
      if (m.atOldPrice) {
        const g = m.atOldPrice;
        rows.push(['At the old price', g.kind === 'none' ? 'no gap' : `${g.kind} of ${fmtQty(g.gap)}, pushing the price ${g.pressure > 0 ? 'up' : 'down'}`]);
      }
      rows.push(['New', m.newOnAxes ? eqText(m.newEq, v) : 'no equilibrium on the axes']);
      if (m.priceDir !== null && m.newOnAxes) rows.push(['Result', `price ${WORD[m.priceDir]}, quantity ${WORD[m.qtyDir]}`]);
      if (m.noEffect) rows.push(['Note', 'A horizontal curve looks the same after a sideways shift']);
      return rows;
    },

    tests: [
      {
        name: 'supply right: surplus at the old price, price falls, quantity rises (the original defaults)',
        check(m, t) {
          t.ok(m.label === 'S1', 'label');
          t.near(m.atOldPrice.gap, 75, 'surplus equals the shift at $7');
          t.ok(m.atOldPrice.kind === 'surplus', 'surplus');
          t.near(m.newEq.p, 5.5, '25P + 75 = 350 - 25P');
          t.near(m.newEq.q, 212.5, 'quantity');
          t.near(m.priceDir, -1, 'price falls');
          t.near(m.qtyDir, 1, 'quantity rises');
        },
      },
      {
        name: 'supply left: shortage at the old price, price rises, quantity falls',
        v: { shiftDir: 'left' },
        check(m, t) {
          t.ok(m.atOldPrice.kind === 'shortage', 'shortage');
          t.near(m.atOldPrice.qS, 100, '25 x 7 - 75');
          t.near(m.atOldPrice.qD, 175, 'demanded');
          t.near(m.newEq.p, 8.5, '25P - 75 = 350 - 25P');
          t.near(m.newEq.q, 137.5, 'quantity');
          t.near(m.priceDir, 1, 'price rises');
          t.near(m.qtyDir, -1, 'quantity falls');
        },
      },
      {
        name: 'demand right: shortage at the old price, price and quantity rise',
        v: { shiftCurve: 'demand' },
        check(m, t) {
          t.ok(m.label === 'D1', 'label');
          t.ok(m.atOldPrice.kind === 'shortage', 'shortage');
          t.near(m.atOldPrice.gap, 75, 'shortage');
          t.near(m.newEq.p, 8.5, '25P = 425 - 25P');
          t.near(m.newEq.q, 212.5, 'quantity');
          t.near(m.priceDir, 1, 'price rises');
          t.near(m.qtyDir, 1, 'quantity rises');
        },
      },
      {
        name: 'demand left: surplus at the old price, price and quantity fall',
        v: { shiftCurve: 'demand', shiftDir: 'left' },
        check(m, t) {
          t.ok(m.atOldPrice.kind === 'surplus', 'surplus');
          t.near(m.atOldPrice.qD, 100, '350 - 175 - 75');
          t.near(m.newEq.p, 5.5, '25P = 275 - 25P');
          t.near(m.newEq.q, 137.5, 'quantity');
          t.near(m.priceDir, -1, 'price falls');
          t.near(m.qtyDir, -1, 'quantity falls');
        },
      },
      {
        name: 'a larger shift, as in the original auto-test',
        v: { shiftAmt: 100 },
        check(m, t) { t.near(m.newEq.p, 5, '25P + 100 = 350 - 25P'); t.near(m.newEq.q, 225, 'quantity'); },
      },
      {
        name: 'a typed curve label wins',
        v: { shiftLabel: 'More sellers' },
        check(m, t) { t.ok(m.label === 'More sellers', 'label'); },
      },
      {
        name: 'a zero shift changes nothing',
        v: { shiftAmt: 0 },
        check(m, t) {
          t.near(m.newEq.q, 175, 'quantity');
          t.ok(m.atOldPrice.kind === 'none', 'no gap');
          t.near(m.priceDir, 0, 'price');
          t.ok(!m.noEffect, 'nothing to explain');
        },
      },
      {
        name: 'demand shifted past the axes leaves no equilibrium on the graph',
        v: { shiftCurve: 'demand', shiftDir: 'left', shiftAmt: 400 },
        check(m, t) {
          t.near(m.newEq.q, -25, '25P = -50 - 25P');
          t.near(m.newEq.p, -1, 'price');
          t.ok(!m.newOnAxes, 'off the axes');
          t.ok(!inQuadrant(m.newLine), 'the curve itself is gone');
          t.near(m.atOldPrice.qD, 0, 'nothing demanded at $7, not a negative amount');
        },
      },
      {
        name: 'supply shifted far left stays on the graph but no longer meets demand',
        v: { shiftDir: 'left', shiftAmt: 1000 },
        check(m, t) {
          t.near(m.newEq.q, -325, '25P - 1000 = 350 - 25P');
          t.ok(!m.newOnAxes, 'off the axes');
          t.ok(rangeFromPoints(m.points).priceMax >= 40 - 1e-6, 'the axis reaches where the new curve starts');
        },
      },
      {
        name: 'vertical supply and more demand: price alone moves',
        v: { supply: lineFromPoints(100, 0, 100, 10), shiftCurve: 'demand' },
        check(m, t) {
          t.near(m.eq.p, 10, 'before');
          t.near(m.newEq.p, 13, '14 - 0.04 x (100 - 75)');
          t.near(m.newEq.q, 100, 'quantity');
          t.near(m.qtyDir, 0, 'no quantity change');
          t.near(m.atOldPrice.gap, 75, 'shortage at $10');
        },
      },
      {
        name: 'vertical supply shifted: quantity moves by the full amount',
        v: { supply: lineFromPoints(100, 0, 100, 10) },
        check(m, t) { t.near(m.newEq.q, 175, 'quantity'); t.near(m.newEq.p, 7, '14 - 0.04 x 175'); },
      },
      {
        name: 'horizontal supply and more demand: quantity alone moves, with no gap to clear',
        v: { supply: lineFromPoints(0, 7, 300, 7), shiftCurve: 'demand' },
        check(m, t) {
          t.near(m.newEq.p, 7, 'price');
          t.near(m.newEq.q, 250, '425 - 25 x 7');
          t.near(m.priceDir, 0, 'price unchanged');
          t.ok(m.atOldPrice.kind === 'none', 'sellers meet demand at their price');
        },
      },
      {
        name: 'a horizontal curve shifted sideways stays put, and says so',
        v: { supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) { t.ok(m.noEffect, 'flagged'); t.ok(m.unchanged, 'no second curve to draw'); t.near(m.newEq.q, 175, 'same equilibrium'); },
      },
      {
        name: 'vertical demand and more supply: price alone falls',
        v: { demand: verticalLine(100) },
        check(m, t) { t.near(m.eq.p, 4, 'before'); t.near(m.newEq.p, 1, '0.04 x (100 - 75)'); t.near(m.qtyDir, 0, 'no quantity change'); },
      },
      {
        name: 'parallel curves have nothing to compare',
        v: { supply: lineFromPoints(0, 20, 500, 0) },
        check(m, t) { t.ok(m.eq === null, 'no equilibrium'); t.ok(m.atOldPrice === null, 'no old price'); t.ok(m.priceDir === null, 'no direction'); },
      },
      {
        name: 'a market off the axes can shift onto them, with no old equilibrium to compare',
        // Supply P = 15 + 0.04Q meets demand at Q = -12.5. Demand right 100 gives P = 18 - 0.04Q.
        v: { supply: lineFromPoints(0, 15, 100, 19), shiftCurve: 'demand', shiftAmt: 100 },
        check(m, t) {
          t.ok(!m.eqOnAxes, 'starts off the axes');
          t.ok(m.newOnAxes, 'ends on them');
          t.near(m.newEq.q, 37.5, '15 + 0.04Q = 18 - 0.04Q');
          t.near(m.newEq.p, 16.5, 'price');
          t.ok(m.priceDir === null, 'no direction claimed');
          t.ok(m.atOldPrice === null, 'no old price');
        },
      },
    ],
  });

  // ---- Both curves shift, showing every outcome the sizes can produce ----

  // What every case agrees on is certain. If the cases disagree, the variable is ambiguous.
  function certainty(cases, key) {
    if (cases.some(c => c[key] === null)) return { status: 'none', dir: null };
    const dirs = cases.map(c => c[key]);
    if (dirs.includes(1) && dirs.includes(-1)) return { status: 'ambiguous', dir: null };
    return { status: 'certain', dir: dirs.includes(1) ? 1 : dirs.includes(-1) ? -1 : 0 };
  }

  function certaintyText(name, result, cases, key) {
    if (result.status === 'none') return 'no equilibrium to compare';
    if (result.status === 'certain') return `CERTAIN: ${name} ${WORD[result.dir]} in every case`;
    const list = cases.map(c => `${WORD[c[key]]} when ${c.when}`).join(', ');
    return `AMBIGUOUS: ${name} ${list}`;
  }

  GraphTypes.register({
    id: 'both-shift',
    label: 'Both Curves Shift',
    group: GROUP,
    usesSD: true,
    steps: ['Original market', 'Demand shifts', 'Supply shifts', 'New equilibrium'],
    questionStep: 1,
    fields: [
      { id: 'demandDir', label: 'Demand', type: 'select', options: [['right', 'Increases (shift right)'], ['left', 'Decreases (shift left)']] },
      { id: 'supplyDir', label: 'Supply', type: 'select', options: [['right', 'Increases (shift right)'], ['left', 'Decreases (shift left)']] },
      { id: 'bigAmt', label: 'Size of the larger shift (quantity units)', type: 'number', value: 100, min: 0 },
      { id: 'smallAmt', label: 'Size of the smaller shift (quantity units)', type: 'number', value: 50, min: 0 },
      { id: 'showBalance', label: 'Include the panel where the shifts balance', type: 'checkbox', value: true },
      { id: 'newEqLabel', label: 'New equilibrium label', type: 'text', value: 'B' },
    ],
    presets: [
      { label: 'Both increase', values: { demandDir: 'right', supplyDir: 'right' } },
      { label: 'Both decrease', values: { demandDir: 'left', supplyDir: 'left' } },
      { label: 'Demand up, supply down', values: { demandDir: 'right', supplyDir: 'left' } },
      { label: 'Demand down, supply up', values: { demandDir: 'left', supplyDir: 'right' } },
    ],

    compute(v) {
      const dSign = v.demandDir === 'left' ? -1 : 1, sSign = v.supplyDir === 'left' ? -1 : 1;
      const same = dSign === sSign;
      const hi = Math.max(Math.abs(v.bigAmt), Math.abs(v.smallAmt));
      const typedLo = Math.min(Math.abs(v.bigAmt), Math.abs(v.smallAmt));
      // Equal sizes would make all three panels the same picture
      const lo = typedLo < hi ? typedLo : hi / 2;
      const mid = (hi + lo) / 2;

      // Opposite shifts cancel in quantity only if supply moves b/e times as far as demand, where b and e
      // are how much quantity supplied and demanded respond to price. Same-direction shifts always
      // cancel in price at equal sizes. Vertical and horizontal curves have no ratio to use.
      const b = 1 / v.supply.slope, e = -1 / v.demand.slope;
      const scale = !same && b > 0 && e > 0 && Number.isFinite(b) && Number.isFinite(e) ? b / e : 1;

      const eq = intersect(v.supply, v.demand);
      const cases = [
        { key: 'demand', title: 'Demand shift outweighs supply', when: 'the demand shift outweighs supply', dAmt: hi, sAmt: lo * scale },
        { key: 'supply', title: 'Supply shift outweighs demand', when: 'the supply shift outweighs demand', dAmt: lo, sAmt: hi * scale },
        { key: 'balance', title: 'The shifts balance', when: 'the shifts balance', dAmt: mid, sAmt: mid * scale },
      ].map(c => {
        const newD = shiftLine(v.demand, dSign * c.dAmt), newS = shiftLine(v.supply, sSign * c.sAmt);
        const newEq = intersect(newS, newD);
        return {
          ...c, newD, newS, newEq,
          newOnAxes: onAxes(newEq),
          priceDir: onAxes(eq) && newEq ? direction(newEq.p - eq.p) : null,
          qtyDir: onAxes(eq) && newEq ? direction(newEq.q - eq.q) : null,
        };
      });
      return {
        same, scale, eq, cases, hi, lo,
        eqOnAxes: onAxes(eq),
        price: certainty(cases, 'priceDir'),
        quantity: certainty(cases, 'qtyDir'),
        points: marketPoints(
          [v.supply, ...cases.map(c => c.newS)],
          [v.demand, ...cases.map(c => c.newD)],
          [eq, ...cases.map(c => c.newEq)],
        ),
      };
    },

    panels(v, m) {
      const shown = v.showBalance ? m.cases : m.cases.filter(c => c.key !== 'balance');
      return shown.map(c => ({
        title: c.title,
        points: m.points,
        draw(svg, cfg) {
          const start = layer(svg, 1), demandMove = layer(svg, 2), supplyMove = layer(svg, 3), after = layer(svg, 4);
          curve(start, v.supply, cfg, C.supply, v.s0Label);
          curve(start, v.demand, cfg, C.demand, v.d0Label);
          if (m.eqOnAxes) point(start, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q0', pLabel: 'P0' });

          const dq = (v.demandDir === 'left' ? -1 : 1) * c.dAmt, sq = (v.supplyDir === 'left' ? -1 : 1) * c.sAmt;
          const dMoves = !isFlat(v.demand) && Math.abs(dq) > EPS, sMoves = !isFlat(v.supply) && Math.abs(sq) > EPS;
          if (dMoves) curve(demandMove, c.newD, cfg, C.shiftDemand, 'D1');
          if (sMoves) curve(supplyMove, c.newS, cfg, C.shiftSupply, 'S1');
          if (dMoves) shiftArrow(demandMove, v.demand, c.newD, cfg, C.shiftDemand, shiftWord(dq), [0.15, 0.2, 0.25, 0.3, 0.4]);
          if (sMoves) shiftArrow(supplyMove, v.supply, c.newS, cfg, C.shiftSupply, shiftWord(sq), [0.12, 0.2, 0.3, 0.4]);

          if (c.newOnAxes && (dMoves || sMoves)) {
            point(after, c.newEq.q, c.newEq.p, cfg, {
              label: v.newEqLabel,
              qLabel: c.qtyDir === 0 ? undefined : 'Qnew',
              pLabel: c.priceDir === 0 ? undefined : 'Pnew',
            });
          }
          const note = !c.newEq ? 'The new curves never meet'
            : !c.newOnAxes ? 'The new curves meet off the axes: no trade'
              : c.priceDir === null ? 'No original equilibrium to compare'
                : `Price ${WORD[c.priceDir]}, quantity ${WORD[c.qtyDir]}`;
          panelNote(after, note);
        },
      }));
    },

    summary(m, v) {
      if (v.mode === 'question') return m.eqOnAxes ? [['Original', eqText(m.eq, v)]] : [];
      const rows = [
        ['Price', certaintyText('price', m.price, m.cases, 'priceDir')],
        ['Quantity', certaintyText('quantity', m.quantity, m.cases, 'qtyDir')],
      ];
      m.cases.forEach(c => {
        if (c.newOnAxes) rows.push([c.title, eqText(c.newEq, v)]);
      });
      if (m.cases.some(c => c.newEq && !c.newOnAxes)) rows.push(['Note', 'In at least one case the new curves meet off the axes, so nothing trades there']);
      if (Math.abs(m.scale - 1) > EPS) {
        rows.push(['Note', `With these slopes, supply must shift ${fmtNum(m.scale)} times as far as demand for quantity to stay put, so supply's shifts are scaled by that much`]);
      }
      return rows;
    },

    tests: [
      {
        name: 'both increase: quantity certain to rise, price depends on the bigger shift',
        check(m, t) {
          const [dem, sup, bal] = m.cases;
          t.near(dem.newEq.p, 8, '25P + 50 = 450 - 25P');
          t.near(dem.newEq.q, 250, 'quantity');
          t.near(sup.newEq.p, 6, '25P + 100 = 400 - 25P');
          t.near(sup.newEq.q, 250, 'quantity');
          t.near(bal.newEq.p, 7, '25P + 75 = 425 - 25P');
          t.near(bal.newEq.q, 250, 'quantity');
          t.ok(m.price.status === 'ambiguous', 'price is ambiguous');
          t.ok(m.quantity.status === 'certain', 'quantity is certain');
          t.near(m.quantity.dir, 1, 'quantity rises');
        },
      },
      {
        name: 'both decrease: quantity certain to fall, price depends on the bigger shift',
        v: { demandDir: 'left', supplyDir: 'left' },
        check(m, t) {
          const [dem, sup, bal] = m.cases;
          t.near(dem.newEq.p, 6, '25P - 50 = 250 - 25P');
          t.near(dem.newEq.q, 100, 'quantity');
          t.near(sup.newEq.p, 8, '25P - 100 = 300 - 25P');
          t.near(sup.newEq.q, 100, 'quantity');
          t.near(bal.newEq.p, 7, '25P - 75 = 275 - 25P');
          t.ok(m.price.status === 'ambiguous', 'price is ambiguous');
          t.near(m.quantity.dir, -1, 'quantity falls');
        },
      },
      {
        name: 'demand up, supply down: price certain to rise, quantity depends on the bigger shift',
        v: { supplyDir: 'left' },
        check(m, t) {
          const [dem, sup, bal] = m.cases;
          t.near(dem.newEq.p, 10, '25P - 50 = 450 - 25P');
          t.near(dem.newEq.q, 200, 'quantity');
          t.near(sup.newEq.p, 10, '25P - 100 = 400 - 25P');
          t.near(sup.newEq.q, 150, 'quantity');
          t.near(bal.newEq.q, 175, 'quantity unchanged');
          t.ok(m.quantity.status === 'ambiguous', 'quantity is ambiguous');
          t.ok(m.price.status === 'certain', 'price is certain');
          t.near(m.price.dir, 1, 'price rises');
        },
      },
      {
        name: 'demand down, supply up: price certain to fall, quantity depends on the bigger shift',
        v: { demandDir: 'left' },
        check(m, t) {
          const [dem, sup, bal] = m.cases;
          t.near(dem.newEq.p, 4, '25P + 50 = 250 - 25P');
          t.near(dem.newEq.q, 150, 'quantity');
          t.near(sup.newEq.p, 4, '25P + 100 = 300 - 25P');
          t.near(sup.newEq.q, 200, 'quantity');
          t.near(bal.newEq.q, 175, 'quantity unchanged');
          t.ok(m.quantity.status === 'ambiguous', 'quantity is ambiguous');
          t.near(m.price.dir, -1, 'price falls');
        },
      },
      {
        name: 'unequal slopes: the balancing panel still leaves quantity exactly unchanged',
        // Demand Q = 300 - 20P, supply Q = 10P, equilibrium (100, $10). Balance needs supply to move half as far.
        v: { demand: lineFromPoints(0, 15, 300, 0), supply: lineFromPoints(0, 0, 100, 10), supplyDir: 'left', bigAmt: 40, smallAmt: 20 },
        check(m, t) {
          const [dem, sup, bal] = m.cases;
          t.near(m.scale, 0.5, 'scale');
          t.near(dem.sAmt, 10, 'supply shift when demand outweighs');
          t.near(dem.newEq.q, 106.667, '10P - 10 = 340 - 20P', 1e-3);
          t.near(sup.newEq.q, 93.333, '10P - 20 = 320 - 20P', 1e-3);
          t.near(bal.newEq.q, 100, '10P - 15 = 330 - 20P');
          t.near(bal.newEq.p, 11.5, 'price');
          t.ok(m.quantity.status === 'ambiguous', 'quantity is ambiguous');
          t.near(m.price.dir, 1, 'price rises');
        },
      },
      {
        name: 'equal sizes typed in still show three different outcomes',
        v: { bigAmt: 75, smallAmt: 75 },
        check(m, t) {
          t.near(m.lo, 37.5, 'the smaller shift is halved');
          t.ok(m.price.status === 'ambiguous', 'price is ambiguous');
        },
      },
      {
        name: 'sizes typed the wrong way round work the same',
        v: { bigAmt: 50, smallAmt: 100 },
        check(m, t) { t.near(m.cases[0].newEq.p, 8, 'demand still gets the larger shift'); },
      },
      {
        name: 'zero shifts change nothing and nothing is ambiguous',
        v: { bigAmt: 0, smallAmt: 0 },
        check(m, t) {
          t.near(m.cases[0].newEq.q, 175, 'quantity');
          t.ok(m.price.status === 'certain', 'price is certain');
          t.near(m.price.dir, 0, 'unchanged');
          t.near(m.quantity.dir, 0, 'unchanged');
        },
      },
      {
        name: 'vertical supply removes the ambiguity: quantity follows supply alone',
        v: { supply: lineFromPoints(175, 0, 175, 10), supplyDir: 'left' },
        check(m, t) {
          t.near(m.cases[0].newEq.q, 125, '175 - 50');
          t.near(m.cases[1].newEq.q, 75, '175 - 100');
          t.near(m.cases[0].newEq.p, 13, '14 - 0.04 x (125 - 100)');
          t.ok(m.quantity.status === 'certain', 'quantity is certain here');
          t.near(m.quantity.dir, -1, 'quantity falls');
          t.near(m.price.dir, 1, 'price rises');
        },
      },
      {
        name: 'horizontal supply removes the ambiguity: price stays, quantity follows demand alone',
        v: { supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.cases[0].newEq.q, 275, '450 - 25 x 7');
          t.near(m.cases[1].newEq.q, 225, '400 - 25 x 7');
          t.ok(m.price.status === 'certain', 'price is certain here');
          t.near(m.price.dir, 0, 'price unchanged');
          t.near(m.quantity.dir, 1, 'quantity rises');
        },
      },
      {
        name: 'vertical demand: quantity follows demand alone',
        v: { demand: verticalLine(100), supplyDir: 'left' },
        check(m, t) {
          t.near(m.cases[0].newEq.q, 200, '100 + 100');
          t.near(m.cases[1].newEq.q, 150, '100 + 50');
          t.near(m.quantity.dir, 1, 'quantity rises');
          t.near(m.price.dir, 1, 'price rises');
        },
      },
      {
        name: 'a market that starts off the axes has nothing to compare, so nothing is claimed',
        v: { supply: lineFromPoints(0, 15, 100, 19) },
        check(m, t) { t.ok(!m.eqOnAxes, 'starts off the axes'); t.ok(m.price.status === 'none', 'price'); t.ok(m.quantity.status === 'none', 'quantity'); },
      },
      {
        name: 'parallel curves have no equilibrium, so nothing is claimed',
        v: { supply: lineFromPoints(0, 20, 500, 0) },
        check(m, t) { t.ok(m.eq === null, 'no equilibrium'); t.ok(m.price.status === 'none', 'price'); t.ok(m.quantity.status === 'none', 'quantity'); },
      },
      {
        name: 'shifts past the axes are flagged rather than plotted',
        v: { demandDir: 'left', supplyDir: 'left', bigAmt: 400, smallAmt: 300 },
        check(m, t) {
          t.near(m.cases[0].newEq.q, -175, '25P - 300 = -50 - 25P');
          t.near(m.cases[0].newEq.p, 5, 'price');
          t.ok(!m.cases[0].newOnAxes, 'off the axes');
          t.ok(m.eqOnAxes, 'the original market is still fine');
        },
      },
    ],
  });
})();
