// For old Android System WebView (69 and newer): the few functions it does not have yet. Newer phones skip all of it.
(function () {
  function add(to, name, f) { if (!(name in to)) Object.defineProperty(to, name, { value: f, configurable: true, writable: true }); }
  if (typeof globalThis === 'undefined') window.globalThis = window;
  function at(i) { i = Math.trunc(i) || 0; return this[i < 0 ? this.length + i : i]; }
  add(Array.prototype, 'at', at); add(String.prototype, 'at', at);
  add(Object, 'hasOwn', function (o, k) { return Object.prototype.hasOwnProperty.call(o, k); });
  add(Object, 'fromEntries', function (list) { const out = {}; for (const [k, v] of list) out[k] = v; return out; });
  add(String.prototype, 'replaceAll', function (a, b) {
    if (a instanceof RegExp) return this.replace(a, b);
    return this.replace(new RegExp(String(a).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), b);
  });
  add(String.prototype, 'matchAll', function* (re) { const r = new RegExp(re.source, re.flags); let m; while ((m = r.exec(this))) { yield m; if (m[0] === '') r.lastIndex++; } });
  add(window, 'queueMicrotask', function (f) { Promise.resolve().then(f); });
  add(Promise, 'allSettled', function (l) { return Promise.all(Array.from(l, p => Promise.resolve(p).then(value => ({ status: 'fulfilled', value }), reason => ({ status: 'rejected', reason })))); });
  // Notes are plain objects, lists, dates and files; that is all this has to copy.
  add(window, 'structuredClone', function clone(v) {
    if (Array.isArray(v)) return v.map(clone);
    if (v instanceof Date) return new Date(v);
    if (v instanceof Map) return new Map(clone(Array.from(v)));
    if (v instanceof Set) return new Set(clone(Array.from(v)));
    if (!v || Object.prototype.toString.call(v) !== '[object Object]') return v;
    const out = {};
    for (const k of Object.keys(v)) out[k] = clone(v[k]);
    return out;
  });
  function read(blob, how) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r[how](blob); }); }
  add(Blob.prototype, 'text', function () { return read(this, 'readAsText'); });
  add(Blob.prototype, 'arrayBuffer', function () { return read(this, 'readAsArrayBuffer'); });
  add(Element.prototype, 'replaceChildren', function (...nodes) { this.textContent = ''; this.append(...nodes); });
  add(Element.prototype, 'getAnimations', function () { return []; });
  if (window.crypto) add(window.crypto, 'randomUUID', function () {
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = Array.from(b, x => (256 + x).toString(16).slice(1)).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  });
  // No space between items in a flex row before WebView 84: the style sheet then uses margins.
  const box = document.createElement('div');
  box.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute';
  box.append(document.createElement('div'), document.createElement('div'));
  document.documentElement.append(box);
  if (box.scrollHeight !== 1) document.documentElement.classList.add('nogap');
  box.remove();
})();
