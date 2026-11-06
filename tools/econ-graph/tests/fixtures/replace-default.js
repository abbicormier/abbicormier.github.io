// Hand-written types for tests/index.html, which injects them into the real page through
// tests/app-frame.html. The live page never loads this file.

(() => {
  // A curve and a point, which is all most of these need
  const simple = (id, label, group, extra = {}) => ({
    id,
    label,
    group,
    fields: [{ id: 'top', label: 'Curve top', type: 'number', value: 10 }],
    compute(v) { return { line: lineFromPoints(0, v.top, 100, 0), mid: v.top / 2 }; },
    panels(v, m) {
      return [{
        points: [[100, v.top]],
        draw(svg, cfg) {
          drawCurve(svg, m.line, cfg, C.demand, 'Line');
          markPoint(svg, 50, m.mid, cfg, { label: 'M', qLabel: 'Qm', pLabel: 'Pm' });
        },
      }];
    },
    summary(m) { return [['Midpoint', fmtNum(m.mid)]]; },
    tests: [{ name: 'the midpoint is half the top', check(m, t) { t.near(m.mid, 5, 'midpoint'); } }],
    ...extra,
  });

  // Takes over from the page's default type
  GraphTypes.register({
    id: 'fixture-market',
    label: 'Fixture Market',
    group: 'Ch 2-3 Demand and Supply',
    replaces: 'supply-demand',
    usesSD: true,
    fields: [{ id: 'bump', label: 'Extra demand', type: 'number', value: 0, step: 5 }],
    compute(v) {
      const demand = shiftLine(v.demand, v.bump);
      return { demand, eq: intersect(v.supply, demand) };
    },
    panels(v, m) {
      return [{
        x: 'Fixture quantity',
        y: 'Fixture price',
        points: [[350, 14], [m.eq.q, m.eq.p]],
        draw(svg, cfg) {
          drawCurve(svg, v.supply, cfg, C.supply, v.s0Label);
          drawCurve(svg, m.demand, cfg, C.demand, v.d0Label);
          markPoint(svg, m.eq.q, m.eq.p, cfg, { label: v.eqLabel, qLabel: 'Q*', pLabel: 'P*' });
        },
      }];
    },
    summary(m, v) { return [['Equilibrium', `Q = ${fmtNum(m.eq.q)}, P = ${v.pricePrefix}${fmtNum(m.eq.p)}`]]; },
    tests: [{ name: 'the default curves cross at 175 and 7', check(m, t) { t.near(m.eq.q, 175, 'q'); t.near(m.eq.p, 7, 'p'); } }],
  });

  // Every kind of field, build steps, and a preset, for the save and share tests
  GraphTypes.register(simple('fixture-kinds', 'Fixture Kinds', 'Taxes', {
    replaces: 'tax',
    steps: ['Line', 'Point'],
    questionStep: 1,
    fields: [
      { type: 'header', label: 'Fixture section' },
      { id: 'top', label: 'Curve top', type: 'number', value: 10, step: 0.5 },
      { id: 'who', label: 'Who', type: 'select', options: [['s', 'Sellers'], ['b', 'Buyers']] },
      { id: 'show', label: 'Show the point', type: 'checkbox', value: true },
      { id: 'kind', label: 'Kind', type: 'toggle', options: [['a', 'First'], ['b', 'Second']] },
      { id: 'name', label: 'Point name', type: 'text', value: 'M' },
    ],
    presets: [{ label: 'Tall', values: { top: 20, who: 'b', show: false, kind: 'b', name: 'T' } }],
    panels(v, m) {
      return [{
        points: [[100, v.top]],
        draw(svg, cfg) {
          drawCurve(layer(svg, 1), m.line, cfg, C.demand, v.who === 'b' ? 'Buyers' : 'Sellers');
          if (v.show) markPoint(layer(svg, 2), 50, m.mid, cfg, { label: v.name, qLabel: 'Qm', pLabel: 'Pm', color: v.kind === 'b' ? C.tax : C.ink });
        },
      }];
    },
  }));

  // Two panels, each with its own axis titles
  GraphTypes.register(simple('fixture-panels', 'Fixture Panels', 'Ch 5 Elasticity', {
    rangeLabels: ['Fixture X', 'Fixture Y'],
    summary(m) { return [['Size', `| ${fmtNum(m.mid)} |`], ['Midpoint', fmtNum(m.mid)]]; },
    panels(v, m) {
      const panel = (title, x, y) => ({
        title,
        x,
        y,
        points: [[100, v.top]],
        draw(svg, cfg) { drawCurve(svg, m.line, cfg, C.demand, 'Line'); },
      });
      return [panel('Market', 'Market quantity', 'Market price'), panel('Firm', 'Firm quantity', 'Firm price')];
    },
  }));

  // Three in a row, as a type can ask for, and a two-by-two grid
  const many = (count, extra) => simple(`fixture-${count}${extra.cols ? '-grid' : '-row'}`, `Fixture ${count} ${extra.cols ? 'Grid' : 'Row'}`, 'Ch 5', {
    panels(v, m) {
      return Array.from({ length: count }, (_, i) => ({
        title: `Panel ${'ABCD'[i]}`,
        points: [[100, v.top]],
        draw(svg, cfg) { drawCurve(svg, m.line, cfg, C.demand, 'Line'); },
      }));
    },
    ...extra,
  });
  GraphTypes.register(many(3, {}));
  GraphTypes.register(many(4, { cols: 2 }));

  // Group text the picker can't place has to land under Other rather than disappear
  GraphTypes.register(simple('fixture-odd', 'Fixture Odd', 'Ch 99 Something odd'));
  GraphTypes.register(simple('fixture-no-group', 'Fixture No Group', undefined));

  // Its id matches a hand-written form section, as a type reusing an original's id would
  GraphTypes.register(simple('fixture-reuse', 'Fixture Reuse', 'Ch 6'));

  // A control added the way exports.js adds its own, as the document finishes parsing
  document.addEventListener('DOMContentLoaded', () => {
    const late = document.createElement('select');
    late.id = 'fixture-late';
    late.setAttribute('aria-label', 'Late control');
    late.add(new Option('First', 'a'));
    late.add(new Option('Second', 'b'));
    document.getElementById('export-extra').appendChild(late);
  });

  // A replacement that has itself been replaced
  GraphTypes.register(simple('fixture-old', 'Fixture Old', 'Ch 4', { replaces: 'shift' }));
  GraphTypes.register(simple('fixture-new', 'Fixture New', 'Ch 4 Equilibrium', { replaces: 'fixture-old' }));
})();
