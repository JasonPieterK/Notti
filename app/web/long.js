// Long lists: the first rows now, the others when they come near the screen. A spacer keeps the scroll length.
import { AFTER, quiet } from './motion.js';
const FIRST = 24, heights = new Map; // the true row heights seen before, by key: Back must find the same place
/** The rows to show now, and a spacer for the others. `tag` is the element that fits in the list. Give `lists` to `follow` after. */
export function cut(lists, rows, html, height, { tag = 'div', first = FIRST, key } = {}) {
  if (rows.length <= first + 6) return rows.map(html).join('');
  height = heights.get(key) || height;
  lists.push({ rows, html, height, at: first, key });
  const size = `style="height:${(rows.length - first) * height}px"`, mark = `class="rest" aria-hidden="true" data-rest="${lists.length - 1}"`;
  return rows.slice(0, first).map(html).join('') + (tag === 'tr' ? `<tr ${mark}><td colspan="99" ${size}></td></tr>` : `<${tag} ${mark} ${size}></${tag}>`);
}
/** Fills the lists while the person scrolls. `grown` runs after new rows. `again`: the list was on screen before. Returns what stops it. */
export function follow(box, lists, grown = () => {}, again = false) {
  if (!lists.length) return () => {};
  const space = (target, list) => { (target.firstElementChild || target).style.height = (list.rows.length - list.at) * list.height + 'px'; };
  function grow(target, more = 500) {
    const list = lists[target.dataset.rest], far = innerHeight + more - target.getBoundingClientRect().top;
    const to = Math.min(list.rows.length, list.at + Math.max(8, Math.ceil(far / list.height)));
    target.insertAdjacentHTML('beforebegin', list.rows.slice(list.at, to).map(list.html).join(''));
    list.at = to;
    seen.unobserve(target);
    if (to === list.rows.length) target.remove(); else { space(target, list); seen.observe(target); }
  }
  const look = all => {
    const near = new Set;
    for (const { target, isIntersecting } of all) {
      const list = lists[target.dataset.rest];
      if (!list.real) { // the first time: the true height of a row in place of the guess
        let first = target;
        for (let i = 0; i < list.at && first.previousElementSibling; i++) first = first.previousElementSibling;
        if (!target.previousElementSibling) continue; // the list was redrawn meanwhile
        list.real = true;
        list.height = (target.previousElementSibling.getBoundingClientRect().bottom - first.getBoundingClientRect().top) / list.at || list.height;
        if (list.key) heights.set(list.key, list.height);
        space(target, list);
      }
      if (!isIntersecting) continue;
      // Columns of a board stand side by side, so they fill together: one out of view must not hold empty room.
      const side = target.closest('.bv');
      if (side) side.querySelectorAll('.rest').forEach(x => near.add(x)); else near.add(target);
    }
    near.forEach(x => grow(x, all.more));
    if (near.size) grown();
  };
  const seen = new IntersectionObserver(look, { root: box.closest('.scroll'), rootMargin: '500px 0px' });
  const marks = [...box.querySelectorAll('[data-rest]')];
  const begin = () => { clearTimeout(wait); marks.forEach(x => x.isConnected && seen.observe(x)); }, scroll = box.closest('.scroll');
  // The first rows fill the screen, so the next ones wait for the slide to end, or for the first scroll.
  const wait = setTimeout(begin, again || quiet() ? 0 : AFTER);
  scroll?.addEventListener('scroll', begin, { once: true, passive: true });
  // Drawn again while the person is far down: fill before the next picture, so nothing blinks.
  if (again && box.closest('.scroll')?.scrollTop) look(Object.assign(marks.map(target => { const r = target.getBoundingClientRect(); return { target, isIntersecting: r.top < innerHeight + 500 && r.bottom > -500 }; }), { more: 60 }));
  return () => { clearTimeout(wait); scroll?.removeEventListener('scroll', begin); seen.disconnect(); };
}
