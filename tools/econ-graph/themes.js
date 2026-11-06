// ==============================================================
// THEMES
// A theme rewrites a finished SVG in place, so it works for every graph type without
// knowing how the type draws itself. buildSVG is wrapped here, the way debug.js wraps
// render, so the preview and every export go through the chosen theme.
// ==============================================================

const EconThemes = (() => {
  const THEMES = [
    { id: 'color', label: 'Color' },
    { id: 'bw', label: 'Black and white (print)' },
    { id: 'slides', label: 'Slides (heavy lines, large text)' },
  ];
  const STORE_KEY = 'econGraphTheme';

  let remembered = 'color';
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (THEMES.some(t => t.id === saved)) remembered = saved;
  } catch (e) { /* no storage in this window; the default theme is fine */ }

  // The export panel's dropdown decides once it's on the page, so a link or saved file that sets it takes effect
  const picker = () => (typeof document === 'undefined' ? null : document.getElementById('exp-theme'));
  const current = () => { const e = picker(); return e ? e.value : remembered; };

  // One hatch per region, each with a native equivalent: an SVG <pattern>, a PowerPoint
  // preset, and a TikZ pattern from the patterns library.
  const HATCH = {
    cs: { ppt: 'wdUpDiag', tikz: 'north east lines', size: 10, rotate: 45, lines: [[0, 0, 0, 10]] },
    ps: { ppt: 'wdDnDiag', tikz: 'north west lines', size: 10, rotate: -45, lines: [[0, 0, 0, 10]] },
    dwl: { ppt: 'diagCross', tikz: 'crosshatch', size: 9, rotate: 45, lines: [[0, 0, 0, 9], [0, 0, 9, 0]] },
    revenue: { ppt: 'narHorz', tikz: 'horizontal lines', size: 7, lines: [[0, 3.5, 7, 3.5]] },
    cost: { ppt: 'narVert', tikz: 'vertical lines', size: 7, lines: [[3.5, 0, 3.5, 7]] },
    profit: { ppt: 'dotGrid', tikz: 'dots', size: 8, dots: [[4, 4, 1.5]] },
    loss: { ppt: 'smGrid', tikz: 'grid', size: 7, lines: [[0, 0, 7, 0], [0, 0, 0, 7]] },
    gain: { ppt: 'openDmnd', tikz: 'crosshatch dots', size: 12, dots: [[3, 3, 1.3], [9, 9, 1.3]] },
    neutral: { ppt: 'horzBrick', tikz: 'bricks', size: 12, lines: [[0, 0, 12, 0], [0, 6, 12, 6], [0, 0, 0, 6], [6, 6, 6, 12]] },
  };

  // Curves that were colors become these patterns, in the order the graph draws them
  const CURVE_DASHES = ['', '12,6', '3,4', '14,4,3,4', '14,4,3,4,3,4', '20,6', '6,3'];

  const attrNum = (node, name) => parseFloat(node.getAttribute(name)) || 0;

  function canvasSize(svg) {
    const box = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    if (box.length === 4 && box[2] > 0 && box[3] > 0) return { w: box[2], h: box[3] };
    return { w: attrNum(svg, 'width') || W, h: attrNum(svg, 'height') || H };
  }

  function rgbOf(color) {
    let hex = String(color || '').trim().replace('#', '');
    if (hex.length === 3) hex = hex.replace(/./g, ch => ch + ch);
    if (!/^[0-9a-f]{6}$/i.test(hex)) return null;
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  }
  const isChromatic = color => {
    const rgb = rgbOf(color);
    return !!rgb && Math.max(...rgb) - Math.min(...rgb) > 30;
  };
  const isWhite = color => /^(white|#fff|#ffffff)$/i.test(String(color || '').trim());
  const isPaint = color => !!color && color !== 'none' && color !== 'transparent';

  // The region a shape shades. A raw translucent shape that didn't go through shade() is
  // matched to a region by color.
  function regionOf(node) {
    const named = node.getAttribute('data-region');
    if (named) return HATCH[named] ? named : 'neutral';
    if (!['polygon', 'path', 'rect'].includes(node.localName)) return null;
    const fill = (node.getAttribute('fill') || '').toLowerCase();
    if (!isPaint(fill) || isWhite(fill) || fill.startsWith('url(')) return null;
    const opacity = node.hasAttribute('opacity') ? attrNum(node, 'opacity') : 1;
    if (opacity <= 0 || opacity >= 1) return null;
    return Object.keys(REGIONS).find(k => REGIONS[k].color.toLowerCase() === fill) || 'neutral';
  }

  function hatchPattern(region) {
    const hatch = HATCH[region];
    const p = el('pattern', {
      id: `hatch-${region}`, width: hatch.size, height: hatch.size, patternUnits: 'userSpaceOnUse',
      ...(hatch.rotate ? { patternTransform: `rotate(${hatch.rotate})` } : {}),
    });
    el('rect', { x: 0, y: 0, width: hatch.size, height: hatch.size, fill: 'white' }, p);
    (hatch.lines || []).forEach(([x1, y1, x2, y2]) => el('line', { x1, y1, x2, y2, stroke: '#000', 'stroke-width': 1.4 }, p));
    (hatch.dots || []).forEach(([cx, cy, r]) => el('circle', { cx, cy, r, fill: '#000' }, p));
    return p;
  }

  function lineLength(node) {
    if (node.localName !== 'line') return Infinity;
    return Math.hypot(attrNum(node, 'x2') - attrNum(node, 'x1'), attrNum(node, 'y2') - attrNum(node, 'y1'));
  }

  // drawVerticalArrow draws a shaft and then short heads that touch its end
  function isArrowShaft(node) {
    const next = node.nextElementSibling;
    if (node.localName !== 'line' || !next || next.localName !== 'line' || lineLength(next) > 12) return false;
    const nx = attrNum(next, 'x2'), ny = attrNum(next, 'y2');
    return (nx === attrNum(node, 'x1') && ny === attrNum(node, 'y1')) || (nx === attrNum(node, 'x2') && ny === attrNum(node, 'y2'));
  }

  function isCurve(node) {
    if (!['line', 'polyline', 'path'].includes(node.localName)) return false;
    if (!isChromatic(node.getAttribute('stroke')) || attrNum(node, 'stroke-width') < 1.8) return false;
    return lineLength(node) >= 60 && !isArrowShaft(node);
  }

  function pointInPolygon(x, y, node) {
    const pts = (node.getAttribute('points') || '').trim().split(/\s+/).map(p => p.split(',').map(Number));
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function blackAndWhite(svg) {
    const defs = el('defs');
    svg.insertBefore(defs, svg.firstChild);
    const hatched = new Set(), regions = [], dashFor = new Map();

    svg.querySelectorAll('polygon, polyline, path, rect, line, circle, ellipse, text').forEach(node => {
      if (node.closest('defs')) return;
      const region = regionOf(node);
      if (region) {
        if (!hatched.has(region)) { defs.appendChild(hatchPattern(region)); hatched.add(region); }
        node.setAttribute('data-region', region);
        node.setAttribute('fill', `url(#hatch-${region})`);
        node.removeAttribute('opacity');
        node.removeAttribute('fill-opacity');
        regions.push(node);
        return;
      }
      if (node.closest('.grid')) { node.setAttribute('stroke', '#ccc'); return; }
      const fill = node.getAttribute('fill');
      if (node.localName === 'text') {
        if (!isWhite(fill)) node.setAttribute('fill', '#000');
        return;
      }
      // A solid colored bar would print as a black block, so it becomes a light gray one with an edge
      if (node.localName === 'rect' && isChromatic(fill)) {
        node.setAttribute('fill', '#ddd');
        if (!isPaint(node.getAttribute('stroke'))) {
          node.setAttribute('stroke', '#000');
          node.setAttribute('stroke-width', 1);
        }
      } else if (isPaint(fill) && !isWhite(fill)) node.setAttribute('fill', '#000');

      const stroke = node.getAttribute('stroke');
      if (!isPaint(stroke) || isWhite(stroke)) return;
      if (isCurve(node)) {
        const key = `${stroke}|${node.getAttribute('stroke-dasharray') || ''}`;
        if (!dashFor.has(key)) dashFor.set(key, CURVE_DASHES[dashFor.size % CURVE_DASHES.length]);
        if (dashFor.get(key)) node.setAttribute('stroke-dasharray', dashFor.get(key));
        else node.removeAttribute('stroke-dasharray');
        node.setAttribute('stroke', '#000');
      } else {
        // Guides stay a dark gray so they read as secondary on a photocopy
        const thinGuide = !isChromatic(stroke) && attrNum(node, 'stroke-width') <= 1 && node.hasAttribute('stroke-dasharray');
        node.setAttribute('stroke', thinGuide ? '#555' : '#000');
      }
    });

    // Text on a hatch needs a solid background. textBg already drew one, invisible.
    svg.querySelectorAll('text').forEach(t => {
      const bg = t.previousElementSibling;
      if (!bg || bg.localName !== 'rect') return;
      const owner = t.closest('svg');
      const x = attrNum(t, 'x'), y = attrNum(t, 'y') - attrNum(t, 'font-size') * 0.35;
      if (regions.some(r => r.closest('svg') === owner && r.localName === 'polygon' && pointInPolygon(x, y, r))) bg.setAttribute('opacity', 1);
    });
  }

  // Grows text around where it already sits: the baseline moves so the text stays centered
  // on the same spot, and any background rectangle grows with it.
  function scaleText(svg, factor) {
    if (!(factor > 0) || factor === 1) return svg;
    const round = n => +n.toFixed(2);
    svg.querySelectorAll('text').forEach(t => {
      if (t.closest('defs')) return;
      const carrier = t.closest('[font-size]');
      const size = carrier ? attrNum(carrier, 'font-size') : 13;
      const next = size * factor;
      const x = attrNum(t, 'x'), y = attrNum(t, 'y');
      t.setAttribute('font-size', round(next));
      if (!t.hasAttribute('transform')) t.setAttribute('y', round(y + 0.35 * (next - size)));
      t.querySelectorAll('tspan').forEach(span => {
        if (span.hasAttribute('dy')) span.setAttribute('dy', round(attrNum(span, 'dy') * factor));
        if (span.hasAttribute('font-size')) span.setAttribute('font-size', round(attrNum(span, 'font-size') * factor));
      });
      const bg = t.previousElementSibling;
      if (bg && bg.localName === 'rect') {
        const shiftY = t.hasAttribute('transform') ? 0 : 0.35 * (next - size);
        bg.setAttribute('x', round(x + (attrNum(bg, 'x') - x) * factor));
        bg.setAttribute('y', round(y + (attrNum(bg, 'y') - y) * factor + shiftY));
        bg.setAttribute('width', round(attrNum(bg, 'width') * factor));
        bg.setAttribute('height', round(attrNum(bg, 'height') * factor));
      }
    });
    return svg;
  }

  function slidesTheme(svg) {
    svg.querySelectorAll('polygon, polyline, path, rect, line, circle, ellipse').forEach(node => {
      if (node.closest('defs') || node.closest('.grid')) return;
      if (node.hasAttribute('stroke-width')) node.setAttribute('stroke-width', attrNum(node, 'stroke-width') * 1.5);
      if (node.localName === 'circle') node.setAttribute('r', attrNum(node, 'r') * 1.25);
    });
    scaleText(svg, 1.25);
  }

  // Tick labels sit between the axis and the y-axis title, whose place is fixed. Past this
  // size in drawing units they run into each other, so no export grows them further.
  const MAX_TICK_UNITS = 19.5, CORE_TICK_UNITS = 11;

  function smallestFont(svg) {
    const sizes = [...svg.querySelectorAll('text')].map(t => attrNum(t, 'font-size') || 13);
    return sizes.length ? Math.min(...sizes) : Infinity;
  }

  // Grows all text together until the smallest reaches target units, as far as the layout allows.
  // Pass smallest when several slides must share one size.
  function growTextTo(svg, target, smallest = smallestFont(svg)) {
    const base = Math.max(smallest, CORE_TICK_UNITS);
    const goal = Math.min(target, MAX_TICK_UNITS);
    if (base < goal) scaleText(svg, goal / base);
  }

  // A two-panel graph on a slide prints each drawing unit at well under a point, so 11-unit
  // tick labels come out around 6 points. Multi-panel canvases get larger text to match.
  function fitWideText(svg) {
    if (svg.hasAttribute('data-print-width-in')) return;
    const { w, h } = canvasSize(svg);
    if (w <= W && h <= H) return;
    const ptPerUnit = Math.min(924 / w, 504 / h);
    if (ptPerUnit < 1) growTextTo(svg, CORE_TICK_UNITS / ptPerUnit);
  }

  // opts.fitText: false keeps the drawing's own text sizes, for formats that set their own fonts
  function apply(svg, id = current(), opts = {}) {
    if (id === 'bw') blackAndWhite(svg);
    else if (id === 'slides') slidesTheme(svg);
    if (opts.fitText !== false) fitWideText(svg);
    return svg;
  }

  function set(id) {
    if (!THEMES.some(t => t.id === id)) return;
    remembered = id;
    const e = picker();
    if (e) e.value = id;
    try { localStorage.setItem(STORE_KEY, id); } catch (err) { /* it just won't be remembered */ }
  }

  const rawBuild = buildSVG;
  buildSVG = function (cfg, forExport) { return apply(rawBuild(cfg, forExport)); };

  return { THEMES, HATCH, rawBuild, apply, set, growTextTo, smallestFont, regionOf, canvasSize, current };
})();
