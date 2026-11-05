// Ch 10: externalities and their policy fixes.

(() => {
  const Kit = WelfareKit;

  const KINDS = [
    ['neg-prod', 'Negative, Production-side'],
    ['neg-cons', 'Negative, Consumption-side'],
    ['pos-prod', 'Positive, Production-side'],
    ['pos-cons', 'Positive, Consumption-side'],
  ];

  // The private market, the social curve, and the distance between what they choose. The social
  // optimum solves MB - MC = E for a negative externality and -E for a positive one, wherever the
  // externality falls, so it lands where a corrective tax or subsidy of E would put the market.
  // Returns null when the curves have no equilibrium.
  function solve(d, s, kind, rawAmt) {
    const base = Kit.market(d, s);
    if (!base) return null;
    const amt = Math.max(0, rawAmt);
    const negative = kind.startsWith('neg'), production = kind.endsWith('prod');
    const sign = negative ? 1 : -1;
    const opt = Kit.settle(d, s, sign * amt);
    // MSC = MPC + sign x E, or MSB = MPB - sign x E
    const dpD = production ? 0 : -sign * amt, dpS = production ? sign * amt : 0;
    const social = production ? shiftLine(s, 0, dpS) : shiftLine(d, 0, dpD);
    const lo = Math.min(base.q, opt.q), hi = Math.max(base.q, opt.q);
    const dwlPoly = Kit.gapPoly(d, s, lo, hi, dpD, dpS);
    const dwl = Kit.area(dwlPoly);
    const welfareOpt = Kit.area(Kit.gapPoly(d, s, 0, opt.q, dpD, dpS));
    // The private curve and the social curve at the market quantity, which is where the gap is marked
    const privateAtMarket = production ? Kit.mc(s, base.q) : Kit.mb(d, base.q);
    const socialAtMarket = privateAtMarket + (production ? dpS : dpD);
    const curve = production ? s : d;
    return {
      d, s, kind, amt, negative, production, sign, base, opt, social, dpD, dpS,
      qMarket: base.q, pMarket: base.p,
      qOpt: opt.q, pOpt: production ? opt.buyerP : Kit.mc(s, opt.q),
      dwlPoly, dwl, welfareOpt, welfareMarket: welfareOpt - dwl,
      externalAtMarket: amt * base.q,
      verdict: base.q > opt.q + 1e-9 ? 'Overproduction' : base.q < opt.q - 1e-9 ? 'Underproduction' : '',
      gapShown: !curve.vertical && amt > 0 && base.q > 0,
      privateAtMarket, socialAtMarket,
    };
  }

  function socialLabel(e, short) {
    if (short) return e.production ? 'MSC' : 'MSB';
    return e.production ? 'Marginal\nSocial Cost' : 'Marginal\nSocial Benefit';
  }

  function drawSocial(svg, e, cfg, label) {
    if (e.social.vertical) return;
    if (e.production && e.negative) Kit.drawRaisedSupply(svg, e.s, e.amt, cfg, C.social, label);
    else if (!e.production && e.negative) Kit.drawLoweredDemand(svg, e.d, -e.amt, cfg, C.social, label);
    else Kit.curve(svg, e.social, cfg, C.social, label);
  }

  function drawPrivate(svg, e, v, cfg, short) {
    const supplyLabel = short ? (e.production ? 'MPC = S' : 'MPC = MSC = S')
      : e.production ? 'Marginal Private\nCost (Supply)' : `${v.s0Label || 'Supply'}\n(MPC = MSC)`;
    const demandLabel = short ? (e.production ? 'MPB = MSB = D' : 'MPB = D')
      : e.production ? `${v.d0Label || 'Demand'}\n(MPB = MSB)` : 'Marginal Private\nBenefit (Demand)';
    Kit.curve(svg, e.s, cfg, C.supply, supplyLabel);
    // MSB runs above demand when the benefit is positive, so demand's label goes low on the curve
    if (!e.production && !e.negative && !e.d.vertical) Kit.drawLoweredDemand(svg, e.d, 0, cfg, C.demand, demandLabel, true);
    else Kit.curve(svg, e.d, cfg, C.demand, demandLabel);
  }

  // A dot's name goes on the far side from the deadweight loss. For a negative externality the
  // loss sits left of the market point and right of the efficient point; for a positive one, the reverse.
  function dotName(svg, q, p, cfg, text, color, onLeft) {
    textBg(svg, plotX(q, cfg) + (onLeft ? -8 : 8), plotY(p, cfg) - 12, text, { 'font-size': 15, 'font-weight': 'bold', fill: color, 'text-anchor': onLeft ? 'end' : 'start' });
  }

  function marketDot(svg, e, cfg) {
    if (e.base.noTrade) return;
    markPoint(svg, e.qMarket, e.pMarket, cfg, { qLabel: 'Qm', pLabel: 'Pm', color: C.supply });
    dotName(svg, e.qMarket, e.pMarket, cfg, 'Market', C.supply, !e.negative);
  }

  const gapName = (e, cfg) => {
    const name = e.negative ? 'MEC' : 'MEB';
    return cfg.symbolic ? name : `${name}: ${cfg.pricePrefix}${fmtNum(e.amt)}`;
  };

  function externalityPoints(e) {
    return Kit.marketPoints(e.d, e.s, [
      [0, e.production ? Kit.mc(e.s, 0) + e.dpS : Kit.mb(e.d, 0) + e.dpD],
      [e.qOpt, e.pOpt],
      [e.qMarket, e.socialAtMarket],
      [Math.max(e.qOpt, e.qMarket) * 1.1, 0],
    ]);
  }

  // The lowest height where a bracket from lo to hi and its label would cross no curve
  function clearHeight(e, lo, hi, text, cfg) {
    const x1 = plotX(lo, cfg), x2 = plotX(hi, cfg);
    const half = Math.max(text.length * 3.8, (x2 - x1) / 2);
    const q1 = unplotX((x1 + x2) / 2 - half, cfg), q2 = unplotX((x1 + x2) / 2 + half, cfg);
    const curves = [e.s, e.d, e.social].filter(line => !line.vertical);
    const low = H - PAD.bottom - 14;
    for (let y = low; y > PAD.top + 30; y -= 14) {
      const top = unplotY(y - 24, cfg), bottom = unplotY(y + 8, cfg);
      const blocked = curves.some(line => {
        const a = line.evalAt(q1), b = line.evalAt(q2);
        return Math.max(a, b) >= bottom && Math.min(a, b) <= top;
      });
      if (!blocked) return y;
    }
    return low;
  }

  // The whole externality picture, used by the single graph and each panel of the four
  function drawExternality(svg, cfg, e, v, { short = false, showDWL = true, showLabels = true } = {}) {
    if (showDWL) Kit.fill(layer(svg, 4), e.dwlPoly, cfg, 'dwl', 'DWL');
    const market = layer(svg, 1);
    drawPrivate(market, e, v, cfg, short);
    marketDot(market, e, cfg);
    if (!(e.amt > 0)) return;

    const socialStep = layer(svg, 2);
    drawSocial(socialStep, e, cfg, showLabels ? socialLabel(e, short) : '');
    if (e.gapShown) {
      // The label goes on the far side from the deadweight loss
      const side = e.negative ? 'right' : 'left';
      Kit.gapMark(socialStep, e.qMarket, e.privateAtMarket, Math.max(0, e.socialAtMarket), gapName(e, cfg), cfg, C.social, side, 'both');
    }

    const best = layer(svg, 3);
    if (e.opt.noTrade) Kit.note(best, 'The socially best quantity is zero', C.social);
    else {
      markPoint(best, e.qOpt, e.pOpt, cfg, { qLabel: 'Q*', pLabel: 'P*', color: C.social });
      dotName(best, e.qOpt, e.pOpt, cfg, 'Efficient', C.social, e.negative);
    }

    if (e.verdict) {
      const lo = Math.min(e.qOpt, e.qMarket), hi = Math.max(e.qOpt, e.qMarket);
      const text = Kit.units(cfg, e.verdict, hi - lo);
      Kit.span(layer(svg, 4), lo, hi, clearHeight(e, lo, hi, text, cfg), cfg, text, C.policy, true);
    }
  }

  const noMarketPanel = v => ({
    points: Kit.marketPoints(v.demand, v.supply),
    draw(svg, cfg) {
      Kit.curve(svg, v.supply, cfg, C.supply, 'MPC');
      Kit.curve(svg, v.demand, cfg, C.demand, 'MPB');
      Kit.note(svg, 'These curves have no single equilibrium', C.policy);
    },
  });

  // ---- One externality ----

  GraphTypes.register({
    id: 'externality-welfare',
    label: 'Externalities',
    group: 'Ch 10 Externalities',
    replaces: 'externality',
    usesSD: true,
    steps: ['Private market', 'Social curve', 'Social optimum', 'Deadweight loss'],
    fields: [
      { id: 'kind', label: 'Type', type: 'select', options: KINDS },
      { id: 'amt', label: 'External cost/benefit (per unit, in price units)', type: 'number', value: 4, step: 0.5, min: 0 },
      { id: 'showDWL', label: 'Show deadweight loss region', type: 'checkbox', value: true },
      { id: 'showLabels', label: 'Show MSC/MSB labels', type: 'checkbox', value: true },
    ],
    presets: KINDS.map(([kind, label]) => ({ label, values: { kind } })),

    compute(v) {
      return solve(v.demand, v.supply, v.kind, v.amt) || { none: true };
    },

    panels(v, e) {
      if (e.none) return [noMarketPanel(v)];
      return [{
        points: externalityPoints(e),
        draw(svg, cfg) { drawExternality(svg, cfg, e, v, { showDWL: v.showDWL, showLabels: v.showLabels }); },
      }];
    },

    summary(e, v) {
      if (e.none) return [['Equilibrium', 'none']];
      return [
        ['Market', `Q = ${fmtNum(e.qMarket)}, P = ${v.pricePrefix}${fmtNum(e.pMarket)}`],
        ['Socially optimal', `Q = ${fmtNum(e.qOpt)}, P = ${v.pricePrefix}${fmtNum(e.pOpt)}`],
        ...(e.verdict ? [[e.verdict, fmtNum(Math.abs(e.qMarket - e.qOpt))]] : []),
        [e.negative ? 'Marginal external cost' : 'Marginal external benefit', `${v.pricePrefix}${fmtNum(e.amt)}`],
        ['DWL', Kit.show(e.dwl)],
      ];
    },

    tests: [
      {
        // MSC = 0.04Q + 4 meets D = 14 - 0.04Q at 125. MSC at the market's 175 is 11.
        name: 'negative production: overproduction, worked by hand',
        check(e, t) {
          t.near(e.qMarket, 175, 'market quantity');
          t.near(e.pMarket, 7, 'market price');
          t.near(e.qOpt, 125, 'socially optimal quantity');
          t.near(e.pOpt, 9, 'price at the optimum');
          t.near(e.socialAtMarket, 11, 'MSC at the market quantity');
          t.near(e.dwl, 100, 'DWL is 50 x 4 / 2');
          t.ok(e.verdict === 'Overproduction', 'label');
        },
      },
      {
        // MSB = 10 - 0.04Q meets S = 0.04Q at 125. MSB at 175 is 3.
        name: 'negative consumption: overproduction, worked by hand',
        v: { kind: 'neg-cons' },
        check(e, t) {
          t.near(e.qOpt, 125, 'socially optimal quantity');
          t.near(e.pOpt, 5, 'price at the optimum');
          t.near(e.socialAtMarket, 3, 'MSB at the market quantity');
          t.near(e.dwl, 100, 'DWL');
          t.ok(e.verdict === 'Overproduction', 'label');
        },
      },
      {
        // MSC = 0.04Q - 4 meets D at 225. MSC at 175 is 3.
        name: 'positive production: underproduction, worked by hand',
        v: { kind: 'pos-prod' },
        check(e, t) {
          t.near(e.qOpt, 225, 'socially optimal quantity');
          t.near(e.pOpt, 5, 'price at the optimum');
          t.near(e.socialAtMarket, 3, 'MSC at the market quantity');
          t.near(e.dwl, 100, 'DWL');
          t.ok(e.verdict === 'Underproduction', 'label');
        },
      },
      {
        // MSB = 18 - 0.04Q meets S at 225. MSB at 175 is 11.
        name: 'positive consumption: underproduction, worked by hand',
        v: { kind: 'pos-cons' },
        check(e, t) {
          t.near(e.qOpt, 225, 'socially optimal quantity');
          t.near(e.pOpt, 9, 'price at the optimum');
          t.near(e.socialAtMarket, 11, 'MSB at the market quantity');
          t.near(e.dwl, 100, 'DWL');
          t.ok(e.verdict === 'Underproduction', 'label');
        },
      },
      {
        // W(125) = 125 x (14 - 4) / 2. Market: private surplus 1225 less external cost 4 x 175.
        name: 'negative externality: welfare at the market is private surplus less the external cost',
        check(e, t) {
          t.near(e.welfareOpt, 625, 'welfare at the optimum');
          t.near(e.base.total - e.externalAtMarket, 525, 'welfare at the market');
          t.near(e.welfareOpt - e.dwl, e.base.total - e.externalAtMarket, 'accounting identity');
        },
      },
      {
        // W(225) = 225 x 18 / 2. Market: private surplus 1225 plus external benefit 4 x 175.
        name: 'positive externality: welfare at the market is private surplus plus the external benefit',
        v: { kind: 'pos-cons' },
        check(e, t) {
          t.near(e.welfareOpt, 2025, 'welfare at the optimum');
          t.near(e.base.total + e.externalAtMarket, 1925, 'welfare at the market');
          t.near(e.welfareOpt - e.dwl, e.base.total + e.externalAtMarket, 'accounting identity');
        },
      },
      {
        name: 'the social optimum sits on the social curve drawn',
        check(e, t, v) {
          const meet = intersect(e.social, v.demand);
          t.near(meet.q, e.qOpt, 'quantity');
          t.near(meet.p, e.pOpt, 'price');
        },
      },
      {
        name: 'a zero externality: social and private agree and there is no deadweight loss',
        v: { amt: 0 },
        check(e, t) {
          t.near(e.qOpt, e.qMarket, 'quantity');
          t.near(e.dwl, 0, 'DWL');
          t.ok(e.verdict === '', 'no label');
        },
      },
      {
        // MSC(0) = 16 is above D(0) = 14, so the optimum is zero. Between the curves from 0 to 175:
        // 175 x (2 + 16) / 2. Check: market welfare is 1225 - 16 x 175 = -1575.
        name: 'an external cost so large the best quantity is zero: DWL is a trapezoid',
        v: { amt: 16 },
        check(e, t) {
          t.ok(e.opt.noTrade, 'no trade at the optimum');
          t.near(e.qOpt, 0, 'socially optimal quantity');
          t.near(e.dwl, 1575, 'DWL');
          t.near(e.welfareOpt, 0, 'welfare at the optimum');
          t.near(e.base.total - e.externalAtMarket, -1575, 'welfare at the market');
          t.near(e.welfareMarket, -1575, 'the areas agree');
        },
      },
      {
        // MC is zero up to 100. Market: Q = 225, P = 5. MSC meets D at 175.
        // W(175) under MB: 2450 - 612.5 = 1837.5. Under MSC: 4 x 175 + 75 x 3 / 2 = 812.5.
        name: 'supply starting on the quantity axis: the areas bend where it does',
        v: { supply: lineFromPoints(100, 0, 300, 8) },
        check(e, t) {
          t.near(e.qMarket, 225, 'market quantity');
          t.near(e.qOpt, 175, 'socially optimal quantity');
          t.near(e.pOpt, 7, 'price at the optimum');
          t.near(e.dwl, 100, 'DWL');
          t.near(e.welfareOpt, 1025, 'welfare at the optimum');
          t.near(e.base.total, 1825, 'private surplus');
          t.near(e.welfareOpt - e.dwl, e.base.total - e.externalAtMarket, 'accounting identity');
        },
      },
      {
        // MSC is flat at 12 up to 100, so D = 12 gives 50. Under MSC from 50 to 225: 2100 + 312.5.
        // Under D: 175 x (12 + 5) / 2 = 1487.5.
        name: 'a large external cost on that flat stretch: the shaded area bends where MSC does',
        v: { supply: lineFromPoints(100, 0, 300, 8), amt: 12 },
        check(e, t) {
          t.near(e.qOpt, 50, 'socially optimal quantity');
          t.near(e.pOpt, 12, 'price at the optimum');
          t.near(e.dwl, 925, 'DWL');
          t.near(e.welfareOpt, 50, 'welfare at the optimum');
          t.near(e.welfareOpt - e.dwl, e.base.total - e.externalAtMarket, 'accounting identity');
        },
      },
      {
        // MSC = 0.04Q - 8 is below zero at the market's 175, so the shaded area meets the axis.
        // MSC meets D at 275. Gap at 175 is 7 - (-1) = 8. 100 x 8 / 2.
        name: 'a positive externality big enough to take MSC below zero',
        v: { kind: 'pos-prod', amt: 8 },
        check(e, t) {
          t.near(e.qOpt, 275, 'socially optimal quantity');
          t.near(e.pOpt, 3, 'price at the optimum');
          t.near(e.socialAtMarket, -1, 'MSC at the market quantity');
          t.near(e.dwl, 400, 'DWL');
        },
      },
      {
        // Buyers stop at 350 even at a price of zero, so the optimum stops there too.
        // Gap between MSB and MC: 27 - 7 at 175, 20 - 14 at 350. 175 x (20 + 6) / 2.
        name: 'a positive externality past the top of demand stops where buyers stop',
        v: { kind: 'pos-cons', amt: 20 },
        check(e, t) {
          t.near(e.qOpt, 350, 'socially optimal quantity');
          t.near(e.pOpt, 14, 'price at the optimum');
          t.near(e.dwl, 2275, 'DWL');
          t.near(e.welfareOpt, 7000, 'welfare at the optimum');
          t.near(e.welfareOpt - e.dwl, e.base.total + e.externalAtMarket, 'accounting identity');
        },
      },
      {
        name: 'vertical supply: quantity cannot change while the price still covers the cost',
        v: { supply: verticalLine(175) },
        check(e, t) {
          t.near(e.qOpt, 175, 'socially optimal quantity');
          t.near(e.dwl, 0, 'DWL');
          t.ok(!e.gapShown, 'a vertical MPC has no vertical gap to mark');
        },
      },
      {
        name: 'vertical demand: quantity cannot change',
        v: { demand: verticalLine(100), kind: 'pos-cons' },
        check(e, t) {
          t.near(e.qOpt, 100, 'socially optimal quantity');
          t.near(e.dwl, 0, 'DWL');
        },
      },
      {
        // MSC flat at 11 meets D at 75. 100 x 4 / 2.
        name: 'horizontal supply: overproduction with a flat MSC',
        v: { supply: lineFromPoints(0, 7, 300, 7) },
        check(e, t) {
          t.near(e.qOpt, 75, 'socially optimal quantity');
          t.near(e.pOpt, 11, 'price at the optimum');
          t.near(e.dwl, 200, 'DWL');
        },
      },
      {
        // MSB flat at 11 meets S at 275. 100 x 4 / 2.
        name: 'horizontal demand: underproduction with a flat MSB',
        v: { demand: lineFromPoints(0, 7, 300, 7), kind: 'pos-cons' },
        check(e, t) {
          t.near(e.qOpt, 275, 'socially optimal quantity');
          t.near(e.pOpt, 11, 'price at the optimum');
          t.near(e.dwl, 200, 'DWL');
        },
      },
      {
        name: 'the labels and shading can be turned off',
        v: { showDWL: false, showLabels: false },
        check(e, t) { t.near(e.dwl, 100, 'DWL is still computed'); },
      },
      {
        name: 'two vertical curves have no equilibrium',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(e, t) { t.ok(e.none, 'nothing to solve'); },
      },
    ],
  });

  // ---- Policy fixes ----

  const POLICIES = [['tax', 'Corrective tax (negative externality)'], ['subsidy', 'Corrective subsidy (positive externality)'], ['cap', 'Cap and trade (negative externality)']];

  GraphTypes.register({
    id: 'externality-fix',
    label: 'Externality Fixes',
    group: 'Ch 10 Externalities',
    usesSD: true,
    steps: ['Market failure', 'Policy', 'Revenue or cost, and the DWL removed'],
    fields: [
      { id: 'policy', label: 'Policy', type: 'select', options: POLICIES },
      { id: 'side', label: 'Externality falls on', type: 'select', options: [['prod', 'Production'], ['cons', 'Consumption']] },
      { id: 'amt', label: 'External cost/benefit (per unit, in price units)', type: 'number', value: 4, step: 0.5, min: 0 },
    ],
    presets: POLICIES.map(([policy, label]) => ({ label: label.split(' (')[0], values: { policy } })),

    compute(v) {
      const kind = `${v.policy === 'subsidy' ? 'pos' : 'neg'}-${v.side}`;
      const e = solve(v.demand, v.supply, kind, v.amt);
      if (!e) return { none: true };
      let a;
      if (v.policy === 'cap') {
        // The cap sits at the social optimum. Permits trade at the gap it opens between the curves.
        const cap = e.qOpt;
        a = Kit.outcome(e.d, e.s, e.base, cap, Kit.mb(e.d, cap), Kit.mc(e.s, cap));
        a.noTrade = !(cap > 0);
      } else {
        a = Kit.withWedge(e.d, e.s, e.base, e.sign * e.amt);
      }
      const perUnit = a.noTrade ? 0 : Math.abs(a.buyerP - a.sellerP);
      return {
        e, a, policy: v.policy, perUnit,
        // Money collected from the policy, or paid out as a negative
        collected: a.wedge,
        external: e.amt * a.q,
        dwlRemoved: e.dwl,
        welfare: e.welfareOpt,
      };
    },

    panels(v, m) {
      if (m.none) return [noMarketPanel(v)];
      const { e, a, policy } = m;
      const names = { tax: ['Tax revenue', 'Corrective tax'], subsidy: ['Govt cost', 'Corrective subsidy'], cap: ['Permit value', 'Permit price'] }[policy];
      return [{
        points: Kit.marketPoints(e.d, e.s, [...externalityPoints(e), [a.q, a.buyerP], [a.q, a.sellerP]]),
        draw(svg, cfg) {
          const areas = layer(svg, 3);
          // The wedge's label sits at the inner side of the strip, so this one moves toward the axis
          Kit.fill(areas, a.wedgePoly, cfg, policy === 'subsidy' ? 'cost' : 'revenue', names[0], policy === 'subsidy' ? 0 : -35);
          // The removed area is usually too small to hold its name, which goes just outside it
          Kit.fill(areas, e.dwlPoly, cfg, 'dwl', '');
          if (e.dwl > 0 && !e.opt.noTrade && e.amt > 0) {
            const y = e.negative ? (e.pMarket + e.socialAtMarket) / 2 : e.socialAtMarket;
            textBg(areas, plotX(e.qMarket, cfg) + 8, plotY(y, cfg) + (e.negative ? 4 : -6), 'DWL removed', { 'font-size': 12, 'font-weight': 'bold', fill: REGIONS.dwl.color });
          }

          const failure = layer(svg, 1);
          drawPrivate(failure, e, v, cfg, false);
          if (e.amt > 0) drawSocial(failure, e, cfg, socialLabel(e, false));
          marketDot(failure, e, cfg);

          const fix = layer(svg, 2);
          if (policy === 'cap') {
            drawVLine(fix, a.q, cfg, C.tax, '', true);
            textBg(fix, plotX(a.q, cfg) + 6, PAD.top + 14, 'Cap', { 'font-size': 12, 'font-weight': 'bold', fill: C.tax });
          }
          if (a.noTrade) {
            Kit.note(fix, 'The socially best quantity is zero', C.social);
            return;
          }
          if (!(e.amt > 0)) {
            Kit.note(fix, 'No externality, so no policy is needed', C.social);
            return;
          }
          const x = plotX(a.q, cfg);
          const letter = { 'font-size': 15, 'font-weight': 'bold', fill: C.ink, 'text-anchor': 'middle' };
          markPoint(fix, a.q, a.buyerP, cfg, { qLabel: 'Q*', pLabel: 'Pb' });
          markPoint(fix, a.q, a.sellerP, cfg, { pLabel: 'Ps' });
          textBg(fix, x - 12, plotY(a.buyerP, cfg) - 12, 'B', letter);
          textBg(fix, x - 12, plotY(a.sellerP, cfg) - 12, 'C', letter);
          const side = a.q < e.qMarket ? 'left' : 'right';
          const [first, second] = names[1].split(' ');
          const gap = e.negative ? 'MEC' : 'MEB';
          const label = `${first}\n${second} = ${gap}${cfg.symbolic ? '' : `:\n${cfg.pricePrefix}${fmtNum(m.perUnit)}`}`;
          Kit.gapMark(fix, a.q, a.buyerP, a.sellerP, label, cfg, C.tax, side, policy === 'subsidy' ? 'down' : 'up');
          Kit.note(fix, 'Market now at the social optimum', C.social);
        },
      }];
    },

    summary(m, v) {
      if (m.none) return [['Equilibrium', 'none']];
      const { e, a, policy } = m;
      return [
        ['Market without the policy', `Q = ${fmtNum(e.qMarket)}, P = ${v.pricePrefix}${fmtNum(e.pMarket)}`],
        ['With the policy', a.noTrade ? 'nothing trades' : `Q = ${fmtNum(a.q)}, buyers pay ${v.pricePrefix}${fmtNum(a.buyerP)}, sellers receive ${v.pricePrefix}${fmtNum(a.sellerP)}`],
        [{ tax: 'Corrective tax', subsidy: 'Corrective subsidy', cap: 'Permit price' }[policy], `${v.pricePrefix}${fmtNum(m.perUnit)}`],
        [{ tax: 'Tax revenue', subsidy: 'Govt cost', cap: 'Permit value' }[policy], Kit.show(Math.abs(m.collected))],
        ['DWL removed', Kit.show(m.dwlRemoved)],
      ];
    },

    tests: [
      {
        name: 'corrective tax on production lands on the social optimum',
        check(m, t, v) {
          const meet = intersect(shiftLine(v.supply, 0, 4), v.demand);
          t.near(m.a.q, meet.q, 'the market quantity is where MSC meets demand');
          t.near(m.a.q, 125, 'quantity');
          t.near(m.a.buyerP, 9, 'buyer price');
          t.near(m.a.sellerP, 5, 'seller price');
          t.near(m.perUnit, 4, 'tax equals the external cost');
          t.near(m.collected, 500, 'revenue');
          t.near(m.dwlRemoved, 100, 'DWL removed');
        },
      },
      {
        // CS 312.5 + PS 312.5 + revenue 500 less damage 4 x 125 = 625 = 125 x 10 / 2
        name: 'with a corrective tax, CS + PS + revenue less the external cost is the most welfare possible',
        check(m, t) {
          t.near(m.external, 500, 'external cost at the optimum');
          t.near(m.a.cs + m.a.ps + m.collected - m.external, 625, 'welfare');
          t.near(m.welfare, 625, 'the area between MSB and MSC');
        },
      },
      {
        name: 'corrective tax on consumption gives the same quantity and prices',
        v: { side: 'cons' },
        check(m, t, v) {
          const meet = intersect(v.supply, shiftLine(v.demand, 0, -4));
          t.near(m.a.q, meet.q, 'the market quantity is where supply meets MSB');
          t.near(m.a.q, 125, 'quantity');
          t.near(m.a.buyerP, 9, 'buyers pay the price plus the tax');
          t.near(m.a.sellerP, 5, 'seller price');
        },
      },
      {
        // 2025 = 225 x 18 / 2
        name: 'corrective subsidy to consumption lands on the social optimum',
        v: { policy: 'subsidy', side: 'cons' },
        check(m, t, v) {
          const meet = intersect(v.supply, shiftLine(v.demand, 0, 4));
          t.near(m.a.q, meet.q, 'the market quantity is where supply meets MSB');
          t.near(m.a.q, 225, 'quantity');
          t.near(m.a.buyerP, 5, 'buyer price');
          t.near(m.a.sellerP, 9, 'seller receives');
          t.near(m.perUnit, 4, 'subsidy equals the external benefit');
          t.near(m.collected, -900, 'cost');
          t.near(m.dwlRemoved, 100, 'DWL removed');
          t.near(m.a.cs + m.a.ps + m.collected + m.external, 2025, 'welfare');
          t.near(m.welfare, 2025, 'the area between MSB and MSC');
        },
      },
      {
        name: 'corrective subsidy to production gives the same quantity and prices',
        v: { policy: 'subsidy', side: 'prod' },
        check(m, t, v) {
          const meet = intersect(shiftLine(v.supply, 0, -4), v.demand);
          t.near(m.a.q, meet.q, 'the market quantity is where MSC meets demand');
          t.near(m.a.buyerP, 5, 'buyer price');
          t.near(m.a.sellerP, 9, 'seller receives');
        },
      },
      {
        name: 'cap and trade: the cap sits at the optimum and permits trade at the external cost',
        v: { policy: 'cap' },
        check(m, t) {
          t.near(m.a.q, 125, 'cap');
          t.near(m.a.q, m.e.qOpt, 'the cap is the social optimum');
          t.near(m.a.buyerP, 9, 'buyer price');
          t.near(m.a.sellerP, 5, 'seller price');
          t.near(m.perUnit, 4, 'permit price equals the marginal external cost');
          t.near(m.collected, 500, 'permit value');
          t.near(m.dwlRemoved, 100, 'DWL removed');
        },
      },
      {
        name: 'cap and trade and the corrective tax reach the same place',
        v: { policy: 'cap', demand: lineFromPoints(50, 17, 200, 5), amt: 6 },
        check(m, t, v) {
          const tax = GraphTypes.get('externality-fix').compute({ ...v, policy: 'tax' });
          t.near(m.a.q, tax.a.q, 'quantity');
          t.near(m.a.buyerP, tax.a.buyerP, 'buyer price');
          t.near(m.a.sellerP, tax.a.sellerP, 'seller price');
          t.near(m.collected, tax.collected, 'money');
          t.near(m.perUnit, 6, 'permit price');
        },
      },
      {
        name: 'with no externality, no tax and no binding cap',
        v: { policy: 'cap', amt: 0 },
        check(m, t) {
          t.near(m.a.q, 175, 'the cap is the market quantity');
          t.near(m.perUnit, 0, 'permits are worthless');
          t.near(m.dwlRemoved, 0, 'nothing to remove');
        },
      },
      {
        name: 'a zero corrective tax changes nothing',
        v: { policy: 'tax', amt: 0 },
        check(m, t) {
          t.near(m.a.q, 175, 'quantity');
          t.near(m.collected, 0, 'revenue');
          t.near(m.dwlRemoved, 0, 'DWL removed');
        },
      },
      {
        name: 'a corrective tax so large the good disappears',
        v: { policy: 'tax', amt: 16 },
        check(m, t) {
          t.ok(m.a.noTrade, 'no trade');
          t.near(m.a.q, 0, 'quantity');
          t.near(m.collected, 0, 'revenue');
          t.near(m.dwlRemoved, 1575, 'DWL removed');
        },
      },
      {
        name: 'a cap at zero when the good should not exist',
        v: { policy: 'cap', amt: 16 },
        check(m, t) {
          t.ok(m.a.noTrade, 'no trade');
          t.near(m.perUnit, 0, 'no permits to price');
        },
      },
      {
        // Q = 175, buyers 7, sellers 3. PS = 3(100 + 175)/2, CS = 175 x 7 / 2, W = 1025
        name: 'supply starting on the quantity axis: PS is a trapezoid and the books still balance',
        v: { policy: 'tax', supply: lineFromPoints(100, 0, 300, 8) },
        check(m, t) {
          t.near(m.a.q, 175, 'quantity');
          t.near(m.a.buyerP, 7, 'buyer price');
          t.near(m.a.sellerP, 3, 'seller price');
          t.near(m.a.ps, 412.5, 'PS');
          t.near(m.a.cs, 612.5, 'CS');
          t.near(m.collected, 700, 'revenue');
          t.near(m.a.cs + m.a.ps + m.collected - m.external, 1025, 'welfare');
          t.near(m.welfare, 1025, 'the area between MSB and MSC');
        },
      },
      {
        name: 'horizontal supply: buyers pay all of the corrective tax',
        v: { policy: 'tax', supply: lineFromPoints(0, 7, 300, 7) },
        check(m, t) {
          t.near(m.a.q, 75, 'quantity');
          t.near(m.a.buyerP, 11, 'buyer price');
          t.near(m.a.sellerP, 7, 'seller price');
        },
      },
      {
        name: 'vertical supply: a corrective tax only moves money',
        v: { policy: 'tax', supply: verticalLine(175) },
        check(m, t) {
          t.near(m.a.q, 175, 'quantity');
          t.near(m.a.buyerP, 7, 'buyer price');
          t.near(m.a.sellerP, 3, 'seller price');
          t.near(m.dwlRemoved, 0, 'DWL removed');
        },
      },
      {
        name: 'two vertical curves have no equilibrium',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });

  // ---- All four together ----

  GraphTypes.register({
    id: 'externality-four',
    label: 'Externalities: All Four',
    group: 'Ch 10 Externalities',
    usesSD: true,
    cols: 2,
    steps: ['Private market', 'Social curve', 'Social optimum', 'Deadweight loss'],
    fields: [
      { id: 'amt', label: 'External cost/benefit (per unit, in price units)', type: 'number', value: 4, step: 0.5, min: 0 },
      { id: 'exNegProd', label: 'Example, negative production', type: 'text', value: 'soot from a kiln' },
      { id: 'exNegCons', label: 'Example, negative consumption', type: 'text', value: 'late-night karaoke' },
      { id: 'exPosProd', label: 'Example, positive production', type: 'text', value: 'rooftop farms cooling a block' },
      { id: 'exPosCons', label: 'Example, positive consumption', type: 'text', value: 'home sprinklers near neighbors' },
    ],

    compute(v) {
      const each = {};
      KINDS.forEach(([kind]) => { each[kind] = solve(v.demand, v.supply, kind, v.amt); });
      return each['neg-prod'] ? each : { none: true };
    },

    panels(v, m) {
      if (m.none) return [noMarketPanel(v)];
      const examples = { 'neg-prod': v.exNegProd, 'neg-cons': v.exNegCons, 'pos-prod': v.exPosProd, 'pos-cons': v.exPosCons };
      // One scale for all four
      const points = KINDS.flatMap(([kind]) => externalityPoints(m[kind]));
      return KINDS.map(([kind, name]) => ({
        title: examples[kind] ? `${name}: ${examples[kind]}` : name,
        points,
        draw(svg, cfg) { drawExternality(svg, cfg, m[kind], v, { short: true }); },
      }));
    },

    summary(m, v) {
      if (m.none) return [['Equilibrium', 'none']];
      return KINDS.map(([kind, name]) => {
        const e = m[kind];
        return [name, `Q market ${fmtNum(e.qMarket)}, Q optimal ${fmtNum(e.qOpt)}${e.verdict ? `, ${e.verdict.toLowerCase()}` : ''}, DWL ${Kit.show(e.dwl)}`];
      });
    },

    tests: [
      {
        name: 'each negative type overproduces and each positive type underproduces',
        check(m, t) {
          t.ok(m['neg-prod'].verdict === 'Overproduction', 'negative production');
          t.ok(m['neg-cons'].verdict === 'Overproduction', 'negative consumption');
          t.ok(m['pos-prod'].verdict === 'Underproduction', 'positive production');
          t.ok(m['pos-cons'].verdict === 'Underproduction', 'positive consumption');
        },
      },
      {
        name: 'the same market and external amount give the same quantities, worked by hand',
        check(m, t) {
          KINDS.forEach(([kind]) => {
            t.near(m[kind].qMarket, 175, `${kind} market quantity`);
            t.near(m[kind].dwl, 100, `${kind} DWL`);
          });
          t.near(m['neg-prod'].qOpt, 125, 'negative production');
          t.near(m['neg-cons'].qOpt, 125, 'negative consumption');
          t.near(m['pos-prod'].qOpt, 225, 'positive production');
          t.near(m['pos-cons'].qOpt, 225, 'positive consumption');
        },
      },
      {
        name: 'the social curve moves the right way in each type',
        check(m, t) {
          t.near(m['neg-prod'].social.evalAt(100), 8, 'MSC above MPC: 4 + 4');
          t.near(m['neg-cons'].social.evalAt(100), 6, 'MSB below MPB: 10 - 4');
          t.near(m['pos-prod'].social.evalAt(100), 0, 'MSC below MPC: 4 - 4');
          t.near(m['pos-cons'].social.evalAt(100), 14, 'MSB above MPB: 10 + 4');
        },
      },
      {
        name: 'a zero external amount: no type has any deadweight loss',
        v: { amt: 0 },
        check(m, t) {
          KINDS.forEach(([kind]) => {
            t.near(m[kind].dwl, 0, `${kind} DWL`);
            t.ok(m[kind].verdict === '', `${kind} label`);
          });
        },
      },
      {
        name: 'blank examples leave plain titles',
        v: { exNegProd: '', exNegCons: '', exPosProd: '', exPosCons: '' },
        check(m, t) { t.near(m['neg-prod'].qOpt, 125, 'quantity'); },
      },
      {
        name: 'supply starting on the quantity axis works in every panel',
        v: { supply: lineFromPoints(100, 0, 300, 8) },
        check(m, t) {
          t.near(m['neg-prod'].qOpt, 175, 'negative production');
          t.near(m['neg-cons'].qOpt, 175, 'negative consumption');
          t.near(m['pos-prod'].qOpt, 275, 'positive production');
          t.near(m['pos-cons'].qOpt, 275, 'positive consumption');
          KINDS.forEach(([kind]) => t.near(m[kind].dwl, 100, `${kind} DWL`));
        },
      },
      {
        name: 'two vertical curves have no equilibrium',
        v: { demand: verticalLine(100), supply: verticalLine(200) },
        check(m, t) { t.ok(m.none, 'nothing to solve'); },
      },
    ],
  });
})();
