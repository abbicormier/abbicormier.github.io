// Ch 16: perfect price discrimination and group pricing.

(() => {
  const { linearMarket, marketSpots, areaName, marketFields, finiteMax, pin, tag, nameLine, priceLine, arrow, rectangle, shadeRect, headline } = FirmKit;
  // MR is drawn in demand's family of colors, and well apart from MC's red
  const MR_COLOR = C.shiftDemand;
  const money = (v, n) => `${v.pricePrefix}${fmtNum(n)}`;

  // ---- No price discrimination versus perfect price discrimination ----

  GraphTypes.register({
    id: 'perfect-price-discrimination',
    label: 'Perfect Price Discrimination',
    group: 'Ch 16 Price discrimination',
    steps: ['Demand, MR, and MC', 'Quantity and price in each case', 'Surplus in each case'],
    fields: marketFields(),
    presets: [
      { label: 'Rising MC', values: { demandTop: 14, demandSlope: 0.1, mcStart: 2, mcSlope: 0.1 } },
      { label: 'Flat MC', values: { demandTop: 14, demandSlope: 0.1, mcStart: 2, mcSlope: 0 } },
    ],

    compute(v) {
      const market = linearMarket(v.demandTop, v.demandSlope, v.mcStart, v.mcSlope);
      if (!market.served) return market;
      const { areas, qc, qm, pm } = market;
      return {
        ...market,
        // One price: the usual monopoly split
        single: { q: qm, p: pm, cs: areas.csMono, ps: areas.psMono, dwl: areas.dwl },
        // Perfect discrimination: each unit sells at its buyer's top price, until demand meets MC
        perfect: { q: qc, cs: 0, ps: areas.all, dwl: 0 },
      };
    },

    panels(v, m) {
      const qHi = m.B > 0 ? m.A / m.B : (m.served ? m.qc * 1.5 : 10);
      // One scale in both panels, so the areas can be compared by eye
      const points = [[qHi, finiteMax(m.A, m.c, m.served ? m.mc.evalAt(m.qc) : 0)]];
      const market = (curves, cfg, showMR) => {
        drawCurve(curves, m.demand, cfg, C.demand, undefined);
        nameLine(curves, m.demand, cfg, showMR ? 'D' : 'D = MR', C.demand, 0.72);
        drawCurve(curves, m.mc, cfg, C.shiftSupply, undefined);
        nameLine(curves, m.mc, cfg, 'MC', C.shiftSupply);
        if (showMR && m.B > 0) {
          drawCurve(curves, m.mr, cfg, MR_COLOR, undefined);
          nameLine(curves, m.mr, cfg, 'MR', MR_COLOR);
        }
      };
      return [
        {
          title: 'No price discrimination',
          y: 'Price and cost',
          points,
          draw(svg, cfg) {
            if (m.served) {
              const area = layer(svg, 3), spots = marketSpots(m);
              [['csMono', 'cs', 'CS', spots.cs], ['psMono', 'ps', 'PS', spots.psMono], ['dwl', 'dwl', 'DWL', spots.dwl]].forEach(([poly, kind, name, spot]) => {
                if (m.areas[poly] <= 1e-9) return;
                shade(area, m.polys[poly], cfg, kind, '');
                areaName(area, spot, cfg, kind, name);
              });
            }
            const curves = layer(svg, 1), choice = layer(svg, 2);
            market(curves, cfg, true);
            if (!m.served) {
              headline(curves, 'MC is above demand at every quantity: nothing is sold', 44, 12);
              return;
            }
            pin(choice, m.qm, m.pm, cfg, { qLabel: 'Qm', pLabel: 'Pm' });
            pin(choice, m.qm, m.mcAtQm, cfg, { guideQ: false, guideP: false });
          },
        },
        {
          title: 'Perfect price discrimination',
          y: 'Price and cost',
          points,
          draw(svg, cfg) {
            if (m.served && m.areas.all > 1e-9) shade(layer(svg, 3), m.polys.all, cfg, 'ps', 'PS');
            const curves = layer(svg, 1), choice = layer(svg, 2), notes = layer(svg, 3);
            market(curves, cfg, false);
            if (!m.served) return;
            pin(choice, m.qc, m.pc, cfg, { guideP: false, qLabel: 'Qpd', label: 'Last unit', dx: 12, dy: 5 });
            // Demand and MC spread apart to the right of where they meet
            const noteP = m.B > 0 ? Math.max(m.pc, 0.5 * cfg.priceMax) : 0.5 * m.pc;
            tag(notes, cfg.qtyMax, noteP, cfg, 'Each buyer pays their top price:\nno CS and no DWL', { anchor: 'end', dx: -6, size: 12 });
          },
        },
      ];
    },

    summary(m, v) {
      if (!m.served) return [['Market', 'nothing is sold']];
      const { single, perfect } = m;
      return [
        ['One price', `Q = ${fmtNum(single.q)}, P = ${money(v, single.p)}, CS ${fmtNum(single.cs)}, PS ${fmtNum(single.ps)}, DWL ${fmtNum(single.dwl)}`],
        ['Perfect discrimination', `Q = ${fmtNum(perfect.q)}, CS ${fmtNum(perfect.cs)}, PS ${fmtNum(perfect.ps)}, DWL ${fmtNum(perfect.dwl)}`],
      ];
    },

    // Hand work: D = 14 - 0.1Q, MR = 14 - 0.2Q, MC = 2 + 0.1Q
    tests: [
      {
        name: 'one price: MR = MC at 40, P = 10, CS 80, PS 240, DWL 40',
        check(m, t) {
          t.near(m.single.q, 40, 'quantity');
          t.near(m.single.p, 10, 'price');
          t.near(m.single.cs, 80, '(1/2)(4)(40)');
          t.near(m.single.ps, 240, 'trapezoid: (8 + 4)/2 x 40');
          t.near(m.single.dwl, 40, '(1/2)(4)(20)');
        },
      },
      {
        name: 'perfect discrimination: demand meets MC at 60, PS = (1/2)(12)(60) = 360, CS and DWL vanish',
        check(m, t) {
          t.near(m.perfect.q, 60, 'quantity');
          t.near(m.perfect.ps, 360, 'all the surplus');
          t.near(m.perfect.cs, 0, 'no CS');
          t.near(m.perfect.dwl, 0, 'no DWL');
          t.ok(m.perfect.q > m.single.q, 'higher quantity');
        },
      },
      {
        name: 'total surplus at perfect discrimination equals one-price surplus plus its DWL',
        check(m, t) {
          t.near(m.perfect.ps, m.single.cs + m.single.ps + m.single.dwl, '360 = 80 + 240 + 40');
        },
      },
      {
        name: 'flat MC at $2: one price Q = 60 at $8, perfect discrimination Q = 120, PS = 720',
        v: { mcSlope: 0 },
        check(m, t) {
          t.near(m.single.q, 60, 'quantity');
          t.near(m.single.p, 8, 'price');
          t.near(m.single.cs, 180, '(1/2)(6)(60)');
          t.near(m.single.ps, 360, '(6)(60)');
          t.near(m.single.dwl, 180, '(1/2)(6)(60)');
          t.near(m.perfect.q, 120, 'quantity');
          t.near(m.perfect.ps, 720, '(1/2)(12)(120)');
        },
      },
      {
        name: 'flat demand: nothing to discriminate on, the two cases match',
        v: { demandSlope: 0 },
        check(m, t) {
          t.near(m.single.q, m.perfect.q, 'same quantity');
          t.near(m.single.cs, 0, 'no CS either way');
          t.near(m.single.ps, m.perfect.ps, 'same PS');
        },
      },
      {
        name: 'MC above the top of demand: nothing is sold',
        v: { mcStart: 20 },
        check(m, t) { t.ok(!m.served, 'no market'); },
      },
    ],
  });

  // ---- Group pricing: two markets, one marginal cost ----

  // Each group alone: MR = MC, the midpoint of the demand top and MC for linear demand
  function groupChoice(A, B, c) {
    if (!(A > c) || !(B > 0)) return { q: 0, p: A, profit: 0, elasticity: Infinity, served: false };
    const q = (A - c) / (2 * B), p = (A + c) / 2;
    return { q, p, profit: (p - c) * q, elasticity: (1 / B) * (p / q), served: true };
  }

  // The best single price over both groups. Combined demand has a kink at the lower top, so
  // profit has one peak on each side of it. Check both.
  function onePrice(A1, B1, A2, B2, c) {
    const qAt = (A, B, p) => (B > 0 && p < A ? (A - p) / B : 0);
    const profitAt = p => (p - c) * (qAt(A1, B1, p) + qAt(A2, B2, p));
    const lowTop = Math.min(A1, A2), highTop = Math.max(A1, A2);
    const candidates = [];
    if (B1 > 0 && B2 > 0 && lowTop > c) {
      const alpha = A1 / B1 + A2 / B2, beta = 1 / B1 + 1 / B2;
      candidates.push(FirmKit.clamp((alpha + c * beta) / (2 * beta), c, lowTop));
    }
    if (highTop > c) candidates.push(FirmKit.clamp((highTop + c) / 2, Math.max(lowTop, c), highTop));
    if (!candidates.length) return { p: highTop, q1: 0, q2: 0, profit: 0 };
    const p = candidates.reduce((best, x) => (profitAt(x) > profitAt(best) ? x : best));
    return { p, q1: qAt(A1, B1, p), q2: qAt(A2, B2, p), profit: profitAt(p) };
  }

  GraphTypes.register({
    id: 'group-pricing',
    label: 'Group Pricing',
    group: 'Ch 16 Price discrimination',
    steps: ['Two markets and MC', 'MR = MC in each market', 'Prices from demand, and profit', 'Compared with one price'],
    fields: [
      { id: 'mc', label: 'Marginal cost (the same for both)', type: 'number', value: 2, step: 0.5 },
      { type: 'header', label: 'More price-sensitive group' },
      { id: 'name1', label: 'Name', type: 'text', value: 'More price-sensitive buyers' },
      { id: 'top1', label: 'Price at zero quantity', type: 'number', value: 10, step: 1 },
      { id: 'slope1', label: 'Demand slope', type: 'number', value: 0.05, step: 0.01 },
      { type: 'header', label: 'Less price-sensitive group' },
      { id: 'name2', label: 'Name', type: 'text', value: 'Less price-sensitive buyers' },
      { id: 'top2', label: 'Price at zero quantity', type: 'number', value: 18, step: 1 },
      { id: 'slope2', label: 'Demand slope', type: 'number', value: 0.2, step: 0.01 },
    ],

    compute(v) {
      const B1 = Math.abs(v.slope1), B2 = Math.abs(v.slope2), c = Math.max(0, v.mc);
      const g1 = groupChoice(v.top1, B1, c), g2 = groupChoice(v.top2, B2, c);
      const one = onePrice(v.top1, B1, v.top2, B2, c);
      const groupsProfit = g1.profit + g2.profit;
      const line = (A, B) => lineFromPoints(0, A, 1, A - B);
      return {
        c, B1, B2, g1, g2, one, groupsProfit,
        gain: groupsProfit - one.profit,
        d1: line(v.top1, B1), d2: line(v.top2, B2),
        mr1: line(v.top1, 2 * B1), mr2: line(v.top2, 2 * B2),
      };
    },

    panels(v, m) {
      const qEdge = (A, B) => (B > 0 ? A / B : 10);
      // One scale in both panels, so the flatter demand looks flatter
      const points = [[finiteMax(qEdge(v.top1, m.B1), qEdge(v.top2, m.B2)), finiteMax(v.top1, v.top2, m.c * 1.2)]];
      const compareWord = (mine, other) => (mine < other - 1e-9 ? 'Lower price' : mine > other + 1e-9 ? 'Higher price' : 'Same price');
      const panel = (title, g, other, demand, mr, oneQ, tags) => ({
        title,
        y: 'Price and cost',
        points,
        draw(svg, cfg) {
          if (g.served) shadeRect(layer(svg, 3), rectangle(g.q, g.p, m.c), cfg, 'profit', 'Profit');
          const curves = layer(svg, 1), rule = layer(svg, 2), price = layer(svg, 3), compare = layer(svg, 4);
          drawCurve(curves, demand, cfg, C.demand, undefined);
          nameLine(curves, demand, cfg, 'D', C.demand, 0.75);
          drawCurve(curves, mr, cfg, MR_COLOR, undefined);
          nameLine(curves, mr, cfg, 'MR', MR_COLOR, 0.72);
          priceLine(curves, m.c, cfg, C.shiftSupply, 'MC', { side: 'right', pLabel: 'MC' });
          if (!g.served) {
            headline(rule, 'MC is above this demand: this group is not served', 44, 12);
            return;
          }
          pin(rule, g.q, m.c, cfg, { guideP: false, qLabel: tags.q });
          arrow(price, g.q, m.c + 0.03 * cfg.priceMax, g.q, g.p - 0.03 * cfg.priceMax, cfg, C.ink);
          pin(price, g.q, g.p, cfg, { guideQ: false, pLabel: tags.p });
          tag(price, g.q, g.p, cfg, compareWord(g.p, other.p), { dx: 10, dy: -5 });
          if (m.one.profit > 0) {
            priceLine(compare, m.one.p, cfg, C.policy, 'One price', { side: 'right', dashed: true, width: 1.5, pLabel: 'P one' });
            if (oneQ > 0) pin(compare, oneQ, m.one.p, cfg, { guideP: false, qLabel: 'Q one', color: C.policy });
          }
        },
      });
      return [
        panel(v.name1, m.g1, m.g2, m.d1, m.mr1, m.one.q1, { q: 'Q1', p: 'P1' }),
        panel(v.name2, m.g2, m.g1, m.d2, m.mr2, m.one.q2, { q: 'Q2', p: 'P2' }),
      ];
    },

    summary(m, v) {
      return [
        [v.name1, `Q = ${fmtNum(m.g1.q)}, P = ${money(v, m.g1.p)}, profit ${money(v, m.g1.profit)}`],
        [v.name2, `Q = ${fmtNum(m.g2.q)}, P = ${money(v, m.g2.p)}, profit ${money(v, m.g2.profit)}`],
        ['Group pricing profit', money(v, m.groupsProfit)],
        ['One price', `${money(v, m.one.p)}, Q = ${fmtNum(m.one.q1 + m.one.q2)}, profit ${money(v, m.one.profit)}`],
        ['Gain from group pricing', money(v, m.gain)],
      ];
    },

    // Hand work: group 1 is P = 10 - 0.05Q, group 2 is P = 18 - 0.2Q, MC = 2
    tests: [
      {
        name: 'each group sets MR = MC: 10 - 0.1Q = 2 gives 80 at $6, 18 - 0.4Q = 2 gives 40 at $10',
        check(m, t) {
          t.near(m.g1.q, 80, 'group 1 quantity');
          t.near(m.g1.p, 6, 'group 1 price');
          t.near(m.g1.profit, 320, '(6 - 2)(80)');
          t.near(m.g2.q, 40, 'group 2 quantity');
          t.near(m.g2.p, 10, 'group 2 price');
          t.near(m.g2.profit, 320, '(10 - 2)(40)');
          t.near(m.mr1.evalAt(80), 2, 'MR1 = MC');
          t.near(m.mr2.evalAt(40), 2, 'MR2 = MC');
          t.ok(m.g1.p < m.g2.p, 'the more sensitive group pays less');
        },
      },
      {
        name: 'the markup follows elasticity: (P - MC)/P = 1/e, 4/6 with e = 1.5 and 8/10 with e = 1.25',
        check(m, t) {
          t.near(m.g1.elasticity, 1.5, 'group 1: (1/0.05)(6/80)');
          t.near(m.g2.elasticity, 1.25, 'group 2: (1/0.2)(10/40)');
          t.near((m.g1.p - m.c) / m.g1.p, 1 / m.g1.elasticity, 'group 1');
          t.near((m.g2.p - m.c) / m.g2.p, 1 / m.g2.elasticity, 'group 2');
        },
      },
      {
        name: 'one price: Q = 290 - 25P, so P = (290 + 50)/50 = 6.80, Q = 120, profit 576, less than 640',
        check(m, t) {
          t.near(m.one.p, 6.8, 'price');
          t.near(m.one.q1, 64, 'group 1 at one price');
          t.near(m.one.q2, 56, 'group 2 at one price');
          t.near(m.one.profit, 576, '(6.8 - 2)(120)');
          t.near(m.groupsProfit, 640, '320 + 320');
          t.near(m.gain, 64, 'gain');
        },
      },
      {
        name: 'identical groups: both pay the one price, and group pricing gains nothing',
        v: { top1: 18, slope1: 0.2 },
        check(m, t) {
          t.near(m.g1.p, m.g2.p, 'same price');
          t.near(m.one.p, m.g1.p, 'one price matches');
          t.near(m.gain, 0, 'no gain', 1e-9);
        },
      },
      {
        name: 'one price that drops a small group: $16 serves only group 2, earning 980, and group pricing adds 32',
        v: { top1: 10, slope1: 0.5, top2: 30, slope2: 0.2 },
        check(m, t) {
          t.near(m.one.p, 16, 'high-demand price: (30 + 2)/2');
          t.near(m.one.q1, 0, 'small group priced out');
          t.near(m.one.q2, 70, 'large group');
          t.near(m.one.profit, 980, '(16 - 2)(70)');
          t.near(m.g1.profit, 32, '(6 - 2)(8)');
          t.near(m.gain, 32, 'group pricing adds the small group');
        },
      },
      {
        name: 'MC above one group\'s demand: that group is not served and the gain is zero',
        v: { mc: 12 },
        check(m, t) {
          t.ok(!m.g1.served, 'group 1 is out');
          t.near(m.g2.p, 15, '(18 + 12)/2');
          t.near(m.g2.q, 15, '(18 - 12)/0.4');
          t.near(m.groupsProfit, 45, '(15 - 12)(15)');
          t.near(m.one.profit, 45, 'one price is the same');
          t.near(m.gain, 0, 'no gain');
        },
      },
      {
        name: 'MC above both groups: nothing is sold',
        v: { mc: 30 },
        check(m, t) {
          t.ok(!m.g1.served && !m.g2.served, 'neither served');
          t.near(m.groupsProfit, 0, 'no profit');
          t.near(m.one.profit, 0, 'no profit at one price');
        },
      },
      {
        name: 'group pricing never earns less than one price',
        check(m, t) {
          [[10, 0.05, 18, 0.2, 2], [12, 0.1, 12, 0.1, 3], [40, 1, 6, 0.01, 1], [9, 0.3, 25, 0.05, 4]].forEach(([a1, b1, a2, b2, c]) => {
            const gain = groupChoice(a1, b1, c).profit + groupChoice(a2, b2, c).profit - onePrice(a1, b1, a2, b2, c).profit;
            t.ok(gain >= -1e-9, `gain ${gain} for ${[a1, b1, a2, b2, c]}`);
          });
        },
      },
    ],
  });
})();
