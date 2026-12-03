// timeline.js -- overview heat with scrub and the automation detail view
// Contract: CONTRACT.md, module player-ui (ph-smvd.5).
//
// Constraints:
// - Imports funscript.js only (CONTRACT import graph), so tf() restates
//   scheduler.js applyT; the two must agree.
// - Display only: nothing here submits motion or writes a field.
// - Intent (--intent) is the script as commanded after T; reality (--reality)
//   is telemetry.position as a window share, drawn only where reported
//   (law 9) and dimmed where stale (law 8); --highlight is the playhead, focus
//   and focus; --warn marks heat past the input speed limit. No red (law 13).
// - The heat is the funscript speed heatmap: one hard-edged color run per action span
//   of the file's actions by |dpos| / dt (units/s, pos 0..100), from the chassis dark
//   through --reality to --highlight (heatColor), mixed in oklab. Never red: RENDERING
//   law 13 keeps red for hazards.
// - Color by speed (pref speedColor, the head's toggle: 0 off, 1 tint, 2 tint and line): one userSpaceOnUse gradient
//   along the span's time axis, one color per bin by its peak speed against the machine's speed limit, through the
//   --spd-0..8 ramp (model/theme.js SPEED_RAMP: deep blue at rest to red at the limit), --spd-over past it. Mode 1
//   fills the Range band over the script's time with that gradient at --fsp-tint opacity (pref speedTint, the head's
//   slider) behind the curve, which keeps --intent over a --screen halo; mode 2 also strokes the curve with it, the
//   runs past the limit again thicker. Speeds are the Kinetic render's own (vel, mm/s), else the chord speed of each
//   action span; with no limit known nothing is colored. The curve's points and path are untouched. The limit is the
//   hub's field, else the render's own. All of it is in the sliding span layer, rebuilt with the curve: no per-frame cost.
// - The wheel is never captured: zoom is two buttons, and pinch on touch (pinchZoom).
// - A sideways drag on the detail scrubs (onScrub, the heat's own path; 'start' and 'end' bracket a drag, a null time
//   seeks nothing): the script follows the pointer through the
//   window's time scale, the playhead stays centered. A touch begins only on horizontal intent (the kit's drag), never
//   on a hold, so a vertical swipe scrolls; the range pills keep their own drag.
// - Range pills preview through onRange(partial, false) and commit once,
//   onRange(partial, true), on release, key-up or blur.
// - A pill's hit box stays inside the detail (it clips) and only its drawn
//   pill rides the value to the edge; high sits one tap right of low, so two
//   close values never stack one box over the other.
// - Heat past the limit is striped, not only recolored: in Ember --intent and
//   --warn are 13.6 Delta E apart.
// - Every box has a fixed height (CSS); a state change swaps no geometry.
// - zoomMs is the starting window; onZoom(ms) persists it as the prefs key zoomMs.
// - The playhead (ph-10c4): its grip rides the heat at the share m / duration; in the detail and the lanes it is
//   fixed at the center and the script moves past it, so the window is [m - zoom / 2, m + zoom / 2]. A hatch
//   (.fsp-none) fills the detail before the first action and after the last: no script there.
// - A trace point's p (plan.current as a window share) draws --intent at reduced weight:
//   the hub's own command, under the script's.

// - The intent curve is frame's kin (the twin's render of the wire, display only), moved back by the
//   offset so it runs through the actions; without it, or during a Range drag, straight lines between
//   the actions. setScript's script is the wire (scale.js wire()), its actions drawn as dots; raw is the
//   file's actions, which the heat reads.
// - Nothing sits over the detail but the playhead, the range pills and the caller's overlay (PR7): the zoom group
//   (zoom out, the span, zoom in) and A-B are returned for the caller's timeline head. The detail and the heat
//   sit on --screen with the advanced generator's inset shadow.
// - The heat is placed by the caller (`ovHost`, before `ovBefore`): it is the transport row's timeline.
//   The playhead bar sits at the center of the detail; the heat's grip at the share of the script.
// - `overlay` elements ride the detail (the caller positions them), pointer-events none.
// - The A-B points are a selection: --highlight, a band on the heat and two lines in the detail.
//   One button cycles start, end, clear (onLoop); setLoop draws what the controller holds.
// - The curve, the dots, the A-B lines, the lanes and the trace are drawn over a span SLIDE times the detail's window,
//   centered on it, and slid with a CSS transform: playback rebuilds them only when the window leaves that span or
//   what they draw changes (ph-m1gy), and formats each trace point once per span (ph-jem5).
//   frame() draws nothing while the playhead, the trace and the render stand still.
// - Per frame only CSS transforms move, each on its own layer (will-change), written on change (tx, ph-pewq): the slide,
//   the window box, the grip and the playheads. The still ones snap to device pixels; the slide and the hatch never do
//   (a moving layer snapped steps unevenly: judder). No per-frame attribute, left or
//   width: those relayout or repaint every frame. Widths come from a ResizeObserver, never a per-frame read.
// - The trace is measured, so its curve passes through every sample and adds no extreme (traceLines, monotone
//   cubic); time only runs forward in it (ph-6eh7). The detail's tooltip says it is interpolated. It is formatted as
//   500 ms path parts (a sample formats its own part and at most the one before) and stroked on a canvas that slides
//   with the span: a sample costs no layout or paint (ph-pewq). Its ink is the .plan and .real rules, read from
//   unrendered paths, so a theme reaches it.
// - The oscillator axes (raw Script.axes V8, V9) are thin lanes under the detail, its window and playhead,
//   0..1 bottom to top, untransformed: the hub maps them (SPEC 9.7). The detail gives up their height, so the
//   timeline's box never changes; without them there are no lanes.

import { posAt, indexAfter, fmtTime, OSC_AXES } from './funscript.js';

export const ZOOMS = [5000, 10000, 20000, 60000];
export const HEAT_BINS = 200;
// Heat speeds, units/s: --bg-sunken at rest, --reality at HEAT_MID_UPS, --highlight from HEAT_TOP_UPS up.
export const HEAT_MID_UPS = 200, HEAT_TOP_UPS = 400;
export const TRACE_MS = 8000;
export const SPEED_BINS = 400, SPEED_LEVELS = 40, SPEED_SLACK = 1.01, SPEED_STEPS = 8, TINT_MAX = 60, TINT_DETENT = 30;   // the planner holds the limit to float noise: not over
const TRACE_GAP_MS = 250;   // samples farther apart are a dropout: a gap, never a guessed curve
const TRACE_PART_MS = 500;  // a trace path part: a new sample redraws its own part and at most the one before
export const MIN_SPAN = 0.05;
const SLIDE = 2, NONE = [];
const SEEK_KEYS = { ArrowLeft: -5000, ArrowRight: 5000 };
const T0 = { offsetMs: 0, lo: 0, hi: 1, invert: false };

export const COPY = Object.freeze({
  overview: 'Script overview',
  detail: 'Script detail',
  detailTip: 'Script, and measured position interpolated between samples',
  scrub: 'Playhead',
  lo: 'Range low',
  hi: 'Range high',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  span: 'Detail span',
  zoomInGlyph: '+',
  zoomOutGlyph: '−',
  abGlyph: 'A-B',
  abStart: 'Set loop start',
  abEnd: 'Set loop end',
  abClear: 'Clear loop',
  V8: 'Oscillation amplitude',
  V9: 'Oscillation frequency',
  colorModes: Object.freeze(['Color by speed', 'Speed tint', 'Tint and line']),
  tint: 'Tint opacity',
});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// The modifier rule (DESIGN 10.5), inlined: a key takes the 1 % step (Shift included), Ctrl the adjacent 10 % multiple.
export function pillKey(v, dir, e = {}) {
  if (!e.ctrlKey) return v + dir * 0.01;
  const q = v / 0.1;
  return (dir > 0 ? Math.floor(q + 1e-9) + 1 : Math.ceil(q - 1e-9) - 1) * 0.1;
}
const tf = (n, T) => T.lo + (T.invert ? 1 - n : n) * (T.hi - T.lo);

/** The intent curve over [fromMs, toMs] as SVG polyline points in a W x H box; 1 at the top. */
export function curvePoints(script, fromMs, toMs, W, H, T = T0) {
  if (!script || !(toMs > fromMs)) return '';
  const x = (t) => ((t - fromMs) / (toMs - fromMs) * W).toFixed(1);
  const y = (n) => (H - tf(n, T) * H).toFixed(1);
  const pts = [x(fromMs) + ',' + y(posAt(script, fromMs))];
  for (let i = indexAfter(script, fromMs); i < script.at.length && script.at[i] < toMs; i++) {
    pts.push(x(script.at[i]) + ',' + y(script.pos[i]));
  }
  pts.push(x(toMs) + ',' + y(posAt(script, toMs)));
  return pts.join(' ');
}

/** The actions in [fromMs, toMs] as an SVG path of dots (zero-length round-capped strokes) in a W x H box. */
export function dotPath(script, fromMs, toMs, W, H, T = T0) {
  if (!script || !(toMs > fromMs)) return '';
  let d = '';
  for (let i = indexAfter(script, fromMs); i < script.at.length && script.at[i] <= toMs; i++) {
    d += 'M' + ((script.at[i] - fromMs) / (toMs - fromMs) * W).toFixed(1) + ',' + (H - tf(script.pos[i], T) * H).toFixed(1) + 'h0';
  }
  return d;
}

/** A Kinetic render ({t0, dtMs, pos mm, lo, hi}) as polyline points from fromMs to toMs, at most max. */
export function kinPoints(r, fromMs, toMs, W, H, max = 2000) {
  if (!r || !r.pos || !(toMs > fromMs) || !(r.hi > r.lo)) return '';
  const n = r.pos.length, j0 = clamp(Math.floor((fromMs - r.t0) / r.dtMs), 0, n), j1 = clamp(Math.ceil((toMs - r.t0) / r.dtMs) + 1, 0, n);
  const stride = Math.max(1, Math.ceil((j1 - j0) / max)), pts = [];
  for (let j = j0; j < j1; j += stride) {
    pts.push(((r.t0 + j * r.dtMs - fromMs) / (toMs - fromMs) * W).toFixed(1) + ',' + (H - (r.pos[j] - r.lo) / (r.hi - r.lo) * H).toFixed(1));
  }
  return pts.join(' ');
}

/** Media ms at x across a W wide overview. */
export function seekAt(x, W, durationMs) {
  return W > 0 && durationMs > 0 ? clamp(x / W, 0, 1) * durationMs : 0;
}

/**
 * The reality trace inside [clipFrom, clipTo] (default [fromMs, toMs]) over [fromMs, toMs] in a W x H box, as lines
 * [{stale, parts: [{id, d, k0, k1, n}]}]: a monotone cubic (PCHIP) through every sample, so it passes each one and never
 * leaves the range of its two neighbors. A null u breaks the line (law 9: a gap, never a zero), and so do samples over
 * TRACE_GAP_MS apart; a stale change starts a new line from the last point. A point not after its line's last is
 * dropped (the time base stepped back), so x only grows. A line is cut into SVG path parts by TRACE_PART_MS of media
 * time, each starting at the point before its first so they join; id names a part, and k0, k1 (its first and last
 * segment's text, kept objects) and n change only when its d does. key: the share drawn ('u', or 'p' the plan).
 */
export function traceLines(trace, fromMs, toMs, W, H, key = 'u', clipFrom = fromMs, clipTo = toMs) {
  const out = [], isP = key === 'p', line = [];
  let stale = false;
  const close = () => { if (line.length > 1) out.push({ stale, parts: partsOf(line, fromMs, toMs, W, H, isP) }); line.length = 0; };
  for (const p of trace || []) {
    const u = isP ? p.p : p.u;
    if (u == null || p.m < clipFrom || p.m > clipTo) { close(); continue; }
    const last = line[line.length - 1];
    if (last && !(p.m > last.m)) continue;
    if (last && p.m - last.m > TRACE_GAP_MS) close();
    else if (last && stale !== !!p.stale) { close(); line.push(last); }
    if (line.length < 2) stale = !!p.stale;
    line.push(p);
  }
  close();
  return out;
}
// A point's text and the text of the segment ending at it, per frame of reference (the timeline's span holds for many
// frames) and per neighbors (the segment reads two points back and one on), kept on the point as `tl`: a new sample
// formats its own segment and redoes the one before it, nothing else (ph-jem5).
function partsOf(l, f, t, W, H, isP) {
  const sx = W / (t - f), X = (p) => (p.m - f) * sx, Y = (p) => H - clamp(isP ? p.p : p.u, 0, 1) * H;
  const cache = (p) => {
    let c = p.tl;
    if (!c || c.f !== f || c.t !== t || c.W !== W || c.H !== H) p.tl = c = { f, t, W, H, u: null, p: null, su: null, sp: null };
    return c;
  };
  const text = (p) => {
    const c = cache(p);
    return (isP ? c.p : c.u) ?? (c[isP ? 'p' : 'u'] = X(p).toFixed(1) + ',' + Y(p).toFixed(1));
  };
  // The tangent at b (PCHIP): 0 at an extreme, else the weighted harmonic mean of the secants, at most 3 times either,
  // so no segment overshoots; an end takes its one secant.
  const tan = (a, b, c) => {
    if (!a || !c) return a ? (Y(b) - Y(a)) / (X(b) - X(a)) : (Y(c) - Y(b)) / (X(c) - X(b));
    const h0 = X(b) - X(a), h1 = X(c) - X(b), d0 = (Y(b) - Y(a)) / h0, d1 = (Y(c) - Y(b)) / h1;
    return d0 * d1 <= 0 ? 0 : (3 * h0 + 3 * h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
  };
  const parts = [], k = isP ? 'sp' : 'su';
  let part = null;
  for (let i = 1; i < l.length; i++) {
    const p = l[i], a = l[i - 2], b = l[i - 1], n = l[i + 1], c = cache(p), cut = Math.floor(p.m / TRACE_PART_MS);
    let s = c[k];
    if (!s || s.a !== a || s.b !== b || s.n !== n) {
      const h = (X(p) - X(b)) / 3;
      s = c[k] = { a, b, n, s: 'C' + (X(b) + h).toFixed(1) + ',' + (Y(b) + tan(a, b, p) * h).toFixed(1) + ' '
        + (X(p) - h).toFixed(1) + ',' + (Y(p) - tan(b, p, n) * h).toFixed(1) + ' ' + text(p) };
    }
    if (!part || cut !== part.cut) parts.push(part = { cut, id: cut + ':' + b.m, d: 'M' + text(b), k0: s.s, k1: null, n: 0 });
    part.d += s.s;
    part.k1 = s.s;
    part.n++;
  }
  return parts;
}

/** A speed in units/s as a CSS color: --bg-sunken at rest, through --reality to --highlight, mixed in oklab. */
export function heatColor(ups) {
  const mix = (a, b, u) => 'color-mix(in oklab, var(' + b + ') ' + Math.round(u * 100) + '%, var(' + a + '))';
  return !(ups > 0) ? 'var(--bg-sunken)' : ups < HEAT_MID_UPS ? mix('--bg-sunken', '--reality', ups / HEAT_MID_UPS)
    : ups < HEAT_TOP_UPS ? mix('--reality', '--highlight', (ups - HEAT_MID_UPS) / (HEAT_TOP_UPS - HEAT_MID_UPS)) : 'var(--highlight)';
}

/**
 * The heat as color runs [{from, to (ms), ups, color, over}]: one per action span, equal neighbors merged (ups
 * their fastest), the lead-in before the first action at rest. With a ceiling {vmax mm/s, spanMm} a span is
 * over when its chord speed through T's Range passes vmax.
 */
export function heatStops(script, T = T0, ceiling = null) {
  const { at, pos } = script, out = [];
  const cap = ceiling && ceiling.vmax > 0 && ceiling.spanMm > 0 ? ceiling.vmax / (ceiling.spanMm * (T.hi - T.lo)) * 100 : Infinity;
  const put = (from, to, ups) => {
    const color = heatColor(ups), over = ups > cap, last = out[out.length - 1];
    if (last && last.color === color && last.over === over) { last.to = to; last.ups = Math.max(last.ups, ups); } else out.push({ from, to, ups, color, over });
  };
  if (at.length && at[0] > 0) put(0, at[0], 0);
  for (let k = 1; k < at.length; k++) put(at[k - 1], at[k], Math.abs(pos[k] - pos[k - 1]) * 1e5 / (at[k] - at[k - 1]));
  return out;
}

/** A speed as a share of the limit, as a CSS color: the --spd-0..8 ramp mixed in oklab, --spd-over past the limit (SPEED_SLACK). */
export function speedColor(n) {
  if (n > SPEED_SLACK) return 'var(--spd-over)';
  const x = Math.round(clamp(n || 0, 0, 1) * SPEED_LEVELS) / SPEED_LEVELS * SPEED_STEPS, k = Math.min(SPEED_STEPS - 1, Math.floor(x)), f = Math.round((x - k) * 100);
  return f >= 100 ? 'var(--spd-' + (k + 1) + ')' : f ? 'color-mix(in oklab, var(--spd-' + (k + 1) + ') ' + f + '%, var(--spd-' + k + '))' : 'var(--spd-' + k + ')';
}

/** Bins [first, last] (inclusive) of v past the limit, one run per stretch: where the colored line is drawn thick. */
export function overRuns(v, vmax) {
  const out = [], over = (x) => x > vmax * SPEED_SLACK;
  for (let i = 0, e; i < v.length; i = e + 1) {
    for (e = i; e + 1 < v.length && over(v[e + 1]) === over(v[i]); e++);
    if (over(v[i])) out.push([i, e]);
  }
  return out;
}

/** The curve's points ('x,y x,y ...') inside the runs as SVG path data, each run one subpath that starts a point early and ends one late so it joins. */
export function overPath(points, runs, bins, W) {
  const p = points ? points.split(' ').map((q) => q.split(',').map(Number)) : [];
  let d = '';
  for (const [i, e] of runs) {
    const x0 = i / bins * W, x1 = (e + 1) / bins * W, j = p.findIndex((q) => q[0] >= x0);
    if (j < 0) continue;
    const t = p.findIndex((q, n) => n >= j && q[0] > x1), seg = p.slice(Math.max(0, j - 1), t < 0 ? p.length : t + 1);
    if (seg.length > 1) d += 'M' + seg.map((q) => q[0] + ',' + q[1]).join('L');
  }
  return d;
}

/**
 * Peak speed (mm/s in script time) in each of `bins` equal bins of [a, b] ms. kin: a Kinetic render
 * ({t0, dtMs, vel}); without it the chord speed of each action span of `script` through T's Range over spanMm.
 * All zero when neither can say.
 */
export function speedBins(a, b, bins, { kin = null, script = null, T = T0, spanMm = 0 } = {}) {
  const v = new Float32Array(bins), k = bins / (b - a);
  if (!(b > a)) return v;
  if (kin && kin.vel) {
    const n = kin.vel.length, j0 = clamp(Math.ceil((a - kin.t0) / kin.dtMs), 0, n), j1 = clamp(Math.floor((b - kin.t0) / kin.dtMs) + 1, 0, n);
    for (let j = j0; j < j1; j++) {
      const i = clamp(Math.floor((kin.t0 + j * kin.dtMs - a) * k), 0, bins - 1), s = Math.abs(kin.vel[j]);
      if (s > v[i]) v[i] = s;
    }
  } else if (script && spanMm > 0) {
    const { at, pos } = script, w = (T.hi - T.lo) * spanMm * 1000;
    for (let i = Math.max(1, indexAfter(script, a)); i < at.length && at[i - 1] < b; i++) {
      if (!(at[i] > at[i - 1])) continue;
      const s = Math.abs(pos[i] - pos[i - 1]) * w / (at[i] - at[i - 1]);
      for (let q = clamp(Math.floor((at[i - 1] - a) * k), 0, bins - 1), e = clamp(Math.floor((at[i] - a) * k), 0, bins - 1); q <= e; q++) if (s > v[q]) v[q] = s;
    }
  }
  return v;
}

/** Gradient stops [[offset 0..1, color]] for bins of peak speeds against vmax: equal levels merge into one run. */
export function speedStops(v, vmax) {
  const out = [], lv = (s) => (s > vmax * SPEED_SLACK ? -1 : Math.round(s / vmax * SPEED_LEVELS));
  for (let i = 0, e; i < v.length; i = e + 1) {
    const l = lv(v[i]);
    for (e = i; e + 1 < v.length && lv(v[e + 1]) === l; e++);
    const c = speedColor(v[i] / vmax);
    out.push([(i ? i + .5 : 0) / v.length, c], [(e + 1 < v.length ? e + .5 : v.length) / v.length, c]);
  }
  return out;
}

/** T with key ('lo' | 'hi') moved to v, kept in 0..1 and MIN_SPAN from its partner. */
export function clampRange(T, key, v) {
  return key === 'lo' ? { lo: clamp(v, 0, T.hi - MIN_SPAN) } : { hi: clamp(v, T.lo + MIN_SPAN, 1) };
}

/** The next zoom in ZOOMS from ms, dir +1 wider, -1 narrower; ms when at the end. */
export function zoomStep(ms, dir) {
  const i = ZOOMS.indexOf(ms);
  return ZOOMS[clamp((i < 0 ? 1 : i) + dir, 0, ZOOMS.length - 1)];
}

export const PINCH_STEP = 1.25;
/** The zoom after a pinch whose finger distance moved by `scale` since the last step: apart narrows, together widens. */
export function pinchZoom(ms, scale) {
  return scale >= PINCH_STEP ? zoomStep(ms, -1) : scale <= 1 / PINCH_STEP ? zoomStep(ms, 1) : ms;
}

export const CSS = `
.fsp-tl { position: relative; display: flex; flex-direction: column; gap: var(--sp-2); min-width: 0; }
.fsp-ph { position: absolute; top: 0; bottom: 0; left: 0; width: 2px; background: var(--highlight); pointer-events: none; z-index: 1; will-change: transform; }
.fsp-tl > * { box-sizing: border-box; }
.fsp-ov, .fsp-dt { background: var(--screen); box-shadow: inset 0 2px 8px rgba(var(--shade-rgb), .7); }
.fsp-ov { position: relative; height: 24px; flex: none; border: 1px solid var(--line); border-radius: var(--r-s); user-select: none; cursor: pointer; }
.fsp-ov::before { content: ''; position: absolute; inset: -8px 0; }
.fsp-ovtip { bottom: calc(100% + 6px); z-index: 2; }
.fsp-ov svg, .fsp-dt svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.fsp-wv { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.fsp-wv svg { overflow: visible; will-change: transform; }
.fsp-sl { will-change: transform; }
.fsp-dt canvas.fsp-sl { position: absolute; left: 0; top: 0; height: 100%; }
.fsp-ov rect.bin.over { fill: var(--warn); }
.fsp-ov rect.ab { fill: rgba(var(--highlight-rgb), .22); }
.fsp-dt line.ab { stroke: var(--highlight); stroke-width: 1; stroke-dasharray: 3 3; }
.fsp-ov rect.win { fill: rgba(var(--highlight-rgb), .08); stroke: var(--highlight); stroke-width: 1; vector-effect: non-scaling-stroke; }
.fsp-scrub { position: absolute; top: 50%; left: 0; will-change: transform; width: var(--tap); height: var(--tap); margin: calc(var(--tap) / -2) 0 0 calc(var(--tap) / -2); outline: none; z-index: 1; }
.fsp-scrub::after, .fsp-rh::after { content: ''; position: absolute; left: 50%; top: 50%; box-sizing: border-box; background: var(--bg-card); }
.fsp-scrub::after { width: 9px; height: 20px; translate: -4.5px -10px; border-radius: 4.5px; border: 2px solid var(--highlight); }
.fsp-dt { position: relative; height: var(--fsp-detail, 96px); flex: none; border: 1px solid var(--line); border-radius: var(--r-s); overflow: hidden;
  container-type: size; touch-action: pan-y; cursor: grab; }
.fsp-dt[data-drag] { cursor: grabbing; }
.fsp-dt polyline, .fsp-dt line, .fsp-dt .real, .fsp-dt .plan, .fsp-dt .over { fill: none; vector-effect: non-scaling-stroke; }
.fsp-dt .dots { fill: none; stroke: var(--intent); stroke-width: 5; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.fsp-dt .int { stroke: var(--intent); stroke-width: 2; }
.fsp-dt .halo { stroke: var(--screen); stroke-width: 5; stroke-linejoin: round; opacity: .85; }
.fsp-dt .tint { fill-opacity: var(--fsp-tint, .3); stroke: none; }
.fsp-dt .over { stroke: var(--spd-over); stroke-width: 4; stroke-linejoin: round; }
.fsp-tint { display: flex; align-items: center; gap: var(--sp-2); flex: none; }
.fsp-tint[data-off] { opacity: .45; }
.fsp-tintsl { width: 5.5rem; min-width: 0; position: relative; }
.fsp-tintsl::after { content: ''; position: absolute; left: 50%; top: calc(50% - var(--sp-2)); height: var(--sp-4); border-left: 1px solid var(--tx-mut); pointer-events: none; }
.fsp-dt .int.draft { stroke-dasharray: 6 4; }
.fsp-dt .real { stroke: var(--reality); stroke-width: 1.5; }
.fsp-dt .real.stale { opacity: .4; }
.fsp-dt .plan { stroke: var(--intent); stroke-width: 1; opacity: .55; }
.fsp-dt .rg { stroke: var(--line-2); stroke-dasharray: 4 4; }
.fsp-none { position: absolute; top: 0; bottom: 0; width: 100%; pointer-events: none; will-change: transform;
  background: repeating-linear-gradient(-45deg, color-mix(in srgb, var(--line-2) 55%, transparent) 0 1px, transparent 1px 7px); }
.fsp-none.pre { left: -100%; }
.fsp-none.post { left: 0; }
.fsp-rh { position: absolute; left: 0; width: var(--tap); height: var(--tap); margin-top: calc(var(--tap) / -2); outline: none; cursor: ns-resize; z-index: 1;
  top: clamp(calc(var(--tap) / 2), calc(var(--y, 0) * 1cqh), calc(100cqh - var(--tap) / 2)); }
.fsp-rh[data-key=hi] { left: var(--tap); }
.fsp-rh::after { width: 20px; height: 9px; border-radius: 4.5px; border: 2px solid var(--intent);
  translate: -10px calc(-4.5px + clamp(5px, calc(var(--y, 0) * 1cqh), calc(100cqh - 5px)) - clamp(calc(var(--tap) / 2), calc(var(--y, 0) * 1cqh), calc(100cqh - var(--tap) / 2))); }
.fsp-rh[data-draft]::after { border-style: dashed; }
.fsp-scrub:focus-visible::after, .fsp-rh:focus-visible::after { box-shadow: 0 0 0 3px rgba(var(--highlight-rgb), .45); }
.fsp-zoom { display: flex; align-items: center; gap: var(--sp-2); flex: none; }
.fsp-zoom output { min-width: 4ch; font: .76rem var(--mono); color: var(--tx-val); text-align: right; white-space: nowrap; }
.fsp-zoom .og-btn, .fsp-ab, .fsp-spd { min-width: 30px; padding-inline: var(--sp-2); }
@media (pointer: coarse) { .fsp-zoom .og-btn, .fsp-ab, .fsp-spd { min-width: var(--tap); } }
.fsp-tl[data-lanes='1'] { --fsp-lanes: 10px; }
.fsp-tl[data-lanes='2'] { --fsp-lanes: calc(20px + var(--sp-1)); }
.fsp-tl[data-lanes] > .fsp-dt { height: calc(var(--fsp-detail, 96px) - var(--fsp-lanes) - var(--sp-2)); }
.fsp-lanes { position: relative; display: grid; grid-auto-rows: 1fr; gap: var(--sp-1); height: var(--fsp-lanes); flex: none; }
.fsp-tl:not([data-lanes]) > .fsp-lanes { display: none; }
.fsp-lane { position: relative; background: var(--screen); border: 1px solid var(--line); border-radius: var(--r-s); overflow: hidden; }
.fsp-lane svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.fsp-lane polyline { fill: none; stroke: var(--intent); stroke-width: 1.5; vector-effect: non-scaling-stroke; }
`;

const SVGNS = 'http://www.w3.org/2000/svg';
let heatIds = 0;
const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
};
// Writes only on change: the frame redraws every animation frame while playing (ph-bw0o).
const sa = (e, k, v) => { if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
const prop = (e, k, v) => { if (e[k] !== v) e[k] = v; };
/** px in whole device pixels: a layer moved by a fraction is resampled, and a 1 px line blurs. */
export const snap = (px) => { const r = globalThis.devicePixelRatio || 1; return Math.round(px * r) / r; };
/** A layer's transform, written only when it changes: the compositor moves it, no layout or paint (ph-pewq). */
export const xform = (e, v) => { if (e.fspT !== v) { e.fspT = v; e.style.transform = v; } };
export const tx = (e, px) => xform(e, 'translateX(' + px + 'px)');
const s = (tag, attrs = {}) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

export function mountTimeline(el, { ui, onSeek, onScrub, onRange, onZoom = () => {}, zoomMs = 10000, colorSpeed = 0, onColor = () => {}, tintPct = TINT_DETENT, onTint = () => {}, ovHost = null, ovBefore = null, overlay = [], onLoop = null }) {
  let script = null, raw = null, T = T0, ceiling = null, preview = null, m = 0, trace = [], ab = { a: null, b: null }, kin = null;
  let traceN = 0, traceLast = null, span = null, traceFor = {};
  let zoom = ZOOMS.includes(zoomMs) ? zoomMs : 10000, mode = clamp(Math.round(+colorSpeed) || 0, 0, 2), tint = clamp(Math.round(+tintPct), 0, TINT_MAX);
  const dur = () => (script ? script.durationMs : 0);

  // ---- overview: heat, window box, vertical-pill scrub (left-right)
  const ovSvg = s('svg', { viewBox: '0 0 ' + HEAT_BINS + ' 24', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const gid = 'fsp-heat-' + ++heatIds;
  const grad = s('linearGradient', { id: gid, x1: '0', x2: '1', y1: '0', y2: '0' });
  const defs = s('defs');
  defs.append(grad);
  const band = s('rect', { class: 'heat', width: String(HEAT_BINS), height: '24', fill: 'url(#' + gid + ')' });
  const bins = s('g');
  const win = s('rect', { class: 'win', x: '0', y: '0', height: '24' });
  const abBand = s('rect', { class: 'ab', y: '0', height: '24' });
  ovSvg.append(defs, band, bins, abBand);
  // The window box slides on its own layer; the static box clips it where the heat's svg clipped it.
  const winSvg = s('svg', { viewBox: '0 0 ' + HEAT_BINS + ' 24', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  winSvg.append(win);
  const winBox = h('div', { class: 'fsp-wv' }, winSvg);
  const scrub = h('div', { class: 'fsp-scrub', role: 'slider', tabindex: '0', 'aria-label': COPY.scrub,
    'aria-orientation': 'horizontal', 'aria-valuemin': '0' });
  const ov = h('div', { class: 'fsp-ov', role: 'group', 'aria-label': COPY.overview }, ovSvg, winBox, scrub);
  const at = (e) => {
    const r = ov.getBoundingClientRect();
    return seekAt(e.clientX - r.left, r.width, dur());
  };
  // The kit's drag (ph-5u0g peeve 14): a touch scrubs only after horizontal intent or a hold, so a vertical swipe scrolls.
  ui.drag(ov, {
    filter: () => !!script,
    onStart(d, e) { scrub.focus({ preventScroll: true }); onScrub('start', at(e)); },
    onMove(e) { onScrub('move', at(e)); },
    onEnd(e, ok) { onScrub('end', ok ? at(e) : null); },
  });
  // A mouse over the heat reads the time under it (the kit scrub's tip look, ph-bw0o); a touch has no hover.
  const ovTip = h('span', { class: 'ui-scrub-tip fsp-ovtip', hidden: '' });
  ov.append(ovTip);
  ov.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !script) return;
    const r = ov.getBoundingClientRect();
    ovTip.hidden = false;
    ovTip.textContent = fmtTime(seekAt(e.clientX - r.left, r.width, dur()));
    const w2 = ovTip.offsetWidth / 2;
    ovTip.style.left = clamp(e.clientX - r.left, w2, r.width - w2) + 'px';
  });
  ov.addEventListener('pointerleave', () => { ovTip.hidden = true; });
  scrub.addEventListener('keydown', (e) => {
    if (!script) return;
    const d = SEEK_KEYS[e.key];
    const to = d != null ? m + d * (e.shiftKey ? 6 : 1) : e.key === 'Home' ? 0 : e.key === 'End' ? dur() : null;
    if (to == null) return;
    e.preventDefault();
    onSeek(clamp(to, 0, dur()));
  });

  // ---- detail: intent curve, reality trace, fixed center playhead, range pills, zoom
  const dtSvg = s('svg', { viewBox: '0 0 1000 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const rgLo = s('line', { class: 'rg', x1: '0', x2: '1000' });
  const rgHi = s('line', { class: 'rg', x1: '0', x2: '1000' });
  dtSvg.append(rgLo, rgHi);
  // The span's layers, SLIDE times the detail wide: the script's svg and the trace's canvas.
  const scriptSvg = s('svg', { class: 'fsp-sl', viewBox: '0 0 ' + 1000 * SLIDE + ' 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
  const traceCv = h('canvas', { class: 'fsp-sl', 'aria-hidden': 'true' });
  for (const e of [scriptSvg, traceCv]) e.style.width = SLIDE * 100 + '%';
  const curve = s('polyline', { class: 'int' });
  const halo = s('polyline', { class: 'halo' });
  const tintR = s('rect', { class: 'tint', x: '0', width: '0', y: '0', height: '0' });
  const overP = s('path', { class: 'over' });
  const sgid = 'fsp-spd-' + gid.slice(9);
  const sgrad = s('linearGradient', { id: sgid, gradientUnits: 'userSpaceOnUse', x1: '0', x2: String(1000 * SLIDE), y1: '0', y2: '0' });
  const sdefs = s('defs');
  sdefs.append(sgrad);
  const dots = s('path', { class: 'dots' });
  const abA = s('line', { class: 'ab', y1: '0', y2: '100' }), abB = s('line', { class: 'ab', y1: '0', y2: '100' });
  tintR.setAttribute('fill', 'url(#' + sgid + ')');
  scriptSvg.append(sdefs, tintR, abA, abB, halo, curve, overP, dots);
  const ink = { plan: s('path', { class: 'plan' }), real: s('path', { class: 'real' }), stale: s('path', { class: 'real stale' }) };
  const inkSvg = s('svg', { 'aria-hidden': 'true' });
  inkSvg.style.display = 'none';
  inkSvg.append(ink.plan, ink.real, ink.stale);
  const zOut = h('button', { type: 'button', class: 'og-btn sm', 'data-tip': COPY.zoomOut, 'aria-label': COPY.zoomOut, text: COPY.zoomOutGlyph });
  const zIn = h('button', { type: 'button', class: 'og-btn sm', 'data-tip': COPY.zoomIn, 'aria-label': COPY.zoomIn, text: COPY.zoomInGlyph });
  const zSpan = h('output', { 'data-tip': COPY.span });
  const setZoom = (z) => { zoom = z; onZoom(z); draw(); };
  zOut.addEventListener('click', () => setZoom(zoomStep(zoom, 1)));
  zIn.addEventListener('click', () => setZoom(zoomStep(zoom, -1)));
  const modeTip = () => COPY.colorModes[mode];
  const zSpd = ui.button({ icon: 'M1.5 11.5L4.5 4.5 8 11l3-7 3.5 7.5', title: modeTip(), pressed: mode > 0, class: 'fsp-spd',
    onClick: () => { mode = (mode + 1) % 3; zSpd.pressed = mode > 0; zSpd.title = modeTip(); dimTint(); onColor(mode); draw(); } });
  // The tint's opacity: the kit's slider (Shift fine, Ctrl snap), a detent at TINT_DETENT the thumb takes when dragged near it.
  const zTint = ui.slider({ min: 0, max: TINT_MAX, step: 1, value: tint, label: COPY.tint, class: 'fsp-tintsl', format: (v) => v + ' %',
    onInput: (v, e) => {
      if (Math.abs(v - TINT_DETENT) <= 2 && !(e && e.shiftKey)) { v = TINT_DETENT; zTint.value = v; }
      tint = v;
      tintG.dataset.tip = COPY.tint + ' ' + v + ' %';
      root.style.setProperty('--fsp-tint', String(v / 100));
    },
    onChange: () => onTint(tint) });
  const tintG = h('span', { class: 'fsp-tint', 'data-tip': COPY.tint }, zTint, zTint.chip);
  tintG.dataset.tip = COPY.tint + ' ' + tint + ' %';
  const dimTint = () => { zTint.disabled = !mode; tintG.toggleAttribute('data-off', !mode); };
  dimTint();
  const zAB = h('button', { type: 'button', class: 'og-btn sm fsp-ab', text: COPY.abGlyph, 'aria-pressed': 'false' });
  zAB.hidden = !onLoop;
  zAB.addEventListener('click', () => onLoop && onLoop());
  const pills = ['lo', 'hi'].map((key) => {
    const p = h('div', { class: 'fsp-rh', role: 'slider', tabindex: '0', 'aria-label': COPY[key], 'data-tip': COPY[key],
      'aria-orientation': 'vertical', 'aria-valuemin': '0', 'aria-valuemax': '100', 'data-key': key });
    let grab = null;
    const move = (v) => { preview = { ...(preview || {}), ...clampRange(eff(), key, v) }; onRange(preview, false); draw(); };
    const commit = () => {
      if (!preview) return;
      const done = preview;
      preview = null;
      onRange(done, true);
      draw();
    };
    // The kit's drag: a touch after vertical intent or a hold, then from where the pill was (no jump).
    ui.drag(p, {
      axis: 'y',
      onStart(d, e) { d.preventDefault(); p.focus({ preventScroll: true }); grab = { y: e.clientY, v: eff()[key], h: dt.getBoundingClientRect().height || 1 }; },
      onMove(e) { if (grab) move(grab.v + (grab.y - e.clientY) / grab.h); },
      onEnd(_e, ok) { grab = null; if (ok) commit(); else { preview = null; draw(); } },
    });
    p.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      move(pillKey(eff()[key], d, e));
    });
    p.addEventListener('keyup', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') commit(); });
    p.addEventListener('blur', commit);
    return p;
  });
  const nonePre = h('i', { class: 'fsp-none pre', 'aria-hidden': 'true' }), nonePost = h('i', { class: 'fsp-none post', 'aria-hidden': 'true' });
  const dt = h('div', { class: 'fsp-dt', role: 'group', 'aria-label': COPY.detail, 'data-tip': COPY.detailTip }, dtSvg, scriptSvg, traceCv, nonePre, nonePost, inkSvg, ...pills, ...overlay);
  // Pinch on touch: two fingers on the detail step the zoom once per PINCH_STEP of distance.
  const touch = new Map();
  let pinch0 = 0;
  const spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  dt.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touch.size === 2) pinch0 = spread();
  });
  dt.addEventListener('pointermove', (e) => {
    if (!touch.has(e.pointerId)) return;
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touch.size !== 2 || !pinch0) return;
    const d = spread(), z = pinchZoom(zoom, d / pinch0);
    if (z !== zoom) { setZoom(z); pinch0 = d; }
  });
  const unTouch = (e) => { touch.delete(e.pointerId); if (touch.size < 2) pinch0 = 0; };
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) dt.addEventListener(t, unTouch);
  // The waveform scrub: the media time under the press stays under the pointer.
  // A press alone seeks nothing (a seek while playing is a hold): only movement does.
  let grab0 = null;
  ui.drag(dt, {
    hold: false,
    filter: (e) => !!script && !e.target.closest('.fsp-rh') && touch.size < 2,
    onStart() { grab0 = { m, w: wOf(dt) || 1, moved: false }; },
    onMove(e, dx) {
      if (!grab0) return;
      if (!grab0.moved) { grab0.moved = true; onScrub('start', null); }
      onScrub('move', clamp(grab0.m - dx / grab0.w * zoom, 0, dur()));
    },
    onEnd() { if (grab0 && grab0.moved) onScrub('end', null); grab0 = null; },
  });
  const ph = h('i', { class: 'fsp-ph', 'aria-hidden': 'true' });
  dt.append(ph);
  const lanes = OSC_AXES.map((id) => {
    const line = s('polyline');
    const svg = s('svg', { class: 'fsp-sl', viewBox: '0 0 ' + 1000 * SLIDE + ' 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    svg.style.width = SLIDE * 100 + '%';
    svg.append(line);
    return { id, line, svg, el: h('div', { class: 'fsp-lane', role: 'img', 'aria-label': COPY[id], 'data-tip': COPY[id], 'data-axis': id }, svg) };
  });
  const lph = h('i', { class: 'fsp-ph', 'aria-hidden': 'true' });
  const laneBox = h('div', { class: 'fsp-lanes' }, ...lanes.map((l) => l.el), lph);
  let axes = {};
  const root = h('div', { class: 'fsp-tl' }, dt, laneBox, ...(ovHost ? [] : [ov]));
  root.style.setProperty('--fsp-tint', String(tint / 100));
  el.append(root);
  if (ovHost) ovHost.insertBefore(ov, ovBefore);
  // Content boxes of the boxes the layers move in (0 wide while hidden: nothing moves there).
  const box = new Map(), wOf = (e) => (box.get(e) || { width: 0 }).width;
  const ro = new ResizeObserver((es) => { for (const e of es) box.set(e.target, e.contentRect); draw(); });
  for (const e of [ov, dt, laneBox, ...lanes.map((l) => l.el)]) ro.observe(e);

  const eff = () => (preview ? { ...T, ...preview } : T);
  // The speed limit in script time (ceiling.vmax is already divided by the rate): the hub's field, else the render's own.
  const vmaxOf = (k) => (ceiling && ceiling.vmax > 0 ? ceiling.vmax : k && k.vmax > 0 ? k.vmax / ((ceiling && ceiling.rt) || 1) : 0);

  function drawHeat() {
    const d = dur(), runs = script && d > 0 ? heatStops(raw || script, T, ceiling) : [];
    grad.replaceChildren(...runs.flatMap((b) => [b.from, b.to].map((t) => s('stop', { offset: String(t / d), style: 'stop-color: ' + b.color }))));
    bins.replaceChildren(...runs.filter((b) => b.over).flatMap((b) => [0, 6, 12, 18].map((y) => s('rect', { class: 'bin over',
      x: String(b.from / d * HEAT_BINS), y: String(y), width: String((b.to - b.from) / d * HEAT_BINS), height: '3' }))));
  }

  function draw() {
    const d = dur(), Te = eff();
    const from = m - zoom / 2, to = from + zoom;
    const kk = kin && !preview ? kin : null;
    if (!span || from < span.a || to > span.b || span.zoom !== zoom || span.script !== script || span.kin !== kk || span.T !== Te
      || span.axes !== axes || span.col !== mode || span.ceil !== ceiling) {
      const a = from - (SLIDE - 1) / 2 * zoom, b = to + (SLIDE - 1) / 2 * zoom, W = 1000 * SLIDE;
      const k = kk ? { ...kk, t0: kk.t0 - (Te.offsetMs || 0) } : null;
      const pts = k ? kinPoints(k, a, b, W, 100, 2000 * SLIDE) : curvePoints(script, a, b, W, 100, Te);
      curve.setAttribute('points', pts);
      curve.toggleAttribute('data-kin', !!k);
      curve.classList.toggle('draft', !!preview);
      dots.setAttribute('d', dotPath(script, a, b, W, 100, Te));
      const vm = mode && script ? vmaxOf(kk) : 0;
      halo.setAttribute('points', vm ? pts : '');
      overP.setAttribute('d', '');
      curve.style.removeProperty('stroke');
      tintR.setAttribute('width', '0');
      if (vm) {
        // The render's t0 already runs back by the offset (k); the chord path reads the wire, which the curve shows at its own times.
        const bins = speedBins(a, b, SPEED_BINS, { kin: k, script, T: Te, spanMm: ceiling && ceiling.spanMm });
        sgrad.replaceChildren(...speedStops(bins, vm).map(([o, c]) => s('stop', { offset: String(+o.toFixed(4)), style: 'stop-color: ' + c })));
        // The tint: the Range band (the motion window), over the script's own time only (the hatch is no script).
        const tx0 = clamp((script.at[0] - a) / (b - a) * W, 0, W), tx1 = clamp((script.at[script.at.length - 1] - a) / (b - a) * W, 0, W);
        for (const [n, v] of [['x', tx0], ['width', Math.max(0, tx1 - tx0)], ['y', 100 - Te.hi * 100], ['height', (Te.hi - Te.lo) * 100]]) tintR.setAttribute(n, String(+v.toFixed(2)));
        if (mode === 2) {
          curve.style.stroke = 'url(#' + sgid + ')';
          overP.setAttribute('d', overPath(pts, overRuns(bins, vm), SPEED_BINS, W));
        }
      }
      for (const l of lanes) if (axes[l.id]) l.line.setAttribute('points', curvePoints(axes[l.id], a, b, W, 100));
      span = { a, b, zoom, script, kin: kk, T: Te, axes, col: mode, ceil: ceiling };
    }
    // The trace before any write below: its ink read would otherwise force a second style pass.
    // The trace is redrawn only on a new sample, a new span, a new size or a step of the left clip, which trails the
    // window's left edge by under an eighth of it; the age trim at the front waits for the next sample.
    const last = trace[trace.length - 1], q = zoom / 8, cf = span.a + Math.floor((from - span.a) / q) * q;
    const r = globalThis.devicePixelRatio || 1, cb = box.get(dt) || { width: 0, height: 0 };
    const cw = Math.round(cb.width * SLIDE * r), ch = Math.round(cb.height * r);
    if (traceFor.span !== span || traceFor.cf !== cf || traceFor.last !== last || traceFor.cw !== cw || traceFor.ch !== ch) {
      traceFor = { span, cf, last, cw, ch };
      if (traceCv.width !== cw) traceCv.width = cw;
      if (traceCv.height !== ch) traceCv.height = ch;
      const g = traceCv.getContext('2d'), sc = { a: cw / (1000 * SLIDE), d: ch / 100 };
      g.clearRect(0, 0, cw, ch);
      if (cw && ch) {
        for (const key of ['p', 'u']) {   // plan under reality
          for (const l of traceLines(trace, span.a, span.b, 1000 * SLIDE, 100, key, cf)) {
            const cs = getComputedStyle(key === 'p' ? ink.plan : l.stale ? ink.stale : ink.real), path = new Path2D();
            for (const pt of l.parts) path.addPath(new Path2D(pt.d), sc);
            g.globalAlpha = +cs.opacity;
            g.strokeStyle = cs.stroke;
            g.lineWidth = parseFloat(cs.strokeWidth) * r;
            g.stroke(path);
          }
        }
      }
    }
    const slide = (span.a - from) / zoom;
    // The slide is never snapped: whole pixels step 2, 2, 3 at a wide box's 2.4 px a frame (1, 1, 1, 1, 2 at 120 Hz),
    // a visible beat; a continuously moving layer is smoother resampled than snapped.
    for (const e of [scriptSvg, traceCv]) tx(e, slide * wOf(dt));
    for (const l of lanes) if (axes[l.id]) tx(l.svg, slide * wOf(l.el));
    for (const [line, v] of [[rgLo, Te.lo], [rgHi, Te.hi]]) {
      sa(line, 'y1', String(100 - v * 100));
      sa(line, 'y2', String(100 - v * 100));
    }
    for (const p of pills) {
      const v = Te[p.dataset.key];
      p.style.setProperty('--y', String(100 - v * 100));
      sa(p, 'aria-valuenow', String(Math.round(v * 100)));
      p.toggleAttribute('data-draft', !!preview && p.dataset.key in preview);
    }
    prop(zOut, 'disabled', zoom === ZOOMS[ZOOMS.length - 1]);
    prop(zIn, 'disabled', zoom === ZOOMS[0]);
    const zt = zoom / 1000 + ' s';
    if (zSpan.textContent !== zt) zSpan.textContent = zt;
    const share = d ? clamp(m / d, 0, 1) : 0;
    tx(winSvg, snap((d ? from / d : 0) * wOf(ov)));
    sa(win, 'width', String(d ? zoom / d * HEAT_BINS : 0));
    tx(scrub, snap(share * wOf(ov)));
    sa(scrub, 'aria-valuemax', String(Math.round(d)));
    // The grip's value in the tenths its text shows: a per-frame value would rewrite the attribute every frame.
    const mt = Math.floor(m / 100) * 100;
    sa(scrub, 'aria-valuenow', String(mt));
    sa(scrub, 'aria-valuetext', fmtTime(mt));
    prop(scrub, 'hidden', !script);
    // The bars' left edges (2 px wide, centered) on device pixels.
    tx(ph, snap(wOf(dt) / 2 - 1));
    // The hatch: before the first action, after the last (clamped to the detail; the box clips the rest).
    const W = wOf(dt), edge = (t) => clamp((t - from) / zoom, 0, 1) * W;   // moves with the slide: unsnapped like it
    tx(nonePre, script ? edge(script.at[0]) : 0);
    tx(nonePost, script ? edge(script.at[script.at.length - 1]) : W);
    prop(ph, 'hidden', !script);
    tx(lph, snap(wOf(laneBox) / 2 - 1));
    const ax = (t) => String(((t - span.a) / zoom) * 1000);
    sa(abBand, 'x', String(d && ab.b != null ? ab.a / d * HEAT_BINS : 0));
    sa(abBand, 'width', String(d && ab.b != null ? (ab.b - ab.a) / d * HEAT_BINS : 0));
    for (const [line, t] of [[abA, ab.a], [abB, ab.b]]) {
      line.style.display = t == null ? 'none' : '';
      if (t != null) { sa(line, 'x1', ax(t)); sa(line, 'x2', ax(t)); }
    }
    const tip = ab.a == null ? COPY.abStart : ab.b == null ? COPY.abEnd : COPY.abClear;
    if (zAB.dataset.tip !== tip) { zAB.dataset.tip = tip; sa(zAB, 'aria-label', tip); }
    sa(zAB, 'aria-pressed', String(ab.b != null));
    zAB.classList.toggle('on', ab.b != null);
  }

  return {
    /** The timeline head's controls, for the caller to place (PR7): the zoom group and A-B. */
    zoomEl: h('span', { class: 'fsp-zoom' }, zOut, zSpan, zIn),
    abEl: zAB,
    colorEl: zSpd,
    tintEl: tintG,
    /** The limit the color scale ends at, mm/s as the machine moves (rate applied), or 0 while Color by speed is off. */
    get speedMax() { return mode ? vmaxOf(kin && !preview ? kin : null) * ((ceiling && ceiling.rt) || 1) : 0; },
    setScript(sc, t, ceil, rawSc) {
      script = sc || null;
      raw = rawSc || null;
      axes = ((raw || script) && (raw || script).axes) || {};
      for (const l of lanes) l.el.hidden = !axes[l.id];
      const n = lanes.filter((l) => axes[l.id]).length;
      if (n) root.dataset.lanes = String(n); else delete root.dataset.lanes;
      T = t || T0;
      ceiling = ceil || null;
      drawHeat();
      draw();
    },
    frame(mediaMs, tr, kr) {
      const m2 = Number.isFinite(mediaMs) ? mediaMs : 0, t2 = tr || NONE, n = t2.length, last = n ? t2[n - 1] : null;
      if (m2 === m && t2 === trace && n === traceN && last === traceLast && (kr || null) === kin) return;
      m = m2; trace = t2; traceN = n; traceLast = last; kin = kr || null;
      draw();
    },
    /** {a, b} media ms, either null: what the A-B button has set. */
    setLoop(x) { if (x && (x.a !== ab.a || x.b !== ab.b)) { ab = { a: x.a, b: x.b }; draw(); } },
    /** The timeline's own elements (the context menu's): the detail with its lanes, and the overview. */
    menuEls: [root, ov],
    /** The media ms under clientX x on the overview or the detail holding `node`; null without a script. */
    timeAt(x, node) {
      const d = dur();
      if (!script || !(d > 0)) return null;
      if (ov.contains(node)) { const r = ov.getBoundingClientRect(); return seekAt(x - r.left, r.width, d); }
      const r = dt.getBoundingClientRect(), from = m - zoom / 2;
      return r.width > 0 ? clamp(from + (x - r.left) / r.width * zoom, 0, d) : null;
    },
    unmount() { ro.disconnect(); root.remove(); ov.remove(); },
  };
}
