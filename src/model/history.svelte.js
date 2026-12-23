/**
 * history.svelte.js -- 256 setting writes this session made, undoable, and
 * Revert changes to the connect-time baseline (DESIGN §10.13).
 *
 * Constraints:
 * - Undo, redo and revert are machine writes: they go through writeSetting and
 *   the confirm gate a user's edit takes, so the four-state ladder and NACK
 *   handling apply unchanged. History records on the settle hook only.
 * - Revert skips every hazard write (needs a confirm, destructive, a run
 *   switch, a secret) and names it; a refused write is reported, never retried.
 * - Run switches are actions, not history: never recorded, Revert names them.
 * - An undo or redo refuses when the machine's value is no longer the one the
 *   entry left (it would overwrite a newer change).
 * - Baseline: the reported values when the catalog is ready and the link is
 *   live, a field first written after that adds its own before. Kept through a
 *   visibility idle and a retry; cleared when the catalog goes away or the hub
 *   identity or catalog etag differs from the baseline's.
 */
import { untrack } from 'svelte';
import { FIELD_ROLE } from '../../../Valence/clients/js/index.js';
import { machine } from './machine.svelte.js';
import { tierGate } from './tier.js';
import { writeSetting, setSettledHook, shadowOf, displayValue, STATUS } from './shadow.svelte.js';
import { reportedValue, isFieldEnabled } from './settings.js';
import { settingNeedsConfirm, confirmCopy } from './actions.js';
import { labelFor } from './format.js';
import { askConfirm, confirmUi } from '../ui/confirm.svelte.js';
import { sameValue } from './merge.js';
import { pushEntry, planRevert, fillBaseline, MAX } from './history.js';

export { MAX };

/** entries: oldest first. redo: the undone ones, newest undo last. msg: the one status line. */
export const history = $state({ entries: [], redo: [], msg: '', busy: false, baselined: false });

let baseline = null;
let baseKey = '';
let msgTimer = null;
let nextId = 1;
let fillTimer = null;
const fieldOf = new Map();   // entry id -> the field written; a catalog rebuild never strands an entry

const RUN_ROLES = new Set([FIELD_ROLE.pattern_running, FIELD_ROLE.advgen_running]);
const isSecret = (f) => !!(f.flagBits && f.flagBits.secret);
const settings = () => ((machine.catalog.model && machine.catalog.model.fields) || [])
  .filter((f) => !f.readOnly && f.writeChannel != null && f.settingKey != null && !isSecret(f));
// Why Revert leaves a field alone, or '' when it writes it.
function hazard(f, from, to) {
  if (RUN_ROLES.has(f.role)) return 'run switch';
  if (trialHeld(f)) return 'on trial';
  return settingNeedsConfirm(f, from, to) ? 'needs a confirm' : '';
}
// RFC-099: the field's newest entry was a trial write and some trial is still pending on the machine.
function trialHeld(f) {
  const last = [...history.entries].reverse().find((e) => e.uid === f.uid);
  if (!last || !last.trial) return false;
  const bits = (machine.catalog.model && machine.catalog.model.byRole.get(FIELD_ROLE.meta_trial_pending)) || [];
  return bits.some((b) => { const s = machine.samples[b.channelId]; return !!(s && s[b.name]); });
}
/** The one status line (history.msg, readable app-wide); clears itself after 8 s. */
export function say(m) {
  history.msg = m;
  clearTimeout(msgTimer);
  if (m) msgTimer = setTimeout(() => { history.msg = ''; }, 8000);
}
const currentOf = (f) => reportedValue(f, machine.samples[f.channelId]);

/** Why a write would not leave right now; '' when it would. */
export function whyNot(f) {
  if (machine.link.phase !== 'live') return 'no hub link';
  const e = machine.catalog.entries.find((x) => x.id === f.writeChannel);
  if (!e) return 'session not authorized';
  const tier = tierGate(e, f.settingKey, undefined, machine.link.roles);
  if (tier) return tier;
  if (!isFieldEnabled(f, machine.samples[f.channelId])) return 'disabled by the machine';
  return '';
}

const fill = () => {
  baseline = fillBaseline(baseline, settings().map((f) => ({ uid: f.uid, cur: currentOf(f) })));
  history.baselined = true;
};

function onSettled({ field, before, after, trial, via, id }) {
  if (isSecret(field) || RUN_ROLES.has(field.role)) return;
  if (via === 'undo' || via === 'redo') {
    const [from, to] = via === 'undo' ? [history.entries, history.redo] : [history.redo, history.entries];
    const i = from.findIndex((e) => e.id === id);
    if (i >= 0) to.push(...from.splice(i, 1));
    return;
  }
  if (baseline && before !== undefined && !(field.uid in baseline)) baseline[field.uid] = before;
  history.redo.length = 0;
  const e = pushEntry(history.entries, { id: nextId, uid: field.uid, label: labelFor(field), before, after, t: Date.now(), trial: !!trial });
  if (e) { fieldOf.set(e.id, field); if (e.id === nextId) nextId++; }
  const kept = new Set([...history.entries, ...history.redo].map((x) => x.id));
  for (const k of fieldOf.keys()) if (!kept.has(k)) fieldOf.delete(k);
}
setSettledHook(onSettled);

/** The write's shadow once it leaves pending, or whatever it holds after 3.2 s. */
async function outcome(field) {
  for (let i = 0; i < 80; i++) {
    const sh = shadowOf(field);
    if (sh && sh.status !== STATUS.pending && sh.status !== STATUS.overdue) return sh;
    await new Promise((r) => setTimeout(r, 40));
  }
  return shadowOf(field);
}

async function replay(e, via) {
  const f = fieldOf.get(e.id);
  const why = f ? whyNot(f) : 'not in this catalog';
  if (why) { say(e.label + ': ' + why); return false; }
  const to = via === 'undo' ? e.before : e.after;
  const stale = () => !sameValue(currentOf(f), via === 'undo' ? e.after : e.before);
  if (stale()) { say(e.label + ': changed since'); return false; }
  const from = displayValue(f, machine.samples[f.channelId]);
  if (settingNeedsConfirm(f, from, to)) {
    if (!(await askConfirm(confirmCopy(f, to)))) return false;
    if (stale()) { say(e.label + ': changed since'); return false; }
  }
  writeSetting(f, to, { trial: e.trial, hist: { via, id: e.id } });
  const sh = await outcome(f);
  if (sh && sh.status === STATUS.fault) { say(e.label + ': ' + sh.error); return false; }
  say('');
  return true;
}

// One replay at a time: a second Ctrl+Z before the first echo would undo the same entry twice.
const once = (fn) => async (...a) => {
  if (history.busy) return false;
  history.busy = true;
  try { return await fn(...a); } finally { history.busy = false; }
};

/** Undo the newest entry, or entry `id`. */
export const undo = once((id) => {
  const e = id == null ? history.entries[history.entries.length - 1] : history.entries.find((x) => x.id === id);
  return e ? replay(e, 'undo') : false;
});

export const redo = once(() => {
  const e = history.redo[history.redo.length - 1];
  return e ? replay(e, 'redo') : false;
});

const revertItems = () => settings().map((f) => {
  const cur = currentOf(f);
  return { f, uid: f.uid, label: labelFor(f), cur, hazard: (to) => hazard(f, cur, to) };
});

/** The field an entry wrote, for formatting its values. */
export const fieldOfEntry = (id) => fieldOf.get(id);

/** What Revert changes would do now: { send, skipped } (the confirm's count and the skipped names). */
export const revertPlan = () => (baseline ? planRevert(baseline, revertItems()) : { send: [], skipped: [] });

/**
 * Write every changed, non-hazard setting back to its baseline value.
 * @returns {Promise<{sent: number, skipped: string[], refused: string[]} | null>} null without a baseline
 */
export const revertAll = once(async () => {
  if (!baseline) return null;
  const items = revertItems();
  const { send, skipped } = planRevert(baseline, items);
  const refused = [], sent = [];
  for (const s of send) {
    const f = items.find((i) => i.uid === s.uid).f, why = whyNot(f);
    if (why) { refused.push(labelFor(f) + ': ' + why); continue; }
    writeSetting(f, s.to);
    sent.push(f);
  }
  let n = sent.length;
  const waiting = [];
  for (const f of sent) {
    const sh = await outcome(f);
    if (sh && sh.status === STATUS.fault) { refused.push(labelFor(f) + ': ' + sh.error); n--; }
    else if (sh && (sh.status === STATUS.pending || sh.status === STATUS.overdue)) waiting.push(labelFor(f));
  }
  say([n ? 'Reverted ' + n : 'Nothing reverted', skipped.length && 'Skipped: ' + skipped.join(', '),
    refused.length && 'Refused: ' + refused.join(', '), waiting.length && 'Still waiting: ' + waiting.join(', ')].filter(Boolean).join('. '));
  return { sent: n, skipped, refused, waiting };
});

$effect.root(() => {
  $effect(() => {
    const phase = machine.link.phase, ready = machine.catalog.ready;
    const id = machine.link.hubIdentity;
    const key = (id ? id.hub_instance_id ?? id.hub_name : '') + '|' + machine.catalog.etag;
    untrack(() => {
      if (!ready || (baseline && key !== baseKey)) {
        baseline = null;
        history.baselined = false;
        clearTimeout(fillTimer);
        history.entries.length = 0;
        history.redo.length = 0;
        say('');
        fieldOf.clear();
      }
      if (ready && phase === 'live') {
        if (!baseline) baseKey = key;
        fill();
        clearTimeout(fillTimer);
        fillTimer = setTimeout(fill, 2000);
      }
    });
  });
});

// Ctrl+Z / Ctrl+Shift+Z: not in a text field or an editor that owns its undo.
// Those handle the key and preventDefault, so the check runs after them.
function onKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== 'z') return;
  setTimeout(() => {
    if (e.defaultPrevented || confirmUi.req || document.querySelector('.edit-ops')) return;
    const t = e.target;
    if (t && t.closest && t.closest('.graph, textarea, [contenteditable]:not([contenteditable=false]), input:not([type=range],[type=checkbox],[type=radio],[type=button])')) return;
    (e.shiftKey ? redo : undo)();
  });
}
if (typeof window !== 'undefined') window.addEventListener('keydown', onKey);
