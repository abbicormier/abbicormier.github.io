// Browser-only tests: that the layout checks can fail at all, and that the real page behaves.
// Loaded by tests/index.html.

// ---- The checks themselves. A check that can't fail proves nothing. ----

function runCheckerTests() {
  const cfg = { qtyMin: 0, qtyMax: 100, priceMin: 0, priceMax: 10 };
  const label = (svg, x, y, text) => el('text', { x, y, 'font-size': 14, 'font-weight': 'bold' }, svg).textContent = text;
  const curve = svg => el('line', { x1: PAD.left, y1: H - PAD.bottom, x2: W - PAD.right, y2: PAD.top, stroke: C.supply, 'stroke-width': 2.5 }, svg);
  const panel = draw => {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('style', 'position:absolute;left:-9999px;width:800px');
    el('circle', { cx: 300, cy: 300, r: 5 }, svg);
    draw(svg);
    return svg;
  };
  const CASES = [
    { name: 'a clean panel passes', draw(svg) { curve(svg); label(svg, 120, 90, 'S0'); }, expect: null },
    { name: 'labels on each other', draw(svg) { label(svg, 200, 100, 'Supply'); label(svg, 205, 102, 'Demand'); }, expect: /labels overlap/ },
    { name: 'labels that only touch at their font boxes pass', draw(svg) { label(svg, 200, 100, 'Supply'); label(svg, 200, 117, 'Demand'); }, expect: null },
    { name: 'a label on a curve', draw(svg) { curve(svg); label(svg, 380, 300, 'Oops'); }, expect: /sits on a/ },
    { name: 'a label on a dashed guide passes', draw(svg) { el('line', { x1: 100, y1: 100, x2: 700, y2: 100, stroke: C.guide, 'stroke-width': 1, 'stroke-dasharray': '5,4' }, svg); label(svg, 300, 104, 'Fine'); }, expect: null },
    { name: 'a label on a multi-line polyline', draw(svg) { el('polyline', { points: '100,100 300,300 500,100', fill: 'none', stroke: C.ink, 'stroke-width': 2 }, svg); label(svg, 280, 305, 'Oops'); }, expect: /sits on a/ },
    { name: 'a label on a path', draw(svg) { el('path', { d: 'M 100 100 L 500 500', fill: 'none', stroke: C.ink, 'stroke-width': 2 }, svg); label(svg, 280, 305, 'Oops'); }, expect: /sits on a/ },
    { name: 'a label on a point', draw(svg) { label(svg, 295, 306, 'A'); }, expect: /covers the point/ },
    { name: 'a point off the plot', draw(svg) { el('circle', { cx: W - 20, cy: 300, r: 5 }, svg); }, expect: /off the plot/ },
    { name: 'a point on the axis passes', draw(svg) { el('circle', { cx: PAD.left, cy: H - PAD.bottom, r: 5 }, svg); }, expect: null },
    { name: 'a shaded region off the plot', draw(svg) { shade(svg, [[-20, 2], [50, 2], [50, 9]], cfg, 'cs', ''); }, expect: /shaded cs runs off/ },
    { name: 'a curve off the plot', draw(svg) { el('line', { x1: 100, y1: 100, x2: 100, y2: H - 10, stroke: C.demand, 'stroke-width': 2.5 }, svg); }, expect: /runs off the plot/ },
    { name: 'text past the panel edge', draw(svg) { label(svg, W - 10, 300, 'A very long label'); }, expect: /falls outside its panel/ },
    // On a data attribute, because a real cx="NaN" makes the browser log an error of its own
    { name: 'a broken number', draw(svg) { el('g', { 'data-x': 'NaN' }, svg); }, expect: /has data-x="NaN"/ },
    { name: 'a label reading NaN', draw(svg) { label(svg, 200, 100, 'Q = NaN'); }, expect: /a label reads/ },
    { name: 'tick numbers that collide', draw(svg) { const g = el('g', { class: 'axes' }, svg); ['10', '20'].forEach((n, i) => { el('text', { x: 200 + i * 3, y: 560, 'font-size': 11 }, g).textContent = n; }); }, expect: /tick labels collide/ },
    { name: 'a rotated title is measured rotated', draw(svg) { const g = el('g', { class: 'axes' }, svg); el('text', { x: 18, y: 300, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', transform: 'rotate(-90, 18, 300)' }, g).textContent = 'Y'.repeat(120); }, expect: /falls outside its panel/ },
    { name: 'a number on a conceptual graph', opts: { symbolic: true }, draw(svg) { label(svg, 200, 100, 'Tax: $2'); }, expect: /prints a number/ },
    { name: 'a curve name with a digit on a conceptual graph passes', opts: { symbolic: true }, draw(svg) { label(svg, 200, 100, 'S0'); label(svg, 400, 100, 'Q1'); }, expect: null },
    { name: 'a conceptual statement like |E| = 1 passes', opts: { symbolic: true }, draw(svg) { label(svg, 200, 100, '|E| = 1'); label(svg, 400, 100, 'MU = 0'); }, expect: null },
    { name: 'a value like Q = 12 on a conceptual graph is a number', opts: { symbolic: true }, draw(svg) { label(svg, 200, 100, 'Q = 12'); }, expect: /prints a number/ },
    { name: 'a decimal starting with 1 on a conceptual graph is a number', opts: { symbolic: true }, draw(svg) { label(svg, 200, 100, 'E = 1.5'); }, expect: /prints a number/ },
    { name: 'a small drawing is still measured at full size', draw(svg) { svg.style.width = '80px'; curve(svg); label(svg, 120, 90, 'Supply curve'); }, expect: null },
    { name: 'a number on a numeric graph passes', draw(svg) { label(svg, 200, 100, 'Tax: $2'); }, expect: null },
  ];

  const results = CASES.map(c => {
    const failures = [];
    const svg = panel(c.draw);
    document.body.appendChild(svg);
    try {
      const issues = LayoutChecks.check(svg, c.opts);
      if (c.expect === null && issues.length) failures.push(`flagged a clean drawing: ${issues.join('; ')}`);
      if (c.expect && !issues.some(i => c.expect.test(i))) failures.push(`missed it. Found only: ${issues.join('; ') || 'nothing'}`);
    } catch (e) {
      failures.push(`threw: ${e.message}`);
    }
    svg.remove();
    return { type: 'layout checks', name: c.name, failures };
  });

  // Nested panels report which panel is at fault
  const failures = [];
  const root = document.createElementNS(SVG_NS, 'svg');
  root.setAttribute('style', 'position:absolute;left:-9999px');
  [0, 1].forEach(i => {
    const inner = el('svg', { x: i * W, width: W, height: H, viewBox: `0 0 ${W} ${H}` }, root);
    el('circle', { cx: 300, cy: 300, r: 5 }, inner);
    if (i === 1) el('circle', { cx: W - 20, cy: 300, r: 5 }, inner);
  });
  document.body.appendChild(root);
  const issues = LayoutChecks.check(root);
  if (issues.length !== 1 || !issues[0].startsWith('panel 2:')) failures.push(`got: ${issues.join('; ')}`);
  root.remove();
  results.push({ type: 'layout checks', name: 'a problem in one panel of several is pinned on that panel', failures });

  return [...results, ...runLabelPlacementTests()];
}

// What registered types get for free: labels that move clear, and axis labels that stack

function runLabelPlacementTests() {
  const base = { font: 'Arial', showGrid: true, showInterceptLabels: true, showDashed: true, pricePrefix: '$', goodName: 'the good', qtyUnit: '', symbolic: false, annotation: '' };
  const draw = (panelDraw, opts = {}) => {
    const def = { id: 'placement-test', label: 'Placement test', compute: () => ({}), panels: () => [{ points: [[100, 10]], draw: panelDraw }] };
    const svg = GraphTypes.build(def, { ...base, ...opts }, true, { values: {} });
    svg.setAttribute('style', 'position:absolute;left:-9999px');
    document.body.appendChild(svg);
    return svg;
  };
  const rising = lineFromPoints(0, 0, 100, 10);
  const CASES = [
    {
      name: 'a point label on a curve moves clear of it',
      draw(svg, cfg) { drawCurve(svg, rising, cfg, C.supply, ''); markPoint(svg, 50, 5, cfg, { label: 'A', qLabel: 'Q0', pLabel: 'P0' }); },
      check(svg, t) { t.ok(!LayoutChecks.check(svg).length, LayoutChecks.check(svg).join('; ')); },
    },
    {
      name: 'a label already in the clear stays exactly where the type put it',
      draw(svg) { el('text', { class: 'clear-label', x: 200, y: 100, 'font-size': 14, 'font-weight': 'bold' }, svg).textContent = 'Fine'; el('circle', { cx: 600, cy: 400, r: 5 }, svg); },
      check(svg, t) { const n = svg.querySelector('.clear-label'); t.ok(n.getAttribute('x') === '200' && n.getAttribute('y') === '100', `moved to ${n.getAttribute('x')}, ${n.getAttribute('y')}`); },
    },
    {
      name: 'two labels in one spot both end up readable',
      draw(svg, cfg) { drawCurve(svg, rising, cfg, C.supply, ''); [0, 1].forEach(i => { el('text', { x: 300, y: 150, 'font-size': 14, 'font-weight': 'bold' }, svg).textContent = `Label ${i}`; }); },
      check(svg, t) { t.ok(!LayoutChecks.check(svg).length, LayoutChecks.check(svg).join('; ')); },
    },
    {
      name: 'a multi-line label moves as one',
      draw(svg, cfg) { drawCurve(svg, rising, cfg, C.supply, ''); textBg(svg, 370, 310, 'Line one\nLine two', { 'font-size': 14, 'font-weight': 'bold' }); },
      check(svg, t) {
        const xs = [...svg.querySelectorAll('tspan')].map(n => n.getAttribute('x'));
        t.ok(xs.length === 2 && xs[0] === xs[1], `tspans at ${xs}`);
        t.ok(!LayoutChecks.check(svg).length, LayoutChecks.check(svg).join('; '));
      },
    },
    {
      name: 'numeric axis labels at nearby values stack instead of overlapping',
      draw(svg, cfg) {
        markPoint(svg, 50, 5, cfg, {});
        markPoint(svg, 51, 5.1, cfg, {});
      },
      check(svg, t) {
        t.ok(!LayoutChecks.check(svg).length, LayoutChecks.check(svg).join('; '));
        const reds = [...svg.querySelectorAll('text[fill="' + C.supply + '"]')];
        t.ok(reds.length === 4, `expected four axis labels, found ${reds.length}`);
      },
    },
    {
      name: 'conceptual axis labels at one value list both, and a repeat is drawn once',
      opts: { symbolic: true },
      draw(svg, cfg) {
        markPoint(svg, 50, 5, cfg, { qLabel: 'Q0', pLabel: 'P0' });
        markPoint(svg, 50, 8, cfg, { qLabel: 'Q1', pLabel: 'P1' });
        markPoint(svg, 50, 2, cfg, { qLabel: 'Q0', pLabel: 'P2' });
      },
      check(svg, t) {
        t.ok(!LayoutChecks.check(svg, { symbolic: true }).length, LayoutChecks.check(svg, { symbolic: true }).join('; '));
        const labels = [...svg.querySelectorAll('text')].map(n => n.textContent);
        t.ok(labels.filter(s => s === 'Q0').length === 1, 'Q0 once');
        t.ok(labels.filter(s => s === 'Q1').length === 1, 'Q1 once');
      },
    },
  ];
  return CASES.map(c => {
    const failures = [];
    let svg = null;
    try {
      svg = draw(c.draw, c.opts);
      c.check(svg, GraphTypes.assertions(failures));
    } catch (e) {
      failures.push(`threw: ${e.message}`);
    }
    if (svg) svg.remove();
    return { type: 'label placement', name: c.name, failures };
  });
}

// ---- The real page, in frames ----
//
// Generic tests loop over whatever types the page has, and specific ones use tests/fixtures/,
// so this file keeps passing as real types come and go.

async function runPageTests(report) {
  const FIXTURE = '?fixture=replace-default';

  const openApp = (query = '', hash = '', width = 1280) => new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.className = 'app-frame';
    frame.style.width = `${width}px`;
    frame.src = `app-frame.html${query}${hash}`;
    document.body.appendChild(frame);
    const start = Date.now();
    const tick = () => {
      let ready = false;
      try { ready = frame.contentWindow.__appReady && frame.contentDocument.readyState === 'complete'; } catch (e) { /* mid-navigation */ }
      if (ready) resolve({ frame, win: frame.contentWindow, doc: frame.contentDocument, current: () => frame.contentWindow.eval('currentType') });
      else if (Date.now() - start > 30000) { frame.remove(); reject(new Error('the page never finished loading')); } else setTimeout(tick, 20);
    };
    tick();
  });

  // Runs body against a fresh page, and fails on anything the page itself logged as an error
  const pageTest = async (type, name, query, hash, body, width) => {
    const failures = [];
    const t = GraphTypes.assertions(failures);
    let app = null;
    try {
      app = await openApp(query, hash, width);
      await body(app, t);
    } catch (e) {
      failures.push(`threw: ${e.message}`);
    }
    if (app) {
      (app.win.__errors || []).forEach(message => failures.push(`page error: ${message}`));
      app.frame.remove();
    }
    report({ type, name, failures });
  };

  const preview = app => app.doc.querySelector('#svgPreview > svg');
  const panelsIn = svg => { const inner = svg.querySelectorAll(':scope > svg'); return inner.length ? [...inner] : [svg]; };
  const axisTitles = panel => [...panel.querySelector('.axes').querySelectorAll(':scope > text')].slice(-2).map(t => t.textContent);
  const buttons = app => [...app.doc.querySelectorAll('.graph-type-btn')];
  const exportedSvg = app => {
    try { return new app.win.XMLSerializer().serializeToString(app.win.buildSVG(app.win.getConfig(), true)); } catch (e) { return `threw: ${e.message}`; }
  };
  const typeIds = app => buttons(app).map(b => b.dataset.type);
  const COURSE_ORDER = [...PICKER_GROUPS.map(g => g.name), 'Other'];
  const chapterNames = app => [...app.doc.querySelectorAll('.chapter-tab')].map(tab => tab.firstChild.textContent);
  const chapterOf = (app, id) => {
    const btn = app.doc.querySelector(`.graph-type-btn[data-type="${id}"]`);
    return btn ? app.doc.getElementById(btn.parentElement.getAttribute('aria-labelledby')).firstChild.textContent : null;
  };
  // The page's top-level const isn't a property of its window, so reach it through eval
  const registry = app => app.win.eval('GraphTypes');
  const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));

  // A real type's layout failure already has its own row. These are the rows that mean something else broke.
  const brokenRows = result => result.results.filter(r => !r.pass && (!/: layout( \(conceptual\))?: /.test(r.msg) || r.msg.includes('fixture-'))).map(r => r.msg);

  // Moves every control in reach away from its default, so a round trip has something to carry
  function perturb(app) {
    const { doc, win } = app;
    const section = doc.getElementById(`section-${app.current()}`);
    if (section) {
      section.querySelectorAll('input[type="number"]').forEach(e => { if (e.value !== '') e.value = +e.value + 1; });
      section.querySelectorAll('input[type="text"]').forEach(e => { e.value += 'x'; });
      section.querySelectorAll('input[type="checkbox"]').forEach(e => { e.checked = !e.checked; });
      section.querySelectorAll('select').forEach(e => { e.selectedIndex = e.options.length - 1; });
      const toggles = [...new Set([...section.querySelectorAll('.toggle-btn[data-field]')].map(b => b.dataset.field))];
      toggles.forEach(field => {
        const options = [...section.querySelectorAll('.toggle-btn[data-field]')].filter(b => b.dataset.field === field);
        win.setToggle(field, options[options.length - 1].dataset.val);
      });
    }
    const set = (id, value) => { const e = doc.getElementById(id); if (e.type === 'checkbox') e.checked = value; else e.value = value; };
    set('goodName', 'wool & "socks" 100%');
    set('pricePrefix', '€');
    set('s0_p1', 2.5);
    set('d0_q2', 325);
    set('s0_label', 'S ñ');
    set('annotationText', 'FALL + <2026>');
    set('xAxisTitleInput', 'Hours');
    set('yNoPrefix', true);
    set('showGrid', false);
    set('fontFamily', 'Georgia');
    win.render();
  }

  // ---- The page as it stands, whatever types it has ----

  await pageTest('page', 'the picker lists chapters in course order, with every type under its own chapter', '', '', async (app, t) => {
    const { win, doc } = app;
    const names = chapterNames(app);
    const positions = names.map(n => COURSE_ORDER.indexOf(n));
    t.ok(positions.every(p => p >= 0), `unknown chapter in ${names}`);
    t.ok(positions.every((p, i) => i === 0 || p > positions[i - 1]), `chapters out of order: ${names}`);
    const entries = win.pickerEntries();
    t.ok(entries.length > 0 && typeIds(app).length === entries.length, `${typeIds(app).length} buttons for ${entries.length} types`);
    entries.forEach(e => t.ok(chapterOf(app, e.id) === win.pickerGroup(e.group).name, `${e.id} is under ${chapterOf(app, e.id)}`));
    t.ok(app.current() === (win.resolveType('supply-demand') || entries[0].id), `the page opened on ${app.current()}`);
    const active = doc.querySelector('.graph-type-btn.active');
    t.ok(active && !active.parentElement.hidden, 'the open chapter holds the selected type');
    t.ok(doc.querySelectorAll('.chapter-panel:not([hidden])').length === 1, 'one chapter is open');
  });

  await pageTest('page', 'every type draws when picked, and its own fields come before the shared ones', '', '', async (app, t) => {
    const { doc } = app;
    const after = (a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    const sd = doc.getElementById('sd-inputs'), axes = doc.getElementById('xAxisTitleInput');
    t.ok(after(sd, axes), 'supply and demand come before the axis settings');
    buttons(app).forEach(btn => {
      btn.click();
      const id = btn.dataset.type;
      t.ok(app.current() === id, `${id} selected`);
      t.ok(preview(app) && preview(app).querySelector('svg, .axes'), `${id} drew`);
      t.ok(btn.classList.contains('active') && btn.getAttribute('aria-pressed') === 'true', `${id} shows as selected`);
      t.ok(!btn.parentElement.hidden, `${id}'s chapter is open`);
      const section = doc.getElementById(`section-${id}`);
      if (section) {
        t.ok(!section.classList.contains('hidden'), `${id}'s own section shows`);
        t.ok(after(section, sd), `${id}'s own fields come before supply and demand`);
        t.ok(after(section, axes), `${id}'s own fields come before the axis settings`);
      }
      t.ok(doc.querySelectorAll('[id^="section-"]:not(.hidden)').length <= 1, `${id} shows one section`);
    });
  });

  await pageTest('page', 'Run Auto-Tests runs and leaves the page as it found it', '', '', async (app, t) => {
    const { doc, win } = app;
    doc.getElementById('goodName').value = 'typed by hand';
    win.render();
    const type = app.current();
    const before = preview(app).outerHTML;
    const result = win.runAllTests();
    t.ok(result.total > 0, 'it ran something');
    t.ok(!brokenRows(result).length, `failed: ${brokenRows(result).join(' / ')}`);
    t.ok(doc.getElementById('testResults').textContent.startsWith(`${result.passed}/${result.total} passed`), 'the result shows on the page');
    t.ok(app.current() === type, 'the selected type is back');
    t.ok(doc.getElementById('goodName').value === 'typed by hand', 'typed values are back');
    t.ok(preview(app).outerHTML === before, 'the same graph is on screen');
  });

  await pageTest('page', 'axis titles override every type, on screen and in exports, and clear back to its own', '', '', async (app, t) => {
    const { doc, win } = app;
    const x = doc.getElementById('xAxisTitleInput'), y = doc.getElementById('yAxisTitleInput');
    buttons(app).forEach(btn => {
      const id = btn.dataset.type;
      btn.click();
      const own = panelsIn(preview(app)).map(axisTitles);
      x.value = 'Hours'; y.value = 'Wage';
      x.dispatchEvent(new win.Event('input', { bubbles: true }));
      panelsIn(preview(app)).forEach(panel => {
        const [xt, yt] = axisTitles(panel);
        t.ok(xt === 'Hours' && yt === 'Wage', `${id} shows "${xt}" and "${yt}"`);
      });
      const exported = exportedSvg(app);
      t.ok(exported.includes('>Hours<') && exported.includes('>Wage<'), `${id}'s export has the titles`);
      x.value = ''; y.value = '';
      x.dispatchEvent(new win.Event('input', { bubbles: true }));
      t.ok(JSON.stringify(panelsIn(preview(app)).map(axisTitles)) === JSON.stringify(own), `${id} gets its own titles back when cleared`);
    });
  });

  await pageTest('page', 'on a phone nothing scrolls sideways and tap targets are big enough', '', '', async (app, t) => {
    const { doc } = app;
    buttons(app).forEach(btn => {
      btn.click();
      const wide = doc.documentElement.scrollWidth;
      t.ok(wide <= 360, `${btn.dataset.type} makes the page ${wide}px wide on a 360px screen`);
      t.ok(doc.getElementById('preview-column').getBoundingClientRect().top < doc.getElementById('form-column').getBoundingClientRect().top, `${btn.dataset.type}: the graph comes first`);
    });
    const small = [...doc.querySelectorAll('.graph-type-btn, .chapter-tab, #export-first, #copyLinkBtn')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 36);
    t.ok(!small.length, `small tap targets: ${small.map(e => e.textContent)}`);
  }, 360);

  await pageTest('page', 'every control has a name, and every type\'s preview has a text alternative', '', '', async (app, t) => {
    const { doc, win } = app;
    [...doc.querySelectorAll('input, select')].forEach(e => {
      const named = e.getAttribute('aria-label') || (e.labels && e.labels.length && e.labels[0].textContent.trim());
      t.ok(named, `${e.id || e.outerHTML.slice(0, 40)} has no label`);
    });
    doc.querySelectorAll('.toggle-group').forEach(g => t.ok(g.getAttribute('role') === 'group' && g.getAttribute('aria-label'), 'toggle group named'));
    doc.querySelectorAll('button').forEach(b => t.ok(b.type === 'button', `"${b.textContent}" should be type=button`));
    win.pickerEntries().forEach(entry => {
      win.selectType(entry.id);
      const svg = preview(app);
      const alt = svg.getAttribute('aria-label') || '';
      t.ok(svg.getAttribute('role') === 'img', `${entry.id}: role`);
      t.ok(alt.startsWith(entry.label), `${entry.id}: alt is "${alt}"`);
      const readout = doc.getElementById('graph-readout').textContent.replace(/\s{2,}\|\s{2,}/g, '; ');
      t.ok(!readout || alt.includes(readout), `${entry.id}: alt lacks the readout: "${alt}"`);
    });
  });

  await pageTest('page', 'the chapter rail works from the keyboard', '', '', async (app, t) => {
    const { doc, win } = app;
    const tabs = () => [...doc.querySelectorAll('.chapter-tab')];
    const press = key => doc.activeElement.dispatchEvent(new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    const open = () => tabs().find(tab => tab.getAttribute('aria-selected') === 'true');
    const type = app.current();
    t.ok(tabs().length > 1, 'more than one chapter');
    t.ok(tabs().filter(tab => tab.tabIndex === 0).length === 1, 'one chapter is the single Tab stop');
    const start = open();
    start.focus();
    t.ok(doc.activeElement === start, 'focus on the open chapter');
    press('Home');
    t.ok(doc.activeElement === tabs()[0] && open() === tabs()[0], 'Home goes to the first chapter and opens it');
    press('ArrowRight');
    t.ok(doc.activeElement === tabs()[1] && open() === tabs()[1], 'right arrow moves on and opens it');
    t.ok(!doc.getElementById(tabs()[1].getAttribute('aria-controls')).hidden, 'its types show');
    t.ok(doc.getElementById(tabs()[0].getAttribute('aria-controls')).hidden, 'the last chapter\'s types hide');
    t.ok(tabs()[1].tabIndex === 0 && tabs()[0].tabIndex === -1, 'the Tab stop moves with it');
    press('End');
    t.ok(doc.activeElement === tabs()[tabs().length - 1], 'End goes to the last chapter');
    press('ArrowRight');
    t.ok(doc.activeElement === tabs()[0], 'right arrow wraps');
    press('ArrowLeft');
    t.ok(doc.activeElement === tabs()[tabs().length - 1], 'left arrow wraps');
    t.ok(app.current() === type, 'browsing chapters doesn\'t change the graph');
  });

  await pageTest('page', 'the page itself: no Tailwind, jszip kept, a link back to Teaching', '', '', async (app, t) => {
    const html = await (await fetch('../../econ-graph-generator.html')).text();
    t.ok(!html.includes('tailwindcss'), 'Tailwind is gone');
    t.ok(html.includes('jszip.min.js'), 'jszip stays');
    const link = app.doc.querySelector('a[href="/teaching/"]');
    t.ok(link && link.textContent.includes('Teaching'), 'link back to Teaching');
  });

  // ---- Form and preview, on types whose shape is known ----

  await pageTest('form and preview', 'axis title details: a bar per panel, placeholders, and dropping the prefix', FIXTURE, '', async (app, t) => {
    const { doc, win } = app;
    const x = doc.getElementById('xAxisTitleInput');
    win.selectType('fixture-panels');
    t.ok(x.placeholder === 'Market quantity', `placeholder is "${x.placeholder}"`);
    t.ok(!doc.getElementById('axisTitleHint').classList.contains('hidden'), 'multi-panel graphs explain the bar');
    t.ok(panelsIn(preview(app)).map(p => axisTitles(p)[0]).join() === 'Market quantity,Firm quantity', 'each panel keeps its own title');
    x.value = 'Hours | Wage';
    win.render();
    t.ok(panelsIn(preview(app)).map(p => axisTitles(p)[0]).join() === 'Hours,Wage', 'a bar gives each panel its own');
    x.value = ' | Wage';
    win.render();
    t.ok(panelsIn(preview(app)).map(p => axisTitles(p)[0]).join() === 'Market quantity,Wage', 'a blank side keeps the type\'s title');
    x.value = '';
    win.selectType('fixture-market');
    t.ok(doc.getElementById('axisTitleHint').classList.contains('hidden'), 'single panels don\'t mention the bar');
    // Hours on the Y axis shouldn't have dollar signs on it
    const ticks = () => [...preview(app).querySelectorAll('.axes text')].map(e => e.textContent).filter(s => /^\D?\d/.test(s));
    t.ok(ticks().some(s => s.startsWith('$')), 'dollar ticks by default');
    doc.getElementById('yNoPrefix').checked = true;
    win.render();
    t.ok(!ticks().some(s => s.startsWith('$')), 'no dollar ticks once it isn\'t money');
  });

  await pageTest('form and preview', 'blank graph paper, drawn by exports.js, takes the same axis boxes as every type', '', '', async (app, t) => {
    const { doc, win } = app;
    win.selectType('graph-paper');
    const ticks = () => [...preview(app).querySelectorAll('.axes text')].map(e => e.textContent).filter(s => /^\D?\d/.test(s));
    t.ok(ticks().some(s => s.startsWith('$')), 'its own prefix by default');
    doc.getElementById('xAxisTitleInput').value = 'Hours';
    doc.getElementById('yNoPrefix').checked = true;
    win.render();
    const [x, y] = axisTitles(preview(app).querySelector('svg'));
    t.ok(x === 'Hours', `x axis says ${x}`);
    t.ok(y === 'Price', `a blank box keeps its own y title, not ${y}`);
    t.ok(!ticks().some(s => s.startsWith('$')), 'no prefix once it isn\'t money');
  });

  await pageTest('form and preview', 'a type can say what its range fields measure, and the next type goes back', FIXTURE, '', async (app, t) => {
    const { doc, win } = app;
    const label = id => doc.getElementById(id).textContent;
    win.selectType('fixture-panels');
    t.ok(label('lbl-qtyMin') === 'Fixture X Min', `says ${label('lbl-qtyMin')}`);
    t.ok(label('lbl-priceStep') === 'Fixture Y Tick Step', `says ${label('lbl-priceStep')}`);
    win.selectType('fixture-market');
    t.ok(label('lbl-qtyMin') === 'Qty Min', `says ${label('lbl-qtyMin')}`);
    t.ok(label('lbl-priceStep') === 'Price Tick Step', `says ${label('lbl-priceStep')}`);
  });

  await pageTest('form and preview', 'a multi-panel graph gets the full page width, and a single panel goes back', FIXTURE, '', async (app, t) => {
    const { doc, win } = app;
    const layout = doc.getElementById('main-layout');
    win.selectType('fixture-panels');
    t.ok(layout.classList.contains('layout-wide'), 'wide layout on');
    const box = preview(app).getBoundingClientRect();
    t.ok(box.width / 2 >= 500, `each panel is only ${Math.round(box.width / 2)}px wide`);
    t.ok(doc.getElementById('preview-column').getBoundingClientRect().top < doc.getElementById('form-column').getBoundingClientRect().top, 'the graph sits above the form');
    t.ok(preview(app).viewBox.baseVal.width === 2 * W, 'panels stay side by side');
    win.selectType('fixture-market');
    t.ok(!layout.classList.contains('layout-wide'), 'wide layout off');
    t.ok(doc.getElementById('preview-column').getBoundingClientRect().left > doc.getElementById('form-column').getBoundingClientRect().left, 'back to two columns');

    // Three in a row would be too small on screen, so they wrap at two. The export keeps its row.
    win.selectType('fixture-3-row');
    t.ok(preview(app).getAttribute('viewBox') === `0 0 ${2 * W} ${2 * H}`, `three panels: viewBox ${preview(app).getAttribute('viewBox')}`);
    t.ok(preview(app).getBoundingClientRect().width / 2 >= 500, 'each is wide enough to read');
    t.ok(exportedSvg(app).includes(`viewBox="0 0 ${3 * W} ${H}"`), 'the export keeps them in one row');

    // A grid is taller than the window, so it can't hold still or fit under a height limit
    win.selectType('fixture-4-grid');
    t.ok(layout.classList.contains('layout-wide') && layout.classList.contains('layout-tall'), 'tall layout on');
    t.ok(preview(app).getBoundingClientRect().width / 2 >= 500, `each grid panel is ${Math.round(preview(app).getBoundingClientRect().width / 2)}px wide`);
    t.ok(win.getComputedStyle(doc.getElementById('preview-column')).position === 'static', 'it scrolls with the page');
    win.selectType('fixture-panels');
    t.ok(!layout.classList.contains('layout-tall'), 'tall layout off');
    t.ok(win.getComputedStyle(doc.getElementById('preview-column')).position === 'sticky', 'one row of panels stays in view while the form scrolls');

    // The debug overlay marks up each panel, in that panel's coordinates
    doc.getElementById('debugOverlay').checked = true;
    win.render();
    t.ok(preview(app).querySelectorAll(':scope > svg > .debug-overlay').length === 2, 'one debug overlay per panel');
    doc.getElementById('debugOverlay').checked = false;
    win.render();
    t.ok(!preview(app).querySelector('.debug-overlay'), 'and it comes off');
  });

  await pageTest('form and preview', 'on a phone panels stack, and exports keep their layout', FIXTURE, '', async (app, t) => {
    app.win.selectType('fixture-panels');
    t.ok(preview(app).viewBox.baseVal.width === W && preview(app).viewBox.baseVal.height === 2 * H, `preview viewBox is ${preview(app).getAttribute('viewBox')}`);
    t.ok(exportedSvg(app).includes(`viewBox="0 0 ${2 * W} ${H}"`), 'the export is still side by side');
    t.ok(app.win.getComputedStyle(app.doc.getElementById('preview-column')).position === 'static', 'stacked panels scroll with the page');
  }, 360);

  await pageTest('form and preview', 'the text alternative says what the graph is and what it shows', FIXTURE, '', async (app, t) => {
    const { win } = app;
    const alt = () => preview(app).getAttribute('aria-label');
    win.selectType('fixture-market');
    t.ok(alt().startsWith('Fixture Market graph'), `alt: ${alt()}`);
    t.ok(alt().includes('Equilibrium: Q = 175, P = $7'), `alt lacks the readout: ${alt()}`);
    t.ok(alt().includes('X axis: Fixture quantity') && alt().includes('Y axis: Fixture price'), `alt lacks the axes: ${alt()}`);
    win.selectType('fixture-panels');
    t.ok(alt().startsWith('Fixture Panels: Market: Firm graph'), `alt: ${alt()}`);
    // A value's own bars, as in Ed = | -3.33 |, aren't the bar between rows
    t.ok(alt().includes('Size: | 5 |; Midpoint: 5'), `alt: ${alt()}`);
    const exportAlt = win.eval('EconExports.finishedSVG()').alt;
    t.ok(exportAlt.includes('Size: | 5 |; Midpoint: 5'), `export alt: ${exportAlt}`);
  });

  // ---- Save and share ----

  const roundTrip = (query, label, ids) => pageTest('save and share', `${label}: a link and a file reopen each type exactly`, query, '', async (app, t) => {
    const all = ids(app);
    t.ok(all.length > 0, 'there are types to try');
    const plans = all.map(id => {
      app.win.selectType(id);
      perturb(app);
      const link = app.win.shareLink();
      return { id, hash: link.slice(link.indexOf('#')), want: exportedSvg(app), file: JSON.stringify(app.win.captureState()) };
    });
    const checkOne = async ({ id, hash, want, file }) => {
      // A fresh page opened at the link
      const opened = await openApp(query, hash);
      t.ok(opened.current() === id, `${id}: link opened ${opened.current()}`);
      t.ok(exportedSvg(opened) === want, `${id}: the link drew a different graph`);
      // The same page, already showing something else, opening the file
      opened.win.selectType(all[(all.indexOf(id) + 1) % all.length]);
      opened.doc.getElementById('annotationText').value = 'left over';
      opened.doc.getElementById('showGrid').checked = true;
      t.ok(opened.win.loadGraphText(file), `${id}: the file was refused`);
      t.ok(opened.current() === id, `${id}: file opened ${opened.current()}`);
      t.ok(exportedSvg(opened) === want, `${id}: the file drew a different graph`);
      (opened.win.__errors || []).forEach(message => t.ok(false, `${id}: ${message}`));
      opened.frame.remove();
    };
    for (let i = 0; i < plans.length; i += 4) await Promise.all(plans.slice(i, i + 4).map(checkOne));
  });
  await roundTrip('', 'every type on the page', typeIds);
  await roundTrip(FIXTURE, 'hand-written types', app => typeIds(app).filter(id => id.startsWith('fixture-')));

  await pageTest('save and share', 'the address bar follows the graph, and an untouched page keeps a plain URL', FIXTURE, '', async (app, t) => {
    const { doc, win } = app;
    win.syncUrl();
    t.ok(win.location.hash === '', 'no fragment on an untouched page');
    doc.getElementById('s0_p2').value = 11;
    win.render();
    win.syncUrl();
    let state = decodeGraphState(win.location.hash);
    t.ok(state && state.type === 'fixture-market' && state.fields.s0_p2 === '11', `fragment is ${win.location.hash}`);
    t.ok(!('fixture-kinds__top' in state.fields), 'other types\' fields stay out of the link');
    t.ok(!('debugOverlay' in state.fields), 'the debug overlay stays out of the link');
    t.ok(!('qtyMax' in state.fields), 'an auto-fitted range stays out of the link');
    doc.getElementById('autoRange').checked = false;
    win.syncUrl();
    t.ok('qtyMax' in decodeGraphState(win.location.hash).fields, 'a hand-set range goes in');
    win.selectType('fixture-odd');
    win.syncUrl();
    state = decodeGraphState(win.location.hash);
    t.ok(state.type === 'fixture-odd' && !('s0_p2' in state.fields), 'curves a type doesn\'t use stay out too');
    t.ok('goodName' in state.fields, 'but a hidden label it does use stays in');
    win.selectType('fixture-market');
    doc.getElementById('autoRange').checked = true;
    doc.getElementById('s0_p2').value = 12;
    win.render();
    win.syncUrl();
    t.ok(win.location.hash === '', 'back to defaults, back to a plain URL');
    doc.getElementById('s0_p2').value = 13;
    win.render();
    t.ok(win.location.hash === '', 'the address bar waits for typing to pause');
    await tick(400);
    t.ok(win.location.hash.includes('s0_p2=13'), 'then catches up');
  });

  await pageTest('save and share', 'a control another script adds as the page finishes loading counts too', FIXTURE, '', async (app, t) => {
    const late = app.doc.getElementById('fixture-late');
    t.ok(late, 'the control is there');
    app.win.syncUrl();
    t.ok(app.win.location.hash === '', 'it doesn\'t stop an untouched page keeping a plain URL');
    late.value = 'b';
    const link = app.win.shareLink();
    const opened = await openApp(FIXTURE, link.slice(link.indexOf('#')));
    t.ok(opened.doc.getElementById('fixture-late').value === 'b', 'a link restores it');
    opened.doc.getElementById('fixture-late').value = 'b';
    opened.win.applyState(decodeGraphState('#type=fixture-kinds'));
    t.ok(opened.doc.getElementById('fixture-late').value === 'a', 'and it has a default to go back to');
    opened.frame.remove();
  });

  // The theme lives partly in this browser's storage, so these put back whatever was there
  const withRememberedTheme = async (theme, run) => {
    const before = localStorage.getItem('econGraphTheme');
    localStorage.setItem('econGraphTheme', theme);
    try { await run(); } finally {
      if (before === null) localStorage.removeItem('econGraphTheme');
      else localStorage.setItem('econGraphTheme', before);
    }
  };
  const SUPPLY_COLOR = /#c0392b/i;

  await withRememberedTheme('color', () => pageTest('save and share', 'a link that says black and white changes the graph and its export, not just the dropdown', FIXTURE, '#type=fixture-market&exp-theme=bw', async (app, t) => {
    t.ok(app.doc.getElementById('exp-theme').value === 'bw', 'the dropdown says so');
    t.ok(app.win.eval('EconThemes.current()') === 'bw', 'the theme agrees');
    t.ok(!SUPPLY_COLOR.test(preview(app).outerHTML), 'the preview has no colored curve');
    t.ok(!SUPPLY_COLOR.test(exportedSvg(app)), 'nor does its export');
  }));

  await withRememberedTheme('bw', () => pageTest('save and share', 'a link that says color beats black and white remembered from last time', FIXTURE, '#type=fixture-market&exp-theme=color', async (app, t) => {
    t.ok(app.win.eval('EconThemes.current()') === 'color', 'the theme follows the link');
    t.ok(SUPPLY_COLOR.test(preview(app).outerHTML), 'the preview is in color');
    t.ok(localStorage.getItem('econGraphTheme') === 'bw', 'and opening a link doesn\'t change what\'s remembered');
  }));

  await withRememberedTheme('color', () => pageTest('save and share', 'picking a theme from the dropdown applies it and remembers it', FIXTURE, '', async (app, t) => {
    const picker = app.doc.getElementById('exp-theme');
    picker.value = 'bw';
    picker.dispatchEvent(new app.win.Event('change', { bubbles: true }));
    t.ok(!SUPPLY_COLOR.test(preview(app).outerHTML), 'the preview changed');
    t.ok(localStorage.getItem('econGraphTheme') === 'bw', 'it\'s remembered');
  }));

  await pageTest('save and share', 'editing the fragment by hand reopens that graph', FIXTURE, '', async (app, t) => {
    app.win.location.hash = '#type=fixture-kinds&fixture-kinds__top=11';
    await new Promise(resolve => app.win.addEventListener('hashchange', () => setTimeout(resolve, 0), { once: true }));
    t.ok(app.current() === 'fixture-kinds', 'type');
    t.ok(app.doc.getElementById('fixture-kinds__top').value === '11', 'value');
  });

  await pageTest('save and share', 'opening a graph clears what was on the page before it', FIXTURE, '', async (app, t) => {
    const { doc, win } = app;
    win.selectType('fixture-kinds');
    const clean = exportedSvg(app);
    const state = win.captureState();
    t.ok(!('annotationText' in state.fields) && !('xAxisTitleInput' in state.fields), 'blank boxes stay out of the state');
    win.selectType('fixture-market');
    doc.getElementById('annotationText').value = 'left over';
    doc.getElementById('xAxisTitleInput').value = 'left over';
    doc.getElementById('s0_p1').value = 3;
    doc.getElementById('symbolicAxes').checked = true;
    win.setToggle('fixture-kinds____mode', 'question');
    win.applyState(state);
    t.ok(doc.getElementById('annotationText').value === '', 'annotation cleared');
    t.ok(doc.getElementById('xAxisTitleInput').value === '', 'axis title cleared');
    t.ok(exportedSvg(app) === clean, 'and the graph is the one that was saved');
    // A hand-written link names only what it changes, and everything else goes back to defaults
    doc.getElementById('annotationText').value = 'left over';
    win.applyState(decodeGraphState('#type=fixture-kinds'));
    t.ok(exportedSvg(app) === clean, 'a bare link lands on the defaults too');
  });

  await pageTest('save and share', 'a short hand-written link fills the rest with defaults', FIXTURE, '#type=fixture-kinds', async (app, t) => {
    t.ok(app.current() === 'fixture-kinds', 'opened that graph');
    t.ok(app.doc.getElementById('fixture-kinds__top').value === '10', 'defaults everywhere else');
    t.ok(preview(app).querySelector('.axes'), 'drew');
  });

  await pageTest('save and share', 'a link to a type that doesn\'t exist says so and shows the default', FIXTURE, '#type=no-such-graph', async (app, t) => {
    t.ok(app.current() === 'fixture-market', 'default type');
    t.ok(preview(app).querySelector('.axes'), 'drew');
    t.ok(app.doc.getElementById('shareStatus').textContent.includes('no-such-graph'), 'says what went wrong');
  });

  await pageTest('save and share', 'a hostile link can only ever become text', FIXTURE, `#type=fixture-market&goodName=${encodeURIComponent('<img src=x onerror="window.__pwned=1">')}&annotationText=${encodeURIComponent('<script>window.__pwned=1<\/script>')}&fontFamily=${encodeURIComponent('Arial;}</style><script>window.__pwned=1<\/script>')}&loadFile=x&debugOverlay=1&__proto__=1`, async (app, t) => {
    await tick(50);
    t.ok(app.current() === 'fixture-market', 'opened');
    t.ok(app.win.__pwned === undefined, 'nothing ran');
    t.ok(!app.doc.querySelector('#svgPreview img, #svgPreview script'), 'nothing was injected');
    t.ok(preview(app).textContent.includes('<script>'), 'the text shows as text');
    t.ok(app.doc.getElementById('fontFamily').value === 'Arial', 'a dropdown ignores values it doesn\'t offer');
    t.ok(!app.doc.getElementById('debugOverlay').checked, 'links can\'t turn on the debug overlay');
    app.win.runAllTests();
    t.ok(app.win.__pwned === undefined, 'nothing ran through the test results either');
  });

  await pageTest('save and share', 'a bad file is refused without touching the graph', FIXTURE, '', async (app, t) => {
    const { win, doc } = app;
    const before = preview(app).outerHTML;
    ['not json at all', '[]', '{}', 'null', JSON.stringify({ app: 'something-else', type: 'fixture-kinds', fields: {} }), JSON.stringify({ app: 'econ-graph-generator', type: 'fixture-kinds' }), JSON.stringify({ app: 'econ-graph-generator', type: 'no-such-graph', fields: {} })].forEach(text => {
      t.ok(win.loadGraphText(text) === false, `accepted ${text}`);
      t.ok(doc.getElementById('shareStatus').textContent.length > 0, `said nothing about ${text}`);
      t.ok(preview(app).outerHTML === before, `changed the graph for ${text}`);
    });
    t.ok(win.loadGraphText(JSON.stringify({ app: 'econ-graph-generator', version: 99, type: 'fixture-kinds', fields: {} })), 'a newer file still opens');
    t.ok(doc.getElementById('shareStatus').textContent.includes('newer'), 'and says so');
  });

  await pageTest('save and share', 'the Save, Open, and Copy link buttons work', FIXTURE, '', async (app, t) => {
    const { win, doc } = app;
    doc.getElementById('s0_p2').value = 11;
    win.render();
    const want = exportedSvg(app);

    // Save: catch the download instead of letting it happen
    let saved = null, savedName = '';
    const realCreate = win.URL.createObjectURL;
    win.URL.createObjectURL = blob => { saved = blob; return realCreate.call(win.URL, blob); };
    const realClick = win.HTMLAnchorElement.prototype.click;
    win.HTMLAnchorElement.prototype.click = function () { savedName = this.download; };
    doc.getElementById('saveFileBtn').click();
    win.URL.createObjectURL = realCreate;
    win.HTMLAnchorElement.prototype.click = realClick;
    t.ok(savedName === 'econ-graph-fixture-market.json', `saved as ${savedName}`);
    const text = await saved.text();
    t.ok(JSON.parse(text).fields.s0_p2 === '11', 'the file holds the graph');

    // Open: hand the same file to the real file input
    win.selectType('fixture-odd');
    const transfer = new win.DataTransfer();
    transfer.items.add(new win.File([text], 'econ-graph-fixture-market.json', { type: 'application/json' }));
    const input = doc.getElementById('loadFile');
    input.files = transfer.files;
    input.dispatchEvent(new win.Event('change', { bubbles: true }));
    await tick(100);
    t.ok(app.current() === 'fixture-market', 'the file opened');
    t.ok(exportedSvg(app) === want, 'and drew the same graph');
    t.ok(input.value === '', 'the same file can be opened again');

    // Copy link falls back to showing the link when the clipboard says no
    Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true });
    doc.getElementById('copyLinkBtn').click();
    await tick(20);
    t.ok(doc.getElementById('shareStatus').textContent.includes('#type=fixture-market'), 'shows the link');
    let copied = '';
    Object.defineProperty(win.navigator, 'clipboard', { value: { writeText: value => { copied = value; return Promise.resolve(); } }, configurable: true });
    doc.getElementById('copyLinkBtn').click();
    await tick(20);
    t.ok(copied.includes('#type=fixture-market') && copied.includes('s0_p2=11'), `copied ${copied.slice(0, 60)}`);
  });

  // ---- A hand-written type with `replaces`, the default type among them ----

  const replacedChecks = async (app, t) => {
    const { doc, win } = app;
    t.ok(app.current() === 'fixture-market', `the page opened on ${app.current()}`);
    const active = doc.querySelector('.graph-type-btn.active');
    t.ok(active && active.dataset.type === 'fixture-market', 'its button is the selected one');
    t.ok(!active.parentElement.hidden, 'its chapter is open');
    t.ok(!doc.getElementById('section-fixture-market').classList.contains('hidden'), 'its form shows');
    t.ok(doc.getElementById('sd-inputs').style.display !== 'none', 'it uses the shared curves');
    t.ok(axisTitles(preview(app))[0] === 'Fixture quantity', 'the preview is its graph');
    t.ok(doc.getElementById('graph-readout').textContent.includes('Q = 175'), 'with its readout');
    t.ok(doc.getElementById('eqDisplay').textContent === 'Q = 175, P = $7', `the shared equilibrium box says ${doc.getElementById('eqDisplay').textContent}`);

    const ids = typeIds(app);
    ['supply-demand', 'tax', 'shift', 'fixture-old'].forEach(id => t.ok(!ids.includes(id), `${id} should be gone from the picker`));
    t.ok(doc.querySelectorAll('[id="section-fixture-reuse"]').length === 1, 'a type reusing a section id has one form section');
    t.ok(doc.getElementById('section-fixture-reuse').querySelector('[id="fixture-reuse__top"]'), 'and it\'s the registered one');
    t.ok(!doc.getElementById('fixtureReuseOld'), 'the old one is gone');
    t.ok(chapterOf(app, 'fixture-odd') === 'Other', 'unmatched group goes under Other');
    t.ok(chapterOf(app, 'fixture-no-group') === 'Other', 'no group goes under Other');
    t.ok(chapterOf(app, 'fixture-kinds') === 'Taxes and Price Controls', 'tolerant grouping');
    t.ok(chapterNames(app).at(-1) === 'Other', 'Other comes last');

    // Every button still works
    buttons(app).forEach(btn => {
      btn.click();
      t.ok(preview(app) && preview(app).querySelector('svg, .axes'), `${btn.dataset.type} drew`);
    });

    // Run Auto-Tests
    win.selectType('fixture-kinds');
    const before = preview(app).outerHTML;
    const result = win.runAllTests();
    t.ok(!brokenRows(result).length, `failed: ${brokenRows(result).join(' / ')}`);
    t.ok(result.results.some(r => r.msg.includes('fixture-market')), 'covers the replacement');
    t.ok(doc.getElementById('testResults').textContent.startsWith(`${result.passed}/${result.total} passed`), 'shows on the page');
    t.ok(app.current() === 'fixture-kinds' && preview(app).outerHTML === before, 'and leaves the page as it found it');

    // A preset reaches every kind of field
    const preset = [...doc.querySelectorAll('#section-fixture-kinds .toggle-btn:not([data-field])')].find(b => b.textContent === 'Tall');
    preset.click();
    t.ok(doc.getElementById('fixture-kinds__top').value === '20', 'number');
    t.ok(doc.getElementById('fixture-kinds__who').value === 'b', 'select');
    t.ok(!doc.getElementById('fixture-kinds__show').checked, 'checkbox');
    t.ok(win.toggleVal('fixture-kinds__kind') === 'b', 'toggle');
    t.ok(!preset.classList.contains('active'), 'a preset button doesn\'t stick');
  };

  await pageTest('replaces', 'a page whose default type was replaced', FIXTURE, '', replacedChecks);

  for (const [hash, want] of [['#type=supply-demand', 'fixture-market'], ['#type=tax', 'fixture-kinds'], ['#type=shift', 'fixture-new'], ['#type=fixture-old', 'fixture-new']]) {
    await pageTest('replaces', `an old link ${hash} opens ${want}`, FIXTURE, hash, async (app, t) => {
      t.ok(app.current() === want, `opened ${app.current()}`);
      t.ok(preview(app).querySelector('.axes'), 'drew');
    });
  }

  await pageTest('replaces', 'with no fixture, the page opens on a real type', '', '', async (app, t) => {
    t.ok(registry(app).get(app.current()), `opened ${app.current()}`);
    t.ok(preview(app).querySelector('.axes'), 'drew');
    t.ok(typeIds(app).length === app.win.pickerEntries().length, 'lists every type');
    t.ok(app.win.buildSVG({ ...app.win.getConfig(), type: 'no-such-type' }).querySelector('.axes'), 'a type nothing knows draws empty axes rather than throwing');
    const result = app.win.runAllTests();
    t.ok(result.total > 0 && !brokenRows(result).length, `Run Auto-Tests: ${brokenRows(result).join(' / ')}`);
  });

  // ---- tests/run.js, without Node ----

  await new Promise(resolve => {
    const failures = [];
    const worker = new Worker('run-in-worker.js');
    const name = 'tests/run.js passes with no page and no browser globals, under stand-ins for fs, path, vm, and process';
    const finish = () => { worker.terminate(); report({ type: 'run.js', name, failures }); resolve(); };
    const timer = setTimeout(() => { failures.push('timed out'); finish(); }, 20000);
    worker.onerror = e => { clearTimeout(timer); failures.push(`worker error: ${e.message}`); finish(); };
    worker.onmessage = e => {
      clearTimeout(timer);
      const { code, log, error } = e.data;
      const expected = runCoreTests().length + GraphTypes.runEconTests().length;
      const last = log[log.length - 1] || '';
      if (code !== 0) failures.push(`exit code ${code}: ${error || log.filter(line => !line.startsWith('ok')).join(' / ')}`);
      if (last.trim() !== `${expected}/${expected} passed`) failures.push(`last line was "${last.trim()}", expected ${expected}/${expected} passed`);
      finish();
    };
  });
}
