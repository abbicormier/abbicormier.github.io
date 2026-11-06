// Worksheets: blank graph paper. The page draws it through exports.js, because its sheet is
// sized in real inches. The panels here are for anything that builds the type directly.

(() => {
  const LAYOUTS = { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [2, 3] };
  const positive = (n, fallback) => (n > 0 ? n : fallback);

  GraphTypes.register({
    id: 'graph-paper',
    label: 'Blank Graph Paper',
    group: 'Blank Graph Paper',
    usesLabels: false,
    fields: [
      { type: 'header', label: 'Axes' },
      { id: 'xTitle', label: 'Horizontal axis label', type: 'text', value: 'Quantity' },
      { id: 'yTitle', label: 'Vertical axis label', type: 'text', value: 'Price' },
      { id: 'xMax', label: 'Horizontal maximum', type: 'number', value: 10, min: 0 },
      { id: 'xStep', label: 'Horizontal grid step', type: 'number', value: 1, min: 0 },
      { id: 'yMax', label: 'Vertical maximum', type: 'number', value: 10, min: 0 },
      { id: 'yStep', label: 'Vertical grid step', type: 'number', value: 1, min: 0 },
      { id: 'prefix', label: 'Vertical tick prefix', type: 'text', value: '$' },
      { type: 'header', label: 'Size' },
      { id: 'widthIn', label: 'Width of each graph (inches)', type: 'number', value: 6, step: 0.25, min: 2, max: 16 },
      { id: 'heightIn', label: 'Height of each graph (inches)', type: 'number', value: 4.5, step: 0.25, min: 1.5, max: 16 },
      { id: 'copies', label: 'Graphs on the sheet', type: 'select', options: [['1', 'One'], ['2', 'Two, side by side'], ['4', 'Four, two by two'], ['6', 'Six, two by three']] },
    ],
    presets: [
      { label: 'Half page', values: { widthIn: 6.5, heightIn: 4 } },
      { label: 'Full page', values: { widthIn: 6.5, heightIn: 8 } },
      { label: 'Small', values: { widthIn: 3, heightIn: 2.5 } },
      { label: 'Square', values: { widthIn: 5, heightIn: 5 } },
    ],

    compute(v) {
      const xMax = positive(+v.xMax, 10), yMax = positive(+v.yMax, 10);
      // A step that would draw hundreds of lines is a typing slip, so it falls back to ten squares
      const safeStep = (step, max) => (step > 0 && max / step <= 100 ? step : max / 10);
      const xStep = safeStep(+v.xStep, xMax), yStep = safeStep(+v.yStep, yMax);
      const [cols, rows] = LAYOUTS[v.copies] || LAYOUTS[1];
      const widthIn = Math.min(Math.max(+v.widthIn || 6, 2), 16), heightIn = Math.min(Math.max(+v.heightIn || 4.5, 1.5), 16);
      return {
        xMax, yMax, xStep, yStep, cols, rows, widthIn, heightIn,
        xTicks: tickValues(0, xMax, xStep), yTicks: tickValues(0, yMax, yStep),
        sheetW: cols * widthIn, sheetH: rows * heightIn,
      };
    },

    panels(v, m) {
      return [{ x: v.xTitle, y: v.yTitle, yPrefix: v.prefix, points: [[m.xMax, m.yMax]], draw() {} }];
    },

    summary(m) {
      return [['Sheet', `${fmtNum(m.sheetW)} x ${fmtNum(m.sheetH)} in`], ['Graphs', m.cols * m.rows]];
    },

    tests: [
      {
        name: 'ten squares by ten squares has eleven grid lines each way',
        v: { xMax: 10, xStep: 1, yMax: 5, yStep: 0.5 },
        check(m, t) {
          t.near(m.xTicks.length, 11, 'x lines');
          t.near(m.yTicks.length, 11, 'y lines');
          t.near(m.yTicks[10], 5, 'last y line');
        },
      },
      {
        name: 'four graphs of 3 by 2 inches make a 6 by 4 inch sheet',
        v: { copies: '4', widthIn: 3, heightIn: 2 },
        check(m, t) {
          t.near(m.sheetW, 6, 'sheet width');
          t.near(m.sheetH, 4, 'sheet height');
        },
      },
      {
        name: 'zero and absurd steps fall back to ten squares instead of hanging',
        v: { xMax: 20, xStep: 0, yMax: 1000, yStep: 0.001 },
        check(m, t) {
          t.near(m.xStep, 2, 'x step');
          t.near(m.yStep, 100, 'y step');
          t.near(m.yTicks.length, 11, 'y lines');
        },
      },
      {
        name: 'a zero maximum and tiny sizes are clamped to something drawable',
        v: { xMax: 0, yMax: -3, widthIn: 0, heightIn: 0.5 },
        check(m, t) {
          t.near(m.xMax, 10, 'x max');
          t.near(m.yMax, 10, 'y max');
          t.near(m.widthIn, 6, 'empty width uses the default');
          t.near(m.heightIn, 1.5, 'height floor');
        },
      },
    ],
  });
})();
