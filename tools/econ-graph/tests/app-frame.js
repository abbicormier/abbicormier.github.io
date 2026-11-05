// Opens the real page for tests/index.html, so the tests can't drift from its markup.
//   ?fixture=name  loads tests/fixtures/name.js ahead of the real types, so its `replaces` wins
//   ?nolegacy=1    drops legacy-types.js, as the page will be once every original type is replaced
// The URL stays this one, so a #fragment works just as it does on the real page.
(async () => {
  const params = new URLSearchParams(location.search);
  let html = await (await fetch('../../econ-graph-generator.html')).text();
  const inject = `<base href="../../">
    <script>
      window.__errors = [];
      addEventListener('error', e => window.__errors.push(e.message));
      addEventListener('unhandledrejection', e => window.__errors.push(String(e.reason)));
      const __consoleError = console.error;
      console.error = (...args) => { window.__errors.push(args.join(' ')); __consoleError(...args); };
    </script>`;
  html = html.replace('<head>', `<head>${inject}`);
  // Exports aren't under test here, and this keeps the tests working offline
  html = html.replace(/<script src="https:[^>]*><\/script>/g, '');
  if (params.get('nolegacy')) html = html.replace('<script src="econ-graph/legacy-types.js"></script>', '');
  const fixture = params.get('fixture');
  if (fixture) {
    html = html.replace('<script src="econ-graph/registry.js"></script>', `<script src="econ-graph/registry.js"></script>\n<script src="econ-graph/tests/fixtures/${encodeURIComponent(fixture)}.js"></script>`);
    // A hand-written form section, as the original types have, for a type that reuses its id
    html = html.replace('<div id="registered-sections">', '<div id="section-fixture-reuse" class="hidden"><input id="fixtureReuseOld" aria-label="Old field"></div><div id="registered-sections">');
  }
  html = html.replace('</body>', '<script>window.__appReady = true;</script></body>');
  document.open();
  document.write(html);
  document.close();
})();
