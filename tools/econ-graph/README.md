# Economics Graph Generator: how it's built

The page is `tools/econ-graph-generator.html`. There is no build step: it loads the scripts in
this folder with plain `<script>` tags, in the order listed at the bottom of that file.

| File | What it holds |
|---|---|
| `engine.js` | Coordinates, line math, axes, curves, labels, and `getConfig` |
| `registry.js` | `GraphTypes`, the shared colors and regions, the chapter list, link encoding, and helpers for graph types |
| `types/*.js` | The graph types, one family per file |
| `exports.js` | `EconExports`: PNG, SVG, PowerPoint, TikZ, clipboard, the deck builder, and the drawing of blank graph paper |
| `themes.js` | `EconThemes`: the color, black and white, and slides themes |
| `ui.js` | Page wiring: the type picker, the form, the preview, and save and share |
| `debug.js` | The debug overlay |
| `layout-tests.js` | `LayoutChecks`, which `tests/index.html` shares, and the "Run Auto-Tests" button |
| `tests/` | Economics tests and the test page |

The page's own styles are hand-written in its `<style>` block. Its class names match the Tailwind
utilities it used to load, but only the ones listed there exist.

## Adding a graph type

Call `GraphTypes.register()` from the matching file in `types/`. `types/welfare.js` shows a
single panel and `types/elasticity.js` shows two. The picker entry and the form are generated for you.

```js
GraphTypes.register({
  id: 'my-graph',            // unique; also used in the form field ids
  label: 'My Graph',         // button text
  group: 'Ch 7 Welfare',     // the chapter it's listed under; see "The type picker"
  replaces: 'tax',           // an id this type took over: its button goes, and links to it open this type
  usesSD: true,              // show the shared S0/D0 inputs; v.supply and v.demand are then lines
  usesLabels: true,          // show Good Name, Quantity Unit, Price Prefix (default true)
  rangeLabels: ['Good X', 'Good Y'],  // what the manual axis fields call each axis (default Qty, Price)
  cols: 2,                   // panels per row (default: all panels in one row)
  steps: ['Market', 'Tax'],  // build steps; adds the Answer Key/Question toggle and a step picker
  questionStep: 1,           // last step shown in Question mode (default 1)
  fields: [
    { type: 'header', label: 'Section title' },
    { id: 'amt', label: 'Tax', type: 'number', value: 2, step: 0.5 },
    { id: 'who', label: 'On', type: 'select', options: [['s', 'Sellers'], ['b', 'Buyers']] },
    { id: 'show', label: 'Show labels', type: 'checkbox', value: true },
    { id: 'kind', label: 'Kind', type: 'toggle', options: [['a', 'A'], ['b', 'B']] },
  ],
  presets: [{ label: 'Large tax', values: { amt: 5 } }],
  compute(v) { return { /* every number the graph shows */ }; },
  panels(v, m) {
    return [{
      title: 'Optional title',
      x: 'Quantity of labor',  // axis titles; default to Quantity/Price of the good
      y: 'Wage',
      yPrefix: '$',
      points: [[q, p]],        // everything that must be visible; axes start at the origin
      draw(svg, cfg) { /* drawing only */ },
    }];
  },
  summary(m, v) { return [['DWL', fmtNum(m.dwl)]]; },  // the readout under the preview
  tests: [{ name: 'hand-checked case', v: { amt: 4 }, check(m, t) { t.near(m.dwl, 50, 'DWL'); } }],
});
```

## Rules

1. **`compute(v)` is pure.** It takes values and returns numbers, with no access to the page. The
   tests run it without a browser. Do the economics there; `draw` only draws what it returns.
2. **Every type needs economics tests.** A type with none fails the suite. Expected values must be
   worked out by hand or from an accounting identity (for example, surplus before the tax equals
   surplus after it plus revenue plus DWL), never copied from what the code printed.
3. **Test the awkward cases**: non-binding policies, curves that meet off the axes, vertical and
   horizontal curves, and zero amounts.
4. **Shade with `shade()`** using a name from `REGIONS`, and take colors from `C`. Print themes and
   exports find regions through `data-region`, so a raw polygon will not print correctly.
5. **Draw through `layer(svg, step)`** when a type has steps. Steps are cumulative and start at 1.
   Draw shading first so curves sit on top. The order on screen follows the order drawn, not the
   step number.
6. **Conceptual axes must work.** With `cfg.symbolic` there are no numbers on the axes, so pass
   `qLabel` and `pLabel` (Q0, P0) to `markPoint`, and don't print numbers into labels when it is on.
7. **Use made-up examples** in defaults and presets. Never copy text, examples, or figures from a
   textbook, slide deck, homework, or exam into this public repository.
8. **Keep your top-level names to yourself.** Every script shares one global scope, and a second
   `const` with the same name stops that whole file from loading. Wrap each file in
   `(() => { ... })();`. If two of your files share helpers, expose one object named for the family,
   such as `const TradeKit = { ... };`.

## Helpers

- Curves: `lineFromPoints(q1, p1, q2, p2)` (handles vertical and horizontal), `verticalLine(q)`,
  `shiftLine(line, dq, dp)`, `intersect(a, b)` (returns `null` for parallel lines)
- Areas: `polyArea(points)`; ranges: `rangeFromPoints(points)`; numbers: `fmtNum(n, digits)`
- Drawing: `drawCurve`, `drawHLine`, `drawVLine`, `drawBracket`, `drawVerticalArrow`,
  `drawCostCurve`, `textBg`, `el`, plus `layer`, `shade`, and `markPoint`
- Scripted builds: `GraphTypes.build(def, base, forExport, { values, stepLimit })`

Panels are nested SVGs, each using the same `W` x `H` coordinates, so these helpers work inside
any panel. The whole canvas is `cols * W` wide and `rows * H` tall.

On a registered type, labels look after themselves to a point. After a panel is drawn, a label
on a curve, a point, or another label moves to the nearest clear spot on the plot, using estimated
text sizes (`relaxLabels`). Axis labels at nearby values stack instead of overlapping
(`axisLabelSlot`). Curves drawn into a `<path>` don't count as obstacles when labels move, though
the layout checks still see them, so prefer `drawCurve` and `drawCostCurve`.

## The type picker

The picker lists chapters in the order in `PICKER_GROUPS` (`registry.js`) and leaves out any with
nothing in them. A type's `group` finds its chapter by a leading chapter name (`Welfare`,
`Ch 7 Welfare`), then by chapter number (`Ch 7`), then by a chapter name anywhere in the text, then
by a keyword. Anything else goes under **Other**, so a typo can't hide a type. Types stay in the
order they were registered.

## What the instructor controls

- **Axis titles**: the X and Y axis title boxes override whatever a type or panel sets, on screen
  and in exports. `Hours | Wage` gives each panel its own title; a blank keeps the type's. Types
  need no code for this, because it's applied after `panels()` runs.
- **Multi-panel graphs**: a graph wider than one panel gets the full page width on a wide screen,
  at no more than two panels per row. Below 1024px the preview stacks its panels. That's
  `base.previewCols`, which only the preview sets, so exports keep the type's own `cols`.

## Save and share

The address bar always holds a link to the graph on screen, and an untouched page keeps its plain
URL. The fragment is readable: `#type=tax-welfare&tax-welfare__amt=2.5&showGrid=1`. It can be written by hand, and
anything left out takes its default. Copy link and Save file record every field that affects the
graph, so a later change to a default doesn't change an old link. A saved file is the same state
as JSON. Links to a replaced type's id open its replacement, but the replaced type's old field names
don't carry over.

A link or file is outside input. Fields are only ever set on existing form controls, dropdowns only
accept their own options, and values reach the SVG as text. Keep it that way: never put a field's
value into `innerHTML`.

## Exports and themes

Every export goes through the theme in the export panel. Its dropdown is the source of truth once
it's on the page, so a link or saved file that sets it takes effect. The browser remembers the last
theme picked from it, and opening a link doesn't change that. A theme rewrites the finished SVG, so
types need no code for it, as long as they follow rules 4 and 5. Custom drawing should also keep
`class="grid"` and `class="axes"` on those groups, because PowerPoint and TikZ grouping read them.

Blank graph paper is defined in `types/worksheets.js`, but the page draws it through `buildPaper` in
`exports.js`, because its sheet is sized in real inches.

## Testing

```bash
node tools/econ-graph/tests/run.js
```

That runs the core and economics tests without a browser. `.github/workflows/econ-graph-tests.yml`
runs it on pull requests that touch `tools/**`. For everything else, serve the repository root and
open the test page:

```bash
python -m http.server 8765
```

Then visit `http://localhost:8765/tools/econ-graph/tests/index.html`. It can take a minute or two
with every type loaded, and lists failures first, with a drawing of every tested graph below. A
browser can keep serving old copies of these files from this server, so after an edit, hard-refresh
or the tests may run against stale code. It runs:

- the core and economics tests
- `LayoutChecks` on every registered type, in number and conceptual mode, at its defaults, each
  test's values, each preset, and question mode. It flags overlapping labels, labels on curves or
  points, marks off the plot, text cut off at the panel edge, colliding ticks, `NaN` in the drawing,
  and numbers on a conceptual graph.
- planted problems that prove those checks can fail
- the real page in a frame (`app-frame.html`), with and without the hand-written types in
  `tests/fixtures/`: the picker, the form order, axis titles, phone layout, labels, the keyboard,
  links and files, print themes, and a page whose default type was replaced. Nearly all of these
  avoid naming real types, so they keep working as types come and go. A failure in a type's
  own layout shows in that type's row, not here.
- `run.js`'s own source in a Worker with stand-ins for Node's modules (`run-in-worker.js`), for
  machines without Node. That catches a script that needs the page, but it isn't the same as Node.

The main page's "Run Auto-Tests" button runs `LayoutChecks` on every type.
