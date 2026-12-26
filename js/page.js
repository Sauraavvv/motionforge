// Everything on the page that is not 3D: the shelf of samples, the player, the commands and the sentence builder.
// It works alone. Where the browser has no WebGL, the page only loses its toys.
import { SAMPLES, KINDS, COLUMNS } from './samples.js';
const $ = (id) => document.getElementById(id), BASE = 'media/', PAINT = [['#EE2E24', '#97120B'], ['#10B9B2', '#07726D'], ['#FF5A9D', '#A8245F'], ['#FFAE12', '#A86600'], ['#12A150', '#086231'], ['#FF7A1A', '#A84400'], ['#8E5BFF', '#5227B8']];
let world = null, wall = null;

// ---------------------------------------------------------------- copy
let hush; function tell(text) { $('told').textContent = text; $('told').classList.add('on'); clearTimeout(hush); hush = setTimeout(() => $('told').classList.remove('on'), 1900); }
async function copy(text, what = 'Copied') {
  try { await navigator.clipboard.writeText(text); } catch { const a = document.createElement('textarea'); a.value = text; (document.querySelector('dialog[open]') || document.body).append(a); a.select(); document.execCommand('copy'); a.remove(); } tell(what);
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-copy]'); if (b) copy($(b.dataset.copy).textContent); });

// ---------------------------------------------------------------- commands
const TOOLS = { mac: ['brew install uv git ffmpeg', 'This uses Homebrew, from brew.sh. The styles are drawn by Google Chrome, so have that too.'], win: ['winget install astral-sh.uv Git.Git Gyan.FFmpeg', 'Open a new terminal afterwards. The styles are drawn by Edge or Chrome, and Windows already has Edge.'] };
const ADD = 'motionforge "--" uvx --from git+https://github.com/Sauraavvv/motionforge motionforge serve', APPS = { claude: [`claude mcp add --scope user ${ADD}`, 'In Claude Code, type /mcp to see it connected.'], codex: [`codex mcp add ${ADD}`, 'Start Codex again afterwards.'] };
/** A command breaks between its words, never inside one unless the word is wider than the box. */
const write = (id, text) => $(id).replaceChildren(...text.split(' ').flatMap((w, i) => { const s = document.createElement('span'); s.textContent = w; return i ? [' ', s] : [s]; }));
const press = (kind, value) => document.querySelectorAll(`[data-${kind}]`).forEach((b) => b.setAttribute('aria-pressed', b.dataset[kind] === value));
function computer(os) { press('os', os); write('c-tools', TOOLS[os][0]); $('n-tools').textContent = TOOLS[os][1]; }
function assistant(app) { press('app', app); write('c-add', APPS[app][0]); $('n-add').textContent = APPS[app][1]; write('c-last', APPS[app][0]); world?.type(APPS[app][0]); }
document.querySelectorAll('[data-os]').forEach((b) => b.addEventListener('click', () => computer(b.dataset.os))); document.querySelectorAll('[data-app]').forEach((b) => b.addEventListener('click', () => assistant(b.dataset.app)));
computer(/Win/.test(navigator.userAgent) ? 'win' : 'mac');

// ---------------------------------------------------------------- the sentence
const STYLES = SAMPLES.map((s, i) => [s, i]).filter(([s]) => s.kind !== 'cast' && !s.blender && s.file !== '3D-light-peacock' && s.file !== '2D-oil-monsoon' && s.file !== '3D-glass-fruit'), plain = (s) => s.file.replace(/^..-/, '').replaceAll('-', ' ');
$('f-style').innerHTML = STYLES.map(([s, i]) => `<option value="${i}">${s.name}</option>`).join(''); $('f-style').value = SAMPLES.findIndex((s) => s.file === '3D-chai-stall');
function sentence() { const s = SAMPLES[$('f-style').value], words = $('f-words').value.trim(), text = `Make a ${$('f-shape').value} video in the ${plain(s)} style${words ? ` with the words "${words}"` : ''}, and render it.`; $('c-ask').textContent = text; world?.ask(+$('f-style').value, text); }
for (const id of ['f-style', 'f-shape', 'f-words']) $(id).addEventListener('input', sentence);

// ---------------------------------------------------------------- the player
const player = $('player'), film = $('p-video'); let now = 0;
const length = (s) => `${s.space}, ${s.d} seconds${s.blender ? ', drawn with Blender' : ''}`;
function open(i) {
  now = (i + SAMPLES.length) % SAMPLES.length; const s = SAMPLES[now], [c, d] = PAINT[now % PAINT.length]; $('p-name').textContent = s.name; $('p-kind').textContent = length(s); $('p-about').textContent = s.about; $('c-player').textContent = s.ask; $('p-use').hidden = !STYLES.some(([x]) => x === s);
  player.style.setProperty('--c', c); player.style.setProperty('--d', d); film.poster = `${BASE}poster/${s.file}.jpg`; film.src = `${BASE}full/${s.file}.mp4`; if (!player.open) player.showModal(); film.play().catch(() => {});
}
player.addEventListener('close', () => { film.pause(); film.removeAttribute('src'); film.load(); }); player.addEventListener('click', (e) => { if (e.target === player) player.close(); });
$('p-close').onclick = () => player.close(); $('p-prev').onclick = () => open(now - 1); $('p-next').onclick = () => open(now + 1);
$('p-use').onclick = () => { $('f-style').value = now; sentence(); player.close(); document.querySelector('.step:last-child .card').scrollIntoView({ block: 'center' }); $('f-words').focus({ preventScroll: true }); };
player.addEventListener('keydown', (e) => { if (e.target === film) return; if (e.key === 'ArrowRight') open(now + 1); if (e.key === 'ArrowLeft') open(now - 1); });

// ---------------------------------------------------------------- the shelf
$('chips').innerHTML = KINDS.map(([id, name]) => `<button type="button" data-kind="${id}" aria-pressed="${id === 'all'}">${name}<i>${id === 'all' ? SAMPLES.length : SAMPLES.filter((s) => s.kind === id).length}</i></button>`).join('');
$('shelf').innerHTML = SAMPLES.map((s, i) => { const [c, d] = PAINT[(i * 3) % PAINT.length]; return `<button type="button" class="toy" data-i="${i}" style="--c:${c};--d:${d}"><span class="case"><img src="${BASE}poster/${s.file}.jpg" alt="" loading="lazy" width="432" height="768"></span><b>${s.name}<small>${length(s)}</small></b></button>`; }).join('');
const toys = [...document.querySelectorAll('.toy')], seen = new Set();
$('chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const sort = () => { press('kind', b.dataset.kind); toys.forEach((t) => { t.hidden = b.dataset.kind !== 'all' && SAMPLES[t.dataset.i].kind !== b.dataset.kind; t.style.display = t.hidden ? 'none' : ''; }); world?.redraw(); }; document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(sort) : sort(); });
$('shelf').addEventListener('click', (e) => { const t = e.target.closest('.toy'); if (t) open(+t.dataset.i); });
$('shelf').addEventListener('pointermove', (e) => { const t = e.target.closest('.toy'); if (!t || e.pointerType === 'touch') return; const r = t.getBoundingClientRect(); t.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - .5) * 22}deg`); t.style.setProperty('--rx', `${((e.clientY - r.top) / r.height - .5) * -14}deg`); });
$('shelf').addEventListener('pointerout', (e) => { const t = e.target.closest('.toy'); if (t && !t.contains(e.relatedTarget)) { t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); } });
/** Toys in view move: each one paints its own place of the wall movie, so nothing else has to be loaded. */
const watch = new IntersectionObserver((all) => all.forEach((e) => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)))); toys.forEach((t) => watch.observe(t));
let last = -1; function paint() {
  requestAnimationFrame(paint); const v = wall?.video; if (!v || v.paused || v.readyState < 2 || !seen.size || v.currentTime === last || document.hidden || player.open) return; last = v.currentTime; const w = v.videoWidth / COLUMNS, h = v.videoHeight / 5;
  for (const t of seen) { let c = t.brush; if (!c) { const n = document.createElement('canvas'); n.width = 270; n.height = 480; t.firstChild.append(n); c = t.brush = n.getContext('2d', { alpha: false }); } const i = +t.dataset.i; c.drawImage(v, (i % COLUMNS) * w + 1, Math.floor(i / COLUMNS) * h + 1, w - 2, h - 2, 0, 0, 270, 480); }
}

// ---------------------------------------------------------------- the tower's words
let front = 0; function show(i) { front = i; const s = SAMPLES[i]; $('t-name').textContent = s.name; $('t-about').textContent = s.about; $('t-count').textContent = `${i + 1} of ${SAMPLES.length}`; $('t-prev').disabled = i === 0; } show(0);
$('t-play').onclick = () => open(front); $('t-copy').onclick = () => copy(SAMPLES[front].ask, 'Copied. Paste it into your assistant'); $('t-prev').onclick = () => world?.go(front - 1); $('t-next').onclick = () => world?.go(front + 1);

// ---------------------------------------------------------------- the 3D world
try {
  const probe = document.createElement('canvas').getContext('webgl2'); if (!probe) throw Error('This browser has no WebGL'); probe.getExtension('WEBGL_lose_context')?.loseContext();
  const three = await import('./world.js'); await Promise.all(['400 40px Modak', '700 40px "Anek Latin"'].map((f) => document.fonts.load(f))); wall = three.makeWall(BASE); world = three.start({ wall, base: BASE, onFront: show, onPick: open }); $('hit').onclick = () => world.strike(); window.toyWorld = world; paint();
} catch (error) { console.warn(error); document.documentElement.classList.add('flat'); document.documentElement.dataset.tone = 'dark'; }
assistant('claude'); sentence();
