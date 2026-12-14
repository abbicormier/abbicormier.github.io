// Checks on the shared math. Loaded by tests/index.html and tests/run.js.
const CORE_TESTS = [
  {
    name: 'a vertical curve meets a sloped curve at its quantity',
    check(t) {
      const eq = intersect(lineFromPoints(100, 2, 100, 9), lineFromPoints(0, 0, 200, 10));
      t.near(eq.q, 100, 'q');
      t.near(eq.p, 5, 'p');
    },
  },
  {
    name: 'a horizontal curve meets a sloped curve at its price',
    check(t) {
      const eq = intersect(lineFromPoints(0, 7, 300, 7), lineFromPoints(0, 0, 200, 10));
      t.near(eq.q, 140, 'q');
      t.near(eq.p, 7, 'p');
    },
  },
  {
    name: 'shifting a curve moves it by the amounts given',
    check(t) {
      const moved = shiftLine(lineFromPoints(0, 0, 100, 10), 50, 2);
      t.near(moved.evalAt(50), 2, 'value at the shifted origin');
      t.near(moved.qAt(2), 50, 'inverse at the shifted origin');
      t.near(moved.intercept, -3, 'intercept');
      t.near(shiftLine(lineFromPoints(40, 1, 40, 9), 10).q, 50, 'vertical curve');
    },
  },
  {
    name: 'decimal ticks print cleanly',
    check(t) {
      const ticks = tickValues(0, 2.8, 0.4);
      t.near(ticks.length, 8, 'tick count');
      t.ok(String(ticks[3]) === '1.2', `third step prints as ${ticks[3]}`);
      t.ok(tickValues(0, 10, 0).length === 2, 'a zero step cannot loop forever');
    },
  },
  {
    name: 'ranges start at the origin and contain every point',
    check(t) {
      const r = rangeFromPoints([[175, 7], [350, 14]]);
      t.near(r.qtyMin, 0, 'qtyMin');
      t.near(r.priceMin, 0, 'priceMin');
      t.ok(r.qtyMax >= 350, 'qtyMax');
      t.ok(r.priceMax >= 14, 'priceMax');
    },
  },
  {
    name: 'polygon area',
    check(t) {
      t.near(polyArea([[0, 14], [175, 7], [0, 7]]), 612.5, 'triangle');
      t.near(polyArea([[0, 0], [100, 0], [300, 4], [0, 4]]), 800, 'trapezoid');
    },
  },
  {
    name: 'group text finds its chapter by name, number, or keyword',
    check(t) {
      const expected = {
        'Demand and Supply': ['Ch 2-3 Demand and Supply', 'Ch 2-3', 'Ch 2', 'Ch 3', 'Chapter 3', 'Demand and Supply', 'Supply and demand', 'Demand', 'supply'],
        Equilibrium: ['Ch 4 Equilibrium', 'Ch 4', 'ch4', '4', 'Equilibrium', 'Curve shifts'],
        'Consumer Choice': ['Consumer Choice', 'consumer choice: budget lines', 'Budget Constraint', 'Indifference curves'],
        Elasticity: ['Ch 5 Elasticity', 'Ch. 5', 'Elasticity', 'Elasticity of demand'],
        'Taxes and Price Controls': ['Ch 6 Taxes and Price Controls', 'Ch 6 Taxes', 'Ch 6: Price Controls', 'Taxes and Price Controls', 'Taxes', 'Price Controls', 'Government'],
        Welfare: ['Ch 7 Welfare', 'Chapter 7', 'Welfare', 'Surplus'],
        'International Trade': ['Ch 9 International Trade', 'Ch 9 Trade', 'International Trade', 'Trade', 'Tariffs'],
        Externalities: ['Ch 10 Externalities', 'Ch 10', 'Externalities', 'Externality'],
        Labor: ['Ch 12 Labor', 'Ch 12', 'Labor', 'Labor markets', 'Labor supply'],
        'Market Structure': ['Ch 14 Market Structure', 'Ch 14', 'Ch 14-15', 'Market Structure', 'Cost curves'],
        'Entry and Exit': ['Ch 15 Entry and Exit', 'Ch 15', 'Entry and Exit', 'Long run'],
        'Competition and Monopoly': ['Competition and Monopoly', 'Competition and Monopoly (supplement)', 'Supplement', 'supplement: monopoly', 'Monopoly', 'Monopoly demand', 'Ch 14 Competition and Monopoly'],
        'Price Discrimination': ['Ch 16 Price Discrimination', 'Ch 16', 'Price Discrimination'],
        'Blank Graph Paper': ['Blank Graph Paper', 'graph paper', 'Worksheets'],
        Other: ['Ch 99 Something odd', 'Ch 1 Introduction', 'Ch 8', 'Zebras', '', undefined, null],
      };
      Object.entries(expected).forEach(([name, texts]) => {
        texts.forEach(text => t.ok(pickerGroup(text).name === name, `"${text}" went to ${pickerGroup(text).name}, not ${name}`));
      });
    },
  },
  {
    name: 'the picker keeps chapter order, drops empty chapters, and puts the unmatched last',
    check(t) {
      const sections = GraphTypes.pickerSections([
        { id: 'a', group: 'Ch 16' }, { id: 'b', group: 'Zebras' }, { id: 'c', group: 'Ch 2' }, { id: 'd', group: 'Consumer Choice' }, { id: 'e', group: 'Demand and Supply' },
      ]);
      t.ok(sections.map(s => s.group.name).join() === 'Demand and Supply,Consumer Choice,Price Discrimination,Other', `order was ${sections.map(s => s.group.name)}`);
      t.ok(sections[0].types.map(e => e.id).join() === 'c,e', 'types keep their order inside a chapter');
    },
  },
  {
    name: 'the chapters are the ones the course teaches, in teaching order',
    check(t) {
      const names = PICKER_GROUPS.map(g => g.name).join();
      t.ok(names === 'Demand and Supply,Equilibrium,Consumer Choice,Elasticity,Taxes and Price Controls,Welfare,International Trade,Externalities,Labor,Market Structure,Entry and Exit,Competition and Monopoly,Price Discrimination,Blank Graph Paper', names);
    },
  },
  {
    name: 'a graph state survives the trip through a URL fragment',
    check(t) {
      const fields = { goodName: 'wool & "socks" 100% + más', showGrid: false, symbolicAxes: true, taxAmt: '2.50', blank: '' };
      const back = decodeGraphState(`#${encodeGraphState({ type: 'tax', fields })}`);
      t.ok(back.type === 'tax', 'type');
      t.ok(back.fields.goodName === fields.goodName, `text came back as ${back.fields.goodName}`);
      t.ok(back.fields.showGrid === '0' && back.fields.symbolicAxes === '1', 'checkboxes');
      t.ok(back.fields.taxAmt === '2.50', 'a number keeps its exact text');
      t.ok(back.fields.blank === '', 'a blank stays blank');
    },
  },
  {
    name: 'a fragment that is not a graph decodes to nothing, and a bad pair is skipped',
    check(t) {
      t.ok(decodeGraphState('') === null, 'empty');
      t.ok(decodeGraphState('#chapter-3') === null, 'an ordinary anchor');
      t.ok(decodeGraphState('#a=1&b=2') === null, 'no type');
      const partial = decodeGraphState('#type=surplus&bad=%E0%A4%A&good=1');
      t.ok(partial.type === 'surplus' && partial.fields.good === '1' && !('bad' in partial.fields), 'keeps the good pairs');
    },
  },
  {
    name: 'an instructor\'s axis titles beat the type\'s, panel by panel',
    check(t) {
      const one = applyAxisOverrides({ xAxisTitle: 'Quantity', yAxisTitle: 'Price', xTitleOverride: 'Hours', yTitleOverride: '' });
      t.ok(one.xAxisTitle === 'Hours', 'x replaced');
      t.ok(one.yAxisTitle === 'Price', 'a blank keeps the type\'s title');
      const titles = i => applyAxisOverrides({ xAxisTitle: 'Q', xTitleOverride: 'Hours | Wage' }, i).xAxisTitle;
      t.ok(titles(0) === 'Hours' && titles(1) === 'Wage', 'a bar gives each panel its own');
      t.ok(titles(5) === 'Wage', 'extra panels take the last title');
      t.ok(applyAxisOverrides({ xAxisTitle: 'Q', xTitleOverride: 'Hours | ' }, 1).xAxisTitle === 'Q', 'a blank after the bar keeps that panel\'s title');
      t.ok(applyAxisOverrides({ yNoPrefix: true }).yTickPrefix === '', 'the Y axis can drop its prefix');
      t.ok(applyAxisOverrides({}).yTickPrefix === undefined, 'nothing changes by default');
    },
  },
  {
    name: 'axis labels at nearby values stack instead of landing on each other',
    check(t) {
      resetInterceptLabels(true);
      t.near(axisLabelSlot('x', 100, 20), 0, 'first label, first row');
      t.near(axisLabelSlot('x', 105, 20), 1, 'a close one drops a row');
      t.near(axisLabelSlot('x', 200, 20), 0, 'a far one stays on the first row');
      t.near(axisLabelSlot('y', 300, 20), 300, 'first price stays at its height');
      t.ok(Math.abs(axisLabelSlot('y', 304, 20) - 300) >= 14, 'a close price moves clear');
      t.ok(axisLabelSlot('x', 400, 20, 'Q0') === 0 && axisLabelSlot('x', 400, 20, 'Q0') === null, 'the same text at the same spot is drawn once');
      resetInterceptLabels();
    },
  },
  {
    name: 'a preset can set the shared curves by their form ids',
    check(t) {
      const def = { id: 'x', usesSD: true, fields: [{ id: 'amt', type: 'number', value: 1 }] };
      const v = GraphTypes.presetValues(def, { values: { amt: 5, s0_q1: 0, s0_p1: 0, s0_q2: 100, s0_p2: 10, d0_label: 'Dx' } });
      t.near(v.amt, 5, 'field');
      t.near(v.supply.evalAt(50), 5, 'supply rebuilt from the preset');
      t.near(v.demand.evalAt(175), 7, 'demand left at its default');
      t.ok(v.d0Label === 'Dx', 'label');
    },
  },
];

function runCoreTests() {
  return CORE_TESTS.map(test => {
    const failures = [];
    try {
      test.check(GraphTypes.assertions(failures));
    } catch (e) {
      failures.push(`threw: ${e.message}`);
    }
    return { type: 'core', name: test.name, failures };
  });
}
