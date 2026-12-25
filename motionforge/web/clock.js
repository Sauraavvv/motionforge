/* A small timeline for flat looks. Every value is worked out from the time alone, so frames can be drawn in any order.
   to, fromTo and set take a selector, an element or a plain object, then values and options, then the start in seconds. */
(() => {
  const EASE = { none: (x) => x, sine: (x) => .5 - .5 * Math.cos(Math.PI * x) };
  const power = (n) => (x) => x ** n;
  const flip = { in: (f) => f, out: (f) => (x) => 1 - f(1 - x), inOut: (f) => (x) => x < .5 ? f(2 * x) / 2 : 1 - f(2 - 2 * x) / 2 };
  function ease(name = 'power1.out') {
    const [, kind, way, back] = /^([a-z0-9]+)(?:\.(\w+))?(?:\(([\d.]+)\))?$/.exec(name);
    if (EASE[kind]) return EASE[kind];
    const s = Number(back || 1.70158);
    return flip[way || 'out'](kind === 'back' ? (x) => x * x * ((s + 1) * x - s) : power(Number(kind.slice(5)) + 1));
  }
  const MOVES = ['x', 'y', 'scaleX', 'scaleY', 'rotation'], START = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0 };
  const hex = (c) => /^#[0-9a-f]{6}$/i.test(c) && [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const mix = (a, b, k) => {
    if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * k;
    const p = hex(a), q = hex(b);
    return p && q ? `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * k)).join()})` : k > 0 ? b : a;
  };
  const OPTIONS = new Set(['duration', 'ease', 'yoyo', 'repeat', 'onUpdate', 'immediateRender', 'transformOrigin', 'svgOrigin']);
  window.clock = () => {
    const tracks = new Map(), after = [];
    const find = (target) => typeof target === 'string' ? document.querySelector(target) : target;
    function flat(values) {
      const out = {};
      for (const [name, value] of Object.entries(values || {})) {
        if (name === 'scale') out.scaleX = out.scaleY = value;
        else if (name === 'attr') for (const key in value) out['@' + key] = Number(value[key]);
        else if (!OPTIONS.has(name)) out[name] = value;
      }
      return out;
    }
    function first(el, name) {
      if (name in START && el instanceof Element) return START[name];
      if (name[0] === '@') return Number(el.getAttribute(name.slice(1)));
      if (!(el instanceof Element)) return el[name];
      const now = el.getAttribute(name) ?? getComputedStyle(el)[name];
      return now !== '' && !isNaN(now) ? Number(now) : now;
    }
    const line = (el, name) => {
      if (!tracks.has(el)) tracks.set(el, {});
      return tracks.get(el)[name] ||= { base: first(el, name), parts: [] };
    };
    function value(track, t) {
      let now = track.base;
      for (const part of track.parts) {
        if (t < part.at) { if (part.early) now = part.from; break; }
        const run = part.length ? (t - part.at) / part.length : 1, turn = Math.min(part.repeat, Math.floor(run));
        const left = run >= part.repeat + 1 ? 1 : run - turn;
        now = mix(part.from, part.to, part.ease(part.yoyo && turn % 2 ? 1 - left : left));
      }
      return now;
    }
    function add(target, from, to, options, at) {
      const el = find(target);
      for (const o of [from, to]) if (o && el instanceof Element) {
        if (o.svgOrigin) { el.style.transformBox = 'view-box'; el.style.transformOrigin = o.svgOrigin.split(' ').map((v) => v + 'px').join(' '); }
        else if (o.transformOrigin) { if (el instanceof SVGElement) el.style.transformBox = 'fill-box'; el.style.transformOrigin = o.transformOrigin; }
      }
      const starts = flat(from), ends = flat(to), names = new Set([...Object.keys(starts), ...Object.keys(ends)]);
      for (const name of names) {
        const track = line(el, name), before = value(track, at);
        track.parts.push({ at, length: options.duration || 0, ease: ease(options.ease), repeat: options.repeat || 0, yoyo: options.yoyo,
          from: starts[name] ?? before, to: ends[name] ?? before, early: from && !track.parts.length && options.immediateRender !== false });
        track.parts.sort((a, b) => a.at - b.at);
      }
      if (options.onUpdate) after.push(options.onUpdate);
    }
    return {
      to(target, to, at) { add(target, null, to, { duration: .5, ...to }, at); },
      fromTo(target, from, to, at) { add(target, from, to, { duration: .5, ...to }, at); },
      set(target, to, at) { if (at === undefined) for (const [k, v] of Object.entries(flat(to))) line(find(target), k).base = v; add(target, null, at === undefined ? { transformOrigin: to.transformOrigin, svgOrigin: to.svgOrigin } : to, {}, at || 0); },
      draw(t) {
        for (const [el, names] of tracks) {
          const now = {};
          for (const name in names) now[name] = value(names[name], t);
          if (!(el instanceof Element)) { Object.assign(el, now); continue; }
          if (MOVES.some((name) => name in now)) {
            const m = { ...START, ...now };
            el.style.transform = `translate(${m.x}px,${m.y}px) rotate(${m.rotation}deg) scale(${m.scaleX},${m.scaleY})`;
          }
          for (const name in now) if (name[0] === '@') el.setAttribute(name.slice(1), now[name]); else if (!(name in START)) el.style[name] = now[name];
        }
        for (const f of after) f();
      },
    };
  };
})();
