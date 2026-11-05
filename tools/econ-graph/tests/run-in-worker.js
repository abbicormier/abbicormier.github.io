// Runs tests/run.js's own source in a Worker, for machines without Node. A Worker has no page,
// and the globals a Node vm context lacks are removed below, so a script that reaches for
// `document` or `URLSearchParams` at load time fails here as it would in Node. The stand-ins
// for fs, path, vm, and process are small and hand-written: this checks run.js's logic, and it
// is not the same as having run it under Node.

(() => {
  const XHR = XMLHttpRequest;
  const load = importScripts.bind(self);
  const here = location.pathname;
  const post = self.postMessage.bind(self);
  const BlobClass = Blob;
  const makeBlobUrl = URL.createObjectURL.bind(URL);
  const log = [];
  const silent = { log: (...args) => log.push(args.join(' ')), error: (...args) => log.push(args.join(' ')), warn: (...args) => log.push(args.join(' ')) };

  const readText = file => {
    const xhr = new XHR();
    xhr.open('GET', file, false);
    xhr.send();
    if (xhr.status !== 200) throw new Error(`ENOENT: ${file}`);
    return xhr.responseText;
  };
  const fs = { readFileSync: file => readText(file) };
  const path = {
    join(...parts) {
      const out = [];
      parts.join('/').split('/').forEach(part => {
        if (part === '..') out.pop();
        else if (part && part !== '.') out.push(part);
      });
      return `/${out.join('/')}`;
    },
  };
  const runFile = code => load(makeBlobUrl(new BlobClass([code], { type: 'text/javascript' })));
  const vm = {
    createContext: context => context,
    // A file has to run as a classic script so its top-level const survives into the next one
    runInContext: (code, context, opts) => (opts && opts.filename ? runFile(code) : (0, eval)(code)),
  };
  class Exit extends Error {}
  const proc = { exit(code) { const e = new Exit(); e.code = code; throw e; } };
  const modules = { fs, path, vm };

  const source = readText(path.join(here, '..', 'run.js'));

  // Leave only what a fresh vm context has
  const KEEP = new Set(['Object', 'Function', 'Array', 'Number', 'Boolean', 'String', 'Symbol', 'BigInt', 'Math', 'JSON', 'Date', 'RegExp', 'Promise', 'Reflect', 'Proxy', 'Map', 'Set', 'WeakMap', 'WeakSet', 'WeakRef', 'FinalizationRegistry', 'Error', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError', 'SyntaxError', 'TypeError', 'URIError', 'ArrayBuffer', 'SharedArrayBuffer', 'DataView', 'Atomics', 'Int8Array', 'Uint8Array', 'Uint8ClampedArray', 'Int16Array', 'Uint16Array', 'Int32Array', 'Uint32Array', 'Float16Array', 'Float32Array', 'Float64Array', 'BigInt64Array', 'BigUint64Array', 'Intl', 'WebAssembly', 'Iterator', 'globalThis', 'Infinity', 'NaN', 'undefined', 'eval', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'escape', 'unescape', 'console']);
  for (let o = self; o && o !== Object.prototype; o = Object.getPrototypeOf(o)) {
    Object.getOwnPropertyNames(o).forEach(name => {
      if (KEEP.has(name) || name === 'constructor') return;
      try { Object.defineProperty(self, name, { value: undefined, configurable: true, writable: true }); } catch (e) { /* not configurable */ }
    });
  }

  let code = 0, error = '';
  try {
    new Function('require', 'process', '__dirname', 'console', source)(id => modules[id], proc, path.join(here, '..'), silent);
  } catch (e) {
    if (e instanceof Exit) code = e.code;
    else { code = 1; error = String(e && e.stack || e); }
  }
  post({ code, log, error });
})();
