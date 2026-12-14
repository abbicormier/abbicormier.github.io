// Ch 9: imports, exports, gains from trade, tariffs, import quotas.

// Market math and drawing shared with the Ch 12 graphs in types/labor.js, which loads after this file.
const TradeKit = (() => {
  const isFlat = line => !line.vertical && Math.abs(line.slope) < 1e-9;
  const fmtAmount = n => (isFinite(n) ? fmtNum(n) : 'unlimited');

  return {
    fmtAmount,

    // Quantities never go below zero. A flat curve offers any amount once the price clears it.
    qSupplied(s, p) {
      if (s.vertical) return Math.max(s.q, 0);
      if (isFlat(s)) return p > s.intercept ? Infinity : 0;
      return Math.max(s.qAt(p), 0);
    },
    qDemanded(d, p) {
      if (d.vertical) return Math.max(d.q, 0);
      if (isFlat(d)) return p < d.intercept ? Infinity : 0;
      return Math.max(d.qAt(p), 0);
    },

    // A named number for the graph, or the name alone on conceptual axes
    amount(cfg, name, value, prefix = '') {
      return cfg.symbolic ? name : `${name}: ${prefix}${fmtAmount(value)}`;
    },

    // markPoint that follows the page's "show dashed lines" box and skips an unlimited quantity
    mark(svg, q, p, cfg, opts = {}) {
      if (isFinite(q) && isFinite(p)) markPoint(svg, q, p, cfg, { guides: cfg.showDashed !== false, ...opts });
    },

    // shade() that leaves out regions with no area, so a zero amount gets no stray label. The label
    // sits at the region's middle, about two thirds of its width across, so a narrow one gets the short
    // form. `at` moves the label to a [q, p] clear of whatever crosses the middle.
    shadeArea(svg, poly, cfg, kind, label, { short, at } = {}) {
      const area = poly ? polyArea(poly) : 0;
      if (!isFinite(area) || area <= 1e-9) return;
      const qs = poly.map(pt => pt[0]);
      const width = plotX(Math.max(...qs), cfg) - plotX(Math.min(...qs), cfg);
      const text = short && label.length * 7.5 > width * (at ? 1 : 2 / 3) ? short : label;
      shade(svg, poly, cfg, kind, at ? '' : text);
      if (at) textBg(svg, plotX(at[0], cfg), plotY(at[1], cfg) + 4, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: REGIONS[kind].color });
    },

    // Horizontal bar marking the gap between two quantities at one price. The label goes above or
    // below the bar. 'right' also goes above, unless the bar is too short to hold it, then beside the bar.
    gapBar(svg, q1, q2, p, label, cfg, color, place = 'above') {
      if (![q1, q2, p].every(Number.isFinite)) return;
      const y = plotY(p, cfg) + (place === 'below' ? 10 : -10);
      const x1 = plotX(q1, cfg), x2 = plotX(q2, cfg);
      el('line', { x1, y1: y, x2, y2: y, stroke: color, 'stroke-width': 2 }, svg);
      [x1, x2].forEach(x => el('line', { x1: x, y1: y - 5, x2: x, y2: y + 5, stroke: color, 'stroke-width': 2 }, svg));
      const text = { 'font-size': 12, 'font-weight': 'bold', fill: color };
      if (place === 'right' && label.length * 7.5 > x2 - x1) textBg(svg, x2 + 8, y + 4, label, text);
      else textBg(svg, (x1 + x2) / 2, place === 'below' ? y + 18 : y - 8, label, { ...text, 'text-anchor': 'middle' });
    },

    // A price with no point on it: its value on the axis, or a name on conceptual axes
    priceTag(svg, p, cfg, label, color) {
      if (cfg.symbolic) {
        el('text', { x: PAD.left - 10, y: plotY(p, cfg) + 4, 'text-anchor': 'end', 'font-size': 13, 'font-weight': 'bold', fill: color }, svg).textContent = label;
      } else {
        drawInterceptLabels(svg, cfg.qtyMin, p, cfg, { color, skipX: true });
      }
    },

    // One line of explanation across the top of the plot
    note(svg, text) {
      textBg(svg, (PAD.left + W - PAD.right) / 2, PAD.top + 16, text, { 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 'bold', fill: C.ink });
    },
  };
})();

(() => {
  const { qSupplied, qDemanded, fmtAmount, amount, mark, shadeArea, gapBar, priceTag, note } = TradeKit;

  const areaOf = poly => (poly ? polyArea(poly) : Infinity);
  const finitePoly = poly => (poly.flat().every(Number.isFinite) ? poly : null);
  const money = (v, n) => `${v.pricePrefix}${fmtNum(n)}`;

  // The no-trade outcome, or null when the curves only meet left of the price axis: supply starts
  // above anything buyers will pay, so with no trade the good isn't sold. Curves that only meet
  // below zero mean more is offered than wanted even when free, so the price stops at zero.
  function noTrade(s, d) {
    const eq = intersect(s, d);
    if (!eq || eq.q <= 0) return null;
    return eq.p < 0 ? { q: qDemanded(d, 0), p: 0 } : eq;
  }

  // At the no-trade price the market clears, even where a flat curve leaves the quantity open
  function quantitiesAt(s, d, p, eq) {
    if (eq && Math.abs(p - eq.p) < 1e-9) return { qS: eq.q, qD: eq.q };
    return { qS: qSupplied(s, p), qD: qDemanded(d, p) };
  }

  // Surplus polygons at a price. Null means no finite area: vertical demand has no top to measure from.
  function csPoly(d, p, qD) {
    if (d.vertical || !isFinite(qD)) return null;
    return qD > 0 ? [[0, d.evalAt(0)], [qD, p], [0, p]] : [];
  }
  function psPoly(s, p, qS) {
    if (!isFinite(qS)) return null;
    if (s.vertical) return [[0, 0], [qS, 0], [qS, p], [0, p]];
    if (qS <= 0) return [];
    const bottom = s.evalAt(0);
    return bottom >= 0 ? [[0, bottom], [qS, p], [0, p]] : [[0, 0], [s.qAt(0), 0], [qS, p], [0, p]];
  }

  // A market open to trade at world price pw. The gap between the quantities is the only thing that
  // decides imports or exports, so nothing on the form can contradict the world price.
  function openMarket(s, d, pw) {
    const eq = noTrade(s, d);
    const { qS, qD } = quantitiesAt(s, d, pw, eq);
    const gap = qD - qS;
    const side = gap > 1e-9 ? 'imports' : gap < -1e-9 ? 'exports' : 'none';
    const cs = csPoly(d, pw, qD), ps = psPoly(s, pw, qS);
    return {
      eq, pw, qS, qD, side,
      imports: side === 'imports' ? gap : 0,
      exports: side === 'exports' ? -gap : 0,
      csPoly: cs, psPoly: ps,
      cs: areaOf(cs), ps: areaOf(ps), total: areaOf(cs) + areaOf(ps),
    };
  }

  // Corners that must show on every trade graph: the curves' ends on the axes and where supply starts
  function curvePoints(s, d) {
    const top = d.vertical ? (s.vertical ? 0 : s.evalAt(d.q) * 1.5) : d.evalAt(0);
    return [[0, top], [qDemanded(d, 0), 0], [qSupplied(s, top), top], [0, s.vertical ? NaN : s.evalAt(0)]];
  }

  const tradeRow = m => (m.side === 'imports' ? ['Imports', fmtAmount(m.imports)]
    : m.side === 'exports' ? ['Exports', fmtAmount(m.exports)]
      : ['Trade', 'none, the world price equals the no-trade price']);

  const eqRow = (m, v) => ['No trade', m.eq ? `Q = ${fmtNum(m.eq.q)}, P = ${money(v, m.eq.p)}` : 'no domestic market'];

  // ---- Imports and exports ----

  GraphTypes.register({
    id: 'trade-imports-exports',
    label: 'Imports & Exports',
    group: 'Ch 9 International Trade',
    replaces: 'trade',
    usesSD: true,
    steps: ['No-trade equilibrium', 'World price', 'Quantities at the world price', 'Imports or exports', 'Surplus at the world price'],
    questionStep: 2,
    fields: [
      { id: 'worldPrice', label: 'World price', type: 'number', value: 4, step: 0.5 },
      { id: 'showRegions', label: 'Show CS/PS regions', type: 'checkbox', value: true },
      { id: 'showLabels', label: 'Show import/export bracket', type: 'checkbox', value: true },
    ],
    presets: [
      { label: 'World price $4', values: { worldPrice: 4 } },
      { label: 'World price $7', values: { worldPrice: 7 } },
      { label: 'World price $10', values: { worldPrice: 10 } },
    ],

    compute(v) {
      return openMarket(v.supply, v.demand, Math.max(v.worldPrice, 0));
    },

    panels(v, m) {
      return [{
        points: [...curvePoints(v.supply, v.demand), [m.qS, m.pw], [m.qD, m.pw]],
        draw(svg, cfg) {
          if (v.showRegions) {
            const surplus = layer(svg, 5);
            shadeArea(surplus, m.csPoly, cfg, 'cs');
            shadeArea(surplus, m.psPoly, cfg, 'ps');
          }
          const market = layer(svg, 1);
          drawCurve(market, v.supply, cfg, C.supply, v.s0Label);
          drawCurve(market, v.demand, cfg, C.demand, v.d0Label);
          const same = m.side === 'none';
          if (m.eq) mark(market, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: same ? undefined : 'P*' });

          const world = layer(svg, 2);
          drawHLine(world, m.pw, cfg, C.social, 'World price');
          priceTag(world, m.pw, cfg, 'Pw', C.social);

          const quantities = layer(svg, 3);
          if (!same) {
            mark(quantities, m.qS, m.pw, cfg, { qLabel: 'Qs', color: C.supply });
            mark(quantities, m.qD, m.pw, cfg, { qLabel: 'Qd', color: C.demand });
          }

          if (!v.showLabels) return;
          const gap = layer(svg, 4);
          if (m.side === 'imports') gapBar(gap, m.qS, m.qD, m.pw, amount(cfg, 'Imports', m.imports), cfg, C.social, 'below');
          if (m.side === 'exports') gapBar(gap, m.qD, m.qS, m.pw, amount(cfg, 'Exports', m.exports), cfg, C.social);
          if (same) note(gap, 'No trade: the world price equals the no-trade price');
        },
      }];
    },

    summary(m, v) {
      const rows = [
        eqRow(m, v),
        ['World price', money(v, m.pw)],
        ['Quantity supplied', fmtAmount(m.qS)],
        ['Quantity demanded', fmtAmount(m.qD)],
        tradeRow(m),
        ['Consumer surplus', fmtAmount(m.cs)],
        ['Producer surplus', fmtAmount(m.ps)],
      ];
      if (m.qS === 0 && m.side === 'imports') rows.push(['Domestic firms', 'produce nothing at this price']);
      if (m.qD === 0 && m.side === 'exports') rows.push(['Domestic buyers', 'buy nothing at this price']);
      return rows;
    },

    // Default market: supply Q = 25P, demand Q = 350 - 25P, no-trade point Q = 175 at $7
    tests: [
      {
        name: 'a low world price means imports equal to the gap between the quantities',
        check(m, t) {
          t.ok(m.side === 'imports', 'imports');
          t.near(m.qS, 100, 'quantity supplied');
          t.near(m.qD, 250, 'quantity demanded');
          t.near(m.imports, m.qD - m.qS, 'imports equal the gap');
          t.near(m.imports, 150, 'imports');
          t.near(m.exports, 0, 'exports');
          t.near(m.cs, 1250, 'consumer surplus, 0.5 x 250 x 10');
          t.near(m.ps, 200, 'producer surplus, 0.5 x 100 x 4');
        },
      },
      {
        name: 'a high world price means exports equal to the gap between the quantities',
        v: { worldPrice: 10 },
        check(m, t) {
          t.ok(m.side === 'exports', 'exports');
          t.near(m.qS, 250, 'quantity supplied');
          t.near(m.qD, 100, 'quantity demanded');
          t.near(m.exports, m.qS - m.qD, 'exports equal the gap');
          t.near(m.exports, 150, 'exports');
          t.near(m.cs, 200, 'consumer surplus, 0.5 x 100 x 4');
          t.near(m.ps, 1250, 'producer surplus, 0.5 x 250 x 10');
        },
      },
      {
        name: 'the old importer/exporter dropdown value cannot overrule the world price',
        v: { worldPrice: 10, tradeType: 'import' },
        check(m, t) {
          t.ok(m.side === 'exports', 'a world price above no-trade is exports');
          t.near(m.imports, 0, 'imports');
        },
      },
      {
        name: 'a world price equal to the no-trade price means no trade',
        v: { worldPrice: 7 },
        check(m, t) {
          t.ok(m.side === 'none', 'no trade');
          t.near(m.imports, 0, 'imports');
          t.near(m.exports, 0, 'exports');
          t.near(m.qS, 175, 'quantity supplied');
          t.near(m.qD, 175, 'quantity demanded');
        },
      },
      {
        name: 'a world price below where supply starts clamps quantity supplied at zero',
        v: { worldPrice: 1, supply: lineFromPoints(0, 2, 100, 6) },
        check(m, t) {
          t.near(m.qS, 0, 'quantity supplied, not -25');
          t.near(m.qD, 325, 'quantity demanded');
          t.near(m.imports, 325, 'imports');
          t.near(m.ps, 0, 'producer surplus');
          t.near(m.cs, 2112.5, 'consumer surplus, 0.5 x 325 x 13');
        },
      },
      {
        name: 'a world price above the top of demand clamps quantity demanded at zero',
        v: { worldPrice: 15 },
        check(m, t) {
          t.near(m.qD, 0, 'quantity demanded, not -25');
          t.near(m.qS, 375, 'quantity supplied');
          t.near(m.exports, 375, 'exports');
          t.near(m.cs, 0, 'consumer surplus');
          t.near(m.ps, 2812.5, 'producer surplus, 0.5 x 375 x 15');
        },
      },
      {
        name: 'vertical supply stays put at any world price',
        v: { supply: lineFromPoints(100, 2, 100, 9) },
        check(m, t) {
          t.near(m.eq.p, 10, 'no-trade price');
          t.near(m.qS, 100, 'quantity supplied');
          t.near(m.imports, 150, 'imports');
          t.near(m.ps, 400, 'producer surplus, 100 x 4');
        },
      },
      {
        name: 'horizontal supply above the world price leaves everything to imports',
        v: { supply: lineFromPoints(0, 6, 300, 6) },
        check(m, t) {
          t.near(m.eq.q, 200, 'no-trade quantity');
          t.near(m.qS, 0, 'quantity supplied');
          t.near(m.imports, 250, 'imports');
          t.near(m.ps, 0, 'producer surplus');
        },
      },
      {
        name: 'horizontal supply below the world price offers unlimited exports',
        v: { supply: lineFromPoints(0, 6, 300, 6), worldPrice: 8 },
        check(m, t) {
          t.ok(m.side === 'exports', 'exports');
          t.ok(m.exports === Infinity, 'unlimited exports');
          t.near(m.qD, 150, 'quantity demanded');
        },
      },
      {
        name: 'curves that meet off the axes leave no market until trade opens',
        v: { supply: lineFromPoints(0, 16, 100, 20) },
        check(m, t) {
          t.ok(m.eq === null, 'no no-trade market');
          t.near(m.qS, 0, 'quantity supplied');
          t.near(m.imports, 250, 'imports');
        },
      },
      {
        name: 'supply that starts on the quantity axis gives a trapezoid of producer surplus',
        v: { supply: lineFromPoints(100, 0, 300, 4), demand: lineFromPoints(0, 10, 500, 0), worldPrice: 2 },
        check(m, t) {
          t.near(m.qS, 200, 'quantity supplied');
          t.near(m.qD, 400, 'quantity demanded');
          t.near(m.imports, 200, 'imports');
          t.near(m.ps, 300, 'producer surplus, 0.5 x (100 + 200) x 2');
          t.near(m.cs, 1600, 'consumer surplus, 0.5 x 400 x 8');
        },
      },
    ],
  });

  // ---- Gains from trade ----

  // Splits the winners' surplus into what they keep and the gain, shaded on its own. A curve that never
  // reaches the world price makes the gain four-sided, running up the price axis to where the curve starts.
  function splitGain(s, d, m) {
    const { eq, qS, qD, side, pw } = m;
    if (side === 'none') return { gainPoly: [], csShown: m.csPoly, psShown: m.psPoly };
    if (!isFinite(qS) || !isFinite(qD)) return { gainPoly: null, csShown: m.csPoly, psShown: m.psPoly };
    if (side === 'imports') {
      if (!eq) return { gainPoly: m.csPoly, csShown: [], psShown: m.psPoly };
      const sBottom = s.vertical ? NaN : s.evalAt(0);
      const start = qS === 0 && sBottom > pw ? [[0, pw], [0, sBottom]] : [[qS, pw]];
      return {
        gainPoly: [...start, [eq.q, eq.p], [qD, pw]],
        csShown: d.vertical ? null : [[0, d.evalAt(0)], [eq.q, eq.p], ...[...start].reverse(), [0, pw]],
        psShown: m.psPoly,
      };
    }
    if (!eq) return { gainPoly: m.psPoly, csShown: m.csPoly, psShown: [] };
    const dTop = d.vertical ? NaN : d.evalAt(0);
    const start = qD === 0 && dTop < pw ? [[0, pw], [0, dTop]] : [[qD, pw]];
    // Supply starting on the quantity axis adds a corner there, whether the gain or the kept part reaches it
    const onAxis = s.vertical ? s.q : s.qAt(0);
    const bottom = s.vertical ? -1 : s.evalAt(0);
    const freeGood = eq.p === 0 && onAxis > eq.q;
    const floor = bottom >= 0 ? [[0, bottom]] : eq.p > 0 ? [[0, 0], [onAxis, 0]] : [[0, 0]];
    return {
      gainPoly: [...start, [eq.q, eq.p], ...(freeGood ? [[onAxis, 0]] : []), [qS, pw]],
      csShown: m.csPoly,
      psShown: [...floor, [eq.q, eq.p], ...[...start].reverse(), [0, pw]],
    };
  }

  GraphTypes.register({
    id: 'trade-gains',
    label: 'Gains from Trade',
    group: 'Ch 9 International Trade',
    usesSD: true,
    steps: ['Market and world price', 'Surplus with no trade', 'Quantities at the world price', 'Surplus with trade', 'Gain from trade'],
    fields: [
      { id: 'worldPrice', label: 'World price', type: 'number', value: 4, step: 0.5 },
    ],
    presets: [
      { label: 'World price $4', values: { worldPrice: 4 } },
      { label: 'World price $10', values: { worldPrice: 10 } },
    ],

    compute(v) {
      const s = v.supply, d = v.demand;
      const m = openMarket(s, d, Math.max(v.worldPrice, 0));
      const csBeforePoly = m.eq ? csPoly(d, m.eq.p, m.eq.q) : [];
      const psBeforePoly = m.eq ? psPoly(s, m.eq.p, m.eq.q) : [];
      const split = splitGain(s, d, m);
      const csBefore = areaOf(csBeforePoly), psBefore = areaOf(psBeforePoly);
      // The world price moves one side up and the other down, and only a side that had surplus can lose it
      const consumersLose = m.side === 'exports' && (d.vertical || csBefore > m.cs);
      const producersLose = m.side === 'imports' && psBefore > m.ps;
      return {
        ...m, ...split, csBeforePoly, psBeforePoly, csBefore, psBefore,
        totalBefore: csBefore + psBefore,
        gain: areaOf(split.gainPoly),
        winners: m.side === 'imports' ? 'consumers' : m.side === 'exports' ? 'domestic producers' : 'no one',
        losers: consumersLose ? 'consumers' : producersLose ? 'domestic producers' : 'no one',
      };
    },

    panels(v, m) {
      // Both panels share one scale, so the surplus areas compare by eye
      const points = [...curvePoints(v.supply, v.demand), [m.qS, m.pw], [m.qD, m.pw]];
      return [
        {
          title: 'No trade',
          points,
          draw(svg, cfg) {
            const surplus = layer(svg, 2);
            shadeArea(surplus, m.csBeforePoly, cfg, 'cs', 'Consumer surplus', { short: 'CS' });
            shadeArea(surplus, m.psBeforePoly, cfg, 'ps', 'Producer surplus', { short: 'PS' });
            const market = layer(svg, 1);
            drawCurve(market, v.supply, cfg, C.supply, v.s0Label);
            drawCurve(market, v.demand, cfg, C.demand, v.d0Label);
            if (m.eq) mark(market, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: 'P*' });
          },
        },
        {
          title: 'With trade',
          points,
          draw(svg, cfg) {
            const surplus = layer(svg, 4);
            shadeArea(surplus, m.csShown, cfg, 'cs', 'Consumer surplus', { short: 'CS' });
            shadeArea(surplus, m.psShown, cfg, 'ps', 'Producer surplus', { short: 'PS' });
            shadeArea(layer(svg, 5), m.gainPoly, cfg, 'gain', 'Gain from trade', { short: 'Gain' });

            const market = layer(svg, 1);
            drawCurve(market, v.supply, cfg, C.supply, v.s0Label);
            drawCurve(market, v.demand, cfg, C.demand, v.d0Label);
            if (m.eq) markPoint(market, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, guides: false });
            drawHLine(market, m.pw, cfg, C.social, 'World price');
            priceTag(market, m.pw, cfg, 'Pw', C.social);

            const quantities = layer(svg, 3);
            mark(quantities, m.qS, m.pw, cfg, { qLabel: 'Qs', color: C.supply });
            mark(quantities, m.qD, m.pw, cfg, { qLabel: 'Qd', color: C.demand });
            if (m.side === 'none') note(quantities, 'No trade at this world price, so no gain');
          },
        },
      ];
    },

    summary(m, v) {
      return [
        eqRow(m, v),
        tradeRow(m),
        ['Consumer surplus', `${fmtAmount(m.csBefore)} to ${fmtAmount(m.cs)}`],
        ['Producer surplus', `${fmtAmount(m.psBefore)} to ${fmtAmount(m.ps)}`],
        ['Total surplus', `${fmtAmount(m.totalBefore)} to ${fmtAmount(m.total)}`],
        ['Gain from trade', fmtAmount(m.gain)],
        ['Winners', m.winners],
        ['Losers', m.losers],
      ];
    },

    tests: [
      {
        name: 'an importer gains the triangle, and consumers win while producers lose',
        check(m, t) {
          t.near(m.csBefore, 612.5, 'consumer surplus, no trade');
          t.near(m.psBefore, 612.5, 'producer surplus, no trade');
          t.near(m.cs, 1250, 'consumer surplus, with trade');
          t.near(m.ps, 200, 'producer surplus, with trade');
          t.near(m.gain, 225, 'gain, 0.5 x 150 x 3');
          t.near(m.gain, m.total - m.totalBefore, 'gain is the rise in total surplus');
          t.near(polyArea(m.csShown) + m.gain, m.cs, 'kept surplus plus the gain is all of consumer surplus');
          t.ok(m.winners === 'consumers', 'winners');
          t.ok(m.losers === 'domestic producers', 'losers');
        },
      },
      {
        name: 'an exporter gains the triangle, and producers win while consumers lose',
        v: { worldPrice: 10 },
        check(m, t) {
          t.near(m.cs, 200, 'consumer surplus, with trade');
          t.near(m.ps, 1250, 'producer surplus, with trade');
          t.near(m.gain, 225, 'gain, 0.5 x 150 x 3');
          t.near(m.gain, m.total - m.totalBefore, 'gain is the rise in total surplus');
          t.near(polyArea(m.psShown) + m.gain, m.ps, 'kept surplus plus the gain is all of producer surplus');
          t.ok(m.winners === 'domestic producers', 'winners');
          t.ok(m.losers === 'consumers', 'losers');
        },
      },
      {
        name: 'a world price equal to the no-trade price gains nothing',
        v: { worldPrice: 7 },
        check(m, t) {
          t.near(m.gain, 0, 'gain');
          t.near(m.total, m.totalBefore, 'total surplus');
          t.ok(m.winners === 'no one', 'winners');
          t.ok(m.losers === 'no one', 'losers');
        },
      },
      {
        name: 'with quantity supplied clamped at zero the gain runs up the price axis',
        v: { worldPrice: 1, supply: lineFromPoints(0, 2, 100, 6) },
        check(m, t) {
          t.near(m.eq.q, 150, 'no-trade quantity');
          t.near(m.eq.p, 8, 'no-trade price');
          t.near(m.totalBefore, 900, 'total before, 0.5 x 150 x 12');
          t.near(m.cs, 2112.5, 'consumer surplus, with trade');
          t.near(m.ps, 0, 'producer surplus, with trade');
          t.near(m.gain, 1212.5, 'gain');
          t.near(m.gain, m.total - m.totalBefore, 'gain is the rise in total surplus');
          t.near(polyArea(m.csShown) + m.gain, m.cs, 'kept surplus plus the gain');
        },
      },
      {
        name: 'with quantity demanded clamped at zero the gain runs up the price axis',
        v: { worldPrice: 15 },
        check(m, t) {
          t.near(m.cs, 0, 'consumer surplus, with trade');
          t.near(m.ps, 2812.5, 'producer surplus, with trade');
          t.near(m.gain, 1587.5, 'gain');
          t.near(m.gain, m.total - m.totalBefore, 'gain is the rise in total surplus');
          t.near(polyArea(m.psShown) + m.gain, m.ps, 'kept surplus plus the gain');
        },
      },
      {
        name: 'vertical supply: importing gains a triangle and producers still lose',
        v: { supply: lineFromPoints(100, 2, 100, 9) },
        check(m, t) {
          t.near(m.csBefore, 200, 'consumer surplus, no trade');
          t.near(m.psBefore, 1000, 'producer surplus, no trade');
          t.near(m.gain, 450, 'gain, 0.5 x 150 x 6');
          t.near(m.gain, m.total - m.totalBefore, 'gain is the rise in total surplus');
          t.ok(m.losers === 'domestic producers', 'losers');
        },
      },
      {
        name: 'vertical demand: consumer surplus has no top, but the gain is still finite',
        v: { demand: lineFromPoints(200, 2, 200, 9) },
        check(m, t) {
          t.ok(m.cs === Infinity, 'consumer surplus is unbounded');
          t.near(m.psBefore, 800, 'producer surplus, no trade');
          t.near(m.ps, 200, 'producer surplus, with trade');
          t.near(m.gain, 200, 'gain, 0.5 x 100 x 4');
          t.ok(m.winners === 'consumers', 'winners');
        },
      },
      {
        name: 'horizontal demand above the no-trade quantity exports with no consumer loss',
        v: { demand: lineFromPoints(0, 8, 300, 8), worldPrice: 10 },
        check(m, t) {
          t.near(m.eq.q, 200, 'no-trade quantity');
          t.near(m.qD, 0, 'quantity demanded');
          t.near(m.exports, 250, 'exports');
          t.near(m.gain, 450, 'gain');
          t.near(m.gain, m.total - m.totalBefore, 'gain is the rise in total surplus');
          t.ok(m.losers === 'no one', 'consumers had no surplus to lose');
        },
      },
      {
        name: 'curves that meet off the axes: all surplus with trade is gain',
        v: { supply: lineFromPoints(0, 16, 100, 20) },
        check(m, t) {
          t.near(m.totalBefore, 0, 'total before');
          t.near(m.gain, 1250, 'gain');
          t.ok(m.losers === 'no one', 'no producers to lose');
        },
      },
      {
        name: 'a good that is free with no trade still reconciles when it starts exporting',
        v: { supply: lineFromPoints(150, 0, 170, 2), demand: lineFromPoints(0, 10, 100, 0), worldPrice: 2 },
        check(m, t) {
          t.near(m.eq.q, 100, 'no-trade quantity at a zero price');
          t.near(m.eq.p, 0, 'no-trade price');
          t.near(m.exports, 90, 'exports, 170 - 80');
          t.near(m.csBefore, 500, 'consumer surplus, no trade');
          t.near(m.psBefore, 0, 'producer surplus, no trade');
          t.near(m.total, 640, 'total with trade, 320 + 320');
          t.near(m.gain, 140, 'gain');
          t.near(polyArea(m.psShown) + m.gain, m.ps, 'kept surplus plus the gain');
        },
      },
    ],
  });

  // ---- Tariffs and import quotas share their areas and most of their drawing ----

  // Surplus and revenue when a trade barrier holds the domestic price above the world price
  function barrier(s, d, free, price, qS, qD) {
    const pw = free.pw;
    const sBottom = s.vertical ? NaN : s.evalAt(0);
    const cs = csPoly(d, price, qD), ps = psPoly(s, price, qS);
    const rev = finitePoly([[qS, pw], [qD, pw], [qD, price], [qS, price]]);
    // Where supply starts above the world price, the lost production runs back to the price axis
    const dwlS = qS <= free.qS ? []
      : free.qS === 0 && sBottom > pw ? [[0, pw], [qS, pw], [qS, price], [0, sBottom]]
        : [[free.qS, pw], [qS, pw], [qS, price]];
    const dwlD = finitePoly(qD >= free.qD ? [] : [[qD, pw], [free.qD, pw], [qD, price]]);
    const eq = free.eq;
    return {
      free, eq, pw, price, qS, qD,
      imports: Math.max(qD - qS, 0),
      csPoly: cs, psPoly: ps, revPoly: rev, dwlSPoly: dwlS, dwlDPoly: dwlD,
      cs: areaOf(cs), ps: areaOf(ps), revenue: areaOf(rev),
      dwlS: areaOf(dwlS), dwlD: areaOf(dwlD), dwl: areaOf(dwlS) + areaOf(dwlD),
      totalNoTrade: eq ? areaOf(csPoly(d, eq.p, eq.q)) + areaOf(psPoly(s, eq.p, eq.q)) : 0,
    };
  }

  // Imports stop once the tariff lifts the price to the no-trade price, and the market goes back to no trade
  function tariffOutcome(s, d, pw, t) {
    const free = openMarket(s, d, pw);
    const cap = free.eq ? free.eq.p : d.vertical ? Infinity : d.evalAt(0);
    const price = free.side === 'imports' ? Math.min(pw + t, cap) : pw;
    const { qS, qD } = quantitiesAt(s, d, price, free.eq);
    return {
      ...barrier(s, d, free, price, qS, qD),
      binding: free.side === 'imports' && t > 0,
      prohibitive: free.side === 'imports' && t > 0 && pw + t >= cap - 1e-9,
    };
  }

  // A binding quota lifts the price until demand exceeds domestic supply by exactly the quota
  function quotaOutcome(s, d, pw, quota) {
    const free = openMarket(s, d, pw);
    const unchanged = { ...barrier(s, d, free, pw, free.qS, free.qD), binding: false };
    if (free.side !== 'imports' || quota >= free.imports) return unchanged;
    // Imports alone can meet demand at a price below where domestic firms start
    if (!s.vertical && d.evalAt(quota) <= s.evalAt(0)) {
      return { ...barrier(s, d, free, d.evalAt(quota), 0, quota), binding: true };
    }
    const cross = intersect(shiftLine(s, quota), d);
    if (!cross) return unchanged;
    return { ...barrier(s, d, free, cross.p, cross.q - quota, cross.q), binding: true };
  }

  function barrierPoints(v, o, extra = []) {
    return [...curvePoints(v.supply, v.demand), [o.free.qS, o.pw], [o.free.qD, o.pw], [o.qS, o.price], [o.qD, o.price], ...extra];
  }

  // Layers match the steps every barrier graph builds through: 1 free trade, 2 new price, 3 new
  // quantities, 4 imports before and after, 5 surplus, 6 the revenue rectangle, 7 deadweight loss.
  function drawBarrier(svg, cfg, v, o, style) {
    const surplus = layer(svg, 5);
    shadeArea(surplus, o.csPoly, cfg, 'cs', 'Consumer surplus', { short: 'CS', at: style.csLabelAt });
    // The world price line crosses the middle of producer surplus, so its label sits between the two prices
    const psLabelAt = o.price > o.pw + 1e-9 && o.qS > 0 ? [o.qS * 0.4, (o.pw + o.price) / 2] : undefined;
    shadeArea(surplus, o.psPoly, cfg, 'ps', 'Producer surplus', { short: 'PS', at: psLabelAt });
    const rent = layer(svg, 6);
    shadeArea(rent, o.revPoly, cfg, style.regionKind, style.regionLabel, { at: style.regionLabelAt });
    if (style.recipient && o.revenue > 1e-9) note(rent, style.recipient);
    const lost = layer(svg, 7);
    shadeArea(lost, o.dwlSPoly, cfg, 'dwl', 'DWL');
    shadeArea(lost, o.dwlDPoly, cfg, 'dwl', 'DWL');

    const start = layer(svg, 1);
    drawCurve(start, v.supply, cfg, C.supply, v.s0Label);
    drawCurve(start, v.demand, cfg, C.demand, v.d0Label);
    if (o.eq) markPoint(start, o.eq.q, o.eq.p, cfg, { label: v.eqLabel, guides: false });
    drawHLine(start, o.pw, cfg, C.social, 'World price');
    priceTag(start, o.pw, cfg, 'Pw', C.social);
    if (o.free.side !== 'none') {
      mark(start, o.free.qS, o.pw, cfg, { qLabel: 'Qs0', color: C.supply });
      mark(start, o.free.qD, o.pw, cfg, { qLabel: 'Qd0', color: C.demand });
    }
    if (o.free.side !== 'imports') {
      note(start, `No imports at this world price, so ${style.policy} changes nothing`);
      return;
    }

    style.drawPrice(layer(svg, 2));

    const moved = layer(svg, 3);
    if (o.price > o.pw + 1e-9) {
      if (o.imports > 1e-9) {
        mark(moved, o.qS, o.price, cfg, { qLabel: 'Qs1', color: C.supply });
        mark(moved, o.qD, o.price, cfg, { qLabel: 'Qd1', color: C.demand });
      } else {
        mark(moved, o.qS, o.price, cfg, { qLabel: 'Q1', color: C.ink });
      }
    }

    const imports = layer(svg, 4);
    gapBar(imports, o.free.qS, o.free.qD, o.pw, amount(cfg, 'Free-trade imports', o.free.imports), cfg, C.social, 'below');
    if (o.price > o.pw + 1e-9 && o.imports > 1e-9) {
      gapBar(imports, o.qS, o.qD, o.price, amount(cfg, style.importsName, o.imports), cfg, C.tax, 'right');
    }
    if (style.finding) note(imports, style.finding);
  }

  const tariffStyle = (cfg, o, t) => ({
    policy: 'the tariff',
    importsName: 'Imports with tariff',
    regionKind: 'revenue',
    regionLabel: 'Govt\nrevenue',
    // A tariff that stops imports leaves its line crossing consumer surplus, so that label sits below the line
    csLabelAt: o.prohibitive && o.pw + t > o.price ? [o.qD * 0.35, (o.price + o.pw + t) / 2] : undefined,
    finding: o.prohibitive ? 'The tariff stops all imports: the market is back at no trade'
      : !o.binding ? 'No tariff: the market stays at free trade' : '',
    drawPrice(g) {
      if (!(t > 0)) return;
      drawHLine(g, o.pw + t, cfg, C.tax, 'World price + tariff');
      priceTag(g, o.pw + t, cfg, 'Pw + t', C.tax);
    },
  });

  const barrierRows = (o, v) => [
    ['Price', `${money(v, o.pw)} to ${money(v, o.price)}`],
    ['Imports', `${fmtAmount(o.free.imports)} to ${fmtAmount(o.imports)}`],
    ['Consumer surplus', `${fmtAmount(o.free.cs)} to ${fmtAmount(o.cs)}`],
    ['Producer surplus', `${fmtAmount(o.free.ps)} to ${fmtAmount(o.ps)}`],
  ];

  // ---- Tariff ----

  GraphTypes.register({
    id: 'trade-tariff',
    label: 'Tariff',
    group: 'Ch 9 International Trade',
    usesSD: true,
    steps: ['Free trade at the world price', 'New price: world price plus tariff', 'New quantities', 'Imports with and without the tariff', 'Consumer and producer surplus', 'Government revenue', 'Deadweight loss'],
    fields: [
      { id: 'worldPrice', label: 'World price', type: 'number', value: 4, step: 0.5 },
      { id: 'tariff', label: 'Tariff per unit', type: 'number', value: 2, step: 0.5, min: 0 },
    ],
    presets: [
      { label: 'Tariff $1', values: { tariff: 1 } },
      { label: 'Tariff $5', values: { tariff: 5 } },
    ],

    compute(v) {
      const t = Math.max(v.tariff, 0);
      return { ...tariffOutcome(v.supply, v.demand, Math.max(v.worldPrice, 0), t), tariff: t };
    },

    panels(v, m) {
      return [{
        points: barrierPoints(v, m, [[0, m.pw + m.tariff]]),
        draw(svg, cfg) { drawBarrier(svg, cfg, v, m, tariffStyle(cfg, m, m.tariff)); },
      }];
    },

    summary(m, v) {
      if (m.free.side !== 'imports') return [tradeRow(m.free), ['Tariff', 'no effect, this country does not import at this world price']];
      return [
        ...barrierRows(m, v),
        ['Government revenue', fmtAmount(m.revenue)],
        ['Deadweight loss', `${fmtAmount(m.dwlS)} + ${fmtAmount(m.dwlD)} = ${fmtAmount(m.dwl)}`],
        ...(m.prohibitive ? [['Note', 'the tariff stops all imports']] : []),
      ];
    },

    // Checks the books: whatever consumers lose goes to producers, government, or deadweight loss
    tests: [
      {
        name: 'hand-worked tariff, and free-trade surplus reconciles through every area',
        check(m, t) {
          t.near(m.price, 6, 'domestic price');
          t.near(m.free.qS, 100, 'free-trade quantity supplied');
          t.near(m.free.qD, 250, 'free-trade quantity demanded');
          t.near(m.qS, 150, 'quantity supplied');
          t.near(m.qD, 200, 'quantity demanded');
          t.near(m.free.imports, 150, 'free-trade imports');
          t.near(m.imports, 50, 'imports with the tariff');
          t.near(m.cs, 800, 'consumer surplus, 0.5 x 200 x 8');
          t.near(m.ps, 450, 'producer surplus, 0.5 x 150 x 6');
          t.near(m.revenue, 100, 'revenue, 2 x 50');
          t.near(m.dwlS, 50, 'production triangle, 0.5 x 50 x 2');
          t.near(m.dwlD, 50, 'consumption triangle, 0.5 x 50 x 2');
          t.near(m.free.total, m.cs + m.ps + m.revenue + m.dwlS + m.dwlD, 'free-trade total');
          t.near(m.free.total - m.totalNoTrade, 225, 'free trade beats no trade by the gain triangle');
          t.near(m.free.cs - m.cs, (m.ps - m.free.ps) + m.revenue + m.dwl, 'consumer loss is fully accounted for');
        },
      },
      {
        name: 'a zero tariff leaves free trade untouched',
        v: { tariff: 0 },
        check(m, t) {
          t.near(m.price, 4, 'domestic price');
          t.near(m.imports, 150, 'imports');
          t.near(m.revenue, 0, 'revenue');
          t.near(m.dwl, 0, 'deadweight loss');
          t.near(m.cs, m.free.cs, 'consumer surplus');
          t.near(m.ps, m.free.ps, 'producer surplus');
          t.ok(!m.binding, 'no tariff to bind');
        },
      },
      {
        name: 'a tariff high enough to stop imports earns nothing and returns to no trade',
        v: { tariff: 5 },
        check(m, t) {
          t.ok(m.prohibitive, 'prohibitive');
          t.near(m.price, 7, 'domestic price stops at the no-trade price');
          t.near(m.qS, 175, 'quantity supplied');
          t.near(m.qD, 175, 'quantity demanded');
          t.near(m.imports, 0, 'imports');
          t.near(m.revenue, 0, 'revenue');
          t.near(m.cs + m.ps, m.totalNoTrade, 'surplus is the no-trade surplus');
          t.near(m.totalNoTrade, 1225, 'no-trade total');
          t.near(m.dwl, m.free.total - m.totalNoTrade, 'deadweight loss is the whole gain from trade');
          t.near(m.dwl, 225, 'deadweight loss, 0.5 x 3 x 150');
        },
      },
      {
        name: 'a tariff landing exactly on the no-trade price counts as stopping imports',
        v: { tariff: 3 },
        check(m, t) {
          t.ok(m.prohibitive, 'prohibitive');
          t.near(m.imports, 0, 'imports');
          t.near(m.revenue, 0, 'revenue');
        },
      },
      {
        name: 'a world price at the no-trade price leaves nothing to tax',
        v: { worldPrice: 7 },
        check(m, t) {
          t.near(m.price, 7, 'domestic price');
          t.near(m.imports, 0, 'imports');
          t.near(m.revenue, 0, 'revenue');
          t.near(m.dwl, 0, 'deadweight loss');
        },
      },
      {
        name: 'an exporter is untouched by a tariff on imports',
        v: { worldPrice: 10 },
        check(m, t) {
          t.ok(m.free.side === 'exports', 'exports');
          t.near(m.price, 10, 'domestic price stays at the world price');
          t.near(m.imports, 0, 'imports');
          t.near(m.revenue, 0, 'revenue');
          t.near(m.dwl, 0, 'deadweight loss');
          t.near(m.cs, 200, 'consumer surplus');
          t.near(m.ps, 1250, 'producer surplus');
        },
      },
      {
        name: 'supply starting above the world price: the books still close with a clamped quantity',
        v: { worldPrice: 1, tariff: 3, supply: lineFromPoints(0, 2, 100, 6) },
        check(m, t) {
          t.near(m.free.qS, 0, 'free-trade quantity supplied, not -25');
          t.near(m.qS, 50, 'quantity supplied');
          t.near(m.qD, 250, 'quantity demanded');
          t.near(m.revenue, 600, 'revenue, 3 x 200');
          t.near(m.dwlD, 112.5, 'consumption triangle, 0.5 x 75 x 3');
          t.near(m.dwlS, 100, 'production area, 50 x (1 + 3) / 2');
          t.near(m.free.total, 2112.5, 'free-trade total');
          t.near(m.free.total, m.cs + m.ps + m.revenue + m.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'a tariff too small to bring domestic firms in has no production triangle',
        v: { worldPrice: 1, tariff: 0.5, supply: lineFromPoints(0, 2, 100, 6) },
        check(m, t) {
          t.near(m.qS, 0, 'quantity supplied');
          t.near(m.dwlS, 0, 'production triangle');
          t.near(m.revenue, 156.25, 'revenue, 0.5 x 312.5');
          t.near(m.free.total, m.cs + m.ps + m.revenue + m.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'vertical supply has no production triangle',
        v: { supply: lineFromPoints(100, 2, 100, 9) },
        check(m, t) {
          t.near(m.qS, 100, 'quantity supplied');
          t.near(m.qD, 200, 'quantity demanded');
          t.near(m.revenue, 200, 'revenue, 2 x 100');
          t.near(m.dwlS, 0, 'production triangle');
          t.near(m.dwlD, 50, 'consumption triangle');
          t.near(m.free.total, m.cs + m.ps + m.revenue + m.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'horizontal supply above the tariff price keeps domestic firms out',
        v: { tariff: 1, supply: lineFromPoints(0, 6, 300, 6) },
        check(m, t) {
          t.near(m.qS, 0, 'quantity supplied');
          t.near(m.qD, 225, 'quantity demanded');
          t.near(m.revenue, 225, 'revenue');
          t.near(m.dwlD, 12.5, 'consumption triangle');
          t.near(m.free.total, m.cs + m.ps + m.revenue + m.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'horizontal supply: a tariff reaching it stops imports and domestic firms take over',
        v: { tariff: 2, supply: lineFromPoints(0, 6, 300, 6) },
        check(m, t) {
          t.ok(m.prohibitive, 'prohibitive');
          t.near(m.qS, 200, 'quantity supplied');
          t.near(m.qD, 200, 'quantity demanded');
          t.near(m.revenue, 0, 'revenue');
          t.near(m.dwl, 450, 'deadweight loss');
          t.near(m.free.total, m.cs + m.ps + m.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'curves that meet off the axes: only consumers and government share the free-trade surplus',
        v: { supply: lineFromPoints(0, 16, 100, 20) },
        check(m, t) {
          t.near(m.qS, 0, 'quantity supplied');
          t.near(m.qD, 200, 'quantity demanded');
          t.near(m.revenue, 400, 'revenue');
          t.near(m.dwlD, 50, 'consumption triangle');
          t.near(m.free.total, m.cs + m.ps + m.revenue + m.dwl, 'free-trade total reconciles');
        },
      },
    ],
  });

  // ---- Import quota, against the tariff that gives the same price ----

  const HOLDERS = {
    domestic: { name: 'domestic license holders', toGovernment: false, staysHome: true },
    foreign: { name: 'foreign exporters', toGovernment: false, staysHome: false },
    auction: { name: 'the government, by auctioning licenses', toGovernment: true, staysHome: true },
  };

  // Supply with the quota added: what domestic firms offer plus the imports allowed, starting at the
  // world price. Where domestic firms only start above that price, imports alone fill the first stretch.
  function drawQuotaSupply(svg, s, o, quota, cfg) {
    const moved = shiftLine(s, quota);
    const pts = [[o.free.qS + quota, o.pw]];
    if (!isFinite(pts[0][0])) return;
    if (!s.vertical && s.evalAt(0) > o.pw) pts.push([quota, s.evalAt(0)]);
    let end;
    if (moved.vertical) end = [moved.q, cfg.priceMax];
    else if (Math.abs(moved.slope) < 1e-9) end = [cfg.qtyMax, moved.intercept];
    else {
      const qTop = moved.qAt(cfg.priceMax);
      end = qTop > cfg.qtyMax ? [cfg.qtyMax, moved.evalAt(cfg.qtyMax)] : [qTop, cfg.priceMax];
    }
    pts.push(end);
    el('polyline', {
      points: pts.map(([q, p]) => `${plotX(q, cfg)},${plotY(p, cfg)}`).join(' '),
      fill: 'none', stroke: C.shiftSupply, 'stroke-width': 2.5,
    }, svg);
    textBg(svg, plotX(end[0], cfg) - 6, plotY(end[1], cfg) + 26, 'S + quota', { 'text-anchor': 'end', 'font-size': 14, 'font-weight': 'bold', fill: C.shiftSupply });
  }

  GraphTypes.register({
    id: 'trade-import-quota',
    label: 'Import Quota',
    group: 'Ch 9 International Trade',
    usesSD: true,
    steps: ['Free trade at the world price', 'New price under each policy', 'New quantities', 'Imports with and without the limit', 'Consumer and producer surplus', 'Revenue, and who keeps it', 'Deadweight loss'],
    fields: [
      { id: 'worldPrice', label: 'World price', type: 'number', value: 4, step: 0.5 },
      { id: 'quota', label: 'Imports allowed (quota)', type: 'number', value: 50, step: 10, min: 0 },
      { id: 'holder', label: 'Who holds the quota licenses', type: 'select', options: [['domestic', 'Domestic license holders'], ['foreign', 'Foreign exporters'], ['auction', 'Government (auctioned)']] },
    ],
    presets: [
      { label: 'Quota of 25', values: { quota: 25 } },
      { label: 'No imports allowed', values: { quota: 0 } },
      { label: 'Quota of 200', values: { quota: 200 } },
    ],

    compute(v) {
      const s = v.supply, d = v.demand, pw = Math.max(v.worldPrice, 0), allowed = Math.max(v.quota, 0);
      const quota = quotaOutcome(s, d, pw, allowed);
      // The equivalent tariff is the price gap the quota creates
      const equivalent = quota.price - pw;
      const tariff = tariffOutcome(s, d, pw, equivalent);
      const holder = HOLDERS[v.holder] || HOLDERS.domestic;
      return {
        quota, tariff, equivalent, allowed, holder,
        rent: quota.revenue,
        governmentRevenue: holder.toGovernment ? quota.revenue : 0,
        // Rent paid to foreign exporters leaves the country on top of the deadweight loss
        nationalSurplus: quota.cs + quota.ps + (holder.staysHome ? quota.revenue : 0),
      };
    },

    panels(v, m) {
      const pts = barrierPoints(v, m.quota, [[m.quota.free.qS + m.allowed, m.quota.pw]]);
      const auctioned = m.holder.toGovernment;
      return [
        {
          title: 'Equivalent tariff',
          points: pts,
          draw(svg, cfg) {
            drawBarrier(svg, cfg, v, m.tariff, { ...tariffStyle(cfg, m.tariff, m.equivalent), finding: '', recipient: 'Revenue goes to the government' });
          },
        },
        {
          title: 'Import quota',
          points: pts,
          draw(svg, cfg) {
            const o = m.quota;
            drawBarrier(svg, cfg, v, o, {
              policy: 'the quota',
              importsName: 'Imports with quota',
              regionKind: auctioned ? 'revenue' : 'neutral',
              regionLabel: 'Rent',
              // The supply-plus-quota line runs corner to corner, so the label sits in the upper left
              regionLabelAt: [o.qS + (o.qD - o.qS) * 0.27, o.pw + (o.price - o.pw) * 0.72],
              recipient: `Rent goes to ${m.holder.name}`,
              finding: o.binding ? '' : 'The quota is at least as large as free-trade imports, so it does not bind',
              drawPrice(g) {
                drawQuotaSupply(g, v.supply, o, m.allowed, cfg);
                if (!o.binding) return;
                drawHLine(g, o.price, cfg, C.tax, 'Price with quota');
                priceTag(g, o.price, cfg, 'Pq', C.tax);
              },
            });
          },
        },
      ];
    },

    summary(m, v) {
      const o = m.quota;
      if (o.free.side !== 'imports') return [tradeRow(o.free), ['Quota', 'no effect, this country does not import at this world price']];
      return [
        ...barrierRows(o, v),
        ['Equivalent tariff', money(v, m.equivalent)],
        ['Rent rectangle', fmtAmount(m.rent)],
        ['Rent goes to', m.holder.name],
        ['Government revenue', `${fmtAmount(m.governmentRevenue)} (tariff would raise ${fmtAmount(m.tariff.revenue)})`],
        ['Deadweight loss', fmtAmount(o.dwl)],
        ['Surplus kept at home', fmtAmount(m.nationalSurplus)],
      ];
    },

    tests: [
      {
        name: 'a quota of 50 lifts the price to $6, the same as a $2 tariff',
        check(m, t) {
          t.ok(m.quota.binding, 'binding');
          t.near(m.quota.price, 6, 'price');
          t.near(m.equivalent, 2, 'equivalent tariff');
          t.near(m.quota.qS, 150, 'quantity supplied');
          t.near(m.quota.qD, 200, 'quantity demanded');
          t.near(m.quota.imports, 50, 'imports equal the quota');
          t.near(m.tariff.price, m.quota.price, 'tariff price');
          t.near(m.tariff.qS, m.quota.qS, 'tariff quantity supplied');
          t.near(m.tariff.qD, m.quota.qD, 'tariff quantity demanded');
          t.near(m.quota.cs, 800, 'consumer surplus');
          t.near(m.quota.ps, 450, 'producer surplus');
          t.near(m.tariff.cs, m.quota.cs, 'tariff consumer surplus');
          t.near(m.tariff.ps, m.quota.ps, 'tariff producer surplus');
          t.near(m.rent, 100, 'rent, 2 x 50');
          t.near(m.rent, m.tariff.revenue, 'the rent rectangle is the tariff revenue rectangle');
          t.near(m.quota.dwl, 100, 'deadweight loss');
          t.near(m.quota.dwl, m.tariff.dwl, 'tariff deadweight loss');
          t.near(m.quota.free.total, m.quota.cs + m.quota.ps + m.rent + m.quota.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'license holders keep the rent, and the government collects nothing',
        v: { holder: 'domestic' },
        check(m, t) {
          t.near(m.governmentRevenue, 0, 'government revenue');
          t.near(m.tariff.revenue, 100, 'the tariff would have raised it');
          t.near(m.nationalSurplus, 1350, 'surplus at home, 800 + 450 + 100');
        },
      },
      {
        name: 'rent held by foreign exporters leaves the country',
        v: { holder: 'foreign' },
        check(m, t) {
          t.near(m.governmentRevenue, 0, 'government revenue');
          t.near(m.rent, 100, 'rent still exists');
          t.near(m.nationalSurplus, 1250, 'surplus at home, 800 + 450');
        },
      },
      {
        name: 'auctioned licenses give the government what the tariff would',
        v: { holder: 'auction' },
        check(m, t) {
          t.near(m.governmentRevenue, m.tariff.revenue, 'government revenue');
          t.near(m.nationalSurplus, 1350, 'surplus at home');
        },
      },
      {
        name: 'a quota equal to free-trade imports does not bind',
        v: { quota: 150 },
        check(m, t) {
          t.ok(!m.quota.binding, 'not binding');
          t.near(m.quota.price, 4, 'price');
          t.near(m.equivalent, 0, 'equivalent tariff');
          t.near(m.rent, 0, 'rent');
          t.near(m.quota.dwl, 0, 'deadweight loss');
        },
      },
      {
        name: 'a quota above free-trade imports does not bind, and imports stay below it',
        v: { quota: 200 },
        check(m, t) {
          t.near(m.quota.imports, 150, 'imports');
          t.near(m.rent, 0, 'rent');
        },
      },
      {
        name: 'a zero quota returns the market to no trade',
        v: { quota: 0 },
        check(m, t) {
          t.near(m.quota.price, 7, 'price');
          t.near(m.quota.qS, 175, 'quantity supplied');
          t.near(m.quota.imports, 0, 'imports');
          t.near(m.rent, 0, 'rent');
          t.near(m.quota.cs + m.quota.ps, m.quota.totalNoTrade, 'surplus is the no-trade surplus');
          t.near(m.quota.dwl, 225, 'deadweight loss is the whole gain from trade');
          t.ok(m.tariff.prohibitive, 'the equivalent tariff stops imports too');
        },
      },
      {
        name: 'an exporter is untouched by a limit on imports',
        v: { worldPrice: 10 },
        check(m, t) {
          t.near(m.quota.price, 10, 'price');
          t.near(m.quota.imports, 0, 'imports');
          t.near(m.rent, 0, 'rent');
          t.near(m.equivalent, 0, 'equivalent tariff');
        },
      },
      {
        name: 'imports alone can meet demand below where domestic firms start',
        v: { worldPrice: 1, quota: 300, supply: lineFromPoints(0, 2, 100, 6) },
        check(m, t) {
          t.near(m.quota.price, 2, 'price, where demand is 300');
          t.near(m.quota.qS, 0, 'quantity supplied');
          t.near(m.quota.qD, 300, 'quantity demanded');
          t.near(m.equivalent, 1, 'equivalent tariff');
          t.near(m.rent, 300, 'rent, 1 x 300');
          t.near(m.quota.dwlS, 0, 'production triangle');
          t.near(m.quota.dwlD, 12.5, 'consumption triangle');
          t.near(m.quota.free.total, m.quota.cs + m.quota.ps + m.rent + m.quota.dwl, 'free-trade total reconciles');
          t.near(m.tariff.revenue, m.rent, 'the equivalent tariff matches');
        },
      },
      {
        name: 'a tighter limit past that point brings domestic firms in',
        v: { worldPrice: 1, quota: 200, supply: lineFromPoints(0, 2, 100, 6) },
        check(m, t) {
          t.near(m.quota.price, 4, 'price: 350 - 25P = (25P - 50) + 200');
          t.near(m.quota.qS, 50, 'quantity supplied');
          t.near(m.quota.qD, 250, 'quantity demanded');
          t.near(m.rent, 600, 'rent, 3 x 200');
          t.near(m.quota.free.total, m.quota.cs + m.quota.ps + m.rent + m.quota.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'vertical supply: the quota moves price along demand alone',
        v: { supply: lineFromPoints(100, 2, 100, 9) },
        check(m, t) {
          t.near(m.quota.qS, 100, 'quantity supplied');
          t.near(m.quota.qD, 150, 'quantity demanded');
          t.near(m.quota.price, 8, 'price');
          t.near(m.rent, 200, 'rent, 4 x 50');
          t.near(m.quota.free.total, m.quota.cs + m.quota.ps + m.rent + m.quota.dwl, 'free-trade total reconciles');
        },
      },
      {
        name: 'horizontal supply caps the quota price where domestic firms step in',
        v: { quota: 10, supply: lineFromPoints(0, 6, 300, 6) },
        check(m, t) {
          t.near(m.quota.price, 6, 'price');
          t.near(m.quota.qD, 200, 'quantity demanded');
          t.near(m.quota.qS, 190, 'quantity supplied');
          t.near(m.quota.imports, 10, 'imports');
          t.near(m.rent, 20, 'rent, 2 x 10');
        },
      },
      {
        name: 'vertical demand: the quota moves price along supply alone',
        v: { demand: lineFromPoints(200, 2, 200, 9) },
        check(m, t) {
          t.near(m.quota.qD, 200, 'quantity demanded');
          t.near(m.quota.qS, 150, 'quantity supplied');
          t.near(m.quota.price, 6, 'price');
          t.near(m.rent, 100, 'rent, 2 x 50');
          t.near(m.quota.dwlD, 0, 'consumption triangle');
          t.near(m.quota.dwlS, 50, 'production triangle');
        },
      },
    ],
  });
})();
