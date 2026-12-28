// Changes a part of the screen into new HTML and keeps every element that stays the same.
// The phone then draws only what is new, and focus, scroll and pictures stay.
const keyOf = x => x.nodeType === 1 ? x.dataset?.key || x.firstElementChild?.dataset?.key || '' : '';
const kind = x => x.nodeName + (keyOf(x) ? ' ' + keyOf(x) : ' .' + (x.classList?.[0] || ''));
export const parts = html => { const x = document.createElement('template'); x.innerHTML = html; return x.content; };
/** Gives `old` the children of `next`. Elements with data-own look after their own content. */
export function morph(old, next) {
  const have = new Map;
  for (const x of old.childNodes) { const k = kind(x); have.has(k) ? have.get(k).push(x) : have.set(k, [x]); }
  let at = old.firstChild;
  for (const n of [...next.childNodes]) {
    const x = have.get(kind(n))?.shift();
    if (!x) { old.insertBefore(n, at); continue; }
    if (x === at) at = at.nextSibling; else old.insertBefore(x, at);
    if (x.isEqualNode(n)) continue;
    if (x.nodeType !== 1) { x.data = n.data; continue; }
    for (const { name } of [...x.attributes]) if (!n.hasAttribute(name)) x.removeAttribute(name);
    for (const { name, value } of n.attributes) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
    if (!x.hasAttribute('data-own')) morph(x, n);
  }
  for (const list of have.values()) for (const x of list) x.remove();
}
