<script>
  /**
   * ProvisionWizard.svelte: the `wizard` pattern (RENDERING §10) over the
   * provisioning category, in the overlay region (§9).
   *
   * Constraints:
   * - Steps come from wizard/steps.js, never a per-hub page (§11).
   * - Every control is Field or ActionField, so each keeps the §8.1 ladder
   *   and its gray reasons. This file never holds a value.
   * - Next and Done write the step's settings back as shown, through the same
   *   writeSetting: that is what marks an untouched default as set on the hub.
   *   A gated setting, or one whose write needs a confirm, is left alone.
   *   Close, Back and the step buttons write nothing.
   * - No scrim, no inert, no focus trap: the top strip's stop stays reachable
   *   by pointer and by Tab mid-ceremony (§8.4 stop row).
   * - Closing hands back to the normal UI; the same fields live on their
   *   category page, and writes still in flight stay visible there.
   * - A host (the BLE setup flow) may pass onact, which hears every action
   *   press, and note, one status line it owns: the join outcome in words.
   */
  import { tick } from 'svelte';
  import { rise } from './motion.js';
  import Field from './Field.svelte';
  import ActionField from './ActionField.svelte';
  import { WIDGET } from '../model/settings.js';
  import { machine } from '../model/machine.svelte.js';
  import { statusOf, partsOf, displayValue, writeSetting, STATUS } from '../model/shadow.svelte.js';
  import { settingNeedsConfirm } from '../model/actions.js';
  import { whyNot } from '../model/history.svelte.js';
  import { wizardSteps, confirmable } from './wizard/steps.js';
  import { confirmUi } from './confirm.svelte.js';

  let { category, onclose, onact = null, note = null } = $props();

  const steps = $derived(wizardSteps(category));
  let at = $state(0);
  const idx = $derived(Math.min(at, Math.max(0, steps.length - 1)));
  const step = $derived(steps[idx] || null);
  const last = $derived(idx === steps.length - 1);

  const REASON = {
    [STATUS.fault]: 'A write was refused or unanswered',
    [STATUS.overdue]: 'Still waiting for the machine',
    [STATUS.pending]: 'Waiting for the machine',
  };
  function stepStatus(s) {
    const all = s.fields.flatMap(partsOf).map(statusOf);
    return [STATUS.fault, STATUS.overdue, STATUS.pending].find((x) => all.includes(x)) || STATUS.confirmed;
  }
  const status = $derived(step ? stepStatus(step) : STATUS.confirmed);

  let card = $state(null);
  $effect(() => {
    const opener = document.activeElement;
    return () => { if (opener && opener.isConnected) opener.focus(); };
  });
  $effect(() => {
    void idx;
    tick().then(() => card?.focus());
  });

  const shownOf = (f) => displayValue(f, machine.samples[f.channelId]);
  const confirms = $derived(step ? step.fields.flatMap(partsOf).filter((f) => confirmable(f) && !whyNot(f)
    && shownOf(f) != null && !settingNeedsConfirm(f, shownOf(f), shownOf(f))) : []);
  function confirmStep() { for (const f of confirms) writeSetting(f, shownOf(f)); }

  function go(d) { at = idx + d; }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape' && !confirmUi.req) onclose(); }} />

<div class="wizard" bind:this={card} in:rise role="dialog" tabindex="-1" aria-labelledby="wz-title">
  <header>
    <h2 id="wz-title">{category.label}</h2>
    {#if step}<span class="count mono">Step {idx + 1} of {steps.length}</span>{/if}
  </header>

  {#if !step}
    <p class="note">Nothing to set up on this hub</p>
  {:else}
    <ol class="rail">
      {#each steps as s, i (s.id)}
        <li class:on={i === idx}>
          <button type="button" class="og-btn sm" data-shadow={stepStatus(s)} aria-current={i === idx ? 'step' : undefined}
                  onclick={() => (at = i)}>{s.title}</button>
        </li>
      {/each}
    </ol>
    <h3>{step.title}</h3>
    <div class="body">
      {#each step.fields as f (f.uid)}
        {#if f.widget === WIDGET.action}<ActionField action={f} {onact} />{:else}<Field field={f} />{/if}
      {/each}
    </div>
    {#if note}<p class="status" role="status" data-phase={note.phase}>{note.text}</p>
    {:else if REASON[status]}<p class="status" role="status">{REASON[status]}</p>
    {:else if confirms.length}<p class="status">{last ? 'Done' : 'Next'} sets these values as shown</p>{/if}
  {/if}

  <div class="acts">
    <button type="button" class="og-btn" onclick={onclose}>Close</button>
    {#if step && idx > 0}<button type="button" class="og-btn" onclick={() => go(-1)}>Back</button>{/if}
    {#if step && !last}
      <button type="button" class="og-btn primary" onclick={() => { confirmStep(); go(1); }}>Next</button>
    {:else if step}
      <button type="button" class="og-btn primary" onclick={() => { confirmStep(); onclose(); }}>Done</button>
    {/if}
  </div>
</div>

<style>
  /* ConfirmLayer's band, one layer under it so a confirm raised from a step
     sits on top; below the top strip (z 30), so its stop is never covered. */
  .wizard {
    position: fixed;
    z-index: 28;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(calc(100vw - 2 * var(--gap)), 560px);
    max-height: 60dvh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: var(--sp-3);
    padding: var(--gap);
    background: var(--bg-raised);
    border: 1px solid var(--line-2);
    border-radius: var(--radius);
    box-shadow: 0 8px 40px rgba(0, 0, 0, .6);
  }
  header { display: flex; align-items: baseline; justify-content: space-between; gap: var(--sp-3); }
  h2 { margin: 0; font-size: 1rem; color: var(--ink-hi); }
  h3 { margin: 0; font-size: .8rem; text-transform: uppercase; letter-spacing: .08em; color: var(--ink-dim); }
  .count { color: var(--ink-faint); font-size: .8rem; }
  .note, .status { margin: 0; color: var(--ink-dim); font-size: .875rem; }
  .status[data-phase='fault'] { color: var(--warn-ink); }
  .status[data-phase='settled'] { color: var(--reality); }
  .rail { display: flex; flex-wrap: wrap; gap: var(--sp-3); margin: 0; padding: 0; list-style: none; }
  .rail li.on .og-btn { color: var(--ink-hi); border-color: var(--line-3); }
  .body { display: grid; gap: var(--sp-4); }
  .acts { display: flex; gap: var(--sp-3); justify-content: flex-end; }
  .acts button { min-height: var(--tap); min-width: var(--tap); padding: 0 var(--sp-5); }
</style>
