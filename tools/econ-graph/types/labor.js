// Ch 12: labor markets, compensating differentials, licensing, minimum wage and elasticity.

(() => {
  const { qSupplied, qDemanded, fmtAmount, amount, mark, gapBar, priceTag, note } = TradeKit;

  const AXES = { x: 'Quantity of labor', y: 'Hourly wage', yPrefix: '$' };
  const usd = n => (isFinite(n) ? `$${fmtNum(n)}` : 'unlimited');

  const EQ_FIELDS = [
    { type: 'header', label: 'Labor market' },
    { id: 'wage', label: 'Equilibrium wage', type: 'number', value: 20 },
    { id: 'workers', label: 'Equilibrium workers', type: 'number', value: 200, step: 10 },
  ];
  const DEMAND_FIELD = { id: 'dTop', label: 'Labor demand: wage at zero workers', type: 'number', value: 40 };
  const SUPPLY_FIELD = { id: 'sBottom', label: 'Labor supply: wage at zero workers', type: 'number', value: 0 };

  // A market is typed in as its equilibrium plus where each curve meets the price axis, so the curves
  // always cross at round numbers. A curve can go flat but never slope the wrong way.
  const equilibrium = (q, p) => ({ q: Math.max(q, 1), p: Math.max(p, 0) });
  const demandLine = (eq, top) => lineFromPoints(0, Math.max(top, eq.p), eq.q, eq.p);
  const supplyLine = (eq, bottom) => lineFromPoints(0, Math.min(bottom, eq.p), eq.q, eq.p);

  function laborMarket(v) {
    const eq = equilibrium(v.workers, v.wage);
    return { eq, demand: demandLine(eq, v.dTop), supply: supplyLine(eq, v.sBottom) };
  }

  // Where shifted curves settle. Supply pushed past what employers would ever pay closes the market;
  // supply pushed past what they want even for free leaves the wage at zero. Two flat curves stay put.
  function settle(supply, demand, unchanged) {
    const cross = intersect(supply, demand);
    if (!cross) return unchanged;
    if (cross.q <= 0) return { q: 0, p: Math.max(demand.evalAt(0), 0) };
    if (cross.p < 0) return { q: qDemanded(demand, 0), p: 0 };
    return cross;
  }

  // The curves' ends on the axes, trimmed so rangeFromPoints's headroom doesn't add a mostly empty tick
  const marketPoints = (m, extra = []) => [
    [qDemanded(m.demand, 0) * 0.95, 0], [0, m.demand.evalAt(0) * 0.95], [m.eq.q * 1.1, m.eq.p * 1.1], ...extra,
  ];

  // Where a shifted supply curve meets the axes, so one pushed far enough still shows
  const supplyEnds = s => [[0, s.evalAt(0)], [qSupplied(s, 0), 0]];

  // A wage for the arrow, kept on the plot however flat the curves make the axis
  const arrowWageOn = (wage, cfg) => Math.min(wage, cfg.priceMax * 0.9);

  function shiftArrow(svg, q1, q2, p, cfg, color) {
    if (![q1, q2].every(Number.isFinite) || Math.abs(q1 - q2) < 1e-9) return;
    const x1 = plotX(q1, cfg), x2 = plotX(q2, cfg), y = plotY(p, cfg);
    // Stop short of both curves so the arrow reads as moving from one to the other
    const dir = x2 > x1 ? 1 : -1, tip = x2 - 8 * dir;
    el('line', { x1: x1 + 8 * dir, y1: y, x2: tip, y2: y, stroke: color, 'stroke-width': 2.5 }, svg);
    [-6, 6].forEach(dy => el('line', { x1: tip - 7 * dir, y1: y + dy, x2: tip, y2: y, stroke: color, 'stroke-width': 2.5 }, svg));
  }

  // Bracket just inside the wage axis, between the guides from two wages
  function wageBracket(svg, p1, p2, label, cfg) {
    if (Math.abs(p1 - p2) > 1e-9) drawBracket(svg, cfg.qtyMax * 0.015, p1, p2, label, cfg, C.ink);
  }

  // ---- A product market and its labor market ----

  GraphTypes.register({
    id: 'labor-market',
    label: 'Product & Labor Markets',
    group: 'Ch 12 Labor Markets',
    usesLabels: false,
    cols: 2,
    steps: ['Supply and demand in both markets', 'Product price', 'Equilibrium wage', 'Product demand shift, if any'],
    fields: [
      { id: 'good', label: 'Product', type: 'text', value: 'kites' },
      { id: 'job', label: 'Job', type: 'text', value: 'kite makers' },
      { type: 'header', label: 'Product market' },
      { id: 'price', label: 'Equilibrium price', type: 'number', value: 10 },
      { id: 'output', label: 'Equilibrium quantity', type: 'number', value: 400, step: 10 },
      { id: 'pTop', label: 'Demand: price at zero quantity', type: 'number', value: 20 },
      { id: 'pBottom', label: 'Supply: price at zero quantity', type: 'number', value: 0 },
      { id: 'productShift', label: 'Product demand shift (quantity, optional)', type: 'number', value: 0, step: 50 },
      ...EQ_FIELDS, DEMAND_FIELD, SUPPLY_FIELD,
    ],
    presets: [
      { label: 'Basic picture', values: { productShift: 0 } },
      { label: 'Product demand rises', values: { productShift: 400 } },
    ],

    compute(v) {
      const productEq = equilibrium(v.output, v.price);
      const product = { eq: productEq, demand: demandLine(productEq, v.pTop), supply: supplyLine(productEq, v.pBottom) };
      const labor = laborMarket(v);
      const movedProductDemand = shiftLine(product.demand, v.productShift);
      const productAfter = settle(product.supply, movedProductDemand, productEq);
      // Employers pay up to price x marginal product, so a new product price rescales the whole labor demand curve
      const ratio = productEq.p > 0 ? productAfter.p / productEq.p : 1;
      const movedLaborDemand = lineFromPoints(0, labor.demand.evalAt(0) * ratio, labor.eq.q, labor.eq.p * ratio);
      const laborAfter = settle(labor.supply, movedLaborDemand, labor.eq);
      return {
        product, labor, movedProductDemand, productAfter, movedLaborDemand, laborAfter,
        shifted: Math.abs(v.productShift) > 1e-9,
        marginalProduct: productEq.p > 0 ? labor.eq.p / productEq.p : 0,
      };
    },

    panels(v, m) {
      return [
        {
          title: `Product market: ${v.good}`,
          x: `Quantity of ${v.good}`,
          y: `Price of ${v.good}`,
          yPrefix: '$',
          points: marketPoints(m.product, [[m.productAfter.q * 1.1, m.productAfter.p * 1.1]]),
          draw(svg, cfg) {
            const curves = layer(svg, 1);
            drawCurve(curves, m.product.supply, cfg, C.supply, 'Supply');
            drawCurve(curves, m.product.demand, cfg, C.demand, 'Demand');
            mark(layer(svg, 2), m.product.eq.q, m.product.eq.p, cfg, { label: 'A', qLabel: 'Q*', pLabel: 'P*' });
            if (!m.shifted) return;
            const moved = layer(svg, 4);
            drawCurve(moved, m.movedProductDemand, cfg, C.shiftDemand, 'New demand');
            mark(moved, m.productAfter.q, m.productAfter.p, cfg, { label: 'B', qLabel: 'Q1', pLabel: 'P1' });
          },
        },
        {
          ...AXES,
          title: `Labor market: ${v.job}`,
          points: marketPoints(m.labor, [[m.laborAfter.q * 1.1, m.laborAfter.p * 1.1]]),
          draw(svg, cfg) {
            const curves = layer(svg, 1);
            drawCurve(curves, m.labor.supply, cfg, C.supply, 'Labor supply');
            drawCurve(curves, m.labor.demand, cfg, C.demand, 'Labor demand');
            mark(layer(svg, 3), m.labor.eq.q, m.labor.eq.p, cfg, { label: 'A', qLabel: 'L*', pLabel: 'W*' });
            if (!m.shifted) return;
            const moved = layer(svg, 4);
            drawCurve(moved, m.movedLaborDemand, cfg, C.shiftDemand, 'New labor demand');
            mark(moved, m.laborAfter.q, m.laborAfter.p, cfg, { label: 'B', qLabel: 'L1', pLabel: 'W1' });
          },
        },
      ];
    },

    summary(m) {
      const rows = [
        ['Product market', `Q = ${fmtNum(m.product.eq.q)}, P = ${usd(m.product.eq.p)}`],
        ['Labor market', `${fmtNum(m.labor.eq.q)} workers at ${usd(m.labor.eq.p)}`],
        ['Marginal product of labor', `${fmtNum(m.marginalProduct)}, worth ${usd(m.marginalProduct * m.product.eq.p)}, the wage`],
      ];
      if (m.shifted) {
        rows.push(['After the shift', `P = ${usd(m.productAfter.p)}, ${fmtNum(m.laborAfter.q)} workers at ${usd(m.laborAfter.p)}`]);
      }
      return rows;
    },

    tests: [
      {
        name: 'equilibrium wage clears the labor market, and the wage equals price x marginal product',
        check(m, t) {
          t.near(m.product.eq.q, 400, 'product quantity');
          t.near(m.product.eq.p, 10, 'product price');
          t.near(m.labor.eq.q, 200, 'workers');
          t.near(m.labor.eq.p, 20, 'wage');
          t.near(m.labor.demand.qAt(30), 100, 'labor demand at $30');
          t.near(m.labor.supply.qAt(30), 300, 'labor supply at $30');
          t.near(m.labor.demand.qAt(10), 300, 'labor demand at $10');
          t.near(m.labor.supply.qAt(10), 100, 'labor supply at $10');
          t.near(m.marginalProduct, 2, 'marginal product');
          t.near(m.marginalProduct * m.product.eq.p, m.labor.eq.p, 'value of the marginal product is the wage');
          t.near(m.laborAfter.p, 20, 'nothing moves without a shift');
        },
      },
      {
        name: 'higher product demand raises the price, labor demand, and the wage',
        v: { productShift: 400 },
        check(m, t) {
          t.near(m.productAfter.p, 15, 'product price');
          t.near(m.productAfter.q, 600, 'product quantity');
          t.near(m.movedLaborDemand.evalAt(0), 60, 'labor demand now starts at 40 x 1.5');
          t.near(m.laborAfter.q, 240, 'workers: 60 - 0.15L = 0.1L');
          t.near(m.laborAfter.p, 24, 'wage');
          t.near(m.labor.demand.evalAt(240) / 10, 1.6, 'marginal product at 240 workers');
          t.near(1.6 * 15, m.laborAfter.p, 'value of the marginal product is the new wage');
        },
      },
      {
        name: 'product demand gone entirely closes the labor market too',
        v: { productShift: -1000 },
        check(m, t) {
          t.near(m.productAfter.q, 0, 'product quantity');
          t.near(m.productAfter.p, 0, 'product price');
          t.near(m.laborAfter.q, 0, 'workers');
          t.near(m.laborAfter.p, 0, 'wage');
        },
      },
      {
        name: 'flat labor demand moves one for one with the product price',
        v: { dTop: 20, productShift: 400 },
        check(m, t) {
          t.near(m.laborAfter.p, 30, 'wage, 20 x 1.5');
          t.near(m.laborAfter.q, 300, 'workers, on labor supply');
        },
      },
      {
        name: 'flat labor supply holds the wage and lets employment take the shift',
        v: { sBottom: 20, productShift: 400 },
        check(m, t) {
          t.near(m.laborAfter.p, 20, 'wage');
          t.near(m.laborAfter.q, 40 / 0.15, 'workers: 60 - 0.15L = 20', 1e-6);
        },
      },
    ],
  });

  // ---- Compensating differentials ----

  // One job compared with the baseline. Layers: 1 baseline, 2 supply shifts, 3 new wage, 4 the difference.
  function drawDifferential(svg, cfg, m, moved, after, arrowWage, diffName) {
    const base = layer(svg, 1);
    drawCurve(base, m.supply, cfg, C.supply, 'Labor supply');
    drawCurve(base, m.demand, cfg, C.demand, 'Labor demand');
    mark(base, m.eq.q, m.eq.p, cfg, { label: 'A', qLabel: 'L*', pLabel: 'W*' });

    const shift = layer(svg, 2);
    drawCurve(shift, moved, cfg, C.shiftSupply, 'New labor supply');
    const wage = arrowWageOn(arrowWage, cfg);
    shiftArrow(shift, qSupplied(m.supply, wage), qSupplied(moved, wage), wage, cfg, C.shiftSupply);

    mark(layer(svg, 3), after.q, after.p, cfg, { label: 'B', qLabel: 'L1', pLabel: 'W1' });
    wageBracket(layer(svg, 4), m.eq.p, after.p, amount(cfg, diffName, Math.abs(after.p - m.eq.p), '$'), cfg);
  }

  GraphTypes.register({
    id: 'labor-compensating',
    label: 'Compensating Differentials',
    group: 'Ch 12 Labor Markets',
    usesLabels: false,
    steps: ['Baseline job market', 'Labor supply shifts', 'New wage', 'Premium and penalty'],
    fields: [
      { id: 'view', label: 'Show', type: 'select', options: [['all', 'All three graphs'], ['unpleasant', 'Unpleasant job'], ['pleasant', 'Pleasant job'], ['summary', 'Summary against the baseline']] },
      { id: 'unpleasantJob', label: 'Unpleasant job', type: 'text', value: 'sewer drone pilots' },
      { id: 'pleasantJob', label: 'Pleasant job', type: 'text', value: 'botanical garden guides' },
      ...EQ_FIELDS, DEMAND_FIELD, SUPPLY_FIELD,
      { type: 'header', label: 'Supply shifts' },
      { id: 'unpleasantShift', label: 'Workers who avoid the unpleasant job', type: 'number', value: 100, step: 10, min: 0 },
      { id: 'pleasantShift', label: 'Extra workers drawn to the pleasant job', type: 'number', value: 100, step: 10, min: 0 },
    ],
    presets: [
      { label: 'Small differences', values: { unpleasantShift: 40, pleasantShift: 40 } },
      { label: 'Large differences', values: { unpleasantShift: 200, pleasantShift: 200 } },
    ],

    compute(v) {
      const market = laborMarket(v);
      const unpleasantSupply = shiftLine(market.supply, -Math.abs(v.unpleasantShift));
      const pleasantSupply = shiftLine(market.supply, Math.abs(v.pleasantShift));
      const high = settle(unpleasantSupply, market.demand, market.eq);
      const low = settle(pleasantSupply, market.demand, market.eq);
      return {
        ...market, unpleasantSupply, pleasantSupply, high, low,
        premium: high.p - market.eq.p,
        penalty: market.eq.p - low.p,
      };
    },

    panels(v, m) {
      const points = marketPoints(m, [[m.high.q, m.high.p], [m.low.q, m.low.p], ...supplyEnds(m.unpleasantSupply), ...supplyEnds(m.pleasantSupply)]);
      const panels = {
        unpleasant: {
          ...AXES,
          title: `Unpleasant job: ${v.unpleasantJob}`,
          points,
          draw(svg, cfg) { drawDifferential(svg, cfg, m, m.unpleasantSupply, m.high, m.eq.p * 1.35, 'Wage premium'); },
        },
        pleasant: {
          ...AXES,
          title: `Pleasant job: ${v.pleasantJob}`,
          points,
          draw(svg, cfg) { drawDifferential(svg, cfg, m, m.pleasantSupply, m.low, m.eq.p * 0.5, 'Wage penalty'); },
        },
        summary: {
          ...AXES,
          title: 'Wages against the baseline',
          points,
          draw(svg, cfg) {
            const base = layer(svg, 1);
            drawCurve(base, m.supply, cfg, C.supply, 'Baseline supply');
            drawCurve(base, m.demand, cfg, C.demand, 'Labor demand');
            drawHLine(base, m.eq.p, cfg, C.guide, 'Baseline wage');
            mark(base, m.eq.q, m.eq.p, cfg, { qLabel: 'L*', pLabel: 'W*' });

            const shifts = layer(svg, 2);
            drawCurve(shifts, m.unpleasantSupply, cfg, C.shiftSupply, 'Unpleasant');
            drawCurve(shifts, m.pleasantSupply, cfg, C.shiftSupply, 'Pleasant');

            const wages = layer(svg, 3);
            mark(wages, m.high.q, m.high.p, cfg, { qLabel: 'Lu', pLabel: 'Wu' });
            mark(wages, m.low.q, m.low.p, cfg, { qLabel: 'Lp', pLabel: 'Wp' });

            const brackets = layer(svg, 4);
            wageBracket(brackets, m.eq.p, m.high.p, amount(cfg, 'Wage premium', m.premium, '$'), cfg);
            wageBracket(brackets, m.low.p, m.eq.p, amount(cfg, 'Wage penalty', m.penalty, '$'), cfg);
          },
        },
      };
      return v.view === 'all' ? [panels.unpleasant, panels.pleasant, panels.summary] : [panels[v.view]];
    },

    summary(m) {
      return [
        ['Baseline', `${fmtNum(m.eq.q)} workers at ${usd(m.eq.p)}`],
        ['Unpleasant job', `${fmtNum(m.high.q)} workers at ${usd(m.high.p)}`],
        ['Wage premium', usd(m.premium)],
        ['Pleasant job', `${fmtNum(m.low.q)} workers at ${usd(m.low.p)}`],
        ['Wage penalty', usd(m.penalty)],
      ];
    },

    tests: [
      {
        name: 'fewer workers raise the wage, more workers lower it, measured from the baseline',
        check(m, t) {
          t.near(m.high.q, 150, 'unpleasant workers: 40 - 0.1L = 0.1L + 10');
          t.near(m.high.p, 25, 'unpleasant wage');
          t.near(m.low.q, 250, 'pleasant workers: 40 - 0.1L = 0.1L - 10');
          t.near(m.low.p, 15, 'pleasant wage');
          t.near(m.premium, 5, 'premium');
          t.near(m.penalty, 5, 'penalty');
          t.near(m.eq.p + m.premium, m.high.p, 'baseline plus premium');
          t.near(m.eq.p - m.penalty, m.low.p, 'baseline minus penalty');
        },
      },
      {
        name: 'the summary view has the same numbers',
        v: { view: 'summary' },
        check(m, t) { t.near(m.premium, 5, 'premium'); t.near(m.penalty, 5, 'penalty'); },
      },
      {
        name: 'the unpleasant view has the same numbers',
        v: { view: 'unpleasant' },
        check(m, t) { t.near(m.high.p, 25, 'wage'); },
      },
      {
        name: 'the pleasant view has the same numbers',
        v: { view: 'pleasant' },
        check(m, t) { t.near(m.low.p, 15, 'wage'); },
      },
      {
        name: 'steeper demand gives a different premium and penalty',
        v: { dTop: 60, unpleasantShift: 60, pleasantShift: 60 },
        check(m, t) {
          t.near(m.high.q, 180, 'unpleasant workers: 60 - 0.2L = 0.1L + 6');
          t.near(m.high.p, 24, 'unpleasant wage');
          t.near(m.low.q, 220, 'pleasant workers: 60 - 0.2L = 0.1L - 6');
          t.near(m.low.p, 16, 'pleasant wage');
          t.near(m.premium, 4, 'premium');
          t.near(m.penalty, 4, 'penalty');
        },
      },
      {
        name: 'zero shifts leave every job at the baseline',
        v: { unpleasantShift: 0, pleasantShift: 0 },
        check(m, t) {
          t.near(m.premium, 0, 'premium');
          t.near(m.penalty, 0, 'penalty');
          t.near(m.high.q, 200, 'workers');
        },
      },
      {
        name: 'a job nobody will take at any wage employers pay closes, and the wage cannot go below zero',
        v: { unpleasantShift: 500, pleasantShift: 500 },
        check(m, t) {
          t.near(m.high.q, 0, 'unpleasant workers');
          t.near(m.high.p, 40, 'the most employers would pay');
          t.near(m.premium, 20, 'premium');
          t.near(m.low.p, 0, 'pleasant wage stops at zero');
          t.near(m.low.q, 400, 'pleasant workers are those employers want at zero');
          t.near(m.penalty, 20, 'penalty');
        },
      },
      {
        name: 'flat supply: workers fix the wage, so moving them sideways changes nothing',
        v: { sBottom: 20 },
        check(m, t) {
          t.near(m.premium, 0, 'premium');
          t.near(m.penalty, 0, 'penalty');
        },
      },
      {
        name: 'flat demand: employers fix the wage, so only the number of workers moves',
        v: { dTop: 20 },
        check(m, t) {
          t.near(m.high.p, 20, 'unpleasant wage');
          t.near(m.high.q, 100, 'unpleasant workers');
          t.near(m.low.q, 300, 'pleasant workers');
          t.near(m.premium, 0, 'premium');
        },
      },
    ],
  });

  // ---- Occupational licensing ----

  GraphTypes.register({
    id: 'labor-licensing',
    label: 'Occupational Licensing',
    group: 'Ch 12 Labor Markets',
    usesLabels: false,
    steps: ['Market before licensing', 'Licensing cuts labor supply', 'New wage and quantity', 'Old against new'],
    fields: [
      { id: 'job', label: 'Job', type: 'text', value: 'aquarium cleaners' },
      ...EQ_FIELDS, DEMAND_FIELD, SUPPLY_FIELD,
      { type: 'header', label: 'Licensing' },
      { id: 'keptOut', label: 'Workers kept out by licensing', type: 'number', value: 100, step: 10, min: 0 },
    ],
    presets: [
      { label: 'Light licensing', values: { keptOut: 40 } },
      { label: 'Strict licensing', values: { keptOut: 160 } },
    ],

    compute(v) {
      const market = laborMarket(v);
      const licensed = shiftLine(market.supply, -Math.abs(v.keptOut));
      const after = settle(licensed, market.demand, market.eq);
      return { ...market, licensed, after, wageRise: after.p - market.eq.p, jobsLost: market.eq.q - after.q };
    },

    panels(v, m) {
      return [{
        ...AXES,
        title: `Labor market: ${v.job}`,
        points: marketPoints(m, [[m.after.q, m.after.p], ...supplyEnds(m.licensed)]),
        draw(svg, cfg) {
          const base = layer(svg, 1);
          drawCurve(base, m.supply, cfg, C.supply, 'Labor supply');
          drawCurve(base, m.demand, cfg, C.demand, 'Labor demand');
          mark(base, m.eq.q, m.eq.p, cfg, { label: 'A', qLabel: 'L0', pLabel: 'W0' });

          const shift = layer(svg, 2);
          drawCurve(shift, m.licensed, cfg, C.shiftSupply, 'Supply with licensing');
          const arrowWage = arrowWageOn(m.eq.p * 1.35, cfg);
          shiftArrow(shift, qSupplied(m.supply, arrowWage), qSupplied(m.licensed, arrowWage), arrowWage, cfg, C.shiftSupply);

          mark(layer(svg, 3), m.after.q, m.after.p, cfg, { label: 'B', qLabel: 'L1', pLabel: 'W1' });

          const compare = layer(svg, 4);
          wageBracket(compare, m.eq.p, m.after.p, amount(cfg, 'Wage rises', m.wageRise, '$'), cfg);
          if (m.jobsLost > 1e-9) gapBar(compare, m.after.q, m.eq.q, cfg.priceMax * 0.04, amount(cfg, 'Fewer jobs', m.jobsLost), cfg, C.ink);
        },
      }];
    },

    summary(m) {
      return [
        ['Before licensing', `${fmtNum(m.eq.q)} workers at ${usd(m.eq.p)}`],
        ['With licensing', `${fmtNum(m.after.q)} workers at ${usd(m.after.p)}`],
        ['Wage rises by', usd(m.wageRise)],
        ['Jobs fall by', fmtNum(m.jobsLost)],
      ];
    },

    tests: [
      {
        name: 'licensing moves the market to a higher wage and fewer jobs',
        check(m, t) {
          t.near(m.after.q, 150, 'workers: 40 - 0.1L = 0.1L + 10');
          t.near(m.after.p, 25, 'wage');
          t.near(m.wageRise, 5, 'wage rise');
          t.near(m.jobsLost, 50, 'jobs lost');
        },
      },
      {
        name: 'strict licensing moves it further',
        v: { keptOut: 160 },
        check(m, t) {
          t.near(m.after.q, 120, 'workers: 40 - 0.1L = 0.1L + 16');
          t.near(m.after.p, 28, 'wage');
        },
      },
      {
        name: 'keeping no one out changes nothing',
        v: { keptOut: 0 },
        check(m, t) {
          t.near(m.wageRise, 0, 'wage rise');
          t.near(m.jobsLost, 0, 'jobs lost');
        },
      },
      {
        name: 'keeping out more than employers could ever pay for closes the market',
        v: { keptOut: 500 },
        check(m, t) {
          t.near(m.after.q, 0, 'workers');
          t.near(m.after.p, 40, 'the most employers would pay');
          t.near(m.jobsLost, 200, 'jobs lost');
        },
      },
      {
        name: 'flat demand: employers hold the wage, and licensing only costs jobs',
        v: { dTop: 20 },
        check(m, t) {
          t.near(m.wageRise, 0, 'wage rise');
          t.near(m.after.q, 100, 'workers: 0.1L + 10 = 20');
          t.near(m.jobsLost, 100, 'jobs lost');
        },
      },
    ],
  });

  // ---- Minimum wage, one demand curve or two ----

  // Who works at a wage floor. A floor at or below the equilibrium wage does not bind.
  function atFloor(supply, demand, eq, floor) {
    const binding = floor > eq.p + 1e-9;
    const hired = binding ? qDemanded(demand, floor) : eq.q;
    const wanting = binding ? qSupplied(supply, floor) : eq.q;
    const wage = binding ? floor : eq.p;
    return {
      demand, floor, binding, wage, hired, wanting,
      unemployment: wanting - hired,
      jobsLost: eq.q - hired,
      newSeekers: wanting - eq.q,
      earnings: wage * hired,
    };
  }

  // Layers: 1 market, 2 the floor, 3 hired and wanting jobs, 4 the gap
  function drawFloor(svg, cfg, supply, eq, o, demandLabel) {
    const market = layer(svg, 1);
    drawCurve(market, supply, cfg, C.supply, 'Labor supply');
    drawCurve(market, o.demand, cfg, C.demand, demandLabel);
    mark(market, eq.q, eq.p, cfg, { label: 'A', qLabel: 'L*', pLabel: 'W*' });

    const floor = layer(svg, 2);
    drawHLine(floor, o.floor, cfg, C.policy, o.binding ? 'Minimum wage' : 'Minimum wage (not binding)');
    if (Math.abs(o.floor - eq.p) > 1e-9) priceTag(floor, o.floor, cfg, 'Wm', C.policy);

    const workers = layer(svg, 3);
    if (!o.binding) {
      note(workers, 'The floor is not above the equilibrium wage, so nothing changes');
      return;
    }
    mark(workers, o.hired, o.floor, cfg, { qLabel: 'Ld', color: C.demand });
    mark(workers, o.wanting, o.floor, cfg, { qLabel: 'Ls', color: C.supply });
    // Under the floor and outside the gap, the one place no curve runs. Hiring near zero has no room on its left.
    const y = plotY(o.floor, cfg) + 20;
    if (o.hired > cfg.qtyMax * 0.15) textBg(workers, plotX(o.hired, cfg) - 8, y, 'Hired', { 'font-size': 14, 'font-weight': 'bold', fill: C.demand, 'text-anchor': 'end' });
    else textBg(workers, plotX(o.hired, cfg) + 8, y, 'Hired', { 'font-size': 14, 'font-weight': 'bold', fill: C.demand });
    if (isFinite(o.wanting)) textBg(workers, plotX(o.wanting, cfg) + 8, y, 'Want jobs', { 'font-size': 14, 'font-weight': 'bold', fill: C.supply });

    // Above the floor the curves spread apart, which leaves the gap's label clear
    gapBar(layer(svg, 4), o.hired, o.wanting, o.floor, amount(cfg, 'Unemployment', o.unemployment), cfg, C.ink);
  }

  GraphTypes.register({
    id: 'labor-minimum-wage',
    label: 'Minimum Wage: Labor Market',
    group: 'Ch 12 Labor Markets',
    usesLabels: false,
    steps: ['Labor market', 'Minimum wage', 'Workers hired and workers wanting jobs', 'Unemployment'],
    questionStep: 2,
    fields: [
      { id: 'job', label: 'Job', type: 'text', value: 'ticket booth attendants' },
      { id: 'floor', label: 'Minimum wage', type: 'number', value: 25, min: 0 },
      ...EQ_FIELDS, DEMAND_FIELD, SUPPLY_FIELD,
    ],
    presets: [
      { label: 'Minimum wage $15', values: { floor: 15 } },
      { label: 'Minimum wage $25', values: { floor: 25 } },
      { label: 'Minimum wage $45', values: { floor: 45 } },
    ],

    compute(v) {
      const market = laborMarket(v);
      return { ...market, ...atFloor(market.supply, market.demand, market.eq, Math.max(v.floor, 0)), earningsBefore: market.eq.p * market.eq.q };
    },

    panels(v, m) {
      return [{
        ...AXES,
        title: `Labor market: ${v.job}`,
        points: marketPoints(m, [[0, m.floor], [m.hired, m.floor], [m.wanting, m.floor]]),
        draw(svg, cfg) { drawFloor(svg, cfg, m.supply, m.eq, m, 'Labor demand'); },
      }];
    },

    summary(m) {
      if (!m.binding) {
        return [['Minimum wage', `${usd(m.floor)} does not bind`], ['Market', `${fmtNum(m.eq.q)} workers at ${usd(m.eq.p)}`], ['Unemployment', '0']];
      }
      return [
        ['Minimum wage', usd(m.floor)],
        ['Workers who want jobs', fmtAmount(m.wanting)],
        ['Workers hired', fmtAmount(m.hired)],
        ['Unemployment', fmtAmount(m.unemployment)],
        ['Made up of', `${fmtAmount(m.jobsLost)} jobs lost + ${fmtAmount(m.newSeekers)} new job seekers`],
      ];
    },

    tests: [
      {
        name: 'a binding floor: unemployment is workers wanting jobs minus workers hired',
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.near(m.hired, 150, 'hired: 40 - 0.1L = 25');
          t.near(m.wanting, 250, 'wanting jobs: 0.1L = 25');
          t.near(m.unemployment, 100, 'unemployment');
          t.near(m.unemployment, m.jobsLost + m.newSeekers, 'jobs lost plus new job seekers');
          t.near(m.jobsLost, 50, 'jobs lost');
          t.near(m.newSeekers, 50, 'new job seekers');
          t.near(m.earnings, 3750, 'earnings, 25 x 150');
          t.near(m.earningsBefore, 4000, 'earnings before, 20 x 200');
        },
      },
      {
        name: 'another hand-worked market with different slopes',
        v: { wage: 15, workers: 300, dTop: 30, sBottom: 5, floor: 20 },
        check(m, t) {
          t.near(m.hired, 200, 'hired: 30 - 0.05L = 20');
          t.near(m.wanting, 450, 'wanting jobs: 5 + L/30 = 20');
          t.near(m.unemployment, 250, 'unemployment');
        },
      },
      {
        name: 'a floor below equilibrium does not bind',
        v: { floor: 15 },
        check(m, t) {
          t.ok(!m.binding, 'not binding');
          t.near(m.wage, 20, 'the wage stays at equilibrium');
          t.near(m.hired, 200, 'hired');
          t.near(m.wanting, 200, 'wanting jobs');
          t.near(m.unemployment, 0, 'unemployment');
        },
      },
      {
        name: 'a floor exactly at equilibrium does not bind',
        v: { floor: 20 },
        check(m, t) {
          t.ok(!m.binding, 'not binding');
          t.near(m.unemployment, 0, 'unemployment');
        },
      },
      {
        name: 'a zero floor does not bind',
        v: { floor: 0 },
        check(m, t) {
          t.near(m.wage, 20, 'wage');
          t.near(m.unemployment, 0, 'unemployment');
        },
      },
      {
        name: 'a floor above what any employer would pay: nobody is hired, not a negative number',
        v: { floor: 45 },
        check(m, t) {
          t.near(m.hired, 0, 'hired, not -50');
          t.near(m.wanting, 450, 'wanting jobs');
          t.near(m.unemployment, 450, 'unemployment');
        },
      },
      {
        name: 'flat demand: any binding floor ends all hiring',
        v: { dTop: 20 },
        check(m, t) {
          t.near(m.hired, 0, 'hired');
          t.near(m.wanting, 250, 'wanting jobs');
        },
      },
      {
        name: 'flat supply: any binding floor brings unlimited job seekers',
        v: { sBottom: 20 },
        check(m, t) {
          t.near(m.hired, 150, 'hired');
          t.ok(m.wanting === Infinity, 'wanting jobs');
          t.ok(m.unemployment === Infinity, 'unemployment');
        },
      },
    ],
  });

  // ---- The minimum wage debate ----

  // Demand through the equilibrium with the given elasticity at that point: a 100% wage rise cuts
  // workers by e x 100%. An elasticity of zero gives a vertical curve.
  const demandWithElasticity = (eq, e) => lineFromPoints(eq.q, eq.p, eq.q * (1 - Math.abs(e)), eq.p * 2);

  GraphTypes.register({
    id: 'labor-minimum-wage-debate',
    label: 'Minimum Wage Debate',
    group: 'Ch 12 Labor Markets',
    usesLabels: false,
    steps: ['Same supply, two demand curves', 'Same wage floor', 'Workers hired and workers wanting jobs', 'Unemployment in each'],
    questionStep: 2,
    fields: [
      { id: 'floor', label: 'Minimum wage', type: 'number', value: 25, min: 0 },
      { id: 'eInelastic', label: 'Inelastic demand: elasticity at equilibrium', type: 'number', value: 0.4, step: 0.1, min: 0 },
      { id: 'eElastic', label: 'Elastic demand: elasticity at equilibrium', type: 'number', value: 2, step: 0.1, min: 0 },
      ...EQ_FIELDS, SUPPLY_FIELD,
    ],
    presets: [
      { label: 'Minimum wage $15', values: { floor: 15 } },
      { label: 'Fixed demand against very elastic', values: { eInelastic: 0, eElastic: 4 } },
    ],

    compute(v) {
      const eq = equilibrium(v.workers, v.wage);
      const supply = supplyLine(eq, v.sBottom);
      const floor = Math.max(v.floor, 0);
      return {
        eq, supply,
        earningsBefore: eq.p * eq.q,
        inelastic: atFloor(supply, demandWithElasticity(eq, v.eInelastic), eq, floor),
        elastic: atFloor(supply, demandWithElasticity(eq, v.eElastic), eq, floor),
      };
    },

    panels(v, m) {
      // Both panels share one scale, because steepness is the point of the comparison
      const points = [[m.eq.q * 1.9, m.eq.p * 1.9], [0, m.inelastic.floor], [m.inelastic.wanting, m.inelastic.floor]];
      const panel = (title, o) => ({
        ...AXES,
        title,
        points,
        draw(svg, cfg) { drawFloor(svg, cfg, m.supply, m.eq, o, 'Labor demand'); },
      });
      return [panel('Inelastic labor demand', m.inelastic), panel('Elastic labor demand', m.elastic)];
    },

    summary(m) {
      const row = o => `${fmtAmount(o.hired)} hired, ${fmtAmount(o.wanting)} want jobs, unemployment ${fmtAmount(o.unemployment)}, earnings ${usd(m.earningsBefore)} to ${usd(o.earnings)}`;
      return [['Minimum wage', `${usd(m.inelastic.floor)}${m.inelastic.binding ? '' : ' (does not bind)'}`], ['Inelastic demand', row(m.inelastic)], ['Elastic demand', row(m.elastic)]];
    },

    tests: [
      {
        name: 'the same floor costs more jobs when demand is elastic',
        check(m, t) {
          t.near(m.inelastic.hired, 180, 'inelastic hired: slope 0.4 x 200 / 20 = 4 workers per dollar');
          t.near(m.elastic.hired, 100, 'elastic hired: slope 2 x 200 / 20 = 20 workers per dollar');
          t.near(m.inelastic.wanting, 250, 'inelastic wanting jobs');
          t.near(m.elastic.wanting, 250, 'the same supply gives the same job seekers');
          t.near(m.inelastic.unemployment, 70, 'inelastic unemployment');
          t.near(m.elastic.unemployment, 150, 'elastic unemployment');
          t.near(m.inelastic.unemployment, m.inelastic.jobsLost + m.inelastic.newSeekers, 'inelastic jobs lost plus new job seekers');
          t.near(m.elastic.unemployment, m.elastic.jobsLost + m.elastic.newSeekers, 'elastic jobs lost plus new job seekers');
          t.ok(m.elastic.unemployment > m.inelastic.unemployment, 'elastic demand means more unemployment');
        },
      },
      {
        name: 'total earnings rise when demand is inelastic and fall when it is elastic',
        check(m, t) {
          t.near(m.earningsBefore, 4000, 'earnings before, 20 x 200');
          t.near(m.inelastic.earnings, 4500, 'inelastic earnings, 25 x 180');
          t.near(m.elastic.earnings, 2500, 'elastic earnings, 25 x 100');
        },
      },
      {
        name: 'a floor below equilibrium does not bind under either demand curve',
        v: { floor: 15 },
        check(m, t) {
          t.ok(!m.inelastic.binding, 'inelastic not binding');
          t.ok(!m.elastic.binding, 'elastic not binding');
          t.near(m.inelastic.unemployment, 0, 'inelastic unemployment');
          t.near(m.elastic.unemployment, 0, 'elastic unemployment');
        },
      },
      {
        name: 'vertical demand loses no jobs, so all unemployment is new job seekers',
        v: { eInelastic: 0 },
        check(m, t) {
          t.near(m.inelastic.hired, 200, 'hired');
          t.near(m.inelastic.jobsLost, 0, 'jobs lost');
          t.near(m.inelastic.unemployment, 50, 'unemployment');
        },
      },
      {
        name: 'a floor high enough to end hiring clamps at zero',
        v: { floor: 40 },
        check(m, t) {
          t.near(m.elastic.hired, 0, 'elastic hired, not -200');
          t.near(m.inelastic.hired, 120, 'inelastic hired');
          t.near(m.elastic.wanting, 400, 'wanting jobs');
          t.near(m.elastic.unemployment, 400, 'elastic unemployment');
        },
      },
      {
        name: 'flat supply brings unlimited job seekers under both demand curves',
        v: { sBottom: 20 },
        check(m, t) {
          t.ok(m.inelastic.wanting === Infinity, 'inelastic wanting jobs');
          t.ok(m.elastic.unemployment === Infinity, 'elastic unemployment');
          t.near(m.elastic.hired, 100, 'elastic hired');
        },
      },
    ],
  });
})();
