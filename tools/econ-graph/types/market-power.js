// Ch 14 and the supplement: firm demand, marginal revenue, market power, monopoly.

(() => {
  const { cubicCosts, priceSetter, linearMarket, marketSpots, areaName, marketFields, costFields, finiteMax, pin, tag, nameLine, priceLine, arrow, costLine, rectangle, shadeRect, headline } = FirmKit;
  // MR is drawn in demand's family of colors, and well apart from MC's red
  const MR_COLOR = C.shiftDemand;
  const money = (v, n) => `${v.pricePrefix}${fmtNum(n)}`;
  const signedMoney = (v, n) => `${n < 0 ? '-' : ''}${v.pricePrefix}${fmtNum(Math.abs(n))}`;

  const demandFields = (A, B) => [
    { type: 'header', label: 'Demand: P = top - slope x Q' },
    { id: 'demandTop', label: 'Price at zero quantity', type: 'number', value: A, step: 1 },
    { id: 'demandSlope', label: 'Demand slope', type: 'number', value: B, step: 0.1 },
    { type: 'header', label: 'Costs' },
  ];

  // With flat demand, D and MR are one line and take one name
  function drawDemandMR(svg, m, cfg) {
    drawCurve(svg, m.demand, cfg, C.demand, undefined);
    nameLine(svg, m.demand, cfg, m.B > 0 ? 'D' : 'D = MR', C.demand);
    if (m.B > 0) {
      drawCurve(svg, m.mr, cfg, MR_COLOR, undefined);
      nameLine(svg, m.mr, cfg, 'MR', MR_COLOR);
    }
  }

  // Quantity range for a firm with linear demand: all of MR and the interesting part of demand
  const firmQEnd = (A, B, costs, q) => {
    const wide = Math.max(2.2 * costs.acMinQ, 1.3 * q);
    return B > 0 ? Math.min(A / B, wide) : wide;
  };

  // ---- Firm demand across market structures ----

  GraphTypes.register({
    id: 'firm-demand-structures',
    label: 'Firm Demand by Market Structure',
    group: 'Competition and Monopoly',
    cols: 2,
    steps: ['The going price', 'Price taker', 'Lower and higher market power', 'Monopolist'],
    fields: [
      { type: 'header', label: 'Market demand and the going price' },
      { id: 'marketTop', label: 'Market: price at zero quantity', type: 'number', value: 30, step: 1 },
      { id: 'marketQ', label: 'Market: quantity at zero price', type: 'number', value: 100, step: 10 },
      { id: 'price', label: 'Going price', type: 'number', value: 12, step: 1 },
      { type: 'header', label: 'Firms at the going price' },
      { id: 'qTaker', label: 'Price taker: quantity', type: 'number', value: 5 },
      { id: 'qLow', label: 'Lower market power: quantity', type: 'number', value: 10 },
      { id: 'slopeLow', label: 'Lower market power: demand slope', type: 'number', value: 0.14, step: 0.01 },
      { id: 'qHigh', label: 'Higher market power: quantity', type: 'number', value: 30 },
      { id: 'slopeHigh', label: 'Higher market power: demand slope', type: 'number', value: 0.25, step: 0.01 },
    ],

    compute(v) {
      const Qz = v.marketQ > 0 ? v.marketQ : 1;
      const market = lineFromPoints(0, v.marketTop, Qz, 0);
      const qMonopoly = Math.max(0, market.qAt(v.price));
      const firm = (q, slope) => lineFromPoints(q, v.price, q + 1, v.price - Math.abs(slope));
      // Elasticity at the going price, with the slope in dollars per unit
      const elasticity = (slope, q) => (slope !== 0 && q > 0 ? (1 / Math.abs(slope)) * (v.price / q) : Infinity);
      return {
        market, qMonopoly, Qz,
        low: firm(v.qLow, v.slopeLow),
        high: firm(v.qHigh, v.slopeHigh),
        taker: lineFromPoints(0, v.price, 1, v.price),
        eLow: elasticity(v.slopeLow, v.qLow),
        eHigh: elasticity(v.slopeHigh, v.qHigh),
        eMonopoly: qMonopoly > 0 ? (Qz / v.marketTop) * (v.price / qMonopoly) : Infinity,
      };
    },

    panels(v, m) {
      // One scale throughout, because steepness is the point of the comparison
      const points = [[m.Qz, finiteMax(v.marketTop, v.price * 1.2)]];
      const panel = (title, step, line, q, name) => ({
        title,
        y: 'Price',
        points,
        draw(svg, cfg) {
          const start = layer(svg, 1), own = layer(svg, step);
          priceLine(start, v.price, cfg, C.guide, null, { dashed: true, width: 1, pLabel: 'P' });
          drawCurve(own, line, cfg, C.demand, undefined);
          pin(own, q, v.price, cfg, { guideP: false, qLabel: 'q' });
          if (line === m.taker) tag(own, cfg.qtyMax, v.price, cfg, name, { color: C.demand, anchor: 'end', dx: -6, dy: -8 });
          else nameLine(own, line, cfg, name, C.demand);
        },
      });
      return [
        panel('Price taker: flat', 2, m.taker, v.qTaker, 'D = P = MR'),
        panel('Lower market power: flatter', 3, m.low, v.qLow, 'Firm demand'),
        panel('Higher market power: steeper', 3, m.high, v.qHigh, 'Firm demand'),
        panel('Monopolist', 4, m.market, m.qMonopoly, 'D = market demand'),
      ];
    },

    summary(m) {
      const show = e => (Number.isFinite(e) ? fmtNum(e) : 'infinite');
      return [
        ['Elasticity at the going price: price taker', 'infinite'],
        ['Lower power', show(m.eLow)],
        ['Higher power', show(m.eHigh)],
        ['Monopolist', show(m.eMonopoly)],
      ];
    },

    tests: [
      {
        name: 'elasticity falls as market power rises: (1/0.14)(12/10), (1/0.25)(12/30), (100/30)(12/60)',
        check(m, t) {
          t.near(m.eLow, 8.5714286, 'lower power', 1e-5);
          t.near(m.eHigh, 1.6, 'higher power');
          t.near(m.eMonopoly, 0.6666667, 'monopolist', 1e-5);
          t.ok(m.eLow > m.eHigh && m.eHigh > m.eMonopoly, 'ordered');
          t.near(m.qMonopoly, 60, 'market demand at the going price: 30 - 0.3Q = 12');
        },
      },
      {
        name: 'the demand curves are ordered by steepness, and the monopolist has the market demand',
        check(m, t) {
          t.near(m.taker.slope, 0, 'flat');
          t.near(m.low.slope, -0.14, 'flatter');
          t.near(m.high.slope, -0.25, 'steeper');
          t.near(m.market.slope, -0.3, 'market demand');
          t.ok(Math.abs(m.low.slope) < Math.abs(m.high.slope) && Math.abs(m.high.slope) < Math.abs(m.market.slope), 'ordered');
        },
      },
      {
        name: 'no firm with market power can outsell the market, down to where its demand hits zero',
        check(m, t) {
          [m.low, m.high].forEach(line => {
            const zero = line.qAt(0);
            for (let i = 0; i <= 20; i++) {
              const q = zero * i / 20;
              t.ok(line.evalAt(q) <= m.market.evalAt(q) + 1e-9, `firm price at Q = ${q} is above the market's`);
            }
          });
        },
      },
      {
        name: 'a going price above the market top leaves the monopolist at zero',
        v: { price: 40 },
        check(m, t) {
          t.near(m.qMonopoly, 0, 'quantity');
          t.ok(!Number.isFinite(m.eMonopoly), 'elasticity undefined at zero quantity');
        },
      },
      {
        name: 'a zero slope is a flat firm demand, with infinite elasticity',
        v: { slopeLow: 0 },
        check(m, t) {
          t.near(m.low.slope, 0, 'flat');
          t.ok(!Number.isFinite(m.eLow), 'infinite');
        },
      },
    ],
  });

  // ---- Marginal revenue from a schedule, and the two effects of one price cut ----

  GraphTypes.register({
    id: 'mr-from-demand',
    label: 'MR from a Demand Schedule',
    group: 'Ch 14 Monopoly',
    steps: ['Demand and its schedule', 'Total and marginal revenue', 'The MR curve', 'Output and discount effects'],
    fields: [
      { id: 'demandTop', label: 'Price at zero quantity', type: 'number', value: 10, step: 1 },
      { id: 'priceDrop', label: 'Price falls per row', type: 'number', value: 1, step: 0.5 },
      { id: 'qtyStep', label: 'Quantity rises per row', type: 'number', value: 1 },
      { id: 'cutRow', label: 'Price cut starts from row (0 is the first)', type: 'number', value: 4 },
    ],
    presets: [
      { label: 'Revenue rises', values: { cutRow: 2 } },
      { label: 'Revenue barely rises', values: { cutRow: 4 } },
      { label: 'Revenue falls', values: { cutRow: 7 } },
    ],

    compute(v) {
      const A = v.demandTop, drop = Math.abs(v.priceDrop), s = v.qtyStep > 0 ? v.qtyStep : 1;
      const B = drop / s;
      const rowCount = drop > 0 ? Math.max(2, Math.min(20, Math.floor(A / drop + 1e-9)) + 1) : 11;
      const rows = [];
      for (let i = 0; i < rowCount; i++) {
        const q = i * s, p = Math.max(0, A - i * drop), tr = q * p;
        rows.push({ q, p, tr, mr: i > 0 ? (tr - rows[i - 1].tr) / s : null, midQ: i > 0 ? q - s / 2 : null });
      }
      const k = FirmKit.clamp(Math.round(v.cutRow) || 0, 0, rowCount - 2);
      const from = rows[k], to = rows[k + 1];
      const output = to.p * (to.q - from.q), discount = (from.p - to.p) * from.q;
      return {
        A, B, s, rows, k, from, to, output, discount,
        change: output - discount,
        demand: lineFromPoints(0, A, 1, A - B),
        mrLine: lineFromPoints(0, A, 1, A - 2 * B),
        outputPoly: [[from.q, to.p], [to.q, to.p], [to.q, 0], [from.q, 0]],
        discountPoly: from.q > 0 ? rectangle(from.q, from.p, to.p) : null,
      };
    },

    panels(v, m) {
      const qHi = m.B > 0 ? m.A / m.B : m.rows[m.rows.length - 1].q;
      return [{
        y: 'Price and marginal revenue',
        // Flat demand would run behind the schedule, so it gets more room above
        points: [[qHi, m.B > 0 ? m.A : 1.9 * m.A]],
        draw(svg, cfg) {
          const effects = layer(svg, 4);
          if (m.discountPoly) shade(effects, m.discountPoly, cfg, 'loss', '');
          shade(effects, m.outputPoly, cfg, 'gain', '');
          const start = layer(svg, 1), revenue = layer(svg, 2), curve = layer(svg, 3), effectTop = layer(svg, 4);

          drawCurve(start, m.demand, cfg, C.demand, undefined);
          nameLine(start, m.demand, cfg, m.B > 0 ? 'D' : 'D = MR', C.demand);
          m.rows.forEach(r => el('circle', { cx: plotX(r.q, cfg), cy: plotY(r.p, cfg), r: 3.5, fill: C.demand }, start));

          // MR belongs between rows, so its dots sit at the midpoints of each step in quantity
          m.rows.forEach(r => {
            if (r.mr !== null && r.mr >= 0) el('circle', { cx: plotX(r.midQ, cfg), cy: plotY(r.mr, cfg), r: 4, fill: MR_COLOR, stroke: 'white', 'stroke-width': 1 }, revenue);
          });
          drawCurve(curve, m.mrLine, cfg, MR_COLOR, undefined);
          if (m.B > 0) nameLine(curve, m.mrLine, cfg, 'MR', MR_COLOR, 0.62);

          if (!cfg.symbolic) drawSchedule(start, revenue, effectTop, cfg, v, m);

          pin(effectTop, m.from.q, m.from.p, cfg, { label: 'A', qLabel: 'Q1', pLabel: 'P1' });
          pin(effectTop, m.to.q, m.to.p, cfg, { label: 'B', qLabel: 'Q2', pLabel: 'P2' });
          const money2 = n => (cfg.symbolic ? '' : `\n${n}`);
          if (m.discountPoly) {
            // MR cuts across this strip, so the name goes in the wider of the two parts it leaves
            const midP = (m.from.p + m.to.p) / 2, cross = m.B > 0 ? m.mrLine.qAt(midP) : 0;
            const spotQ = cross > m.from.q / 2 ? cross / 2 : (cross + m.from.q) / 2;
            tag(effectTop, spotQ, midP, cfg, `Discount effect${money2(signedMoney(v, -m.discount))}`, { color: REGIONS.loss.color, anchor: 'middle', size: 12, dy: cfg.symbolic ? 4 : -1, keepIn: true });
          }
          tag(effectTop, m.to.q, m.to.p * 0.45, cfg, `Output effect${money2(`+${money(v, m.output)}`)}`, { color: REGIONS.gain.color, size: 12, dx: 6 });
          headline(effectTop, cfg.symbolic
            ? 'Change in revenue = output effect - discount effect'
            : `Change in revenue = ${money(v, m.output)} - ${money(v, m.discount)} = ${signedMoney(v, m.change)}`, 26, 13);
        },
      }];
    },

    summary(m, v) {
      return [
        ['Price cut', `${money(v, m.from.p)} to ${money(v, m.to.p)}, Q ${fmtNum(m.from.q)} to ${fmtNum(m.to.q)}`],
        ['Output effect', `+${money(v, m.output)}`],
        ['Discount effect', signedMoney(v, -m.discount)],
        ['Change in revenue', signedMoney(v, m.change)],
        ['MR', `${signedMoney(v, m.change / (m.to.q - m.from.q))} per unit`],
      ];
    },

    // Hand work: P = 10 - Q, so TR = 0, 9, 16, 21, 24, 25, 24, 21, 16, 9, 0 and MR = 9, 7, 5, 3, 1, -1, ...
    tests: [
      {
        name: 'the schedule: TR and MR by hand for P = 10 - Q',
        check(m, t) {
          [0, 9, 16, 21, 24, 25, 24, 21, 16, 9, 0].forEach((tr, i) => t.near(m.rows[i].tr, tr, `TR at Q = ${i}`));
          [9, 7, 5, 3, 1, -1, -3, -5, -7, -9].forEach((mr, i) => t.near(m.rows[i + 1].mr, mr, `MR into Q = ${i + 1}`));
          t.ok(m.rows[0].mr === null, 'no MR into the first row');
        },
      },
      {
        name: 'MR has twice the slope of demand and the same intercept, and every schedule point lies on it',
        check(m, t) {
          t.near(m.mrLine.slope, 2 * m.demand.slope, 'twice the slope');
          t.near(m.mrLine.intercept, m.demand.intercept, 'same intercept');
          t.near(m.mrLine.qAt(0), m.demand.qAt(0) / 2, 'crosses zero at half the quantity');
          m.rows.slice(1).forEach(r => t.near(m.mrLine.evalAt(r.midQ), r.mr, `MR line at Q = ${r.midQ}`));
        },
      },
      {
        name: 'one price cut, from $6 to $5: output effect 5, discount effect 4, revenue up 1',
        check(m, t) {
          t.near(m.from.p, 6, 'old price');
          t.near(m.to.p, 5, 'new price');
          t.near(m.output, 5, 'new price x one more unit');
          t.near(m.discount, 4, '$1 less on the 4 old units');
          t.near(m.change, 1, 'TR 25 - TR 24');
          t.near(polyArea(m.outputPoly), m.output, 'output rectangle');
          t.near(polyArea(m.discountPoly), m.discount, 'discount rectangle');
        },
      },
      {
        name: 'past the middle of demand the discount effect wins: $3 to $2, revenue falls 5',
        v: { cutRow: 7 },
        check(m, t) {
          t.near(m.output, 2, 'output effect');
          t.near(m.discount, 7, 'discount effect');
          t.near(m.change, -5, 'TR 16 - TR 21');
        },
      },
      {
        name: 'the first unit has no discount effect',
        v: { cutRow: 0 },
        check(m, t) {
          t.near(m.discount, 0, 'no old units');
          t.ok(m.discountPoly === null, 'nothing to shade');
          t.near(m.change, 9, 'TR 9 - TR 0');
        },
      },
      {
        name: 'rows wider than one unit: P = 20 - 0.5Q in steps of 4, MR still lands on 20 - Q',
        v: { demandTop: 20, priceDrop: 2, qtyStep: 4, cutRow: 2 },
        check(m, t) {
          t.near(m.B, 0.5, 'demand slope');
          t.near(m.from.q, 8, 'old quantity');
          t.near(m.from.p, 16, 'old price');
          t.near(m.output, 56, '$14 x 4 more units');
          t.near(m.discount, 16, '$2 less on 8 old units');
          t.near(m.change / m.s, 10, 'MR per unit');
          t.near(m.mrLine.evalAt(10), 10, 'MR line at the midpoint');
        },
      },
      {
        name: 'flat demand: MR equals price, with no discount effect',
        v: { priceDrop: 0, cutRow: 3 },
        check(m, t) {
          t.near(m.mrLine.slope, 0, 'flat MR');
          t.near(m.discount, 0, 'no discount effect');
          t.near(m.change, 10, 'each unit adds the price');
        },
      },
      {
        name: 'a price drop bigger than the top price still leaves one step, with prices stopping at zero',
        v: { priceDrop: 25, cutRow: 0 },
        check(m, t) {
          t.near(m.rows.length, 2, 'two rows');
          t.near(m.to.p, 0, 'price stops at zero');
          t.near(m.change, 0, 'revenue stays at zero');
        },
      },
      {
        name: 'a cut row past the end of the schedule stops at its last step',
        v: { cutRow: 99 },
        check(m, t) {
          t.near(m.to.q, 10, 'last row');
          t.near(m.to.p, 0, 'price zero');
          t.near(m.change, -9, 'TR 0 - TR 9');
        },
      },
    ],
  });

  // Q, P, TR, MR at the top right of the plot, where demand and MR leave room. TR and MR join in
  // their own step so Question mode leaves the student to fill those columns in.
  function drawSchedule(qp, tr, mark, cfg, v, m) {
    const shown = m.rows.slice(0, 12);
    const right = W - PAD.right - 8, top = PAD.top + 18, rowH = 15;
    const cols = { q: right - 135, p: right - 90, tr: right - 45, mr: right };
    el('rect', { x: cols.q - 26, y: top - 13, width: right - cols.q + 32, height: (shown.length + 1) * rowH + 4, fill: 'white', opacity: 0.85, stroke: '#ccc', 'stroke-width': 1 }, qp);
    const cell = (svg, x, y, text, bold) => el('text', { x, y, 'text-anchor': 'end', 'font-size': 11, 'font-weight': bold ? 'bold' : 'normal', fill: C.ink }, svg).textContent = text;
    cell(qp, cols.q, top, 'Q', true);
    cell(qp, cols.p, top, 'P', true);
    cell(tr, cols.tr, top, 'TR', true);
    cell(tr, cols.mr, top, 'MR', true);
    shown.forEach((r, i) => {
      const y = top + (i + 1) * rowH;
      cell(qp, cols.q, y, fmtNum(r.q));
      cell(qp, cols.p, y, `${v.pricePrefix}${fmtNum(r.p)}`);
      cell(tr, cols.tr, y, `${v.pricePrefix}${fmtNum(r.tr)}`);
      cell(tr, cols.mr, y, r.mr === null ? '' : signedMoney(v, r.mr));
    });
    if (m.k + 1 < shown.length) {
      el('rect', { x: cols.q - 24, y: top + (m.k + 1) * rowH - 12, width: right - cols.q + 28, height: 2 * rowH + 1, fill: 'none', stroke: C.ink, 'stroke-width': 1.5 }, mark);
    }
  }

  // ---- The market power pricing rule ----

  GraphTypes.register({
    id: 'market-power-rule',
    label: 'Market Power Pricing Rule',
    group: 'Competition and Monopoly',
    steps: ['Demand, MR, and costs', 'MR = MC gives the quantity', 'Up to demand for the price', 'AC and the profit margin'],
    fields: [...demandFields(58, 0.8), ...costFields()],

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const A = v.demandTop, B = Math.abs(v.demandSlope);
      const choice = priceSetter(costs, A, B);
      return {
        costs, A, B, choice,
        demand: lineFromPoints(0, A, 1, A - B),
        mr: lineFromPoints(0, A, 1, A - 2 * B),
        margin: choice.q > 0 ? choice.p - choice.ac : 0,
        qEnd: firmQEnd(A, B, costs, choice.q),
        pTop: finiteMax(A, costs.mc(1.3 * costs.acMinQ), choice.ac),
      };
    },

    panels(v, m) {
      const { costs, choice } = m;
      return [{
        y: 'Price and cost',
        points: [[m.qEnd, m.pTop]],
        draw(svg, cfg) {
          const curves = layer(svg, 1), rule = layer(svg, 2), price = layer(svg, 3), margin = layer(svg, 4);
          costLine(curves, costs.mc, cfg, C.shiftSupply, 'MC');
          costLine(curves, costs.ac, cfg, C.tax, 'AC');
          drawDemandMR(curves, m, cfg);
          if (!(choice.q > 0)) {
            headline(rule, 'MC is above MR and price stays below AVC: the firm makes nothing', 26, 13);
            return;
          }
          // MC rising and MR falling leave open room just to the right of where they meet
          pin(rule, choice.q, choice.mc, cfg, { guideP: false, qLabel: 'Q*', label: 'MR = MC', dx: 14, dy: 5 });
          arrow(price, choice.q, choice.mc + 0.03 * cfg.priceMax, choice.q, choice.p - 0.03 * cfg.priceMax, cfg, C.ink);
          pin(price, choice.q, choice.p, cfg, { guideQ: false, pLabel: 'P*' });
          if (choice.ac < choice.p) {
            pin(margin, choice.q, choice.ac, cfg, { guideQ: false, pLabel: 'AC*' });
            drawBracket(margin, choice.q, choice.p, choice.ac, '', cfg, REGIONS.profit.color, 'right');
            // Demand falls away to the right of the price, so the name goes above it
            tag(margin, choice.q, choice.p, cfg, cfg.symbolic ? 'Profit margin' : `Profit margin\n${money(v, m.margin)}`, { color: REGIONS.profit.color, dx: 12, dy: cfg.symbolic ? -12 : -28, size: 12 });
          } else {
            pin(margin, choice.q, choice.ac, cfg, { guideQ: false, pLabel: 'AC*' });
            headline(margin, 'AC is above the price: no profit margin at this demand', 26, 13);
          }
        },
      }];
    },

    summary(m, v) {
      const { choice, costs } = m;
      if (!(choice.q > 0)) return [['Output', 'none: price cannot cover AVC'], ['Loss', money(v, costs.fc)]];
      const rows = [
        ['Q*', fmtNum(choice.q)],
        ['MR = MC', money(v, choice.mc)],
        ['P*', money(v, choice.p)],
        ['AC', money(v, choice.ac)],
        ['Margin', signedMoney(v, m.margin)],
        ['Profit', signedMoney(v, choice.profit)],
      ];
      return costs.note ? [...rows, ['Note', costs.note]] : rows;
    },

    // Hand work: MC = 13 - 0.8q + 0.04q^2 from FC 360 and AC min 25 at 30
    tests: [
      {
        name: 'D = 58 - 0.8Q: MR = 58 - 1.6Q meets MC at 25, price 38, AC 25.73, margin 12.27',
        check(m, t) {
          t.near(m.choice.q, 25, 'quantity', 1e-6);
          t.near(m.choice.mr, 18, 'MR = 58 - 40', 1e-6);
          t.near(m.choice.mc, 18, 'MC = 13 - 20 + 25', 1e-6);
          t.near(m.choice.p, 38, 'price from demand, not from MR', 1e-6);
          t.near(m.choice.ac, 25.7333333, 'AC', 1e-5);
          t.near(m.margin, 12.2666667, 'margin', 1e-5);
          t.near(m.choice.profit, 306.6666667, 'margin x Q = TR 950 - TC 643.33', 1e-5);
          t.near(m.mr.slope, 2 * m.demand.slope, 'MR has twice the slope');
          t.near(m.mr.intercept, m.demand.intercept, 'MR has the same intercept');
        },
      },
      {
        name: 'no other quantity earns more than the rule picks',
        check(m, t) {
          for (let q = 0.5; q <= 72; q += 0.5) {
            const profit = (58 - 0.8 * q) * q - m.costs.tc(q);
            t.ok(profit <= m.choice.profit + 1e-6, `Q = ${q} earns ${profit}`);
          }
        },
      },
      {
        name: 'flat demand has no market power: the rule gives the price taker answer, Q = 35 at P = 34',
        v: { demandTop: 34, demandSlope: 0 },
        check(m, t) {
          t.near(m.choice.q, 35, 'quantity', 1e-6);
          t.near(m.choice.p, 34, 'price', 1e-6);
          t.near(m.choice.mr, m.choice.p, 'MR = P');
        },
      },
      {
        name: 'demand too weak for MR to reach MC means no output: MC never falls below 9, top 8',
        v: { demandTop: 8, demandSlope: 0.5 },
        check(m, t) {
          t.near(m.choice.q, 0, 'quantity');
          t.near(m.choice.profit, -360, 'loss = FC');
        },
      },
      {
        name: 'weak demand with AC above price leaves a negative margin, not a false profit',
        v: { demandTop: 33, demandSlope: 0.5 },
        check(m, t) {
          t.near(m.choice.q, 20, 'MR = 13 = MC(20)', 1e-6);
          t.near(m.choice.p, 23, 'price', 1e-6);
          t.near(m.margin, 23 - 28.3333333, 'margin', 1e-5);
          t.ok(m.choice.profit < 0, 'a loss');
        },
      },
    ],
  });

  // ---- Market power versus perfect competition ----

  GraphTypes.register({
    id: 'power-vs-competition',
    label: 'Market Power vs Competition',
    group: 'Competition and Monopoly',
    steps: ['Demand, MR, and MC', 'Perfect competition: S = D', 'Market power: MR = MC', 'Higher price, lower quantity'],
    fields: marketFields(),
    presets: [
      { label: 'Rising MC', values: { demandTop: 14, demandSlope: 0.1, mcStart: 2, mcSlope: 0.1 } },
      { label: 'Flat MC', values: { demandTop: 14, demandSlope: 0.1, mcStart: 2, mcSlope: 0 } },
    ],

    compute(v) {
      return linearMarket(v.demandTop, v.demandSlope, v.mcStart, v.mcSlope);
    },

    panels(v, m) {
      const qHi = m.B > 0 ? m.A / m.B : (m.served ? m.qc * 1.5 : 10);
      return [{
        y: 'Price and cost',
        points: [[qHi, finiteMax(m.A, m.c, m.served ? m.mc.evalAt(m.qc) : 0)]],
        draw(svg, cfg) {
          const curves = layer(svg, 1), comp = layer(svg, 2), power = layer(svg, 3), compare = layer(svg, 4);
          drawCurve(curves, m.demand, cfg, C.demand, undefined);
          nameLine(curves, m.demand, cfg, 'D', C.demand, 0.72);
          drawCurve(curves, m.mc, cfg, C.shiftSupply, undefined);
          nameLine(curves, m.mc, cfg, 'MC = S', C.shiftSupply);
          if (m.B > 0) {
            drawCurve(curves, m.mr, cfg, MR_COLOR, undefined);
            nameLine(curves, m.mr, cfg, 'MR', MR_COLOR);
          }
          if (!m.served) {
            headline(curves, 'MC is above demand at every quantity: nothing is sold', 26, 13);
            return;
          }
          pin(comp, m.qc, m.pc, cfg, { label: 'C', dx: 12, dy: 5, qLabel: 'Qc', pLabel: 'Pc' });
          pin(power, m.qm, m.mcAtQm, cfg, { guideP: false, qLabel: 'Qm' });
          arrow(power, m.qm, m.mcAtQm + 0.03 * cfg.priceMax, m.qm, m.pm - 0.03 * cfg.priceMax, cfg, C.ink);
          pin(power, m.qm, m.pm, cfg, { guideQ: false, label: 'M', pLabel: 'Pm' });
          if (m.pm - m.pc > 1e-9) {
            const q = 0.025 * cfg.qtyMax;
            arrow(compare, q, m.pc, q, m.pm, cfg, C.ink, 2.5);
            tag(compare, q, (m.pc + m.pm) / 2, cfg, 'Higher\nprice', { dx: 7, dy: -3, size: 12 });
            const p = 0.06 * cfg.priceMax;
            arrow(compare, m.qc, p, m.qm, p, cfg, C.ink, 2.5);
            tag(compare, (m.qc + m.qm) / 2, p, cfg, 'Lower\nquantity', { anchor: 'middle', dy: -22, size: 12 });
          } else {
            headline(compare, 'Flat demand leaves no market power: same price and quantity', 26, 13);
          }
        },
      }];
    },

    summary(m, v) {
      if (!m.served) return [['Market', 'nothing is sold']];
      return [
        ['Competition', `Q = ${fmtNum(m.qc)}, P = ${money(v, m.pc)}`],
        ['Market power', `Q = ${fmtNum(m.qm)}, P = ${money(v, m.pm)}`],
        ['Price is higher by', money(v, m.pm - m.pc)],
        ['Quantity is lower by', fmtNum(m.qc - m.qm)],
      ];
    },

    // Hand work: D is P = 14 - 0.1Q, MR is 14 - 0.2Q, MC is 2 + 0.1Q
    tests: [
      {
        name: 'competition: 14 - 0.1Q = 2 + 0.1Q gives 60 at $8. Market power: 14 - 0.2Q = 2 + 0.1Q gives 40 at $10',
        check(m, t) {
          t.near(m.qc, 60, 'competitive quantity');
          t.near(m.pc, 8, 'competitive price');
          t.near(m.qm, 40, 'market power quantity');
          t.near(m.pm, 10, 'market power price');
          t.near(m.mcAtQm, 6, 'MC there');
          t.near(m.mr.evalAt(40), 6, 'MR there');
          t.ok(m.pm > m.pc, 'higher price');
          t.ok(m.qm < m.qc, 'lower quantity');
        },
      },
      {
        name: 'flat MC at $2: competition sells 120 at $2, market power sells 60 at $8',
        v: { mcSlope: 0 },
        check(m, t) {
          t.near(m.qc, 120, 'competitive quantity');
          t.near(m.pc, 2, 'competitive price');
          t.near(m.qm, 60, 'half the quantity');
          t.near(m.pm, 8, 'market power price');
        },
      },
      {
        name: 'flat demand leaves no market power',
        v: { demandSlope: 0 },
        check(m, t) {
          t.near(m.qm, m.qc, 'same quantity');
          t.near(m.pm, m.pc, 'same price');
          t.near(m.pc, 14, 'the demand price');
        },
      },
      {
        name: 'a negative MC start counts as zero: 14 - 0.1Q = 0.1Q gives 70 at $7',
        v: { mcStart: -3 },
        check(m, t) {
          t.near(m.c, 0, 'MC start');
          t.near(m.qc, 70, 'competitive quantity');
          t.near(m.pc, 7, 'competitive price');
        },
      },
      {
        name: 'a slope typed as negative means the same downward demand',
        v: { demandSlope: -0.1 },
        check(m, t) {
          t.near(m.qm, 40, 'market power quantity');
          t.near(m.pm, 10, 'market power price');
        },
      },
      {
        name: 'MC above the top of demand: nothing sold',
        v: { mcStart: 20 },
        check(m, t) { t.ok(!m.served, 'no market'); },
      },
    ],
  });

  // ---- Monopoly profit, and loss compared with shutting down ----

  GraphTypes.register({
    id: 'monopoly-profit-loss',
    label: 'Monopoly Profit or Loss',
    group: 'Ch 14 Monopoly',
    steps: ['Demand, MR, and costs', 'MR = MC and the price', 'Profit or loss', 'Staying open vs shutting down'],
    fields: [...demandFields(58, 0.8), ...costFields()],
    presets: [
      { label: 'Profit', values: { demandTop: 58, demandSlope: 0.8 } },
      { label: 'Loss, stay open', values: { demandTop: 33, demandSlope: 0.5 } },
      { label: 'Shut down', values: { demandTop: 12, demandSlope: 0.5 } },
    ],

    compute(v) {
      const costs = cubicCosts(v.fixedCost, v.acMinQ, v.acMinP);
      const A = v.demandTop, B = Math.abs(v.demandSlope);
      const choice = priceSetter(costs, A, B);
      const open = choice.q > 0;
      const out = {
        costs, A, B, choice,
        demand: lineFromPoints(0, A, 1, A - B),
        mr: lineFromPoints(0, A, 1, A - 2 * B),
        kind: !open ? 'shutdown' : Math.abs(choice.profit) < 1e-6 ? 'breakeven' : choice.profit > 0 ? 'profit' : 'loss',
        lossIfShut: costs.fc,
        qEnd: firmQEnd(A, B, costs, choice.q),
        pTop: finiteMax(A, costs.mc(1.3 * costs.acMinQ), choice.ac),
      };
      if (open) {
        out.profitRect = rectangle(choice.q, choice.p, choice.ac);
        out.fcRect = rectangle(choice.q, choice.ac, choice.avc);
        // Revenue left over after variable cost, which goes toward the fixed cost
        out.coveredRect = rectangle(choice.q, choice.p, choice.avc);
        out.covered = (choice.p - choice.avc) * choice.q;
      }
      return out;
    },

    panels(v, m) {
      const { costs, choice } = m;
      return [{
        y: 'Price and cost',
        points: [[m.qEnd, m.pTop]],
        draw(svg, cfg) {
          const open = choice.q > 0;
          if (open && m.kind === 'loss') shade(layer(svg, 4), m.coveredRect, cfg, 'neutral', '');
          if (open && m.kind === 'profit') shadeRect(layer(svg, 3), m.profitRect, cfg, 'profit', 'Profit');
          if (open && m.kind === 'loss') {
            // MR and D both cut across a loss rectangle, and the room between them holds the name
            const area = layer(svg, 3), nameP = choice.p + 0.3 * (choice.ac - choice.p);
            shade(area, m.profitRect, cfg, 'loss', '');
            areaName(area, [(m.mr.qAt(nameP) + Math.min(choice.q, m.demand.qAt(nameP))) / 2, nameP], cfg, 'loss', 'Loss');
          }
          const curves = layer(svg, 1), rule = layer(svg, 2), area = layer(svg, 3), compare = layer(svg, 4);
          costLine(curves, costs.mc, cfg, C.shiftSupply, 'MC');
          costLine(curves, costs.ac, cfg, C.tax, 'AC');
          costLine(curves, costs.avc, cfg, C.policy, 'AVC');
          drawDemandMR(curves, m, cfg);
          if (!open) {
            headline(rule, 'Price is below AVC at every quantity: shut down and lose the fixed cost', 26, 13);
            if (!cfg.symbolic) headline(rule, `Loss = ${money(v, m.lossIfShut)}`, 44, 12);
            return;
          }
          pin(rule, choice.q, choice.mc, cfg, { guideP: false, qLabel: 'Q*' });
          pin(rule, choice.q, choice.p, cfg, { guideQ: false, pLabel: 'P*' });
          pin(area, choice.q, choice.ac, cfg, { guideQ: false, pLabel: 'AC*' });
          if (m.kind === 'profit') {
            headline(compare, 'Profit is the rectangle between P* and AC*', 26, 13);
            if (!cfg.symbolic) headline(compare, `Profit = ${money(v, choice.profit)}. Shutting down would lose ${money(v, m.lossIfShut)}`, 44, 12);
          } else {
            pin(compare, choice.q, choice.avc, cfg, { guideQ: false, pLabel: 'AVC*' });
            if (m.kind === 'loss') {
              const mid = (choice.p + choice.avc) / 2;
              areaName(compare, [choice.q * 0.3, mid], cfg, 'neutral', 'Pays part of FC');
              drawBracket(compare, choice.q, choice.ac, choice.avc, '', cfg, C.ink, 'right');
              // A loss here means Q* is left of AC's minimum, so the inside of the U above AC is free
              tag(compare, choice.q, choice.ac, cfg, 'FC: loss if\nshut down', { dx: 14, dy: -22, size: 12 });
              headline(compare, 'The loss from staying open is smaller than the fixed cost: stay open', 26, 13);
              if (!cfg.symbolic) headline(compare, `Stay open: lose ${money(v, -choice.profit)}. Shut down: lose ${money(v, m.lossIfShut)}`, 44, 12);
            }
          }
        },
      }];
    },

    summary(m, v) {
      const { choice, costs } = m;
      const rows = choice.q > 0 ? [
        ['Q*', fmtNum(choice.q)],
        ['P*', money(v, choice.p)],
        ['AC', money(v, choice.ac)],
        ['AVC', money(v, choice.avc)],
        [m.kind === 'loss' ? 'Loss if open' : 'Profit', money(v, Math.abs(choice.profit))],
        ['Loss if shut down', money(v, m.lossIfShut)],
      ] : [['Decision', 'shut down'], ['Loss', money(v, m.lossIfShut)]];
      return costs.note ? [...rows, ['Note', costs.note]] : rows;
    },

    // Hand work: TC = 360 + 13q - 0.4q^2 + q^3/75
    tests: [
      {
        name: 'profit: D = 58 - 0.8Q gives Q = 25, P = 38, profit = (38 - 25.73) x 25 = 306.67',
        check(m, t) {
          t.ok(m.kind === 'profit', `kind ${m.kind}`);
          t.near(m.choice.q, 25, 'quantity', 1e-6);
          t.near(m.choice.p, 38, 'price', 1e-6);
          t.near(m.choice.profit, 306.6666667, 'TR 950 - TC 643.33', 1e-5);
          t.near(polyArea(m.profitRect), 306.6666667, 'rectangle = profit', 1e-5);
        },
      },
      {
        name: 'loss: D = 33 - 0.5Q gives Q = 20, P = 23. Staying open loses 106.67, shutting down loses 360',
        v: { demandTop: 33, demandSlope: 0.5 },
        check(m, t) {
          t.ok(m.kind === 'loss', `kind ${m.kind}`);
          t.near(m.choice.q, 20, 'MR = 13 = MC(20)', 1e-6);
          t.near(m.choice.p, 23, 'price', 1e-6);
          t.near(m.choice.ac, 28.3333333, 'AC', 1e-5);
          t.near(m.choice.avc, 10.3333333, 'AVC', 1e-5);
          t.near(m.choice.profit, -106.6666667, 'TR 460 - TC 566.67', 1e-5);
          t.near(m.lossIfShut, 360, 'loss if shut = FC');
          t.ok(-m.choice.profit < m.lossIfShut, 'stay open');
          t.near(polyArea(m.fcRect), 360, 'the area from AVC to AC is FC', 1e-6);
          t.near(m.covered, 253.3333333, '(23 - 10.33) x 20 goes toward FC', 1e-5);
          t.near(m.covered + (-m.choice.profit), 360, 'covered plus loss = FC', 1e-6);
        },
      },
      {
        name: 'barely open: D = 15 - 0.5Q gives Q = 5, P = 12.5, above AVC 11.33, losing 354.17',
        v: { demandTop: 15, demandSlope: 0.5 },
        check(m, t) {
          t.near(m.choice.q, 5, 'MR = 10 = MC(5)', 1e-6);
          t.near(m.choice.p, 12.5, 'price', 1e-6);
          t.ok(m.choice.p > m.choice.avc, 'price covers AVC');
          t.near(m.choice.profit, -354.1666667, 'loses just under FC', 1e-5);
        },
      },
      {
        name: 'shut down: D = 12 - 0.5Q never reaches MC, which starts at 13',
        v: { demandTop: 12, demandSlope: 0.5 },
        check(m, t) {
          t.ok(m.kind === 'shutdown', `kind ${m.kind}`);
          t.near(m.choice.q, 0, 'quantity');
          t.near(m.choice.profit, -360, 'loss = FC');
        },
      },
      {
        name: 'breakeven by construction: demand tangent to AC at Q = 15 earns exactly zero',
        v: { demandTop: 58, demandSlope: 1.6 },
        check(m, t) {
          t.ok(m.kind === 'breakeven', `kind ${m.kind}, profit ${m.choice.profit}`);
          t.near(m.choice.q, 15, 'quantity', 1e-6);
          t.near(m.choice.p, 34, 'price = AC', 1e-6);
        },
      },
    ],
  });

  // ---- Monopoly versus competition welfare ----

  GraphTypes.register({
    id: 'monopoly-welfare',
    label: 'Monopoly vs Competition Welfare',
    group: 'Ch 14 Monopoly',
    steps: ['D = MB, S = MC, and MR', 'Competitive outcome', 'Monopoly outcome', 'Surplus under monopoly'],
    fields: marketFields(),
    presets: [
      { label: 'Rising MC', values: { demandTop: 14, demandSlope: 0.1, mcStart: 2, mcSlope: 0.1 } },
      { label: 'Flat MC', values: { demandTop: 14, demandSlope: 0.1, mcStart: 2, mcSlope: 0 } },
    ],

    compute(v) {
      return linearMarket(v.demandTop, v.demandSlope, v.mcStart, v.mcSlope);
    },

    panels(v, m) {
      const qHi = m.B > 0 ? m.A / m.B : (m.served ? m.qc * 1.5 : 10);
      return [{
        y: 'Price and cost',
        points: [[qHi, finiteMax(m.A, m.c, m.served ? m.mc.evalAt(m.qc) : 0)]],
        draw(svg, cfg) {
          if (m.served) {
            const area = layer(svg, 4), spots = marketSpots(m);
            [['csMono', 'cs', 'CS', spots.cs], ['transfer', 'neutral', 'Transfer', spots.transfer], ['psKept', 'ps', 'PS', spots.psKept], ['dwl', 'dwl', 'DWL', spots.dwl]].forEach(([poly, kind, name, spot]) => {
              if (m.areas[poly] <= 1e-9) return;
              shade(area, m.polys[poly], cfg, kind, '');
              areaName(area, spot, cfg, kind, name);
            });
          }
          const curves = layer(svg, 1), comp = layer(svg, 2), mono = layer(svg, 3);
          drawCurve(curves, m.demand, cfg, C.demand, undefined);
          nameLine(curves, m.demand, cfg, 'D = MB', C.demand, 0.72);
          drawCurve(curves, m.mc, cfg, C.shiftSupply, undefined);
          nameLine(curves, m.mc, cfg, 'S = MC', C.shiftSupply);
          if (m.B > 0) {
            drawCurve(curves, m.mr, cfg, MR_COLOR, undefined);
            nameLine(curves, m.mr, cfg, 'MR', MR_COLOR);
          }
          if (!m.served) {
            headline(curves, 'MC is above demand at every quantity: nothing is sold', 26, 13);
            return;
          }
          pin(comp, m.qc, m.pc, cfg, { label: 'C', dx: 12, dy: 5, qLabel: 'Qc', pLabel: 'Pc' });
          pin(mono, m.qm, m.pm, cfg, { label: 'M', qLabel: 'Qm', pLabel: 'Pm' });
          pin(mono, m.qm, m.mcAtQm, cfg, { guideQ: false, guideP: false });
        },
      }];
    },

    summary(m, v) {
      if (!m.served) return [['Market', 'nothing is sold']];
      const { areas } = m;
      return [
        ['Competition', `CS ${fmtNum(areas.csComp)}, PS ${fmtNum(areas.psComp)}`],
        ['Monopoly', `CS ${fmtNum(areas.csMono)}, PS ${fmtNum(areas.psMono)}`],
        ['Transfer to the firm', fmtNum(areas.transfer)],
        ['DWL', fmtNum(areas.dwl)],
        ['Total surplus', `${fmtNum(areas.all)} before, ${fmtNum(areas.csMono + areas.psMono)} after`],
      ];
    },

    // Hand work: D = 14 - 0.1Q, MC = 2 + 0.1Q. Competition: Q 60, P 8. Monopoly: Q 40, P 10, MC 6.
    tests: [
      {
        name: 'competition: CS = PS = (1/2)(6)(60) = 180, total 360',
        check(m, t) {
          t.near(m.areas.csComp, 180, 'CS');
          t.near(m.areas.psComp, 180, 'PS');
          t.near(m.areas.all, 360, 'total');
        },
      },
      {
        name: 'monopoly: CS 80, transfer (10 - 8)(40) = 80, PS kept 160, DWL (1/2)(4)(20) = 40',
        check(m, t) {
          t.near(m.areas.csMono, 80, '(1/2)(4)(40)');
          t.near(m.areas.transfer, 80, 'transfer');
          t.near(m.areas.psKept, 160, 'trapezoid from 2 and 6 up to 8 over 40');
          t.near(m.areas.psMono, 240, 'monopoly PS = kept + transfer');
          t.near(m.areas.dwl, 40, 'DWL');
        },
      },
      {
        name: 'identities: monopoly splits the same total, and CS loses the transfer plus its share of DWL',
        check(m, t) {
          const { areas } = m;
          t.near(areas.csMono + areas.psMono + areas.dwl, areas.all, 'CS + PS + DWL = competitive total');
          t.near(areas.csComp - areas.csMono, areas.transfer + 20, 'CS loss = transfer + (1/2)(2)(20)');
          t.near(areas.psMono - areas.psComp, areas.transfer - 20, 'PS gain = transfer - (1/2)(2)(20)');
        },
      },
      {
        name: 'flat MC at $2: PS at competition is zero, and monopoly takes it all from CS',
        v: { mcSlope: 0 },
        check(m, t) {
          const { areas } = m;
          t.near(areas.psComp, 0, 'no PS at competition');
          t.near(areas.csComp, 720, '(1/2)(12)(120)');
          t.near(areas.csMono, 180, '(1/2)(6)(60)');
          t.near(areas.transfer, 360, '(8 - 2)(60)');
          t.near(areas.psKept, 0, 'nothing below the competitive price');
          t.near(areas.dwl, 180, '(1/2)(6)(60)');
          t.near(areas.csMono + areas.psMono + areas.dwl, areas.all, 'total');
        },
      },
      {
        name: 'flat demand leaves no welfare gap',
        v: { demandSlope: 0 },
        check(m, t) {
          t.near(m.areas.dwl, 0, 'DWL');
          t.near(m.areas.transfer, 0, 'transfer');
          t.near(m.areas.csMono, 0, 'CS');
        },
      },
      {
        name: 'MC above the top of demand: nothing is sold',
        v: { mcStart: 20 },
        check(m, t) { t.ok(!m.served, 'no market'); },
      },
    ],
  });

  // ---- Natural monopoly: falling average cost ----

  GraphTypes.register({
    id: 'natural-monopoly',
    label: 'Natural Monopoly',
    group: 'Ch 14 Monopoly',
    steps: ['Demand, MR, MC, and falling AC', 'Unregulated: MR = MC', 'Price = MC: a loss', 'Price = AC: zero profit'],
    fields: [
      { id: 'demandTop', label: 'Price at zero quantity', type: 'number', value: 20, step: 1 },
      { id: 'demandSlope', label: 'Demand slope', type: 'number', value: 0.1, step: 0.01 },
      { id: 'mc', label: 'Marginal cost (constant)', type: 'number', value: 4, step: 0.5 },
      { id: 'fixedCost', label: 'Fixed cost (FC)', type: 'number', value: 280, step: 20 },
    ],

    compute(v) {
      const A = v.demandTop, B = Math.abs(v.demandSlope), mc = Math.max(0, v.mc), fc = Math.max(0, v.fixedCost);
      const base = { A, B, mc, fc, ac: q => mc + fc / q, served: false };
      if (!(A > mc) || !(B > 0)) return base;
      const qm = (A - mc) / (2 * B), pm = A - B * qm;
      const qMC = (A - mc) / B;
      // Average cost pricing: A - Bq = mc + fc/q, the larger root of Bq^2 - (A - mc)q + fc = 0
      const disc = (A - mc) * (A - mc) - 4 * B * fc;
      const out = {
        ...base, served: true, qm, pm, qMC,
        demand: lineFromPoints(0, A, 1, A - B),
        mr: lineFromPoints(0, A, 1, A - 2 * B),
        profitUnregulated: (pm - base.ac(qm)) * qm,
        lossAtMC: fc,
        viable: disc >= 0,
      };
      if (disc >= 0) {
        out.qAC = ((A - mc) + Math.sqrt(disc)) / (2 * B);
        out.pAC = A - B * out.qAC;
      }
      out.rectUnregulated = out.profitUnregulated > 0 ? rectangle(qm, pm, base.ac(qm)) : null;
      out.rectMC = fc > 0 ? rectangle(qMC, base.ac(qMC), mc) : null;
      return out;
    },

    panels(v, m) {
      const qHi = m.B > 0 ? m.A / m.B : 100;
      return [{
        y: 'Price and cost',
        points: [[qHi, finiteMax(m.A, m.mc * 1.2)]],
        draw(svg, cfg) {
          if (m.served && m.rectUnregulated) shadeRect(layer(svg, 2), m.rectUnregulated, cfg, 'profit', 'Profit');
          if (m.served && m.rectMC) shadeRect(layer(svg, 3), m.rectMC, cfg, 'loss', 'Loss = FC', 0.25);
          const curves = layer(svg, 1), un = layer(svg, 2), atMC = layer(svg, 3), atAC = layer(svg, 4);
          costLine(curves, m.ac, cfg, C.tax, 'AC');
          priceLine(curves, m.mc, cfg, C.shiftSupply, 'MC', { side: 'right', below: true, pLabel: 'MC' });
          if (!m.served) {
            if (m.B > 0) drawCurve(curves, lineFromPoints(0, m.A, 1, m.A - m.B), cfg, C.demand, 'D');
            headline(curves, 'Demand must slope down and start above MC', 26, 13);
            return;
          }
          drawCurve(curves, m.demand, cfg, C.demand, undefined);
          nameLine(curves, m.demand, cfg, 'D', C.demand);
          drawCurve(curves, m.mr, cfg, MR_COLOR, undefined);
          nameLine(curves, m.mr, cfg, 'MR', MR_COLOR);

          pin(un, m.qm, m.pm, cfg, { label: 'Unregulated', qLabel: 'Qm', pLabel: 'Pm' });
          pin(un, m.qm, m.ac(m.qm), cfg, { guideQ: false, pLabel: 'ACm' });
          pin(atMC, m.qMC, m.mc, cfg, { guideP: false, label: 'P = MC', dx: -8, dy: 20, anchor: 'end', qLabel: 'Qmc' });
          pin(atMC, m.qMC, m.ac(m.qMC), cfg, { guideQ: false, guideP: true, pLabel: 'ACmc' });
          if (m.viable) pin(atAC, m.qAC, m.pAC, cfg, { label: 'P = AC', qLabel: 'Qac', pLabel: 'Pac' });
          else headline(atAC, 'AC is above demand at every quantity: no price covers cost', 26, 13);
        },
      }];
    },

    summary(m, v) {
      if (!m.served) return [['Market', 'demand must slope down and start above MC']];
      const rows = [
        ['Unregulated', `Q = ${fmtNum(m.qm)}, P = ${money(v, m.pm)}, profit ${signedMoney(v, m.profitUnregulated)}`],
        ['Price = MC', `Q = ${fmtNum(m.qMC)}, P = ${money(v, m.mc)}, loss ${money(v, m.lossAtMC)}`],
      ];
      rows.push(['Price = AC', m.viable ? `Q = ${fmtNum(m.qAC)}, P = ${money(v, m.pAC)}, profit ${money(v, 0)}` : 'no price covers cost']);
      return rows;
    },

    // Hand work: D = 20 - 0.1Q, MC = 4, FC = 280, so AC = 4 + 280/Q
    tests: [
      {
        name: 'unregulated: 20 - 0.2Q = 4 gives 80 at $12, AC 7.5, profit 360',
        check(m, t) {
          t.near(m.qm, 80, 'quantity');
          t.near(m.pm, 12, 'price');
          t.near(m.ac(80), 7.5, 'AC');
          t.near(m.profitUnregulated, 360, 'TR 960 - TC 600');
        },
      },
      {
        name: 'price = MC: 160 at $4, AC 5.75, and the loss is exactly the fixed cost',
        check(m, t) {
          t.near(m.qMC, 160, 'quantity');
          t.near(m.ac(160), 5.75, 'AC');
          t.near(polyArea(m.rectMC), 280, '(5.75 - 4) x 160 = FC');
        },
      },
      {
        name: 'price = AC: 0.1Q^2 - 16Q + 280 = 0 has its larger root at 140, price 6, zero profit',
        check(m, t) {
          t.ok(m.viable, 'viable');
          t.near(m.qAC, 140, 'quantity', 1e-6);
          t.near(m.pAC, 6, 'price', 1e-6);
          t.near(m.ac(140), m.pAC, 'P = AC', 1e-6);
        },
      },
      {
        name: 'one firm is the cheapest way to serve the market: AC(140) = 6 beats two firms at AC(70) = 8',
        check(m, t) {
          t.near(m.ac(140), 6, 'one firm');
          t.near(m.ac(70), 8, 'each of two firms');
          t.ok(m.ac(160) < m.ac(80) && m.ac(80) < m.ac(40), 'AC falls with quantity');
        },
      },
      {
        name: 'fixed cost too high for demand: AC is above demand everywhere',
        v: { fixedCost: 1000 },
        check(m, t) {
          t.ok(!m.viable, 'no price covers cost: 256 - 400 is negative');
          t.ok(m.qAC === undefined, 'no quantity');
          t.ok(m.profitUnregulated < 0, 'even unregulated it loses');
          t.ok(m.rectUnregulated === null, 'no profit rectangle');
        },
      },
      {
        name: 'flat demand or MC above demand: not a market to graph',
        v: { demandSlope: 0 },
        check(m, t) { t.ok(!m.served, 'not served'); },
      },
    ],
  });
})();
