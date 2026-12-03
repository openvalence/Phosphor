// ui.js -- the player controller and card: video, transport, status, layout tiers
// Contract: CONTRACT.md, module player-ui (ph-smvd.5); design: docs/plugins/FUNSCRIPT.md.
//
// Constraints:
// - Motion leaves only through api.submitSegments: the scheduler's tick once
//   per animation frame, one preroll segment before Play, one hold on a stop.
//   Never a safety op, never resume.
// - The gate is api.gate(fields.dur), read on every update() and every frame.
//   A gate or a fatal refusal pauses the video in that same call and sends
//   nothing: the rail is another source's, latched, gone or refusing, so a
//   hold would land in someone else's stream. Nothing here ever plays except
//   the operator's Play; a 'play' the player did not start is paused at once.
// - The one move outside Play is the pause home (prefs play.home, off by default):
//   one segment once a pause or the end has lasted homeAfterMs, never while gated
//   or after a stop for another reason; Play, a load and Motion cancel it.
// - A hold is sent only for the player's own stops, and only while segments
//   went out since the last restart, so a stop is one hold and silence after.
// - A pause or gate during preroll cancels the video start and sends nothing:
//   the preroll segment already ends at rest within PREROLL_MIN_MS +
//   PREROLL_STROKE_MS.
// - Waiting holds and continues on 'playing'; a hidden page, an unmount of the
//   hosting view and dispose stop playback until the operator's Play.
// - Motion switched on mid-play pauses (Play then prerolls); switched off
//   mid-play holds and the video plays on.
// - The dash card composes by its own box: full >= 960, handheld 264..959, glance < 264; the page by its
//   class (pageClass). Every row has a fixed height; a state change swaps text only.
// - The player bar (.fsp-tr, PR5) is the card's bottom row: prev, Play, next, elapsed, the heat (timeline.js,
//   placed here), remaining, volume, Motion (PR6), rate, Fullscreen and Settings (the page's), the quick
//   rail (phones, where the host offers it). Phones and the handheld card draw the scrub row (elapsed, heat,
//   remaining) over the buttons; phones leave volume to the hardware keys. Glance keeps Play and the time.
// - The timeline head (.fsp-tlh, PR7): the caret and TIMELINE (collapses the band, pref tlOpen), zoom and
//   its span (the full card; pinch elsewhere), A-B, Offset (ms), Invert, Graph (g). Nothing sits over the
//   wave but the playhead, the range pills and the stroke speed reading at its bottom, right of the pills.
// - Prev and next walk videos (ph-bw0o): next loads the queue's first loadable entry, else the library's next;
//   previous restarts the video past RESTART_MS, else goes back to the video before it (played, which puts the
//   current one back at the queue's head), else the library's previous. Neither ever plays: a load is paused, Play
//   is the operator's. Chapters are the timeline's and the stage's menus. Close (the head's) unloads the media and
//   returns to the library. Rate scales the stroke speed shown and checked against the input limit.
// - The stage's input (ph-bw0o, the kit's): a mouse click toggles Play and a double-click asks fullscreen; a touch
//   tap shows or hides the controls and never plays; a touch double-tap on a side third skips SKIP_MS. The center
//   glyph is a button, Play or Pause, shown with the controls; the controls stay while paused (stage.keep).
// - Fullscreen is one mode (PR8): the shell's page fullscreen, the ask always bare; the bar's button, f and a
//   double-click on the stage ask it. On the phone class a turn to landscape with a video enters it and the turn
//   back leaves it (PR17).
// - The split bar (.fsp-split, between the stage and the timeline head, desktop only; its row is var(--tap) under a coarse
//   pointer, its hit box never past the 4 px gaps otherwise) sizes the wave card: drag, arrows
//   (8 px, Shift 1), double-click for the default; the stage keeps at least MIN_STAGE px (a grid track
//   minimum, so the card's min-height and the page scroll follow). The pref
//   split holds the px, 0 the composition's default. Hiding the library or the page's Settings never
//   shrinks the stage (page.js).
// - The fullscreen bar exists in media fullscreen only (PR9); its row is the player bar's own buttons, moved in on entry
//   and back on exit. The stack (the wave over the host's rail) never shares a place with it: nothing in fullscreen
//   moves when the controls show or hide. m mutes, and so does the bar's mute button (desktop; phones use their keys).
// - The top row keeps clear of the Borderless stop pair: the library column (full) starts below it, else
//   the source row pads by the shell's --stop-reserve.
// - Open video and Open script (PR3) sit on the empty stage and in the head (the Media menu on the handheld
//   card); either order attaches to what is loaded.
// - The library caret (full only) is a view switch kept in prefs libOpen, never a write.
// - The speed reading's floor is 10ch of its own font ('20000 mm/s'), never
//   its current text, so the switch does not move with the reading.
// - Motion: every transition rides the shell's duration tokens (--t-quick, --t-move, --ease-out), which are 0ms under html.still.
// - CSS: tokens only, never --bad or --estop (law 13); 40 px targets (law 12).
// - --warn is a mark, never text: on a light chassis it reads 1.8:1, and it is
//   locked (law 13). Warn text stays --tx beside a --warn bar.
// - The probe exists only while localStorage phosphor.funscript.probe is '1'.
// - The analyzer keeps the outer card rect: the video moves to an in-card thumbnail,
//   never picture-in-picture or element fullscreen (law 1: nothing may cover the strip).
// - The hover bar acts through the controller (toggle, seek): it never
//   calls the video's play() or pause() or sets currentTime. Volume and mute are the video's
//   own, stored as prefs audio (the bar's volume, m). Fullscreen is a page mount's only (opts.fullscreen),
//   asked by the cancelable 'phosphor-page-fullscreen' event and ended on 'phosphor-page-fullscreen-change' off.
// - 'Preview: not saved' stands in the slot while any client holds a trial (RFC-099),
//   outranked only by a refusal and the gate.
// - The status carries conditions only (ph-5u0g peeve 19): never what the card already shows (empty, motion
//   only, playing, positioning, buffering). On the page and on a Dash card it is the top strip's slot on every
//   class, never a row (peeve 19 extended).
// - The trace stays while paused and while scrubbing; Play clears it, as does a seek while playing (ph-f012).
// - A loop wrap's seek is not a stop: no hold, no clock reset, no trace reset. Every other
//   seek resets the loop's lap; one while playing restarts with the seek transition.
// - With a loop the clock runs in unrolled media time; everything shown is folded back.
// - Changing the loop while playing holds and re-anchors: the unrolled clock cannot jump.
// - Auto Scale (prefs interp scaleAuto): a new script starts at [0, 1]; the analyzer's planner measure
//   of the wire at scale 1 (ctl.fit, analyzer.js fit) sets the map when it lands.
// - A card outside glance frames its analyzer, shown or not: its twin render is the timeline's intent
//   curve and Auto's measure. Glance draws no curve. In media fullscreen it is not shown: behind the video its
//   rows never repaint (ph-9t5l.7).

import { parseFunscript, pairFiles, posAt, fmtTime, axisOf, peakSpeed, marksOf } from './funscript.js';
import { createMediaClock, frameSource, createLoop, loopSpec } from './clock.js';
import { createScheduler, applyT, strokeSpeed, TRANSIENT } from './scheduler.js';
import { createStash, normalizeBase } from './stash.js';
import { mountLibrary } from './library.js';
import { mountTimeline, CSS as TL_CSS, snap, xform, tx, heatStops } from './timeline.js';
import { mountAnalyzer, CSS as AN_CSS, COPY as AN_COPY } from './analyzer.js';
import { readPrefs, writePref } from './prefs.js';
import { wire, fitMap, mapOf } from './scale.js';
import { oscFiles, withAxes } from './axes.js';
import { createOsc, OSC_ROLE } from './osc.js';

import { mountQueue, toStored, fromStored, move, COPY as QCOPY } from './queue.js';

export const FULL_UP = 960;
export const HOVER_IDLE_MS = 2500;
export const GLANCE_UP = 264;
const PROBE_KEY = 'phosphor.funscript.probe';
const PROBE_RING = 5000;
const TRACE_MS = 8000;
export const RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const RESTART_MS = 3000;   // previous restarts the video past this, else goes to the one before
export const SKIP_MS = 10000;     // a touch double-tap on a side third
const PLAYED_MAX = 50;            // the videos previous can go back through
export const SPLIT_MIN = 64, MIN_STAGE = 120;
const WAVE_MIN = 32, WAVE_MAX = 0.35;   // the fullscreen wave's height: px, and a share of the video's height
const TOUCH_DOUBLE = 300;               // the grip's double-tap window, the kit's touch window
const STAGE_SLACK = 4;   // the portrait stage cap's margin for rounding
const AUTO_WAIT_MS = 10000;   // Autoplay waits this long for the next scene's script, then gives up
// The player column the one-row bar needs (eleven items at their floors). A desktop page narrower than that with the
// library open shuts the library for the session (the pref untouched); the caret reopens it, and then the bar wraps.
const BAR_ROW_MIN = 600, LIB_W = 320;
// Registry unit_ids: 0 mm, 1 mm_s.
const UNIT_MM = 0, UNIT_MM_S = 1;

export const COPY = Object.freeze({
  play: 'Play',
  pause: 'Pause',
  openVideo: 'Open video',
  openScript: 'Open script',
  media: 'Media',
  motionOnly: 'Motion only',
  noVideo: 'No video',
  library: 'Library',
  player: 'Player',
  settings: 'Settings',
  timeline: 'Timeline',
  preview: 'Motion preview',
  waveSize: 'Preview height',
  rail: 'Rail',
  motion: 'Motion',
  offset: 'Offset',
  offsetTip: 'Delay or advance motion; + later, - earlier',
  offsetUnit: 'ms',
  prev: 'Previous',
  next: 'Next',
  prevChapter: 'Previous chapter',
  nextChapter: 'Next chapter',
  lastChapter: 'no chapter after this',
  skip: '10 s',
  rate: 'Rate',
  graph: 'Graph (g)',
  close: 'Close',
  split: 'Resize',
  invert: 'Invert',
  volume: 'Volume',
  speed: 'Stroke speed',
  speedOver: 'Past the input speed limit',
  noScriptVideo: 'No script for this video',
  noScriptScene: 'No script for this scene',
  badFormat: 'Format not playable here',
  extra: 'Extra axes ignored: ',
  noOsc: 'This machine has no oscillator input',
  overLimit: 'Script past the input speed limit',
  more: 'more',
  meter: 'Stroke',
  playHeading: 'Playback',
  loop: 'Loop',
  loopTip: 'Loop the whole video',
  loopCount: 'Loop count',
  forever: 'forever',
  home: 'Pause home',
  homeTip: 'Move home once paused this long',
  homeAfter: 'After pause',
  homePoint: 'Home point',
  homeSpeed: 'Home speed',
  seekMs: 'Seek glide',
  seekTip: 'Glide to a seek target',
  jump: 'jump',
  playKey: 'Play (k)',
  pauseKey: 'Pause (k)',
  muteKey: 'Mute (m)',
  unmuteKey: 'Unmute (m)',
  seek: 'Seek',
  full: 'Fullscreen (f)',
  fullExit: 'Exit fullscreen (f)',
  fullMenu: 'Fullscreen',
  fullExitMenu: 'Exit fullscreen',
  seekHere: 'Seek here',
  setA: 'Set A here',
  setB: 'Set B here',
  clearLoop: 'Clear loop',
  noScript: 'no script',
  aFirst: 'set A first',
  noLoop: 'no loop',
  notReady: 'nothing to play',
  noOpen: 'Open in Stash: no browser here',
  auto: 'Auto latency',
  autoTip: 'Offset from the plan strip',

});

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Open video (PR3): video, the audio a webview plays (no audio/* wildcard: it offers MIDI), and .funscript to pair by base name.
const VIDEO_ACCEPT = 'video/*,audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/flac,audio/webm,'
  + '.mp3,.m4a,.aac,.ogg,.oga,.opus,.wav,.flac,.weba,.funscript';

// ---- pure helpers -----------------------------------------------------------

export function compositionOf(width) {
  return width >= FULL_UP ? 'full' : width >= GLANCE_UP ? 'handheld' : 'glance';
}

/** The page's class (PR1-PR4): buckets 1 and 2 are the phone, landscape when wider than tall; 3 and up the desktop. */
export function pageClass(bucket, w, h) {
  return bucket >= 3 ? 'desktop' : w > h ? 'landscape' : 'portrait';
}

// The offset's grid; its keys and drags are the kit's number box (DESIGN 10.5).
export const OFFSET_STEP = 5, OFFSET_MAX = 500;

/** Offset ms on the 5 ms grid inside -500..500. */
export function clampOffset(v) {
  return Number.isFinite(+v) ? clamp(Math.round(+v / 5) * 5, -500, 500) : 0;
}

/** A position as a share of the reported window; null unless all three are reported (law 9). */
export function windowShare(v, lo, hi) {
  v = Number(v); lo = Number(lo); hi = Number(hi);
  return Number.isFinite(v) && Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? clamp((v - lo) / (hi - lo), 0, 1) : null;
}

/** plan.current as a window share, or null. Never clamped: a plan below the window or past it reads below 0 or past 1 (ph-t2jn). */
export function planShareOf(f, v) {
  if (!f || v == null || !Number.isFinite(v = Number(v))) return null;
  return f.min != null && f.max > f.min ? (v - f.min) / (f.max - f.min) : v;
}

const isUnit = (f, id, text) => !!f && (f.unitId === id || f.unit === text);

/** {vmax, spanMm} for the speed meter and heat: each null unless its unit is mm/s, mm. */
export function ceilingOf(api, fields) {
  const lo = fields.lo && api.value(fields.lo), hi = fields.hi && api.value(fields.hi);
  const spanMm = isUnit(fields.lo, UNIT_MM, 'mm') && isUnit(fields.hi, UNIT_MM, 'mm') && Number(hi) > Number(lo)
    ? Number(hi) - Number(lo) : null;
  const v = fields.vmax ? Number(api.value(fields.vmax)) : NaN;
  return { vmax: isUnit(fields.vmax, UNIT_MM_S, 'mm/s') && v > 0 ? v : null, spanMm };
}

/** A LocalScene from picked files (pairFiles), or null without a video or audio file. */
export function localScene(files, createURL = (f) => URL.createObjectURL(f)) {
  const { video, script, extra } = pairFiles(files);
  if (!video) return null;
  return { key: 'file:' + video.name + ':' + video.size, title: video.name.replace(/\.[^.]+$/, ''),
    stream: createURL(video), script: script || null, extra: extra || [] };
}

/** 'Extra axes ignored: roll, twist' from the script's ignored axes and the extra files; '' when none. */
export function extraNote(script, extra = []) {
  const names = [...((script && script.ignored) || []), ...extra.map((f) => {
    const ax = axisOf(f.name);
    return ax && ax.axis !== 'L0' ? f.name.slice(ax.base.length + 1).replace(/\.funscript$/i, '') : f.name;
  })];
  const uniq = [...new Set(names)];
  return uniq.length ? COPY.extra + uniq.join(', ') : '';
}

// ---- the controller: no DOM, every boundary injected ------------------------

/**
 * deps: api; video (an HTMLMediaElement or a fake: play(), pause(), paused,
 * ended, seeking, currentTime, duration, playbackRate, src, poster,
 * addEventListener); clock (MediaClock); scheduler; submit (Seg[] ->
 * SegResult, the probe-wrapped api.submitSegments); now; probe(entry);
 * onChange(); revoke(url); loop (clock.js createLoop); osc (osc.js createOsc) or null.
 */
export function createControl({ api, video, clock, scheduler, submit, now = () => performance.now(),
  probe = () => {}, onChange = () => {}, revoke = (u) => URL.revokeObjectURL(u), loop = createLoop(), osc = null }) {
  const prefs = readPrefs(api);
  const state = { phase: 'empty', scene: null, script: null, shaped: null, T: { ...prefs.T }, motion: prefs.motion !== false,
    status: { text: '', tone: '', notes: [] }, view: prefs.view === 'library' ? 'library' : 'player', composition: 'full',
    ab: { a: null, b: null }, play: prefs.play };
  let fields = null;
  let why = '';          // a fatal refusal or media error; cleared by Play and by a load
  let info = [];         // load facts: no script, repairs, extra axes
  let transient = '';
  let buffering = false, sentSince = false, restart = false, pre = null, url = null, seq = 0, peak = 0, wired = null;
  let lastM = NaN;      // the previous frame's media time; NaN after a clock reset
  let interp = prefs.interp;
  let seekT = 0;        // the seek transition the next restart carries
  let homeAt = Infinity; // the pause home's due time
  let planAge = Infinity, planEl = NaN, latAt = -Infinity;
  let autoMap = [0, 1], autoFor = null;
  let hubSeen = '';     // update()'s key: the hub state the card shows
  const trace = [];
  let traceAt = NaN, traceLap = 0;   // the last traced sample's arrival, the loop lap it was traced in
  scheduler.setTransform(state.T);

  const gate = () => (state.motion && fields && fields.dur ? api.gate(fields.dur) || '' : '');
  const active = () => state.phase === 'playing' || state.phase === 'preroll';
  /** Unrolled loop time back to media time. */
  const fold = (u) => (loop.spec && loop.lap ? u - loop.lap * (loop.spec.b - loop.spec.a) : u);
  /** Never past durMs(): the hover readout and the seek keys read it. */
  const mediaNow = () => Math.min(durMs(), state.phase === 'playing' && clock.ready ? fold(clock.mediaAt(now())) : video.currentTime * 1000);
  const durMs = () => (Number.isFinite(video.duration) ? video.duration * 1000 : state.script ? state.script.durationMs : Infinity);
  /** A plan role's value in ms from its unit. */
  const msOf = (f) => { const v = Number(api.value(f)); return f.unit === 'us' ? v / 1000 : f.unit === 's' ? v * 1000 : v; };

  /** A-B points, else the whole video when the loop pref is on. A change while playing holds and re-anchors. */
  function setLoopSpec() {
    const { a, b } = state.ab, p = state.play;
    const d = durMs();
    const spec = b != null ? loopSpec(a, b, p.loopCount, d) : p.loop && Number.isFinite(d) ? loopSpec(0, d, p.loopCount, d) : null;
    const was = loop.spec;
    if (JSON.stringify(spec) === JSON.stringify(was)) return;
    if (state.phase === 'playing') hold();
    loop.set(spec);
    scheduler.setLoop(spec);
  }
  function applyPlay() {
    const p = state.play;
    scheduler.setHome(p.home ? { point: p.homePoint, speed: p.homeSpeed } : null);
    scheduler.setLatency({ auto: p.autoLatency });
    setLoopSpec();
    if (state.phase === 'playing' && clock.ready) restart = true;
  }
  const here = () => {
    if (!fields || !fields.pos || api.stale(fields.pos)) return null;
    return windowShare(api.value(fields.pos), fields.lo && api.value(fields.lo), fields.hi && api.value(fields.hi));
  };
  /** plan.current as a window share (the plan roles are window-relative), or null. */
  const planShare = () => {
    const f = api.field && api.field('plan.current');
    return f && !api.stale(f) ? planShareOf(f, api.value(f)) : null;
  };

  function hold() {
    if (sentSince && clock.ready) {
      probe({ k: 'mark', t: now(), name: 'hold' });
      scheduler.stop(clock);
    }
    sentSince = false;
    resetClock();
  }
  function resetClock() { clock.reset(); lastM = NaN; }
  /** Every stop: one hold when owed (never on a yield), the video paused in the same call. */
  function stop(phase, words = '', yieldRail = false) {
    if (yieldRail) sentSince = false;
    homeAt = phase === 'ready' && state.phase === 'playing' ? now() + state.play.homeAfterMs : Infinity;
    if (state.phase === 'playing') hold();
    if (loop.wrapping) loop.reset();
    pre = null;
    buffering = false;
    transient = '';
    why = words;
    state.phase = phase;
    probe({ k: 'mark', t: now(), name: 'stop' });
    video.pause();
    changed();
  }

  function canPlay() {
    return (state.phase === 'ready' || state.phase === 'held') && !!state.script && !gate();
  }
  function start() {
    state.phase = 'playing';
    pre = null;
    buffering = false;
    sentSince = false;
    resetClock();
    probe({ k: 'mark', t: now(), name: 'play' });
    const p = video.play();
    if (p && p.catch) p.catch((e) => { if (e && e.name !== 'AbortError' && state.phase === 'playing') stop('error', COPY.badFormat); });
    changed();
  }
  function prerollStep() {
    const seg = scheduler.preroll(video.currentTime * 1000, here());
    if (!seg) return start();
    const r = submit([seg]);
    if (r.ok && r.sent > 0) {
      pre.playAt = seg.atMs + seg.durationMs;
      transient = '';
    } else if (!r.ok && !TRANSIENT.has(r.reason)) stop('held', r.reason);
    else transient = r.reason || '';
  }
  function play() {
    if (!canPlay()) return;
    trace.length = 0;   // ph-f012: what was drawn stays through a pause and a scrub, and clears when playback starts
    homeAt = Infinity;
    why = '';
    transient = '';
    scheduler.setTransform(state.T);
    if (!state.motion) return start();
    state.phase = 'preroll';
    pre = { playAt: null };
    probe({ k: 'mark', t: now(), name: 'preroll' });
    prerollStep();
    changed();
  }

  function tick() {
    const g = gate();
    if (g && active()) stop('held', '', true);
    else if (state.phase === 'preroll') {
      if (pre.playAt == null) prerollStep();
      else {
        // The preroll bundle's NACK arrives later; an empty call surfaces it before the video starts.
        const r = submit([]);
        if (!r.ok && !TRANSIENT.has(r.reason)) stop('held', r.reason);
        else if (now() >= pre.playAt) start();
      }
    } else if (state.phase === 'playing' && state.motion && clock.ready && !buffering) {
      if (restart) { scheduler.restart(clock, seekT); restart = false; seekT = 0; }
      const r = scheduler.tick(clock);
      if (r.sent > 0) sentSince = true;
      if (r.fatal) stop('held', r.reason, true);
      else transient = r.ok ? '' : r.reason;
      observePlan();
    } else if (state.phase === 'ready' && now() >= homeAt) goHome();
    if (osc) osc.tick(state.script, state.phase === 'playing' && state.motion && clock.ready && !buffering && !video.seeking
      ? (w) => fold(clock.mediaAt(w - state.T.offsetMs)) : null);
    if (state.phase === 'playing' && !video.seeking && loop.due(video.currentTime * 1000)) {
      probe({ k: 'mark', t: now(), name: 'wrap', lap: loop.lap });
      video.currentTime = loop.wrap() / 1000;
    }
    // One trace point per telemetry sample, at its sample time (now less its age; hub-dated where the
    // machine stamps it, machine.svelte.js sampleTs): never a held copy per frame.
    const at = fields && fields.pos ? now() - api.age(fields.pos) : NaN;
    if (state.phase === 'playing' && clock.ready && Number.isFinite(at) && !(Math.abs(at - traceAt) < 1)) {
      traceAt = at;
      const m = fold(clock.mediaAt(at - state.T.offsetMs + scheduler.compMs));
      if (Number.isFinite(m)) {
        if (trace.length && traceLap !== loop.lap) trace.push({ m, at, u: null, p: null });   // a wrap: the lap starts its own line
        traceLap = loop.lap;
        trace.push({ m, at, u: windowShare(api.value(fields.pos), fields.lo && api.value(fields.lo), fields.hi && api.value(fields.hi)),
          stale: !!api.stale(fields.pos), p: planShare() });
      }
    }
    // Trimmed while playing only: paused or scrubbing, the drawn trace stays (ph-f012).
    const cur = state.phase === 'playing' ? mediaNow() : NaN;
    while (trace.length && trace[0].m < cur - TRACE_MS) trace.shift();
    // Never trim by media time alone: a loop wrap folds m back and the previous laps would stay.
    while (trace.length && trace[0].at < trace[trace.length - 1].at - TRACE_MS / clock.rate) trace.shift();
    if (trace.length && trace[trace.length - 1].m > cur + 1000) trace.length = 0;
    refresh();
  }

  /** One plan strip sample per new STATE (its age drops) to the scheduler's compensation. */
  function observePlan() {
    if (!fields || !fields.planEl || !fields.planDur) return;
    const age = api.age(fields.planEl), el = msOf(fields.planEl);
    if (age < planAge || el !== planEl) scheduler.observePlan(now() - age, el, msOf(fields.planDur));
    planAge = age; planEl = el;
    if (now() - latAt >= 500) { latAt = now(); probe({ k: 'lat', t: latAt, lag: scheduler.lagMs, comp: scheduler.compMs }); }
  }

  function onFrame(mediaMs, displayMs) {
    if (state.phase !== 'playing' || buffering || video.paused || video.seeking) return;
    mediaMs = loop.unroll(mediaMs);
    probe({ k: 'obs', m: mediaMs, d: displayMs });
    const prev = lastM;
    lastM = mediaMs;
    // Only a frame that advances past one seen since the reset carries the clock: after play()
    // or a seek the first frame often repeats for several vsyncs at one media time.
    if (!(mediaMs > prev)) return;
    if (!clock.ready) { clock.anchor(mediaMs, displayMs, video.playbackRate); restart = true; }
    else if (clock.observe(mediaMs, displayMs) === 'step') restart = true;
  }

  /** The pause home: one move, retried while the refusal is transient. */
  function goHome() {
    if (!state.play.home || !state.motion || !fields || gate()) { homeAt = Infinity; return; }
    const seg = scheduler.home(here());
    const r = seg ? submit([seg]) : { ok: true };
    if (r.ok || !TRANSIENT.has(r.reason)) homeAt = Infinity;
    if (seg && r.ok) probe({ k: 'mark', t: now(), name: 'home' });
  }

  function warm() {
    if (state.motion && state.script && fields && !gate()) submit([]);
  }

  /** The scheduler, the timeline and the Kinetic preview run wire() (one knot per action); shaped is the same Script. */
  function reshape() {
    const s = state.script;
    if (s !== autoFor) { autoFor = s; autoMap = [0, 1]; }
    const next = s ? wire(s, interp.scaleAuto ? { ...interp, map: autoMap } : interp) : null;
    if (next === state.shaped) return;
    state.shaped = wired = next;
    scheduler.load(wired);
    peak = next ? peakSpeed(next) : 0;
    if (state.phase === 'playing' && clock.ready) restart = true;
  }

  /** scene: Scene | LocalScene; script: Script | Promise<Script> | null; none: words when it has no script. */
  function load(scene, script, none, extra = []) {
    if (active()) stop('ready');
    homeAt = Infinity;
    if (url) revoke(url);
    url = String(scene.key).startsWith('file:') ? scene.stream : null;
    const my = ++seq;
    Object.assign(state, { scene, script: null, shaped: null, phase: 'ready', ab: { a: null, b: null } });
    scheduler.load(null);
    wired = null;
    loop.set(null);
    scheduler.setLoop(null);
    peak = 0;
    why = '';
    info = !script && none ? [none] : [];
    video.src = scene.stream;
    if (scene.screenshot) video.poster = scene.screenshot; else video.removeAttribute && video.removeAttribute('poster');
    if (script) attach(script, extra, my);
    changed();
  }

  /** A script for the loaded scene (Open script on a video, PR3): the media stays. */
  function attach(script, extra = [], my = ++seq) {
    if (active()) stop('ready');
    Promise.resolve(script).then((s) => {
      if (my !== seq) return;
      state.script = s;
      reshape();
      setLoopSpec();
      info = [...s.notes, extraNote(s, extra)].filter(Boolean);
      warm();
      changed();
    }, (e) => {
      if (my !== seq) return;
      why = (e && e.message) || String(e);
      changed();
    });
  }

  /** Close: the media and its script unloaded, the card back to its empty state. */
  function unload() {
    if (active()) stop('ready');
    homeAt = Infinity;
    if (url) revoke(url);
    url = null;
    seq++;
    Object.assign(state, { scene: null, script: null, shaped: null, phase: 'empty', ab: { a: null, b: null } });
    scheduler.load(null);
    wired = null;
    loop.set(null);
    scheduler.setLoop(null);
    peak = 0;
    why = '';
    info = [];
    if (video.removeAttribute) { video.removeAttribute('src'); video.removeAttribute('poster'); }
    if (video.load) video.load();
    changed();
  }

  function setMotion(on) {
    if (on === state.motion) return;
    homeAt = Infinity;
    if (state.phase === 'preroll' || (state.phase === 'playing' && on)) stop('ready');
    else if (state.phase === 'playing') hold();
    state.motion = on;
    writePref(api, 'motion', on);
    warm();
    changed();
  }
  function setT(partial) {
    const T = { ...state.T, ...partial };
    T.offsetMs = clampOffset(T.offsetMs);
    T.lo = clamp(+T.lo || 0, 0, 0.95);
    T.hi = clamp(+T.hi || 0, T.lo + 0.05, 1);
    T.invert = !!T.invert;
    state.T = T;
    writePref(api, 'T', T);
    scheduler.setTransform(T);
    reshape();
    if (state.phase === 'playing' && clock.ready) restart = true;
    changed();
  }
  function setView(v) { state.view = v; writePref(api, 'view', v); changed(); }
  /** The play prefs (prefs.js 'play'), stored and in force. */
  function setPlay(p) {
    writePref(api, 'play', { ...state.play, ...p });
    state.play = readPrefs(api).play;
    applyPlay();
    changed();
  }
  /** A and B set directly (the timeline's menu), null clears either; B before A swaps them. */
  function setAB(a, b) {
    state.ab = a != null && b != null && b < a ? { a: b, b: a } : { a, b };
    setLoopSpec();
    if (state.ab.b != null && !loop.spec) state.ab = { a: null, b: null };
    changed();
  }
  /** One A-B press: sets A at the playhead, then B (the loop starts), then clears. */
  function markAB() {
    const m = mediaNow(), { a, b } = state.ab;
    state.ab = a == null ? { a: m, b: null } : b == null && m > a ? { a, b: m } : { a: null, b: null };
    setLoopSpec();
    if (state.ab.b != null && !loop.spec) state.ab = { a: null, b: null };
    changed();
  }
  function seek(ms) {
    if (!Number.isFinite(ms)) return;
    probe({ k: 'mark', t: now(), name: 'seek' });
    video.currentTime = Math.max(0, ms) / 1000;
  }

  function status() {
    const g = gate();
    if (why) return { text: why, tone: 'warn' };
    if (g && state.scene) return { text: g, tone: 'warn' };
    if (api.trialPending) return { text: AN_COPY.trial, tone: 'intent' };
    if (transient) return { text: transient, tone: '' };
    const ceil = fields ? ceilingOf(api, fields) : {};
    if (ceil.vmax && ceil.spanMm && peak * (state.T.hi - state.T.lo) * ceil.spanMm * (video.playbackRate || 1) > ceil.vmax) return { text: COPY.overLimit, tone: 'warn' };
    const n = notes();
    return { text: n.length ? n[0] + (n.length > 1 ? ' (+' + (n.length - 1) + ' ' + COPY.more + ')' : '') : '', tone: '' };
  }
  const notes = () => (osc && osc.absent ? [COPY.noOsc, ...info] : info);
  function refresh() { state.status = { ...status(), notes: notes() }; }
  function changed() { refresh(); onChange(); }

  const on = (ev, fn) => video.addEventListener(ev, fn);
  on('play', () => { if (state.phase !== 'playing') video.pause(); });
  on('pause', () => {
    if (state.phase === 'playing' && video.ended) { state.phase = 'ready'; sentSince = false; homeAt = now() + state.play.homeAfterMs; changed(); }
    else if (active()) stop('ready');
  });
  on('ended', () => { if (state.phase === 'playing') { state.phase = 'ready'; sentSince = false; homeAt = now() + state.play.homeAfterMs; changed(); } });
  on('waiting', () => { if (state.phase === 'playing' && !loop.wrapping) { hold(); buffering = true; changed(); } });
  on('playing', () => { if (state.phase === 'playing' && !loop.wrapping) { buffering = false; resetClock(); changed(); } });
  on('seeking', () => {
    if (loop.wrapping) return;
    if (state.phase === 'playing') { hold(); seekT = state.play.seekMs; trace.length = 0; }
    const was = loop.spec;
    scheduler.setLoop(loop.seeked(video.currentTime * 1000));
    if (was && !loop.spec) { state.ab = { a: null, b: null }; changed(); }
  });
  on('durationchange', () => setLoopSpec());
  on('ratechange', () => { if (state.phase === 'playing') hold(); });
  on('error', () => { if (state.scene) stop('error', COPY.badFormat); });
  applyPlay();

  return {
    state, trace, play, tick, onFrame, load, attach, unload, setMotion, setT, setView, seek, mediaNow, here, setPlay, markAB, setAB,
    get wire() { return wired; },
    /** The map in force, [lower, upper] (scale.js mapOf): Auto's fit or the operator's gain. */
    get scale() { return interp.scaleAuto ? autoMap : mapOf(interp); },
    /** Under Auto, the Script the analyzer measures (the wire at scale 1: the script itself); else null. */
    get fit() { return interp.scaleAuto ? state.script : null; },
    /** The analyzer's measure of fit: e the planner's [min, max] (analyzer.js wideExtent); null keeps the map. */
    fitKinetic(sc, e) {
      if (!interp.scaleAuto || !sc || sc !== state.script || e == null) return;
      const m = fitMap(e);
      if (m[0] !== autoMap[0] || m[1] !== autoMap[1]) { autoMap = m; reshape(); changed(); }
    },
    pause: () => { if (active()) stop('ready'); },
    toggle: () => (active() ? stop('ready') : play()),
    halt: () => { if (active()) stop('held'); },
    canPlay,
    /** A gate stands (a latch, another source's rail): Autoplay reads it. */
    gated: () => !!gate(),
    /** Ms until tick() has work: 0 while prerolling or playing, the pause home's wait, else Infinity. */
    wakeIn: () => (active() ? 0 : state.phase === 'ready' && state.play.home ? Math.max(0, homeAt - now()) : Infinity),
    setFields(f) { fields = f; reshape(); warm(); changed(); },
    setInterp(v) { interp = v; reshape(); changed(); },
    // Every telemetry sample lands here: the card re-renders only when what it shows from the hub moved (the gate, a
    // trial, the speed ceiling, the oscillator role), never per sample (ph-bw0o); position drawing is the frame's.
    update() {
      const g = gate(), c = fields ? ceilingOf(api, fields) : {};
      const k = g + '|' + !!api.trialPending + '|' + c.vmax + '|' + c.spanMm + '|' + !!(osc && osc.absent);
      const moved = k !== hubSeen;
      hubSeen = k;
      if (g && active()) stop('held', '', true);
      else if (moved) changed();
    },
    dispose() {
      if (active()) stop('held');
      if (url) revoke(url);
      url = null;
    },
  };
}

// ---- the card ---------------------------------------------------------------

// The stage row is the only flexible row and may shrink to 0, so the fixed rows always fit the card.
// Its 16:9 spacer, capped at 240 px, gives it height where the card has none of its own (a category page).
export const CSS = `
.fsp { position: relative; height: 100%; min-height: 0; display: grid; gap: var(--sp-2); --fsp-detail: 96px; --fsp-src: 30px; --fsp-bar: 30px; --fsp-sp: var(--sp-2);
  --fsp-stage-min: 120px; --fsp-detail-min: 64px; --fsp-trh: var(--fsp-bar); --fsp-st: 0px;
  min-height: calc(var(--fsp-src) + var(--fsp-sp) + var(--fsp-bar) + var(--fsp-trh) + var(--fsp-detail-min) + var(--fsp-st) + 6 * var(--sp-2) + var(--fsp-stage-min) + var(--fsp-pad, 0px));
  grid-template-columns: minmax(0, 1fr) 320px;
  grid-template-rows: calc(var(--fsp-src) + var(--fsp-top, 0px)) minmax(var(--fsp-stage-min), 1fr) var(--fsp-trh) var(--fsp-sp) var(--fsp-bar) minmax(var(--fsp-detail-min), var(--fsp-detail)) var(--fsp-st);
  grid-template-areas: "src lib" "stage lib" "tr lib" "sp lib" "tlh lib" "tl lib" "st lib"; }
/* The desktop (the full card) draws the bar under the stage (review 2026-10-08); phones keep it at the bottom. */
.fsp[data-comp=full][data-cls=landscape]:not([data-an]) {
  grid-template-rows: calc(var(--fsp-src) + var(--fsp-top, 0px)) minmax(var(--fsp-stage-min), 1fr) var(--fsp-sp) var(--fsp-bar) minmax(var(--fsp-detail-min), var(--fsp-detail)) var(--fsp-trh) var(--fsp-st);
  grid-template-areas: "src lib" "stage lib" "sp lib" "tlh lib" "tl lib" "tr lib" "st lib"; }
@media (pointer: coarse) { .fsp { --fsp-src: var(--tap); --fsp-bar: var(--tap); --fsp-sp: var(--tap); } }
/* PR5: one player bar; on phones and the handheld card its scrub row over its button row (data-rows2). */
.fsp[data-rows2] { --fsp-trh: calc(var(--fsp-bar) * 2 + var(--sp-2)); }
/* PR7: the timeline band collapses to its head (pref tlOpen); the stage row takes the room. */
.fsp[data-tlshut] { --fsp-detail: 0px; --fsp-detail-min: 0px; }
.fsp[data-tlshut] :is(.fsp-tlbox, .fsp-split) { display: none; }
.fsp[data-comp=full][data-libshut]:not([data-an]) { grid-template-columns: minmax(0, 1fr); grid-template-areas: "src" "stage" "tr" "sp" "tlh" "tl" "st"; }
.fsp[data-comp=full][data-cls=landscape][data-libshut]:not([data-an]) { grid-template-areas: "src" "stage" "sp" "tlh" "tl" "tr" "st"; }
.fsp[data-comp=full][data-libshut] .fsp-libbox { display: none; }
.fsp[data-comp=handheld] { grid-template-columns: minmax(0, 1fr);
  grid-template-rows: var(--tap) minmax(var(--fsp-stage-min), 1fr) var(--fsp-sp) var(--fsp-bar) minmax(var(--fsp-detail-min), var(--fsp-detail)) var(--fsp-trh) var(--fsp-st);
  min-height: calc(var(--tap) + var(--fsp-sp) + var(--fsp-bar) + var(--fsp-trh) + var(--fsp-detail-min) + var(--fsp-st) + 6 * var(--sp-2) + var(--fsp-stage-min) + var(--fsp-pad, 0px));
  grid-template-areas: "src" "stage" "sp" "tlh" "tl" "tr" "st"; }
.fsp[data-comp=glance] { min-height: 0; --fsp-bar: var(--tap); grid-template-columns: minmax(0, 1fr); grid-template-rows: 20px 24px var(--tap);
  grid-template-areas: "src" "meter" "tr"; }
.fsp [hidden] { display: none !important; }
:where(.fsp button, .fsp input) { font: inherit; }
.fsp[data-comp=full]:not([data-libshut]) .fsp-libbox { box-sizing: border-box; padding-top: max(0px, calc(var(--stop-reserve-h, 0px) - var(--caret-h, 0px) + var(--sp-2))); }
.fsp:is([data-comp=handheld], [data-comp=glance], [data-libshut]) .fsp-src { padding-right: var(--stop-reserve, 0px); }
/* The page's shell cards (PR1): the Player card is a frame behind its column, its rows inset by the card padding;
   the library column is the Library card. Inside a dash card there is no frame: the dash card is the card. */
.fsp[data-page] { --fsp-pad: calc(var(--fsp-top, var(--sp-3)) + var(--sp-3)); column-gap: var(--gap); }
/* The full card's head row starts where the Library and Settings cards' head rows do (their border and --sp-3
   padding), all three heads on one baseline; the first track carries the inset, so the row keeps its whole --fsp-src. */
.fsp[data-page][data-comp=full] { --fsp-top: calc(var(--sp-3) + 1px); }
.fsp-pframe { grid-area: 1 / 1 / -1 / 2; }
.fsp[data-an] .fsp-pframe { grid-column: 1 / -1; }
.fsp[data-page] > :is(.fsp-src, .fsp-stage, .fsp-split, .fsp-tlh, .fsp-tr, .fsp-tlbox, .fsp-anbox) { margin-inline: var(--sp-4); }
.fsp[data-page][data-comp=handheld]:not([data-media]) > .fsp-libbox { margin-inline: var(--sp-4); }
.fsp[data-page] > .fsp-src { margin-top: var(--fsp-top, var(--sp-3)); }
.fsp[data-page][data-comp=full]:not([data-libshut], [data-an]) .fsp-libbox { display: flex; flex-direction: column;
  background: var(--bg-card); border: 1px solid var(--line-1); border-radius: var(--radius);
  padding: max(var(--sp-3), calc(var(--stop-reserve-h, 0px) - var(--caret-h, 0px) + var(--sp-2))) var(--sp-4) var(--sp-3); }
.fsp[data-page][data-comp=full] .fsp-libv { flex: 1 1 auto; min-height: 0; }
/* Heads are the card title's voice (style.css .dash-title, its index); this places them. */
.fsp-libh { flex: none; display: flex; align-items: center; gap: var(--sp-2); min-width: 0; --ui-btn-h: var(--fsp-src); }
/* The column is a shaded scroller: no gap, which would follow each shade (style.css [data-shade]); the head spaces itself. */
.fsp:is([data-page][data-comp=full], [data-media][data-libdrawer]) .fsp-libh { margin-bottom: var(--sp-3); }
.fsp-libseg > button { min-height: var(--ui-btn-h); }
.fsp-libh > .fsp-libseg { margin-left: auto; }
.fsp-libh > .fsp-h { display: none; }
.fsp[data-page][data-comp=full] .fsp-libh > .fsp-h { display: block; }
.fsp-h { flex: none; margin: 0; }
/* A narrow head shortens the media name, then its heading, before a control leaves the card (ph-5u0g.15). */
.fsp-src > .fsp-h { flex: 0 0.001 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The kit's buttons take each row's height. */
.fsp-src { --ui-btn-h: var(--fsp-src); }
.fsp-tr, .fsp-tlh { --ui-btn-h: var(--fsp-bar); }
.fsp-src > .og-btn { flex: none; }
.fsp-src > :is(.fsp-openv, .fsp-opens, .fsp-close), .fsp-media { display: none; }
.fsp[data-comp=full] .fsp-src > :is(.fsp-openv, .fsp-opens, .fsp-close), .fsp[data-comp=handheld] .fsp-media { display: inline-flex; }
.fsp-src { grid-area: src; display: flex; align-items: center; gap: var(--sp-2); min-width: 0; }
.fsp-libcaret { display: none; }
.fsp[data-comp=full]:not([data-an]) .fsp-libcaret { display: inline-flex; }
.fsp-libcaret .ui-icon { transition: transform var(--t-move) var(--ease-out); }
.fsp[data-libshut] .fsp-libcaret .ui-icon { transform: rotate(180deg); }
.fsp-title { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--tx-mut); font-size: .85rem; }
.fsp[data-page] .fsp-title { margin-left: auto; text-align: right; }
.fsp-tabs { display: none; flex: none; }
.fsp[data-comp=handheld] .fsp-tabs { display: flex; }
.fsp[data-comp=glance] .fsp-title { font-size: .75rem; line-height: 20px; }
/* The stage is the kit's; the card's grid sizes it, so the kit's own aspect sizing stands down. */
.fsp-stage { grid-area: stage; position: relative; min-height: 0; overflow: hidden; aspect-ratio: auto; max-height: none; }
.fsp-stage::before { content: ''; display: block; aspect-ratio: 16 / 9; max-height: 240px; }
.fsp-vbox:has(> .fsp-empty:not([hidden])) { border: 1px dashed var(--line-3); }
.fsp-stage .ui-stage-overlay { container-type: inline-size; }
/* Phone portrait (ph-bw0o, FUNSCRIPT.md PP1): the stage is the video's own box across the column at its aspect, 16:9
   while empty, in motion only and until the metadata lands, so a load moves nothing but a non-16:9 picture settling
   once; a tall one stands narrower and centered, at most --fsp-stage-cap high (stageCap). The timeline and the bar
   follow right under it, the Player card ends under the bar and the room left over sits below the card (an eighth
   track). The library and queue views take the whole column under the head, the card around them. */
/* The split bar is the desktop's (PR7). */
.fsp:is([data-cls=portrait], [data-cls=landscape]) { --fsp-sp: 0px; }
.fsp:is([data-cls=portrait], [data-cls=landscape]) .fsp-split { display: none; }
.fsp[data-cls=portrait]:not([data-an]) .fsp-stage::before { display: none; }
.fsp[data-cls=portrait]:not([data-an], [data-media], [data-comp=glance]) {
  grid-template-rows: var(--tap) max-content var(--fsp-sp) var(--fsp-bar) minmax(var(--fsp-detail-min), var(--fsp-detail)) var(--fsp-trh) var(--fsp-st) 1fr; }
.fsp[data-cls=portrait]:not([data-an], [data-media], [data-comp=glance]) .fsp-libbox { grid-area: 2 / 1 / -1 / 2; }
.fsp[data-cls=portrait][data-view=player]:not([data-an], [data-media], [data-comp=glance]) .fsp-pframe { grid-row: 1 / 8; }
.fsp[data-cls=portrait]:not([data-an], [data-media], [data-comp=glance]) .fsp-stage { justify-self: center; height: auto;
  width: min(100% - 2 * var(--sp-4), calc(var(--fsp-stage-cap, 60dvh) * var(--ui-ar, 16 / 9))); aspect-ratio: var(--ui-ar, 16 / 9); }
.fsp[data-an] .fsp-empty > * { display: none; }
.fsp-mo { position: absolute; inset: 0; display: grid; grid-template: "k b" auto "m m" 24px / minmax(0, 1fr) auto; align-content: center; align-items: center;
  gap: var(--sp-3); padding: var(--sp-3) var(--sp-4); }
.fsp-mo-k { grid-area: k; font-size: .8rem; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--tx-val); }
.fsp-mo .fsp-meter { grid-area: m; display: block; height: 24px; box-shadow: inset 0 0 0 1px var(--line-2); }
.fsp[data-an] .fsp-mo > :not(.fsp-meter) { display: none; }
.fsp-tlbox { grid-area: tl; min-width: 0; }
.fsp-split { grid-area: sp; }
.fsp[data-an] .fsp-split, .fsp[data-comp=glance] .fsp-split { display: none; }
.fsp-libbox { grid-area: lib; min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; }
.fsp[data-comp=full] .fsp-libv { min-height: 400px; }
.fsp[data-comp=handheld] .fsp-libbox { grid-area: 2 / 1 / 7 / 2; }
.fsp[data-comp=handheld]:is([data-view=library], [data-view=queue]) :is(.fsp-stage, .fsp-split, .fsp-tlh, .fsp-tlbox, .fsp-tr) { visibility: hidden; }
.fsp-libbox[data-lv=queue] > .fsp-libv, .fsp-libbox:not([data-lv=queue]) > .fsp-qbox { display: none; }
.fsp-qbox { flex: 1 1 auto; min-height: 0; }
.fsp-libbox { display: flex; flex-direction: column; }
.fsp-libbox > .fsp-libv { flex: 1 1 auto; min-height: 0; }
.fsp-libseg { flex: none; }
.fsp[data-comp=handheld]:not([data-media]) .fsp-libh { display: none; }
.fsp[data-comp=handheld][data-view=player] .fsp-libbox { visibility: hidden; }
.fsp[data-comp=glance] .fsp-libbox, .fsp[data-comp=glance] .fsp-tlbox { display: none; }
.fsp[data-comp=glance] .fsp-stage { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
/* Glance keeps the video playing in its clipped stage (frames feed the clock); none of the stage's controls is a target. */
.fsp[data-comp=glance] .fsp-stage :is(.ui-stage-empty, .ui-stage-center, .ui-stage-caption, .ui-stage-overlay, .fsp-mo) { visibility: hidden; }
.fsp-meter { grid-area: meter; position: relative; display: none; background: var(--screen); border-radius: var(--r-s); }
.fsp[data-comp=glance] .fsp-meter { display: block; }
.fsp-tick { position: absolute; top: 2px; bottom: 2px; left: 0; width: 3px; will-change: transform; }
.fsp-tick.int { background: var(--intent); }
.fsp-tick.real { background: var(--reality); }
.fsp-tick.stale { opacity: .4; }
/* The status is the top strip's slot on the page and on a Dash card (ph-5u0g peeve 19): no row. The st track is
   only the page card's bottom inset, the trailing gap plus it making --sp-3 like the top; 0 on a Dash card. */
.fsp-slot { display: none; }
.fsp[data-page] { --fsp-st: calc(var(--sp-3) - var(--sp-2)); }
.fsp-tr { grid-area: tr; display: flex; align-items: center; gap: var(--sp-2); min-width: 0; container-type: inline-size; }
@container (max-width: 22em) { .fsp-tr .fsp-vol { display: none; } }
.fsp-tr > * { flex: none; min-width: 0; }
/* No block padding: a text button keeps the bar's height at every Look (1.4 included). */
.fsp-tr > .og-btn { min-height: var(--fsp-bar); padding-block: 0; }
.fsp-tr > .fsp-ov { flex: 1 1 60px; }
.fsp-tr .fsp-rate { min-width: 5ch; padding-inline: var(--sp-2); font: .75rem var(--mono); }
.fsp-el, .fsp-rem { font: .75rem var(--mono); color: var(--tx-val); white-space: nowrap; overflow: hidden; }
.fsp-vol { flex: 0 1 96px; min-width: 48px; height: var(--fsp-bar); display: grid; align-items: center; }
.fsp-brk { display: none; }
.fsp[data-rows2] .fsp-tr { flex-wrap: wrap; align-content: space-between; row-gap: var(--sp-2); }
.fsp[data-rows2] .fsp-tr > :is(.fsp-el, .fsp-ov, .fsp-rem, .fsp-brk) { order: -1; }
.fsp[data-rows2] .fsp-brk { display: block; flex: 0 0 100%; height: 0; }
.fsp[data-rows2] .fsp-tr > .og-btn { flex: 1 1 auto; width: auto; min-width: 30px; }
@media (pointer: coarse) { .fsp[data-rows2] .fsp-tr > .og-btn { min-width: 40px; } }
.fsp-tr > .fsp-motion { min-width: max-content; }
/* Phones: volume is the hardware keys' (and Settings', ph-1qs5.5). */
.fsp:is([data-cls=portrait], [data-cls=landscape]) :is(.fsp-vol, .fsp-mute) { display: none; }
.fsp[data-comp=glance] .fsp-tr > :not(.fsp-play, .fsp-time) { display: none; }
.fsp[data-comp=glance] .fsp-time { flex: 1 1 auto; }
/* PR7: the timeline band's head: caret and TIMELINE, zoom and its span (the full card), A-B, Offset, Invert, Graph. */
.fsp-tlh { grid-area: tlh; display: flex; align-items: center; gap: var(--sp-2); min-width: 0; container-type: inline-size; }
/* A narrow head drops words before controls: the unit, then TIMELINE (the caret stays). */
@container (max-width: 20em) { .fsp-tlh .fsp-off .unit { display: none; } }
@container (max-width: 18.5em) { .fsp-tlcaret > span { display: none; } }
/* The tint slider gives up its value (the tooltip carries it), a third of its length and the Offset unit before the head overflows. */
@container (max-width: 44em) { .fsp-tlh .fsp-off .unit, .fsp-tlh .fsp-tint .ui-chip { display: none; } .fsp-tlh .fsp-tintsl { width: 2.25rem; } }
.fsp-tlh > * { flex: none; }
.fsp-tlh > .og-btn { min-height: var(--fsp-bar); padding-block: 0; }
.fsp-tlgap { flex: 1 1 0; }
.fsp-tlh > .fsp-tlcaret { flex: none; min-height: var(--fsp-bar); padding: 0 var(--sp-2) 0 0; }
.fsp:is([data-comp=handheld], [data-cls=portrait], [data-cls=landscape]) .fsp-tlh :is(.fsp-zoom, .fsp-spd, .fsp-tint) { display: none; }
.fsp[data-comp=glance] :is(.fsp-tlh, .fsp-tlbox) { display: none; }
.fsp[data-comp=glance] .fsp-speed { display: none; }
.fsp[data-comp=glance] .fsp-time { font-size: .7rem; }
.fsp-off { display: flex; align-items: center; gap: var(--sp-2); min-height: var(--fsp-bar); }
.fsp-offk { min-height: var(--fsp-bar); }
.fsp[data-rows2] :is(.fsp-offk, .fsp-zoom output) { display: none; }
.fsp-off input.og-num { min-height: var(--fsp-bar); padding-block: 0; }
.fsp[data-comp=handheld] .fsp-off input.og-num { width: 6ch; }
.fsp-speed { position: absolute; left: calc(var(--tap) * 2 + 4px); bottom: 3px; z-index: 1; height: 18px; min-width: 10ch; font: .75rem var(--mono); display: grid; align-items: center;
  pointer-events: none; }
.fsp-speed i { position: absolute; left: 0; bottom: 0; width: 100%; height: 3px; background: var(--intent); transform: scaleX(0); transform-origin: 0 0; will-change: transform; }
.fsp-speed[data-over] i { background: var(--warn); }
.fsp-speed u, .fsp-speed small { display: none; }
.fsp-speed[data-leg] { height: auto; min-width: 16ch; padding: 1px var(--sp-1); row-gap: 1px; border-radius: var(--r-s);
  background: color-mix(in srgb, var(--screen) 78%, transparent); }
.fsp-speed[data-leg] i { display: none; }
.fsp-speed[data-leg] u { display: block; height: 6px; border-radius: 1px; background: linear-gradient(in oklab to right,
  var(--spd-0), var(--spd-1), var(--spd-2), var(--spd-3), var(--spd-4), var(--spd-5), var(--spd-6), var(--spd-7), var(--spd-8)); }
.fsp-speed[data-leg] small { display: flex; justify-content: space-between; font: .62rem/1 var(--mono); color: var(--tx-mut); }
.fsp-speed span { color: var(--tx-mut); white-space: nowrap; overflow: hidden; }
.fsp-speed[data-over] span { color: var(--tx); }
.fsp-anbox { grid-area: an; min-width: 0; min-height: 0; display: none; }
.fsp[data-an]:not([data-comp=glance]) .fsp-anbox { display: block; contain: size; }
.fsp[data-an]:not([data-comp=glance]) .fsp-libbox { display: none; }
.fsp[data-an]:not([data-comp=glance]) .fsp-tlbox { position: relative; min-height: 0; }
.fsp[data-an]:not([data-comp=glance]) .fsp-tlbox::before { content: ''; display: block; aspect-ratio: 16 / 9; max-height: 240px; margin-bottom: calc(var(--fsp-detail) + var(--sp-4)); }
.fsp[data-an]:not([data-comp=glance]) .fsp-tl { position: absolute; inset: 0; }
.fsp[data-an]:not([data-comp=glance]) .fsp-dt { height: auto; flex: 1 1 0; min-height: 0; }
.fsp[data-an][data-comp=full] { grid-template-columns: minmax(0, 1fr) clamp(320px, 40%, 560px);
  grid-template-rows: calc(var(--fsp-src) + var(--fsp-top, 0px)) var(--fsp-bar) calc(180px - var(--fsp-src) - var(--fsp-top, 0px) - var(--fsp-bar) - 2 * var(--sp-2)) minmax(0, 1fr) var(--fsp-trh) var(--fsp-st);
  grid-template-areas: "src stage" "tlh stage" "tl stage" "tl an" "tr tr" "st st"; }
.fsp[data-an][data-comp=full] .fsa-row { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 9ch; }
.fsp[data-page][data-an][data-comp=full] { grid-template-columns: minmax(0, 1fr) calc(clamp(320px, 40%, 560px) + 2 * var(--sp-4)); }
.fsp[data-media] > .fsp-stage { margin: 0; }
.fsp[data-media] { min-height: 0 !important; }
.fsp[data-page][data-an][data-comp=full] > .fsp-stage { margin-top: var(--fsp-top); }
.fsp[data-media] .fsp-vbox { border: 0; border-radius: 0; }
.fsp[data-an][data-comp=handheld] { --fsp-an: 55%; grid-template-rows: var(--tap) var(--fsp-bar) minmax(0, 1fr) var(--fsp-trh) var(--fsp-st);
  grid-template-areas: "src" "tlh" "tl" "tr" "st"; }
.fsp[data-an][data-comp=handheld] .fsp-tlbox::before { margin-bottom: calc(var(--fsp-detail) + var(--sp-4)); }
.fsp[data-an][data-comp=handheld] .fsp-tl { bottom: calc(var(--fsp-an) + 4px); }
.fsp[data-an][data-comp=handheld] .fsp-anbox { grid-area: tl; align-self: end; height: var(--fsp-an); }
.fsp[data-an][data-comp=handheld] .fsp-stage { grid-area: src; justify-self: end; width: calc(var(--tap) * 16 / 9); height: var(--tap); }
.fsp[data-an][data-comp=handheld] .fsp-stage::before { display: none; }
.fsp[data-an][data-comp=handheld] .fsp-tabs { display: none; }
.fsp[data-an][data-comp=handheld] :is(.fsp-stage, .fsp-tlh, .fsp-tlbox, .fsp-tr) { visibility: visible; }
.fsp[data-an] .fsp-empty { font-size: .7rem; }
/* Fullscreen (the alt pass): three layers over the video, none of which ever moves another.
   - The bar is the kit's overlay: the heat seek over one row of buttons, in a fixed slot at the bottom edge (--fsp-slot),
     shown and hidden in place with the controls.
   - The stack (the wave over the host's rail) stands on that slot's top edge whether the bar shows or not: a 40 % ghost
     until hovered (a fine pointer) or while playing (a coarse one). Hovering it keeps the controls up, a tap on it is
     never the stage's (data-stage-surface), and the pointer shows over it.
   - The transport is centered on the video: the bar's middle on a fine pointer, mid-video (between the stop pair and the
     stack) on a coarse one. The stop pair is the host's and never part of any of it. */
.fsp[data-media] .ui-stage-box { --fsp-ib: max(var(--sp-2), var(--corner-inset), env(safe-area-inset-bottom, 0px));
  --fsp-btn: 32px; --fsp-seek: 16px; --fsp-slot: calc(var(--fsp-ib) + var(--fsp-seek) + var(--sp-1) + var(--fsp-btn)); }
@media (pointer: coarse) { .fsp[data-media] .ui-stage-box { --fsp-btn: var(--tap); --fsp-seek: var(--tap); } }
.fsp[data-media] .ui-stage[data-full] .ui-stage-overlay { padding: calc(var(--sp-5) * 2) max(var(--gap), var(--corner-inset)) var(--fsp-ib); cursor: default; }
/* The seek over the row; a coarse pointer on a wide screen has the transport mid-video, so the seek takes the row's middle
   and the bar is one row there. */
.fsp-hb { display: grid; grid-template: "seek seek seek" var(--fsp-seek) "l c r" var(--fsp-btn) / minmax(0, 1fr) auto minmax(0, 1fr);
  column-gap: var(--sp-2); row-gap: var(--sp-1); align-items: center; --ui-btn-h: var(--fsp-btn); container: fsp-hb / inline-size; }
@media (pointer: coarse) and (min-width: 600px) {
  .fsp[data-media] .ui-stage-box { --fsp-slot: calc(var(--fsp-ib) + var(--fsp-btn)); }
  .fsp-hb { grid-template: "l seek r" var(--fsp-btn) / auto minmax(0, 1fr) auto; }
  .fsp-hb-c { display: none !important; }
}
.fsp-hb-row { display: contents; }
.fsp-hb-seek { grid-area: seek; } .fsp-hb-l { grid-area: l; } .fsp-hb-c { grid-area: c; } .fsp-hb-r { grid-area: r; }
.fsp-hb-l, .fsp-hb-r, .fsp-hb-c { display: flex; align-items: center; gap: var(--sp-1); min-width: 0; }
.fsp-hb-r { justify-content: flex-end; }
.fsp-hb-row .og-btn { flex: none; min-height: var(--fsp-btn); padding-block: 0; }
.fsp-hb-row .fsp-vol { flex: 0 1 96px; min-width: 48px; height: var(--fsp-btn); }
.fsp-hb-row .fsp-motion { min-width: max-content; }
.fsp-hb-c > .fsp-play { min-width: calc(var(--fsp-btn) + var(--sp-3)); }
.fsp-hb-time { flex: none; font: .78rem var(--mono); color: var(--tx); white-space: nowrap; }
.fsp-hb-c > .fsp-hb-time:first-child { text-align: right; }
/* A narrow bar drops the volume (m and the hardware keys stay). */
@container fsp-hb (max-width: 34rem) { .fsp-hb-row .fsp-vol { display: none; } }
/* The seek is the script's heat (where it exists): the past dimmed, the playhead a knob; no hover tip, the bar reads the time. */
.fsp-hb-seek { margin: 0; }
.fsp-hb-seek[data-heat] .ui-scrub-track { height: 6px; border-radius: 3px; }
.fsp-hb-seek[data-heat]:is(:hover, [data-drag]) .ui-scrub-track { height: 10px; }
.fsp-hb-seek[data-heat] .ui-scrub-buf { display: none; }
.fsp-hb-seek[data-heat] .ui-scrub-played { background: color-mix(in srgb, var(--bg) 60%, transparent); }
.fsp-hb-seek .ui-scrub-tip { display: none !important; }
.fsp-hb-seek .ui-scrub-played::after { transform: none; background: var(--tx-hi); box-shadow: 0 0 0 2px var(--bg); }
/* The stack: its bottom edge is the bar slot's top (the anchor the host's rail stands on); the well under the wave is
   the rail's place, so the wave clears it. */
.fsp-stack { position: absolute; left: 0; right: 0; bottom: calc(var(--fsp-slot) + var(--sp-2)); z-index: 2; display: grid; gap: var(--sp-1);
  padding: 0 max(var(--gap), var(--corner-inset)); --fsp-detail: 48px; cursor: default; opacity: .4;
  transition: opacity var(--t-move) var(--ease-out); }
@media (max-height: 480px) { .fsp-stack { --fsp-detail: 36px; } }
.fsp:not([data-media]) .fsp-stack, .fsp-stack[hidden] { display: none; }
.fsp-well { height: 0; }
html[data-quick-rail-open] .fsp-well { height: max(0px, calc(var(--quick-rail-lift, 0px) - var(--fsp-slot) - var(--sp-2))); }
.fsp-anchor { position: absolute; left: 0; right: 0; bottom: 0; height: 0; pointer-events: none; }
/* Hover wakes it only where hover is real: a tap leaves :hover stuck on a phone. */
.fsp-stack:is(:focus-within, :has([data-drag])), html:has(.hero-inner.quick.stacked:focus-within) .fsp-stack { opacity: 1; }
@media (hover: hover) { .fsp-stack:hover, html:has(.hero-inner.quick.stacked:hover) .fsp-stack { opacity: 1; } }
@media (pointer: coarse) { .fsp-stack:not([data-passive]) { opacity: 1; } }
.fsp-stack[data-awake] { opacity: 1; }
/* Playing, the wave is a display but for its scrub: the range pills go (and take no input). */
.fsp-stack[data-passive] .fsp-rh { visibility: hidden; }
/* The wave's height grip on its top edge (pref fsWave): the stack's bottom stays, so it grows up. 16 px under a mouse,
   the touch floor under a finger; its pill shows with the hovered stack (a mouse), always under a finger. */
.fsp-grip { position: absolute; left: 50%; top: -8px; width: min(160px, 40%); height: 16px; translate: -50% 0; z-index: 1;
  cursor: ns-resize; touch-action: none; outline: none; }
@media (pointer: coarse) { .fsp-grip { top: calc(var(--tap) / -2); height: var(--tap); } }
.fsp:not([data-fswave]) .fsp-grip { display: none; }
.fsp-grip::after { content: ''; position: absolute; left: 50%; top: 50%; width: 40px; height: 4px; translate: -50% -50%; border-radius: 2px;
  background: var(--tx-mut); opacity: 0; transition: opacity var(--t-quick) var(--ease-out); }
.fsp-grip:is([data-drag], :focus-visible)::after { opacity: 1; background: var(--highlight); }
@media (hover: hover) { .fsp-stack:hover .fsp-grip::after { opacity: 1; } }
@media (pointer: coarse) { .fsp-grip::after { opacity: 1; } }
/* The transport mid-video (a coarse pointer): on the video's center, moved only as far as it takes to clear the stop
   pair and the stack (the stop pair wins a screen too short for both); it shows and hides with the controls, in place. */
.fsp-mid { display: none; }
.fsp[data-media] .fsp-mid:not(:empty) { position: absolute; left: 50%; z-index: 3; display: flex; align-items: center; gap: var(--sp-4);
  top: clamp(calc(var(--stop-reserve-h, 0px) + 36px + var(--sp-3)), 50%,
    calc(100% - var(--fsp-slot) - var(--sp-2) - var(--fsp-stack-h, 0px) - 36px - var(--sp-3))); translate: -50% -50%;
  cursor: default; opacity: 0; visibility: hidden; transition: opacity var(--t-move) var(--ease-out), visibility var(--t-move) allow-discrete; }
.fsp[data-media] .ui-stage[data-show] .fsp-mid { opacity: 1; visibility: visible; }
.fsp-mid > .og-btn { width: 56px; height: 56px; min-height: 56px; border-radius: 50%; padding: 0;
  background: color-mix(in srgb, var(--bg-raised) 72%, transparent); }
.fsp-mid > .fsp-play { width: 72px; height: 72px; min-height: 72px; }
.fsp-mid .ui-icon { width: 24px; height: 24px; }
.fsp-mid > .fsp-play .ui-icon { width: 32px; height: 32px; }
.fsp-mid > .fsp-hb-time { padding: var(--sp-1) var(--sp-2); border-radius: var(--r-s); background: color-mix(in srgb, var(--bg-raised) 72%, transparent); }
.fsp[data-media] .ui-stage-center:not([data-flash]) { display: none; }
.fsp[data-media][data-comp] { grid-template-columns: minmax(0, 1fr) !important; grid-template-rows: minmax(0, 1fr) !important; grid-template-areas: "stage" !important; }
.fsp[data-media] > :not(.fsp-stage, style) { display: none !important; }
/* PR13: the fullscreen library drawer, under the stop pair, its content clear of the screen's corners; the phone
   tab's now-playing row. */
.fsp[data-media][data-libdrawer] > .fsp-libbox { display: flex !important; flex-direction: column; position: fixed; top: var(--stop-reserve-h, 0px);
  right: 0; bottom: 0; width: min(400px, 60vw); z-index: 20; padding: var(--sp-3) max(var(--sp-4), var(--corner-inset)) max(var(--sp-3), var(--corner-inset)) var(--sp-4);
  visibility: visible; box-sizing: border-box; background: var(--bg-card); border: 1px solid var(--line-1); border-radius: var(--radius); }
.fsp[data-media][data-libdrawer] .fsp-libh > .fsp-h { display: block; }
/* A phone on its side has the height for three rows: the drawer widens to two columns of them (ph-0hvq). */
.fsp[data-cls=landscape][data-media][data-libdrawer] > .fsp-libbox { width: min(560px, 70vw); }
.fsp-libb { display: none; }
.fsp[data-media] .fsp-libb { display: inline-flex; }
.fsp-now { display: none; flex: none; align-items: center; gap: var(--sp-3); min-height: var(--tap); padding-top: var(--sp-2); border-top: 1px solid var(--line-1); }
.fsp[data-comp=handheld]:is([data-view=library], [data-view=queue]):not([data-media]) .fsp-now { display: flex; }
.fsp-nowt { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .82rem; }
.fsp-nowm { flex: none; font: .76rem var(--mono); color: var(--tx-val); }
.fsp[data-comp=handheld] .fsp-libbox { display: flex; flex-direction: column; }
.fsp[data-comp=handheld] .fsp-libv { flex: 1 1 auto; min-height: 0; }
.fsp-now { --ui-btn-h: var(--tap); }
/* The stage stays in the card's grid in fullscreen (the page already owns the window), under the library drawer. */
.fsp[data-media][data-comp] .fsp-stage { grid-area: stage; position: relative; z-index: auto; inset: auto; width: auto; height: auto; clip-path: none; justify-self: stretch;
  visibility: visible; border-radius: 0; }
.fsp[data-media] .fsp-stage::before { display: none; }
@keyframes fsp-enter { from { opacity: 0; } }
.fsp[data-media] .fsp-stage { animation: fsp-enter var(--t-move, 200ms) var(--ease-out, ease); }

`;

const h = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else e.setAttribute(k, v);
  }
  e.append(...kids);
  return e;
};
// A lone text node's data changes in place: a new node would invalidate every :has() above it (the page's) and
// relayout the whole page on each tenth of the clock (ph-pewq).
const setText = (e, t) => {
  const n = e.firstChild;
  if (n && n.nodeType === 3 && !n.nextSibling) { if (n.data !== t) n.data = t; } else if (e.textContent !== t) e.textContent = t;
};
// A property write only on change: render runs every frame, and a same-value disabled or hidden still rewrites the attribute.
const prop = (e, k, v) => { if (e[k] !== v) e[k] = v; };
const attr = (e, k, v) => { if (e.getAttribute(k) !== v) e.setAttribute(k, v); };
// A meter tick at share u, its 3 px inside the meter at either end, moved by the compositor (ph-pewq); w is the
// meter's content width, 0 while hidden.
const tickAt = (t, u, w) => { if (w) tx(t, snap((w - 3) * u)); };

/**
 * The controller's media: the video element while a scene has a stream, else a silent clock over
 * durationMs() (motion only, PR4) with the element's events, play/pause/seek and rate semantics.
 * Silent mode has no frames: the caller feeds frames and calls poll() once per animation frame.
 */
function createMedia(el, durationMs, now = () => performance.now()) {
  const et = new EventTarget();
  const fire = (t) => et.dispatchEvent(new Event(t));
  let silent = false, base = 0, t0 = 0, run = false, ended = false, rate = 1;
  for (const t of ['play', 'pause', 'ended', 'waiting', 'playing', 'seeking', 'durationchange', 'ratechange', 'error', 'loadedmetadata', 'resize']) {
    el.addEventListener(t, () => { if (!silent) fire(t); });
  }
  const at = () => (run ? Math.min(durationMs(), base + (now() - t0) * rate) : base);
  const m = {
    el,
    get silent() { return silent; },
    addEventListener: (t, fn) => et.addEventListener(t, fn),
    set src(v) {
      if (v) { silent = false; el.src = v; return; }
      if (run) { base = at(); run = false; }
      silent = true; base = 0; ended = false;
      el.removeAttribute('src'); el.removeAttribute('poster'); el.load();
      fire('durationchange');
    },
    get src() { return silent ? '' : el.src; },
    set poster(v) { el.poster = v; },
    removeAttribute(k) { if (k === 'src') silent = false; el.removeAttribute(k); },
    load() { el.load(); },
    play() {
      if (!silent) return el.play();
      if (ended || at() >= durationMs()) base = 0;
      ended = false; run = true; t0 = now();
      fire('play'); fire('playing');
      return Promise.resolve();
    },
    pause() {
      if (!silent) return el.pause();
      if (run) { base = at(); run = false; fire('pause'); }
    },
    /** Silent mode: the end of the script ends playback as a video's end does. */
    poll() {
      if (silent && run && at() >= durationMs()) { base = durationMs(); run = false; ended = true; fire('pause'); fire('ended'); }
    },
    get paused() { return silent ? !run : el.paused; },
    get ended() { return silent ? ended : el.ended; },
    get seeking() { return silent ? false : el.seeking; },
    get currentTime() { return silent ? at() / 1000 : el.currentTime; },
    set currentTime(s) {
      if (!silent) { el.currentTime = s; return; }
      base = Math.max(0, Math.min(durationMs(), s * 1000)); t0 = now(); ended = false;
      fire('seeking');
    },
    get duration() { return silent ? durationMs() / 1000 : el.duration; },
    get playbackRate() { return silent ? rate : el.playbackRate; },
    set playbackRate(v) {
      el.playbackRate = v;
      if (silent) { base = at(); t0 = now(); rate = v; fire('ratechange'); }
    },
    set defaultPlaybackRate(v) { el.defaultPlaybackRate = v; },
    get buffered() { return silent ? null : el.buffered; },
    get volume() { return el.volume; },
    set volume(v) { el.volume = v; },
    get muted() { return el.muted; },
    set muted(v) { el.muted = v; },
  };
  return m;
}

export function createPlayer(api) {
  let probeRing = null;
  try { if (localStorage.getItem(PROBE_KEY) === '1') probeRing = window.__funscriptProbe = []; } catch (e) { /* private mode */ }
  const probe = (x) => {
    if (!probeRing) return;
    probeRing.push(x);
    if (probeRing.length > PROBE_RING) probeRing.splice(0, probeRing.length - PROBE_RING);
  };

  const vel = document.createElement('video');
  vel.controls = false;
  vel.playsInline = true;
  vel.disablePictureInPicture = true;
  vel.disableRemotePlayback = true;
  vel.preload = 'auto';
  for (const a of ['playsinline', 'disablepictureinpicture', 'disableremoteplayback']) vel.setAttribute(a, '');
  const video = createMedia(vel, () => (ctl.state.script ? ctl.state.script.durationMs : NaN));
  const audio = readPrefs(api).audio;
  video.volume = clamp(Number(audio.vol) || 0, 0, 1);
  video.muted = !!audio.muted;

  const clock = createMediaClock();
  const submit = (list) => {
    const r = api.submitSegments(list);
    if (list.length) probe({ k: 'seg', t: performance.now(), list: list.slice(0, r.sent || 0), ok: r.ok, reason: r.reason || '' });
    return r;
  };
  const scheduler = createScheduler({ submit, schedule: () => (api.schedule ? api.schedule() : null), log: (m, l) => api.log(m, l) });
  const osc = createOsc({ submit: (list) => api.submitSamples(OSC_ROLE, list) });
  const views = [];
  const ctl = createControl({ api, video, clock, scheduler, submit, probe, osc, onChange: () => { views.forEach((v) => v.render()); kick(); } });
  const stopFrames = frameSource(vel, ctl.onFrame);

  let stash = null, stashId = '';
  const getStash = () => {
    const { base, key } = readPrefs(api).stash || {};
    if (!base) return null;
    if (stashId !== base + '\n' + key) {
      stash = createStash({ fetch: (u, i) => api.net.fetch(u, i), base, key });
      stashId = base + '\n' + key;
    }
    return stash;
  };
  // Previous and next (ph-bw0o): the loaded entry, and the ones played before it (newest last).
  let cur = null;
  const played = [];
  const setCur = (e) => {
    if (cur && (!e || cur.key !== e.key)) { played.push(cur); if (played.length > PLAYED_MAX) played.shift(); }
    cur = e;
  };
  function pick(scene) {
    setCur({ kind: 'stash', key: scene.key, title: scene.title, durationMs: scene.durationMs ?? null, scene });
    const client = getStash();
    ctl.load(scene, scene.funscript && client ? client.script(scene) : null, COPY.noScriptScene);
  }
  const parse = (f) => f.text().then((t) => parseFunscript(t, f.name));
  function openLocal(files) {
    const scene = localScene([...files]);
    if (!scene) return;
    setCur({ kind: 'file', key: scene.key, title: scene.title, name: pairFiles([...files]).video.name, durationMs: null, files: [...files] });
    const sc = scene.script, { osc: sib, rest } = oscFiles(sc, scene.extra);
    ctl.load(scene, sc ? withAxes(parse(sc), sib, parse) : null, COPY.noScriptVideo, rest);
  }
  /** Open video (PR3): a video alone attaches to a loaded script without one; a .funscript picked with it pairs by base name. */
  function openVideo(files) {
    files = [...files];
    // A file the queue knows by name (a row reading Reopen) takes this pick's file and its same-named script.
    for (const e of queue) if (e.kind === 'file' && !e.files) {
      const vf = files.find((f) => f.name === e.name);
      if (vf) e.files = [vf, ...files.filter((f) => { const ax = axisOf(f.name); return ax && ax.base.toLowerCase() === stemOf(vf.name); })];
    }
    // Several videos in one pick: the first plays, the others join the queue, each with its same-named script.
    const vids = files.filter((f) => !axisOf(f.name));
    if (vids.length > 1) {
      for (const vf of vids.slice(1)) {
        const fs = [vf, ...files.filter((f) => { const ax = axisOf(f.name); return ax && ax.base.toLowerCase() === stemOf(vf.name); })];
        queue = [...queue, { kind: 'file', key: 'file:' + vf.name + ':' + vf.size, title: vf.name.replace(/\.[^.]+$/, ''), name: vf.name, durationMs: null, files: fs }];
      }
      saveQueue();
      files = files.filter((f) => !vids.slice(1).includes(f) && !(axisOf(f.name) && vids.slice(1).some((vf) => axisOf(f.name).base.toLowerCase() === stemOf(vf.name))));
    } else if (queue.some((e) => e.kind === 'file')) { queue = [...queue]; saveQueue(); }
    const { video: v, script } = pairFiles(files);
    const st = ctl.state;
    if (st.view !== 'player') ctl.setView('player');
    if (!v) { if (script) openScript(files); return; }
    if (!script && st.script && st.scene && !st.scene.stream) { setCur(null); ctl.load(localScene([v]), st.script, COPY.noScriptVideo); }
    else openLocal(files);
  }
  /** Open script (PR3): attaches to a loaded video, else plays motion only (PR4); its V8/V9 siblings pair by base name. */
  function openScript(files) {
    const { script: f, extra } = pairFiles(files);
    if (!f) return;
    const st = ctl.state, { osc: sib, rest } = oscFiles(f, extra), sc = withAxes(parse(f), sib, parse);
    if (st.view !== 'player') ctl.setView('player');
    if (st.scene && st.scene.stream) ctl.attach(sc, rest);
    else { setCur(null); ctl.load({ key: 'script:' + f.name + ':' + f.size, title: f.name.replace(/\.funscript$/i, ''), stream: null }, sc, '', rest); }
  }

  // The frame loop runs only while something moves (ph-m1gy): the controller's wakeIn (play, preroll, the pause
  // home's timer) and a pending Autoplay. Anything else that changes what a view draws kicks one frame: a state change,
  // a seek, a resize, an input, a Kinetic render landing, an update() that moved what a frame draws (view.poll).
  let raf = 0, wake = 0, quiet = false;
  const kick = () => { if (!raf && !quiet && views.length) raf = requestAnimationFrame(loop); };
  for (const t of ['seeking', 'durationchange', 'ratechange']) video.addEventListener(t, kick);
  vel.addEventListener('progress', kick);
  // ---- the queue and Autoplay (ph-1qs5.9) ----
  const stashKey = () => (readPrefs(api).stash || {}).key || '';
  const stemOf = (name) => name.replace(/\.[^.]*$/, '').toLowerCase();
  let queue = readPrefs(api).queue.map((s) => fromStored(s, stashKey())).filter(Boolean);
  let autoplay = readPrefs(api).autoplay, autoPending = null;
  const setAutoplay = (on) => { autoplay = !!on; writePref(api, 'autoplay', autoplay); views.forEach((w) => w.render()); };
  const saveQueue = () => { writePref(api, 'queue', queue.map(toStored)); views.forEach((w) => w.render()); };
  const loadEntry = (e) => { if (e.kind === 'stash') pick(e.scene); else if (e.files) openLocal(e.files); };
  const loadable = (e) => e.kind === 'stash' || !!e.files;
  // Next and back; each returns false when it has nowhere to go (the view falls back to the library's list).
  const nav = {
    canNext: () => queue.some(loadable),
    canBack: () => played.length > 0,
    // A pending Autoplay belongs to the scene that ended; any step drops it first (the library's too), so a step never plays.
    next() { autoPending = null; const i = queue.findIndex(loadable); if (i < 0) return false; Q.play(i); return true; },
    back() {
      autoPending = null;
      const e = played.pop();
      if (!e) return false;
      if (cur) { queue = [cur, ...queue.filter((x) => x.key !== cur.key)]; saveQueue(); }
      cur = null;
      loadEntry(e);
      return true;
    },
    close() { setCur(null); ctl.unload(); },
  };
  /** The scene's page on the Stash server, in the system browser; null without a server or an id. */
  const stashPage = (s) => { const base = normalizeBase((readPrefs(api).stash || {}).base); return base && s.id ? base + '/scenes/' + encodeURIComponent(s.id) : null; };
  const openStash = (s) => {
    const u = stashPage(s);
    if (!u) return null;
    // net.open: true, false when nothing could open it, null when the user cancelled the host's confirm (no warning).
    return () => Promise.resolve().then(() => api.net.open(u)).catch(() => false).then((ok) => { if (ok === false) api.log(COPY.noOpen, 'warn'); });
  };
  const Q = {
    list: () => queue,
    add(scene) { queue = [...queue, { kind: 'stash', key: scene.key, title: scene.title, durationMs: scene.durationMs ?? null, scene }]; saveQueue(); },
    /** The scene at the queue's head, once: an entry already queued moves there. */
    addNext(scene) {
      queue = [{ kind: 'stash', key: scene.key, title: scene.title, durationMs: scene.durationMs ?? null, scene }, ...queue.filter((e) => e.key !== scene.key)];
      saveQueue();
    },
    remove(i) { queue = queue.filter((_, k) => k !== i); saveQueue(); },
    next(i) { queue = move(queue, i, 0); saveQueue(); },
    move(from, to) { queue = move(queue, from, to); saveQueue(); },
    play(i) { const e = queue[i]; if (!e) return; queue = queue.filter((_, k) => k !== i); saveQueue(); loadEntry(e); },
  };
  // Autoplay: a scene that ends (not a loop's wrap; a looping scene never ends) loads the queue's first loadable
  // entry (a file not yet reopened stays queued) and plays it once it can. The pending Play belongs to that scene
  // and is dropped, never deferred, when anything else happens first: another scene or Close, any Play, Pause or
  // stop (the phase leaves ready), a gate (a Halt or latch), a refusal or a warning in the status, or AUTO_WAIT_MS
  // without the script. Nothing may start motion later that the operator did not ask for.
  video.addEventListener('ended', () => {
    const p = ctl.state.play;
    if (!autoplay || p.loop || ctl.state.ab.b != null || ctl.gated()) return;
    const i = queue.findIndex((e) => e.kind === 'stash' || e.files);
    if (i < 0) return;
    Q.play(i);
    autoPending = ctl.state.scene ? { key: ctl.state.scene.key, until: performance.now() + AUTO_WAIT_MS } : null;
  });
  const autoStep = () => {
    const s = ctl.state, a = autoPending;
    if (!s.scene || s.scene.key !== a.key || s.phase !== 'ready' || s.status.tone === 'warn' || ctl.gated() || performance.now() > a.until) autoPending = null;
    else if (ctl.canPlay()) { autoPending = null; ctl.play(); }
  };
  const loop = () => {
    raf = 0;
    if (video.silent) { video.poll(); if (!video.paused) ctl.onFrame(video.currentTime * 1000, performance.now()); }
    if (autoPending) autoStep();
    ctl.tick();
    for (const v of views) v.frame();
    clearTimeout(wake);
    const w = autoPending ? 0 : ctl.wakeIn();
    if (w <= 0) kick(); else if (w < Infinity) wake = setTimeout(kick, w);
  };
  const onVis = () => { if (document.hidden) ctl.halt(); };
  document.addEventListener('visibilitychange', onVis);

  /** opts.fullscreen: the hover bar offers page fullscreen (a page mount). */
  function mount(el, fields, opts = {}) {
    const view = makeView(el, fields, opts);
    views.push(view);
    view.host();
    ctl.setFields(fields);
    kick();
    return {
      // Every telemetry sample of a claimed field lands here: ctl.update renders the views only when the hub state they
      // show moved, a frame only on a change.
      update() {
        quiet = true;
        try { ctl.update(); } finally { quiet = false; }
        view.poll();
      },
      /** The card drawn again now, for the page's own changes (its Settings), which update() does not imply. */
      render() { view.render(); },
      unmount() {
        const i = views.indexOf(view);
        if (i < 0) return;
        views.splice(i, 1);
        if (view.hosting()) {
          ctl.halt();
          const last = views[views.length - 1];
          if (last) { last.host(); ctl.setFields(last.fields); }
        }
        view.destroy();
        if (!views.length) { cancelAnimationFrame(raf); raf = 0; clearTimeout(wake); }
      },
    };
  }

  function makeView(el, fields, opts) {
    const st = ctl.state, ui = api.ui;
    let comp = '', prevCls = '';
    // The kit draws every control (api.ui, docs/PLUGINS.md The UI kit); this view composes them.
    const fileV = ui.files({ accept: VIDEO_ACCEPT, multiple: true, onFiles: openVideo, class: 'fsp-filev' });
    const fileS = ui.files({ accept: '.funscript', multiple: true, onFiles: openScript, class: 'fsp-files' });
    const tabs = ui.segmented({ tabs: true, class: 'fsp-tabs', value: st.view, onChange: (v) => ctl.setView(v),
      options: [{ value: 'player', label: COPY.player }, { value: 'queue', label: QCOPY.queue }, { value: 'library', label: COPY.library }] });
    // Desktop and the drawer: Library | Queue at the head of the column (a view switch for the session).
    let libView = 'library';
    const libseg = ui.segmented({ tabs: true, class: 'fsp-libseg', value: libView, onChange: (v) => { libView = v; render(); },
      options: [{ value: 'library', label: COPY.library }, { value: 'queue', label: QCOPY.queue }] });
    const qbox = h('div', { class: 'fsp-qbox', 'data-part': 'fs-queue' });
    let qv = null, qSeen = null;
    const title = h('span', { class: 'fsp-title' });
    // Open video, Open script and Close (PR3): an icon and a word; the Media menu holds them on phones.
    const openV = (cls, attrs = {}) => {
      const b = ui.button({ icon: 'video', label: COPY.openVideo, class: cls, onClick: () => fileV.open() });
      for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
      return b;
    };
    const openS = (cls, attrs = {}) => {
      const b = ui.button({ icon: 'script', label: COPY.openScript, class: cls, onClick: () => fileS.open() });
      for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
      return b;
    };
    const doClose = () => { nav.close(); ctl.setView('library'); };
    const closeH = ui.button({ icon: 'close', title: COPY.close, class: 'fsp-close', onClick: doClose });
    // The phones' Media menu: the kit's popover under its button, closed by a pick, a tap outside or Escape.
    const mediaB = ui.button({ icon: 'more', title: COPY.media, class: 'fsp-media', onClick: () => { menu.open = !menu.open; } });
    mediaB.setAttribute('aria-haspopup', 'menu');
    const menu = ui.sheet({ form: 'popover', anchor: mediaB, title: COPY.media, class: 'fsp-menu' });
    const mClose = ui.button({ icon: 'close', label: COPY.close, class: 'fsp-mclose', onClick: doClose });
    menu.body.append(openV('fsp-mopenv', { role: 'menuitem' }), openS('fsp-mopens', { role: 'menuitem' }), mClose);
    mClose.setAttribute('role', 'menuitem');
    const head = opts.page ? h('h3', { class: 'dash-title fsp-h', 'data-pidx': '01', text: COPY.player }) : '';
    // PR13: the phone's Library tab ends in a now-playing row: Play or Pause, the title, the position.
    const nowB = ui.button({ icon: 'play', title: COPY.play, class: 'fsp-nowb', onClick: () => ctl.toggle() });
    const nowT = h('span', { class: 'fsp-nowt' }), nowM = h('output', { class: 'fsp-nowm' });
    // The Autoplay chip (ph-1qs5.9): the settings switch's twin on the now-playing row.
    const autoB = ui.button({ label: QCOPY.autoplay, title: QCOPY.autoplayTip, pressed: autoplay, class: 'fsp-autob', onClick: () => setAutoplay(autoB.pressed) });
    const now = h('div', { class: 'fsp-now' }, nowB, nowT, nowM, autoB);
    const src = h('div', { class: 'fsp-src', 'data-part': 'fs-head' }, head, title, openV('fsp-openv', { 'data-search-key': 'openVideo' }),
      openS('fsp-opens', { 'data-search-key': 'openScript' }), closeH, mediaB, menu, tabs, fileV, fileS);

    // Motion only (PR4): the stroke meter in glance's look, and the way to attach a video.
    const tickI = h('i', { class: 'fsp-tick int' });
    const tickR = h('i', { class: 'fsp-tick real' });
    const meter = h('div', { class: 'fsp-meter', role: 'img', 'aria-label': COPY.meter }, tickI, tickR);
    const moI = h('i', { class: 'fsp-tick int' }), moR = h('i', { class: 'fsp-tick real' });
    const mo = h('div', { class: 'fsp-mo' }, h('span', { class: 'fsp-mo-k', text: COPY.motionOnly }), openV('fsp-moopenv'),
      h('div', { class: 'fsp-meter', role: 'img', 'aria-label': COPY.meter }, moI, moR));
    const meterW = new Map(), mro = new ResizeObserver((es) => { for (const e of es) meterW.set(e.target, e.contentRect.width); kick(); });
    for (const t of [tickI, moI]) mro.observe(t.parentNode);
    // The stage (the kit's, ph-bw0o): a mouse click toggles Play once the double window passes and a double-click asks
    // fullscreen; a touch tap shows or hides the controls, a touch double-tap on a side third skips 10 s; the center
    // glyph plays and pauses. A turn to landscape with a video enters fullscreen and the turn back leaves (PR17); the
    // hover bar is its fullscreen overlay.
    const act = () => st.phase === 'playing' || st.phase === 'preroll';
    const stage = ui.stage({ class: 'fsp-stage', rotate: !!opts.fullscreen,
      onTap: () => { if (st.scene) ctl.toggle(); },
      onCenter: () => ctl.toggle(),
      onSkip: (d) => { if (!st.scene) return ''; ctl.seek(Math.max(0, ctl.mediaNow() + d * SKIP_MS)); return COPY.skip; },
      onDouble: () => { if (opts.fullscreen) fullscreen(); },
      onFullscreen: (on) => setMedia(on) });
    const vbox = stage.box;
    vbox.classList.add('fsp-vbox');
    vbox.dataset.part = 'fs-stage';
    stage.empty.classList.add('fsp-empty');
    stage.empty.append(openV('fsp-eopenv'), openS('fsp-eopens'));
    stage.empty.after(mo);
    // Theme parts (docs/THEMES.md, Parts): the page's boxes and title rows.
    const tlbox = h('div', { class: 'fsp-tlbox', 'data-part': 'fs-timeline' });
    const lib = h('div', { class: 'fsp-libbox', 'data-part': 'fs-library' });
    const anbox = h('div', { class: 'fsp-anbox', 'data-part': 'fs-analyzer' });
    // The top strip's slot on the page and on a Dash card, on every class; never a row.
    const status = ui.status({ class: 'fsp-slot' });
    const pframe = opts.page ? h('div', { class: 'fsp-pframe surface-card', 'data-part': 'fs-frame', 'aria-hidden': 'true' }) : '';

    const prevB = ui.button({ icon: 'prev', title: COPY.prev, class: 'fsp-prev' }), nextB = ui.button({ icon: 'next', title: COPY.next, class: 'fsp-next' });
    const play = ui.button({ icon: 'play', title: COPY.playKey, class: 'fsp-play', onClick: () => ctl.toggle() });
    // Previous and next are videos (ph-bw0o); the chapters are the menus' (chapterItems).
    prevB.addEventListener('click', () => {
      if (st.scene && ctl.mediaNow() > RESTART_MS) ctl.seek(0);
      else if (!nav.back()) { if (library && library.canStep(-1)) library.step(-1); else if (st.scene) ctl.seek(0); }
    });
    nextB.addEventListener('click', () => { if (!nav.next() && library) library.step(1); });
    const marks = () => (st.script ? marksOf(st.script) : []);
    /** The script's chapters (else bookmarks) as two menu items; none without marks. Previous within 1.5 s of a mark goes to the one before. */
    const chapterItems = () => {
      const m = marks();
      if (!m.length) return [];
      const t = ctl.mediaNow(), before = m.filter((x) => x < t - 1500), after = m.find((x) => x > t + 250);
      return [
        { label: COPY.prevChapter, run: () => ctl.seek(before.length ? before[before.length - 1] : 0) },
        { label: COPY.nextChapter, disabled: after == null ? COPY.lastChapter : '', run: () => ctl.seek(after) },
      ];
    };
    const time = h('output', { class: 'fsp-el fsp-time' }), rem = h('output', { class: 'fsp-rem' });
    const saveAudio = () => writePref(api, 'audio', { vol: video.volume, muted: video.muted });
    const vol = ui.slider({ min: 0, max: 1, step: 0.05, label: COPY.volume, class: 'fsp-vol',
      onInput: (x) => { video.volume = clamp(x, 0, 1); if (video.volume > 0) video.muted = false; }, onChange: () => saveAudio() });
    vol.dataset.tip = COPY.volume;
    const rate = ui.button({ label: '1x', title: COPY.rate, class: 'fsp-rate',
      onClick: () => { video.defaultPlaybackRate = video.playbackRate = RATES[(RATES.indexOf(video.playbackRate) + 1) % RATES.length]; render(); } });
    rate.setAttribute('aria-label', COPY.rate);
    const graph = ui.button({ icon: 'graph', title: COPY.graph, pressed: false, class: 'fsp-expand', onClick: () => expand(graph.pressed) });
    graph.setAttribute('data-search-key', 'graph');
    let split = readPrefs(api).split;
    // The stage's 120 px and the wave card's 64 px floors are grid track minimums (CSS); the pref is the card's wanted height.
    const applySplit = () => { if (split > 0) root.style.setProperty('--fsp-detail', split + 'px'); else root.style.removeProperty('--fsp-detail'); };
    const dtEl = () => tlbox.querySelector('.fsp-dt');
    const detailH = () => Math.round(dtEl().getBoundingClientRect().height);
    // The split (the kit's) between the stage and the timeline head: the stage keeps MIN_STAGE, so the wave card's
    // ceiling is its height plus what the stage has past that floor (their sum holds through a drag).
    const sp = ui.split({ class: 'fsp-split', min: SPLIT_MIN, max: 480, label: COPY.split, value: split > 0 ? split : null, size: detailH,
      onChange: (px, commit) => {
        if (px == null) split = 0;
        else { const cur = detailH(); split = clamp(px, SPLIT_MIN, Math.max(cur, cur + stage.getBoundingClientRect().height - MIN_STAGE)); sp.value = split; }
        applySplit();
        if (commit) writePref(api, 'split', split);
      } });
    sp.setAttribute('data-search-key', 'split');
    sp.addEventListener('focus', () => { if (sp.value == null) sp.setAttribute('aria-valuenow', String(detailH())); });

    // PR6: Motion beside Play, the switch that lets Play move the machine, in the shell's on look.
    const motion = ui.button({ label: COPY.motion, pressed: st.motion, class: 'fsp-motion', onClick: () => ctl.setMotion(motion.pressed) });
    motion.setAttribute('data-search-key', 'motion');
    // Offset: the kit's number box, typed, arrowed (5 ms, Ctrl the 100 ms decade) or dragged sideways (5 ms per 4 px).
    const offN = ui.stepper({ min: -OFFSET_MAX, max: OFFSET_MAX, step: OFFSET_STEP, buttons: false, drag: true, unit: COPY.offsetUnit, label: COPY.offset,
      value: st.T.offsetMs, onChange: (v) => { if (clampOffset(v) !== st.T.offsetMs) ctl.setT({ offsetMs: clampOffset(v) }); } });
    offN.input.dataset.tip = COPY.offsetTip;
    const offK = h('span', { class: 'field-label fsp-offk', text: COPY.offset, 'data-tip': COPY.offsetTip });
    const off = h('label', { class: 'fsp-off', 'data-search-key': 'offset' }, offK, offN);
    const inv = ui.button({ label: COPY.invert, pressed: st.T.invert, class: 'fsp-inv', onClick: () => ctl.setT({ invert: inv.pressed }) });
    inv.setAttribute('data-search-key', 'invert');
    const speedBar = h('i');
    const speedTxt = h('span');
    const speedTicks = h('small', {}, h('b'), h('b'), h('b'));
    const speed = h('div', { class: 'fsp-speed', 'data-tip': COPY.speed }, speedBar, speedTxt, h('u'), speedTicks);
    const setMuted = (m) => { video.muted = m; saveAudio(); render(); };
    const muteB = ui.button({ icon: 'volume', title: COPY.muteKey, class: 'fsp-mute', onClick: () => setMuted(!video.muted) });
    // The bar's Fullscreen and Settings are the page's (the dash card's hero has neither).
    const fullB = ui.button({ icon: 'full', title: COPY.full, class: 'fsp-full', onClick: () => fullscreen() });
    fullB.hidden = !opts.fullscreen;
    // Pressed from the page's own state (opts.settings.open), which the sheet's close and outside tap also change.
    const setB = ui.button({ icon: 'gear', title: COPY.settings, pressed: false, class: 'fsp-set', onClick: () => { opts.settings.toggle(setB.pressed); render(); } });
    setB.hidden = !opts.settings;
    // The quick rail (PR11): the kit's Rail button, shown only where the host offers the rail.
    const railB = ui.quickRail({ class: 'fsp-rail' });
    const brk = h('span', { class: 'fsp-brk' });
    const tr = h('div', { class: 'fsp-tr' }, prevB, play, nextB, time, rem, brk, muteB, vol, motion, rate, fullB, railB, setB);
    // The timeline head's caret and TIMELINE: the kit's caret in the card title's voice.
    const tlCaret = h('button', { type: 'button', class: 'ui-caret fsp-tlcaret', 'aria-expanded': 'true' }, ui.icon('caret'),
      h('span', { class: 'dash-title', text: COPY.timeline }));
    const setTl = (on) => { root.toggleAttribute('data-tlshut', !on); tlCaret.setAttribute('aria-expanded', String(on)); if (comp) recompose(); };
    tlCaret.addEventListener('click', () => { const on = root.hasAttribute('data-tlshut'); setTl(on); writePref(api, 'tlOpen', on); });
    const tlh = h('div', { class: 'fsp-tlh', 'data-part': 'fs-head' }, tlCaret, h('span', { class: 'fsp-tlgap' }), off, inv, graph);

    const root = h('div', { class: 'fsp', tabindex: '-1' }, h('style', { text: CSS + TL_CSS + AN_CSS }),
      pframe, src, stage, sp, tlh, tlbox, lib, anbox, meter, status, tr);
    setTl(readPrefs(api).tlOpen);
    root.toggleAttribute('data-page', !!opts.page);
    // The video's aspect for the phone stage (ph-bw0o) and the turn into fullscreen (PR17); unknown (no picture yet,
    // audio) keeps 16:9.
    const onMeta = () => {
      const ok = !!(st.scene && st.scene.stream && vel.videoWidth && vel.videoHeight);
      root.toggleAttribute('data-ar', ok);
      stage.aspect = ok ? vel.videoWidth / vel.videoHeight : null;
    };
    const META = ['loadedmetadata', 'resize', 'emptied'];
    for (const t of META) vel.addEventListener(t, onMeta);
    applySplit();
    // Fullscreen (the alt pass, CSS above): the bar is the kit's overlay, the stack (the wave over the host's rail) keeps
    // its own place above the bar's slot, the transport is centered on the video. The Preview toggle shows the wave (pref
    // fsStack, which also opens the rail on entry); the Rail button is the rail's own.
    const tlTog = ui.button({ icon: 'script', title: COPY.preview, pressed: false, class: 'fsp-tltog',
      onClick: () => { setWave(tlTog.pressed); writePref(api, 'fsStack', tlTog.pressed); } });
    const libCaret = ui.button({ icon: 'caret', title: COPY.library, class: 'fsp-libcaret' });
    let libTouched = false, libAuto = false;
    libCaret.addEventListener('click', () => { const on = root.hasAttribute('data-libshut'); libTouched = true; libAuto = false; setLib(on); writePref(api, 'libOpen', on); });
    const setLib = (on) => { root.toggleAttribute('data-libshut', !on); libCaret.setAttribute('aria-expanded', String(on)); if (comp) recompose(); };
    setLib(readPrefs(api).libOpen);
    src.append(libCaret);
    const elT = h('output', { class: 'fsp-hb-time' }), durT = h('output', { class: 'fsp-hb-time' });
    let lastSeek = NaN;
    const seek = ui.scrub({ label: COPY.seek, format: fmtTime, step: 5000, class: 'fsp-hb-seek',
      onSeek: (v, phase) => { if (phase === 'start') root.focus({ preventScroll: true }); if (v !== lastSeek) { lastSeek = v; ctl.seek(v); } } });
    // PR13: in fullscreen the library is a drawer from the right under the stop pair, closed by a pick or a tap
    // outside (the kit's outside rule: swallowed, never on the stop pair).
    let drawerOff = null;
    const setDrawer = (on) => {
      root.toggleAttribute('data-libdrawer', on);
      libB.pressed = on;
      syncStack();
      if (on && !drawerOff) drawerOff = ui.outside(lib, () => setDrawer(false), [libB]);
      else if (!on && drawerOff) { drawerOff(); drawerOff = null; }
    };
    const libB = ui.button({ icon: 'library', title: COPY.library, pressed: false, class: 'fsp-libb', onClick: () => setDrawer(libB.pressed) });
    // The bar: the seek over one row, left (library, Motion, rate), center (the transport on a fine pointer), right.
    const barL = h('div', { class: 'fsp-hb-l' }), barC = h('div', { class: 'fsp-hb-c' }), barR = h('div', { class: 'fsp-hb-r' });
    const hb = h('div', { class: 'fsp-hb' }, seek, h('div', { class: 'fsp-hb-row' }, barL, barC, barR));
    stage.overlay.append(hb);
    const trKids = () => [prevB, play, nextB, time, tr.querySelector('.fsp-ov'), rem, brk, muteB, vol, motion, rate, fullB, railB, setB].filter(Boolean);
    // The transport mid-video on a coarse pointer (thumbs, where phone players put it), in the bar's middle on a fine one.
    const mid = h('div', { class: 'fsp-mid', 'data-stage-surface': '' });
    vbox.append(mid);
    const coarse = matchMedia('(pointer: coarse)');
    const placeTransport = () => (coarse.matches ? mid : barC).append(elT, prevB, play, nextB, durT);
    const onCoarse = () => { if (media) placeTransport(); render(); };
    coarse.addEventListener('change', onCoarse);
    const toBar = (on) => {
      if (on) { placeTransport(); barL.append(libB, motion, rate); barR.append(muteB, vol, tlTog, railB, setB, fullB); }
      else tr.append(...trKids());
    };
    // The stack: the wave (moved in from the timeline band), the well the host's rail stands in, and the anchor at its
    // bottom edge, which the host places the rail on (docs/PLUGINS.md, Pages). It is a surface of its own over the video:
    // hovering it keeps the controls, a tap on it is never the stage's (data-stage-surface); data-quick-rail-group lets
    // the rail wake with it.
    const anchor = h('i', { class: 'fsp-anchor', 'data-quick-rail-anchor': '', 'aria-hidden': 'true' });
    // The wave's height grip (pref fsWave, 0 the default): a drag on the top edge, the arrows, a double-click or a
    // double-tap for the default. WAVE_MIN up to WAVE_MAX of the video's height.
    const grip = h('div', { class: 'fsp-grip', role: 'separator', tabindex: '0', 'aria-orientation': 'horizontal', 'aria-label': COPY.waveSize, 'data-tip': COPY.waveSize });
    const stack = h('div', { class: 'fsp-stack', 'data-stage-surface': '', 'data-quick-rail-group': '' }, grip, h('div', { class: 'fsp-well' }), anchor);
    vbox.append(stack);
    // Touch, playing (PP11): the ghosted stack's first touch only wakes it (full, the rail with it); the next ones act
    // until it idles.
    let wakeT = 0, waking = false;
    const wake = (on) => {
      clearTimeout(wakeT);
      stack.toggleAttribute('data-awake', on);
      anchor.toggleAttribute('data-quick-rail-awake', on || (media && !stack.hasAttribute('data-passive') && coarse.matches));
      if (on) wakeT = setTimeout(() => wake(false), HOVER_IDLE_MS);
    };
    stack.addEventListener('pointerdown', (e) => {
      waking = false;
      if (e.pointerType === 'mouse' || !stack.hasAttribute('data-passive')) return;
      if (!stack.hasAttribute('data-awake')) { waking = true; e.stopPropagation(); }
      wake(true);
    }, true);
    stack.addEventListener('pointerup', () => { if (stack.hasAttribute('data-awake')) wake(true); });
    stack.addEventListener('click', (e) => { if (waking) e.stopPropagation(); }, true);
    let wavePx = readPrefs(api).fsWave, grip0 = 0, tapAt = -Infinity;
    const waveMax = () => Math.max(WAVE_MIN, Math.round(vbox.clientHeight * WAVE_MAX));
    const applyWave = () => {
      if (wavePx) stack.style.setProperty('--fsp-detail', clamp(wavePx, WAVE_MIN, waveMax()) + 'px'); else stack.style.removeProperty('--fsp-detail');
    };
    const setWavePx = (px, commit) => { wavePx = px && clamp(Math.round(px), WAVE_MIN, waveMax()); applyWave(); if (commit) writePref(api, 'fsWave', wavePx); };
    const waveNow = () => parseFloat(getComputedStyle(stack).getPropertyValue('--fsp-detail')) || 48;
    ui.drag(grip, { axis: 'y', hold: false,
      onStart() { grip0 = waveNow(); },
      onMove(e, dx, dy) { setWavePx(grip0 - dy, false); },
      onEnd(e, ok) { if (ok && wavePx) writePref(api, 'fsWave', wavePx); } });
    // The default: a mouse's dblclick (stopped here: after the reset the grip has moved, and the stage would take the next
    // one as fullscreen), a touch's two taps inside the touch window.
    grip.addEventListener('dblclick', (e) => { e.stopPropagation(); setWavePx(0, true); });
    grip.addEventListener('click', (e) => {
      if (e.pointerType === 'mouse') return;
      if (e.timeStamp - tapAt < TOUCH_DOUBLE) { tapAt = -Infinity; setWavePx(0, true); } else tapAt = e.timeStamp;
    });
    grip.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowUp' ? 8 : e.key === 'ArrowDown' ? -8 : 0;
      if (!d) return;
      e.preventDefault();
      setWavePx(waveNow() + d * (e.shiftKey ? 0.125 : 1), true);
    });
    // The stack's height, for the coarse transport's place between the stop pair and the stack.
    const sro = new ResizeObserver(() => vbox.style.setProperty('--fsp-stack-h', stack.offsetHeight + 'px'));
    sro.observe(stack);
    const setWave = (on) => {
      const w = tlbox.querySelector('.fsp-tl') || stack.querySelector('.fsp-tl');
      if (on) stack.prepend(w); else tlbox.append(w);
      root.toggleAttribute('data-fswave', on);
      tlTog.pressed = on;
    };
    const railAsk = (open) => requestAnimationFrame(() => anchor.dispatchEvent(new CustomEvent('phosphor-quick-rail', { bubbles: true, cancelable: true, detail: { open } })));
    // The open rail is asked again when the video's box settles or turns (the host places it on an ask).
    const vro = new ResizeObserver(() => {
      applyWave();
      if (media && !covered && document.documentElement.hasAttribute('data-quick-rail-open')) railAsk(true);
    });
    vro.observe(vbox);
    // A drawer over the fullscreen (the library, Settings) puts the stack away, and its close brings it back; the rail
    // comes back only if it was open when the drawer covered it.
    let covered = false, railWasOpen = false;
    const syncStack = () => {
      const c = media && (root.hasAttribute('data-libdrawer') || !!(opts.settings && opts.settings.open));
      if (c === covered) return;
      covered = c;
      if (c) railWasOpen = document.documentElement.hasAttribute('data-quick-rail-open');
      stack.hidden = c;
      if (c || railWasOpen) railAsk(!c);
    };
    // PR8: one mode, the shell's page fullscreen, always bare (the stage asks it); the video alone until it ends.
    let media = false;
    const setMedia = (on) => {
      if (on === media) return;
      media = on;
      if (!on) { setWave(false); setDrawer(false); }
      toBar(on);
      root.toggleAttribute('data-media', on);
      if (on && readPrefs(api).fsStack) { setWave(true); railAsk(true); }
      render();
      kick();
    };
    const fullscreen = () => {
      if (!media && st.scene && !st.scene.stream) return;
      stage.fullscreen = !media;
    };
    // The context menus (api.ui.menu, docs/PLUGINS.md Context menus): the stage, then the timeline's own.
    ui.menu(stage, () => {
      const on = act(), noVid = !!st.scene && !st.scene.stream;
      return [
        { label: on ? COPY.pause : COPY.play, disabled: on || ctl.canPlay() ? '' : st.status.text || COPY.notReady, run: () => ctl.toggle() },
        ...chapterItems(),
        ...(opts.fullscreen ? [{ label: media ? COPY.fullExitMenu : COPY.fullMenu, disabled: noVid ? COPY.noVideo : '', run: fullscreen }] : []),
        { label: COPY.openVideo, run: () => fileV.open() },
        { label: COPY.openScript, run: () => fileS.open() },
      ];
    }, { title: COPY.player });

    const KEY_SEEK = { j: -10000, l: 10000, ArrowLeft: -5000, ArrowRight: 5000 };
    root.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, select, textarea, [role=slider]:not(.fsp-hb-seek)')) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if ((k === ' ' && !e.target.closest('button')) || k === 'k') ctl.toggle();
      else if (k in KEY_SEEK) ctl.seek(Math.max(0, ctl.mediaNow() + KEY_SEEK[k]));
      else if (k === 'm') setMuted(!video.muted);
      else if (k === 'g' && comp !== 'glance') expand(!root.hasAttribute('data-an'));
      else if (k === 'f' && opts.fullscreen) fullscreen();
      else return;
      e.preventDefault();
      stage.poke();
    });
    // An analyzer slider's draft re-renders the Kinetic preview on the next frame.
    root.addEventListener('input', kick);
    el.append(root);

    let zoomMs = readPrefs(api).zoomMs, scrubPlay = false;
    const tl = mountTimeline(tlbox, {
      ui,
      ovHost: tr,
      ovBefore: rem,
      overlay: [speed],
      zoomMs,
      onZoom: (z) => { zoomMs = z; writePref(api, 'zoomMs', z); },
      colorSpeed: readPrefs(api).speedColor,
      onColor: (m) => { writePref(api, 'speedColor', m); kick(); },
      tintPct: readPrefs(api).speedTint,
      onTint: (v) => writePref(api, 'speedTint', v),
      onLoop: () => ctl.markAB(),
      onSeek: (ms) => ctl.seek(ms),
      // A scrub while playing pauses for the drag (the motion with it) and plays on from the new time on release (PP11).
      onScrub: (phase, ms) => {
        if (phase === 'start' && act()) { scrubPlay = true; ctl.pause(); }
        if (ms != null) ctl.seek(ms);
        if (phase === 'end' && scrubPlay) { scrubPlay = false; ctl.play(); }
      },
      onRange: (partial, commit) => { if (commit) ctl.setT(partial); },
    });
    tlCaret.after(tl.zoomEl);
    tl.zoomEl.after(tl.colorEl);
    tl.colorEl.after(tl.tintEl);
    // The keyboard's here is the playhead.
    const tlMenu = (at) => {
      const t = at.keyboard ? ctl.mediaNow() : tl.timeAt(at.x, at.target), { a, b } = st.ab;
      const none = t == null ? COPY.noScript : '';
      return [
        { label: COPY.seekHere, disabled: none, run: () => ctl.seek(t) },
        { label: COPY.setA, disabled: none, run: () => ctl.setAB(t, b) },
        { label: COPY.setB, disabled: none || (a == null ? COPY.aFirst : ''), run: () => ctl.setAB(a, t) },
        { label: COPY.clearLoop, disabled: a == null && b == null ? COPY.noLoop : '', run: () => ctl.setAB(null, null) },
        ...chapterItems(),
      ];
    };
    for (const e of tl.menuEls) ui.menu(e, tlMenu, { title: COPY.timeline });
    off.before(tl.abEl);
    let library = null, analyzer = null;
    function expand(on) {
      root.toggleAttribute('data-an', on);
      graph.pressed = on;
      recompose();
      if (on) anMount();
    }
    function anMount() {
      if (!analyzer) analyzer = mountAnalyzer(anbox, { api, trace: () => ctl.trace, script: () => ctl.wire, T: () => st.T, fit: () => ctl.fit, onRender: kick });
    }
    let fitSeen = null;
    const libPrefs = { get: (k) => readPrefs(api)[k], set: (k, v) => writePref(api, k, v) };

    const recompose = () => {
      const cls = opts.page ? pageClass(+document.documentElement.dataset.bucket || 3, innerWidth, innerHeight) : '';
      if (cls) attr(root, 'data-cls', cls);
      prevCls = cls;
      const c = cls === 'portrait' ? (root.clientWidth < GLANCE_UP ? 'glance' : 'handheld') : cls ? 'full' : compositionOf(root.clientWidth);
      if (c !== comp) {
        comp = c;
        root.dataset.comp = c;
        if (hosting()) st.composition = c;
        if (c !== 'glance' && !library) {
          library = mountLibrary(lib, { ui, getStash, prefs: libPrefs, fetch: (u, i) => api.net.fetch(u, i),
            onPick: (s) => { pick(s); setDrawer(false); }, onQueue: (s) => Q.add(s), onNext: (s) => Q.addNext(s), onOpen: openStash });
          lib.append(qbox, now);
          // The column's head row: 02 LIBRARY (the page's) and the Library | Queue switch.
          lib.prepend(h('div', { class: 'fsp-libh', 'data-part': 'fs-head' }, opts.page ? h('h3', { class: 'dash-title fsp-h', 'data-pidx': '02', text: COPY.library }) : '', libseg));
          qv = mountQueue(qbox, { list: Q.list, onPlay: (i) => { Q.play(i); setDrawer(false); }, onNext: Q.next, onRemove: Q.remove, onMove: Q.move,
            onReopen: () => fileV.open() }, ui);
        }
      }
      const gapPx = parseFloat(getComputedStyle(root).columnGap) || 0;
      if (cls === 'desktop' && !libTouched) {
        const narrow = root.clientWidth - LIB_W - gapPx < BAR_ROW_MIN;
        if (narrow && !root.hasAttribute('data-libshut')) { libAuto = true; root.setAttribute('data-libshut', ''); libCaret.setAttribute('aria-expanded', 'false'); }
        else if (!narrow && libAuto) { libAuto = false; setLib(true); }
      }
      const lib1 = c === 'full' && !root.hasAttribute('data-libshut') && !root.hasAttribute('data-an');
      const col = root.clientWidth - (lib1 ? LIB_W + gapPx : 0);
      root.toggleAttribute('data-rows2', c !== 'glance' && (c === 'handheld' || cls === 'portrait' || cls === 'landscape' || col < BAR_ROW_MIN));
      applySplit();
      stageCap();
      kick();
    };
    // Phone portrait (ph-bw0o): a tall video's box stands at most as high as the column has room for once the head,
    // the timeline at its full height and the bar are laid out, so the bar stays on screen. Measured on a resize or
    // a timeline collapse, never per frame.
    const stageCap = () => {
      if (prevCls !== 'portrait') return;
      const cs = getComputedStyle(root), t = cs.gridTemplateRows.split(' ').map(parseFloat), gap = parseFloat(cs.rowGap) || 0;
      if (!root.clientHeight || t.length !== 8 || t.some(Number.isNaN)) return;
      const wave = root.hasAttribute('data-tlshut') ? 0 : parseFloat(cs.getPropertyValue('--fsp-detail')) || 0;
      const fixed = t[0] + t[2] + t[3] + wave + t[5] + t[6] + (t.length - 1) * gap + STAGE_SLACK;
      root.style.setProperty('--fsp-stage-cap', Math.max(MIN_STAGE, Math.floor(root.clientHeight - fixed)) + 'px');
    };
    const ro = new ResizeObserver(recompose);
    if (opts.page) window.addEventListener('resize', recompose);
    ro.observe(root);

    let tlKey = null, durSeen = -1, durFs = -1, heatFor = null;
    function render() {
      const ceil = ceilingOf(api, fields);
      const rt = video.playbackRate || 1, key = [st.script, st.shaped, st.T, ceil.vmax, ceil.spanMm, rt];
      if (!tlKey || key.some((k, i) => k !== tlKey[i])) { tlKey = key; tl.setScript(st.shaped || st.script, st.T, { ...ceil, vmax: ceil.vmax && ceil.vmax / rt, rt }, st.script); }
      tl.setLoop(st.ab);
      const on = act();
      play.icon = on ? 'pause' : 'play';
      play.title = on ? COPY.pauseKey : COPY.playKey;
      prop(play, 'disabled', !on && !ctl.canPlay());
      prop(prevB, 'disabled', !st.scene && !nav.canBack() && !(library && library.canStep(-1)));
      prop(nextB, 'disabled', !nav.canNext() && !(library && library.canStep(1)));
      prop(closeH, 'disabled', !st.scene);
      prop(mClose, 'disabled', !st.scene);
      const noVid = !!st.scene && !st.scene.stream;
      root.toggleAttribute('data-mo', noVid);
      root.toggleAttribute('data-paused', !!st.scene && !on);
      // The center glyph over a video only: in motion only the meter is the stage and the bar's Play is right there (ph-1qs5.11).
      stage.center(st.scene && st.scene.stream && !root.hasAttribute('data-an') && comp !== 'glance' ? (on ? 'pause' : 'play') : null, on ? COPY.pause : COPY.play);
      // Paused, the controls stay (PP3); the stack has its own place, so they never stand in its way.
      stage.keep = !on;
      // The video's title top left with the controls (operator 2026-10-11): the scene's, else the file name without its extension.
      stage.caption = st.scene && st.scene.stream && comp !== 'glance' ? st.scene.title : '';
      rate.label = (video.playbackRate || 1) + 'x';
      if (document.activeElement !== vol.input) vol.value = video.muted ? 0 : video.volume;
      muteB.icon = video.muted ? 'muted' : 'volume';
      muteB.title = video.muted ? COPY.unmuteKey : COPY.muteKey;
      setB.pressed = !!(opts.settings && opts.settings.open);
      syncStack();
      // Playing, the stack is a display: no input, no handles (ph-7ri8); paused it takes input again, and under a touch
      // (no hover to wake it) it and the rail stand at full strength.
      const passive = media && act();
      stack.toggleAttribute('data-passive', passive);
      anchor.toggleAttribute('data-quick-rail-passive', passive);
      if (!passive && stack.hasAttribute('data-awake')) wake(false);
      anchor.toggleAttribute('data-quick-rail-awake', media && ((!passive && coarse.matches) || stack.hasAttribute('data-awake')));
      motion.pressed = st.motion;
      inv.pressed = st.T.invert;
      prop(fullB, 'disabled', noVid);
      fullB.icon = media ? 'unfull' : 'full';
      fullB.title = media ? COPY.fullExit : noVid ? COPY.noVideo : COPY.full;
      if (document.activeElement !== offN.input) offN.value = st.T.offsetMs;
      attr(root, 'data-view', st.view);
      // F3's Open video and Open script land on the head's buttons, or the Media menu's button where it holds them.
      const inMenu = comp === 'handheld';
      for (const [b, k] of [[src.querySelector('.fsp-openv'), 'openVideo'], [src.querySelector('.fsp-opens'), 'openScript']]) {
        if (inMenu) b.removeAttribute('data-search-key'); else attr(b, 'data-search-key', k);
      }
      if (inMenu) attr(mediaB, 'data-search-key', 'openVideo'); else mediaB.removeAttribute('data-search-key');
      tabs.value = st.view;
      const lv = comp === 'handheld' ? (st.view === 'queue' ? 'queue' : 'library') : libView;
      attr(lib, 'data-lv', lv);
      libseg.value = lv;
      if (qv && qSeen !== queue) { qSeen = queue; qv.render(); }
      autoB.pressed = autoplay;
      if (library) library.mark({ now: st.scene ? st.scene.key : null, playing: on, queued: queue.map((e) => e.key) });
      // The handheld Library and Queue views hide the bar (visibility); its Rail button leaves the count too (ph-5wsk.5).
      railB.shown = !(comp === 'handheld' && st.view !== 'player' && !media);
      setText(title, st.scene ? st.scene.title : '');
      setText(nowT, st.scene ? st.scene.title : '');
      nowB.icon = on ? 'pause' : 'play';
      nowB.title = on ? COPY.pause : COPY.play;
      prop(nowB, 'disabled', play.disabled);
      if (head) {
        const libTab = comp === 'handheld' && st.view !== 'player';
        attr(head, 'data-pidx', libTab ? '02' : '01');
        const ht = !libTab ? COPY.player : st.view === 'queue' ? QCOPY.queue : COPY.library;
        setText(head, ht);
        // A narrow phone head ellipsizes it (ph-5u0g.15): the whole word stays one hover away.
        attr(head, 'data-tip', ht);
      }
      prop(stage.empty, 'hidden', !!st.scene);
      prop(mo, 'hidden', !noVid);
      status.set({ text: st.status.text, tone: st.status.tone || null, title: st.status.notes.join('\n') || st.status.text });
    }
    function frame() {
      const m = ctl.mediaNow();
      const d = Number.isFinite(video.duration) ? video.duration * 1000 : st.script ? st.script.durationMs : 0;
      const tt = fmtTime(m) + ' / ' + fmtTime(d);
      setText(time, comp === 'glance' ? tt.replace(/\.\d/g, '') : fmtTime(m));
      setText(rem, '-' + fmtTime(Math.max(0, d - m)));
      if (d !== durSeen) { durSeen = d; time.style.minWidth = fmtTime(d).length + 'ch'; rem.style.minWidth = fmtTime(d).length + 1 + 'ch'; }
      setText(nowM, fmtTime(m));
      // The fullscreen bar is fed in fullscreen only: elsewhere it is not drawn, and setMedia draws a frame.
      if (media) {
        const whole = (t) => fmtTime(t).replace(/\.\d$/, '');
        setText(elT, whole(m));
        setText(durT, whole(d));
        if (d !== durFs) { durFs = d; elT.style.minWidth = durT.style.minWidth = whole(d).length + 'ch'; }
        let buf = 0;
        for (let i = 0, b = video.buffered; b && i < b.length; i++) if (b.start(i) * 1000 <= m + 500) buf = Math.max(buf, b.end(i) * 1000);
        seek.max = d;
        seek.value = m;
        seek.buffered = buf;
        // The seek's track is the script's heat over the video's length, past the limit in --warn (timeline.js heatStops).
        const ceil = ceilingOf(api, fields), hk = [st.script, st.T, ceil.vmax, ceil.spanMm, d];
        if (!heatFor || hk.some((k, i) => k !== heatFor[i])) {
          heatFor = hk;
          const runs = st.script && d > 0 ? heatStops(st.script, st.T, ceil) : [];
          seek.toggleAttribute('data-heat', runs.length > 0);
          seek.track.style.backgroundImage = runs.length ? 'linear-gradient(to right, ' + runs.flatMap((b) =>
            [b.from, Math.min(b.to, d)].map((t) => (b.over ? 'var(--warn)' : b.color) + ' ' + (t / d * 100).toFixed(2) + '%')).join(', ') + ')' : '';
        }
      }
      lastSeek = NaN;
      if (comp && comp !== 'glance') anMount();
      if (comp !== 'glance') tl.frame(m, ctl.trace, analyzer && analyzer.kinetic);
      if (analyzer && comp !== 'glance') {
        analyzer.frame(anShown());
        const fr = analyzer.fit;
        if (fr && fr !== fitSeen) { fitSeen = fr; ctl.fitKinetic(fr.sc, fr.extent); }
      }
      const ceil = ceilingOf(api, fields);
      if (st.script) {
        const sp2 = strokeSpeed(st.shaped || st.script, m, st.T, ceil.spanMm), rt = video.playbackRate || 1;
        sp2.v *= rt;
        const cap = sp2.unit === 'mm/s' && ceil.vmax ? ceil.vmax : 0;
        // Color by speed: the readout carries the legend, the ramp with 0, half and the limit in mm/s (timeline.js speedMax).
        const lim = sp2.unit === 'mm/s' ? tl.speedMax : 0;
        speed.toggleAttribute('data-leg', lim > 0);
        if (lim > 0) [...speedTicks.children].forEach((b, i) => setText(b, String(Math.round(lim * i / 2))));
        setText(speedTxt, Math.round(sp2.v) + ' ' + sp2.unit);
        xform(speedBar, 'scaleX(' + (cap ? clamp(sp2.v / cap, 0, 1) : 0) + ')');
        speed.toggleAttribute('data-over', !!cap && sp2.v > cap);
        attr(speed, 'data-tip', cap && sp2.v > cap ? COPY.speedOver : COPY.speed);
        const at = applyT(posAt(st.shaped || st.script, m), st.T);
        for (const t of [tickI, moI]) { prop(t, 'hidden', false); tickAt(t, at, meterW.get(t.parentNode)); }
      } else {
        setText(speedTxt, '');
        speed.removeAttribute('data-leg');
        xform(speedBar, 'scaleX(0)');
        prop(tickI, 'hidden', true);
        prop(moI, 'hidden', true);
      }
      const pu = realShare(), stale = !!(fields.pos && api.stale(fields.pos));
      for (const t of [tickR, moR]) {
        prop(t, 'hidden', pu == null);
        if (pu != null) tickAt(t, pu, meterW.get(t.parentNode));
        t.classList.toggle('stale', stale);
      }
      hubSeen = hubKey(pu, stale, ceil);
      render();
    }
    // What a frame draws from the hub: the real tick (its share and staleness) and the speed ceiling. The shown
    // analyzer's rows read the hub when api.changed moves (analyzer.js); a hidden one only checks whether its render is current.
    const anShown = () => root.hasAttribute('data-an') && !root.hasAttribute('data-media');
    const realShare = () => (fields.pos ? windowShare(api.value(fields.pos), fields.lo && api.value(fields.lo), fields.hi && api.value(fields.hi)) : null);
    // The real position is drawn only by a meter (glance, motion only): elsewhere a moving rail with no video playing
    // (a pattern) wakes no frame (ph-bw0o).
    const meterShown = () => comp === 'glance' || root.hasAttribute('data-mo');
    const hubKey = (pu, stale, c) => (meterShown() ? pu + ' ' + stale : '') + ' ' + c.vmax + ' ' + c.spanMm;
    let hubSeen = '';
    function poll() {
      if (raf) return;
      if (anShown() || hubKey(realShare(), !!(fields.pos && api.stale(fields.pos)), ceilingOf(api, fields)) !== hubSeen) kick();
      else if (analyzer && comp !== 'glance') analyzer.frame(false);
    }
    const hosting = () => vel.parentNode === stage.media;
    render();
    return {
      fields, render, frame, poll, hosting,
      host() { stage.media.append(vel); st.composition = comp || st.composition; },
      destroy() {
        window.removeEventListener('resize', recompose);
        if (drawerOff) drawerOff();
        menu.open = false;
        for (const t of META) vel.removeEventListener(t, onMeta);
        ro.disconnect();
        mro.disconnect();
        vro.disconnect();
        sro.disconnect();
        clearTimeout(wakeT);
        coarse.removeEventListener('change', onCoarse);
        tl.unmount();
        if (library) library.unmount();
        if (analyzer) analyzer.unmount();
        root.remove();
      },
    };
  }

  return {
    mount,
    dispose() {
      ctl.dispose();
      stopFrames();
      cancelAnimationFrame(raf);
      raf = 0;
      clearTimeout(wake);
      document.removeEventListener('visibilitychange', onVis);
      video.removeAttribute('src');
      video.load();
    },
    setInterp(v) { ctl.setInterp(v); },
    setPlay(v) { ctl.setPlay(v); },
    queue: Q,
    /** Autoplay (prefs autoplay): the settings card's switch and the now-playing chip. */
    autoplay: { get: () => autoplay, set: setAutoplay },
    /** The video's volume, the settings card's phone row (PR12): a set unmutes and is stored as prefs audio. */
    volume: {
      get: () => (video.muted ? 0 : video.volume),
      set(x) { video.volume = clamp(+x || 0, 0, 1); video.muted = false; writePref(api, 'audio', { vol: video.volume, muted: false }); views.forEach((w) => w.render()); },
    },
    get scale() { return ctl.scale; },
    get state() { return ctl.state; },
  };
}

// ---- the settings card's playback rows -------------------------------------

// The rows are the kit's (PR18); this is the playback card's own: the volume row shows on phones only (PR5, PR12).
export const PLAY_CSS = `
:root:not([data-bucket='1'], [data-bucket='2']) .fsp-pset > .fsp-volrow { display: none; }
`;

// [key, label, tip, min, max, step, format]: ranges are prefs.js's repairs; a row without a range is a switch.
const PLAY_ROWS = [
  ['loop', COPY.loop, COPY.loopTip],
  ['loopCount', COPY.loopCount, '', 0, 99, 1, (v) => (v ? v + 'x' : COPY.forever)],
  ['home', COPY.home, COPY.homeTip],
  ['homeAfterMs', COPY.homeAfter, '', 1000, 60000, 500, (v) => (v / 1000).toFixed(1) + ' s'],
  ['homePoint', COPY.homePoint, '', 0, 1, 0.05, (v) => Math.round(v * 100) + ' %'],
  ['homeSpeed', COPY.homeSpeed, '', 0.05, 2, 0.05, (v) => Math.round(v * 100) + ' %/s'],
  ['seekMs', COPY.seekMs, COPY.seekTip, 0, 3000, 50, (v) => (v ? v + ' ms' : COPY.jump)],
  ['autoLatency', COPY.auto, COPY.autoTip],
];

/**
 * The settings card's playback rows (PR18, the kit's rows: label, control, value chip; switches for the toggles);
 * -> unmount(). onChange(partial) on commit. volume: {get(), set(v)}, the player's, drawn as the phones' volume row;
 * autoplay: {get(), set(on)}, the Autoplay switch. ui: api.ui.
 */
export function mountPlay(el, { ui, value, onChange, volume = null, autoplay = null }) {
  let v = { ...value };
  const box = ui.rows({ title: COPY.playHeading, class: 'fsp-pset' });
  box.prepend(h('style', { text: PLAY_CSS }));
  for (const [key, label, tip, min, max, step, format] of PLAY_ROWS) {
    const set = (x) => { v = { ...v, [key]: x }; onChange({ [key]: x }); };
    const control = min == null ? ui.switch({ value: !!v[key], onChange: set }) : ui.slider({ min, max, step, format, value: v[key], onChange: set });
    box.append(ui.row({ label, control, tip }));
  }
  if (autoplay) {
    // ph-1qs5.9: Autoplay, its own pref (prefs autoplay), the queue's.
    box.append(ui.row({ label: QCOPY.autoplay, tip: QCOPY.autoplayTip, control: ui.switch({ value: !!autoplay.get(), onChange: (on) => autoplay.set(on) }) }));
  }
  if (volume) {
    const vol = ui.slider({ min: 0, max: 1, step: 0.05, format: (x) => Math.round(x * 100) + ' %', value: volume.get(), onInput: (x) => volume.set(x) });
    box.append(ui.row({ label: COPY.volume, control: vol, class: 'fsp-volrow' }));
  }
  el.append(box);
  return () => box.remove();
}
