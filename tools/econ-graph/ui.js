// ==============================================================
// UI WIRING
// ==============================================================

const DEFAULT_TYPE = 'supply-demand';
const STATE_APP = 'econ-graph-generator';
const STATE_VERSION = 1;
// Controls that aren't part of a graph: a developer overlay, and the file picker itself
const NOT_STATE = new Set(['debugOverlay', 'loadFile']);
// Narrower than this the page is one column, and side-by-side panels would be too small to read.
// Wider, the page has room for two at a readable size, however many a type puts in a row.
const STACK_PANELS = window.matchMedia('(max-width: 1023px)');
const WIDE_PREVIEW_COLS = 2;

let currentType = null;
let pristineControls = {};   // every control as the page first loaded it
let cleanFragment = '';      // the state of an untouched page, which needs no URL fragment
let lastFragment = '';
let urlTimer = null;

// ---- Which types exist ----

// The original types nothing has replaced, then the registered ones
function pickerEntries() {
  const registered = GraphTypes.all();
  const replaced = new Set(registered.flatMap(def => GraphTypes.replacedIds(def).filter(id => id !== def.id)));
  const legacy = typeof LEGACY_TYPES === 'undefined' ? [] : LEGACY_TYPES;
  return [...legacy.filter(t => !GraphTypes.get(t.id)), ...registered].filter(t => !replaced.has(t.id));
}

// The type to show for an id: itself, or whatever replaced it. Null if there's no such type.
function resolveType(id) {
  const replacement = GraphTypes.replacementFor(id);
  if (replacement) return replacement.id;
  return pickerEntries().some(t => t.id === id) ? id : null;
}

// ---- Type picker ----

function buildPicker() {
  const host = document.getElementById('graph-type-buttons');
  const rail = document.createElement('div');
  rail.className = 'chapter-rail';
  rail.setAttribute('role', 'tablist');
  rail.setAttribute('aria-label', 'Course chapter');
  host.appendChild(rail);

  GraphTypes.pickerSections(pickerEntries()).forEach((section, i) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'chapter-tab';
    tab.id = `chapter-tab-${i}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `chapter-panel-${i}`);
    tab.setAttribute('aria-selected', 'false');
    tab.tabIndex = -1;
    tab.textContent = section.group.name;
    if (section.group.chapter) {
      const chapter = document.createElement('small');
      chapter.textContent = section.group.chapter;
      tab.appendChild(chapter);
    }
    rail.appendChild(tab);

    const panel = document.createElement('div');
    panel.className = 'chapter-panel';
    panel.id = `chapter-panel-${i}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.hidden = true;
    section.types.forEach(entry => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'graph-type-btn';
      btn.dataset.type = entry.id;
      btn.setAttribute('aria-pressed', 'false');
      btn.textContent = entry.label;
      panel.appendChild(btn);
    });
    host.appendChild(panel);
  });

  host.addEventListener('click', e => {
    const tab = e.target.closest('.chapter-tab');
    if (tab) showChapter(tab);
    const btn = e.target.closest('.graph-type-btn');
    if (btn) selectType(btn.dataset.type);
  });

  // The chapters are one stop for the Tab key; arrow keys move between them
  rail.addEventListener('keydown', e => {
    const tabs = [...rail.querySelectorAll('.chapter-tab')];
    const i = tabs.indexOf(document.activeElement);
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (i < 0 || to === undefined) return;
    e.preventDefault();
    const tab = tabs[(to + tabs.length) % tabs.length];
    showChapter(tab);
    tab.focus();
  });
}

function showChapter(tab) {
  document.querySelectorAll('.chapter-tab').forEach(t => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  // The rail scrolls sideways on a phone. Move it by hand so the page itself doesn't jump.
  const rail = tab.parentElement;
  if (rail.scrollWidth > rail.clientWidth) {
    rail.scrollLeft = tab.offsetLeft - rail.offsetLeft - (rail.clientWidth - tab.offsetWidth) / 2;
  }
}

function selectType(id) {
  currentType = id;

  document.querySelectorAll('.graph-type-btn').forEach(b => {
    const on = b.dataset.type === id;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  const active = document.querySelector('.graph-type-btn.active');
  const tab = active && document.getElementById(active.parentElement.getAttribute('aria-labelledby'));
  document.querySelectorAll('.chapter-tab').forEach(t => t.classList.toggle('has-current', t === tab));
  if (tab) showChapter(tab);

  // Show/hide type-specific sections
  document.querySelectorAll('[id^="section-"]').forEach(s => s.classList.add('hidden'));
  const section = document.getElementById(`section-${currentType}`);
  if (section) section.classList.remove('hidden');

  // Registered types say what they use; the original types go by name
  const def = GraphTypes.get(currentType);
  const noSD = currentType === 'cost-curves' || currentType === 'budget';

  // Show/hide supply & demand inputs (not used by cost-curves or budget)
  const sdInputs = document.getElementById('sd-inputs');
  if (sdInputs) {
    sdInputs.style.display = (def ? def.usesSD : !noSD) ? '' : 'none';
  }

  // Show/hide Good Name, Qty Unit, Price Prefix (not relevant for budget or cost-curves)
  const sdLabels = document.getElementById('sd-labels');
  if (sdLabels) {
    sdLabels.style.display = (def ? def.usesLabels !== false : !noSD) ? '' : 'none';
  }

  // Swap range field labels for budget tab (Good X / Good Y instead of Qty / Price)
  const isBudget = currentType === 'budget';
  const lbl = (id, txt) => { const e = document.getElementById(id); if (e) e.textContent = txt; };
  lbl('lbl-qtyMin', isBudget ? 'Good X Min' : 'Qty Min');
  lbl('lbl-qtyMax', isBudget ? 'Good X Max' : 'Qty Max');
  lbl('lbl-qtyStep', isBudget ? 'Good X Step' : 'Qty Tick Step');
  lbl('lbl-priceMin', isBudget ? 'Good Y Min' : 'Price Min');
  lbl('lbl-priceMax', isBudget ? 'Good Y Max' : 'Price Max');
  lbl('lbl-priceStep', isBudget ? 'Good Y Step' : 'Price Tick Step');

  render();
}

// ---- Drawing ----

function render() {
  const readout = document.getElementById('graph-readout');
  const container = document.getElementById('svgPreview');
  readout.textContent = '';
  let cfg, svg;
  try {
    cfg = getConfig();
    cfg.previewCols = STACK_PANELS.matches ? 1 : WIDE_PREVIEW_COLS;
    svg = buildSVG(cfg);
  } catch (e) {
    // Half-typed numbers can describe a graph that doesn't exist yet, so keep the last good drawing
    console.warn(e);
    container.classList.add('stale');
    readout.textContent = `This graph can't be drawn with these numbers (${e.message}).`;
    scheduleUrlSync();
    return;
  }
  container.classList.remove('stale');
  container.innerHTML = '';
  container.appendChild(svg);
  showEquilibrium(cfg);
  arrangePreview(svg);
  describePreview(svg);
  scheduleUrlSync();
}

// Registered types don't write the box in the shared S0/D0 section, so keep it current for them
function showEquilibrium(cfg) {
  const def = GraphTypes.get(currentType);
  const box = document.getElementById('eqDisplay');
  if (!box || !def || !def.usesSD) return;
  const eq = intersect(cfg.supply, cfg.demand);
  box.textContent = eq ? `Q = ${fmtNum(eq.q, 1)}, P = ${cfg.pricePrefix}${fmtNum(eq.p)}` : 'No equilibrium';
}

function arrangePreview(svg) {
  const layout = document.getElementById('main-layout');
  layout.classList.toggle('layout-wide', svg.viewBox.baseVal.width > W);
  layout.classList.toggle('layout-tall', svg.viewBox.baseVal.height > H);
  const hint = document.getElementById('axisTitleHint');
  if (hint) hint.classList.toggle('hidden', svg.querySelectorAll(':scope > svg').length < 2);
}

// What a screen reader gets instead of the picture, and what the blank title boxes offer
function describePreview(svg) {
  const entry = pickerEntries().find(t => t.id === currentType);
  const titles = svg.querySelector('.axes') ? [...svg.querySelector('.axes').querySelectorAll(':scope > text')].slice(-2) : [];
  const [xTitle, yTitle] = titles.map(t => t.textContent);
  const xInput = document.getElementById('xAxisTitleInput'), yInput = document.getElementById('yAxisTitleInput');
  if (xInput && !xInput.value) xInput.placeholder = xTitle || '';
  if (yInput && !yInput.value) yInput.placeholder = yTitle || '';

  const heading = svg.getAttribute('aria-label') || (entry ? entry.label : 'Economics');
  const numbers = document.getElementById('graph-readout').textContent.replace(/\s+\|\s+/g, '; ');
  const eqBox = document.getElementById('eqDisplay');
  const fallback = !GraphTypes.get(currentType) && eqBox ? eqBox.textContent : '';
  const parts = [`${heading} graph`];
  if (xTitle) parts.push(`X axis: ${xTitle}`);
  if (yTitle) parts.push(`Y axis: ${yTitle}`);
  if (numbers || fallback) parts.push(numbers || fallback);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', parts.join('. '));
}

// Stacked panels and the wide layout both depend on the window's width
STACK_PANELS.addEventListener('change', () => render());

// ---- Reading and writing the form ----

function formControls() {
  return [...document.querySelectorAll('input[id], select[id]')].filter(e => e.type !== 'file');
}

function toggleFields() {
  return [...new Set([...document.querySelectorAll('.toggle-btn[data-field]')].map(b => b.dataset.field))];
}

function readControls() {
  const values = {};
  formControls().forEach(e => { values[e.id] = e.type === 'checkbox' ? e.checked : e.value; });
  toggleFields().forEach(field => { values[field] = toggleVal(field); });
  return values;
}

function writeControls(values) {
  Object.entries(values).forEach(([name, value]) => setControl(name, value));
  syncDependentFields();
}

function setControl(name, value) {
  const e = document.getElementById(name);
  if (!e || !e.matches('input, select')) { setToggle(name, value); return; }
  if (e.type === 'file') return;
  if (e.type === 'checkbox') { e.checked = value === true || value === '1'; return; }
  // A link can name anything, so a dropdown only takes one of its own options
  if (e.tagName === 'SELECT' && ![...e.options].some(o => o.value === String(value))) return;
  e.value = String(value);
}

// Fields that only show when a checkbox is on
function syncDependentFields() {
  const show = (id, checkboxId) => {
    const box = document.getElementById(id), check = document.getElementById(checkboxId);
    if (box && check) box.classList.toggle('hidden', !check.checked);
  };
  show('budget-second', 'budgetShowSecond');
  show('budget-tangent', 'budgetShowTangent');
}

// Cost curve presets: compute nice MR values dynamically
function updateCCPresets() {
  const container = document.getElementById('ccPresets');
  if (!container) return;
  const acMinQ = val('ccAcMinQ');
  const acMinP = val('ccAcMinP');
  const FC = val('ccFixedCost');
  if (!acMinQ || !FC) return;

  const Q = acMinQ;
  const b = FC / (Q * Q), c = FC / (Q * Q * Q), a = acMinP - FC / Q;
  if (a <= 0) return;

  const mcFn = q => a - 2 * b * q + 3 * c * q * q;
  const acFn = q => q > 0 ? FC / q + a - b * q + c * q * q : 999;

  // Key Q values where points would collapse
  const avcMinQ = Q / 2; // AVC minimum = MC ∩ AVC

  // Test integer Q* values, find ones where MR = MC(q) is a nice integer
  const allPresets = [];
  for (let q = Math.max(2, Math.round(Q * 0.3)); q <= Math.round(Q * 1.6); q++) {
    const mr = mcFn(q);
    if (mr < 1 || mr > 200) continue;
    if (Math.abs(mr - Math.round(mr)) > 0.03) continue;
    const mrInt = Math.round(mr);
    const ac = acFn(q);
    const type = mrInt < Math.round(acMinP) ? 'Loss' : (Math.abs(mrInt - acMinP) < 0.5 ? 'Break-even' : 'Profit');
    // For non-break-even presets, skip if Q* coincides with AVC min, AC min, or MC min
    // (those cause dots to collapse or push AC@Q* off-graph, so students can't see all 5 points)
    const mcMinQ = Q / 3;
    if (type !== 'Break-even' && Math.abs(q - avcMinQ) < 1.5) continue;
    if (type !== 'Break-even' && Math.abs(q - Q) < 1.5) continue;
    if (type !== 'Break-even' && Math.abs(q - mcMinQ) < 1.5) continue;
    allPresets.push({ mr: mrInt, q: Math.round(q), type, ac });
  }
  // Pick a good spread: up to 2 losses, the break-even, and up to 2 profits
  const losses = allPresets.filter(p => p.type === 'Loss');
  const breakEven = allPresets.filter(p => p.type === 'Break-even');
  const profits = allPresets.filter(p => p.type === 'Profit');
  const presets = [];
  if (losses.length >= 2) { presets.push(losses[Math.floor(losses.length * 0.33)]); presets.push(losses[Math.floor(losses.length * 0.75)]); }
  else losses.forEach(p => presets.push(p));
  breakEven.forEach(p => presets.push(p));
  if (profits.length >= 2) { presets.push(profits[Math.floor(profits.length * 0.33)]); presets.push(profits[Math.floor(profits.length * 0.75)]); }
  else profits.forEach(p => presets.push(p));

  container.innerHTML = '';
  presets.forEach(p => {
    const btn = document.createElement('button');
    const colors = { 'Loss': '#e74c3c', 'Break-even': '#f39c12', 'Profit': '#27ae60' };
    btn.type = 'button';
    btn.textContent = `${p.type}: MR=$${Math.round(p.mr)} → Q=${Math.round(p.q)}`;
    btn.style.cssText = `padding:3px 8px;font-size:11px;border:1px solid ${colors[p.type]};background:white;color:${colors[p.type]};border-radius:4px;cursor:pointer;font-weight:bold;`;
    btn.addEventListener('click', () => {
      document.getElementById('ccMr').value = p.mr;
      render();
    });
    container.appendChild(btn);
  });
}

// ---- Save and share ----

// Does this control affect the graph on screen? Other types' fields and a range the page works
// out for itself don't. Good Name and the price prefix do, even where their inputs are hidden.
function inStateScope(e) {
  const section = e.closest('[id^="section-"]');
  if (section && section.id !== `section-${currentType}`) return false;
  const sd = document.getElementById('sd-inputs');
  if (sd && sd.contains(e) && sd.style.display === 'none') return false;
  if (e.closest('#manualRangeFields') && val('autoRange')) return false;
  return !NOT_STATE.has(e.id);
}

function captureState() {
  const fields = {};
  formControls().filter(inStateScope).forEach(e => {
    const value = e.type === 'checkbox' ? e.checked : e.value;
    // A box that started blank and is still blank has nothing to say. Keeping links short matters.
    if (value === '' && pristineControls[e.id] === '') return;
    fields[e.id] = value;
  });
  document.querySelectorAll('.toggle-btn[data-field]').forEach(b => {
    if (inStateScope(b) && !(b.dataset.field in fields)) fields[b.dataset.field] = toggleVal(b.dataset.field);
  });
  return { app: STATE_APP, version: STATE_VERSION, type: currentType, fields };
}

// Starts from the page's defaults, so what's on screen beforehand can't leak into the result
function applyState(state) {
  const type = resolveType(state.type);
  if (!type) {
    shareStatus(`This page has no graph type called "${state.type}".`);
    return false;
  }
  writeControls(pristineControls);
  Object.entries(state.fields || {}).forEach(([name, value]) => {
    if (!NOT_STATE.has(name)) setControl(name, value);
  });
  syncDependentFields();
  updateCCPresets();
  selectType(type);
  return true;
}

function shareLink() {
  return `${location.href.split('#')[0]}#${encodeGraphState(captureState())}`;
}

// The address bar always holds a working link. An untouched page keeps its plain URL.
function syncUrl() {
  clearTimeout(urlTimer);
  const encoded = encodeGraphState(captureState());
  const fragment = encoded === cleanFragment ? '' : encoded;
  if (fragment === lastFragment) return;
  lastFragment = fragment;
  try {
    history.replaceState(null, '', location.pathname + location.search + (fragment ? `#${fragment}` : ''));
  } catch (e) {
    console.warn(e); // some file:// pages refuse; the Copy link button still works there
  }
}

function scheduleUrlSync() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(syncUrl, 300);
}

let shareStatusTimer = null;
function shareStatus(message, ms = 6000) {
  const box = document.getElementById('shareStatus');
  box.textContent = message;
  clearTimeout(shareStatusTimer);
  shareStatusTimer = setTimeout(() => { box.textContent = ''; }, ms);
}

async function copyShareLink() {
  syncUrl();
  const link = shareLink();
  try {
    await navigator.clipboard.writeText(link);
    shareStatus('Link copied. It reopens this exact graph.');
  } catch (e) {
    shareStatus(`Copy this link: ${link}`, 60000);
  }
}

function saveGraphFile() {
  const blob = new Blob([JSON.stringify(captureState(), null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `econ-graph-${currentType}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  shareStatus(`Saved ${a.download}.`);
}

// Returns whether the text was a saved graph this page could open
function loadGraphText(text) {
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* reported below */ }
  const usable = data && data.app === STATE_APP && typeof data.type === 'string'
    && data.fields && typeof data.fields === 'object';
  if (!usable) {
    shareStatus("That file isn't a saved graph from this page.");
    return false;
  }
  if (!applyState(data)) return false;
  syncUrl();
  shareStatus(data.version > STATE_VERSION ? 'Opened, but this file came from a newer version of the page.' : 'Opened.');
  return true;
}

async function openGraphFile(file) {
  if (file.size > 1024 * 1024) { shareStatus("That file is too big to be a saved graph."); return; }
  loadGraphText(await file.text());
}

// ---- Wiring ----

function wirePage() {
  const form = document.getElementById('form-column');

  // Toggle buttons. Preset buttons look the same but carry no field.
  form.addEventListener('click', e => {
    const btn = e.target.closest('.toggle-btn[data-field]');
    if (!btn) return;
    setToggle(btn.dataset.field, btn.dataset.val);
    render();
  });

  // Re-render on any input change
  const onEdit = e => {
    if (e.target.id === 'loadFile') return;
    syncDependentFields();
    updateCCPresets();
    render();
  };
  form.addEventListener('input', onEdit);
  form.addEventListener('change', onEdit);

  const fileInput = document.getElementById('loadFile');
  document.getElementById('copyLinkBtn').addEventListener('click', copyShareLink);
  document.getElementById('saveFileBtn').addEventListener('click', saveGraphFile);
  document.getElementById('openFileBtn').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    if (fileInput.files[0]) await openGraphFile(fileInput.files[0]);
    fileInput.value = ''; // so the same file can be opened again
  });

  window.addEventListener('hashchange', () => {
    const state = decodeGraphState(location.hash);
    if (state) applyState(state);
  });

  document.getElementById('skip-to-export').addEventListener('click', () => {
    document.getElementById('export-first').focus();
  });

  // On one-column screens the graph scrolls away while you edit, so offer a way back to it
  const jump = document.getElementById('jump-to-graph');
  const preview = document.getElementById('preview-container');
  jump.addEventListener('click', () => {
    preview.scrollIntoView({ block: 'start' });
    document.getElementById('svgPreview').focus({ preventScroll: true });
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => jump.classList.toggle('show', !entry.isIntersecting)).observe(preview);
  }
}

// ---- Start ----

// Add form sections for registered types before anything looks them up
GraphTypes.mount();
buildPicker();
pristineControls = readControls();
wirePage();

updateCCPresets();
selectType(resolveType(DEFAULT_TYPE) || pickerEntries()[0].id);

// Other scripts can add controls when the document finishes parsing, and those count as part of
// a graph too. So the defaults, and any link, wait until they're all on the page.
function finishStart() {
  pristineControls = { ...readControls(), ...pristineControls };
  cleanFragment = encodeGraphState(captureState());
  // A link (or a hand-typed #type=tax) reopens that graph over the defaults
  const linkedState = decodeGraphState(location.hash);
  if (linkedState) applyState(linkedState);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', finishStart);
else finishStart();
