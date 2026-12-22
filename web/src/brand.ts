import './shell.ts';
import { WORLDS } from './stage/worlds.ts';

const sw = document.getElementById('swatches')!;
sw.innerHTML = WORLDS.map((w) => `<li style="background:${w.wall};color:${w.ink}"><strong>${w.word[0] + w.word.slice(1).toLowerCase()}</strong><div>${([w.wall, w.floor, w.big, w.ink]).map((c) => `<button type="button" data-c="${c}" aria-label="Copy ${c}"><i style="background:${c}"></i><span>${c}</span></button>`).join('')}</div></li>`).join('');
sw.addEventListener('click', async (e) => {
  const b = (e.target as HTMLElement).closest('button'); if (!b) return;
  const s = b.querySelector('span')!;
  try { await navigator.clipboard.writeText(b.dataset.c!); s.textContent = 'Copied'; } catch { s.textContent = b.dataset.c!; }
  setTimeout(() => (s.textContent = b.dataset.c!), 1100);
});
document.getElementById('specimen')!.innerHTML = [100, 300, 500, 700, 900].map((w, i) => `<span style="font-weight:${w};color:${WORLDS[i]!.wall === '#17305c' ? '#ffe45c' : WORLDS[i]!.wall}">Qilo</span>`).join(' ');
