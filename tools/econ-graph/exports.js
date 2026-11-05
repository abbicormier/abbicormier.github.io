// ==============================================================
// EXPORTS
// Everything here works from the finished SVG, so a new graph type exports without any
// code of its own. The builders return data; only the functions at the bottom of the
// file touch the clipboard or start a download.
// ==============================================================

const EconExports = (() => {
  const PPTX_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  const PAPER_ID = 'graph-paper';
  const UNITS_PER_INCH = 100; // graph paper is drawn at this scale, so its text prints at a sensible size

  // ---- Reading the finished SVG ----

  const canvasSize = svg => EconThemes.canvasSize(svg);
  const serialize = svg => new XMLSerializer().serializeToString(svg);
  const parseSVG = text => document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);

  const IDENTITY = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
  const mapPoint = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

  function parseTransform(text) {
    let m = IDENTITY;
    for (const [, name, args] of String(text || '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
      const a = args.trim().split(/[\s,]+/).map(Number);
      if (name === 'matrix') m = mul(m, a);
      else if (name === 'translate') m = mul(m, [1, 0, 0, 1, a[0], a[1] || 0]);
      else if (name === 'scale') m = mul(m, [a[0], 0, 0, a[1] === undefined ? a[0] : a[1], 0, 0]);
      else if (name === 'skewX') m = mul(m, [1, 0, Math.tan(a[0] * Math.PI / 180), 1, 0, 0]);
      else if (name === 'skewY') m = mul(m, [1, Math.tan(a[0] * Math.PI / 180), 0, 1, 0, 0]);
      else {
        const t = a[0] * Math.PI / 180, cos = Math.cos(t), sin = Math.sin(t);
        const rot = [cos, sin, -sin, cos, 0, 0];
        m = a.length > 2 ? mul(mul(mul(m, [1, 0, 0, 1, a[1], a[2]]), rot), [1, 0, 0, 1, -a[1], -a[2]]) : mul(m, rot);
      }
    }
    return m;
  }

  const paintCtx = document.createElement('canvas').getContext('2d');
  const paintCache = new Map();
  function parsePaint(value) {
    if (paintCache.has(value)) return paintCache.get(value);
    let paint = null;
    if (value && value !== 'none' && value !== 'transparent') {
      const hatch = String(value).match(/^url\(["']?#hatch-(\w+)["']?\)/);
      if (hatch) paint = { pattern: hatch[1] };
      else {
        paintCtx.fillStyle = '#000000';
        paintCtx.fillStyle = value;
        const c = paintCtx.fillStyle;
        if (c[0] === '#') paint = { hex: c.slice(1).toUpperCase(), alpha: 1 };
        else {
          const [r, g, b, a] = c.match(/[\d.]+/g).map(Number);
          paint = { hex: [r, g, b].map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase(), alpha: a === undefined ? 1 : a };
        }
      }
    }
    paintCache.set(value, paint);
    return paint;
  }

  const INHERITED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'stroke-opacity', 'fill-opacity', 'stroke-linecap',
    'font-size', 'font-weight', 'font-style', 'font-family', 'text-anchor'];
  const ROOT_STYLE = { fill: '#000', stroke: 'none', 'stroke-width': '1', 'font-size': '16', 'font-family': 'Arial', 'text-anchor': 'start', opacity: 1 };

  function readStyle(node, parent) {
    const inline = {};
    (node.getAttribute('style') || '').split(';').forEach(rule => {
      const i = rule.indexOf(':');
      if (i > 0) inline[rule.slice(0, i).trim()] = rule.slice(i + 1).trim();
    });
    const style = { ...parent };
    INHERITED.forEach(k => {
      const v = inline[k] !== undefined ? inline[k] : node.getAttribute(k);
      if (v !== null && v !== undefined && v !== '') style[k] = v;
    });
    const own = inline.opacity !== undefined ? inline.opacity : node.getAttribute('opacity');
    style.opacity = parent.opacity * (own === null || own === undefined ? 1 : parseFloat(own));
    return style;
  }

  function resolvedPaint(style, kind) {
    const paint = parsePaint(style[kind]);
    if (!paint || paint.pattern) return paint;
    const own = style[`${kind}-opacity`];
    const alpha = paint.alpha * style.opacity * (own === undefined ? 1 : parseFloat(own));
    return alpha <= 0 ? null : { hex: paint.hex, alpha };
  }

  function strokeProps(style, scale) {
    const stroke = resolvedPaint(style, 'stroke');
    const width = (parseFloat(style['stroke-width']) || 0) * scale;
    const raw = style['stroke-dasharray'];
    const dash = raw && raw !== 'none' ? raw.split(/[\s,]+/).map(Number).filter(n => n >= 0).map(n => n * scale) : null;
    return { stroke: width > 0 ? stroke : null, width, dash: dash && dash.length ? dash : null, cap: style['stroke-linecap'] || 'butt' };
  }

  // ---- Clipping: a nested svg hides what falls outside it, and slides and pictures would not ----

  const inBox = ([x, y], b) => x >= b.x - 0.01 && x <= b.x + b.w + 0.01 && y >= b.y - 0.01 && y <= b.y + b.h + 0.01;

  function clipSegment([x1, y1], [x2, y2], b) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dy = y2 - y1;
    for (const [p, q] of [[-dx, x1 - b.x], [dx, b.x + b.w - x1], [-dy, y1 - b.y], [dy, b.y + b.h - y1]]) {
      if (p === 0) { if (q < 0) return null; continue; }
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
      if (t0 > t1) return null;
    }
    return [[x1 + t0 * dx, y1 + t0 * dy], [x1 + t1 * dx, y1 + t1 * dy]];
  }

  function clipPolygon(points, b) {
    const edges = [
      [p => p[0] >= b.x, (p, q) => [b.x, p[1] + (q[1] - p[1]) * (b.x - p[0]) / (q[0] - p[0])]],
      [p => p[0] <= b.x + b.w, (p, q) => [b.x + b.w, p[1] + (q[1] - p[1]) * (b.x + b.w - p[0]) / (q[0] - p[0])]],
      [p => p[1] >= b.y, (p, q) => [p[0] + (q[0] - p[0]) * (b.y - p[1]) / (q[1] - p[1]), b.y]],
      [p => p[1] <= b.y + b.h, (p, q) => [p[0] + (q[0] - p[0]) * (b.y + b.h - p[1]) / (q[1] - p[1]), b.y + b.h]],
    ];
    return edges.reduce((pts, [inside, cross]) => {
      const out = [];
      pts.forEach((p, i) => {
        const prev = pts[(i + pts.length - 1) % pts.length];
        if (inside(p)) { if (!inside(prev)) out.push(cross(prev, p)); out.push(p); }
        else if (inside(prev)) out.push(cross(prev, p));
      });
      return out;
    }, points);
  }

  function clipPolyline(points, b) {
    const runs = [];
    let run = null;
    points.slice(1).forEach((p, i) => {
      const seg = clipSegment(points[i], p, b);
      if (!seg) { run = null; return; }
      if (!run || Math.hypot(run[run.length - 1][0] - seg[0][0], run[run.length - 1][1] - seg[0][1]) > 1e-6) {
        run = [seg[0]];
        runs.push(run);
      }
      run.push(seg[1]);
    });
    return runs;
  }

  // ---- Paths: everything becomes moves, lines, cubic curves and closes in canvas coordinates ----

  function arcToCubics(x1, y1, rx, ry, angle, large, sweep, x2, y2) {
    if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
    const phi = angle * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi);
    const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
    const xp = cos * dx + sin * dy, yp = -sin * dx + cos * dy;
    rx = Math.abs(rx); ry = Math.abs(ry);
    const over = xp * xp / (rx * rx) + yp * yp / (ry * ry);
    if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
    const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
    const den = rx * rx * yp * yp + ry * ry * xp * xp;
    const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
    const cxp = k * rx * yp / ry, cyp = -k * ry * xp / rx;
    const cx = cos * cxp - sin * cyp + (x1 + x2) / 2, cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
    const start = Math.atan2((yp - cyp) / ry, (xp - cxp) / rx);
    let delta = Math.atan2((-yp - cyp) / ry, (-xp - cxp) / rx) - start;
    if (sweep && delta < 0) delta += 2 * Math.PI;
    if (!sweep && delta > 0) delta -= 2 * Math.PI;
    const parts = Math.ceil(Math.abs(delta) / (Math.PI / 2) - 1e-9) || 1;
    const out = [];
    const onCurve = t => [cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos];
    const tangent = t => [-rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos];
    for (let i = 0; i < parts; i++) {
      const a = start + delta * i / parts, b = start + delta * (i + 1) / parts;
      const h = 4 / 3 * Math.tan((b - a) / 4);
      const [ax, ay] = onCurve(a), [bx, by] = onCurve(b), [tax, tay] = tangent(a), [tbx, tby] = tangent(b);
      out.push([ax + h * tax, ay + h * tay, bx - h * tbx, by - h * tby, bx, by]);
    }
    return out;
  }

  function parsePath(d, m) {
    const tokens = String(d || '').match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
    const segs = [];
    const P = (x, y) => mapPoint(m, x, y);
    let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, prev = '';
    const num = () => parseFloat(tokens[i++]);
    while (i < tokens.length) {
      if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
      const rel = cmd === cmd.toLowerCase();
      const ox = rel ? x : 0, oy = rel ? y : 0;
      const C = cmd.toUpperCase();
      if (C === 'Z') {
        segs.push({ c: 'Z', pts: [] });
        x = sx; y = sy;
        cmd = '';
        if (i < tokens.length && !/[a-zA-Z]/.test(tokens[i])) break;
        prev = 'Z';
        continue;
      }
      if (!cmd) break;
      if (C === 'M') {
        x = num() + ox; y = num() + oy; sx = x; sy = y;
        segs.push({ c: 'M', pts: [P(x, y)] });
        cmd = rel ? 'l' : 'L';
      } else if (C === 'L' || C === 'H' || C === 'V') {
        if (C !== 'V') x = num() + ox;
        if (C !== 'H') y = num() + oy;
        segs.push({ c: 'L', pts: [P(x, y)] });
      } else if (C === 'C' || C === 'S') {
        let x1 = 2 * x - cx, y1 = 2 * y - cy;
        if (C === 'C') { x1 = num() + ox; y1 = num() + oy; } else if (!'CS'.includes(prev)) { x1 = x; y1 = y; }
        const x2 = num() + ox, y2 = num() + oy, ex = num() + ox, ey = num() + oy;
        segs.push({ c: 'C', pts: [P(x1, y1), P(x2, y2), P(ex, ey)] });
        cx = x2; cy = y2; x = ex; y = ey;
      } else if (C === 'Q' || C === 'T') {
        let qx = 2 * x - cx, qy = 2 * y - cy;
        if (C === 'Q') { qx = num() + ox; qy = num() + oy; } else if (!'QT'.includes(prev)) { qx = x; qy = y; }
        const ex = num() + ox, ey = num() + oy;
        segs.push({ c: 'C', pts: [P(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y)), P(ex + 2 / 3 * (qx - ex), ey + 2 / 3 * (qy - ey)), P(ex, ey)] });
        cx = qx; cy = qy; x = ex; y = ey;
      } else if (C === 'A') {
        const rx = num(), ry = num(), rot = num(), large = num(), sweep = num(), ex = num() + ox, ey = num() + oy;
        arcToCubics(x, y, rx, ry, rot, large, sweep, ex, ey).forEach(([a, b, c, e, f, g]) => {
          segs.push({ c: 'C', pts: [P(a, b), P(c, e), P(f, g)] });
        });
        x = ex; y = ey;
      } else {
        i++; // unknown command: skip its token rather than stop the export
      }
      prev = C;
    }
    return segs;
  }

  // ---- Text ----

  function readTextLines(node) {
    const lines = [[]];
    let shift = 0;
    const add = (text, baseline) => { if (text && text.trim()) lines[lines.length - 1].push({ text: text.replace(/\s+/g, ' '), baseline }); };
    node.childNodes.forEach(child => {
      if (child.nodeType === 3) { add(child.textContent, 0); return; }
      if (child.localName !== 'tspan') return;
      const dy = parseFloat(child.getAttribute('dy')) || 0;
      const positioned = child.hasAttribute('x');
      if (positioned && dy !== 0) { lines.push([]); shift = 0; }
      else if (!positioned) shift += dy;
      const named = child.getAttribute('baseline-shift');
      const baseline = named === 'sub' ? -1 : named === 'super' ? 1 : shift > 0 ? -1 : shift < 0 ? 1 : 0;
      add(child.textContent, baseline);
    });
    while (lines.length && !lines[lines.length - 1].length) lines.pop();
    return lines;
  }

  const lineText = line => line.map(r => r.text).join('').trim();
  const itemText = it => it.lines.map(lineText).join(' ');
  const measureCtx = document.createElement('canvas').getContext('2d');

  // Width of a line in the same units as its font size
  function measureLine(line, it) {
    measureCtx.font = `${it.italic ? 'italic ' : ''}${it.bold ? 'bold ' : ''}100px "${it.family}", Arial, sans-serif`;
    return line.reduce((sum, run) => sum + measureCtx.measureText(run.text).width / 100 * (run.baseline ? 0.7 : 1), 0) * it.size;
  }

  // ---- Flatten: the SVG becomes a tree of drawing items in whole-canvas coordinates ----

  const SKIPPED = new Set(['defs', 'title', 'desc', 'metadata', 'style', 'clipPath', 'mask', 'marker', 'pattern', 'symbol', 'linearGradient', 'radialGradient']);

  function convertShape(tag, node, m, style, clip) {
    const scale = Math.hypot(m[0], m[1]);
    const attr = name => parseFloat(node.getAttribute(name)) || 0;
    const line = strokeProps(style, scale);
    const fill = resolvedPaint(style, 'fill');
    const region = EconThemes.regionOf(node) || null;

    if (tag === 'line') {
      if (!line.stroke) return null;
      const a = mapPoint(m, attr('x1'), attr('y1')), b = mapPoint(m, attr('x2'), attr('y2'));
      const seg = clip ? clipSegment(a, b, clip) : [a, b];
      if (!seg || Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]) < 0.01) return null;
      return { type: 'line', x1: seg[0][0], y1: seg[0][1], x2: seg[1][0], y2: seg[1][1], ...line };
    }
    if (tag === 'polygon' || tag === 'polyline') {
      const nums = (node.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
      const pts = [];
      for (let i = 0; i + 1 < nums.length; i += 2) pts.push(mapPoint(m, nums[i], nums[i + 1]));
      if (pts.length < 2 || (!fill && !line.stroke)) return null;
      const closed = tag === 'polygon';
      if (closed) {
        const kept = clip && pts.some(p => !inBox(p, clip)) ? clipPolygon(pts, clip) : pts;
        return kept.length >= 3 ? { type: 'poly', points: kept, closed, fill, region, ...line } : null;
      }
      const runs = clip && pts.some(p => !inBox(p, clip)) ? clipPolyline(pts, clip) : [pts];
      return runs.filter(r => r.length >= 2).map(points => ({ type: 'poly', points, closed, fill, region: null, ...line }));
    }
    if (tag === 'circle' || tag === 'ellipse') {
      if (!fill && !line.stroke) return null;
      const [cx, cy] = mapPoint(m, attr('cx'), attr('cy'));
      const rx = (tag === 'circle' ? attr('r') : attr('rx')) * scale;
      const ry = (tag === 'circle' ? attr('r') : attr('ry')) * scale;
      return rx > 0 && ry > 0 ? { type: 'ellipse', cx, cy, rx, ry, fill, ...line } : null;
    }
    if (tag === 'rect') {
      if (!fill && !line.stroke) return null;
      const w = attr('width'), h = attr('height');
      if (!(w > 0 && h > 0)) return null;
      const corners = [[attr('x'), attr('y')], [attr('x') + w, attr('y')], [attr('x') + w, attr('y') + h], [attr('x'), attr('y') + h]].map(p => mapPoint(m, p[0], p[1]));
      if (Math.abs(m[1]) > 1e-6 || Math.abs(m[2]) > 1e-6) return { type: 'poly', points: corners, closed: true, fill, region, ...line };
      return { type: 'rect', x: corners[0][0], y: corners[0][1], w: w * m[0], h: h * m[3], rx: attr('rx') * scale, fill, region, ...line };
    }
    if (tag === 'path') {
      const segs = parsePath(node.getAttribute('d'), m);
      if (segs.length < 2 || (!fill && !line.stroke)) return null;
      return { type: 'path', segs, fill, region, ...line };
    }
    return null;
  }

  function convertText(node, m, style) {
    const lines = readTextLines(node);
    if (!lines.length) return null;
    const fill = resolvedPaint(style, 'fill');
    if (!fill) return null;
    const [x, y] = mapPoint(m, parseFloat(node.getAttribute('x')) || 0, parseFloat(node.getAttribute('y')) || 0);
    const scale = Math.hypot(m[0], m[1]);
    const size = parseFloat(style['font-size']) * scale;
    const weight = String(style['font-weight'] || '');
    return {
      type: 'text', x, y, lines, fill, size,
      anchor: style['text-anchor'] || 'start',
      bold: weight === 'bold' || parseInt(weight, 10) >= 600,
      italic: style['font-style'] === 'italic',
      family: String(style['font-family'] || 'Arial').split(',')[0].trim().replace(/['"]/g, ''),
      rotation: Math.atan2(m[1], m[0]) * 180 / Math.PI,
      lineHeight: size * 1.25,
    };
  }

  const STROKED = new Set(['line', 'poly', 'path']);
  const sameInk = (a, b) => !!a && !!b && a.hex === b.hex;

  // Merge label backgrounds into their labels, and use each label to name what it labels
  function tidy(items) {
    const out = [];
    items.forEach(it => {
      const last = out[out.length - 1];
      if (it.type === 'text' && last && last.type === 'rect' && last.fill && last.fill.hex === 'FFFFFF' && last.fill.alpha === 1 && !last.stroke
        && it.x >= last.x - 2 && it.x <= last.x + last.w + 2 && it.y >= last.y - 2 && it.y <= last.y + last.h + 4) {
        out.pop();
        it.background = 'FFFFFF';
      }
      const prev = out[out.length - 1];
      if (it.type === 'text' && prev && !prev.label) {
        if (prev.type === 'ellipse') prev.label = itemText(it);
        else if (prev.region) prev.label = itemText(it);
        else if (STROKED.has(prev.type) && prev.width >= 1.8 && sameInk(prev.stroke, it.fill)) prev.label = itemText(it);
      }
      out.push(it);
    });
    return out;
  }

  function panelTitle(items) {
    const t = items.find(it => it.type === 'text' && it.bold && it.anchor === 'middle' && !it.rotation);
    return t ? itemText(t) : '';
  }

  function walk(parent, m, style, clip, canvas) {
    const out = [];
    [...parent.children].forEach(node => {
      const tag = node.localName;
      if (SKIPPED.has(tag) || node.classList.contains('debug-overlay')) return;
      const nodeStyle = readStyle(node, style);
      if (!(nodeStyle.opacity > 0)) return;
      const own = node.hasAttribute('transform') ? mul(m, parseTransform(node.getAttribute('transform'))) : m;

      if (tag === 'svg') {
        const x = parseFloat(node.getAttribute('x')) || 0, y = parseFloat(node.getAttribute('y')) || 0;
        const w = parseFloat(node.getAttribute('width')) || canvas.w, h = parseFloat(node.getAttribute('height')) || canvas.h;
        const box = (node.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
        const vb = box.length === 4 ? box : [0, 0, w, h];
        const inner = mul(mul(mul(own, [1, 0, 0, 1, x, y]), [w / vb[2], 0, 0, h / vb[3], 0, 0]), [1, 0, 0, 1, -vb[0], -vb[1]]);
        const [cx, cy] = mapPoint(own, x, y);
        const panelBox = { x: cx, y: cy, w: w * Math.hypot(own[0], own[1]), h: h * Math.hypot(own[0], own[1]) };
        const children = tidy(walk(node, inner, nodeStyle, panelBox, canvas));
        if (children.length) out.push({ type: 'group', role: 'panel', box: panelBox, title: panelTitle(children), children });
      } else if (tag === 'g') {
        const children = tidy(walk(node, own, nodeStyle, clip, canvas));
        if (!children.length) return;
        const cls = ` ${node.getAttribute('class') || ''} `;
        if (cls.includes(' grid ')) out.push({ type: 'group', role: 'grid', children });
        else if (cls.includes(' axes ')) out.push({ type: 'group', role: 'axes', children });
        else if (node.hasAttribute('data-step')) out.push({ type: 'group', role: 'step', step: +node.getAttribute('data-step'), children });
        else out.push(...children);
      } else if (tag === 'text') {
        const item = convertText(node, own, nodeStyle);
        if (item) out.push(item);
      } else {
        const item = convertShape(tag, node, own, nodeStyle, clip);
        if (Array.isArray(item)) out.push(...item);
        else if (item) out.push(item);
      }
    });
    return out;
  }

  function flatten(svg) {
    const size = canvasSize(svg);
    const items = walk(svg, IDENTITY, readStyle(svg, ROOT_STYLE), { x: 0, y: 0, w: size.w, h: size.h }, size)
      // The white page behind the graph is the slide or the paper itself
      .filter(it => !(it.type === 'rect' && it.fill && it.fill.hex === 'FFFFFF' && it.w >= size.w - 1 && it.h >= size.h - 1));
    return { size, items: tidy(items) };
  }

  // The words a reader needs: axis titles and direct labels, gathered from any graph
  function graphVocabulary(items, found = { axes: [], labels: [] }, inAxes = false) {
    items.forEach(it => {
      if (it.type === 'group') graphVocabulary(it.children, found, it.role === 'axes');
      else if (it.type === 'text' && inAxes && it.bold && !found.axes.includes(itemText(it))) found.axes.push(itemText(it));
      else if (it.label && it.type !== 'ellipse' && !found.labels.includes(it.label)) found.labels.push(it.label);
    });
    return found;
  }

  // ---- DrawingML ----

  const EMU_PER_IN = 914400, EMU_PER_PT = 12700;
  const xmlEscape = s => String(s).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const shorten = s => (s.length > 60 ? `${s.slice(0, 57)}...` : s);

  // PowerPoint's own line patterns, as multiples of the line width. Presets stay editable in its Dash Type menu.
  const PRESET_DASHES = {
    sysDot: [1, 1], sysDash: [3, 1], dash: [4, 3], dot: [1, 3], lgDash: [8, 3], dashDot: [4, 3, 1, 3],
    lgDashDot: [8, 3, 1, 3], lgDashDotDot: [8, 3, 1, 3, 1, 3], sysDashDot: [3, 1, 1, 1], sysDashDotDot: [3, 1, 1, 1, 1, 1],
  };

  function nearestDash(dash, width) {
    const seq = dash.length % 2 ? [...dash, ...dash] : dash;
    const unit = seq.map(n => n / Math.max(width, 0.01));
    let best = 'dash', bestScore = Infinity;
    Object.entries(PRESET_DASHES).forEach(([name, pattern]) => {
      if (pattern.length !== unit.length) return;
      const score = pattern.reduce((sum, p, i) => sum + Math.abs(p - unit[i]), 0);
      if (score < bestScore) { bestScore = score; best = name; }
    });
    return best;
  }

  const colorXml = paint => (paint.alpha < 1
    ? `<a:srgbClr val="${paint.hex}"><a:alpha val="${Math.round(paint.alpha * 100000)}"/></a:srgbClr>`
    : `<a:srgbClr val="${paint.hex}"/>`);

  function fillXml(paint) {
    if (!paint) return '<a:noFill/>';
    if (paint.pattern) {
      const hatch = EconThemes.HATCH[paint.pattern] || EconThemes.HATCH.neutral;
      return `<a:pattFill prst="${hatch.ppt}"><a:fgClr><a:srgbClr val="000000"/></a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill>`;
    }
    return `<a:solidFill>${colorXml(paint)}</a:solidFill>`;
  }

  function outlineXml(it, s) {
    if (!it.stroke || it.stroke.pattern) return '<a:ln><a:noFill/></a:ln>';
    const w = Math.max(Math.round(it.width * s), 3175);
    const cap = it.cap === 'round' ? 'rnd' : it.cap === 'square' ? 'sq' : 'flat';
    const dash = it.dash ? `<a:prstDash val="${nearestDash(it.dash, it.width)}"/>` : '';
    return `<a:ln w="${w}" cap="${cap}"><a:solidFill>${colorXml(it.stroke)}</a:solidFill>${dash}<a:round/></a:ln>`;
  }

  function nvProps(ids, name, descr) {
    return `id="${ids.next++}" name="${xmlEscape(name)}"${descr ? ` descr="${xmlEscape(descr)}"` : ''}`;
  }

  // Names show in PowerPoint's Selection Pane; descriptions are the alt text
  function describe(it, role) {
    const text = it.type === 'text' ? itemText(it) : '';
    if (role === 'grid') return ['Grid line', 'Grid line'];
    if (role === 'axes') {
      if (it.type === 'line') {
        const long = Math.hypot(it.x2 - it.x1, it.y2 - it.y1) > 40;
        const name = long ? (Math.abs(it.y2 - it.y1) < 1 ? 'Horizontal axis' : 'Vertical axis') : 'Tick mark';
        return [name, name];
      }
      if (it.type === 'text') return it.bold ? [`Axis title: ${shorten(text)}`, `Axis title: ${text}`] : [`Tick label: ${text}`, `Tick label ${text}`];
    }
    if (it.type === 'text') return [`Label: ${shorten(text)}`, `Label: ${text}`];
    if (it.type === 'ellipse') return it.label ? [`Point ${shorten(it.label)}`, `Marked point ${it.label}`] : ['Point', 'Marked point'];
    if (it.region || (it.type !== 'line' && it.fill && it.fill.alpha < 1)) {
      const label = it.label || (it.region && REGIONS[it.region] && REGIONS[it.region].label) || 'region';
      return [`Shaded area: ${shorten(label)}`, `Shaded area: ${label}`];
    }
    if (it.label) return [`Curve: ${shorten(it.label)}`, `Curve labeled ${it.label}`];
    if (it.type === 'line') return it.dash && it.width < 1.5 ? ['Guide line', 'Dashed guide line'] : ['Line', 'Line'];
    if (it.type === 'rect') return ['Rectangle', 'Rectangle'];
    return ['Curve', 'Curve'];
  }

  const unionBox = boxes => boxes.reduce((u, b) => [Math.min(u[0], b[0]), Math.min(u[1], b[1]), Math.max(u[2], b[2]), Math.max(u[3], b[3])],
    [Infinity, Infinity, -Infinity, -Infinity]);

  function geometryXml(segs, box) {
    const w = Math.max(box[2] - box[0], 1), h = Math.max(box[3] - box[1], 1);
    const pt = p => `<a:pt x="${p[0] - box[0]}" y="${p[1] - box[1]}"/>`;
    const body = segs.map(seg => {
      if (seg.c === 'M') return `<a:moveTo>${pt(seg.pts[0])}</a:moveTo>`;
      if (seg.c === 'L') return `<a:lnTo>${pt(seg.pts[0])}</a:lnTo>`;
      if (seg.c === 'C') return `<a:cubicBezTo>${seg.pts.map(pt).join('')}</a:cubicBezTo>`;
      return '<a:close/>';
    }).join('');
    return `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${w}" h="${h}">${body}</a:path></a:pathLst></a:custGeom>`;
  }

  function freeformXml(it, P, ids, role) {
    const segs = it.type === 'poly'
      ? [{ c: 'M', pts: [it.points[0]] }, ...it.points.slice(1).map(p => ({ c: 'L', pts: [p] })), ...(it.closed ? [{ c: 'Z', pts: [] }] : [])]
      : it.segs;
    const mapped = segs.map(seg => ({ c: seg.c, pts: seg.pts.map(P.point) }));
    const all = mapped.flatMap(seg => seg.pts);
    const box = [Math.min(...all.map(p => p[0])), Math.min(...all.map(p => p[1])), Math.max(...all.map(p => p[0])), Math.max(...all.map(p => p[1]))];
    const [name, descr] = describe(it, role);
    const fill = it.type === 'poly' && !it.closed ? null : it.fill;
    return {
      box,
      xml: `<p:sp><p:nvSpPr><p:cNvPr ${nvProps(ids, name, descr)}/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>`
        + `<a:xfrm><a:off x="${box[0]}" y="${box[1]}"/><a:ext cx="${Math.max(box[2] - box[0], 1)}" cy="${Math.max(box[3] - box[1], 1)}"/></a:xfrm>`
        + `${geometryXml(mapped, box)}${fillXml(fill)}${outlineXml(it, P.s)}</p:spPr></p:sp>`,
    };
  }

  function lineXml(it, P, ids, role) {
    const a = P.point([it.x1, it.y1]), b = P.point([it.x2, it.y2]);
    const box = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    const flip = `${b[0] < a[0] ? ' flipH="1"' : ''}${b[1] < a[1] ? ' flipV="1"' : ''}`;
    const [name, descr] = describe(it, role);
    return {
      box,
      xml: `<p:cxnSp><p:nvCxnSpPr><p:cNvPr ${nvProps(ids, name, descr)}/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>`
        + `<a:xfrm${flip}><a:off x="${box[0]}" y="${box[1]}"/><a:ext cx="${box[2] - box[0]}" cy="${box[3] - box[1]}"/></a:xfrm>`
        + `<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${outlineXml(it, P.s)}</p:spPr></p:cxnSp>`,
    };
  }

  function presetShapeXml(it, P, ids, role) {
    const isEllipse = it.type === 'ellipse';
    const [x0, y0] = P.point(isEllipse ? [it.cx - it.rx, it.cy - it.ry] : [it.x, it.y]);
    const [x1, y1] = P.point(isEllipse ? [it.cx + it.rx, it.cy + it.ry] : [it.x + it.w, it.y + it.h]);
    const box = [x0, y0, x1, y1];
    const [name, descr] = describe(it, role);
    const prst = isEllipse ? 'ellipse' : it.rx ? 'roundRect' : 'rect';
    return {
      box,
      xml: `<p:sp><p:nvSpPr><p:cNvPr ${nvProps(ids, name, descr)}/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>`
        + `<a:xfrm><a:off x="${x0}" y="${y0}"/><a:ext cx="${x1 - x0}" cy="${y1 - y0}"/></a:xfrm>`
        + `<a:prstGeom prst="${prst}"><a:avLst/></a:prstGeom>${fillXml(it.fill)}${outlineXml(it, P.s)}</p:spPr></p:sp>`,
    };
  }

  // A PowerPoint line runs about 1.2 times the font size, with the baseline about 0.93 of
  // the size below the top of the box, whichever of the page's fonts is used. Tops of
  // letters sit about 0.75 of the size above the baseline.
  const PPT_LINE = 1.2, PPT_BASELINE = 0.93, PPT_CAP = 0.75;

  function textXml(it, P, ids, role) {
    const pt = Math.max(Math.round(it.size * P.s / EMU_PER_PT * 2) / 2, 1);
    const size = pt * EMU_PER_PT;
    const unit = P.s;
    const widest = Math.max(...it.lines.map(line => measureLine(line, it) * unit), size * 0.3) * 1.03;
    const pad = it.background ? Math.round(2 * unit) : 0;
    const w = Math.round(widest + 2 * pad);
    const textH = it.lines.length * PPT_LINE * size;
    // A filled label hugs its letters and anchors to its bottom, so its white box doesn't
    // reach up over the axis line the way a full line of text would
    const trim = it.background ? (PPT_BASELINE - PPT_CAP) * size : 0;
    const h = Math.round(textH - trim + 2 * pad);

    // The box, relative to the SVG anchor point before any rotation
    const left = it.anchor === 'middle' ? -w / 2 : it.anchor === 'end' ? pad - w : -pad;
    const top = -PPT_BASELINE * size + trim - pad;
    const t = it.rotation * Math.PI / 180, cos = Math.cos(t), sin = Math.sin(t);
    const cx0 = left + w / 2, cy0 = top + h / 2;
    const [ax, ay] = P.point([it.x, it.y]);
    const cx = ax + cx0 * cos - cy0 * sin, cy = ay + cx0 * sin + cy0 * cos;
    const off = [Math.round(cx - w / 2), Math.round(cy - h / 2)];
    const rot = ((Math.round(it.rotation * 60000) % 21600000) + 21600000) % 21600000;

    const halfW = (Math.abs(w * cos) + Math.abs(h * sin)) / 2, halfH = (Math.abs(w * sin) + Math.abs(h * cos)) / 2;
    const box = [Math.round(cx - halfW), Math.round(cy - halfH), Math.round(cx + halfW), Math.round(cy + halfH)];

    const algn = it.anchor === 'middle' ? 'ctr' : it.anchor === 'end' ? 'r' : 'l';
    const flags = `${it.bold ? ' b="1"' : ''}${it.italic ? ' i="1"' : ''}`;
    const face = xmlEscape(it.family);
    const runProps = baseline => `lang="en-US" sz="${Math.round(pt * 100)}"${flags}${baseline ? ` baseline="${baseline * 30000}"` : ''} dirty="0"`;
    const paint = `<a:solidFill>${colorXml(it.fill.pattern ? { hex: '000000', alpha: 1 } : it.fill)}</a:solidFill><a:latin typeface="${face}"/><a:cs typeface="${face}"/>`;
    const paragraphs = it.lines.map(line => `<a:p><a:pPr algn="${algn}"/>${line.length
      ? line.map(run => `<a:r><a:rPr ${runProps(run.baseline)}>${paint}</a:rPr><a:t>${xmlEscape(run.text)}</a:t></a:r>`).join('')
      : `<a:endParaRPr ${runProps(0)}>${paint}</a:endParaRPr>`}</a:p>`).join('');

    const [name, descr] = describe(it, role);
    return {
      box,
      xml: `<p:sp><p:nvSpPr><p:cNvPr ${nvProps(ids, name, descr)}/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>`
        + `<a:xfrm${rot ? ` rot="${rot}"` : ''}><a:off x="${off[0]}" y="${off[1]}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm>`
        + `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${it.background ? `<a:solidFill><a:srgbClr val="${it.background}"/></a:solidFill>` : '<a:noFill/>'}</p:spPr>`
        + `<p:txBody><a:bodyPr wrap="none" lIns="${pad}" tIns="${pad}" rIns="${pad}" bIns="${pad}" rtlCol="0" anchor="${it.background ? 'b' : 't'}"><a:spAutoFit/></a:bodyPr><a:lstStyle/>${paragraphs}</p:txBody></p:sp>`,
    };
  }

  function groupXml(name, descr, parts, ids, groupId) {
    const box = unionBox(parts.map(p => p.box));
    const w = Math.max(box[2] - box[0], 1), h = Math.max(box[3] - box[1], 1);
    return {
      box,
      xml: `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${groupId}" name="${xmlEscape(name)}"${descr ? ` descr="${xmlEscape(descr)}"` : ''}/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr>`
        + `<a:xfrm><a:off x="${box[0]}" y="${box[1]}"/><a:ext cx="${w}" cy="${h}"/><a:chOff x="${box[0]}" y="${box[1]}"/><a:chExt cx="${w}" cy="${h}"/></a:xfrm></p:grpSpPr>`
        + `${parts.map(p => p.xml).join('')}</p:grpSp>`,
    };
  }

  function itemsToShapes(items, P, ids, ctx, role = null) {
    const parts = [];
    let panelNumber = 0;
    items.forEach(it => {
      if (it.type === 'group') {
        const id = ids.next++;
        const inner = itemsToShapes(it.children, P, ids, ctx, it.role === 'grid' || it.role === 'axes' ? it.role : role);
        if (!inner.length) return;
        let name = 'Group', descr = '';
        if (it.role === 'grid') { name = 'Grid'; descr = 'Grid lines'; }
        else if (it.role === 'axes') { name = 'Axes'; descr = 'Axes, tick marks, and axis titles'; }
        else if (it.role === 'panel') {
          panelNumber += 1;
          name = `Panel ${panelNumber}${it.title ? `: ${shorten(it.title)}` : ''}`;
          descr = name;
        } else if (it.role === 'step') {
          const stepName = ctx.stepNames && ctx.stepNames[it.step - 1];
          name = `Step ${it.step}${stepName ? `: ${shorten(stepName)}` : ''}`;
          descr = name;
        }
        parts.push(groupXml(name, descr, inner, ids, id));
      } else if (it.type === 'line') parts.push(lineXml(it, P, ids, role));
      else if (it.type === 'poly' || it.type === 'path') parts.push(freeformXml(it, P, ids, role));
      else if (it.type === 'text') parts.push(textXml(it, P, ids, role));
      else parts.push(presetShapeXml(it, P, ids, role));
    });
    return parts;
  }

  // ---- The PowerPoint package ----

  const SLIDE_SIZES = {
    '16x9': { cx: 12192000, cy: 6858000, label: 'Widescreen (16:9)' },
    '4x3': { cx: 9144000, cy: 6858000, type: 'screen4x3', label: 'Standard (4:3)' },
  };
  const MIN_SLIDE_PT = 12;
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const EMPTY_TREE = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

  const relsXml = rels => `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels
    .map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;

  const titleBox = dims => ({ x: 457200, y: 182880, cx: dims.cx - 914400, cy: 640080 });

  function graphFrame(dims, titled) {
    const margin = EMU_PER_IN / 4;
    const top = titled ? EMU_PER_IN * 0.95 : margin;
    return { x: margin, y: top, w: dims.cx - 2 * margin, h: dims.cy - top - margin };
  }

  function placement(svg, frame) {
    const { w, h } = canvasSize(svg);
    let s = Math.min(frame.w / w, frame.h / h);
    const printIn = parseFloat(svg.getAttribute('data-print-width-in'));
    if (printIn) s = Math.min(s, printIn * EMU_PER_IN / w);
    const ox = frame.x + (frame.w - w * s) / 2, oy = frame.y + (frame.h - h * s) / 2;
    return { s, ox, oy, w, h, point: ([x, y]) => [Math.round(ox + x * s), Math.round(oy + y * s)] };
  }

  function titleXml(title, ids) {
    return `<p:sp><p:nvSpPr><p:cNvPr id="${ids.next++}" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/>`
      + `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${xmlEscape(title)}</a:t></a:r></a:p></p:txBody></p:sp>`;
  }

  function slideDoc(slide, content) {
    return `${XML_HEAD}<p:sld ${NS}><p:cSld name="${xmlEscape(slide.name || slide.title || '')}"><p:spTree>${EMPTY_TREE}${content}</p:spTree></p:cSld>`
      + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
  }

  function editableSlide(slide, P, titled) {
    const ids = { next: 2 };
    const title = titled ? titleXml(slide.title, ids) : '';
    const { items } = flatten(slide.svg);
    // A lone panel needs no group of its own inside the graph's group
    const panels = items.filter(it => it.role === 'panel');
    const shown = panels.length === 1 ? items.flatMap(it => (it === panels[0] ? it.children : [it])) : items;
    const groupId = ids.next++;
    const parts = itemsToShapes(shown, P, ids, { stepNames: slide.stepNames });
    const graph = parts.length ? groupXml(`Graph: ${shorten(slide.title)}`, slide.alt, parts, ids, groupId).xml : '';
    return slideDoc(slide, title + graph);
  }

  function pictureSlide(slide, P, titled) {
    const ids = { next: 2 };
    const title = titled ? titleXml(slide.title, ids) : '';
    const [x, y] = P.point([0, 0]);
    const cx = Math.round(P.w * P.s), cy = Math.round(P.h * P.s);
    return slideDoc(slide, `${title}<p:pic><p:nvPicPr><p:cNvPr ${nvProps(ids, `Graph: ${shorten(slide.title)}`, slide.alt)}/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>`
      + '<p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>'
      + `<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
  }

  function masterXml(dims) {
    const t = titleBox(dims);
    const level = '<a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="0"/></a:spcBef><a:buNone/>';
    const run = (sz, bold) => `<a:defRPr sz="${sz}" b="${bold}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/><a:ea typeface="+mj-ea"/><a:cs typeface="+mj-cs"/></a:defRPr>`;
    const body = (sz) => `<a:lvl1pPr marL="0" indent="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${level}<a:defRPr sz="${sz}" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr>`;
    return `${XML_HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${EMPTY_TREE}`
      + '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>'
      + `<p:spPr><a:xfrm><a:off x="${t.x}" y="${t.y}"/><a:ext cx="${t.cx}" cy="${t.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>`
      + '<p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit title</a:t></a:r></a:p></p:txBody></p:sp>'
      + '</p:spTree></p:cSld>'
      + '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>'
      + '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/><p:sldLayoutId id="2147483650" r:id="rId2"/></p:sldLayoutIdLst>'
      + `<p:txStyles><p:titleStyle><a:lvl1pPr algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1">${level}${run(2800, 1)}</a:lvl1pPr></p:titleStyle>`
      + `<p:bodyStyle>${body(2000)}</p:bodyStyle><p:otherStyle>${body(1800)}</p:otherStyle></p:txStyles></p:sldMaster>`;
  }

  function layoutXml(kind) {
    const titleShape = kind === 'titleOnly'
      ? '<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US"/><a:t>Click to edit title</a:t></a:r></a:p></p:txBody></p:sp>'
      : '';
    const label = kind === 'titleOnly' ? 'Title Only' : 'Blank';
    return `${XML_HEAD}<p:sldLayout ${NS} type="${kind}" preserve="1"><p:cSld name="${label}"><p:spTree>${EMPTY_TREE}${titleShape}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  }

  const THEME_XML = `${XML_HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Economics Graphs"><a:themeElements>`
    + '<a:clrScheme name="Economics Graphs"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>'
    + '<a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="2471A3"/></a:accent1><a:accent2><a:srgbClr val="C0392B"/></a:accent2>'
    + '<a:accent3><a:srgbClr val="8E44AD"/></a:accent3><a:accent4><a:srgbClr val="D35400"/></a:accent4><a:accent5><a:srgbClr val="27AE60"/></a:accent5><a:accent6><a:srgbClr val="7F8C8D"/></a:accent6>'
    + '<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>'
    + '<a:fontScheme name="Economics Graphs"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>'
    + '<a:fmtScheme name="Economics Graphs"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>'
    + '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>'
    + '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>'
    + '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>'
    + '</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';

  // slides: [{ title, name, svg, alt, stepNames, batch }]; svg is finished and themed.
  // Resolves to the bytes of the file.
  async function buildPptx({ slides, size = '16x9', format = 'editable', titles = true, docTitle = 'Economics graphs' }) {
    const dims = SLIDE_SIZES[size] || SLIDE_SIZES['16x9'];
    const frame = graphFrame(dims, titles);
    const zip = new JSZip();
    // Folder entries are not valid parts of a PowerPoint package
    const add = (path, data) => zip.file(path, data, { createFolders: false });
    const png = format === 'picture';

    // Slides of one build share one text size, so labels hold still as the steps click through
    const smallest = new Map();
    slides.forEach(slide => {
      const soFar = smallest.has(slide.batch) ? smallest.get(slide.batch) : Infinity;
      smallest.set(slide.batch, Math.min(soFar, EconThemes.smallestFont(slide.svg)));
    });
    const fitted = slides.map(slide => {
      const svg = slide.svg.cloneNode(true);
      if (!svg.hasAttribute('data-print-width-in')) {
        const ptPerUnit = placement(svg, frame).s / EMU_PER_PT;
        EconThemes.growTextTo(svg, MIN_SLIDE_PT / ptPerUnit, smallest.get(slide.batch));
      }
      return { ...slide, svg };
    });

    const pml = 'application/vnd.openxmlformats-officedocument.presentationml';
    const overrides = fitted.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="${pml}.slide+xml"/>`).join('');
    // The content types come first in the file, as PowerPoint writes them
    add('[Content_Types].xml', `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + `${png ? '<Default Extension="png" ContentType="image/png"/>' : ''}`
      + `<Override PartName="/ppt/presentation.xml" ContentType="${pml}.presentation.main+xml"/>`
      + `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${pml}.slideMaster+xml"/>`
      + `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${pml}.slideLayout+xml"/>`
      + `<Override PartName="/ppt/slideLayouts/slideLayout2.xml" ContentType="${pml}.slideLayout+xml"/>`
      + `${overrides}`
      + `<Override PartName="/ppt/presProps.xml" ContentType="${pml}.presProps+xml"/><Override PartName="/ppt/viewProps.xml" ContentType="${pml}.viewProps+xml"/>`
      + '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>'
      + `<Override PartName="/ppt/tableStyles.xml" ContentType="${pml}.tableStyles+xml"/>`
      + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>'
      + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>');

    for (let i = 0; i < fitted.length; i++) {
      const slide = fitted[i], n = i + 1;
      const P = placement(slide.svg, frame);
      const rels = [['rId1', 'slideLayout', `../slideLayouts/slideLayout${titles ? 1 : 2}.xml`]];
      add(`ppt/slides/slide${n}.xml`, png ? pictureSlide(slide, P, titles) : editableSlide(slide, P, titles));
      if (png) {
        const blob = await renderPNG(slide.svg, 3);
        add(`ppt/media/image${n}.png`, await blob.arrayBuffer());
        rels.push(['rId2', 'image', `../media/image${n}.png`]);
      }
      add(`ppt/slides/_rels/slide${n}.xml.rels`, relsXml(rels));
    }

    add('_rels/.rels', `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
      + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>`
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>'
      + `<Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`);

    const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    add('docProps/core.xml', `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`
      + `<dc:title>${xmlEscape(docTitle)}</dc:title><dc:creator>Economics Graph Generator</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`);
    add('docProps/app.xml', `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Economics Graph Generator</Application><Slides>${fitted.length}</Slides></Properties>`);

    const slideIds = fitted.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('');
    add('ppt/presentation.xml', `${XML_HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>`
      + `<p:sldIdLst>${slideIds}</p:sldIdLst><p:sldSz cx="${dims.cx}" cy="${dims.cy}"${dims.type ? ` type="${dims.type}"` : ''}/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`);
    const after = fitted.length + 2;
    add('ppt/_rels/presentation.xml.rels', relsXml([
      ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ...fitted.map((_, i) => [`rId${i + 2}`, 'slide', `slides/slide${i + 1}.xml`]),
      [`rId${after}`, 'presProps', 'presProps.xml'],
      [`rId${after + 1}`, 'viewProps', 'viewProps.xml'],
      [`rId${after + 2}`, 'theme', 'theme/theme1.xml'],
      [`rId${after + 3}`, 'tableStyles', 'tableStyles.xml'],
    ]));
    add('ppt/presProps.xml', `${XML_HEAD}<p:presentationPr ${NS}/>`);
    add('ppt/viewProps.xml', `${XML_HEAD}<p:viewPr ${NS}/>`);
    add('ppt/tableStyles.xml', `${XML_HEAD}<a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>`);
    add('ppt/theme/theme1.xml', THEME_XML);
    add('ppt/slideMasters/slideMaster1.xml', masterXml(dims));
    add('ppt/slideMasters/_rels/slideMaster1.xml.rels', relsXml([
      ['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'],
      ['rId2', 'slideLayout', '../slideLayouts/slideLayout2.xml'],
      ['rId3', 'theme', '../theme/theme1.xml'],
    ]));
    add('ppt/slideLayouts/slideLayout1.xml', layoutXml('titleOnly'));
    add('ppt/slideLayouts/slideLayout2.xml', layoutXml('blank'));
    [1, 2].forEach(n => add(`ppt/slideLayouts/_rels/slideLayout${n}.xml.rels`, relsXml([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']])));

    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', mimeType: PPTX_MIME });
  }

  // ---- Pictures ----

  function renderPNG(svg, scale = 2) {
    const { w, h } = canvasSize(svg);
    const copy = svg.cloneNode(true);
    copy.setAttribute('width', w);
    copy.setAttribute('height', h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    const url = URL.createObjectURL(new Blob([serialize(copy)], { type: 'image/svg+xml;charset=utf-8' }));
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = 'white';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error('The picture could not be encoded.'))), 'image/png');
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The SVG could not be rendered.')); };
      img.src = url;
    });
  }

  // ---- Which slides the current graph makes ----

  function graphName(cfg) {
    const def = GraphTypes.get(cfg.type);
    if (def) return def.label;
    const btn = document.querySelector(`.graph-type-btn[data-type="${cfg.type}"]`);
    return btn ? btn.textContent.trim() : 'Economics graph';
  }

  function readoutText() {
    const box = document.getElementById('graph-readout');
    const eq = document.getElementById('eqDisplay');
    const text = (box && box.textContent.trim()) || (eq && eq.textContent.trim()) || '';
    return text === '—' ? '' : text.replace(/\s+\|\s+/g, '; ');
  }

  function rawSVG(cfg, opts = {}) {
    if (cfg.type === PAPER_ID) return buildPaper(cfg, true);
    const def = GraphTypes.get(cfg.type);
    if (def && opts.stepLimit !== undefined) return GraphTypes.build(def, cfg, true, { stepLimit: opts.stepLimit });
    return EconThemes.rawBuild(cfg, true);
  }

  // The original types have an Answer Key / Question toggle instead of steps
  function questionToggle(type) {
    const btn = document.querySelector(`#section-${CSS.escape(type)} [data-val="question"]`);
    return btn ? btn.dataset.field : null;
  }

  function withToggle(field, value, fn) {
    const btns = [...document.querySelectorAll(`[data-field="${CSS.escape(field)}"]`)];
    const saved = btns.find(b => b.classList.contains('active'));
    btns.forEach(b => b.classList.toggle('active', b.dataset.val === value));
    try { return fn(); } finally { btns.forEach(b => b.classList.toggle('active', b === saved)); }
  }

  // The same graph with only its grid, axes, and panel titles, for types with no question mode
  function axesOnly(svg) {
    const strip = container => [...container.children].forEach(child => {
      const tag = child.localName;
      if (tag === 'svg') { strip(child); return; }
      if (SKIPPED.has(tag) || /\b(grid|axes)\b/.test(child.getAttribute('class') || '')) return;
      if (tag === 'rect' && child === container.firstElementChild) return;
      if (tag === 'text' && parseFloat(child.getAttribute('y')) < PAD.top) return;
      child.remove();
    });
    strip(svg);
    return svg;
  }

  let batchCounter = 0;

  // content: 'current' (what the preview shows), 'build' (one slide per step), or 'qa'.
  // Returns unthemed slides as text, so a deck can keep them and theme them at export time.
  function collectSlides(content = 'current') {
    const cfg = getConfig();
    const def = GraphTypes.get(cfg.type);
    const name = graphName(cfg);
    const readout = readoutText();
    const stepNames = def && def.steps ? def.steps : null;
    const field = questionToggle(cfg.type);
    const batch = `${Date.now()}-${++batchCounter}`; // saved decks outlive the counter
    // The readout states the answers, so alt text only carries it once the whole graph shows.
    // Students who get the file can read alt text.
    const slide = (svg, title, slideName, note, answers = true) => ({
      title, name: slideName || title, svgText: serialize(svg), stepNames, batch, graph: name,
      readout: [note, answers ? readout : ''].filter(Boolean).join('. '),
    });

    if (stepNames && stepNames.length && content === 'build') {
      return stepNames.map((step, i) => slide(rawSVG(cfg, { stepLimit: i + 1 }), `${name}: ${step}`, `Step ${i + 1}: ${step}`, `Step ${i + 1} of ${stepNames.length}, ${step}`, i === stepNames.length - 1));
    }
    if (content === 'build' || content === 'qa') {
      const question = `${name}: Question`, answer = `${name}: Answer`;
      if (stepNames && stepNames.length) {
        const shown = Math.min(def.questionStep || 1, stepNames.length);
        return [slide(rawSVG(cfg, { stepLimit: shown }), question, 'Question', 'Question version', false), slide(rawSVG(cfg, { stepLimit: stepNames.length }), answer, 'Answer', 'Answer key')];
      }
      if (field) {
        const pair = [
          withToggle(field, 'question', () => slide(rawSVG(cfg), question, 'Question', 'Question version', false)),
          withToggle(field, 'answer', () => slide(rawSVG(cfg), answer, 'Answer', 'Answer key')),
        ];
        render(); // building writes the equilibrium readout, so put the preview's back
        return pair;
      }
      if (content === 'qa') return [slide(axesOnly(rawSVG(cfg)), question, 'Question', 'Blank axes', false), slide(rawSVG(cfg), answer, 'Answer', 'Answer key')];
    }
    const partial = (field && toggleVal(field) === 'question')
      || (stepNames && stepNames.length && +val(`${cfg.type}____step`) < stepNames.length);
    return [slide(rawSVG(cfg), name, name, partial ? 'Question version' : '', !partial)];
  }

  function altText(s, svg) {
    const { axes, labels } = graphVocabulary(flatten(svg).items);
    const parts = [`Economics graph: ${s.title}.`];
    if (s.readout) parts.push(/[.!?]$/.test(s.readout) ? s.readout : `${s.readout}.`);
    if (axes.length) parts.push(`Axes: ${axes.join(' and ')}.`);
    if (labels.length) parts.push(`Labeled: ${labels.join(', ')}.`);
    return parts.join(' ');
  }

  // Theme a kept slide and give it its name and description
  function finishSlide(s) {
    const svg = EconThemes.apply(parseSVG(s.svgText));
    const alt = altText(s, svg);
    labelSVG(svg, s.title, alt);
    return { ...s, svg, alt };
  }

  function labelSVG(svg, title, description) {
    svg.querySelectorAll(':scope > title, :scope > desc').forEach(n => n.remove());
    const desc = el('desc');
    desc.textContent = description;
    svg.insertBefore(desc, svg.firstChild);
    const t = el('title');
    t.textContent = title;
    svg.insertBefore(t, svg.firstChild);
    svg.setAttribute('role', 'img');
    return svg;
  }

  // The current graph, themed and labeled, ready to save
  function finishedSVG() {
    return finishSlide(collectSlides('current')[0]);
  }

  async function currentPptx(opts = {}) {
    const raw = collectSlides(opts.content || 'current');
    const slides = raw.map(finishSlide);
    return { bytes: await buildPptx({ ...opts, slides, docTitle: raw[0].graph }), slides: slides.length };
  }

  function fileStem(cfg = getConfig()) { return `econ-graph-${cfg.type}`; }

  // ---- TikZ for LaTeX exams, using the course's color names and axis style ----

  const TIKZ_INK = (() => {
    const names = { supply: 'supplyc', demand: 'demandc', shiftSupply: 'supplyc', shiftDemand: 'demandc', social: 'subsc', policy: 'ctrlc', tax: 'taxc', ink: 'black', guide: 'gray' };
    const map = { '000000': 'black', 222222: 'black', 333333: 'black!80', 555555: 'black!70', CCCCCC: 'gray!35', '7F8C8D': 'gray', E74C3C: 'supplyc', F39C12: 'ctrlc' };
    const hexOf = c => parsePaint(c).hex;
    Object.entries(names).forEach(([k, name]) => { if (C[k]) map[hexOf(C[k])] = name; });
    return map;
  })();
  const SHIFT_INK = new Set([C.shiftSupply, C.shiftDemand].map(c => parsePaint(c).hex));
  const TIKZ_FILL = { cs: 'csfill', ps: 'psfill', dwl: 'dwlfill', revenue: 'revfill', cost: 'ctrlc!20', profit: 'subsc!22', loss: 'supplyc!35', gain: 'subsc!22', neutral: 'ctrlc!15' };
  const TIKZ_PREAMBLE = [
    '\\usepackage{tikz}',
    '\\usetikzlibrary{calc,arrows.meta,patterns,intersections}',
    '\\definecolor{supplyc}{HTML}{C0392B}',
    '\\definecolor{demandc}{HTML}{2471A3}',
    '\\definecolor{taxc}{HTML}{8E44AD}',
    '\\definecolor{ctrlc}{HTML}{D35400}',
    '\\definecolor{subsc}{HTML}{27AE60}',
    '\\colorlet{csfill}{demandc!22}',
    '\\colorlet{psfill}{supplyc!22}',
    '\\colorlet{dwlfill}{gray!45}',
    '\\colorlet{revfill}{taxc!20}',
  ];

  const TEX_CHARS = {
    '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', $: '\\$', '#': '\\#', _: '\\_', '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
    '<': '\\textless{}', '>': '\\textgreater{}',
    '→': '$\\rightarrow$', '←': '$\\leftarrow$', '↑': '$\\uparrow$', '↓': '$\\downarrow$', '×': '$\\times$', '÷': '$\\div$', '−': '$-$', '–': '--', '—': '---',
    '≤': '$\\leq$', '≥': '$\\geq$', '≠': '$\\neq$', '≈': '$\\approx$', '±': '$\\pm$', '·': '$\\cdot$', '°': '$^\\circ$', '…': '\\ldots{}', '∞': '$\\infty$', '∗': '$^*$',
    'Δ': '$\\Delta$', 'π': '$\\pi$', 'ε': '$\\varepsilon$', 'α': '$\\alpha$', 'β': '$\\beta$', 'γ': '$\\gamma$', 'δ': '$\\delta$', 'λ': '$\\lambda$', 'μ': '$\\mu$', 'σ': '$\\sigma$', '∂': '$\\partial$',
    '“': '``', '”': "''", '‘': '`', '’': "'", '¢': '\\textcent{}', '€': '\\texteuro{}', '£': '\\pounds{}',
    '₀': '$_0$', '₁': '$_1$', '₂': '$_2$', '₃': '$_3$', '₄': '$_4$', '₅': '$_5$', '₆': '$_6$', '₇': '$_7$', '₈': '$_8$', '₉': '$_9$',
    '⁰': '$^0$', '¹': '$^1$', '²': '$^2$', '³': '$^3$', 'ᵢ': '$_i$',
  };

  function texEscape(text) {
    // Labels such as S0 and Q1 get subscripts, as the exams write them; Q* gets its star
    const short = String(text).match(/^([A-Za-z]{1,3})(\d{1,2})$/);
    if (short) return `${short[1]}$_{${short[2]}}$`;
    const star = String(text).match(/^([A-Za-z]{1,3})\*$/);
    if (star) return `${star[1]}$^*$`;
    return [...String(text)].map(ch => {
      if (TEX_CHARS[ch] !== undefined) return TEX_CHARS[ch];
      // pdflatex reads accented Latin letters directly; anything further afield would stop the build
      if (ch.charCodeAt(0) < 128 || (ch >= 'À' && ch <= 'ÿ')) return ch;
      return ch.normalize('NFKD').replace(/[^\x20-\x7e]/g, '');
    }).join('');
  }

  const fmt = n => {
    const v = +n.toFixed(2);
    return Object.is(v, -0) ? '0' : String(v);
  };

  function texInk(paint) {
    if (!paint || paint.pattern) return 'black';
    if (TIKZ_INK[paint.hex]) return TIKZ_INK[paint.hex];
    const [r, g, b] = [0, 2, 4].map(i => parseInt(paint.hex.slice(i, i + 2), 16));
    if (Math.max(r, g, b) - Math.min(r, g, b) <= 6) {
      const dark = Math.round((255 - r) / 255 * 100);
      return dark === 0 ? 'white' : dark === 100 ? 'black' : `black!${dark}`;
    }
    return `{rgb,255:red,${r};green,${g};blue,${b}}`;
  }

  // A named color can stand alone in an option list; a mixed one has to say what it colors
  const inkOption = (ink, key) => (ink.startsWith('{') ? `${key}=${ink}` : ink);

  function texStroke(it) {
    const opts = [];
    const ink = texInk(it.stroke);
    if (ink !== 'black') opts.push(inkOption(ink, 'color'));
    opts.push(it.width >= 1.8 ? 'line width=1.6pt' : it.width >= 1.2 ? 'semithick' : 'thin');
    if (it.dash) {
      const seq = it.dash.map(n => +n.toFixed(2));
      const key = seq.join(',');
      if (it.width < 1.2 || ['8,5', '10,5'].includes(key)) opts.push('dashed');
      else {
        const parts = seq.map((n, i) => `${i % 2 ? 'off' : 'on'} ${fmt(n * 0.5)}pt`);
        opts.push(`dash pattern=${parts.join(' ')}`);
      }
    } else if (it.type === 'line' && it.stroke && SHIFT_INK.has(it.stroke.hex)
      && Math.hypot(it.x2 - it.x1, it.y2 - it.y1) >= 60) opts.push('dashed'); // shifted curves are dashed in the exams
    return opts.join(', ');
  }

  function texFont(it, inAxes) {
    if (inAxes) return it.bold ? '\\small' : '\\scriptsize';
    const size = it.size <= 13.5 ? '\\scriptsize' : it.size <= 15.5 ? '\\footnotesize' : '\\small';
    return `${size}${it.bold ? '\\bfseries' : ''}`;
  }

  // Keep a sampled curve short enough to edit by hand. Evenly spaced points smooth cleanly.
  function thinned(points, target = 20) {
    const step = Math.max(1, Math.ceil((points.length - 1) / target));
    const kept = points.filter((_, i) => i % step === 0);
    if (kept[kept.length - 1] !== points[points.length - 1]) kept.push(points[points.length - 1]);
    return kept;
  }

  function findAxes(items) {
    for (const it of items) {
      if (it.type === 'group') {
        if (it.role === 'axes') return it;
        const found = findAxes(it.children);
        if (found) return found;
      }
    }
    return null;
  }

  function axisLines(axes) {
    const lines = axes.children.filter(it => it.type === 'line');
    const longest = pick => lines.filter(pick).sort((a, b) => Math.hypot(b.x2 - b.x1, b.y2 - b.y1) - Math.hypot(a.x2 - a.x1, a.y2 - a.y1))[0];
    return { horizontal: longest(l => Math.abs(l.y2 - l.y1) < 0.5), vertical: longest(l => Math.abs(l.x2 - l.x1) < 0.5) };
  }

  function originOf(items, fallback) {
    const axes = findAxes(items);
    if (axes) {
      const { horizontal, vertical } = axisLines(axes);
      if (horizontal && vertical) return [vertical.x1, horizontal.y1];
    }
    return fallback;
  }

  function texNode(it, T, indent, inAxes) {
    // A value marked on an axis takes exactly the place of a tick label, so it covers any tick
    // label of the same value instead of leaving a ghost behind it
    if (it.background && it.lines.length === 1 && !it.rotation) {
      const ink = texInk(it.fill);
      const opts = [`font=${texFont(it, inAxes)}`, ...(ink !== 'black' ? [`text=${ink}`] : []), 'fill=white', 'inner sep=1.5pt'];
      const text = texEscape(itemText(it));
      if (it.anchor === 'middle' && T.ny(it.y) < 0 && T.ny(it.y) > -1) {
        return `${indent}\\node[below, ${opts.join(', ')}] at (${fmt(T.nx(it.x))},${fmt(-5 * T.s)}) {${text}};`;
      }
      if (it.anchor === 'end' && T.nx(it.x) < 0) {
        return `${indent}\\node[left, ${opts.join(', ')}] at (${fmt(-5 * T.s)},${fmt(T.ny(it.y - it.size * 0.36))}) {${text}};`;
      }
    }
    const opts = [];
    const multi = it.lines.length > 1;
    const side = it.anchor === 'middle' ? '' : it.anchor === 'end' ? ' east' : ' west';
    opts.push(multi ? `anchor=north${side}` : side ? `anchor=base${side}` : 'anchor=base');
    opts.push(`font=${texFont(it, inAxes)}`);
    const ink = texInk(it.fill);
    if (!inAxes && ink !== 'black') opts.push(`text=${ink}`);
    if (it.background) opts.push('fill=white', 'inner sep=1pt');
    else if (multi) opts.push('inner sep=0pt');
    if (multi) opts.push(`align=${it.anchor === 'middle' ? 'center' : it.anchor === 'end' ? 'right' : 'left'}`);
    if (Math.abs(it.rotation) > 0.01) opts.push(`rotate=${fmt(-it.rotation)}`);
    const lines = it.lines.map(line => line.map(run => {
      const body = texEscape(run.text);
      return run.baseline < 0 ? `$_{\\mathrm{${body}}}$` : run.baseline > 0 ? `$^{\\mathrm{${body}}}$` : body;
    }).join(''));
    const y = multi ? T.ny(it.y) + 0.2 : T.ny(it.y); // a multi-line node hangs from its top
    return `${indent}\\node[${opts.join(', ')}] at (${fmt(T.nx(it.x))},${fmt(y)}) {${lines.join(' \\\\ ')}};`;
  }

  function texShape(it, T, indent, inAxes) {
    const at = ([x, y]) => `(${fmt(T.nx(x))},${fmt(T.ny(y))})`;
    if (it.type === 'text') return [texNode(it, T, indent, inAxes)];
    if (it.type === 'line') return [`${indent}\\draw[${texStroke(it)}] ${at([it.x1, it.y1])} -- ${at([it.x2, it.y2])};`];
    if (it.type === 'ellipse') {
      const ink = texInk(it.fill || it.stroke);
      const center = at([it.cx, it.cy]);
      const radius = Math.abs(it.rx - it.ry) > 0.5
        ? `[x radius=${fmt(it.rx * T.s)}, y radius=${fmt(it.ry * T.s)}]`
        : it.rx <= 10 ? '(2.2pt)' : `(${fmt(it.rx * T.s)})`;
      if (it.fill) return [`${indent}\\fill[${inkOption(ink, 'fill')}] ${center} circle ${radius};`];
      return [`${indent}\\draw[${texStroke(it)}] ${center} circle ${radius};`];
    }

    // Shaded areas and shapes share one way of choosing their fill
    const region = it.fill && it.fill.pattern ? it.fill.pattern : it.region;
    let fillOpt = '';
    if (it.fill && it.fill.pattern) fillOpt = `pattern=${(EconThemes.HATCH[it.fill.pattern] || EconThemes.HATCH.neutral).tikz}`;
    else if (region && TIKZ_FILL[region]) fillOpt = TIKZ_FILL[region];
    else if (it.fill) {
      const ink = texInk(it.fill);
      fillOpt = it.fill.alpha < 1 && !ink.startsWith('{') ? `${ink}!${Math.round(it.fill.alpha * 100)}` : inkOption(ink, 'fill');
    }
    const closedPath = it.type === 'poly' ? it.closed : !!it.fill;
    const usesFill = !!fillOpt && closedPath && !(it.type === 'poly' && !it.closed);
    const stroked = it.stroke && it.width > 0;
    const hatched = usesFill && it.fill && it.fill.pattern;
    const command = !usesFill ? '\\draw' : stroked || hatched ? '\\draw' : '\\fill';
    const options = [];
    if (usesFill) options.push(hatched || !stroked || fillOpt.startsWith('fill=') ? fillOpt : `fill=${fillOpt}`);
    if (stroked) options.push(hatched ? 'thin' : texStroke(it));

    const comment = it.region && it.label ? [`${indent}% ${it.label}`] : [];
    if (it.type === 'rect') {
      return [...comment, `${indent}${command}[${options.join(', ')}] ${at([it.x, it.y + it.h])} rectangle ${at([it.x + it.w, it.y])};`];
    }
    if (it.type === 'poly') {
      if (!it.closed && it.points.length >= 12) {
        return [...comment, `${indent}${command}[${options.join(', ')}] plot[smooth] coordinates {${thinned(it.points).map(at).join(' ')}};`];
      }
      return [...comment, `${indent}${command}[${options.join(', ')}] ${it.points.map(at).join(' -- ')}${it.closed ? ' -- cycle' : ''};`];
    }
    const body = it.segs.map(seg => {
      if (seg.c === 'M') return at(seg.pts[0]);
      if (seg.c === 'L') return `-- ${at(seg.pts[0])}`;
      if (seg.c === 'C') return `.. controls ${at(seg.pts[0])} and ${at(seg.pts[1])} .. ${at(seg.pts[2])}`;
      return '-- cycle';
    }).join(' ');
    return [...comment, `${indent}${command}[${options.join(', ')}] ${body};`];
  }

  // Grid lines become two loops rather than a screenful of coordinates
  function texGrid(group, T, indent) {
    const lines = group.children.filter(it => it.type === 'line');
    const vertical = lines.filter(l => Math.abs(l.x2 - l.x1) < 0.5), horizontal = lines.filter(l => Math.abs(l.y2 - l.y1) < 0.5);
    if (vertical.length + horizontal.length !== group.children.length) {
      return group.children.flatMap(it => texShape(it, T, indent, false));
    }
    const style = 'gray!35, line width=0.3pt';
    const out = [];
    if (vertical.length) {
      const ys = vertical.flatMap(l => [T.ny(l.y1), T.ny(l.y2)]);
      out.push(`${indent}\\foreach \\x in {${vertical.map(l => fmt(T.nx(l.x1))).join(',')}}`);
      out.push(`${indent}  \\draw[${style}] (\\x,${fmt(Math.min(...ys))}) -- (\\x,${fmt(Math.max(...ys))});`);
    }
    if (horizontal.length) {
      const xs = horizontal.flatMap(l => [T.nx(l.x1), T.nx(l.x2)]);
      out.push(`${indent}\\foreach \\y in {${horizontal.map(l => fmt(T.ny(l.y1))).join(',')}}`);
      out.push(`${indent}  \\draw[${style}] (${fmt(Math.min(...xs))},\\y) -- (${fmt(Math.max(...xs))},\\y);`);
    }
    return out;
  }

  // The exam axes: thick, with arrowheads, and \scriptsize tick labels in compact loops
  function texAxes(group, T, indent) {
    const out = [];
    const { horizontal, vertical } = axisLines(group);
    const arrow = 'thick, -{Stealth[length=2mm]}';
    const outward = l => {
      const fromX = T.nx(l.x1), fromY = T.ny(l.y1), toX = T.nx(l.x2), toY = T.ny(l.y2);
      return Math.hypot(toX, toY) >= Math.hypot(fromX, fromY) ? [fromX, fromY, toX, toY] : [toX, toY, fromX, fromY];
    };
    [horizontal, vertical].filter(Boolean).forEach(l => {
      const [a, b, c, d] = outward(l);
      out.push(`${indent}\\draw[${arrow}] (${fmt(a)},${fmt(b)}) -- (${fmt(c)},${fmt(d)});`);
    });

    const rest = group.children.filter(it => it !== horizontal && it !== vertical);
    const texts = rest.filter(it => it.type === 'text');
    const ticks = rest.filter(it => it.type === 'line');
    const plain = texts.filter(it => !it.bold && !it.rotation);
    const usable = t => !/[,/]/.test(itemText(t));

    const pairs = (labels, axisTick) => labels.map(t => [t, axisTick(t)]);
    const xLabels = plain.filter(t => t.anchor === 'middle');
    const yLabels = plain.filter(t => t.anchor === 'end');
    const xPairs = pairs(xLabels, t => ticks.find(l => Math.abs(l.x1 - l.x2) < 0.5 && Math.abs(l.x1 - t.x) < 0.5));
    const yPairs = pairs(yLabels, t => ticks.find(l => Math.abs(l.y1 - l.y2) < 0.5 && t.y >= l.y1 && t.y - l.y1 < t.size));
    const compactX = xPairs.length > 0 && xPairs.every(([t, l]) => l && usable(t));
    const compactY = yPairs.length > 0 && yPairs.every(([t, l]) => l && usable(t));
    const used = new Set();
    if (compactX) {
      const [, sample] = xPairs[0];
      const y0 = Math.min(T.ny(sample.y1), T.ny(sample.y2)), y1 = Math.max(T.ny(sample.y1), T.ny(sample.y2));
      out.push(`${indent}\\foreach \\x/\\lab in {${xPairs.map(([t, l]) => `${fmt(T.nx(l.x1))}/${texEscape(itemText(t))}`).join(', ')}}`);
      out.push(`${indent}  \\draw[semithick] (\\x,${fmt(y1)}) -- (\\x,${fmt(y0)}) node[below, font=\\scriptsize, inner sep=1.5pt] {\\lab};`);
      xPairs.forEach(([t, l]) => { used.add(t); used.add(l); });
    }
    if (compactY) {
      const [, sample] = yPairs[0];
      const x0 = Math.min(T.nx(sample.x1), T.nx(sample.x2)), x1 = Math.max(T.nx(sample.x1), T.nx(sample.x2));
      out.push(`${indent}\\foreach \\y/\\lab in {${yPairs.map(([t, l]) => `${fmt(T.ny(l.y1))}/${texEscape(itemText(t))}`).join(', ')}}`);
      out.push(`${indent}  \\draw[semithick] (${fmt(x1)},\\y) -- (${fmt(x0)},\\y) node[left, font=\\scriptsize, inner sep=1.5pt] {\\lab};`);
      yPairs.forEach(([t, l]) => { used.add(t); used.add(l); });
    }
    const widestTick = Math.max(0, ...yLabels.map(t => itemText(t).length));
    const clearX = -(0.32 + widestTick * 0.14), clearY = -0.72;
    rest.filter(it => !used.has(it)).forEach(it => {
      const isTitle = it.type === 'text' && it.bold;
      const spot = !isTitle ? T : {
        ...T,
        nx: x => (it.rotation ? Math.min(T.nx(x), clearX) : T.nx(x)),
        ny: y => (it.rotation ? T.ny(y) : Math.min(T.ny(y), clearY)),
      };
      out.push(...texShape(it, spot, indent, true));
    });
    return out;
  }

  function texItems(items, T, indent, ctx) {
    const out = [];
    let panelNumber = 0;
    items.forEach(it => {
      if (it.type !== 'group') { out.push(...texShape(it, T, indent, false)); return; }
      if (it.role === 'grid') {
        out.push(`${indent}% Grid`, ...texGrid(it, T, indent));
      } else if (it.role === 'axes') {
        out.push(`${indent}% Axes`, ...texAxes(it, T, indent));
      } else if (it.role === 'step') {
        const stepName = ctx.stepNames && ctx.stepNames[it.step - 1];
        out.push(`${indent}% Step ${it.step}${stepName ? `: ${stepName}` : ''}`);
        const hide = ctx.answersAfter !== undefined && it.step > ctx.answersAfter;
        if (hide) out.push(`${indent}\\ifprintanswers`);
        // The step's comment already names a shaded area of the same name
        out.push(...texItems(it.children, T, hide ? `${indent}  ` : indent, ctx).filter(line => line.trim() !== `% ${stepName}`));
        if (hide) out.push(`${indent}\\fi`);
      } else if (it.role === 'panel') {
        panelNumber += 1;
        const [px, py] = originOf(it.children, [it.box.x + PAD.left, it.box.y + it.box.h - PAD.bottom]);
        const panelT = { s: T.s, nx: x => (x - px) * T.s, ny: y => (py - y) * T.s };
        if (ctx.panels > 1 || it.title) out.push(`${indent}% ${ctx.panels > 1 ? `Panel ${panelNumber}` : 'Panel'}${it.title ? `: ${it.title}` : ''}`);
        // The first panel's axes meet at (0,0), so only the others need moving
        const moved = fmt(T.nx(px)) !== '0' || fmt(T.ny(py)) !== '0';
        if (moved) out.push(`${indent}\\begin{scope}[shift={(${fmt(T.nx(px))},${fmt(T.ny(py))})}]`);
        out.push(...texItems(it.children, panelT, moved ? `${indent}  ` : indent, ctx));
        if (moved) out.push(`${indent}\\end{scope}`);
      } else {
        out.push(...texItems(it.children, T, indent, ctx));
      }
    });
    return out;
  }

  // opts: { widthCm, preamble, stepNames, answersAfter, title }
  function tikzFromSVG(svg, opts = {}) {
    const { size, items } = flatten(svg);
    const printIn = parseFloat(svg.getAttribute('data-print-width-in'));
    let s;
    if (opts.widthCm > 0) s = opts.widthCm / size.w;
    else if (printIn) s = printIn * 2.54 / size.w;
    else s = Math.min(0.0125, 16.5 / size.w, 20 / size.h); // 10 cm per panel, and no wider than an exam page
    const [ox, oy] = originOf(items, [PAD.left, size.h - PAD.bottom]);
    const T = { s, nx: x => (x - ox) * s, ny: y => (oy - y) * s };

    const head = [`% ${opts.title || 'Economics graph'}, from the Economics Graph Generator.`];
    if (opts.preamble !== false) {
      head.push('% Your exam preamble already has everything this needs. To compile it anywhere else,');
      head.push('% uncomment these lines and put them before \\begin{document}:');
      TIKZ_PREAMBLE.forEach(line => head.push(`% ${line}`));
      if (opts.answersAfter !== undefined) head.push('% \\newif\\ifprintanswers \\printanswerstrue');
    }
    const seen = new Set();
    const body = texItems(items, T, '  ', { ...opts, panels: items.filter(it => it.role === 'panel').length }).filter(line => {
      // Some types draw the same guide twice; once is enough on paper. Scopes repeat coordinates legitimately.
      if (!/^\s*\\(draw|fill)\[/.test(line)) { if (/scope/.test(line)) seen.clear(); return true; }
      if (seen.has(line.trim())) return false;
      seen.add(line.trim());
      return true;
    });
    return [...head, '\\begin{tikzpicture}', ...body, '\\end{tikzpicture}'].join('\n');
  }

  // opts: { widthCm, preamble, answers }. With answers, later steps go inside \ifprintanswers,
  // the way the exams keep the answer key in one file.
  function currentTikz(opts = {}) {
    const cfg = getConfig();
    const def = GraphTypes.get(cfg.type);
    const stepNames = def && def.steps ? def.steps : null;
    const split = !!(opts.answers && stepNames && stepNames.length > 1);
    const raw = rawSVG(cfg, split ? { stepLimit: stepNames.length } : {});
    const svg = EconThemes.apply(raw, EconThemes.current(), { fitText: false });
    return tikzFromSVG(svg, {
      ...opts,
      title: graphName(cfg),
      stepNames,
      answersAfter: split ? Math.min(def.questionStep || 1, stepNames.length) : undefined,
    });
  }

  // ---- Blank graph paper ----

  const PAPER_LAYOUTS = { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [2, 3] };
  const positive = (n, fallback) => (n > 0 ? n : fallback);

  GraphTypes.register({
    id: PAPER_ID,
    label: 'Blank Graph Paper',
    group: 'Worksheets',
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
      const [cols, rows] = PAPER_LAYOUTS[v.copies] || PAPER_LAYOUTS[1];
      const widthIn = Math.min(Math.max(+v.widthIn || 6, 2), 16), heightIn = Math.min(Math.max(+v.heightIn || 4.5, 1.5), 16);
      return {
        xMax, yMax, xStep, yStep, cols, rows, widthIn, heightIn,
        xTicks: tickValues(0, xMax, xStep), yTicks: tickValues(0, yMax, yStep),
        sheetW: cols * widthIn, sheetH: rows * heightIn,
      };
    },

    // Only used when something builds this type directly; the page goes through buildPaper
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

  function drawPaperPanel(panel, m, v, cfg, w, h) {
    const pad = { left: 62, right: 22, top: 16, bottom: 52 };
    const x0 = pad.left, x1 = w - pad.right, y0 = h - pad.bottom, y1 = pad.top;
    const X = q => x0 + q / m.xMax * (x1 - x0), Y = p => y0 - p / m.yMax * (y0 - y1);
    if (cfg.showGrid) {
      const grid = el('g', { class: 'grid' }, panel);
      m.xTicks.forEach(q => el('line', { x1: X(q), y1, x2: X(q), y2: y0, stroke: '#bbb', 'stroke-width': 1 }, grid));
      m.yTicks.forEach(p => el('line', { x1: x0, y1: Y(p), x2: x1, y2: Y(p), stroke: '#bbb', 'stroke-width': 1 }, grid));
    }
    const axes = el('g', { class: 'axes' }, panel);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y0, stroke: '#222', 'stroke-width': 2 }, axes);
    el('line', { x1: x0, y1: y0, x2: x0, y2: y1, stroke: '#222', 'stroke-width': 2 }, axes);
    if (!cfg.symbolic) {
      m.xTicks.slice(1).forEach(q => {
        el('line', { x1: X(q), y1: y0, x2: X(q), y2: y0 + 5, stroke: '#222', 'stroke-width': 1.5 }, axes);
        el('text', { x: X(q), y: y0 + 18, 'text-anchor': 'middle', 'font-size': 11, fill: '#333' }, axes).textContent = q;
      });
      m.yTicks.slice(1).forEach(p => {
        el('line', { x1: x0 - 5, y1: Y(p), x2: x0, y2: Y(p), stroke: '#222', 'stroke-width': 1.5 }, axes);
        el('text', { x: x0 - 9, y: Y(p) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#333' }, axes).textContent = `${v.prefix || ''}${p}`;
      });
    }
    el('text', { x: (x0 + x1) / 2, y: h - 12, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#222' }, axes).textContent = v.xTitle;
    const my = (y0 + y1) / 2;
    el('text', { x: 16, y: my, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 'bold', fill: '#222', transform: `rotate(-90, 16, ${my})` }, axes).textContent = v.yTitle;
  }

  function buildPaper(cfg, forExport) {
    const def = GraphTypes.get(PAPER_ID);
    const v = {};
    def.fields.forEach(f => { if (f.id) v[f.id] = val(`${PAPER_ID}__${f.id}`); });
    const m = def.compute(v);
    const w = m.widthIn * UNITS_PER_INCH, h = m.heightIn * UNITS_PER_INCH;
    const cw = m.cols * w, ch = m.rows * h;

    const root = document.createElementNS(SVG_NS, 'svg');
    root.setAttribute('xmlns', SVG_NS);
    root.setAttribute('viewBox', `0 0 ${cw} ${ch}`);
    root.setAttribute('data-print-width-in', m.sheetW);
    const font = `font-family: ${cfg.font}, Arial, sans-serif;`;
    if (forExport) {
      root.setAttribute('width', cw);
      root.setAttribute('height', ch);
      root.setAttribute('style', font);
    } else {
      root.setAttribute('width', '100%');
      root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
      root.setAttribute('style', `${font} max-width: ${cw}px;`);
    }
    el('rect', { x: 0, y: 0, width: cw, height: ch, fill: 'white' }, root);
    for (let i = 0; i < m.cols * m.rows; i++) {
      const panel = el('svg', { x: (i % m.cols) * w, y: Math.floor(i / m.cols) * h, width: w, height: h, viewBox: `0 0 ${w} ${h}` }, root);
      drawPaperPanel(panel, m, v, cfg, w, h);
    }
    if (!forExport) {
      const box = document.getElementById('graph-readout');
      if (box) box.textContent = def.summary(m).map(([label, value]) => `${label}: ${value}`).join('   |   ');
    }
    return root;
  }

  const themedBuild = buildSVG;
  buildSVG = function (cfg, forExport) {
    return cfg.type === PAPER_ID ? EconThemes.apply(buildPaper(cfg, forExport)) : themedBuild(cfg, forExport);
  };

  // ---- Deck builder ----

  const DECK_KEY = 'econGraphDeck';
  let deck = [];
  try {
    const saved = JSON.parse(localStorage.getItem(DECK_KEY) || '[]');
    if (Array.isArray(saved)) deck = saved.filter(e => e && Array.isArray(e.slides));
  } catch (e) { /* start with an empty deck */ }

  function saveDeck() {
    try { localStorage.setItem(DECK_KEY, JSON.stringify(deck)); } catch (e) { /* the deck still works until the page closes */ }
    renderDeck();
  }

  function addToDeck(content = 'current') {
    const slides = collectSlides(content);
    const words = { current: '', build: `build, ${slides.length} slides`, qa: 'question and answer' };
    deck.push({ label: slides[0].graph, note: slides.length > 1 ? (words[content] || `${slides.length} slides`) : '', slides });
    saveDeck();
    return deck.length;
  }

  function moveInDeck(i, by) {
    const j = i + by;
    if (j < 0 || j >= deck.length) return;
    [deck[i], deck[j]] = [deck[j], deck[i]];
    saveDeck();
  }

  function removeFromDeck(i) {
    deck.splice(i, 1);
    saveDeck();
  }

  function clearDeck() {
    deck = [];
    saveDeck();
  }

  // Themes apply when the deck is exported, so one deck can come out in color or for print
  async function deckPptx(opts = {}) {
    if (!deck.length) throw new Error('The deck is empty.');
    const slides = deck.flatMap(entry => entry.slides).map(finishSlide);
    return { bytes: await buildPptx({ ...opts, slides, docTitle: 'Economics graphs' }), slides: slides.length };
  }

  // ---- Controls ----

  const ui = {};

  function labeled(text, control) {
    const wrap = document.createElement('div');
    wrap.className = 'form-group';
    const label = document.createElement('label');
    label.textContent = text;
    label.htmlFor = control.id;
    wrap.append(label, control);
    return wrap;
  }

  function selectOf(id, options, value) {
    const select = document.createElement('select');
    select.id = id;
    options.forEach(([v, text]) => select.add(new Option(text, v, false, v === value)));
    return select;
  }

  function checkboxOf(id, text, checked) {
    const wrap = document.createElement('div');
    wrap.className = 'checkbox-row';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = id;
    input.checked = checked;
    const label = document.createElement('label');
    label.htmlFor = id;
    label.textContent = text;
    wrap.append(input, label);
    return { wrap, input };
  }

  function buttonOf(text, classes, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `export-btn ${classes}`;
    btn.textContent = text;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function fullRow(...children) {
    const row = document.createElement('div');
    row.style.cssText = 'flex-basis:100%;';
    row.append(...children);
    return row;
  }

  function pptxOptions() {
    return {
      size: ui.size.value,
      format: ui.format.value,
      titles: ui.titles.checked,
      content: ui.content.value,
    };
  }

  function renderDeck() {
    if (!ui.deckList) return;
    ui.deckList.innerHTML = '';
    ui.deckExport.textContent = `Export Deck (${deck.reduce((n, e) => n + e.slides.length, 0)})`;
    ui.deckExport.disabled = !deck.length;
    ui.deckExport.style.opacity = deck.length ? '1' : '0.5';
    deck.forEach((entry, i) => {
      const row = document.createElement('li');
      row.style.cssText = 'display:flex;align-items:center;gap:4px;font-size:0.85rem;padding:2px 0;';
      const name = document.createElement('span');
      name.style.flex = '1';
      name.textContent = `${i + 1}. ${entry.label}${entry.note ? ` (${entry.note})` : ''}`;
      const mini = (text, title, fn) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'toggle-btn';
        b.style.padding = '0 8px';
        b.textContent = text;
        b.title = title;
        b.setAttribute('aria-label', `${title}: ${entry.label}`);
        b.addEventListener('click', fn);
        return b;
      };
      row.append(name, mini('↑', 'Move up', () => moveInDeck(i, -1)), mini('↓', 'Move down', () => moveInDeck(i, 1)), mini('×', 'Remove', () => removeFromDeck(i)));
      ui.deckList.appendChild(row);
    });
    ui.deckClear.style.display = deck.length ? '' : 'none';
  }

  function mountControls() {
    const host = document.getElementById('export-extra');
    if (!host) return;

    const theme = selectOf('exp-theme', EconThemes.THEMES.map(t => [t.id, t.label]), EconThemes.current());
    theme.addEventListener('change', () => { EconThemes.set(theme.value); render(); });

    ui.size = selectOf('exp-size', Object.entries(SLIDE_SIZES).map(([k, s]) => [k, s.label]), '16x9');
    ui.format = selectOf('exp-format', [['editable', 'Editable shapes'], ['picture', 'Picture']], 'editable');
    ui.content = selectOf('exp-content', [['current', 'Current view, one slide'], ['build', 'Build sequence, one slide per step'], ['qa', 'Question and Answer pair']], 'current');
    const titles = checkboxOf('exp-titles', 'Put a title on each slide', true);
    ui.titles = titles.input;

    const grid = document.createElement('div');
    grid.className = 'form-row';
    grid.append(labeled('Theme', theme), labeled('Slide size', ui.size), labeled('PowerPoint contains', ui.format), labeled('PowerPoint slides', ui.content));

    ui.deckExport = buttonOf('Export Deck (0)', 'bg-orange-600 text-white', () => exportDeck());
    ui.deckClear = buttonOf('Clear Deck', 'bg-gray-200 text-gray-800', () => { clearDeck(); showStatus('Deck cleared.'); });
    ui.deckList = document.createElement('ol');
    ui.deckList.setAttribute('aria-label', 'Graphs in the deck');
    ui.deckList.style.cssText = 'list-style:none;margin:6px 0 0;padding:0;';

    const deckButtons = document.createElement('div');
    deckButtons.className = 'flex flex-wrap gap-2';
    deckButtons.append(
      buttonOf('Add to Deck', 'bg-orange-100 text-orange-900', () => {
        const count = addToDeck(ui.content.value);
        showStatus(`Added. The deck now has ${count} ${count === 1 ? 'graph' : 'graphs'}.`);
      }),
      ui.deckExport,
      ui.deckClear,
    );

    ui.tikzWidth = document.createElement('input');
    ui.tikzWidth.type = 'number';
    ui.tikzWidth.id = 'exp-tikz-width';
    ui.tikzWidth.min = '2';
    ui.tikzWidth.step = '0.5';
    ui.tikzWidth.placeholder = 'Automatic';
    const preamble = checkboxOf('exp-tikz-preamble', 'Include color definitions as comments', true);
    const answers = checkboxOf('exp-tikz-answers', 'Put later steps inside \\ifprintanswers', false);
    ui.tikzPreamble = preamble.input;
    ui.tikzAnswers = answers.input;
    ui.tikzOut = document.createElement('textarea');
    ui.tikzOut.id = 'exp-tikz-out';
    ui.tikzOut.readOnly = true;
    ui.tikzOut.rows = 8;
    ui.tikzOut.setAttribute('aria-label', 'TikZ code');
    ui.tikzOut.style.cssText = 'display:none;width:100%;margin-top:6px;font-family:monospace;font-size:0.72rem;border:1px solid #d1d5db;border-radius:6px;padding:6px;white-space:pre;';

    const tikzRow = document.createElement('div');
    tikzRow.className = 'flex flex-wrap gap-2 items-center';
    tikzRow.append(buttonOf('Copy TikZ', 'bg-purple-700 text-white', () => copyTikz()));

    const header = text => {
      const h = document.createElement('div');
      h.className = 'section-header';
      h.textContent = text;
      return h;
    };

    host.append(
      fullRow(grid, titles.wrap),
      fullRow(header('Deck'), deckButtons, ui.deckList),
      fullRow(header('LaTeX'), tikzRow, labeled('TikZ width in cm', ui.tikzWidth), preamble.wrap, answers.wrap, ui.tikzOut),
    );
    renderDeck();
  }

  document.addEventListener('DOMContentLoaded', () => {
    mountControls();
    // This file loads before the graph types, but worksheets belong after them
    const paperBtn = document.querySelector(`.graph-type-btn[data-type="${PAPER_ID}"]`);
    if (paperBtn) paperBtn.parentElement.appendChild(paperBtn);
  });

  function tikzOptions() {
    return {
      widthCm: ui.tikzWidth ? parseFloat(ui.tikzWidth.value) || 0 : 0,
      preamble: ui.tikzPreamble ? ui.tikzPreamble.checked : true,
      answers: ui.tikzAnswers ? ui.tikzAnswers.checked : false,
    };
  }

  function showTikz(code) {
    if (!ui.tikzOut) return;
    ui.tikzOut.value = code;
    ui.tikzOut.style.display = 'block';
  }

  return {
    PPTX_MIME, UNITS_PER_INCH, SLIDE_SIZES,
    flatten, canvasSize, renderPNG, finishedSVG, finishSlide, collectSlides, labelSVG,
    buildPptx, currentPptx, deckPptx, addToDeck, clearDeck, moveInDeck, removeFromDeck,
    currentTikz, tikzFromSVG, texEscape, fileStem, pptxOptions, tikzOptions, showTikz,
    deckSize: () => deck.length,
  };
})();

// ---- The buttons ----

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function exportPNG() {
  try {
    const { svg } = EconExports.finishedSVG();
    // Graph paper is drawn at 100 units per inch, so three times that prints at 300 dpi
    const blob = await EconExports.renderPNG(svg, svg.hasAttribute('data-print-width-in') ? 3 : 2);
    downloadBlob(blob, `${EconExports.fileStem()}.png`);
    showStatus('PNG exported!');
  } catch (e) {
    showStatus(`PNG export failed: ${e.message}`);
  }
}

function exportSVG() {
  try {
    const { svg } = EconExports.finishedSVG();
    const printIn = parseFloat(svg.getAttribute('data-print-width-in'));
    if (printIn) {
      const { w, h } = EconExports.canvasSize(svg);
      svg.setAttribute('width', `${printIn}in`);
      svg.setAttribute('height', `${printIn * h / w}in`);
    }
    const text = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svg)}`;
    downloadBlob(new Blob([text], { type: 'image/svg+xml' }), `${EconExports.fileStem()}.svg`);
    showStatus('SVG exported!');
  } catch (e) {
    showStatus(`SVG export failed: ${e.message}`);
  }
}

async function exportPPTX() {
  if (typeof JSZip === 'undefined') { showStatus('PPTX export unavailable: JSZip library failed to load. Check internet connection.'); return; }
  showStatus('Generating PPTX...');
  try {
    const { bytes, slides } = await EconExports.currentPptx(EconExports.pptxOptions());
    downloadBlob(new Blob([bytes], { type: EconExports.PPTX_MIME }), `${EconExports.fileStem()}.pptx`);
    const noSteps = slides === 1 && EconExports.pptxOptions().content === 'build' ? ' This graph has no build steps.' : '';
    showStatus(`PPTX exported, ${slides} ${slides === 1 ? 'slide' : 'slides'}.${noSteps}`);
  } catch (e) {
    showStatus(`PPTX export failed: ${e.message}`);
  }
}

async function exportDeck() {
  if (typeof JSZip === 'undefined') { showStatus('PPTX export unavailable: JSZip library failed to load. Check internet connection.'); return; }
  showStatus('Generating deck...');
  try {
    const { bytes, slides } = await EconExports.deckPptx(EconExports.pptxOptions());
    downloadBlob(new Blob([bytes], { type: EconExports.PPTX_MIME }), 'econ-graph-deck.pptx');
    showStatus(`Deck exported, ${slides} ${slides === 1 ? 'slide' : 'slides'}.`);
  } catch (e) {
    showStatus(`Deck export failed: ${e.message}`);
  }
}

async function copyToClipboard() {
  try {
    const { svg } = EconExports.finishedSVG();
    const blob = await EconExports.renderPNG(svg, 2);
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    showStatus('Copied to clipboard! Paste into PowerPoint.');
  } catch (e) {
    showStatus('Clipboard copy failed. Try using PNG export instead.');
  }
}

async function copyTikz() {
  let code;
  try {
    code = EconExports.currentTikz(EconExports.tikzOptions());
  } catch (e) {
    showStatus(`TikZ export failed: ${e.message}`);
    return;
  }
  EconExports.showTikz(code);
  try {
    await navigator.clipboard.writeText(code);
    showStatus('TikZ copied. Paste it into your exam.');
  } catch (e) {
    showStatus('The browser blocked the clipboard. Copy the code from the box below.');
  }
}

function showStatus(msg) {
  const box = document.getElementById('exportStatus');
  box.textContent = msg;
  clearTimeout(showStatus.timer);
  showStatus.timer = setTimeout(() => { box.textContent = ''; }, 4000);
}
