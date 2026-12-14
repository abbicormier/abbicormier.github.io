// Ch 6: taxes, subsidies, price controls, quotas, mandates, minimum wage, with welfare shading.

(() => {
  const Kit = WelfareKit;
  const DEFAULT_SD = Kit.sdInputs([50, 2, 300, 12], [50, 12, 300, 2]);

  // Curves with nothing else to show, for inputs that have no single equilibrium
  function noMarketPanel(v) {
    return {
      points: Kit.marketPoints(v.demand, v.supply),
      draw(svg, cfg) {
        Kit.curve(svg, v.supply, cfg, C.supply, v.s0Label);
        Kit.curve(svg, v.demand, cfg, C.demand, v.d0Label);
        Kit.note(svg, 'These curves have no single equilibrium', C.policy);
      },
    };
  }

  function drawMarket(svg, v, base, cfg) {
    Kit.curve(svg, v.supply, cfg, C.supply, v.s0Label);
    Kit.curve(svg, v.demand, cfg, C.demand, v.d0Label);
    if (!base.noTrade) markPoint(svg, base.q, base.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: 'P*' });
  }

  // Dots at the buyer's and seller's prices with guides, and the same prices named by the axis
  function markPrices(svg, a, cfg, showLabels, buyerName, sellerName) {
    // On conceptual axes, a value the policy didn't move keeps its starred name
    const moved = (x, y) => Math.abs(x - y) > 1e-9;
    markPoint(svg, a.q, a.buyerP, cfg, { qLabel: moved(a.q, a.base.q) ? 'Q1' : '', pLabel: moved(a.buyerP, a.base.p) ? 'Pb' : '' });
    markPoint(svg, a.q, a.sellerP, cfg, { pLabel: moved(a.sellerP, a.base.p) ? 'Ps' : '' });
    const x = plotX(a.q, cfg);
    const letter = { 'font-size': 15, 'font-weight': 'bold', fill: C.ink, 'text-anchor': 'middle' };
    textBg(svg, x - 10, plotY(a.buyerP, cfg) - 14, 'B', letter);
    textBg(svg, x - 10, plotY(a.sellerP, cfg) - 14, 'C', letter);
    const buyerText = Kit.money(cfg, buyerName, a.buyerP), sellerText = Kit.money(cfg, sellerName, a.sellerP);
    const room = plotX(a.q, cfg) - PAD.left - 25;
    if (showLabels && room > Math.max(buyerText.length, sellerText.length) * 6.2) {
      const small = color => ({ 'font-size': 11, 'font-weight': 'bold', fill: color });
      // The higher price is named above its line and the lower one under it, so they stay out of
      // the strip between. Under the line won't do if that lands on the quantity axis.
      const buyerHigher = a.buyerP >= a.sellerP;
      const place = (p, higher) => {
        const y = plotY(p, cfg);
        return higher || y + 16 >= H - PAD.bottom - 4 ? y - 10 : y + 16;
      };
      textBg(svg, PAD.left + 15, place(a.buyerP, buyerHigher), buyerText, small(C.demand));
      textBg(svg, PAD.left + 15, place(a.sellerP, !buyerHigher), sellerText, small(C.supply));
    }
  }

  const share = (cfg, a) => {
    if (a.buyerShare === null) return '';
    if (!cfg.symbolic) return `Buyers bear ${Kit.percent(a.buyerShare)}, sellers ${Kit.percent(a.sellerShare)}`;
    if (a.buyerShare > 1 - 1e-9) return 'Buyers bear all of it';
    if (a.sellerShare > 1 - 1e-9) return 'Sellers bear all of it';
    if (Math.abs(a.buyerShare - a.sellerShare) < 1e-9) return 'Buyers and sellers bear it equally';
    return a.buyerShare > a.sellerShare ? 'Buyers bear more of it' : 'Sellers bear more of it';
  };

  // ---- Tax on either side ----

  function drawTaxShift(svg, v, T, on, cfg, sellersLabel = 'Supply with\ntax', buyersLabel = 'Demand with\ntax') {
    if (on === 'sellers') Kit.drawRaisedSupply(svg, v.supply, T, cfg, C.tax, sellersLabel);
    else Kit.drawLoweredDemand(svg, v.demand, -T, cfg, C.tax, buyersLabel);
  }

  GraphTypes.register({
    id: 'tax-welfare',
    label: 'Tax',
    group: 'Ch 6 Taxes',
    replaces: 'tax',
    usesSD: true,
    steps: ['Market', 'Tax and new prices', 'Surplus and revenue', 'Deadweight loss'],
    fields: [
      { id: 'amt', label: 'Tax amount (per unit)', type: 'number', value: 4, step: 0.5, min: 0 },
      { id: 'on', label: 'Tax on', type: 'select', options: [['sellers', 'Sellers (shifts supply up)'], ['buyers', 'Buyers (shifts demand down)'], ['compare', 'Both, side by side']] },
      { id: 'showLabels', label: 'Show buyer/seller price labels', type: 'checkbox', value: true },
      { id: 'showWedge', label: 'Show tax wedge bracket', type: 'checkbox', value: true },
    ],
    presets: [
      { label: 'Same tax, either side', values: { ...DEFAULT_SD, amt: 4, on: 'compare' } },
      { label: 'Buyers bear more', values: { ...Kit.sdInputs([50, 2, 300, 12], [50, 17, 200, 5]), amt: 6, on: 'sellers' } },
      { label: 'Supply starts on the quantity axis', values: { ...Kit.sdInputs([100, 0, 300, 8], [50, 12, 300, 2]), amt: 4, on: 'sellers' } },
      { label: 'Too large to trade', values: { ...DEFAULT_SD, amt: 15, on: 'sellers' } },
    ],

    compute(v) {
      const base = Kit.market(v.demand, v.supply);
      if (!base) return { none: true };
      const T = Math.max(0, v.amt);
      return { base, T, ...Kit.withWedge(v.demand, v.supply, base, T) };
    },

    panels(v, m) {
      if (m.none) return [noMarketPanel(v)];
      // Room above the raised supply curve for its label, even when it starts above demand
      const lift = v.supply.vertical ? [] : [[0, (Kit.mc(v.supply, 0) + m.T) * 1.25]];
      const points = Kit.marketPoints(v.demand, v.supply, [...lift, [m.q, m.buyerP], [m.q, m.sellerP]]);
      const panel = (on, title) => ({
        title,
        points,
        draw(svg, cfg) {
          const areas = layer(svg, 3);
          Kit.fillCS(areas, m.csPoly, m.q, m.buyerP, cfg, 'CS');
          Kit.fill(areas, m.psPoly, cfg, 'ps', 'PS');
          // A narrow strip has room for the wedge's label or this one, and the wedge's says more
          Kit.fill(areas, m.wedgePoly, cfg, 'revenue', plotX(m.q, cfg) - PAD.left < 130 ? '' : 'Tax revenue');
          Kit.fill(layer(svg, 4), m.dwlPoly, cfg, 'dwl', 'DWL');
          drawMarket(layer(svg, 1), v, m.base, cfg);
          if (!(m.T > 0)) return;
          const tax = layer(svg, 2);
          drawTaxShift(tax, v, m.T, on, cfg);
          if (m.noTrade) {
            Kit.note(tax, 'The tax is so large that nothing trades', C.tax);
            return;
          }
          markPrices(tax, m, cfg, v.showLabels, "Buyer's price", "Seller's price");
          if (v.showWedge) Kit.gapMark(tax, m.q, m.buyerP, m.sellerP, cfg.symbolic ? 'Tax' : `Tax:\n${cfg.pricePrefix}${fmtNum(m.T)}`, cfg, C.tax, 'left', 'up');
          if (v.showLabels) Kit.note(tax, share(cfg, m), C.tax);
        },
      });
      if (v.on === 'compare') return [panel('sellers', 'Tax on sellers'), panel('buyers', 'Tax on buyers: same quantity and prices')];
      return [panel(v.on)];
    },

    summary(m, v) {
      if (m.none) return [['Equilibrium', 'none']];
      return [
        ['Before', `Q = ${fmtNum(m.base.q)}, P = ${v.pricePrefix}${fmtNum(m.base.p)}`],
        ['After', m.noTrade ? 'nothing trades' : `Q = ${fmtNum(m.q)}, buyers pay ${v.pricePrefix}${fmtNum(m.buyerP)}, sellers keep ${v.pricePrefix}${fmtNum(m.sellerP)}`],
        ['Buyers bear', Kit.percent(m.buyerShare)],
        ['Sellers bear', Kit.percent(m.sellerShare)],
        ['CS', Kit.show(m.cs)],
        ['PS', Kit.show(m.ps)],
        ['Tax revenue', Kit.show(m.wedge)],
        ['DWL', Kit.show(m.dwl)],
        ['Total surplus before', Kit.show(m.base.total)],
      ];
    },

    tests: [
      {
        // S = 0.04Q, D = 14 - 0.04Q. A 4 wedge: 14 - 0.08Q = 4, so Q = 125, buyers pay 9, sellers keep 5.
        name: 'hand-worked tax with every area',
        check(m, t) {
          t.near(m.base.q, 175, 'quantity before');
          t.near(m.base.p, 7, 'price before');
          t.near(m.q, 125, 'quantity after');
          t.near(m.buyerP, 9, 'buyer price');
          t.near(m.sellerP, 5, 'seller price');
          t.near(m.cs, 312.5, 'CS is 125 x 5 / 2');
          t.near(m.ps, 312.5, 'PS is 125 x 5 / 2');
          t.near(m.wedge, 500, 'revenue is 4 x 125');
          t.near(m.dwl, 100, 'DWL is 4 x 50 / 2');
          t.near(m.buyerShare, 0.5, 'buyer share');
          t.near(m.sellerShare, 0.5, 'seller share');
        },
      },
      {
        name: 'surplus before equals CS + PS + revenue + DWL after',
        check(m, t) { t.near(m.cs + m.ps + m.wedge + m.dwl, m.base.total, 'accounting identity'); },
      },
      {
        // D = 21 - 0.08Q, S = 0.04Q. Before: Q = 175, P = 7. A 6 wedge: 21 - 0.12Q = 6, so Q = 125.
        name: 'steeper demand: buyers bear two thirds, and the identity still holds',
        v: { demand: lineFromPoints(50, 17, 200, 5), amt: 6 },
        check(m, t) {
          t.near(m.q, 125, 'quantity');
          t.near(m.buyerP, 11, 'buyer price');
          t.near(m.sellerP, 5, 'seller price');
          t.near(m.buyerShare, 2 / 3, 'buyer share');
          t.near(m.sellerShare, 1 / 3, 'seller share');
          t.near(m.cs, 625, 'CS');
          t.near(m.ps, 312.5, 'PS');
          t.near(m.wedge, 750, 'revenue');
          t.near(m.dwl, 150, 'DWL');
          t.near(m.base.total, 1837.5, 'surplus before');
          t.near(m.cs + m.ps + m.wedge + m.dwl, 1837.5, 'accounting identity');
        },
      },
      {
        name: 'a tax on buyers lands where the same tax on sellers does',
        v: { on: 'buyers', demand: lineFromPoints(50, 17, 200, 5), amt: 6 },
        check(m, t, v) {
          // Each route moves its own curve and solves with plain line geometry
          const onSellers = intersect(shiftLine(v.supply, 0, 6), v.demand);
          t.near(onSellers.q, m.q, 'sellers: quantity');
          t.near(onSellers.p, m.buyerP, 'sellers: the new curve meets demand at the buyer price');
          t.near(onSellers.p - 6, m.sellerP, 'sellers: seller price');
          const onBuyers = intersect(v.supply, shiftLine(v.demand, 0, -6));
          t.near(onBuyers.q, m.q, 'buyers: quantity');
          t.near(onBuyers.p, m.sellerP, 'buyers: the new curve meets supply at the seller price');
          t.near(onBuyers.p + 6, m.buyerP, 'buyers: buyer price');
        },
      },
      {
        name: 'the side-by-side view draws both sides',
        v: { on: 'compare' },
        check(m, t) { t.near(m.q, 125, 'quantity'); },
      },
      {
        name: 'a zero tax changes nothing',
        v: { amt: 0 },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 7, 'seller price');
          t.near(m.wedge, 0, 'revenue');
          t.near(m.dwl, 0, 'DWL');
          t.ok(m.buyerShare === null, 'no burden to share');
        },
      },
      {
        name: 'a tax as large as the top of demand ends all trade',
        v: { amt: 14 },
        check(m, t) {
          t.ok(m.noTrade, 'no trade');
          t.near(m.q, 0, 'quantity');
          t.near(m.wedge, 0, 'revenue');
          t.near(m.dwl, 1225, 'all surplus is lost');
          t.near(m.cs + m.ps, 0, 'none is left');
        },
      },
      {
        // S = 0.04(Q - 100), D = 14 - 0.04Q. Before: Q = 225, P = 5, PS = 5(100 + 225)/2 = 812.5.
        // 4 wedge: Q = 175, buyers 7, sellers 3. PS = 3(100 + 175)/2.
        name: 'supply starting on the quantity axis: producer surplus is a trapezoid',
        v: { supply: lineFromPoints(100, 0, 300, 8) },
        check(m, t) {
          t.near(m.base.ps, 812.5, 'PS before');
          t.near(m.base.cs, 1012.5, 'CS before');
          t.near(m.q, 175, 'quantity');
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 3, 'seller price');
          t.near(m.ps, 412.5, 'PS after');
          t.near(m.cs, 612.5, 'CS after');
          t.near(m.wedge, 700, 'revenue');
          t.near(m.dwl, 100, 'DWL');
          t.near(m.cs + m.ps + m.wedge + m.dwl, 1825, 'accounting identity');
        },
      },
      {
        // Sellers can't keep less than zero, so buyers pay all 12: Qd(12) = 50.
        // DWL from 50 to 225: under demand 175 x (12 + 5) / 2 less under supply 125 x 5 / 2.
        name: 'a tax that pushes the seller price to zero: buyers pay it all and DWL is a trapezoid',
        v: { supply: lineFromPoints(100, 0, 300, 8), amt: 12 },
        check(m, t) {
          t.near(m.q, 50, 'quantity');
          t.near(m.buyerP, 12, 'buyer price');
          t.near(m.sellerP, 0, 'seller price');
          t.near(m.wedge, 600, 'revenue');
          t.near(m.cs, 50, 'CS');
          t.near(m.ps, 0, 'PS');
          t.near(m.dwl, 1175, 'DWL');
          t.near(m.cs + m.ps + m.wedge + m.dwl, 1825, 'accounting identity');
        },
      },
      {
        name: 'vertical demand with the tax on buyers: same quantity, buyers pay it all',
        v: { demand: verticalLine(100), amt: 2, on: 'buyers' },
        check(m, t) {
          t.near(m.q, 100, 'quantity');
          t.near(m.buyerP, 6, 'buyer price');
          t.near(m.sellerP, 4, 'seller price');
          t.near(m.buyerShare, 1, 'buyer share');
          t.near(m.wedge, 200, 'revenue');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.ps, 200, 'PS is unchanged');
          t.ok(m.cs === Infinity, 'CS has no upper limit');
        },
      },
      {
        name: 'vertical demand with the tax on sellers lands in the same place',
        v: { demand: verticalLine(100), amt: 2, on: 'sellers' },
        check(m, t) {
          t.near(m.q, 100, 'quantity');
          t.near(m.buyerP, 6, 'buyer price');
          t.near(m.sellerP, 4, 'seller price');
        },
      },
      {
        name: 'horizontal demand: sellers pay it all',
        v: { demand: lineFromPoints(0, 7, 300, 7), amt: 2 },
        check(m, t) {
          t.near(m.q, 125, 'quantity');
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 5, 'seller price');
          t.near(m.sellerShare, 1, 'seller share');
          t.near(m.cs, 0, 'CS');
          t.near(m.dwl, 50, 'DWL');
          t.near(m.cs + m.ps + m.wedge + m.dwl, m.base.total, 'accounting identity');
        },
      },
      {
        name: 'vertical supply: sellers pay it all and nothing is lost',
        v: { supply: verticalLine(175), amt: 2 },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 5, 'seller price');
          t.near(m.sellerShare, 1, 'seller share');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.ps, 875, 'PS');
          t.near(m.cs + m.ps + m.wedge, 1837.5, 'accounting identity');
        },
      },
      {
        name: 'horizontal supply: buyers pay it all',
        v: { supply: lineFromPoints(0, 7, 300, 7), amt: 2, on: 'buyers' },
        check(m, t) {
          t.near(m.q, 125, 'quantity');
          t.near(m.buyerP, 9, 'buyer price');
          t.near(m.sellerP, 7, 'seller price');
          t.near(m.buyerShare, 1, 'buyer share');
          t.near(m.ps, 0, 'PS');
          t.near(m.dwl, 50, 'DWL');
        },
      },
      {
        name: 'two vertical curves have no equilibrium to tax',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
      {
        name: 'parallel curves have no equilibrium to tax',
        v: { demand: lineFromPoints(0, 7, 300, 7), supply: lineFromPoints(0, 3, 300, 3) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });

  // ---- Incidence: elastic versus inelastic ----

  GraphTypes.register({
    id: 'tax-incidence',
    label: 'Tax Incidence',
    group: 'Ch 6 Taxes',
    steps: ['Curves', 'Tax and new prices', "Each side's share", 'Deadweight loss'],
    fields: [
      { id: 'q0', label: 'Quantity before the tax', type: 'number', value: 100 },
      { id: 'p0', label: 'Price before the tax', type: 'number', value: 20, step: 0.5 },
      { id: 'amt', label: 'Tax amount (per unit)', type: 'number', value: 8, step: 0.5, min: 0 },
      { id: 'steep', label: 'Slope of the steep (inelastic) curve', type: 'number', value: 0.15, step: 0.01, min: 0 },
      { id: 'flat', label: 'Slope of the flat (elastic) curve', type: 'number', value: 0.05, step: 0.01, min: 0 },
      { id: 'on', label: 'Tax on', type: 'select', options: [['sellers', 'Sellers (shifts supply up)'], ['buyers', 'Buyers (shifts demand down)']] },
    ],
    presets: [
      { label: 'Very different slopes', values: { steep: 0.16, flat: 0.04 } },
      { label: 'Equal slopes', values: { steep: 0.1, flat: 0.1 } },
    ],

    compute(v) {
      const T = Math.max(0, v.amt);
      const through = slope => lineFromPoints(v.q0, v.p0, v.q0 + 100, v.p0 + slope * 100);
      const side = (d, s) => {
        const base = Kit.market(d, s);
        const a = Kit.withWedge(d, s, base, T);
        return {
          d, s, base, ...a,
          // Elasticities at the starting point, as positive numbers
          eD: (v.p0 / v.q0) / Math.abs(d.slope),
          eS: (v.p0 / v.q0) / Math.abs(s.slope),
          // The revenue strip splits at the old price into what buyers pay and what sellers pay
          buyerPoly: Kit.rectPoly(a.q, base.p, a.buyerP),
          sellerPoly: Kit.rectPoly(a.q, a.sellerP, base.p),
        };
      };
      return {
        T,
        inelasticD: side(through(-v.steep), through(v.flat)),
        elasticD: side(through(-v.flat), through(v.steep)),
      };
    },

    panels(v, m) {
      // Both panels share one scale, because steepness is the point of the comparison. The flat
      // curves run off the edge rather than stretch the axes until the tax is too small to read.
      const points = [[v.q0 * 1.9, v.p0 * 1.7], ...[m.inelasticD, m.elasticD].flatMap(a => [[a.q, a.buyerP], [a.q, a.sellerP]])];
      const panel = (title, a) => ({
        title,
        points,
        draw(svg, cfg) {
          const parts = layer(svg, 3);
          Kit.fill(parts, a.buyerPoly, cfg, 'revenue', "Buyers' share");
          Kit.fill(parts, a.sellerPoly, cfg, 'neutral', "Sellers' share");
          Kit.fill(layer(svg, 4), a.dwlPoly, cfg, 'dwl', 'DWL');
          const market = layer(svg, 1);
          Kit.curve(market, a.s, cfg, C.supply, 'Supply');
          Kit.curve(market, a.d, cfg, C.demand, 'Demand');
          markPoint(market, a.base.q, a.base.p, cfg, { label: 'A', qLabel: 'Q*', pLabel: 'P*' });
          if (!(m.T > 0)) return;
          const tax = layer(svg, 2);
          drawTaxShift(tax, { supply: a.s, demand: a.d }, m.T, v.on, cfg);
          if (a.noTrade) { Kit.note(tax, 'The tax is so large that nothing trades', C.tax); return; }
          markPrices(tax, a, cfg, false);
          Kit.gapMark(tax, a.q, a.buyerP, a.sellerP, cfg.symbolic ? 'Tax' : `Tax:\n${cfg.pricePrefix}${fmtNum(m.T)}`, cfg, C.tax, 'left', 'up');
          Kit.note(layer(svg, 3), share(cfg, a), C.tax);
        },
      });
      return [panel('Inelastic demand, elastic supply', m.inelasticD), panel('Elastic demand, inelastic supply', m.elasticD)];
    },

    summary(m) {
      const row = (name, a) => [name, `buyers bear ${Kit.percent(a.buyerShare)}, sellers ${Kit.percent(a.sellerShare)}, DWL ${Kit.show(a.dwl)}`];
      return [row('Inelastic demand, elastic supply', m.inelasticD), row('Elastic demand, inelastic supply', m.elasticD)];
    },

    tests: [
      {
        // Panel 1: D = 35 - 0.15Q, S = 15 + 0.05Q. 8 wedge: 20 - 0.2Q = 8, so Q = 60, buyers 26, sellers 18.
        name: 'inelastic demand: buyers bear three quarters',
        check(m, t) {
          const a = m.inelasticD;
          t.near(a.q, 60, 'quantity');
          t.near(a.buyerP, 26, 'buyer price');
          t.near(a.sellerP, 18, 'seller price');
          t.near(a.buyerShare, 0.75, 'buyer share');
          t.near(a.sellerShare, 0.25, 'seller share');
          t.near(a.cs, 270, 'CS');
          t.near(a.ps, 90, 'PS');
          t.near(a.wedge, 480, 'revenue');
          t.near(a.dwl, 160, 'DWL');
          t.near(a.cs + a.ps + a.wedge + a.dwl, 1000, 'accounting identity');
        },
      },
      {
        // Panel 2: D = 25 - 0.05Q, S = 5 + 0.15Q. Q = 60, buyers 22, sellers 14.
        name: 'elastic demand: sellers bear three quarters',
        check(m, t) {
          const a = m.elasticD;
          t.near(a.q, 60, 'quantity');
          t.near(a.buyerP, 22, 'buyer price');
          t.near(a.sellerP, 14, 'seller price');
          t.near(a.buyerShare, 0.25, 'buyer share');
          t.near(a.sellerShare, 0.75, 'seller share');
          t.near(a.cs, 90, 'CS');
          t.near(a.ps, 270, 'PS');
          t.near(a.dwl, 160, 'DWL');
          t.near(a.cs + a.ps + a.wedge + a.dwl, 1000, 'accounting identity');
        },
      },
      {
        name: 'each share matches the elasticity formula: buyers bear eS / (eS + eD)',
        check(m, t) {
          [m.inelasticD, m.elasticD].forEach(a => t.near(a.buyerShare, a.eS / (a.eS + a.eD), 'buyer share'));
          t.near(m.inelasticD.eD, 4 / 3, 'demand elasticity, panel 1');
          t.near(m.inelasticD.eS, 4, 'supply elasticity, panel 1');
        },
      },
      {
        name: "the two shares fill the revenue strip",
        check(m, t) {
          [m.inelasticD, m.elasticD].forEach(a => t.near(polyArea(a.buyerPoly) + polyArea(a.sellerPoly), a.wedge, 'buyers and sellers'));
          t.near(polyArea(m.inelasticD.buyerPoly), 360, 'buyers pay 6 x 60');
          t.near(polyArea(m.inelasticD.sellerPoly), 120, 'sellers pay 2 x 60');
        },
      },
      {
        name: 'equal slopes split the tax evenly',
        v: { steep: 0.1, flat: 0.1 },
        check(m, t) {
          t.near(m.inelasticD.buyerShare, 0.5, 'panel 1');
          t.near(m.elasticD.buyerShare, 0.5, 'panel 2');
        },
      },
      {
        name: 'a flat slope of zero is perfectly elastic',
        v: { flat: 0 },
        check(m, t) {
          t.near(m.inelasticD.buyerShare, 1, 'flat supply: buyers pay it all');
          t.near(m.elasticD.sellerShare, 1, 'flat demand: sellers pay it all');
        },
      },
      {
        name: 'a zero tax leaves both panels alone',
        v: { amt: 0 },
        check(m, t) {
          t.near(m.inelasticD.q, 100, 'panel 1');
          t.near(m.elasticD.q, 100, 'panel 2');
          t.near(m.inelasticD.dwl, 0, 'DWL');
        },
      },
      {
        name: 'a tax above the top of both demand curves ends trade in both panels',
        v: { amt: 40 },
        check(m, t) {
          t.ok(m.inelasticD.noTrade, 'panel 1');
          t.ok(m.elasticD.noTrade, 'panel 2');
          t.near(m.inelasticD.dwl, 1000, 'all surplus is lost');
        },
      },
      {
        name: 'the buyers-side view gives the same prices',
        v: { on: 'buyers' },
        check(m, t) {
          t.near(m.inelasticD.buyerP, 26, 'buyer price');
          t.near(m.elasticD.sellerP, 14, 'seller price');
        },
      },
    ],
  });

  // ---- Tax extremes: vertical and horizontal curves ----

  const EXTREMES = [
    ['inelasticD', 'Perfectly inelastic demand'],
    ['elasticD', 'Perfectly elastic demand'],
    ['inelasticS', 'Perfectly inelastic supply'],
    ['elasticS', 'Perfectly elastic supply'],
  ];

  GraphTypes.register({
    id: 'tax-extremes',
    label: 'Tax: Extreme Curves',
    group: 'Ch 6 Taxes',
    cols: 2,
    steps: ['Curves', 'Tax and new prices', 'Revenue and deadweight loss'],
    fields: [
      { id: 'show', label: 'Show', type: 'select', options: [['all', 'All four'], ...EXTREMES] },
      { id: 'q0', label: 'Quantity before the tax', type: 'number', value: 100 },
      { id: 'p0', label: 'Price before the tax', type: 'number', value: 10, step: 0.5 },
      { id: 'amt', label: 'Tax amount (per unit)', type: 'number', value: 4, step: 0.5, min: 0 },
      { id: 'on', label: 'Tax on', type: 'select', options: [['sellers', 'Sellers (shifts supply up)'], ['buyers', 'Buyers (shifts demand down)']] },
    ],

    compute(v) {
      const T = Math.max(0, v.amt);
      const sloped = {
        d: lineFromPoints(0, 2 * v.p0, 2 * v.q0, 0),
        s: lineFromPoints(0, 0, v.q0, v.p0),
      };
      const flat = lineFromPoints(0, v.p0, 2 * v.q0, v.p0);
      const solve = (d, s) => {
        const base = Kit.market(d, s);
        return { d, s, base, ...Kit.withWedge(d, s, base, T) };
      };
      return {
        T,
        inelasticD: solve(verticalLine(v.q0), sloped.s),
        elasticD: solve(flat, sloped.s),
        inelasticS: solve(sloped.d, verticalLine(v.q0)),
        elasticS: solve(sloped.d, flat),
      };
    },

    panels(v, m) {
      // All four share one scale, so the same tax looks the same size in each
      const points = EXTREMES.flatMap(([key]) => [
        ...Kit.marketPoints(m[key].d, m[key].s),
        [m[key].q, m[key].buyerP],
        [m[key].q, m[key].sellerP],
      ]);
      const panel = ([key, title]) => {
        const a = m[key];
        return {
          title,
          points,
          draw(svg, cfg) {
            Kit.fill(layer(svg, 3), a.wedgePoly, cfg, 'revenue', 'Tax revenue', -14);
            Kit.fill(layer(svg, 3), a.dwlPoly, cfg, 'dwl', 'DWL');
            const market = layer(svg, 1);
            Kit.curve(market, a.s, cfg, C.supply, 'Supply');
            Kit.curve(market, a.d, cfg, C.demand, 'Demand');
            markPoint(market, a.base.q, a.base.p, cfg, { label: 'A', qLabel: 'Q*', pLabel: 'P*' });
            if (!(m.T > 0)) return;
            const tax = layer(svg, 2);
            const curves = { supply: a.s, demand: a.d };
            drawTaxShift(tax, curves, m.T, v.on, cfg);
            if (a.noTrade) { Kit.note(tax, 'The tax is so large that nothing trades', C.tax); return; }
            markPrices(tax, a, cfg, false);
            Kit.gapMark(tax, a.q, a.buyerP, a.sellerP, cfg.symbolic ? 'Tax' : `Tax:\n${cfg.pricePrefix}${fmtNum(m.T)}`, cfg, C.tax, 'left', 'up');
            Kit.note(tax, share(cfg, a), C.tax);
          },
        };
      };
      const shown = v.show === 'all' ? EXTREMES : EXTREMES.filter(([key]) => key === v.show);
      return shown.map(panel);
    },

    summary(m) {
      return EXTREMES.map(([key, title]) => {
        const a = m[key];
        return [title, `Q = ${fmtNum(a.q)}, buyers bear ${Kit.percent(a.buyerShare)}, sellers ${Kit.percent(a.sellerShare)}, revenue ${Kit.show(a.wedge)}, DWL ${Kit.show(a.dwl)}`];
      });
    },

    tests: [
      {
        name: 'perfectly inelastic demand: quantity holds and buyers pay it all',
        check(m, t) {
          const a = m.inelasticD;
          t.ok(a.d.vertical, 'demand is drawn vertical');
          t.near(a.q, 100, 'quantity');
          t.near(a.buyerP, 14, 'buyer price');
          t.near(a.sellerP, 10, 'seller price');
          t.near(a.buyerShare, 1, 'buyer share');
          t.near(a.sellerShare, 0, 'seller share');
          t.near(a.wedge, 400, 'revenue');
          t.near(a.dwl, 0, 'DWL');
        },
      },
      {
        // S = 0.1Q. Demand flat at 10, so sellers keep 6 and Q = 60.
        name: 'perfectly elastic demand: buyers pay the same and sellers pay it all',
        check(m, t) {
          const a = m.elasticD;
          t.ok(Kit.isFlat(a.d), 'demand is drawn horizontal');
          t.near(a.q, 60, 'quantity');
          t.near(a.buyerP, 10, 'buyer price');
          t.near(a.sellerP, 6, 'seller price');
          t.near(a.sellerShare, 1, 'seller share');
          t.near(a.wedge, 240, 'revenue');
          t.near(a.dwl, 80, 'DWL is 4 x 40 / 2');
          t.near(a.ps, 180, 'PS');
          t.near(a.cs + a.ps + a.wedge + a.dwl, a.base.total, 'accounting identity');
        },
      },
      {
        name: 'perfectly inelastic supply: quantity holds and sellers pay it all',
        check(m, t) {
          const a = m.inelasticS;
          t.ok(a.s.vertical, 'supply is drawn vertical');
          t.near(a.q, 100, 'quantity');
          t.near(a.buyerP, 10, 'buyer price');
          t.near(a.sellerP, 6, 'seller price');
          t.near(a.sellerShare, 1, 'seller share');
          t.near(a.wedge, 400, 'revenue');
          t.near(a.dwl, 0, 'DWL');
          t.near(a.cs + a.ps + a.wedge + a.dwl, a.base.total, 'accounting identity');
        },
      },
      {
        // D = 20 - 0.1Q. Supply flat at 10, so buyers pay 14 and Q = 60.
        name: 'perfectly elastic supply: sellers keep the same and buyers pay it all',
        check(m, t) {
          const a = m.elasticS;
          t.ok(Kit.isFlat(a.s), 'supply is drawn horizontal');
          t.near(a.q, 60, 'quantity');
          t.near(a.buyerP, 14, 'buyer price');
          t.near(a.sellerP, 10, 'seller price');
          t.near(a.buyerShare, 1, 'buyer share');
          t.near(a.wedge, 240, 'revenue');
          t.near(a.dwl, 80, 'DWL');
          t.near(a.ps, 0, 'PS');
          t.near(a.cs + a.ps + a.wedge + a.dwl, a.base.total, 'accounting identity');
        },
      },
      {
        name: 'taxing buyers gives every case the same answer',
        v: { on: 'buyers' },
        check(m, t) {
          t.near(m.inelasticD.buyerP, 14, 'inelastic demand');
          t.near(m.elasticD.sellerP, 6, 'elastic demand');
          t.near(m.inelasticS.sellerP, 6, 'inelastic supply');
          t.near(m.elasticS.buyerP, 14, 'elastic supply');
        },
      },
      {
        // Sellers on a vertical supply curve won't keep less than zero. Buyers pay 12, so Q = 80.
        // CS = 80 x 8 / 2, DWL from 80 to 100 = 20 x (12 + 10) / 2, before: 500 + 1000.
        name: 'a tax above the price on vertical supply drives sellers to zero and quantity falls',
        v: { amt: 12 },
        check(m, t) {
          const a = m.inelasticS;
          t.near(a.q, 80, 'quantity');
          t.near(a.buyerP, 12, 'buyer price');
          t.near(a.sellerP, 0, 'seller price');
          t.near(a.wedge, 960, 'revenue');
          t.near(a.cs, 320, 'CS');
          t.near(a.ps, 0, 'PS');
          t.near(a.dwl, 220, 'DWL');
          t.near(a.base.total, 1500, 'surplus before');
          t.near(a.cs + a.ps + a.wedge + a.dwl, 1500, 'accounting identity');
        },
      },
      {
        name: 'a tax at the flat demand price ends trade',
        v: { amt: 10, show: 'elasticD' },
        check(m, t) {
          t.ok(m.elasticD.noTrade, 'no trade');
          t.near(m.elasticD.dwl, 500, 'all surplus is lost');
        },
      },
      {
        name: 'a zero tax leaves all four curves at the starting point',
        v: { amt: 0 },
        check(m, t) {
          EXTREMES.forEach(([key]) => {
            t.near(m[key].q, 100, `${key} quantity`);
            t.near(m[key].dwl, 0, `${key} DWL`);
            t.near(m[key].wedge, 0, `${key} revenue`);
          });
        },
      },
      {
        name: 'a single panel can be shown alone',
        v: { show: 'inelasticD', on: 'buyers' },
        check(m, t) { t.near(m.inelasticD.buyerP, 14, 'buyer price'); },
      },
    ],
  });

  // ---- Subsidy to either side ----

  function drawSubsidyShift(svg, v, sub, on, cfg) {
    if (on === 'sellers') {
      if (!v.supply.vertical) Kit.curve(svg, shiftLine(v.supply, 0, -sub), cfg, C.social, 'Supply with\nsubsidy', true);
    } else if (!v.demand.vertical) {
      Kit.curve(svg, shiftLine(v.demand, 0, sub), cfg, C.social, 'Demand with\nsubsidy');
    }
  }

  GraphTypes.register({
    id: 'subsidy-welfare',
    label: 'Subsidy',
    group: 'Ch 6 Subsidies',
    replaces: 'subsidy',
    usesSD: true,
    steps: ['Market', 'Subsidy and new prices', 'Areas', 'Deadweight loss'],
    fields: [
      { id: 'amt', label: 'Subsidy amount (per unit)', type: 'number', value: 4, step: 0.5, min: 0 },
      { id: 'on', label: 'Subsidy to', type: 'select', options: [['sellers', 'Sellers (shifts supply down)'], ['buyers', 'Buyers (shifts demand up)'], ['compare', 'Both, side by side']] },
      { id: 'areas', label: 'Areas to shade', type: 'select', options: [['gains', 'Who benefits'], ['cost', 'Government cost'], ['surplus', 'CS and PS after (they overlap)']] },
      { id: 'showLabels', label: 'Show buyer/seller price labels', type: 'checkbox', value: true },
    ],
    presets: [
      { label: 'Same subsidy, either side', values: { ...DEFAULT_SD, amt: 4, on: 'compare', areas: 'gains' } },
      { label: 'Buyers gain more', values: { ...Kit.sdInputs([50, 2, 300, 12], [50, 17, 200, 5]), amt: 6, on: 'sellers', areas: 'gains' } },
      { label: 'Government cost', values: { ...DEFAULT_SD, amt: 4, on: 'sellers', areas: 'cost' } },
    ],

    compute(v) {
      const base = Kit.market(v.demand, v.supply);
      if (!base) return { none: true };
      const sub = Math.max(0, v.amt);
      const a = Kit.withWedge(v.demand, v.supply, base, -sub);
      return { base, sub, ...a, cost: -a.wedge, ...Kit.gains(v.demand, v.supply, base, a) };
    },

    panels(v, m) {
      if (m.none) return [noMarketPanel(v)];
      const lift = v.demand.vertical || v.on === 'sellers' ? [] : [[0, Kit.mb(v.demand, 0) + m.sub]];
      const points = Kit.marketPoints(v.demand, v.supply, [...lift, [m.q, m.buyerP], [m.q, m.sellerP], [m.q * 1.1, 0]]);
      const panel = (on, title) => ({
        title,
        points,
        draw(svg, cfg) {
          const areas = layer(svg, 3);
          if (v.areas === 'cost') {
            Kit.fill(areas, m.wedgePoly, cfg, 'cost', 'Govt cost');
          } else if (v.areas === 'surplus') {
            Kit.fillCS(areas, m.csPoly, m.q, m.buyerP, cfg, 'CS');
            Kit.fill(areas, m.psPoly, cfg, 'ps', 'PS');
          } else {
            Kit.fill(areas, m.buyerGainPoly, cfg, 'cs', 'Buyers gain');
            Kit.fill(areas, m.sellerGainPoly, cfg, 'ps', 'Sellers gain');
            Kit.outline(areas, m.wedgePoly, cfg, C.policy);
          }
          Kit.fill(layer(svg, 4), m.dwlPoly, cfg, 'dwl', 'DWL');
          drawMarket(layer(svg, 1), v, m.base, cfg);
          if (!(m.sub > 0)) return;
          const shift = layer(svg, 2);
          drawSubsidyShift(shift, v, m.sub, on, cfg);
          if (m.noTrade) { Kit.note(shift, 'Even with the subsidy nothing trades', C.social); return; }
          markPrices(shift, m, cfg, v.showLabels, 'Buyer price', 'Seller receives');
          Kit.gapMark(shift, m.q, m.sellerP, m.buyerP, cfg.symbolic ? 'Subsidy' : `Subsidy:\n${cfg.pricePrefix}${fmtNum(m.sub)}`, cfg, '#555', 'right', 'down');
          textBg(areas, plotX(m.q, cfg) - 24, plotY(m.sellerP, cfg) - 8, cfg.symbolic ? 'Govt cost' : `Govt cost: ${fmtNum(m.cost)}`, { 'font-size': 12, 'font-weight': 'bold', fill: C.policy, 'text-anchor': 'end' });
        },
      });
      if (v.on === 'compare') return [panel('sellers', 'Subsidy to sellers'), panel('buyers', 'Subsidy to buyers: same quantity and prices')];
      return [panel(v.on)];
    },

    summary(m, v) {
      if (m.none) return [['Equilibrium', 'none']];
      return [
        ['Before', `Q = ${fmtNum(m.base.q)}, P = ${v.pricePrefix}${fmtNum(m.base.p)}`],
        ['After', m.noTrade ? 'nothing trades' : `Q = ${fmtNum(m.q)}, buyers pay ${v.pricePrefix}${fmtNum(m.buyerP)}, sellers receive ${v.pricePrefix}${fmtNum(m.sellerP)}`],
        ['Govt cost', Kit.show(m.cost)],
        ['Buyers gain', `${Kit.show(m.buyerGain)} (${Kit.percent(m.buyerShare)} of the subsidy)`],
        ['Sellers gain', `${Kit.show(m.sellerGain)} (${Kit.percent(m.sellerShare)} of the subsidy)`],
        ['DWL', Kit.show(m.dwl)],
      ];
    },

    tests: [
      {
        // 14 - 0.08Q = -4, so Q = 225, buyers 5, sellers 9
        name: 'hand-worked subsidy with every area',
        check(m, t) {
          t.near(m.q, 225, 'quantity');
          t.near(m.buyerP, 5, 'buyer price');
          t.near(m.sellerP, 9, 'seller receives');
          t.near(m.cost, 900, 'cost is 4 x 225');
          t.near(m.dwl, 100, 'DWL is 4 x 50 / 2');
          t.near(m.cs, 1012.5, 'CS');
          t.near(m.ps, 1012.5, 'PS');
          t.near(m.buyerGain, 400, 'buyers gain 2 x (175 + 225) / 2');
          t.near(m.sellerGain, 400, 'sellers gain 2 x (175 + 225) / 2');
          t.near(m.buyerShare, 0.5, 'buyer share');
          t.near(m.sellerShare, 0.5, 'seller share');
        },
      },
      {
        name: 'surplus before equals CS + PS - cost + DWL after',
        check(m, t) { t.near(m.cs + m.ps - m.cost + m.dwl, m.base.total, 'accounting identity'); },
      },
      {
        name: 'the cost rectangle is exactly the two gains plus the deadweight loss',
        check(m, t) {
          t.near(polyArea(m.wedgePoly), m.cost, 'rectangle');
          t.near(m.buyerGain + m.sellerGain + m.dwl, m.cost, 'parts of the rectangle');
          t.near(m.cs - m.base.cs, m.buyerGain, 'change in CS');
          t.near(m.ps - m.base.ps, m.sellerGain, 'change in PS');
        },
      },
      {
        // D = 21 - 0.08Q, S = 0.04Q. 21 - 0.12Q = -6, so Q = 225, buyers 3, sellers 9.
        name: 'steeper demand: buyers gain two thirds',
        v: { demand: lineFromPoints(50, 17, 200, 5), amt: 6 },
        check(m, t) {
          t.near(m.q, 225, 'quantity');
          t.near(m.buyerP, 3, 'buyer price');
          t.near(m.sellerP, 9, 'seller receives');
          t.near(m.buyerShare, 2 / 3, 'buyer share');
          t.near(m.cost, 1350, 'cost');
          t.near(m.dwl, 150, 'DWL');
          t.near(m.buyerGain, 800, 'buyers gain');
          t.near(m.sellerGain, 400, 'sellers gain');
        },
      },
      {
        name: 'a subsidy to buyers lands where the same subsidy to sellers does',
        v: { on: 'buyers', demand: lineFromPoints(50, 17, 200, 5), amt: 6 },
        check(m, t, v) {
          const toSellers = intersect(shiftLine(v.supply, 0, -6), v.demand);
          t.near(toSellers.q, m.q, 'sellers: quantity');
          t.near(toSellers.p, m.buyerP, 'sellers: the new curve meets demand at the buyer price');
          const toBuyers = intersect(v.supply, shiftLine(v.demand, 0, 6));
          t.near(toBuyers.q, m.q, 'buyers: quantity');
          t.near(toBuyers.p, m.sellerP, 'buyers: the new curve meets supply at the seller price');
        },
      },
      {
        name: 'a zero subsidy changes nothing',
        v: { amt: 0 },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.cost, 0, 'cost');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.buyerGain + m.sellerGain, 0, 'gains');
        },
      },
      {
        // Buyers stop at 350 even at a price of zero. Sellers get the 20.
        // CS = 350 x 14 / 2, PS = 350 x 20 - 350 x 14 / 2. DWL: under MC 175 x (7 + 14) / 2 less under MB 175 x 7 / 2.
        name: 'a subsidy that pushes the buyer price to zero stops at the top of demand',
        v: { amt: 20 },
        check(m, t) {
          t.near(m.q, 350, 'quantity');
          t.near(m.buyerP, 0, 'buyer price');
          t.near(m.sellerP, 20, 'seller receives');
          t.near(m.cost, 7000, 'cost');
          t.near(m.cs, 2450, 'CS');
          t.near(m.ps, 4550, 'PS');
          t.near(m.dwl, 1225, 'DWL');
          t.near(m.cs + m.ps - m.cost + m.dwl, m.base.total, 'accounting identity');
        },
      },
      {
        name: 'the areas can show government cost',
        v: { areas: 'cost' },
        check(m, t) { t.near(m.cost, 900, 'cost'); },
      },
      {
        name: 'the areas can show CS and PS after',
        v: { areas: 'surplus', on: 'compare' },
        check(m, t) { t.near(m.cs, 1012.5, 'CS'); },
      },
      {
        name: 'vertical demand: quantity holds and buyers get it all',
        v: { demand: verticalLine(100), amt: 2, on: 'buyers' },
        check(m, t) {
          t.near(m.q, 100, 'quantity');
          t.near(m.buyerP, 2, 'buyer price');
          t.near(m.sellerP, 4, 'seller receives');
          t.near(m.buyerShare, 1, 'buyer share');
          t.near(m.cost, 200, 'cost');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.buyerGain, 200, 'buyers gain');
          t.near(m.sellerGain, 0, 'sellers gain');
        },
      },
      {
        name: 'horizontal demand: sellers get it all',
        v: { demand: lineFromPoints(0, 7, 300, 7), amt: 2 },
        check(m, t) {
          t.near(m.q, 225, 'quantity');
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 9, 'seller receives');
          t.near(m.sellerShare, 1, 'seller share');
          t.near(m.cost, 450, 'cost');
          t.near(m.dwl, 50, 'DWL');
          t.near(m.sellerGain, 400, 'sellers gain');
          t.near(m.buyerGain, 0, 'buyers gain');
        },
      },
      {
        name: 'vertical supply: quantity holds and sellers get it all',
        v: { supply: verticalLine(175), amt: 2 },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 9, 'seller receives');
          t.near(m.sellerShare, 1, 'seller share');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.sellerGain, 350, 'sellers gain');
        },
      },
      {
        name: 'horizontal supply: buyers get it all',
        v: { supply: lineFromPoints(0, 7, 300, 7), amt: 2, on: 'buyers' },
        check(m, t) {
          t.near(m.q, 225, 'quantity');
          t.near(m.buyerP, 5, 'buyer price');
          t.near(m.sellerP, 7, 'seller receives');
          t.near(m.buyerShare, 1, 'buyer share');
          t.near(m.dwl, 50, 'DWL');
          t.near(m.buyerGain, 400, 'buyers gain');
        },
      },
      {
        // D(0) = 5 is below S(0) = 10, so nothing trades until the subsidy closes the 5 gap.
        name: 'a subsidy can start trade that had no market',
        v: { demand: lineFromPoints(0, 5, 100, 0), supply: lineFromPoints(0, 10, 100, 20), amt: 8 },
        check(m, t) {
          t.ok(m.base.noTrade, 'no trade before');
          t.near(m.q, 20, 'quantity: 5 - 0.05Q + 8 = 10 + 0.1Q');
          t.near(m.buyerP, 4, 'buyer price');
          t.near(m.sellerP, 12, 'seller receives');
          t.ok(m.buyerShare === null, 'no starting price to compare with');
        },
      },
      {
        name: 'two vertical curves have no equilibrium to subsidize',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });

  // ---- Price controls and the minimum wage ----

  // names: what to call the areas and lines, since a labor market has different words for them
  function controlPanel(v, m, names, extra = {}) {
    const { base, price } = m;
    const supply = v.supply, demand = v.demand;
    const keep = [m.qd, m.qs].filter(q => Number.isFinite(q));
    const points = Kit.marketPoints(demand, supply, [[0, price], ...keep.map(q => [q, price])]);
    return {
      ...extra,
      points,
      draw(svg, cfg) {
        const areas = layer(svg, 3);
        Kit.fillCS(areas, m.csShownPoly, m.q, m.csShownFloor, cfg, names.cs);
        Kit.fill(areas, m.psShownPoly, cfg, 'ps', names.ps);
        Kit.fill(areas, m.transferPoly, cfg, 'neutral', m.kind === 'floor' ? names.toSellers : names.toBuyers);
        Kit.fill(layer(svg, 4), m.dwlPoly, cfg, 'dwl', 'DWL');

        const market = layer(svg, 1);
        Kit.curve(market, supply, cfg, C.supply, names.supply || v.s0Label);
        Kit.curve(market, demand, cfg, C.demand, names.demand || v.d0Label);
        if (!base.noTrade) markPoint(market, base.q, base.p, cfg, { label: names.eq || v.eqLabel, qLabel: names.q || 'Q*', pLabel: names.p || 'P*' });

        drawHLine(market, price, cfg, C.policy, '', true);
        if (Math.abs(price - base.p) > 1e-9) Kit.axisPrice(market, price, names.pControl, cfg, C.policy);
        // A floor's bracket sits above its line and a ceiling's below, with the name on the other
        // side. A line too close to the quantity axis has no below, so everything goes above.
        const y = plotY(price, cfg);
        const bottom = H - PAD.bottom - 6;
        const above = m.kind === 'floor' || y + 34 >= bottom;
        // The name sits at the right end, unless a curve crosses the line there
        const crossing = Math.max(...keep.map(q => plotX(q, cfg)), PAD.left);
        const onLeft = W - PAD.right - crossing < 130;
        const lineText = { 'font-size': 11, 'font-weight': 'bold', fill: C.policy, 'text-anchor': onLeft ? 'start' : 'end' };
        const nameX = onLeft ? PAD.left + 21 : W - PAD.right - 3;
        const nameBelow = above && y + 18 < bottom;
        textBg(market, nameX, y + (nameBelow ? 18 : -8), names.control, lineText);

        const trade = layer(svg, 2);
        if (!m.binding) {
          textBg(trade, nameX, y + (nameBelow ? -8 : 18), 'Non-binding', lineText);
          return;
        }
        [[m.qd, names.qd], [m.qs, names.qs]].forEach(([q, qLabel]) => {
          if (Number.isFinite(q) && q > 0) markPoint(trade, q, price, cfg, { qLabel: Math.abs(q - base.q) > 1e-9 ? qLabel : '', color: C.policy });
        });
        // The quantity traded ends on the other curve at the price there
        const other = m.kind === 'floor' ? Kit.mc(supply, m.q) : Kit.mb(demand, m.q);
        if (m.q > 0 && Number.isFinite(other)) markPoint(trade, m.q, other, cfg, {});
        if (names.showBracket) {
          Kit.span(trade, Math.min(m.qd, m.qs), Math.max(m.qd, m.qs), y + (above ? -16 : 16), cfg, Kit.units(cfg, names.excess, m.excess, names.unit), C.policy, above);
        }
        if (m.q === 0) Kit.note(trade, 'Nothing trades at this price', C.policy);
      },
    };
  }

  function controlSummary(m, v, names) {
    if (m.none) return [['Equilibrium', 'none']];
    const { q = 'Q', p = 'P' } = names;
    const rows = [
      ['Before', `${q} = ${fmtNum(m.base.q)}, ${p} = ${v.pricePrefix}${fmtNum(m.base.p)}`],
      ['After', m.binding ? `${q} = ${fmtNum(m.q)}, ${p} = ${v.pricePrefix}${fmtNum(m.price)}` : 'non-binding, no change'],
      [names.cs, Kit.show(m.cs)],
      [names.ps, Kit.show(m.ps)],
      ['DWL', Kit.show(m.dwl)],
    ];
    if (m.binding) {
      rows.push([names.excess, Number.isFinite(m.excess) ? fmtNum(m.excess) : 'no limit']);
      rows.push([m.kind === 'floor' ? names.toSellers : names.toBuyers, Kit.show(m.transfer)]);
    }
    return rows;
  }

  GraphTypes.register({
    id: 'price-control-welfare',
    label: 'Price Controls',
    group: 'Ch 6 Price Controls',
    replaces: 'price-control',
    usesSD: true,
    steps: ['Market and control price', 'Quantity traded', 'Surplus and transfer', 'Deadweight loss'],
    fields: [
      { id: 'kind', label: 'Type', type: 'select', options: [['floor', 'Price Floor'], ['ceiling', 'Price Ceiling']] },
      { id: 'price', label: 'Control Price', type: 'number', value: 9, step: 0.5, min: 0 },
      { id: 'showBracket', label: 'Show shortage/surplus bracket', type: 'checkbox', value: true },
    ],
    presets: [
      { label: 'Binding floor', values: { ...DEFAULT_SD, kind: 'floor', price: 9 } },
      { label: 'Binding ceiling', values: { ...DEFAULT_SD, kind: 'ceiling', price: 5 } },
      { label: 'Non-binding floor', values: { ...DEFAULT_SD, kind: 'floor', price: 5 } },
      { label: 'Non-binding ceiling', values: { ...DEFAULT_SD, kind: 'ceiling', price: 9 } },
    ],

    compute(v) {
      return Kit.priceControl(v.demand, v.supply, v.kind, v.price) || { none: true };
    },

    panels(v, m) {
      if (m.none) return [noMarketPanel(v)];
      const name = m.kind === 'floor' ? 'Price Floor' : 'Price Ceiling';
      return [controlPanel(v, m, {
        cs: 'CS', ps: 'PS', toSellers: 'Transfer to sellers', toBuyers: 'Transfer to buyers',
        control: name, pControl: m.kind === 'floor' ? 'Pf' : 'Pc', qd: 'Qd', qs: 'Qs',
        excess: m.kind === 'floor' ? 'Surplus' : 'Shortage', showBracket: v.showBracket,
      })];
    },

    summary(m, v) {
      return controlSummary(m, v, {
        cs: 'CS', ps: 'PS', toSellers: 'Transfer to sellers', toBuyers: 'Transfer to buyers',
        excess: m.kind === 'floor' ? 'Excess supply' : 'Shortage',
      });
    },

    tests: [
      {
        // At 9: Qd = 125, Qs = 225. The 125 that trade cost sellers up to S(125) = 5.
        name: 'binding floor with every area',
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.near(m.qd, 125, 'Qd');
          t.near(m.qs, 225, 'Qs');
          t.near(m.excess, 100, 'excess supply');
          t.near(m.q, 125, 'quantity');
          t.near(m.cs, 312.5, 'CS is 125 x 5 / 2');
          t.near(m.ps, 812.5, 'PS is 125 x 9 - 125 x 5 / 2');
          t.near(m.dwl, 100, 'DWL is 4 x 50 / 2');
          t.near(m.transfer, 250, 'transfer is 2 x 125');
          t.near(m.cs + m.ps + m.dwl, m.base.total, 'accounting identity');
        },
      },
      {
        // At 5: Qs = 125, Qd = 225. The 125 that trade are worth down to D(125) = 9.
        name: 'binding ceiling with every area',
        v: { kind: 'ceiling', price: 5 },
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.near(m.qs, 125, 'Qs');
          t.near(m.qd, 225, 'Qd');
          t.near(m.excess, 100, 'shortage');
          t.near(m.q, 125, 'quantity');
          t.near(m.cs, 812.5, 'CS');
          t.near(m.ps, 312.5, 'PS');
          t.near(m.dwl, 100, 'DWL');
          t.near(m.transfer, 250, 'transfer');
          t.near(m.cs + m.ps + m.dwl, m.base.total, 'accounting identity');
        },
      },
      {
        name: 'the areas drawn apart add back up to each side',
        check(m, t) {
          t.near(polyArea(m.csShownPoly), m.cs, 'floor: buyers keep CS');
          t.near(polyArea(m.psShownPoly) + m.transfer, m.ps, 'floor: sellers keep their part and gain the strip');
          const c = Kit.priceControl(lineFromPoints(50, 12, 300, 2), lineFromPoints(50, 2, 300, 12), 'ceiling', 5);
          t.near(polyArea(c.csShownPoly) + c.transfer, c.cs, 'ceiling: buyers keep their part and gain the strip');
          t.near(polyArea(c.psShownPoly), c.ps, 'ceiling: sellers keep PS');
        },
      },
      {
        name: 'a floor below equilibrium is non-binding',
        v: { kind: 'floor', price: 5 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.q, 175, 'quantity');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.transfer, 0, 'transfer');
          t.near(m.cs, 612.5, 'CS');
          t.near(m.ps, 612.5, 'PS');
        },
      },
      {
        name: 'a ceiling above equilibrium is non-binding',
        v: { kind: 'ceiling', price: 9 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.q, 175, 'quantity');
          t.near(m.dwl, 0, 'DWL');
        },
      },
      {
        name: 'a control exactly at equilibrium is non-binding',
        v: { kind: 'floor', price: 7 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.dwl, 0, 'DWL');
        },
      },
      {
        name: 'a floor above the top of demand ends trade',
        v: { kind: 'floor', price: 15 },
        check(m, t) {
          t.near(m.q, 0, 'quantity');
          t.near(m.qd, 0, 'Qd');
          t.near(m.excess, 375, 'excess supply');
          t.near(m.dwl, 1225, 'all surplus is lost');
          t.near(m.cs + m.ps, 0, 'none is left');
        },
      },
      {
        // S = 2 + 0.04Q, D = 14 - 0.04Q: Q* = 150, P* = 8, each side 450
        name: 'a ceiling below the bottom of supply ends trade',
        v: { kind: 'ceiling', price: 1, supply: lineFromPoints(0, 2, 100, 6), demand: lineFromPoints(0, 14, 100, 10) },
        check(m, t) {
          t.near(m.base.q, 150, 'equilibrium quantity');
          t.near(m.q, 0, 'quantity');
          t.near(m.dwl, 900, 'all surplus is lost');
        },
      },
      {
        // S = 0.04(Q - 100), P* = 5, Q* = 225. At 2: Qs = 150, Qd = 300, D(150) = 8.
        // PS = 2(100 + 150)/2. CS = 150 x (12 + 6) / 2. DWL = 75 x 6 / 2.
        name: 'supply starting on the quantity axis: producer surplus is a trapezoid',
        v: { kind: 'ceiling', price: 2, supply: lineFromPoints(100, 0, 300, 8) },
        check(m, t) {
          t.near(m.q, 150, 'quantity');
          t.near(m.excess, 150, 'shortage');
          t.near(m.ps, 250, 'PS');
          t.near(m.cs, 1350, 'CS');
          t.near(m.dwl, 225, 'DWL');
          t.near(m.cs + m.ps + m.dwl, 1825, 'accounting identity');
        },
      },
      {
        // At zero sellers still offer 100. CS = 100 x (14 + 10) / 2, DWL = 125 x 10 / 2.
        name: 'a ceiling of zero with supply on the quantity axis still trades',
        v: { kind: 'ceiling', price: 0, supply: lineFromPoints(100, 0, 300, 8) },
        check(m, t) {
          t.near(m.q, 100, 'quantity');
          t.near(m.ps, 0, 'PS');
          t.near(m.cs, 1200, 'CS');
          t.near(m.dwl, 625, 'DWL');
        },
      },
      {
        name: 'vertical supply and a ceiling: a pure transfer, with a shortage but no DWL',
        v: { kind: 'ceiling', price: 5, supply: verticalLine(175) },
        check(m, t) {
          t.near(m.q, 175, 'quantity');
          t.near(m.excess, 50, 'shortage');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.transfer, 350, 'transfer');
          t.near(m.cs, 962.5, 'CS');
          t.near(m.ps, 875, 'PS');
        },
      },
      {
        name: 'vertical demand and a floor: a pure transfer, with no DWL',
        v: { kind: 'floor', price: 6, demand: verticalLine(100) },
        check(m, t) {
          t.near(m.base.p, 4, 'equilibrium price');
          t.near(m.q, 100, 'quantity');
          t.near(m.excess, 50, 'excess supply');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.transfer, 200, 'transfer');
          t.near(m.ps, 400, 'PS');
        },
      },
      {
        name: 'vertical demand and a ceiling: buyers would pay anything for the missing units',
        v: { kind: 'ceiling', price: 2, demand: verticalLine(100) },
        check(m, t) {
          t.near(m.q, 50, 'quantity');
          t.near(m.excess, 50, 'shortage');
          t.ok(m.dwl === Infinity, 'DWL has no upper limit');
        },
      },
      {
        name: 'horizontal demand and a ceiling: the shortage has no limit',
        v: { kind: 'ceiling', price: 5, demand: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 125, 'quantity');
          t.ok(m.excess === Infinity, 'shortage');
          t.near(m.cs, 250, 'CS');
          t.near(m.ps, 312.5, 'PS');
          t.near(m.dwl, 50, 'DWL');
          t.near(m.cs + m.ps + m.dwl, 612.5, 'accounting identity');
        },
      },
      {
        name: 'horizontal demand and a floor: no buyers are left',
        v: { kind: 'floor', price: 9, demand: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 0, 'quantity');
          t.near(m.dwl, 612.5, 'all surplus is lost');
        },
      },
      {
        name: 'horizontal supply and a floor: the excess supply has no limit',
        v: { kind: 'floor', price: 9, supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 125, 'quantity');
          t.ok(m.excess === Infinity, 'excess supply');
          t.near(m.cs, 312.5, 'CS');
          t.near(m.ps, 250, 'PS');
          t.near(m.dwl, 50, 'DWL');
        },
      },
      {
        name: 'horizontal supply and a ceiling: no sellers are left',
        v: { kind: 'ceiling', price: 5, supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.q, 0, 'quantity');
          t.near(m.excess, 225, 'shortage');
          t.near(m.dwl, 612.5, 'all surplus is lost');
        },
      },
      {
        name: 'two vertical curves have no equilibrium to control',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });

  // ---- Quantity regulation: quota and mandate ----

  GraphTypes.register({
    id: 'quantity-regulation',
    label: 'Quota or Mandate',
    group: 'Ch 6 Quantity Regulation',
    replaces: 'quota',
    usesSD: true,
    steps: ['Market and policy line', 'Buyer and seller prices', 'Surplus', 'Deadweight loss'],
    fields: [
      { id: 'kind', label: 'Policy', type: 'select', options: [['quota', 'Quota (a most you can trade)'], ['mandate', 'Mandate (a least you must trade)']] },
      { id: 'quotaQty', label: 'Quota quantity', type: 'number', value: 125, min: 0 },
      { id: 'mandateQty', label: 'Mandate quantity', type: 'number', value: 225, min: 0 },
      { id: 'lineLabel', label: 'Line label (blank uses the policy name)', type: 'text', value: '' },
    ],
    presets: [
      { label: 'Binding quota', values: { ...DEFAULT_SD, kind: 'quota', quotaQty: 125 } },
      { label: 'Binding mandate', values: { ...DEFAULT_SD, kind: 'mandate', mandateQty: 225 } },
      { label: 'Non-binding quota', values: { ...DEFAULT_SD, kind: 'quota', quotaQty: 250 } },
      { label: 'Non-binding mandate', values: { ...DEFAULT_SD, kind: 'mandate', mandateQty: 100 } },
    ],

    compute(v) {
      const d = v.demand, s = v.supply;
      const base = Kit.market(d, s);
      if (!base) return { none: true };
      const kind = v.kind;
      const qty = Math.max(0, kind === 'quota' ? v.quotaQty : v.mandateQty);
      // Sellers on a vertical supply curve have no way to reach a mandate past it
      const possible = !(kind === 'mandate' && s.vertical && qty > s.q);
      const binding = possible && (kind === 'quota' ? qty < base.q - 1e-9 : qty > base.q + 1e-9);
      if (!binding) {
        const same = Kit.outcome(d, s, base, base.q, base.p, base.p);
        return { base, kind, qty, binding, possible, ...same, wedgePrice: 0, cost: 0, rent: 0 };
      }
      const a = Kit.outcome(d, s, base, qty, Kit.mb(d, qty), Kit.mc(s, qty));
      const wedgePrice = Math.abs(a.buyerP - a.sellerP);
      return {
        base, kind, qty, binding, possible, ...a, wedgePrice,
        rent: kind === 'quota' ? a.wedge : 0,
        cost: kind === 'mandate' ? -a.wedge : 0,
        ...(kind === 'mandate' ? Kit.gains(d, s, base, a) : {}),
      };
    },

    panels(v, m) {
      if (m.none) return [noMarketPanel(v)];
      const lineName = v.lineLabel || (m.kind === 'quota' ? 'Quota' : 'Mandate');
      return [{
        points: Kit.marketPoints(v.demand, v.supply, [[m.qty * 1.1, 0], [m.q, m.buyerP], [m.q, m.sellerP]]),
        draw(svg, cfg) {
          const areas = layer(svg, 3);
          if (m.binding && m.kind === 'mandate') {
            Kit.fill(areas, m.buyerGainPoly, cfg, 'cs', 'Buyers gain');
            Kit.fill(areas, m.sellerGainPoly, cfg, 'ps', 'Sellers gain');
            Kit.outline(areas, m.wedgePoly, cfg, C.policy);
          } else {
            Kit.fillCS(areas, m.csPoly, m.q, Math.min(m.buyerP, cfg.priceMax), cfg, 'CS');
            Kit.fill(areas, m.psPoly, cfg, 'ps', 'PS');
            // The label moves toward the axis to clear the wedge's label, and drops out if it still can't
            if (m.binding) Kit.fill(areas, m.wedgePoly, cfg, 'revenue', plotX(m.q, cfg) - PAD.left < 170 ? '' : 'Quota rent', -20);
          }
          Kit.fill(layer(svg, 4), m.dwlPoly, cfg, 'dwl', 'DWL');
          const market = layer(svg, 1);
          drawMarket(market, v, m.base, cfg);
          drawVLine(market, m.qty, cfg, C.tax, lineName, true);

          const prices = layer(svg, 2);
          const x = plotX(m.qty, cfg);
          if (!m.binding) {
            const text = m.possible ? 'Non-binding' : 'Supply cannot reach this quantity';
            textBg(prices, x + 10, plotY(m.base.p, cfg) - 20, text, { 'font-size': 12, 'font-weight': 'bold', fill: C.tax });
            return;
          }
          // Quota: the deadweight loss is right of the line, so the wedge goes left and the prices
          // right. Mandate: the reverse. A vertical curve would run through the words, so they're
          // left off then, and the axis still gives the prices.
          const right = m.kind === 'mandate';
          const words = !v.supply.vertical && !v.demand.vertical;
          const tag = (p, text, color, dy) => {
            if (words) textBg(prices, x + (right ? -10 : 10), plotY(p, cfg) + dy, Kit.money(cfg, text, p), { 'font-size': 11, 'font-weight': 'bold', fill: color, 'text-anchor': right ? 'end' : 'start' });
          };
          if (Number.isFinite(m.buyerP)) {
            markPoint(prices, m.qty, m.buyerP, cfg, { pLabel: 'Pb', qLabel: 'Q1', color: C.demand });
            tag(m.buyerP, 'Buyer price', C.demand, right ? 16 : -10);
          }
          if (Number.isFinite(m.sellerP)) {
            markPoint(prices, m.qty, m.sellerP, cfg, { pLabel: 'Ps', color: C.supply });
            tag(m.sellerP, 'Seller price', C.supply, right ? -8 : plotY(m.sellerP, cfg) + 18 < H - PAD.bottom - 4 ? 18 : -8);
          }
          if (Number.isFinite(m.buyerP) && Number.isFinite(m.sellerP) && m.qty > 0) {
            const bump = (cfg.qtyMax - cfg.qtyMin) * 0.02;
            drawBracket(prices, m.qty + (right ? bump : -bump), m.buyerP, m.sellerP, Kit.money(cfg, 'Wedge', m.wedgePrice, ':\n'), cfg, '#555', right ? 'right' : 'left');
          }
          if (m.kind === 'mandate') textBg(areas, x - 10, plotY(Math.max(m.buyerP, m.sellerP), cfg) - 22, cfg.symbolic ? 'Cost of wedge' : `Cost of wedge: ${fmtNum(m.cost)}`, { 'font-size': 12, 'font-weight': 'bold', fill: C.policy, 'text-anchor': 'end' });
        },
      }];
    },

    summary(m, v) {
      if (m.none) return [['Equilibrium', 'none']];
      const money = n => (Number.isFinite(n) ? `${v.pricePrefix}${fmtNum(n)}` : 'no upper limit');
      const rows = [
        ['Before', `Q = ${fmtNum(m.base.q)}, P = ${v.pricePrefix}${fmtNum(m.base.p)}`],
        ['After', m.binding ? `Q = ${fmtNum(m.q)}, buyers pay ${money(m.buyerP)}, sellers receive ${money(m.sellerP)}` : 'non-binding, no change'],
        ['Wedge', money(m.wedgePrice)],
        ['CS', Kit.show(m.cs)],
        ['PS', Kit.show(m.ps)],
      ];
      if (m.binding) rows.push(m.kind === 'quota' ? ['Quota rent', Kit.show(m.rent)] : ['Cost of wedge', Kit.show(m.cost)]);
      rows.push(['DWL', Kit.show(m.dwl)]);
      return rows;
    },

    tests: [
      {
        name: 'binding quota with every area',
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.near(m.q, 125, 'quantity');
          t.near(m.buyerP, 9, 'buyer price');
          t.near(m.sellerP, 5, 'seller price');
          t.near(m.wedgePrice, 4, 'wedge');
          t.near(m.rent, 500, 'rent');
          t.near(m.cs, 312.5, 'CS');
          t.near(m.ps, 312.5, 'PS');
          t.near(m.dwl, 100, 'DWL');
          t.near(m.cs + m.ps + m.rent + m.dwl, m.base.total, 'accounting identity');
        },
      },
      {
        // At 225, buyers value the last unit at 5 and it costs 9. A $4 wedge must be covered.
        name: 'binding mandate with every area',
        v: { kind: 'mandate' },
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.near(m.q, 225, 'quantity');
          t.near(m.buyerP, 5, 'buyer price');
          t.near(m.sellerP, 9, 'seller price');
          t.near(m.wedgePrice, 4, 'wedge');
          t.near(m.cost, 900, 'cost of wedge');
          t.near(m.cs, 1012.5, 'CS');
          t.near(m.ps, 1012.5, 'PS');
          t.near(m.dwl, 100, 'DWL');
          t.near(m.cs + m.ps - m.cost + m.dwl, m.base.total, 'accounting identity');
          t.near(m.buyerGain + m.sellerGain + m.dwl, m.cost, 'the wedge rectangle splits exactly');
        },
      },
      {
        name: 'a quota above equilibrium is non-binding',
        v: { quotaQty: 250 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.q, 175, 'quantity');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.wedgePrice, 0, 'no wedge');
          t.near(m.rent, 0, 'no rent');
        },
      },
      {
        name: 'a mandate below equilibrium is non-binding',
        v: { kind: 'mandate', mandateQty: 100 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.q, 175, 'quantity');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.cost, 0, 'no cost');
        },
      },
      {
        name: 'a quota exactly at equilibrium is non-binding',
        v: { quotaQty: 175 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.dwl, 0, 'DWL');
        },
      },
      {
        name: 'a quota of zero loses all the surplus',
        v: { quotaQty: 0 },
        check(m, t) {
          t.near(m.q, 0, 'quantity');
          t.near(m.rent, 0, 'rent');
          t.near(m.dwl, 1225, 'DWL');
          t.near(m.cs + m.ps, 0, 'none is left');
        },
      },
      {
        // MB is zero past 350. Under MC to 400, past 175: 225 x (7 + 16)/2. Under MB: 175 x 7/2.
        name: 'a mandate past the top of demand: buyers pay nothing and the loss has a bent edge',
        v: { kind: 'mandate', mandateQty: 400 },
        check(m, t) {
          t.near(m.buyerP, 0, 'buyer price');
          t.near(m.sellerP, 16, 'seller price');
          t.near(m.cost, 6400, 'cost of wedge');
          t.near(m.cs, 2450, 'CS');
          t.near(m.ps, 3200, 'PS');
          t.near(m.dwl, 1975, 'DWL');
          t.near(m.cs + m.ps - m.cost + m.dwl, 1225, 'accounting identity');
        },
      },
      {
        // Sellers give up nothing for the first 100 units, so at 50 they will take zero.
        name: 'a quota on the flat part of supply: DWL is a trapezoid',
        v: { supply: lineFromPoints(100, 0, 300, 8), quotaQty: 50 },
        check(m, t) {
          t.near(m.buyerP, 12, 'buyer price');
          t.near(m.sellerP, 0, 'seller price');
          t.near(m.rent, 600, 'rent');
          t.near(m.cs, 50, 'CS');
          t.near(m.ps, 0, 'PS');
          t.near(m.dwl, 1175, 'DWL');
          t.near(m.cs + m.ps + m.rent + m.dwl, 1825, 'accounting identity');
        },
      },
      {
        name: 'vertical demand and a quota: the buyer price has no upper limit',
        v: { demand: verticalLine(100), quotaQty: 50 },
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.ok(m.buyerP === Infinity, 'buyer price');
          t.near(m.sellerP, 2, 'seller price');
          t.ok(m.dwl === Infinity, 'DWL');
        },
      },
      {
        // Past the vertical demand curve buyers want nothing, so all of MC from 100 to 150 is lost
        name: 'vertical demand and a mandate: buyers pay nothing for the extra units',
        v: { demand: verticalLine(100), kind: 'mandate', mandateQty: 150 },
        check(m, t) {
          t.near(m.buyerP, 0, 'buyer price');
          t.near(m.sellerP, 6, 'seller price');
          t.near(m.cost, 900, 'cost of wedge');
          t.near(m.ps, 450, 'PS');
          t.near(m.dwl, 250, 'DWL is 50 x (4 + 6) / 2');
        },
      },
      {
        name: 'vertical supply and a quota: all the value of the missing units is lost',
        v: { supply: verticalLine(175), quotaQty: 125 },
        check(m, t) {
          t.near(m.buyerP, 9, 'buyer price');
          t.near(m.sellerP, 0, 'seller price');
          t.near(m.rent, 1125, 'rent');
          t.near(m.cs, 312.5, 'CS');
          t.near(m.ps, 0, 'PS');
          t.near(m.dwl, 400, 'DWL is 50 x (9 + 7) / 2');
          t.near(m.cs + m.ps + m.rent + m.dwl, 1837.5, 'accounting identity');
        },
      },
      {
        name: 'vertical supply and a mandate past it: sellers cannot reach it, so nothing changes',
        v: { supply: verticalLine(175), kind: 'mandate', mandateQty: 200 },
        check(m, t) {
          t.ok(!m.possible, 'impossible');
          t.ok(!m.binding, 'not binding');
          t.near(m.q, 175, 'quantity');
          t.near(m.dwl, 0, 'DWL');
        },
      },
      {
        name: 'horizontal demand and a quota',
        v: { demand: lineFromPoints(0, 7, 300, 7), quotaQty: 125 },
        check(m, t) {
          t.near(m.buyerP, 7, 'buyer price');
          t.near(m.sellerP, 5, 'seller price');
          t.near(m.rent, 250, 'rent');
          t.near(m.dwl, 50, 'DWL');
        },
      },
      {
        name: 'horizontal supply and a quota',
        v: { supply: lineFromPoints(0, 7, 300, 7), quotaQty: 125 },
        check(m, t) {
          t.near(m.buyerP, 9, 'buyer price');
          t.near(m.sellerP, 7, 'seller price');
          t.near(m.rent, 250, 'rent');
          t.near(m.dwl, 50, 'DWL');
        },
      },
      {
        name: 'horizontal supply and a mandate: buyers get all the gain',
        v: { supply: lineFromPoints(0, 7, 300, 7), kind: 'mandate', mandateQty: 225 },
        check(m, t) {
          t.near(m.buyerP, 5, 'buyer price');
          t.near(m.sellerP, 7, 'seller price');
          t.near(m.cost, 450, 'cost of wedge');
          t.near(m.dwl, 50, 'DWL');
          t.near(m.buyerGain, 400, 'buyers gain');
          t.near(m.sellerGain, 0, 'sellers gain');
        },
      },
      {
        name: 'a custom line label does not change the economics',
        v: { lineLabel: 'Catch limit' },
        check(m, t) { t.near(m.q, 125, 'quantity'); },
      },
      {
        name: 'two vertical curves have no equilibrium to regulate',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });

  // Minimum wage: a price floor in a labor market

  const LABOR_NAMES = {
    cs: 'Employer surplus', ps: 'Worker surplus', toSellers: 'Transfer to workers', toBuyers: 'Transfer to employers',
    excess: 'Unemployment',
  };

  GraphTypes.register({
    id: 'minimum-wage',
    label: 'Minimum Wage',
    group: 'Ch 6 Price Controls',
    usesSD: true,
    usesLabels: false,
    steps: ['Labor market and minimum wage', 'Employment and unemployment', 'Surplus and transfer', 'Deadweight loss'],
    fields: [
      { id: 'wage', label: 'Minimum wage', type: 'number', value: 9, step: 0.5, min: 0 },
      { id: 'showBracket', label: 'Show unemployment bracket', type: 'checkbox', value: true },
    ],
    presets: [
      { label: 'Binding', values: { ...DEFAULT_SD, wage: 9 } },
      { label: 'Non-binding', values: { ...DEFAULT_SD, wage: 5 } },
    ],

    compute(v) {
      const m = Kit.priceControl(v.demand, v.supply, 'floor', v.wage);
      return m ? { ...m, employment: m.q, unemployment: m.excess } : { none: true };
    },

    panels(v, m) {
      const axes = { x: 'Quantity of labor', y: 'Wage' };
      if (m.none) return [{ ...noMarketPanel(v), ...axes }];
      return [controlPanel(v, m, {
        ...LABOR_NAMES,
        supply: 'Labor supply', demand: 'Labor demand', control: 'Minimum wage',
        q: 'L*', p: 'W*', eq: v.eqLabel, pControl: 'Wm', qd: 'Ld', qs: 'Ls',
        unit: 'workers', showBracket: v.showBracket,
      }, axes)];
    },

    summary(m, v) {
      return controlSummary(m, v, { ...LABOR_NAMES, q: 'L', p: 'W' });
    },

    tests: [
      {
        // Labor demand 14 - 0.04L, labor supply 0.04L: L* = 175, W* = 7. At 9: Ld = 125, Ls = 225.
        name: 'binding minimum wage with every area',
        check(m, t) {
          t.ok(m.binding, 'binding');
          t.near(m.base.q, 175, 'employment before');
          t.near(m.base.p, 7, 'wage before');
          t.near(m.employment, 125, 'employment');
          t.near(m.qs, 225, 'workers who want a job');
          t.near(m.unemployment, 100, 'unemployment');
          t.near(m.dwl, 100, 'DWL is 4 x 50 / 2');
          t.near(m.ps, 812.5, 'worker surplus');
          t.near(m.cs, 312.5, 'employer surplus');
          t.near(m.transfer, 250, 'transfer to workers');
          t.near(m.cs + m.ps + m.dwl, m.base.total, 'accounting identity');
        },
      },
      {
        name: 'a minimum wage below the market wage is non-binding',
        v: { wage: 5 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.employment, 175, 'employment');
          t.near(m.unemployment, 0, 'unemployment');
          t.near(m.dwl, 0, 'DWL');
        },
      },
      {
        name: 'a minimum wage of zero is non-binding',
        v: { wage: 0 },
        check(m, t) {
          t.ok(!m.binding, 'non-binding');
          t.near(m.dwl, 0, 'DWL');
        },
      },
      {
        name: 'a minimum wage above what any employer would pay ends employment',
        v: { wage: 15 },
        check(m, t) {
          t.near(m.employment, 0, 'employment');
          t.near(m.unemployment, 375, 'everyone who wants a job has none');
          t.near(m.dwl, 1225, 'all surplus is lost');
        },
      },
      {
        // Labor supply starts at 100 workers at a zero wage. L* = 225, W* = 5. At 7: Ld = 175, Ls = 275.
        // Worker surplus: 7 x 175 less the 75 x 3 / 2 under labor supply.
        name: 'labor supply starting on the quantity axis: worker surplus is not a triangle',
        v: { supply: lineFromPoints(100, 0, 300, 8), wage: 7 },
        check(m, t) {
          t.near(m.employment, 175, 'employment');
          t.near(m.unemployment, 100, 'unemployment');
          t.near(m.ps, 1112.5, 'worker surplus');
          t.near(m.cs, 612.5, 'employer surplus');
          t.near(m.dwl, 100, 'DWL');
          t.near(m.cs + m.ps + m.dwl, 1825, 'accounting identity');
        },
      },
      {
        name: 'a fixed number of workers still loses jobs and surplus',
        v: { supply: verticalLine(175) },
        check(m, t) {
          t.near(m.employment, 125, 'employment');
          t.near(m.unemployment, 50, 'unemployment');
          t.near(m.ps, 1125, 'worker surplus');
          t.near(m.cs, 312.5, 'employer surplus');
          t.near(m.dwl, 400, 'DWL');
          t.near(m.cs + m.ps + m.dwl, 1837.5, 'accounting identity');
        },
      },
      {
        name: 'vertical labor demand: no jobs lost, a pure transfer to workers',
        v: { demand: verticalLine(100), wage: 6 },
        check(m, t) {
          t.near(m.base.p, 4, 'wage before');
          t.near(m.employment, 100, 'employment');
          t.near(m.unemployment, 50, 'unemployment');
          t.near(m.dwl, 0, 'DWL');
          t.near(m.transfer, 200, 'transfer');
        },
      },
      {
        name: 'two vertical curves have no equilibrium wage',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });
})();
