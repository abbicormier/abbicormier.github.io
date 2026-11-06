// Ch 5 elasticity.

(() => {
  // ---- Pure helpers (no page access) ----

  const finite = Number.isFinite;
  const nonNeg = n => Math.max(0, +n || 0);
  const show = (n, digits = 2) => {
    if (Number.isNaN(n)) return 'undefined';
    if (!finite(n)) return '∞';
    return String(fmtNum(n, digits));
  };

  // Midpoint elasticity between two (q, p) points. Quantity changing with no price change is
  // perfectly elastic; nothing changing at all has no elasticity to measure.
  function midpointElasticity(q0, p0, q1, p1) {
    const midQ = (q1 + q0) / 2, midP = (p1 + p0) / 2;
    if (p1 === p0) return q1 === q0 ? NaN : Infinity;
    if (!midQ || !midP) return NaN;
    return ((q1 - q0) / midQ) / ((p1 - p0) / midP);
  }

  function classify(e) {
    const size = Math.abs(e);
    if (Number.isNaN(size)) return 'undefined';
    if (size < 1e-9) return 'perfectly inelastic';
    if (size === Infinity) return 'perfectly elastic';
    if (Math.abs(size - 1) < 1e-9) return 'unit elastic';
    return size < 1 ? 'inelastic' : 'elastic';
  }

  // A change, with its sign spelled out when it is not zero
  const signed = (n, prefix = '') => `${n > 0 ? '+' : n < 0 ? '-' : ''}${prefix}${show(Math.abs(n))}`;

  // As the course writes it: demand in absolute-value bars, supply plain
  const stated = (e, isDemand = true) => (isDemand ? `Ed = | ${show(e)} |` : `Es = ${show(e)}`);

  // The working behind a midpoint elasticity, for the readout
  function working(q0, p0, q1, p1, e, isDemand = true) {
    if (!finite(e)) return `${stated(e, isDemand)} (${classify(e)})`;
    const midQ = (q0 + q1) / 2, midP = (p0 + p1) / 2;
    return `(${show(q1 - q0)}/${show(midQ)}) / (${show(p1 - p0)}/${show(midP)}) gives ${stated(e, isDemand)} (${classify(e)})`;
  }

  // ---- Drawing helpers ----

  const RANGE_KEYS = ['qtyMin', 'qtyMax', 'qtyStep', 'priceMin', 'priceMax', 'priceStep'];

  // Later panels take the first panel's scale, because steepness is the point of these comparisons.
  // Auto-fit already agrees; this matters when the first panel's axes were set by hand.
  function matchAxes(svg, cfg, first) {
    if (RANGE_KEYS.every(k => cfg[k] === first[k])) return;
    svg.querySelectorAll('.axes, .grid').forEach(node => node.remove());
    RANGE_KEYS.forEach(k => { cfg[k] = first[k]; });
    if (cfg.showGrid && !cfg.symbolic) drawGrid(svg, cfg);
    drawAxes(svg, cfg);
  }

  // Point B, leaving out any label that would land on point A's
  function markSecondPoint(svg, q0, p0, q1, p1, cfg) {
    if (q1 === q0 && p1 === p0) return;
    markPoint(svg, q1, p1, cfg, { label: 'B', qLabel: q1 === q0 ? '' : 'Q1', pLabel: p1 === p0 ? '' : 'P1' });
  }

  // Titles that name the answer go in a build step, so Question mode can leave them out
  function panelTitle(svg, text) {
    el('text', { x: (PAD.left + W - PAD.right) / 2, y: 28, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 'bold', fill: C.ink }, svg).textContent = text;
  }

  // A note inside the plot's top-right corner, which a downward-sloping curve leaves empty
  function cornerNote(svg, text, color = C.ink, row = 0) {
    textBg(svg, W - PAD.right - 8, PAD.top + 16 + row * 17, text, { 'font-size': 13, 'font-weight': 'bold', fill: color, 'text-anchor': 'end' });
  }

  // The same, in the bottom-right corner, for a graph where supply climbs through the top right.
  // Row 0 is the lowest.
  function lowCornerNote(svg, text, row = 0) {
    textBg(svg, W - PAD.right - 8, H - PAD.bottom - 10 - row * 17, text, { 'font-size': 13, 'font-weight': 'bold', fill: C.ink, 'text-anchor': 'end' });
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

  // ---- Inelastic versus elastic demand ----

  GraphTypes.register({
    id: 'elasticity-compare',
    label: 'Elastic vs Inelastic',
    group: 'Ch 5 Elasticity',
    steps: ['Starting point', 'Price changes', 'Elasticity'],
    questionStep: 2,
    fields: [
      { id: 'q0', label: 'Starting quantity', type: 'number', value: 100 },
      { id: 'p0', label: 'Starting price', type: 'number', value: 10, step: 0.5 },
      { id: 'p1', label: 'New price', type: 'number', value: 12, step: 0.5 },
      { id: 'qInelastic', label: 'New quantity, inelastic demand', type: 'number', value: 90 },
      { id: 'qElastic', label: 'New quantity, elastic demand', type: 'number', value: 50 },
    ],
    presets: [
      { label: 'Price rises', values: { p1: 12, qInelastic: 90, qElastic: 50 } },
      { label: 'Price falls', values: { p1: 8, qInelastic: 110, qElastic: 150 } },
    ],

    compute(v) {
      return {
        inelastic: lineFromPoints(v.q0, v.p0, v.qInelastic, v.p1),
        elastic: lineFromPoints(v.q0, v.p0, v.qElastic, v.p1),
        eInelastic: midpointElasticity(v.q0, v.p0, v.qInelastic, v.p1),
        eElastic: midpointElasticity(v.q0, v.p0, v.qElastic, v.p1),
      };
    },

    panels(v, m) {
      // Both panels share one scale, because steepness is the point of the comparison
      const points = [[Math.max(v.q0, v.qInelastic, v.qElastic) * 1.5, Math.max(v.p0, v.p1) * 1.5]];
      let first;
      const panel = (title, line, q1, e) => ({
        points,
        draw(svg, cfg) {
          if (first) matchAxes(svg, cfg, first); else first = cfg;
          const start = layer(svg, 1), after = layer(svg, 2), answer = layer(svg, 3);
          drawCurve(start, line, cfg, C.demand, 'Demand');
          markPoint(start, v.q0, v.p0, cfg, { label: 'A', qLabel: 'Q0', pLabel: 'P0' });
          markSecondPoint(after, v.q0, v.p0, q1, v.p1, cfg);
          panelTitle(answer, title);
          if (!cfg.symbolic && !Number.isNaN(e)) cornerNote(answer, stated(e), C.demand);
        },
      });
      return [panel('Inelastic demand', m.inelastic, v.qInelastic, m.eInelastic), panel('Elastic demand', m.elastic, v.qElastic, m.eElastic)];
    },

    summary(m, v) {
      return [
        ['Inelastic demand elasticity', working(v.q0, v.p0, v.qInelastic, v.p1, m.eInelastic)],
        ['Elastic demand elasticity', working(v.q0, v.p0, v.qElastic, v.p1, m.eElastic)],
      ];
    },

    tests: [
      {
        name: 'midpoint elasticities land on the right sides of 1',
        check(m, t) {
          t.near(m.eInelastic, -0.5789, 'inelastic', 1e-3);
          t.near(m.eElastic, -3.6667, 'elastic', 1e-3);
          t.ok(Math.abs(m.eInelastic) < 1, 'inelastic is below 1');
          t.ok(Math.abs(m.eElastic) > 1, 'elastic is above 1');
        },
      },
      {
        name: 'no quantity response is perfectly inelastic, a vertical demand curve',
        v: { qInelastic: 100 },
        check(m, t) {
          t.ok(m.inelastic.vertical, 'demand is vertical');
          t.near(m.eInelastic, 0, 'elasticity');
          t.ok(classify(m.eInelastic) === 'perfectly inelastic', 'named');
        },
      },
      {
        name: 'a price fall is measured the same way as the matching price rise',
        v: { q0: 90, p0: 12, p1: 10, qInelastic: 100, qElastic: 100 },
        check(m, t) {
          // The midpoint method gives the same answer in either direction: (10/95) / (-2/11)
          t.near(m.eInelastic, -0.5789, 'same points, reversed', 1e-3);
        },
      },
      {
        name: 'quantity moving with no price change is perfectly elastic, a horizontal curve',
        v: { p1: 10 },
        check(m, t) {
          t.near(m.elastic.slope, 0, 'flat');
          t.ok(m.eElastic === Infinity, 'infinite');
          t.ok(classify(m.eElastic) === 'perfectly elastic', 'named');
        },
      },
      {
        name: 'nothing changing has no elasticity to measure',
        v: { p1: 10, qInelastic: 100 },
        check(m, t) {
          t.ok(Number.isNaN(m.eInelastic), 'undefined');
          t.ok(classify(m.eInelastic) === 'undefined', 'named');
        },
      },
      {
        name: 'zero quantities and prices do not break it',
        v: { q0: 0, qInelastic: 0, qElastic: 0, p0: 0, p1: 0 },
        check(m, t) {
          t.ok(Number.isNaN(m.eElastic), 'undefined');
        },
      },
      {
        name: 'question mode keeps the points and hides the names',
        v: { mode: 'question' },
        check(m, t) { t.near(m.eElastic, -3.6667, 'the model still knows it', 1e-3); },
      },
    ],
  });

  // ---- The four cases, for demand and for supply ----
  // Quantity moves against price for demand and with it for supply; the shapes are otherwise the same.

  function fourCases(kind) {
    const isDemand = kind === 'demand';
    const name = isDemand ? 'Demand' : 'Supply';
    const color = isDemand ? C.demand : C.supply;
    const bar = isDemand ? '|Ed|' : 'Es';

    return {
      id: `elasticity-four-${kind}`,
      label: `Four ${name} Cases`,
      group: 'Ch 5 Elasticity',
      cols: 2,
      steps: ['Curves', 'Price change', 'Names and elasticities'],
      questionStep: 2,
      fields: [
        { id: 'q0', label: 'Starting quantity', type: 'number', value: 100 },
        { id: 'p0', label: 'Starting price', type: 'number', value: 10, step: 0.5 },
        { id: 'p1', label: 'New price', type: 'number', value: 12, step: 0.5 },
        { id: 'qInelastic', label: 'New quantity, inelastic panel', type: 'number', value: isDemand ? 90 : 110 },
        { id: 'qElastic', label: 'New quantity, elastic panel', type: 'number', value: isDemand ? 50 : 150 },
      ],

      compute(v) {
        const eInelastic = midpointElasticity(v.q0, v.p0, v.qInelastic, v.p1);
        const eElastic = midpointElasticity(v.q0, v.p0, v.qElastic, v.p1);
        const cases = [
          { key: 'perfectInelastic', title: `Perfectly inelastic ${name.toLowerCase()}`, rule: `${bar} = 0`, line: verticalLine(v.q0), q1: v.q0, e: 0 },
          { key: 'inelastic', title: `Inelastic ${name.toLowerCase()}`, rule: `${bar} < 1`, line: lineFromPoints(v.q0, v.p0, v.qInelastic, v.p1), q1: v.qInelastic, e: eInelastic },
          { key: 'elastic', title: `Elastic ${name.toLowerCase()}`, rule: `${bar} > 1`, line: lineFromPoints(v.q0, v.p0, v.qElastic, v.p1), q1: v.qElastic, e: eElastic },
          { key: 'perfectElastic', title: `Perfectly elastic ${name.toLowerCase()}`, rule: `${bar} = ∞`, line: lineFromPoints(0, v.p0, 1, v.p0), q1: null, e: Infinity },
        ];
        const warnings = [];
        if (classify(eInelastic) !== 'inelastic') warnings.push(`The inelastic panel's numbers give ${classify(eInelastic)} (${show(eInelastic)})`);
        if (classify(eElastic) !== 'elastic') warnings.push(`The elastic panel's numbers give ${classify(eElastic)} (${show(eElastic)})`);
        return { cases, warnings, byKey: Object.fromEntries(cases.map(c => [c.key, c])) };
      },

      panels(v, m) {
        // One scale across all four, so the steepness can be compared by eye
        const points = [[Math.max(v.q0, v.qInelastic, v.qElastic) * 1.5, Math.max(v.p0, v.p1) * 1.5]];
        let first;
        return m.cases.map(c => ({
          points,
          draw(svg, cfg) {
            if (first) matchAxes(svg, cfg, first); else first = cfg;
            const curve = layer(svg, 1), change = layer(svg, 2), answer = layer(svg, 3);
            drawCurve(curve, c.line, cfg, color, name);
            markPoint(curve, v.q0, v.p0, cfg, { label: 'A', qLabel: 'Q0', pLabel: 'P0' });
            if (c.q1 !== null) {
              markSecondPoint(change, v.q0, v.p0, c.q1, v.p1, cfg);
            } else {
              const note = isDemand ? 'Any higher price: quantity falls to zero' : 'Any lower price: quantity falls to zero';
              textBg(answer, (PAD.left + W - PAD.right) / 2, plotY(v.p0, cfg) + (isDemand ? -32 : 26), note, { 'font-size': 13, 'font-weight': 'bold', fill: color, 'text-anchor': 'middle' });
            }
            panelTitle(answer, c.title);
            cornerNote(answer, c.rule, color);
            if (!cfg.symbolic && !Number.isNaN(c.e) && (c.key === 'inelastic' || c.key === 'elastic')) cornerNote(answer, stated(c.e, isDemand), color, 1);
          },
        }));
      },

      summary(m, v) {
        const rows = m.cases.map(c => [c.title, c.q1 === null || c.q1 === v.q0 ? stated(c.e, isDemand) : working(v.q0, v.p0, c.q1, v.p1, c.e, isDemand)]);
        m.warnings.forEach(w => rows.push(['Check the numbers', w]));
        return rows;
      },

      tests: isDemand ? [
        {
          name: 'the four demand cases run from zero to infinity, with hand-worked values in between',
          check(m, t) {
            const { perfectInelastic, inelastic, elastic, perfectElastic } = m.byKey;
            t.ok(perfectInelastic.line.vertical, 'perfectly inelastic is vertical');
            t.near(perfectInelastic.e, 0, 'and its elasticity is 0');
            // (90-100)/95 divided by (12-10)/11
            t.near(inelastic.e, -0.5789, 'inelastic', 1e-3);
            // (50-100)/75 divided by (12-10)/11
            t.near(elastic.e, -3.6667, 'elastic', 1e-3);
            t.near(perfectElastic.line.slope, 0, 'perfectly elastic is horizontal');
            t.near(perfectElastic.line.evalAt(40), 10, 'at the starting price');
            t.ok(perfectElastic.e === Infinity, 'and its elasticity is infinite');
            t.near(m.warnings.length, 0, 'the numbers fit the names');
          },
        },
        {
          name: 'numbers that do not fit a panel\'s name get flagged',
          v: { qInelastic: 50, qElastic: 90 },
          check(m, t) {
            t.near(m.warnings.length, 2, 'both panels flagged');
            t.ok(m.warnings[0].includes('elastic'), 'says what the numbers give');
          },
        },
        {
          name: 'no price change flattens the sloped panels and flags them',
          v: { p1: 10 },
          check(m, t) {
            t.near(m.byKey.inelastic.line.slope, 0, 'flat');
            t.ok(m.byKey.inelastic.e === Infinity, 'infinite');
            t.near(m.warnings.length, 2, 'flagged');
          },
        },
        {
          name: 'a sloped panel can be made vertical without failing',
          v: { qInelastic: 100, qElastic: 100 },
          check(m, t) {
            t.ok(m.byKey.inelastic.line.vertical, 'vertical');
            t.near(m.byKey.elastic.e, 0, 'zero');
          },
        },
        {
          name: 'zero amounts do not break it',
          v: { q0: 0, p0: 0, p1: 0, qInelastic: 0, qElastic: 0 },
          check(m, t) { t.ok(Number.isNaN(m.byKey.inelastic.e), 'undefined'); },
        },
        {
          name: 'question mode keeps the curves and hides the names',
          v: { mode: 'question' },
          check(m, t) { t.near(m.cases.length, 4, 'four panels'); },
        },
      ] : [
        {
          name: 'the four supply cases run from zero to infinity, with hand-worked values in between',
          check(m, t) {
            const { perfectInelastic, inelastic, elastic, perfectElastic } = m.byKey;
            t.ok(perfectInelastic.line.vertical, 'perfectly inelastic is vertical');
            t.near(perfectInelastic.e, 0, 'and its elasticity is 0');
            // (110-100)/105 divided by (12-10)/11, which is 11/21
            t.near(inelastic.e, 11 / 21, 'inelastic');
            // (150-100)/125 divided by (12-10)/11, which is 0.4 * 5.5
            t.near(elastic.e, 2.2, 'elastic');
            t.ok(inelastic.line.slope > 0 && elastic.line.slope > 0, 'supply slopes up');
            t.ok(inelastic.line.slope > elastic.line.slope, 'inelastic supply is steeper');
            t.near(perfectElastic.line.slope, 0, 'perfectly elastic is horizontal');
            t.near(m.warnings.length, 0, 'the numbers fit the names');
          },
        },
        {
          name: 'unit elastic numbers in an elastic panel get flagged',
          // (120-100)/110 divided by (12-10)/11 is exactly 1
          v: { qElastic: 120 },
          check(m, t) {
            t.near(m.byKey.elastic.e, 1, 'unit elastic');
            t.near(m.warnings.length, 1, 'flagged');
          },
        },
        {
          name: 'zero amounts do not break it',
          v: { q0: 0, p0: 0, p1: 0, qInelastic: 0, qElastic: 0 },
          check(m, t) { t.ok(Number.isNaN(m.byKey.elastic.e), 'undefined'); },
        },
        {
          name: 'question mode keeps the curves and hides the names',
          v: { mode: 'question' },
          check(m, t) { t.near(m.cases.length, 4, 'four panels'); },
        },
      ],
    };
  }

  GraphTypes.register(fourCases('demand'));
  GraphTypes.register(fourCases('supply'));

  // ---- Elasticity along one straight demand curve ----

  const SEGMENT_FIELDS = [
    [1, 18, 16],
    [2, 12, 8],
    [3, 4, 2],
  ].flatMap(([i, start, end]) => [
    { type: 'header', label: `Segment ${i}` },
    { id: `seg${i}On`, label: 'Show this segment', type: 'checkbox', value: true },
    { id: `seg${i}P0`, label: 'Starting price', type: 'number', value: start, step: 0.5 },
    { id: `seg${i}P1`, label: 'Ending price', type: 'number', value: end, step: 0.5 },
  ]);

  GraphTypes.register({
    id: 'elasticity-along-demand',
    label: 'Elasticity Along Demand',
    group: 'Ch 5 Elasticity',
    steps: ['Demand curve and segments', 'Midpoint', 'Elastic and inelastic ranges', 'Segment elasticities'],
    questionStep: 1,
    fields: [
      { id: 'pInt', label: 'Price where quantity reaches zero', type: 'number', value: 20 },
      { id: 'qInt', label: 'Quantity at a price of zero', type: 'number', value: 100 },
      ...SEGMENT_FIELDS,
    ],

    compute(v) {
      const pInt = nonNeg(v.pInt), qInt = nonNeg(v.qInt);
      if (!(pInt > 0) || !(qInt > 0)) return { valid: false, pInt, qInt, segments: [] };
      const line = lineFromPoints(0, pInt, qInt, 0);
      const inRange = p => Math.min(pInt, Math.max(0, +p || 0));
      const segments = [1, 2, 3].filter(i => v[`seg${i}On`]).map(i => {
        const pa = inRange(v[`seg${i}P0`]), pb = inRange(v[`seg${i}P1`]);
        const qa = line.qAt(pa), qb = line.qAt(pb);
        const e = midpointElasticity(qa, pa, qb, pb);
        return { i, pa, pb, qa, qb, e, kind: classify(e) };
      });
      return { valid: true, pInt, qInt, line, mid: { q: qInt / 2, p: pInt / 2 }, segments };
    },

    panels(v, m) {
      if (!m.valid) return [{ points: [[10, 10]], draw() {} }];
      return [{
        points: [[m.qInt, m.pInt]],
        draw(svg, cfg) {
          const base = layer(svg, 1), ranges = layer(svg, 3), middle = layer(svg, 2), ends = layer(svg, 1), answers = layer(svg, 4);
          drawCurve(base, m.line, cfg, C.demand, '');
          textBg(base, plotX(m.qInt, cfg) + 8, plotY(0, cfg) - 8, 'Demand', { 'font-size': 14, 'font-weight': 'bold', fill: C.demand });

          const piece = (q1, p1, q2, p2, color) => el('line', {
            x1: plotX(q1, cfg), y1: plotY(p1, cfg), x2: plotX(q2, cfg), y2: plotY(p2, cfg), stroke: color, 'stroke-width': 5,
          }, ranges);
          piece(0, m.pInt, m.mid.q, m.mid.p, C.supply);
          piece(m.mid.q, m.mid.p, m.qInt, 0, C.social);
          const rangeNote = (q, p, text, color) => textBg(ranges, plotX(q, cfg) - 12, plotY(p, cfg) + 14, text, { 'font-size': 14, 'font-weight': 'bold', fill: color, 'text-anchor': 'end' });
          rangeNote(m.qInt * 0.3, m.pInt * 0.7, 'Elastic: |Ed| > 1', C.supply);
          rangeNote(m.qInt * 0.72, m.pInt * 0.28, 'Inelastic: |Ed| < 1', C.social);

          // Below and left of the point, because a segment's label can sit above and right of it
          markPoint(middle, m.mid.q, m.mid.p, cfg, { qLabel: 'Qm', pLabel: 'Pm' });
          textBg(middle, plotX(m.mid.q, cfg) - 12, plotY(m.mid.p, cfg) + 20, 'Midpoint: |Ed| = 1', { 'font-size': 14, 'font-weight': 'bold', fill: C.ink, 'text-anchor': 'end' });

          m.segments.forEach(s => {
            markPoint(ends, s.qa, s.pa, cfg, { qLabel: `Q${s.i}`, pLabel: `P${s.i}`, color: C.ink });
            if (Number.isNaN(s.e)) return;
            markPoint(ends, s.qb, s.pb, cfg, { qLabel: `Q${s.i}'`, pLabel: `P${s.i}'`, color: C.ink });
            const text = cfg.symbolic ? `Segment ${s.i}: ${s.kind}` : `Segment ${s.i}: ${stated(s.e)}, ${s.kind}`;
            // Near the right edge the label ends at the plot's edge rather than running past it
            const x = plotX((s.qa + s.qb) / 2, cfg) + 18;
            const fits = x + estimateWidth(text, 13, true) <= W - PAD.right;
            textBg(answers, fits ? x : W - PAD.right - 4, plotY((s.pa + s.pb) / 2, cfg) - 14, text, { 'font-size': 13, 'font-weight': 'bold', fill: C.ink, 'text-anchor': fits ? 'start' : 'end' });
          });
        },
      }];
    },

    summary(m, v) {
      if (!m.valid) return [['Demand', 'Enter a positive price and a positive quantity for the two ends of the curve']];
      const rows = [['Midpoint', `Q = ${show(m.mid.q)}, P = ${v.pricePrefix}${show(m.mid.p)}: unit elastic. Elastic above it, inelastic below it`]];
      m.segments.forEach(s => {
        rows.push([`Segment ${s.i}`, `P ${show(s.pa)} to ${show(s.pb)}, Q ${show(s.qa)} to ${show(s.qb)}: ${working(s.qa, s.pa, s.qb, s.pb, s.e)}`]);
      });
      return rows;
    },

    tests: [
      {
        name: 'elastic above the midpoint, unit elastic across it, inelastic below it',
        check(m, t) {
          t.near(m.mid.q, 50, 'midpoint quantity');
          t.near(m.mid.p, 10, 'midpoint price');
          t.near(m.line.evalAt(50), 10, 'the midpoint is on the curve');
          const [high, middle, low] = m.segments;
          // P = 20 - 0.2Q, so these quantities are 10 and 20; (10/15) / (-2/17) = -17/3
          t.near(high.qa, 10, 'quantity at $18'); t.near(high.qb, 20, 'quantity at $16');
          t.near(high.e, -17 / 3, 'high segment'); t.ok(high.kind === 'elastic', 'high is elastic');
          // Q 40 to 60: (20/50) / (-4/10) = -1
          t.near(middle.e, -1, 'across the midpoint'); t.ok(middle.kind === 'unit elastic', 'middle is unit elastic');
          // Q 80 to 90: (10/85) / (-2/3) = -3/17
          t.near(low.e, -3 / 17, 'low segment'); t.ok(low.kind === 'inelastic', 'low is inelastic');
        },
      },
      {
        name: 'a segment measures the same in either direction',
        v: { seg1P0: 16, seg1P1: 18 },
        check(m, t) { t.near(m.segments[0].e, -17 / 3, 'reversed'); },
      },
      {
        name: 'switched-off segments are left out',
        v: { seg2On: false, seg3On: false },
        check(m, t) {
          t.near(m.segments.length, 1, 'one segment');
          t.near(m.segments[0].i, 1, 'the first');
        },
      },
      {
        name: 'prices off the curve are held to its ends, reaching both axes',
        v: { seg1P0: 30, seg1P1: 18, seg3P0: 2, seg3P1: -5 },
        check(m, t) {
          const [high, , low] = m.segments;
          t.near(high.pa, 20, 'held at the top');
          t.near(high.qa, 0, 'on the price axis');
          // Q 0 to 10: (10/5) / (-2/19) = -19
          t.near(high.e, -19, 'high segment from the axis');
          t.near(low.pb, 0, 'held at zero');
          t.near(low.qb, 100, 'on the quantity axis');
          // Q 90 to 100: (10/95) / (-2/1) = -1/19
          t.near(low.e, -1 / 19, 'low segment to the axis');
        },
      },
      {
        name: 'a segment with no price change has no elasticity',
        v: { seg1P1: 18 },
        check(m, t) {
          t.ok(Number.isNaN(m.segments[0].e), 'undefined');
          t.ok(m.segments[0].kind === 'undefined', 'named');
        },
      },
      {
        name: 'a curve with a zero end is not a demand curve, and says so',
        v: { qInt: 0 },
        check(m, t) {
          t.ok(!m.valid, 'not valid');
          t.near(m.segments.length, 0, 'no segments');
        },
      },
      {
        name: 'question mode shows the segments for the student to measure',
        v: { mode: 'question' },
        check(m, t) { t.near(m.segments.length, 3, 'three segments'); },
      },
    ],
  });

  // ---- Total revenue rectangles ----

  // What is left of the rectangle out to (q, p) once the shared rectangle out to (qLow, pLow) is taken out
  function restOfRectangle(q, p, qLow, pLow) {
    if (!(q > 0) || !(p > 0)) return null;
    if (q > qLow && p > pLow) return [[0, pLow], [qLow, pLow], [qLow, 0], [q, 0], [q, p], [0, p]];
    if (q > qLow) return [[qLow, 0], [q, 0], [q, p], [qLow, p]];
    if (p > pLow) return [[0, pLow], [q, pLow], [q, p], [0, p]];
    return null;
  }

  function revenueCase(q0, p0, q1, p1) {
    const qLow = Math.min(q0, q1), pLow = Math.min(p0, p1);
    const tr0 = p0 * q0, tr1 = p1 * q1, kept = pLow * qLow;
    const e = midpointElasticity(q0, p0, q1, p1);
    const change = tr1 - tr0;
    let verdict;
    if (p1 === p0) verdict = 'No price change, so the test says nothing';
    else if (Math.abs(change) < 1e-9) verdict = 'Revenue does not change: unit elastic';
    else if ((p1 > p0) === (change > 0)) verdict = 'Price and revenue move together: inelastic';
    else verdict = 'Price and revenue move in opposite directions: elastic';
    return {
      q0, p0, q1, p1, tr0, tr1, kept, change, e, verdict,
      gained: tr1 - kept, lost: tr0 - kept,
      line: lineFromPoints(q0, p0, q1, p1),
      keptPoly: [[0, 0], [qLow, 0], [qLow, pLow], [0, pLow]],
      gainedPoly: restOfRectangle(q1, p1, qLow, pLow),
      lostPoly: restOfRectangle(q0, p0, qLow, pLow),
    };
  }

  GraphTypes.register({
    id: 'revenue-rectangles',
    label: 'Total Revenue Test',
    group: 'Ch 5 Elasticity',
    cols: 2,
    steps: ['Demand and the price change', 'Old revenue', 'New revenue', 'Revenue gained and lost'],
    questionStep: 1,
    fields: [
      { id: 'q0', label: 'Starting quantity', type: 'number', value: 100 },
      { id: 'p0', label: 'Starting price', type: 'number', value: 10, step: 0.5 },
      { id: 'p1', label: 'New price', type: 'number', value: 12, step: 0.5 },
      { id: 'qInelastic', label: 'New quantity, inelastic demand', type: 'number', value: 90 },
      { id: 'qElastic', label: 'New quantity, elastic demand', type: 'number', value: 50 },
    ],
    presets: [
      { label: 'Price rises', values: { p1: 12, qInelastic: 90, qElastic: 50 } },
      { label: 'Price falls', values: { p1: 8, qInelastic: 110, qElastic: 150 } },
    ],

    compute(v) {
      return {
        inelastic: revenueCase(v.q0, v.p0, v.qInelastic, v.p1),
        elastic: revenueCase(v.q0, v.p0, v.qElastic, v.p1),
      };
    },

    panels(v, m) {
      const points = [[Math.max(v.q0, v.qInelastic, v.qElastic) * 1.5, Math.max(v.p0, v.p1) * 1.5]];
      const money = n => `${v.pricePrefix}${show(n)}`;
      let first;
      const panel = (title, r) => ({
        title,
        points,
        draw(svg, cfg) {
          if (first) matchAxes(svg, cfg, first); else first = cfg;
          const label = (word, n) => (cfg.symbolic ? word : `${word}\n${money(n)}`);
          // Shading first, so the curve and the rectangles' outlines sit on top of it
          const regions = layer(svg, 4);
          if (r.kept > 0) shade(regions, r.keptPoly, cfg, 'neutral', label('Kept', r.kept));
          if (r.lostPoly) shade(regions, r.lostPoly, cfg, 'loss', label('Lost', r.lost));
          if (r.gainedPoly) shade(regions, r.gainedPoly, cfg, 'gain', label('Gained', r.gained));

          const curve = layer(svg, 1), oldBox = layer(svg, 2), newBox = layer(svg, 3), marks = layer(svg, 1);
          drawCurve(curve, r.line, cfg, C.demand, 'Demand');
          const outline = (group, q, p, color, dashed) => {
            const attrs = { x: plotX(0, cfg), y: plotY(p, cfg), width: plotX(q, cfg) - plotX(0, cfg), height: plotY(0, cfg) - plotY(p, cfg), fill: 'none', stroke: color, 'stroke-width': 2.5 };
            if (dashed) attrs['stroke-dasharray'] = '8,5';
            el('rect', attrs, group);
          };
          outline(oldBox, r.q0, r.p0, C.ink, false);
          outline(newBox, r.q1, r.p1, C.policy, true);
          const inCorner = (group, row, text, color) => textBg(group, plotX(0, cfg) + 8, plotY(0, cfg) - 10 - row * 17, text, { 'font-size': 13, 'font-weight': 'bold', fill: color });
          inCorner(oldBox, 1, cfg.symbolic ? 'Old revenue: P0 x Q0' : `Old revenue: ${money(r.tr0)}`, C.ink);
          inCorner(newBox, 0, cfg.symbolic ? 'New revenue: P1 x Q1' : `New revenue: ${money(r.tr1)}`, C.policy);

          markPoint(marks, r.q0, r.p0, cfg, { label: 'A', qLabel: 'Q0', pLabel: 'P0' });
          markSecondPoint(marks, r.q0, r.p0, r.q1, r.p1, cfg);
        },
      });
      return [panel('Inelastic demand', m.inelastic), panel('Elastic demand', m.elastic)];
    },

    summary(m, v) {
      const money = n => `${v.pricePrefix}${show(n)}`;
      const line = r => `${money(r.tr0)} to ${money(r.tr1)}: gained ${money(r.gained)}, lost ${money(r.lost)}, change ${signed(r.change, v.pricePrefix)}. ${r.verdict}`;
      return [
        ['Inelastic demand', line(m.inelastic)],
        ['Elastic demand', line(m.elastic)],
      ];
    },

    tests: [
      {
        name: 'a price rise: inelastic demand gains revenue, elastic demand loses it',
        check(m, t) {
          const a = m.inelastic, b = m.elastic;
          t.near(a.tr0, 1000, 'old revenue: 10 * 100');
          t.near(a.tr1, 1080, 'inelastic new revenue: 12 * 90');
          t.near(a.gained, 180, 'inelastic gain: 2 * 90');
          t.near(a.lost, 100, 'inelastic loss: 10 * 10');
          t.near(a.kept, 900, 'inelastic kept: 10 * 90');
          t.near(b.tr1, 600, 'elastic new revenue: 12 * 50');
          t.near(b.gained, 100, 'elastic gain: 2 * 50');
          t.near(b.lost, 500, 'elastic loss: 10 * 50');
          t.ok(a.verdict.includes('inelastic'), 'inelastic verdict');
          t.ok(b.verdict.includes(': elastic'), 'elastic verdict');
        },
      },
      {
        name: 'the rectangles add up: new revenue less old is gained less lost, and areas match',
        check(m, t) {
          [m.inelastic, m.elastic].forEach(r => {
            t.near(r.tr1 - r.tr0, r.gained - r.lost, 'accounting identity');
            t.near(polyArea(r.keptPoly) + polyArea(r.lostPoly), r.tr0, 'old rectangle');
            t.near(polyArea(r.keptPoly) + polyArea(r.gainedPoly), r.tr1, 'new rectangle');
            // Revenue change = average quantity * price change * (1 + elasticity)
            t.near(r.change, ((r.q0 + r.q1) / 2) * (r.p1 - r.p0) * (1 + r.e), 'midpoint identity');
          });
        },
      },
      {
        name: 'a price fall: elastic demand gains revenue, inelastic demand loses it',
        v: { p1: 8, qInelastic: 110, qElastic: 150 },
        check(m, t) {
          const a = m.inelastic, b = m.elastic;
          t.near(a.tr1, 880, 'inelastic new revenue: 8 * 110');
          t.near(a.gained, 80, 'inelastic gain: 8 * 10');
          t.near(a.lost, 200, 'inelastic loss: 2 * 100');
          t.near(b.tr1, 1200, 'elastic new revenue: 8 * 150');
          t.near(b.gained, 400, 'elastic gain: 8 * 50');
          t.near(b.lost, 200, 'elastic loss: 2 * 100');
          t.ok(a.verdict.includes('inelastic'), 'inelastic verdict');
          t.ok(b.verdict.includes(': elastic'), 'elastic verdict');
          t.near(polyArea(b.gainedPoly), 400, 'gain area');
        },
      },
      {
        name: 'unit elastic: revenue stays put, and the midpoint elasticity agrees',
        v: { p1: 20, qElastic: 50 },
        check(m, t) {
          t.near(m.elastic.tr1, 1000, '20 * 50');
          t.near(m.elastic.e, -1, '(-50/75) / (10/15)');
          t.ok(m.elastic.verdict.includes('unit elastic'), 'verdict');
        },
      },
      {
        name: 'vertical demand: all gain, no loss',
        v: { qInelastic: 100 },
        check(m, t) {
          t.ok(m.inelastic.line.vertical, 'vertical');
          t.near(m.inelastic.gained, 200, '2 * 100');
          t.near(m.inelastic.lost, 0, 'no loss');
          t.ok(m.inelastic.lostPoly === null, 'no region to shade');
          t.near(m.inelastic.e, 0, 'perfectly inelastic');
        },
      },
      {
        name: 'horizontal demand: no price change, so the test says nothing',
        v: { p1: 10, qElastic: 50 },
        check(m, t) {
          t.near(m.elastic.line.slope, 0, 'flat');
          t.near(m.elastic.gained, 0, 'no gain');
          t.near(m.elastic.lost, 500, 'only lost quantity');
          t.ok(m.elastic.verdict.includes('No price change'), 'verdict');
        },
      },
      {
        name: 'quantity falling to zero loses all the old revenue',
        v: { qElastic: 0 },
        check(m, t) {
          t.near(m.elastic.tr1, 0, 'nothing sold');
          t.near(m.elastic.lost, 1000, 'all of it');
          t.near(m.elastic.kept, 0, 'none kept');
          t.ok(m.elastic.gainedPoly === null, 'no gain region');
        },
      },
      {
        name: 'price and quantity both falling (not a demand curve) still adds up',
        v: { p1: 8, qInelastic: 90 },
        check(m, t) {
          t.near(m.inelastic.tr1, 720, '8 * 90');
          t.near(m.inelastic.lost, 280, 'an L-shaped loss');
          t.near(polyArea(m.inelastic.lostPoly), 280, 'its area');
          t.near(m.inelastic.gained, 0, 'no gain');
        },
      },
      {
        name: 'zero amounts do not break it',
        v: { q0: 0, p0: 0, p1: 0, qInelastic: 0, qElastic: 0 },
        check(m, t) {
          t.near(m.elastic.tr0, 0, 'no revenue');
          t.ok(Number.isNaN(m.elastic.e), 'no elasticity');
        },
      },
      {
        name: 'question mode leaves the rectangles for the student',
        v: { mode: 'question' },
        check(m, t) { t.near(m.inelastic.tr1, 1080, 'the model still knows it'); },
      },
    ],
  });

  // ---- Supply elasticity: one demand shift, two supply curves ----

  GraphTypes.register({
    id: 'supply-elasticity-shift',
    label: 'Supply Elasticity',
    group: 'Ch 5 Elasticity',
    cols: 2,
    steps: ['Starting market', 'Demand shifts', 'New equilibrium'],
    questionStep: 2,
    fields: [
      { id: 'q0', label: 'Starting quantity', type: 'number', value: 100 },
      { id: 'p0', label: 'Starting price', type: 'number', value: 10, step: 0.5 },
      { id: 'dTop', label: 'Demand: price where quantity reaches zero', type: 'number', value: 15, step: 0.5 },
      { id: 'shift', label: 'Demand shift, in quantity (negative is left)', type: 'number', value: 80, step: 10 },
      { id: 'dqInelastic', label: 'Inelastic supply: extra units per $1 (0 is vertical)', type: 'number', value: 5, min: 0 },
      { id: 'dqElastic', label: 'Elastic supply: extra units per $1', type: 'number', value: 20, min: 0 },
      { id: 'flatElastic', label: 'Make the elastic supply perfectly elastic (horizontal)', type: 'checkbox', value: false },
    ],
    presets: [
      { label: 'Demand rises', values: { shift: 80, dqInelastic: 5, dqElastic: 20, flatElastic: false } },
      { label: 'Demand falls', values: { shift: -40, dqInelastic: 5, dqElastic: 20, flatElastic: false } },
      { label: 'Vertical vs horizontal', values: { shift: 80, dqInelastic: 0, flatElastic: true } },
    ],

    compute(v) {
      if (!(v.q0 > 0)) return { valid: false };
      const demand = lineFromPoints(0, v.dTop, v.q0, v.p0);
      const shifted = shiftLine(demand, v.shift, 0);
      const outcome = supply => {
        const eq = intersect(supply, shifted);
        const onAxes = !!eq && eq.q >= -1e-9 && eq.p >= -1e-9;
        const es = onAxes ? midpointElasticity(v.q0, v.p0, eq.q, eq.p) : NaN;
        return { supply, eq: onAxes ? eq : null, dq: onAxes ? eq.q - v.q0 : NaN, dp: onAxes ? eq.p - v.p0 : NaN, es };
      };
      const inelastic = outcome(lineFromPoints(v.q0, v.p0, v.q0 + nonNeg(v.dqInelastic), v.p0 + 1));
      const elastic = outcome(v.flatElastic ? lineFromPoints(v.q0, v.p0, v.q0 + 1, v.p0) : lineFromPoints(v.q0, v.p0, v.q0 + nonNeg(v.dqElastic), v.p0 + 1));
      return { valid: true, demand, shifted, inelastic, elastic };
    },

    panels(v, m) {
      if (!m.valid) return [{ points: [[10, 10]], draw() {} }, { points: [[10, 10]], draw() {} }];
      // One scale for both, so the moves can be compared by eye
      const eqs = [m.inelastic.eq, m.elastic.eq].filter(Boolean);
      const qHi = Math.max(v.q0, ...eqs.map(e => e.q), v.q0 + v.shift);
      const pHi = Math.max(v.p0, v.dTop, m.shifted.evalAt(0), ...eqs.map(e => e.p));
      const points = [[qHi * 1.25, pHi * 1.1]];
      const direction = v.shift >= 0 ? 'up' : 'down';
      let first;
      const panel = (title, r, other) => ({
        title,
        points,
        draw(svg, cfg) {
          if (first) matchAxes(svg, cfg, first); else first = cfg;
          const start = layer(svg, 1), moved = layer(svg, 2), result = layer(svg, 3);
          drawCurve(start, r.supply, cfg, C.supply, 'S');
          drawCurve(start, m.demand, cfg, C.demand, 'D0');
          markPoint(start, v.q0, v.p0, cfg, { label: 'A', qLabel: 'Q0', pLabel: 'P0' });

          // No shift, or sliding a flat curve along itself, leaves D1 on top of D0
          if (v.shift !== 0 && Math.abs(m.demand.slope) > 1e-9) drawCurve(moved, m.shifted, cfg, C.shiftDemand, 'D1', true);
          // The arrow runs on the far side of the starting point from where supply and the new demand cross
          const arrowQ = v.q0 * (v.shift >= 0 ? 1.6 : 0.75);
          const y = plotY(m.demand.evalAt(arrowQ), cfg), x1 = plotX(arrowQ, cfg), x2 = plotX(arrowQ + v.shift, cfg);
          if (Math.abs(x2 - x1) > 24 && x2 > PAD.left && x2 < W - PAD.right && y > PAD.top && y < H - PAD.bottom) drawArrow(moved, x1, y, x2, y, C.shiftDemand);

          if (!r.eq) {
            lowCornerNote(result, 'The curves meet off the axes');
            return;
          }
          markSecondPoint(result, v.q0, v.p0, r.eq.q, r.eq.p, cfg);
          if (cfg.symbolic) {
            if (other.eq && r.dq !== other.dq) {
              const bigPrice = Math.abs(r.dp) > Math.abs(other.dp);
              lowCornerNote(result, `Price moves ${direction} ${bigPrice ? 'more' : 'less'}`, 1);
              lowCornerNote(result, `Quantity moves ${direction} ${bigPrice ? 'less' : 'more'}`, 0);
            }
          } else {
            lowCornerNote(result, `Change in price: ${signed(r.dp, v.pricePrefix)}`, 1);
            lowCornerNote(result, `Change in quantity: ${signed(r.dq)}`, 0);
          }
        },
      });
      return [panel('Inelastic supply', m.inelastic, m.elastic), panel('Elastic supply', m.elastic, m.inelastic)];
    },

    summary(m, v) {
      if (!m.valid) return [['Market', 'Enter a positive starting quantity']];
      const line = r => (r.eq
        ? `new Q = ${show(r.eq.q)}, new P = ${v.pricePrefix}${show(r.eq.p)}; quantity ${signed(r.dq)}, price ${signed(r.dp, v.pricePrefix)}; midpoint ${stated(r.es, false)}`
        : 'the curves meet off the axes, so there is no market at a positive price and quantity');
      return [['Inelastic supply', line(m.inelastic)], ['Elastic supply', line(m.elastic)]];
    },

    tests: [
      {
        name: 'the same demand shift moves price more with inelastic supply and quantity more with elastic supply',
        check(m, t) {
          // D1: P = 19 - 0.05Q. Inelastic S: P = 10 + 0.2(Q - 100), so 0.25Q = 29, Q = 116, P = 13.2
          t.near(m.inelastic.eq.q, 116, 'inelastic quantity');
          t.near(m.inelastic.eq.p, 13.2, 'inelastic price');
          // Elastic S: P = 10 + 0.05(Q - 100), so 0.1Q = 14, Q = 140, P = 12
          t.near(m.elastic.eq.q, 140, 'elastic quantity');
          t.near(m.elastic.eq.p, 12, 'elastic price');
          t.near(m.inelastic.dp, 3.2, 'inelastic price change');
          t.near(m.elastic.dp, 2, 'elastic price change');
          t.ok(m.inelastic.dp > m.elastic.dp, 'price moves more with inelastic supply');
          t.ok(m.inelastic.dq < m.elastic.dq, 'quantity moves more with elastic supply');
          // Supply elasticities along each curve: (16/108) / (3.2/11.6) and (40/120) / (2/11)
          t.near(m.inelastic.es, 0.53704, 'inelastic elasticity', 1e-4);
          t.near(m.elastic.es, 11 / 6, 'elastic elasticity');
          t.ok(m.inelastic.es < 1 && m.elastic.es > 1, 'on the right sides of 1');
        },
      },
      {
        name: 'both supply curves and demand start from the same point',
        check(m, t) {
          t.near(m.demand.evalAt(100), 10, 'demand');
          t.near(m.inelastic.supply.evalAt(100), 10, 'inelastic supply');
          t.near(m.elastic.supply.evalAt(100), 10, 'elastic supply');
          t.near(m.shifted.evalAt(180), 10, 'the shift moves demand 80 units right');
        },
      },
      {
        name: 'a fall in demand lowers both price and quantity',
        v: { shift: -40 },
        check(m, t) {
          // D1: P = 13 - 0.05Q. Inelastic: 0.25Q = 23, Q = 92, P = 8.4. Elastic: 0.1Q = 8, Q = 80, P = 9
          t.near(m.inelastic.eq.q, 92, 'inelastic quantity');
          t.near(m.inelastic.eq.p, 8.4, 'inelastic price');
          t.near(m.elastic.eq.q, 80, 'elastic quantity');
          t.near(m.elastic.eq.p, 9, 'elastic price');
        },
      },
      {
        name: 'vertical supply takes the whole shift in price, horizontal supply takes it all in quantity',
        v: { dqInelastic: 0, flatElastic: true },
        check(m, t) {
          t.ok(m.inelastic.supply.vertical, 'vertical');
          t.near(m.inelastic.eq.q, 100, 'quantity stays');
          t.near(m.inelastic.eq.p, 14, 'P = 19 - 0.05 * 100');
          t.near(m.inelastic.dq, 0, 'no change in quantity');
          t.near(m.elastic.supply.slope, 0, 'flat');
          t.near(m.elastic.eq.q, 180, 'the full shift');
          t.near(m.elastic.eq.p, 10, 'price stays');
          t.ok(m.elastic.es === Infinity, 'perfectly elastic');
          t.near(m.inelastic.es, 0, 'perfectly inelastic');
        },
      },
      {
        name: 'no shift leaves the market at the start',
        v: { shift: 0 },
        check(m, t) {
          t.near(m.inelastic.eq.q, 100, 'same quantity');
          t.near(m.elastic.eq.p, 10, 'same price');
          t.ok(Number.isNaN(m.inelastic.es), 'nothing to measure');
        },
      },
      {
        name: 'a shift so large the curves meet off the axes is reported, not plotted',
        v: { shift: -400 },
        check(m, t) {
          // D1: P = -5 - 0.05Q. With the inelastic supply, 0.25Q = 5, Q = 20, P = -6: a negative price
          t.ok(m.inelastic.eq === null, 'no market');
          t.ok(Number.isNaN(m.inelastic.dq), 'nothing to report');
        },
      },
      {
        name: 'flat demand and flat supply never meet',
        v: { dTop: 10, flatElastic: true },
        check(m, t) {
          t.ok(m.elastic.eq === null, 'parallel lines');
          t.near(m.inelastic.eq.p, 10, 'the sloped supply still meets flat demand at its price');
          t.near(m.inelastic.eq.q, 100, 'quantity at that price');
        },
      },
      {
        name: 'a zero starting quantity is refused',
        v: { q0: 0 },
        check(m, t) { t.ok(!m.valid, 'not valid'); },
      },
      {
        name: 'question mode leaves the new equilibrium for the student',
        v: { mode: 'question' },
        check(m, t) { t.near(m.elastic.eq.q, 140, 'the model still knows it'); },
      },
    ],
  });
})();
