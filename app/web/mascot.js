// Notti, the paper animal from the logo. The moods are in docs/mascot.md. It is decoration, so screen readers skip it.
const BODY = 'M44 24H124A104 104 0 0 1 228 128V212A20 20 0 0 1 208 232H176A20 20 0 0 1 156 212V188A28 28 0 0 0 100 188V212A20 20 0 0 1 80 232H48A20 20 0 0 1 28 212V40A16 16 0 0 1 44 24Z';
const eye = (x, y = 100, w = 31, h = 56) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="${w / 2}"/>`;
const curve = x => `<path d="M${x - 15} 108Q${x} 76 ${x + 15} 108" fill="none" stroke="var(--paper)" stroke-width="13" stroke-linecap="round"/>`;
const EYES = {
  normal: eye(126) + eye(178),
  look: eye(140, 108) + eye(192, 108),
  happy: curve(126) + curve(178),
  sleepy: [126, 178].map(x => `<path d="M${x - 16} 100H${x + 16}V106A16 16 0 0 1 ${x - 16} 106Z"/>`).join(''),
  curious: eye(126, 104, 27, 46) + eye(178, 96, 40, 72),
};
/** move: "glance" looks down once, "hop" jumps once, "peek" comes up from below. */
export const mascot = (mood = 'normal', size = 96, move = '') => `<svg class="masc ${mood} ${move}" width="${size}" height="${size}" viewBox="0 0 256 256" aria-hidden="true"><path d="${BODY}"/><g class="look"><g class="eyes">${EYES[mood]}</g></g></svg>`;

/** Brings a mascot to life: it blinks, looks around, follows the finger and hops when touched. Stops when it leaves the screen. */
export function wake(svg, still) {
  if (!svg || still) return;
  const look = svg.querySelector('.look'), eyes = svg.querySelector('.eyes'), rand = (a, b) => a + Math.random() * (b - a);
  let touched = 0;
  const gaze = (x, y) => { look.style.transform = `translate(${x}px,${y}px)`; };
  const blink = () => eyes.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.08)' }, { transform: 'scaleY(1)' }], { duration: 190, easing: 'ease-in-out' });
  const live = (f, a, b) => { const next = () => setTimeout(() => { if (svg.isConnected) { if (!document.hidden) f(); next(); } }, rand(a, b)); next(); };
  live(() => { blink(); if (Math.random() < .25) setTimeout(blink, 260); }, 2200, 5200);
  live(() => { if (Date.now() - touched > 1500) { const [x, y] = [[-16, 0], [14, 0], [0, 12], [8, -10], [0, 0]][Math.floor(rand(0, 5))]; gaze(x, y); } }, 1300, 2800);
  const follow = e => {
    if (!svg.isConnected) return removeEventListener('pointermove', follow), removeEventListener('pointerdown', follow);
    const r = svg.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2, dy = e.clientY - r.top - r.height / 2, d = Math.hypot(dx, dy) || 1, far = Math.min(1, d / 160);
    touched = Date.now();
    gaze(dx / d * 18 * far, dy / d * 14 * far);
  };
  addEventListener('pointermove', follow, { passive: true });
  addEventListener('pointerdown', follow, { passive: true });
  svg.addEventListener('click', () => { hop(svg); blink(); });
}
export const hop = svg => svg.animate([
  { transform: 'none' }, { transform: 'scale(1.1,.88)', offset: .18 }, { transform: 'translateY(-26%) scale(.95,1.06)', offset: .48 }, { transform: 'scale(1.08,.9)', offset: .8 }, { transform: 'none' },
], { duration: 560, easing: 'ease-in-out' });
