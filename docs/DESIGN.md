# Phosphor -- the reference Valence client & widget system

> Home of Phosphor's design rulings; rulings that predate the 2026-09-21
> rename stand. The predecessor firmware is frozen and never cited: no file
> here names it, and a pointer to what exists now replaces any citation of it
> (Nucleus `.claude/rules/governance.md` §6, amendment 2026-10-03).

Wire truth stays in the Valence repo (sibling checkout, pinned by
`valence.pin`); this document is everything above the wire -- the
client/widget architecture (`governance.md` C-1: this is that fact's one
home).

## 1. What Phosphor is

The first-party Valence client -- a Tauri 2 application whose UI core doubles
as a community framework -- plus the widget/plugin system that lets the
experience be upgraded per-capability without ever bloating the standard.

Goals, in priority order:
1. **Compatible with every Valence hub** -- any conformant hub gets a
   complete, correct, safe UI with zero Phosphor knowledge of the machine.
2. **Gold-standard full experience** for capabilities that have earned it
   (Kinetic planning, fray-d's Advanced pattern generator, the Nucleus
   telemetry set).
3. **User-controlled customization** -- widget upgrades are visible, optional,
   swappable, and user-installable.
4. **The standard grows by proof** -- community widgets earn promotion the way
   protocol changes earn RFC numbers.

## 2. The Prime Rule (operator ruling, 2026-07-27)

> **Plugins add features through Valence, not around it. If a plugin needs
> something that isn't part of Valence, that thing gets implemented -- in the
> protocol or the firmware -- at that point.**

Consequences, all deliberate:
- The plugin API surface IS the Valence model: the catalog, the shadow store
  (reported state in, intents out, pending -> echo-confirmed lifecycle), the
  event stream, and roles. No socket access, no side channels, no HTTP
  backdoors.
- Ground-truth doctrine (`.claude/rules/webui.md`) holds structurally: a
  plugin cannot lie about machine state because it never owns state -- it
  renders the shadow store and submits intents like everyone else.
- A plugin hitting a protocol gap is the discovery mechanism for the next
  RFC -- the client-side twin of the spec-gap ritual.

## 3. The three tiers

**Tier 0 -- generic catalog renderer (the floor).** Renders ANY advertised
channel from catalog metadata alone: layout fields -> readouts, schema keys ->
typed setting cards, options -> selects, `option_access` -> role gating, safety
exemptions honored. Never removed, never machine-specific. This tier is the
conformance claim "works with every hub" and is the client-side floor of the
Valence repo's `spec/RENDERING.md` derivation chain (catalog entry ->
category -> rank -> archetype -> widget pattern -> region -> page).

**Tier 1 -- standard widgets (the earned set).** Rich widgets that BIND TO
REGISTERED ROLES, not machines or raw channel ids -- a role (the registry's
`field_roles`, e.g. `window.min`) is ecosystem-wide and never renumbered, so
binding on role is machine-agnostic by construction, and survives a channel
being renumbered or reshaped. **As implemented, this is stronger than the
original channel-id proposal:** Phosphor's heroes (`src/ui/heroes.js`,
`claimRoles()` in `src/model/roles.js`) declare `require`/`optional` role
sets; a hero whose required roles are not all advertised declines silently
and its fields fall through to Tier 0. The standard grows widgets, never
requirements.

Founding set (operator-ratified 2026-07-27), current implementation:
| Widget | Binds to |
|---|---|
| Rail hero + telemetry chart | motion telemetry/window/command roles (`RailWidget.svelte`) + motion STATE channel (`TelemetryChart.svelte`) |
| Safety bar + anomaly log | safety STATE, motion-anomaly EVENT (`TopStrip.svelte`, `LogPane.svelte`'s anomaly tab) |
| Plan strip | plan-strip channel (`PlanStrip.svelte`); Kinetic tuning itself still renders through the generic Tier-0 settings cards -- no dedicated tuning widget exists yet |
| fray-d Advanced generator panel | pattern role family (running/select/speed/depth/stroke/sensation) + preset store (`PatternWidget.svelte`) |

*(A Tier-1 binding is to a role or channel's registered IDENTITY, which
survives renumbering, not to a number restated here. The machine's own
channel allocation is the `ch::` namespace in Nucleus
`flagship_p4/src/hub/ValenceCatalog.h`.)*

```mermaid
flowchart TB
    start(["Start: client connects,\nfetches the catalog"]):::startNode
    core["Valence core\ncatalog + shadow store -- the Prime Rule boundary\n(§2: plugins reach the machine ONLY through this)"]
    t0["Tier 0 renders the channel\ngeneric: metadata alone, never machine-specific"]
    check1{"Does a Tier-1 widget\nbind this channel's identity?"}
    t1["Tier 1 widget replaces\nthe generic rendering for that channel"]
    check2{"Shell present, and a\nTier-2 plugin claims it?"}
    t2["Tier 2 plugin widget renders instead\n(user's explicit choice)"]
    absent["Tier-1/2 widget absents itself\ngracefully -- costs nothing"]
    promo["Promotion PR:\nplugin proven in the community list"]

    start --> core --> t0
    t0 --> check1
    check1 -->|"yes"| t1
    check1 -->|"no: channel not advertised"| absent
    t1 --> check2
    check2 -->|"yes"| t2
    check2 -->|"no"| t1
    t2 -.->|"community-proven, becomes standard"| promo
    promo -.->|"folds into"| t1
    absent -.->|"catalog gains the channel later"| check1

    classDef startNode fill:#2b6cb0,color:#fff,stroke:#2b6cb0,stroke-width:2px
```

Reading the diagram: the two decision diamonds are re-evaluated per channel,
not once per session -- a page with ten advertised channels walks this flow
ten times, independently, every catalog refresh. The dashed edges are the two
loops that close the system: a plugin earning its way into the standard
(bottom), and a channel that was absent showing up in a later firmware and
being picked up automatically (left).

## 4. The widget contract

A widget declares:
- `binds`: registered role(s) and/or channel id(s) it upgrades (`require` /
  `optional` in `heroes.js`'s registry);
- `renders`: the slot it fills -- realized in code as `zone: 'instrument' |
  'card'` (`heroes.js`): `instrument` is pinned chrome in the hero strip,
  `card` is an ordinary dashboard card the generic grid lays out and
  reorders. Tier 2 plugins compose into the same slots Tier 0 already builds
  instead of fighting it;
  *(Superseded 2026-09-26 by §10.2: every widget, plugin widgets included, is a
  placeable control on the builder grid. The two zones describe today's code
  until phase (c) lands.)*
- what it receives: a scoped view of the shadow store for its channels/roles
  + the catalog entries it bound;
- what it may do: submit intents (queued through the core's pending->echo
  lifecycle), subscribe to events, persist per-widget user settings.

Trust model: plugins run as trusted code (community-review culture), but the
API is deliberately narrow enough -- store-scoped, no socket, no global DOM
contract -- that sandboxing can be added later without breaking conformant
plugins. Anything a plugin "needs" beyond this is a Prime Rule event (§2).

**Freeze discipline:** the moment the first external plugin exists, the
widget API is frozen the way Valence's `hub.hpp`/`client.hpp` are frozen
(governance C-6): additive evolution only, versioned, never breaking. Design
it small and boring. The v1 contract, with the freeze candidate marked,
is [PLUGINS.md](PLUGINS.md); the trigger is tracked on the board.
*(Re-timed 2026-09-26: the freeze also waits for the builder's control
contract, §10.2, because plugin widgets change shape under it.)*

## 5. Compliance testing -- the sim modes

History: the sim's catalog was previously reduced/diverged from the device
specifically to exercise the UI's generic rendering. Ruling: that was the
wrong mechanism -- it left the primary test surface permanently degraded and
let the committed fixture drift from reality (dev board ruling, 2026-07-27).

The replacement -- **catalog profiles as a sim flag**:
- `--profile device` (DEFAULT): full device fidelity -- the complete Nucleus
  catalog incl. plan-strip, power, kinetic-diag, motion-anomaly, and
  `raw_10um`. What Phosphor develops against; what the committed fixture is
  captured from.
- `--profile alien`: a deliberately weird conformant hub -- unknown vendor
  channels, odd units, sparse metadata, missing niceties, hostile-but-legal
  catalog shapes. Tier 0 proves genericity here; Tier 1 proves graceful
  absence here.
- `--profile minimal`: the smallest conformant catalog -- the "any hub at
  all" floor.

Test mapping: fixture + Tier-1 tests <-> `device`; genericity/compliance
tests <-> `alien` + `minimal`.

**(planned)** `Nucleus/sim/neutrino` has no `--profile` flag yet
[verified 2026-10-03 -- `git grep -- --profile sim` in Nucleus is empty];
treat the profile flags and the per-channel sim-coverage gap as unverified
until it does. Current state: the dev board (`bd`, prefix `ph-` here;
Nucleus's own board for the sim side).

> DEMO-CANDIDATE: `Nucleus/sim/neutrino --profile minimal` next to
> `--profile device`, same client, to show the "any hub at all" floor and the
> full reference machine side by side -- the portability claim made concrete.

## 6. Architecture notes

- **Verified against the current tree (2026-09-25):** there is no `core/`
  kernel directory. `src/model/` (the shadow store, connection, roles,
  settings) imports the protocol layer directly and live from the sibling
  checkout (`../Valence/clients/js/index.js` and friends) -- there is no
  local copy or package boundary between the two. The existing widgets
  (`src/ui/`, `src/ui/hero/`, `src/ui/widgets/`) are the Tier-1 exemplars.
- Tauri 2 shell owns: plugin discovery/loading ([PLUGINS.md](PLUGINS.md)),
  the community plugin list (planned), updates, multi-hub connections
  (SPEC §13.8 UDP discovery -- `src-tauri/src/discovery.rs` -- + manual host entry; **not
  mDNS**), and whatever the
  embedded-UI ruling (§8) leaves to it.
- **Hubs pane Scan: UDP discovery first, Bluetooth fallback** (operator
  ruling 2026-10-02 on RFC-046; no mDNS, RFC-072 ruling 2026-10-01). The
  §13.8 probe lists every reply; only an empty LAN result runs the BLE scan.
  One row per hub, marked `LAN` or `BLE`; a hub found both ways is one row
  keyed by `hub_instance_id`, connecting over LAN. Restated 2026-10-03:
  "Bluetooth as an in-UI backup and a second scan after LAN fails." Scan
  runs the 1.5 s LAN probe, then on no reply the BLE scan, appending its
  rows; Scan Bluetooth stays as the manual backup for a config-mode hub
  (BLE only, SPEC §13.4.1) beside a WiFi hub. The launch probe is LAN only.
- **Bluetooth is setup and discovery only** (RFC-121, SPEC §13.4). A BLE
  session opens only to a hub whose scan response says config mode
  (`connectBle` refuses any other). A normal-mode advertisement is a hint:
  its endpoint tail (`advEndpoint`, `src/shell/ble-adv.js`; private and
  link-local addresses only) is dialed over WS like a typed address, and the
  hub is who its WELCOME's `hub_instance_id` says. A row with WiFi clear
  outside config mode reads "offline, reconnecting" with Connect off. There
  is no BLE-to-WS upgrade and no fallback to BLE.
- **The catalog cache** (`src/model/catalog-cache.js`, SPEC §8.6): catalog
  bytes keyed by etag in IndexedDB (memory in the mini build), and per hub
  the etag of its machine catalog and of its provisioning catalog. A
  config-mode session (a BLE link, or WELCOME identity `config_mode`) writes
  only the setup pointer: it never sets, clears or presents the machine's
  etag, is never recorded in the vault, and renders as "needs setup" on the
  connecting page, never as the machine. The pre-RFC-121 localStorage cache
  moves in once at start, and so do the vault's hex catalog entries (once
  IndexedDB is open; `migrateVault`). The vault pins the catalog of each
  machine it recorded, so it outlives the hub pointers.
- **Set up a machine** (ph-e8f2, ph-ad5x; RFC-114 draft, RFC-121). Only a
  hub in config mode is "needs setup" (`needsSetup`,
  `src/shell/ble-setup.js`) and listed; a row's one action is Set up. The
  Hubs pane's Set up a machine (or a row's Set up) opens `SetupFlow.svelte`:
  BLE connect, a bare PAIR_REQ asking `configure`, the "Press Pair on the
  machine" prompt while the ask is pending (120 s, then "ask again"; a
  claimed hub in config mode answers only after that press), then the
  network picker or ProvisionWizard over the `setup` category with
  `provision` actions waiting the §13.9 join timeout and reporting the
  outcome in words in place (`src/model/provision.js`; a refused join is
  retried without reconnecting). On a hub holding saved networks, none
  connected, the step opens on "Can't reach <SSID>, retrying, or set up a
  different network". On the ECHO the token is stored for the WS origin too
  and the flow keeps looking until it connects or is closed: the ECHO's
  endpoint, UDP discovery by `hub_instance_id`, then the advertised
  endpoint (connected once without the token, verified by
  `hub_instance_id`, then with it). Past 30 s the line reads "Found at <ip>,
  not reachable" or "Not on WiFi yet, still looking". Credentials live only
  in the wizard's payload inputs and the one INTENT.
- The UI kernel stays publishable as the community "webui framework" project
  regardless of §8's outcome.

## 7. Sequencing

The ladder, description only -- status for each item lives on the dev board
(`bd`, prefix `ph-`), never restated here:

1. **Sim fidelity** -- `--profile device` at full catalog; fixture capture;
   `alien`/`minimal` profiles (§5).
2. **Widget interface extraction** -- formalize the contract from the
   founding widgets; Tier 0/1 split explicit in the codebase.
3. **Tauri 2 shell** -- shell ships (`src-tauri/`, vendored
   `tauri-plugin-blec` at `src-tauri/vendor/tauri-plugin-blec/`, Android
   target), plugin loader and two example Tier-2 plugins
   ([PLUGINS.md](PLUGINS.md)).
4. **API freeze + docs** -- widget contract documented, versioned, frozen;
   community plugin list opened. *(Re-timed 2026-09-26: after the builder's
   control contract, §10.2.)*
5. Embedded-UI ruling (§8) executed wherever it lands.

## 8. RULED (operator, 2026-07-27) -- delivery vehicles

**Serving a UI is a hub capability, never a requirement** (Valence RFC-043).
One Svelte client kernel, three delivery vehicles, tiers orthogonal to
delivery:

- **Embedded (hubs with the capability):** a thin client exposing ALL
  controls at Tier 0+1 -- the machine-served page, zero-install from any
  browser on the LAN, doubles as the emergency surface (tokenless e-stop is
  role-exempt by design). Nucleus (P4) carries the role.
  *(Amended 2026-09-26, §10.7: the hub-served page is the BACKUP delivery;
  parity with the shell may break. "ALL controls" now means every field
  stays reachable per RENDERING §12, not that every shell feature ships.)*
- **Hosted (the universal path):** a canonical community-hosted instance of
  the same client, served over **plain http** (deliberate -- see landmine
  below), for hubs that cannot or should not serve assets. The
  underpowered-reference-hardware hub is the motivating first-class target:
  limited, mediocre, fully legitimate -- "just because you don't have the
  capability to host HTTP doesn't mean you should suffer."
- **Shell (Tauri 2, the premium tier):** same bundle in a native frame,
  buying back what browsers confiscate: UDP hub discovery (SPEC §13.8,
  `src-tauri/src/discovery.rs` -- no web page can ever do this), no
  mixed-content wall, Tier 2 plugin loading from disk, and non-WS transports
  (Valence over BLE GATT, presented to the shared session code as a
  WebSocket-shaped transport -- `src/shell/ble-ws.js`, RFC-043's hub-side
  twin).

**Recorded landmine -- PWA is NOT a delivery vehicle.** PWAs require https to
install, and an https origin cannot open `ws://` to a LAN hub
(mixed-content). Until/unless hubs speak wss (TLS on ESP32-class hardware =
cert pain, explicitly not planned), the browser story is the plain-http
hosted page and the embedded page -- both of which work everywhere, including
iOS Safari. Nobody promises a PWA. If browsers eventually strangle
plain-http pages, the Shell is the pre-built exit.

```mermaid
flowchart TB
    start(["Start: a conformant Valence hub\n(WS live; BLE GATT + UDP discovery\nare the shell's transport story)"]):::startNode

    q1{"Can/should this hub\nserve UI assets?"}
    embedded["Embedded delivery\nTier 0+1, WS-only\nserved from the hub's own flash\ndoubles as the e-stop surface"]
    hosted["Hosted delivery\nTier 0+1, WS-only, plain http\none community URL\n(hubs with no serving capability)"]
    shell["Shell delivery (Tauri 2)\nTier 0+1+2\nWS or BLE GATT (ble-ws.js)\nUDP discovery, disk-loaded plugins"]

    start --> q1
    q1 -->|"yes"| embedded
    q1 -->|"no"| hosted
    start -.->|"premium tier,\nworks against ANY hub"| shell

    embedded -->|"QR code"| shell
    hosted -->|"QR code"| shell

    pwa["PWA"]:::deadend
    shell -.->|"https install requirement blocks\nws:// to a LAN hub (mixed-content)"| pwa

    classDef startNode fill:#2b6cb0,color:#fff,stroke:#2b6cb0,stroke-width:2px
    classDef deadend fill:#742a2a,color:#fff,stroke:#742a2a,stroke-dasharray: 4 3
```

Reading the diagram: the dashed edge into Shell says it is reachable
independent of the embedded/hosted decision -- any hub, WS or BLE, can be
opened directly from the Shell without going through a web page first. The
dashed edge into PWA is the recorded dead end: not a delivery path, a
landmine to not step on.

**The delivery accord (operator-blessed, 2026-07-27):** one Svelte kernel,
shipped two ways. The Phosphor app (Tauri; Android APK -- confirmed live in
this tree, `src-tauri/tauri.conf.json`'s `android` block + `src-tauri/icons/
android/` -- plus desktop installers; Play Store bans adult apps,
distribution is direct) is the canonical, feature-complete client:
BLE+WS, UDP discovery, Tier 2 plugins (planned), mobile-first per the
audience map (mainstream = mobile app; power users = desktop + MFP;
Intiface/VR = desktop streamer + mobile/hardware remote; owners of
underpowered reference hardware = the audience Valence exists to serve). The
embedded/hosted page is the same bundle built WS-only at Tier 0+1 -- served
from capable hubs' flash and from one community URL; it is the zero-install
onramp, guest/iOS surface, and emergency stop. The faces cross-promote (page
-> QR -> app). Divergence between targets is build configuration, never
code. The bar: discovery just works, the mobile app just works -- and if an
iOS store listing ever becomes possible, it just works too (the Tauri iOS
target stays buildable; no promises on Apple).
*(Amended 2026-09-26, §10.7: "divergence is build configuration, never code"
no longer binds where the served page lacks the host capability: window
chrome, the builder, the embedded buttplug server and plugins may be shell
code. "Mobile-first" is under review while the mobile layout is unresolved,
§10.9.)*

**Transport doctrine (same ruling):** Valence is the only protocol that
matters and is transport-agnostic (Valence SPEC.md §13); every hub SHOULD
expose both WS and BLE GATT on ESP32-class hardware. The legacy OSSM BLE
masquerade is EOL -- Valence-over-BLE replaces it, and Phosphor's Shell is
what speaks it client-side (browsers can't, portably). See
`../Nucleus/.claude/rules/transport.md` (transport doctrine) + Valence
RFC-043.

## 9. Framework ruling -- Svelte 5, with one piece of insurance

Svelte 5 is confirmed as the kernel framework (operator + agent concurrence,
2026-07-27). Rationale: the framework compiles away -- smallest runtime of
the mainstream options, which the flash-budgeted embedded build hard-requires;
fine-grained rune reactivity fits high-rate telemetry (25-60 Hz updates
without VDOM diffing); the existing catalog-driven client is already Svelte 5
and proven. React fails the embedded budget and the update model; Solid would
be a lateral move not worth a rewrite; Lit/web-components would tax Tier-1
widget DX.

**The insurance (binding on the Tier-2 API):** plugins are NOT Svelte
components. The plugin ABI is framework-neutral -- a plugin exports
`mount(slotEl, api)` / `unmount()` and ships self-contained; the kernel
treats it as a black box in its slot. This is what makes the C-6-style API
freeze survivable: Phosphor can upgrade Svelte majors without breaking one
plugin, and plugin authors can use any framework or none. Svelte's internals
never become public API. Realized as `activate(api)` plus a hero's
`mount(el, fields)` returning `{update, unmount}`, the api reaching the
mount by closure; see [PLUGINS.md](PLUGINS.md).

> DEMO-CANDIDATE: a minimal vanilla-JS plugin (`mount`/`unmount`, no
> framework at all) rendering one live-updating card, to prove the ABI
> insurance concretely -- no Svelte required to build a Tier-2 widget.

## 10. The builder (operator rulings 2026-09-26)

Phosphor is a UI builder. Valence is the framework behind it, optimized for
embedded controllers. The phased plan is epic `ph-e82`; status lives there,
never here (C-2). The phases landed on 2026-10-01 in these commits:

- (a) top strip, full width: `72203c4`.
- (b) grid, scale, named layouts: `e25b83c`.
- (c) control contract: `64796b7`; per-placement look (§10.2): `204480e`.
- (d) home page: `72f0b6a`.
- (e) nests and modules: `3af57d2`.
- (f) is the mobile ruling (`ph-e82.7`, §10.9), not code; nothing landed.
- (g) buttplug embed: `5e8d81d` (server pane), `5976718` (server and
  machine), `53fadf3` (toys as modules), `ee49622` (stop all toys),
  `185bc64` (per-device toy stop).

Rulings still owed are marked OPEN below (`ph-e82.7`; the relationship
question in §10.8).

### 10.1 The Dash (the home page) replaces Overview

- The home page, named **Dash** in the sidebar, the F3 index and the copy
  (§10.11), is a user-arranged grid. It replaces the Overview tab
  (`src/App.svelte`: the `machine` tab and `machineItems`).
- Everything that lived only on Overview becomes a module or is deleted with
  C-9 proof: hero-rank leftovers, telemetry, card-zone heroes, loose actions.
- The derived category pages stay. Every field remains reachable without the
  home page (RENDERING §12: classes differ in projection, never in reachable
  content). The home is an additional surface, never the only path to a
  field.
- A home the user has not built is seeded from rank (RENDERING §4, hero
  surfaced; `ph-vdk.36`) plus the migrated layout of §10.6.
- Edit mode places, moves, resizes and deletes from a palette of every
  placeable control. Outside edit mode nothing drags (`DashItem.svelte`: the
  grab handle is the only draggable surface).
- Rests on RENDERING §12 and law 10. CLOSED (operator ruling 2026-09-26,
  `ph-e82.1` item 1): saved layouts, including the home page, are NOT the
  catalog-built UI (§10.2). The catalog-built UI stays and earns its keep on
  hardware remote controls and embedded processors with screens and buttons;
  every field stays reachable through it regardless of any saved layout. The
  home is additional, never a replacement, which is what keeps §11 ("pages
  are derived, never designed per app") and §9 ("region assignment is never a
  per-app choice") true of the derived tree. Confirmed as coded (operator
  ruling 2026-10-01).
- As coded (`72f0b6a`): card-zone heroes (pattern, limits, plugin heroes)
  are home modules AND cards at the top of the category page their claimed
  fields came from (the `other` page when none is categorized); loose
  actions are a home module AND join the `other` overflow page (RENDERING
  §3), so nothing Overview showed is reachable only from the home. Home
  membership is the key set of the active layout's `<class>.machine`
  placement map plus every nest's members; a map with no plain key shows
  the seed. The view id stays `machine`, the id the migrated Default layout
  already holds. Telemetry is a home module only: it is not a field, and its
  lanes' fields are reachable elsewhere.
- Add to Dash (operator ruling 2026-10-10, `ph-hi4i.1`): the Dashes are the
  named layouts of §10.6, nothing parallel. The context menu's Add to Dash
  (§10.13) puts a field or module on any of them, active or not, at the
  first free rect, written there once the Dash has measured it; the page
  the user is on stays, and the status slot names the Dash. An unbuilt
  layout first takes its seed as placements, so nothing it showed goes; a
  layout made by New Dash… holds only the item. Every other class still
  draws each layout's seed (`ph-e82.7`), so the item is offered on the full
  class only. Seams: `src/ui/Home.svelte` (`seedKeys`, `dashHolds`,
  `addToDash`), `dashboard.svelte.js` `appendTo`.

### 10.2 The control contract

- A CONTROL is one catalog field plus one presentation. The ARCHETYPE is
  picked by the catalog (RENDERING §8.2) and is NOT user-editable. Within it
  the user picks a presentation by READ/WRITE CLASS (operator ruling
  2026-09-26): any writable field may take any writable presentation (knob,
  slider, stepper, segmented, toggle, and so on); any read-only field may
  take any read-only presentation (number, bar, bulb, graph, hero numeral). A
  writable field may ALSO be placed as a read-only presentation, a
  display-only instance: the set speed inside a pattern shown as a hero
  numeral rather than a small control, for example.
- The offered set comes from the field's archetype (RENDERING §8.2, §8.4) and
  its facts: bar needs bounds, toggle and bulb need a bool, graph needs a
  client-side history (gaps, never zeros: law 9). The user chooses how a
  field looks, never what it binds to (laws 6, 7).
- Range presentations (knob, slider, stepper, bar) take PER-PLACEMENT min,
  max, step, default (operator ruling 2026-09-26). A placement may NARROW the
  catalog's bounds, never widen them; the default must lie inside the
  narrowed range. This narrowing rule is the orchestrator's reading of Ground
  Truth (law 4) and law 7: a placement never claims more range than the
  field's own essential binding supports, and it never hides a live value
  that falls outside the narrowed display window.
- A toggle placement is configured as two discrete values, each an ordinary
  echo-confirmed write (law 4). A momentary override-and-return mode was
  considered and WITHDRAWN (operator ruling 2026-09-26): a client-side
  restore that depends on the client surviving the press runs against the
  Valence principle that policy lives on the hub, and it does not earn its
  place. If a hold-to-run ever matters (an accessory pump held on), it is a
  hub-side write that reverts unless refreshed, and it rides an RFC.
- Seam: `src/model/settings.js` (`resolveArchetype`, `resolveWidget`,
  `WIDGET`, whose `segmented`/`bitfield`/`secret` already are presentations
  inside one archetype) and `src/ui/Field.svelte`.
- Every presentation keeps the universal contract: the four-state ladder with
  a text reason (law 5), graying with the gate named (law 3), stale dimming
  (law 8). An echo pair travels as one control and a tagged min/max pair is
  one range control (RENDERING §11; `mergeRangePairs` in `settings.js`).
- CLOSED (operator ruling 2026-09-26, `ph-e82.1`): resolved by the
  read/write-class rule above, not by §8.2's first-match row. Slider vs
  stepper and readout vs graph are both presentations inside one read/write
  class; the archetype §8.2 assigns is a catalog fact the user never edits.
- Role-claiming composites are controls: rail hero, plan strip (nested in
  the rail per RENDERING §10 `plan-view`), pattern panel, limits. They place,
  resize and save like any control. Claim-or-decline is unchanged
  (`claimAll`, `src/model/roles.js`; law 7).
- Plugin widgets use the same contract. `registerHero`'s card-only zone
  (`src/plugins/host.js`) is superseded; §4's `renders` zones describe today's
  code only. The plugin API freeze (`ph-vdk.30`, §4) waits for this contract.
- Persisted keys are stable ids (law 10): a role when the field has one,
  else its uid; composites as `hero:<id>`. An id the catalog lacks stays
  inert in storage (`src/model/grid.js`). A uid is channel id plus field
  name, which law 10 calls wire vocabulary; the Valence RFC-080 draft
  ("User-authored surfaces and presentation choice", item 6) carries the
  carve-out: the uid key is allowed for USER-AUTHORED SURFACES ONLY, never
  for the conformant derived baseline. RULED (operator, 2026-10-01,
  `ph-e82.1` item 3): uid keys stand as coded, `uid:<channel>:<field>` for
  a field with no role, inert when absent, never rebound. A role field's
  uid-form key (written by builds before `ph-e82.9`) resolves to the same
  control as its role key. Codes against the draft by ruling, as below.
- RULED (operator, 2026-10-01, `ph-e82.1` items 2 and 4): design as though
  RFC-080 is accepted.
  - `CROSS_ARCHETYPE` is true (`src/model/settings.js`): the palette offers
    the read/write-class set above, display-only instances included.
  - Per-placement narrowing (RFC-080 item 4) and two-valued toggles (item 5)
    are coded. A placement entry in the layout store carries an optional
    `look` {pres, min, max, step, default, a, b} beside {x, y, w, h}
    (`src/model/grid.js` `setLook`; the home's edit mode sets it,
    `src/ui/LookEditor.svelte`). An entry without `look` is valid and means
    the derived presentation on the catalog's bounds, so no saved layout
    migrates. `settings.js` `placementLook` is the one rule: narrow, never
    widen; a step is a whole multiple of the catalog step; the default lies
    inside the placement's range; a toggle's two values differ and lie inside
    the field's range (a bool, two or more options, or bounds); a refused part
    keeps the catalog's value and is named in words. A reported value outside
    a narrowed range is shown as it is and marked, never pinned (law 4).
  - Single fields: RFC-080 leaves placement open (its open question 3), so
    fields stay placeable anywhere (`FIELDS_NESTS_ONLY` false in `grid.js`).
  - C-5 flag, recorded: this codes against a DRAFT RFC (RFC-080, ruling
    pending as `rfc-94c`), against the never-code-against-an-unaccepted-clause
    rule, by operator ruling. If RFC-080 is rejected or amended, the builder
    follows it.

### 10.3 The top strip: safety and window chrome

- All safety controls live at the TOP. The bottom edge sits against the
  Windows taskbar, where a missed click is jarring; at the top there is
  nothing to hit by accident. Supersedes the bottom dock; the strip is
  `src/ui/TopStrip.svelte`.
- NON-NEGOTIABLE: the top strip always carries the e-stop and pause controls
  the user cannot remove (RENDERING law 1, RFC-085). Each is ONE control with
  two states (law 14; `src/ui/widgets/SafetyOp.svelte`): pause/resume, and
  estop/release, where release is the same control held 3 s and the latched
  state reads Halted. The e-stop reads E-Stop only on a hub whose WELCOME
  declares `estop_cuts_power` true, else Halt (law 15). Bound by safety-op
  identity (law 2), never scrolled or hidden (laws 1, 11; RENDERING §9
  `persistent`). No separate clear, release or resume button exists anywhere.
- Each strip pair is also a placeable module (`safety:estop`,
  `safety:pause`). A second e-stop on the grid is fine; the strip's copy is
  the one that cannot go. Override/return is not a module: it is the rail's
  (SPEC §11.1).
- In the shell, every e-stop press also broadcasts the RFC-053 ESTOP datagram
  (the SPEC §5.5 frame) on every IPv4 interface to the §13.8 port: beside the
  session's own estop, never instead of it, over the whole §11.2 repeat
  budget, since a datagram's sender cannot see the latch. Opt-out, default on
  (RFC-053 item 3; Settings > Connection). Every hub on the segment that
  honors RFC-053 latches, not only the connected one; a Virtual Valence
  session never broadcasts, the built-in machine included. A press needs a live link to reach the hook,
  because the strip disables the e-stop without one. Seams:
  `noteEstopPress` (`src/model/actions.js`, runAction's first call),
  `src/shell/estop-udp.js`, `src-tauri/src/estop_udp.rs` (`ph-y4er`).
- Order, operator ruling 2026-10-02 (`ph-e82.21`): the e-stop is outermost
  at the far right, then Pause, Override, Flip and Home inward. Flip (SPEC
  §9.6) rides the strip beside Override, not the rail row, so the jog tape
  spans the rail edge for edge.
- The hero's target numeral takes a typed jog (operator ruling 2026-10-03,
  `ph-9kjh`, styling reverted by `ph-akeq`): it looks like the plain intent
  numeral, a hidden feature with no recess or border, a click or Enter
  opens an entry in place, and Enter sends the rail tape's own move,
  clamped to the tape's domain with "clamped to window" in the status slot,
  disabled with the tape's reason wherever the tape is; the big numeral
  stays reality. The planned target, lag and speed stack in one column
  beside it, in that order, each row "label value unit" on one line (operator
  ruling 2026-10-03, `ph-pmor`): it never grows the strip and is hidden only
  on a handheld stacked strip.
- The numerals show the newest sample as received, exact to its last digit,
  and change when it arrives (`ph-6vh`). The rail's comet, the tape cursor
  and the mini rail draw one interpolated instant a render delay behind it
  (`src/ui/hero/telebuf.js`), so at speed the numeral leads the dot by that
  delay.
- The rail row is the track alone (operator ruling 2026-10-03, `ph-ryi7`):
  no mode words and no range text (the window's own label says the range,
  and its tooltip carries the window's description); a jog reason replaces
  TAP · SCRUB inside the tape; the panel's inset is one value on all four
  sides. While a generator owns the rail (`railOwned`) the slot shows the
  planned segment at the window's width: a reality-to-intent gradient from
  the planned position to the planned target, at the rail's own render
  instant, the marker amber while `plan.flags` names a bent plan (RFC-100; the readback's tooltip says which: shaped, stretched, fallback, clamped), else while the plan is stalled or past its
  duration. A control-owner slot held by another session keeps the
  full-width plan strip. Plan positions are shares of the window, drawn on
  the travel and never clamped: a plan outside the window draws outside the
  band, and the row clips what lies past the rail (`ph-t2jn`). The plan readback (owner, style, velocity, timing)
  rides the strip on the primary label's line, right of the numerals, while
  a source plays or a plan streams; stacked, a status condition outranks it.
  Seams: `src/ui/hero/RailWidget.svelte`, `src/ui/widgets/PlanStrip.svelte`,
  `src/ui/TopStrip.svelte`.
- The hero bar (operator rulings 2026-10-05): the rail joins the strip as
  one surface, the panel's line carried over as a divider between the
  numerals row and the rail; no panel outline. The jog tape is always
  shown wherever a jog is possible; while a source owns the rail the
  planned segment keeps its slot (`ph-ryi7`) and Override brings it back.
  The window's span (mm) is a small pill on a dark plate inside the
  band; its start and end values sit on the axis row under the band's
  edges, in the window color, beside the gray axis marks; no label row
  above the band. A small up-arrow tab mid-bar, between the readouts and the
  controls, hides the rail entirely; while hidden a 64 px live mini rail
  (the window and the live position, the rail's look, display only, never
  jog input) sits beside the tab, and tapping either shows the rail. The
  hidden state persists; Settings can turn the hide off. In buckets 1 and 2
  (§10.12) the mini is the rail's permanent form, and tapping it opens the
  rail rotated VERTICAL (travel top to bottom, tape and band with it) in a
  pop-up, dismissed by a tap outside, held open while a scrub or window drag
  is in progress. The bar keeps a height budget per bucket (§10.12).
- Strip buttons (operator rulings 2026-10-02 and 2026-10-05, `ph-9zdy`):
  Home, Flip, Override, Pause and Halt are one box, icon above the word,
  icons taller. An icon shows what the press does: Override is two arrows
  inside a window pointing out (lift the window), and once lifted two arrows
  outside pointing in (return); Flip is two arrows around a struck-through
  0, one pointing right and one grey pointing left.
- Home is one control; any other home op (Force Home, where the hub offers
  it) lives in its popover, and the status slot carries no remedy button.
  While home is required (the snapshot's `home_required`, or a `NOT_HOMED`
  refusal until a home op echoes) Home pulses a `--bad` border. AMENDMENT to
  law 13's reading here, same ruling: red marks the e-stop AND this one
  safety-adjacent required act, nothing else; static under reduced motion.
- The global refusal surface and the unattended chip (RENDERING §10.1 rule 3)
  stay in the strip, because it is the one surface always on screen.
- Phosphor replaces the OS title bar with its own decorations, and the shell
  bar merges into the strip. Seams: `src-tauri/tauri.conf.json` (window
  decorations), `src-tauri/capabilities/default.json` (window permissions),
  `src/shell/ShellStrip.svelte`. Windows first; Android has no frame; the
  served page draws the strip without window controls.
- Close: the X and every OS close request open one popover under the strip,
  and only a held Close quits (`src/shell/close-confirm.js`). Close
  immediately when idle (operator ruling 2026-10-10; Settings > Window, on by
  default) skips the hold while the machine is idle at the moment of the
  request: no control-owner slot held (a stream, the player, a jog, a
  remote), and `telemetry.velocity`, `pattern.running`, `advgen.running`,
  `osc.active` and `meta.trial_pending` all zero, each on a fresh sample. A
  stale link, a declared role with no fresh sample, or a carriage that
  reports its position but not its speed keeps the hold. A hub not heard
  from since it was chosen counts as idle; a dropped link does not. Homing
  has no registry identity, so a home cycle reads idle in its still moments
  (queued, at a datum) until one is ratified. The phone shell and the served
  page have no close gate.
- One strip, one top reserve, one safe-area owner (`.claude/rules/webui.md`
  T22). Safety colors stay unthemeable in the new chrome (law 13).
- No shifting from non-user input (operator ruling 2026-10-02, amended
  2026-10-05). A link drop, a refusal, a reason, a notice or any other state
  never moves a control: every transient has a fixed slot reserved up front,
  and a long text ellipsizes with its full form in `title`. A user's own act
  (the rail's hide tab, the sidebar collapse, a disclosure, a window resize)
  may change heights, because it cannot cause a misinput elsewhere.
- The top bar (operator ruling 2026-10-10, `ph-6ydd`, amended the same day;
  `src/ui/LinkBar.svelte`) carries what someone looks at when something goes
  wrong: the activity heatmap, the hub name with the link dot right of it,
  then the chips auth, data rate, loss and the frame rate, then the window
  buttons. A reading that fails that test moves to the Health view (§10.14),
  never deleted: the address, the firmware and the control list (its size,
  and whether this device's saved copy or the machine served it).
  - The link dot replaces the live chip. Its state is a class (`live`,
    `connecting`, `stale`, `offline`) from the link phase and the freshness
    rule, and is said in words in its tooltip and its status text, never by
    color alone. Live: the reality color, a 2 s beat. Connecting (connecting,
    handshaking, reconnecting): the intent color, a 1 s beat. Stale (live,
    silent past the deadman): the warn tone, a slow dim, no ripple. Offline:
    a hollow ring, still. A virtual session wears the warn tone in the live
    state. Each beat swells the dot 18 % over its 6 px, softly, and the dot
    sends a ripple on its own cycle (two beats long, started a fifth of a
    beat late, so it reads as water spreading after the drop): a thin faint
    ring (peak opacity .22) growing from the dot to a radius of about the
    width of "nucleus-p4" on a slow-start, speed-up, slow-rest curve, clipped to the bar's row and drawn behind the name, the chips and every
    other content. Transform and opacity only, pure CSS, no motion under
    `html.still` or reduced motion, and no box moves. Both step at 30 fps,
    never the display's rate ([data-ambient], `src/ui/still.svelte.js`): on a
    240 Hz screen they cost 30 composited frames a second, not 240.
    Exception: the animated mark (`MarkSpinner`, the launch splash) draws at the display's
    rate; it only shows while something loads, never beside time-sensitive motion work.
  - Auth reads `AUTH: <tier>` (`--` with no session), its value held to the
    width of the longest tier name.
  - The data rate reads `down up KB/s` (1 KB = 1000 B), arrows a step larger
    than the digits: the bytes the hub session's socket carried
    (`src/model/activity.js` totals; never the Stash or other traffic),
    sampled every 250 ms and shown as the 1 s average of the last four
    samples, the shown number stepping half way to it per sample. Each number
    is three characters at most, right-aligned: one decimal under 10, whole
    from 10, `999+` past it. The 250 ms interval runs only while the link is
    live; otherwise the rate reads `--`. How long ago the last frame arrived
    (the old rx) is the tooltip's last line. In the bar's second row (560 px and
    under) it keeps its `KB/s`.
  - The loss chip reads `loss <client> / <machine> %` from
    `machine.stats.link` (`src/model/linkstats.js`): the share of TCP sent
    again, never "packets lost". The client figure carries its scope and
    unit: on Windows it is all TCP on this PC, in segments (the tooltip says
    so); on macOS the unit is bytes. A value not reported reads `--`, never a
    number invented (Neutrino reports none). The tooltip gives every
    reported value in words: the client's, the machine's resent share, its
    radio's transmit retries and its signal in dBm.
  - The render readout is `N fps` (`-- fps` until a rail draws); its tooltip
    says the frame rate and how far behind the rail draws, to smooth
    arrivals, in words. The rail's stall share and the frame clock's drift
    from the wall clock (which the rail's timing assumes is zero) are not on
    the chip: they are Health conditions (§10.14), `rail-stalled` over 10 %
    of frames and `clock-drift` over 2 ms, read in the status slot, which
    holds its height. Under 30 fps the fps chip wears the warn tone.
  - The fps number holds a fixed width and no slot is reserved for a warning,
    so the bar has no gap. The order is rate, loss, fps, so where room runs
    out the fps sheds before loss and loss before the rate; under 561 px fps
    and loss are gone and the rate sheds whole where it does not fit, never a
    sliver. Phones keep no fps: at 420 px the rate chip fits beside a
    five-letter hub name.
- The page footer (operator ruling 2026-10-02, `ph-vdk.60.12`;
  `src/ui/PageFoot.svelte`): one fixed 48 px bar at the bottom of the page
  area on every page with page controls (the advanced and diagnostic
  toggles, Reset, the in-flight count, Fullscreen), never scrolled, the
  scroll ending above it; a page with none has no footer. It owns the
  bottom safe-area inset. The UI scale is not in it (operator ruling
  2026-10-03, `ph-5q67`): it is the right end of the shell's bottom status
  row (`src/ui/ScaleControl.svelte` in `FootStrip`), compact, on every page.
  Beside it, at the row's very end, sits the right dock's toggle (operator
  ruling 2026-10-10, `ph-6ydd`; §10.13): its slot is held whether or not a
  dock exists, so the toggle arriving with the first pin moves nothing; the
  phone class has neither slot nor toggle.
  That row is one line at every width (operator ruling 2026-10-03,
  `ph-wt7r`): each value holds a fixed slot and a compact form (3.25k, 55.1k;
  clock offset and RTT as s.mmm; deadman in s) with the exact value on hover,
  build and catalog etag are one cell, and narrow widths drop whole cells in
  the order the `FootStrip` header lists, never wrapping.
  The theme's look scale as a percentage of its default (the default reads
  100%), minus and plus in 10% steps, Reset only off 100% in a held slot.
  Ctrl+=, Ctrl+-, Ctrl+0 and Ctrl+wheel act on the same value and never zoom
  the webview; Ctrl+wheel over a surface that takes the wheel itself never
  scales. Not a safety surface: the bottom-edge rule above binds safety
  controls. Where the sidebar is a rail, the advanced and diagnostic toggles
  and Reset live in the selected page's sidebar pill instead (§10.11), so a
  category page has no footer there; the tab strip classes keep them here.
  On the phone class (buckets 1 and 2, §10.12; operator ruling 2026-10-08,
  `ph-5u0g` peeve 1) the page footer and the bottom status row are pinned to
  the viewport's bottom edge: fixed, one height that never grows as the page
  scrolls, the scroll ending above them, the footer owning the bottom
  safe-area inset as everywhere (the status row sits directly above it, and
  owns the inset itself on a page with no footer). The footer stays 48 px on
  every page (the redesign mockup's 40 px is not adopted: one footer height).
- A page's status (operator ruling 2026-10-09, `ph-5u0g` peeve 19,
  superseding the 2026-10-08 footer slot): a page registered `status`
  (docs/PLUGINS.md, Pages) shows it in the strip's status slot on every
  class and draws no status row, so it costs no space and gets no footer
  for it. The slot keeps its priority: link fault, unattended, refusal,
  the jog note, the history message, the latch notices, an act health
  condition, the page's warn or bad status, the latest safety edge, a warn
  health condition (§10.14), the page's other status, the virtual mark. A
  page's warn status reads in the warn ink like the strip's other
  conditions and in the compact hero takes the numeral's place; its other
  status reads quiet and sits beside the numeral. A page sends conditions
  only, never what it already shows (empty, playing, paused). A plugin's
  card on the Dash or a category page draws no status row either (ruling
  2026-10-09, peeve 19 extended): its status is that page's status, ranked
  the same. The slot shows one source per page: the newest warn or bad
  status, else the newest other.
- The page frame (operator ruling 2026-10-05, `ph-p43h`): the window has no
  side margin. The top bar, the hero bar and the bottom status row are full
  bleed; the sidebar sits flush on the window's left edge, and the frame
  below the hero bar is sidebar | gap | content | gap, with `--gap` above
  the content and below it, so the content's right edge mirrors its left.
  Nothing aligns to the old hero outline.
- Scroll recesses (operator ruling 2026-10-03, `ph-inh5`): a scroller's
  affordance is a shadow on its own top edge while it can scroll up and on its
  bottom edge while it can scroll down, so the pane reads as sliding under the
  hero panel and the footer; a page footer casts its own. Scrollbars are the
  `scrollbars` pref, off by default; the guided onboarding, when it exists,
  asks this once. With them on, the content reserves its 4 px track past the
  hero frame on the right (`ph-i7ln`, `ph-p6a2`): a scrollbar appearing would
  drop a grid column and loop. The shade covers the scroller's padding and
  meets its rounded corners, its ink is a theme surface (`--bg-sunken`),
  never black, and an edge toggles with 2 px of hysteresis so a sub-pixel
  scroll never flickers it; toggling a shade moves no box (amended
  2026-10-05). Seams: `src/ui/scrollshade.js`, `[data-shade]` in
  `src/style.css`.
- Page fullscreen (operator ruling 2026-10-03, `ph-wb4j`): a plugin page's
  footer carries Fullscreen (F11) and, in the desktop shell, its mode: In
  window (default) or Borderless. In window, the page takes the whole window
  below the top strip (the dash Open full's geometry); Borderless also puts
  the window itself in fullscreen (Tauri `setFullscreen`), and leaving
  restores it. A caret tab hangs centered below the strip: it hides the bar
  and strip and stays, flipped, to bring them back. Escape or a page switch
  leaves. With the bar hidden only the stop pair stays, top right: the
  `stop` archetype is never hidden and reachable at every rank (RENDERING
  §8.4 row 11; the §10 `safety-strip` pair). It is the strip's own pair
  moved, never a copy, at full size and hit target, half opacity at rest
  and full on hover, focus or any pointer movement. The mode persists
  (`prefs.js` `fullscreen`), the state never does. A page registered
  `mediaFullscreen` offers both itself and its footer neither (`ph-n4t7`).
  Its bare fullscreen is edge to edge (no gutter, caret band or scroll
  shade), and its caret is a corner hotspot, top left on the stop pair's
  inset, shown on pointer movement or Tab and `display: none` at rest with
  the stage overlay, so at rest only the stop pair sits over the video
  (`ph-9t5l.7`). *(The caret superseded 2026-10-11, `ph-bw0o`: a media page's
  fullscreen draws none, since showing the bar there is the In window mode
  its ruling removed; the close gate's ask leaves the fullscreen instead.)* Seams:
  `src/model/fullscreen.js`, `isFull` in `src/App.svelte`, `bare` in
  `src/ui/TopStrip.svelte`.
  *(Superseded 2026-10-08 for `mediaFullscreen` pages, operator ruling
  "fullscreen or not", `ph-1qs5`: such a page's fullscreen is always bare,
  Borderless in the desktop shell, and it offers no In window / Borderless
  choice; `bare: false` and `phosphor-page-fullscreen-mode` are not honored
  for it. Footer pages keep the mode as above. On Android the app is
  immersive at all times (below), so a bare page fullscreen there is the
  whole screen.)*
- Immersive on Android (operator ruling 2026-10-08, `ph-5u0g` peeve 1, and
  the redesign's amendment (a): an actual fullscreen mode, not only the page
  going bare): the app hides the system bars like a game,
  `WindowInsetsController.hide(systemBars())` with
  `BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`, applied by the activity on create
  and on every window focus gain; an edge swipe shows them for a moment. The
  web side keeps `env(safe-area-inset-bottom)` for the gesture pill; side
  cutouts are not handled yet (`ph-5u0g.12`, open). The bar state never
  changes, so there is no JS bridge for it. Seam:
  `src-tauri/android/MainActivity.kt`, copied into the generated project's
  `MainActivity.kt` by `tools/android-icons.mjs` (docs/BUILD.md, Android).
- The screen's shape (operator 2026-10-09, `ph-5u0g` peeves 12, 20 and 23):
  edge to edge, content must stay out of the rounded corners and the camera
  cutout. The activity reads the window's rounded corners (API 31+) and its
  top cutout's bounding rect (API 28+) on every layout of the webview and
  pushes them one way into the page as CSS px on `<html>` (`--corner-tl`,
  `-tr`, `-bl`, `-br` and `--corner-r`, the largest of the four;
  `--cutout-l`, `-r`, `-w`, `-h` with `data-cutout-top`), now and at the
  start of every later load; elsewhere they read as 0. A side cutout (a
  phone on its side) is not published and nothing clears it yet
  (`ph-5u0g.12`, open). Every edge row clears the arc: its ends are inset by the
  radius less the row's distance from that edge (the top bar, the bottom
  status row while it is the bottom row, the page footer), the bare stop
  pair sits on the corner's diagonal, the phone menu ends above the bottom
  corner. Beside a top cutout the top bar rises into the cutout's band
  instead of padding under the inset: the hamburger and the name end short
  of the cutout, the chips start past it, and the bare caret sits left of it,
  away from the stop pair. Where the phase and tier chips do not fit right
  of the cutout (a 360 px phone), the bar pads under the inset as without
  one, until the next resize. There the ends clear the true arc at the row's
  tallest item (`--arc-l`, `--arc-r`, measured by `LinkBar`), not the linear
  bound, so the hub name keeps its room left of the hole.
  At 560 px and under the top bar is two fixed rows (operator 2026-10-11): the
  first is the bar as above with the hub name, the link dot and auth;
  the second, a row high under it (`data-part="bar-info"`), holds the menu and
  the heatmap left and the data rate, loss and fps right, shedding from the tail
  only past its own width. Both rows share one gutter (the first row's corner
  and cutout insets): the name and the menu glyph share a left edge, auth and
  the last chip a right edge. Wider (a phone on its side, where the cutout is at
  the side) the bar stays one row. The width alone picks, so the height never
  changes on content or link state.
  The suites assume 48 px corners and a centered 28 x 36 hole at the phone
  sizes (`test/pages.test.mjs`, the arc check). Seams: `MainActivity.kt`,
  the vars' note in `src/style.css`, `LinkBar`, `FootStrip`, `PageFoot`,
  `PhoneMenu`, `TopStrip` (`ph-5u0g.8`; the radius-less-distance bound is
  the agent's, veto-able).
- The quick rail (operator rulings 2026-10-08, `ph-5u0g` peeve 6, amended the
  same day): one rail design, the hero's own rail opened elsewhere, never a
  second copy and never a dock. A mini-rail icon (one glyph,
  `src/ui/navIcons.js`) opens it from a page's control bar: the page footer on
  native pages, a plugin page's own bar through the host (docs/PLUGINS.md,
  Pages, `phosphor-quick-rail`). On the phone class it is the vertical pop-up
  on the right edge (the bucket 1 and 2 rail pop-up above), in the page and in
  page fullscreen. On the desktop it exists only in page fullscreen: the icon
  opens the rail in its horizontal form as a pop-up along the bottom edge,
  above the page's bar, so the user pauses and jogs without leaving the video;
  inline the hero rail is on screen and the icon is absent, and so in the In
  window fullscreen, which keeps the hero bar: the quick rail exists in the
  bare (Borderless) one. A native page shows the icon only in a footer it has
  anyway; no footer is added for it, the hero's mini opens the same pop-up
  there. One icon per screen (operator 2026-10-09, `ph-5u0g` peeve 11): the
  footer's hides while a plugin page shows its own. Either form
  overlays (nothing shrinks), is dismissed by a tap outside or Escape, is held
  open while a scrub or window drag is in progress, and never covers the stop
  pair. *(Amended 2026-10-18, PROPOSED, `ph-7ri8`: a media page's fullscreen
  takes the horizontal form on the phone class too, stacked under the page's
  motion preview and above its bar's slot, the window at half height, a ghost
  with the page's stack and a display while it plays, part of that
  fullscreen: a tap on the video never closes it, and Escape and back leave
  the fullscreen.)*
  Seams: `src/ui/QuickRail.svelte` (new), `src/ui/hero/RailWidget.svelte`,
  `src/App.svelte`, `src/plugins/host.js`.
- Compact hero (operator ruling 2026-10-08, the redesign's open item, the
  agent's pick standing): a page registered `compactHero` draws the hero in
  buckets 1 and 2 as one row: the position numeral without its label line
  and without the planned target, lag and speed stack, the mini rail, and the
  five strip buttons; nothing leaves the hero and the stop pair never moves.
  About 70 px return to the page at 420x860 and 27 at 860x420, with a live
  numeral as with none. Other pages and other
  buckets keep the hero as above. The row's buttons sit at the 40 px floor,
  each as wide as its word, with the full hero's padding and its gaps at
  that width: tight where the full hero stacks its controls, the one-row
  group gaps (Home | Flip Override | Pause Halt) where it does not
  (operator 2026-10-09, `ph-5u0g` peeve 27). The numeral sits centered in
  the row at the strip's inset (peeve 28). Pause and Halt stand a clear gap
  apart in every form and no hit area spans it (peeve 16). Short of width
  the numeral shrinks to fit, from 1.35 rem down to .85 rem, and the idle
  hint line reserves no width. The row stands only where the numeral fits
  at that floor with all five buttons counted, judged before any value
  streams or the hub offers its ops, so neither a live value nor the link
  flips the form: at the default scale 412 px and wider keep the one row,
  a 360 px phone keeps the full hero from the start. A status condition takes the numeral's
  place (the watch-size rule), so the mini and the buttons never move; the
  safety-edge history stays in the Log there (`ph-5u0g.6`, the agent's
  readings, veto-able). Seams: `src/ui/HeroStrip.svelte`,
  `src/ui/TopStrip.svelte`.
- Nothing in the hero clips its own text vertically (operator 2026-10-08,
  `ph-5u0g` peeve 10): the plan readback beside the numeral is one line, or
  two where the width runs short, each ellipsized, ending short of the mini.
  Seam: `src/ui/widgets/PlanStrip.svelte`.
- The channel heatmap (operator 2026-10-10, `ph-8yga`): the top bar's left
  slot carries a block per catalog channel, in catalog order, grouped STATE,
  STREAM, INTENT, EVENT, STORE with a hairline between groups, then five link
  blocks: link traffic (every frame, control included), round trip, late
  samples (the share of drawn frames with no newer sample; position gaps in
  its tip), frame budget (event-loop lag) and Health (the status slot).
  Brightness is a block's share of its own budget, mixed in oklab from the
  empty token to reality: a channel's rate over its recent peak, the peak
  capped at its grant or its declared max rate, so a channel at its own
  steady rate reads full whatever that rate is; a link block's reading over
  the limit that raises its health condition (50 ms round trip, 10 % held,
  25 ms lag). A rate is the smoothed frames per arrival over the smoothed
  interval between arrivals, held until the next arrival is late, then
  falling as 1 / the silence, zero past 10 s. A steady channel and a bundle
  of channels arriving together hold one level through their arrivals;
  levels move on a 500 ms tick and glide by a CSS transition of the same
  length, stepped at 30 fps like the link dot, none under `html.still`
  (operator: "lerp pls, no need for flashing"). The tick runs only while something arrived in the last 10 s;
  idle, nothing runs. A refused channel (its newest word a NACK) and a link
  block whose health condition is open wear the warn tint and a slash, and
  the panel says why. Hover or keyboard focus opens ONE panel in the top
  layer (a popover, so no page element can cover it), hung below the top
  strip so it never covers the safety controls: the same blocks in the same
  groups, each 18 px and labeled with its name, live, with group captions
  (STATE, STREAM, INTENT, EVENT, STORE, Link; in the compact form the classes
  and the link). A block in the panel highlights, with its twin in the bar,
  and fills the details line at the panel's foot: name, class and id, rx and
  tx in frames and bytes a second, last seen, the channel's role-bound speed,
  current and bus power readings (read on the panel's own clock), and why a
  warn block warns; no second tooltip is ever drawn. The pointer has 350 ms
  to cross from the bar into it. One tab stop (a toolbar), the arrows move
  among the bar's blocks and the panel follows, Enter opens, Escape closes.
  The late-samples block's stalled-updates line shows, and warns, only while
  the machine has been silent past 1 s, in that gap's own length. A click on
  a channel opens the Link page with that channel selected and its
  row brought into view (§10.15); Health opens the Health view; the other
  blocks and a compact block open the Link page. The size reads the catalog
  and the bucket only: four 5 px rows, or in buckets 1 and 2 (and past 32
  columns) a block per class in two rows and one for the link, each block's
  details naming the busiest member and the refused ones. Under a coarse pointer, whatever the
  width, the map is one 40 px button that opens the Link page, its blocks
  drawn only: no finger picks a 5 px block. Seams: `src/model/activity.js`
  (counted at the socket, `machine.svelte.js`), `src/ui/ChannelHeat.svelte`
  in `LinkBar`, the click in `TopStrip` (`openHeat`, `ph-8yga.1`).

### 10.4 Full width

16:9-class windows use the full width. The `.app` cap (`max-width: 1680px`,
`src/style.css`) goes; prose keeps its measure. Absorbs `ph-gf8`'s width
half.

Renderer classes (RENDERING §12.1, RFC-062; `src/model/rclass.js`), in CSS px:

| Boundary | Down below | Up at or above |
|---|---|---|
| handheld/full | `FULL_DOWN` 784 | `FULL_UP` 960 |
| glance/handheld | `GLANCE_DOWN` 216 | `GLANCE_UP` 264 |

- handheld/full is 872 ± 88 (10.1 %), inside the 600 to 960 band RENDERING
  recommends, topped at 960 so `full` agrees with every 960 px media query.
  glance/handheld is 240 ± 24 (10 %). No pointer selects glance at any width.
- The floor is `FLOOR_W` 200 by `FLOOR_H` 390, the shell's minimum window
  (`src-tauri/tauri.conf.json`). Derivation: at 200 the strip holds e-stop
  and pause side by side at the 40 px target (SafetyOp drops its 96 px
  minimum below 222 px and wraps its words), and the strip stays under half
  of a 390 px window (`test/shell-chrome-geometry.test.mjs` measures both).
  The responsive matrix runs 200 by 390 as its smallest size.
  RENDERING §12.1 item 3 still says 320 for the reference client.

### 10.5 Grid, scale, resize

- Cells are square and sized in device pixels, about 32 to 40 at 3840x2160
  and 125 percent Windows scale, converted through `devicePixelRatio`. Cell
  count follows the window. Replaces the 12-column span model
  (`dashboard.svelte.js`, `DashItem.svelte`). The grid is centered: the
  remainder under one cell is split evenly on both sides, cells stay square
  (operator ruling 2026-10-06, `ph-s7lj.3`).
- A browser-style scale control multiplies the cell edge. It scales cells and
  tokens, never CSS `zoom` on a subtree holding a positional control, until a
  test proves `RailWidget`'s pointer mapping survives (`ph-gf8`).
- Under a coarse pointer the scale clamps so no hit target falls below the
  40 CSS px floor (law 12).
- Each control is resizable in cells and switches between vertical and
  horizontal control layout by its own aspect.
- A card never sizes below its content: the floor is the largest of the
  static per-look minimum, the measured min-content width and height, and
  the seed's floor width (§10.12, `ph-z50z`: never under a field floor), in
  cells, raised only within a session. The floor is the card's own content
  minimum (operator ruling 2026-10-06, `ph-s7lj.1`): the seed's floor binds
  a card whose content is text or a number row (the width of a horizontal
  placement, the long side of a vertical one); a knob, toggle, indicator,
  action or safety op keeps the floor its content measures (`settings.js`
  `textFloored`). A resize may go under it (operator ruling 2026-10-06,
  `ph-cxvc`): the content clips inside its surface and, in edit mode, the
  card is red (§10.6); ghost, handle and keyboard stop only at
  `RESIZE_FLOOR`. A card never grows to its floor, on load or after.
  Titles hold one line with an ellipsis (`DashGrid.svelte`, `grid.js`
  `floorOf` and `faults`, `ph-e82.25`).
- Renderer-class selection (`src/model/rclass.js`, `viewport.svelte.js`) stays
  in CSS px and is independent of the grid.
- One card body (operator ruling 2026-10-05): fields and composites lay out
  by one rule, `.card-body` in `src/style.css`. Columns are whole field
  floors (8 layout columns, §10.12) across the card and the remainder
  stretches, so no card ends in a gutter; one row height per presentation
  rung; a sub-group title and a section header are one type step each and
  nowhere else. A composite carries no private grid rule.
- Spacing (`ph-acnj`): `--sp-1` to `--sp-5` are fractions of the layout
  column (2 rem: 1/16, 1/8, 1/4, 1/3, 1/2), `--gap` is `--sp-4`; padding,
  margin and gap in `src/ui` and `plugins/factory` use them, never raw px
  (a 1 px hairline excepted), enforced by a check.
- Modifier keys, everywhere (operator ruling 2026-10-05, Blender's
  bindings): Shift = fine (a drag at a tenth of its gain, a key at the
  smallest step), Ctrl = snap to the decade below the range's magnitude (a
  range of 1000 snaps at 100, 50 at 10, 1e6 at 1e5). The old Shift x10
  nudge flips to match. Relative drags (knob, the advanced generator's
  handles, labels that drag a value) run at a lower gain than today.

### 10.6 Nests and layouts

- A NEST is a control holding a fixed subgrid. An unplaced nest is drawn at
  its members' height; a placed one never grows, and members past its rows
  make it red until it is resized (§10.5, `ph-cxvc`).
  Nothing on the home or a category page scrolls or zooms on its own: no
  scrolling or folding nest, and a module that takes its own pointer and
  wheel (the node editor) is a still preview in the grid with Open (operator
  ruling 2026-10-02, `ph-e82.22`). Opened, the region fills the card body
  to the window bottom (`ph-e82.13.10`). A click in the preview engages it
  in place (operator ruling 2026-10-03, `ph-n18c`, `src/ui/engage.js`): the
  wheel, drags and keys go to the editor, and the card wears the focus ring
  (`--highlight`) tapering out. A pointerdown or wheel outside, or Escape,
  disengages without consuming the event; until engaged the wheel scrolls the
  page. The toolbar stays Open-only, so engaging never moves the canvas. A
  nest with its contents is saveable as a reusable module; members the
  current catalog lacks stay inert.
- The node editor's typed nodes, chains and add menu: [GRAPH.md](GRAPH.md).
- A nest's frame carries the in-flight count (RENDERING §9, law 9), though
  every member is in view. A card's head carries its own group's count after
  its title (`DashItem.svelte`, `ph-vdk.60.7`): index, name, count. The title
  yields to it and nothing else moves.
- Placements are absolute (same ruling): a card keeps the rect the user gave
  it, an add takes the first free rect, a remove leaves a hole, and nothing
  moves unless the user moves it. Compaction is gone; the flow survives only
  as the first-run seed (`src/model/grid.js` `place`, `pack`).
- Overlap and the floor are red (operator ruling 2026-10-06, `ph-cxvc`;
  supersedes the displacement of `ph-s7lj.2`): a drop, a resize, Align or
  Spread onto another card leaves both where they are, overlapping. A card
  that overlaps another or sits under its floor (§10.5) draws in `--warn`,
  border and a tinted plate, with a one-fragment tooltip ("overlaps
  Telemetry", "below its minimum"). While any card is red the layout is not
  saved: edits stay in memory, the edit footer names the count and Done is
  disabled; the red clears and the layout saves the moment it is resolved,
  and ending edit mode another way drops back to the last save. A saved
  layout is valid by construction (`grid.js` `faults`,
  `dashboard.svelte.js` `flush`). An add dropped at a cell is written there
  at its content height once measured.
- Edit mode (operator rulings 2026-10-06, `ph-cxvc`): the whole card moves
  it, except a press that a control in it takes (form controls, ARIA
  widgets, a resize edge, a plugin's body); stacked, the grip alone moves it.
  A right-click on the grid opens the module palette's list at the pointer
  and a pick lands at that cell. The edit footer sits over the scroll recess
  and casts its own shade. Chrome never selects text (`src/ui/select.css`).
- Surfaces (same ruling): a card is one `--bg-card` surface with one frame, a
  nest one `--bg-sunken` surface holding cards, no third tint; titles are
  text on the page. `src/style.css` `.surface-card`, `.surface-nest`. A
  widget never paints a box of its own inside a card, and a roster shows a
  fixed number of rows in slot order with an `N more` button that opens
  every slot in the kit's sheet (the Advanced generator's presets: 4 rows;
  `ph-e82.22.1`).
- LAYOUTS are named and saved per user per client, stored locally, with the
  try/catch degrade `dashboard.svelte.js` already uses. Sync is a later
  maybe, not planned.
- The Dash is the only customizable page (operator ruling 2026-10-05). Its
  layouts are the indented sub-items under Dash in the sidebar (§10.11);
  clicking Dash opens Default, pinned first, never deleted or reordered;
  `+ Add layout` is the last sub-item and starts a layout from the rank
  seed. New Dash… in the context menu's Add to Dash (§10.1, §10.13) is the
  one exception: its layout starts holding only the item (`ph-hi4i.1`).
  The dash has no pane head: content starts at the top of the pane,
  and the edit control is a wrench at the right end of the selected layout
  sub-item; what the Layout menu held (density, modules, export, import)
  rides the edit-mode chrome. A category page lays out from the rank seed
  and does not edit; placements saved for it before this stay inert in
  storage (law 10). A sub-item reorders by drag (a grip on hover) and
  deletes by an x on hover held 1 s.
- Rename, everywhere a thing has a user name (operator ruling 2026-10-05):
  F2 or a double-click renames inline; Enter keeps, Escape reverts.
- Migration: today's `phosphor.dash.<class>.<view>` maps and the legacy
  `sd32.dash.*` keys seed a layout named Default. Legacy keys are read, never
  written or deleted.

### 10.7 Delivery: the hub-served page is the backup

The shell is the primary delivery. The hub-served page is the BACKUP: the
zero-install onramp, the guest surface, the emergency stop. Parity with the
shell may break; the served page still meets every RENDERING §13 law and
keeps every field reachable. Amends §8's embedded ruling and its "divergence
is build configuration, never code" clause (amendments below). Seam:
`src/main.js`, the one delivery seam.

### 10.8 buttplug, embedded

- Phosphor embeds a buttplug server in the shell, not Intiface. Games and
  apps connect to Phosphor as an Intiface-compatible server.
- The machine is a buttplug device whose commands enter the kernel intent
  path (`submitMotion`, `src/plugins/host.js`, the TCode adapter's door).
  The Prime Rule holds on the machine side: one Valence session, no side
  channel. The buttplug fork's own Valence hardware manager
  (`buttplug_server_hwmgr_valence`, its own session) is not linked.
- Toys buttplug supports appear as modules under §10.2 and as relationship
  targets. OPEN, raised to the operator: relationships are hub policy that
  survives Phosphor closing (accessory rulings, same date), and a toy
  connected to Phosphor cannot be evaluated on the hub.
- RULED (operator, 2026-10-01): an app's stop or disconnect leaves the
  machine holding its last target; the hub e-stop stays the only latch. A
  client stop submits nothing and never maps to a safety op
  (`src/plugins/buttplug.js`; [BUTTPLUG.md](BUTTPLUG.md), Stop): apps stop
  on every disconnect, and a latched stop would need an operator clear each
  time.
- The listener binds loopback. LAN exposure is `ph-vdk.28`'s ruling, the same
  question the TCode listener (`src-tauri/src/plugins.rs`) already raised.

### 10.9 Mobile

Resolved by §10.12 (operator rulings 2026-10-05, `ph-mdqo`): phones are
buckets 1 and 2, the rail's mini with its vertical pop-up, the tab strip and
single-column cards (the tab strip superseded 2026-10-08 by the phone menu,
§10.12). Top-strip safety applies on phones. Whether a desktop
layout ever projects onto handheld stays `ph-e82.7`'s question; layouts stay
per class.

### 10.10 Virtual: demo and configure mode

Operator request 2026-10-02: configure the UI and try modes with no machine
connected, then merge the setting changes onto the machine, ticked per item.

- **Vault** (`src/model/vault.js`): every live session records, per machine
  (prefs.js `hubKey`: `hub_instance_id`, else host:port), the catalog bytes,
  the WELCOME identity, the raw retained STATE of every channel and every
  store item read, in `phosphor.vault.<key>` and `phosphor.vault.<key>.catalog`.
  The catalog entry is the etag alone; the bytes are the catalog cache's,
  pinned under the machine key (a 1 MiB catalog was 4 MB of localStorage hex,
  over the quota). The settings backup carries the etag, not the bytes: a
  restored backup needs one connect to that machine before Sim has its catalog.
  A virtual session records nothing.
- **The hub** is Valence's `createLocalHub` (`clients/js/localhub.js`), a
  page-resident hub on the session's `WebSocketImpl` seam. The normal
  `connect()` rides it, so every pane, the builder, plugins, the graph and the
  strip work unchanged (the Prime Rule, §2). It validates and clamps writes,
  latches the safety ops and arbitrates sources; it models no motion, and
  position and telemetry hold at the snapshot. It never sends a
  `hub_instance_id`. Sim on a saved hub is always this replay.
- **The built-in machine** (operator rulings 2026-10-08, `ph-5u0g.1`): the
  user sees `Neutrino` (row name, hub name, log tag) and a `ν` badge
  (operator 2026-10-15; the word "virtual" lives only in the badge's tip),
  both from `src/model/builtin.js`; how it works is never a UI string.
  Neutrino is the hub firmware built to wasm, running in process (the
  emulator; Nucleus `sim/neutrino/wasm`),
  vendored in `src/model/neutrino/` and pinned in `neutrino.pin`, on every
  platform. A worker (`src/model/neutrino.worker.js`, inlined
  into the bundle) owns it and its clock; the page joins it through
  `src/model/neutrino-bridge.js`, a WebSocket stand-in handed to the normal
  `connect()` and a token provider that mints at its `/uitoken`. It is a full
  hub: patterns, Kinetic, telemetry, and it moves. It boots homed and with the
  pairing window open (the twin's stand-in for the PAIR button tap), so the
  shell's knock lands as push-to-pair; with Open to LAN on it boots with the
  window closed. It opens no socket, so it never broadcasts. Its state (settings, presets, pairings, `hub_instance_id`)
  persists as one blob in `phosphor.builtin.state`. The session is not marked
  virtual and is recorded in the vault like any hub; only its host
  (`builtin`) sets it apart: never saved, never the reconnect target, no
  RFC-053 datagram. Any disconnect stops it (the worker is terminated). Its
  log lines land in the Log tab under its name. The exe is standalone.
- **Open to LAN** (operator rulings 2026-10-10, `ph-li30`): a desktop shell
  setting, off by default (Settings, `openToLan`, port `lanPort` 82). While it
  is on and Neutrino runs, `src-tauri/src/lan.rs` listens for WebSocket on every
  IPv4 interface and answers the SPEC 13.8 UDP port; `src/shell/lan.svelte.js`
  carries each remote's frames and each datagram to the worker over one ordered
  Channel and back by batched invoke. Every remote is one more session of the
  same hub (`neutrino_connect`), so tiers, the trust ledger, pairing and
  ownership are the hub's own; the hub also builds the discovery reply and
  latches an RFC-053 ESTOP datagram (`neutrino_datagram`, the board's
  responder). Nothing serves `/uitoken` on the LAN: a remote starts at
  `watch` and pairs. Opened to the LAN, Neutrino boots with its pairing window
  closed; the section's Pairing window button is the twin's PAIR press
  (`neutrino_pair_press`). A port it cannot bind (taken, or under 1024 without
  privileges on Linux and macOS) falls back to one the OS assigns, and
  discovery advertises the bound one. Off, a port change, Neutrino stopping or
  Phosphor exiting sends every remote GOODBYE `NORMAL_CLOSURE` and closes it;
  while the hub lives on, each remote's session also gets that GOODBYE so the
  hub releases what it owned. The status line reads `Open to LAN · <address>:<port>
  · <n> connected`; this PC's own Neutrino never appears among its LAN scan
  results. Windows asks about the firewall the first time; the shell never
  edits firewall rules.
- **Picker**: the Hubs pane lists Neutrino last, always, badged `ν` in the
  third accent (`--highlight`, never warn amber), focusable, with the tip
  `Virtual: Nucleus firmware emulated in the app` (tip.js, and its
  aria-label);
  the subline reads `The hub as software`, then `Nucleus <version>` with a
  Stop while it runs; Connect boots it.
  Each saved hub with a vault record offers Sim (the replay above). Never
  auto-connected, never saved, never the reconnect target.
- **Marking**: the hub title reads `<name> (virtual)`, the phase chip reads
  `virtual` (warn) where a machine reads `live`. The strip stays
  rendered and acts on the virtual hub.
  The strip's status slot carries a standing
  `Virtual: settings stage for Merge` at the lowest priority (`ph-2eo`).
- **Merge** (`src/model/merge.js`, the Merge pane): a replay's ECHO on a
  `setting_key` field stages (machine key, field uid) to the applied value;
  never a secret, never `pattern.running` or `advgen.running` (a merge never
  starts motion). With the same machine live, each staged field shows the
  hub's value and the staged one, pre-ticked where they differ, inert ("not
  on this hub") where the live catalog lacks the field or its type, channel or
  key changed. Apply sends one intent per ticked row in catalog order, awaits
  each echo, confirm-gates destructive and background-run rows (SPEC §8.8,
  RENDERING §10.1) and drops applied rows from staging (`phosphor.merge`).
  Another machine gets a sentence and no rows.
- Layouts, plugins and theme are client state: edits made while virtual are
  already saved.

### 10.11 Navigation: three tiers (operator ruling 2026-10-02, RFC-094)

The sidebar draws the registry's `ui_nav_tiers` in order, each as one
section, and never a grouping of its own (RENDERING §3; Valence RFC-094,
LANDED 0c33da4). Tier and category ids come from the generated vocabulary
(`UI_CATEGORY_TIER`, `UI_NAV_TIER`); labels are ours.

| Tier | Section label | Holds |
|---|---|---|
| 1 `machine` | Machine | Dash, then the hub's tier-1 categories in registry order (Generator, Motion, Limits, Hardware, System, Other, Setup when emitted). Vendor and untaught ids are tier 1. |
| 2 `link` | Valence | Pairing, Link (the protocol view), Log, then the hub's tier-2 categories (Network, Session) when emitted. Shown once a catalog is adopted. |
| 3 `client` | Phosphor | Display and Plugins, then the shell's panes (Hubs, ButtplugIO, Settings, Merge, About). The shell's Settings hosts the Display editor, so the shell draws Settings and no Display. |

- Subgroups (Motion's Tuning, System's Library) are sections and drill-in
  pages of their category (RENDERING §11), not sidebar rows. A group is
  promoted by its whole field count, shown or not, so the advanced toggle
  never moves a page.
- Sections (operator ruling 2026-10-02; Valence RFC-096 landed,
  RENDERING §3; a presentation choice under RFC-080). A group string's first " / " splits
  it into a section and a card title: `Tuning / Planner` is the Planner
  card in section Tuning; an unprefixed group is a card with no section.
  The wire string is RENDERING §3's free-text subgroup, unchanged, and stays
  the card's key. A page draws its cards with no section first, then each
  section's cards together, sections in order of first appearance; catalog
  order holds within each, diagnostic cards last in their section, and the
  diagnostic cards with no section after every section under one
  Diagnostics header row (collapsed by default, RENDERING §9). Shown, a
  diagnostic group named like a live one is that card's tail, not a card of
  its own (`ph-vrg`). One header row heads a section's run: text and a hairline
  on the page in the card titles' type step, never a band or a third tint
  (§10.6), a top-level grid row with no grip and no number. Each card is
  still promoted on its own (glance, handheld); the header stays. Seams:
  `splitGroup` and pass 3 in `src/model/settings.js`, `settingItems` in
  `src/App.svelte`, `.dash-section` in `src/ui/dash/DashGrid.svelte`
  (`ph-efai`).
- Sub-items and the page pill (operator rulings 2026-10-05, `ph-lxea`):
  the Dash's layouts are indented sub-items under Dash as plugin pages are
  under Plugins, their list edge inset about 10 px from the Dash pill's,
  text indent unchanged. The selected category page's pill grows to hold its
  page operations inside it, inset, never indented: count then item,
  `[4 diag] [3 adv] [reset]`, a button absent when its count is 0. Reset is
  a 1 s hold, released early does nothing. ButtplugIO keeps its own row.
- Category 1 reads "Generator", the protocol view reads "Link", the built
  home page reads "Dash". Tab ids are storage keys and do not follow the
  labels: `machine` (the Dash layout), `valence` (Link), `cat<id>`.
- Icons: one table, `src/ui/navIcons.js`, keyed by `ui_categories` id and by
  our pane ids; an untaught or vendor id, or an unknown pane, draws the
  `other` icon. 16 px, open paths, 1.5 stroke, currentColor, the flip and
  override glyphs' style. Expanded and collapsed rails draw the same icon.
- The served page shows the Phosphor section with Display and Plugins; shell
  panes and the shell shading stay shell-only.

### 10.12 Responsive layout (operator rulings 2026-10-05, `ph-mdqo`)

The layout solves a problem over widths, never per width: every rule here
derives from one unit, and no size is tuned by hand.

- The unit is the LAYOUT COLUMN, 2 rem: the grid cell at 1x DPR and the
  default scale (36 px at 100 %). It follows the UI scale and the browser's
  text size, never the DPR. The grid cell (§10.5) shrinks in CSS px on a
  dense screen while text does not, so counting grid cells would put a
  retina laptop in the widest bucket.
- `cols` is the whole layout columns across the window. A field's floor is
  8 columns. The BUCKET starts from a 12-column floor and doubles per step
  (operator ruling 2026-10-05):

| Bucket | `cols` | At 100 % (CSS px, 35.84 px a column) | Typical |
|---|---|---|---|
| 1 | under 12 | under 430 | a watch, a phone upright |
| 2 | 12 to 23 | 430 to 860 | a phone on its side, a small tablet, a narrow window |
| 3 | 24 to 47 | 860 to 1720 | a tablet on its side, a laptop, the 1428 launch window |
| 4 | 48 to 95 | 1720 to 3441 | a 1080p or 1440p desktop at full screen |
| 5 | 96 and up | 3441 and up | 4K, ultrawide |

| Bucket | Hero budget | Rail | Sidebar | Card body | Seed rung | Plugin page |
|---|---|---|---|---|---|---|
| 1 | 45 % of the height | the mini; tap opens the vertical rail | the phone menu (2026-10-08; was: menu stack at glance, else tab strip) | 1 column | compact | the host's stacked default |
| 2 | 45 % | the mini; tap opens the vertical rail | the phone menu (2026-10-08; was: tab strip) | 1 column | compact | stacked default |
| 3 | 33 % | horizontal in the hero bar, hideable to the mini | by the renderer class: tab strip, or the rail at `full` | field floors across the card | normal | the page's own layout by its card width |
| 4 | 33 % | horizontal, hideable | rail | field floors across the card | normal | the page's full layout |
| 5 | 33 % | horizontal, hideable | rail | field floors across the card | normal | the page's full layout |

- Hero budget: the strip plus the rail fit inside the budget's share of the
  window height; short of it the rail takes its mini form until the window
  grows, the numeral scales inside the budget (`--num-h`), and the plan
  strip draws one row. The stop pair never moves (RENDERING §8.4 row 11).
  45 % keeps the strip under half of the 390 px floor (§10.4).
- The phone menu (operator ruling 2026-10-08, `ph-5u0g` peeve 2): in buckets
  1 and 2 the sidebar collapses to a hamburger at the left end of the top
  bar; it opens the desktop sidebar's content (§10.11: the three tiers, the
  Dash's layouts with `+ Add layout`, the plugin pages, the page pill's
  operations) as a drawer from the left edge over the page, closed by a pick,
  a tap outside or Escape. The tab strip, whose row overflowed at phone width,
  is retired there; the Dash's + moves into the menu. The drawer overlays,
  so nothing shifts. It starts under the top strip, so the hamburger and the
  stop pair stay uncovered; focus moves to the selected entry on open and
  back to the hamburger on close. The drawer is compact (operator
  2026-10-09, `ph-5u0g` peeve 13): one narrow width (12 rem), as tall as its
  rows and ending clear of the bottom corner (scrolling past that), every row
  at the compact tap height, the Phosphor section in flow like the others;
  the desktop rail's shaded foot block is the rail's alone. The page operations ride the drawer's pill
  and stay in the page footer too, one tap from the thumb (`ph-5u0g.4`, the
  agent's reading, veto-able). The drawer ends with Docs (§10.13). Seams: `src/App.svelte` (`sideTabs`, shared
  with the desktop rail), `src/ui/PhoneMenu.svelte`, the hamburger in
  `src/ui/LinkBar.svelte`.
  - Android back (operator 2026-10-11): the system gesture and button reach
    the page through Tauri's back-button listener (`src/model/back.js`, App).
    First match wins: close what is on top (an overlay, by the Escape it
    already honors; page fullscreen; the drawer while there is a page to
    return to), leave a drill-in page, return to the previous page (the
    user's page switches, 50 kept), open the menu; at the root with the menu
    open the first press says "Press back again to exit" in the status slot
    and a second within 2 s goes to the shell's close gate, which closes at
    once when idle and asks for the hold otherwise. Back never writes to the
    machine. Desktop has no back.
- The phone class (Fable's pick 2026-10-08, `ph-5u0g`, veto-able): a coarse
  pointer and a shortest viewport side under 500 px clamp the bucket to 2 or
  under and the renderer class off `full`, so a phone on its side (a Pixel 10
  Pro XL is about 990 px wide) keeps the phone layout: the menu, the pinned
  footer and status row, the quick rail and the compact hero. It is defined
  once (`phoneClamp`, `src/model/rclass.js`; `view.phone` and
  `<html data-phone>`, `src/model/viewport.svelte.js`) and every consumer
  reads the bucket and class; the two scroll modes in `src/style.css` follow
  `<html data-rc>`, not a width query. There the status row is one line at
  the tap height, its facts ellipsized, never wrapping.
- Sidebar: the renderer class (§10.4, RFC-062 draft) still picks the nav
  model, rail or tab strip; the bucket decides everything inside it. On the
  tab strip the page operations stay in the page footer (§10.3).
- Card body: §10.5's one rule; the columns are whole field floors across
  the card, the remainder stretched. The seed rung is the density a
  first-run seed gives a control (`ph-z50z`); a control's own rung follows
  the cells it holds.
- Plugin pages: a page reads the bucket like the host and declares its
  layout per bucket or takes the host's stacked default; the host
  guarantees no horizontal overflow and the 40 px target in buckets 1 and 2
  (`ph-cqz6`, [PLUGINS.md](PLUGINS.md), Pages).
- Mechanism: `src/model/viewport.svelte.js` derives `view.cols` and
  `view.bucket` (1 to 5) on resize, scale, theme and text-size change,
  deferred while a pointer is down like the class, and mirrors them on
  `<html>` as `data-bucket` and `--cols`. CSS reads `:root[data-bucket]`,
  JS reads `view.bucket`; nothing else reads the window width for layout.
  No hysteresis: nothing a bucket changes feeds back into the width.
- The count of five is the operator's proposal, derived here; changing it
  is a change to the doubling rule, never a new threshold.

### 10.13 Interaction (operator rulings 2026-10-05, `ph-mdqo`)

- Look for (F3, `src/ui/LookFor.svelte`): the index holds every page (the
  categories, Pairing, Link, Log, Hubs, Settings, Plugins, ButtplugIO, each
  plugin page, each dash layout), every settings entry and every control on
  a plugin page, and rebuilds when any of them changes. Matching is fuzzy,
  Blender F3 style: words in any order and subsequences ("spd in" finds "In
  speed"), ranked by how tight the match is, a label hit before a path hit.
- Docs (operator 2026-10-20, `ph-fhu8`): F1 shows one note in the status
  slot, `F1 again: docs for this page · Esc to cancel`, for 3 s (over a
  link fault, so it shows on Hubs too); F1 again inside it opens the docs
  page for what is on screen in the system browser, a new tab in a browser
  build, with no `Open link?`: the second press is the confirm. Escape or
  the 3 s cancel it; a pending confirm blocks it. The phone has no F1: its
  menu ends with Docs, the same page through `Open link?`. The page map is
  `src/ui/docs.js`: the funscript player, the node graph (focused or
  fullscreen), Plugins and other plugin pages, Hubs, Pairing and Log to
  their pages and sections of openvalence.org/phosphor/docs, anything else
  to its index. Key help moves from F1 to ? (Shift+/), never from a text
  field.
- In the node editor F3 is the node search (operator 2026-10-09,
  `ph-5wo6`): every node source on the same matcher, Enter adds at the
  pointer, Shift+Enter shows the one placed; its add menu groups sources as
  the pages do (docs/GRAPH.md, The add menu), and a node names its card,
  desc, range, socket roles and live state (docs/GRAPH.md, What a node says).
- History: the last 256 setting writes this session made, each with its
  before and after, in a visible list (the Log pane's Changes feed), each
  undoable; Ctrl+Z undoes the latest outside an editor that owns its own
  undo. Revert changes returns every changed setting to its value at the
  moment Phosphor connected (the session baseline); a hazard write (one that
  needs a confirm, a destructive or background-run setting, a run switch)
  is skipped and listed by name. Moves and actions are not history.
- Motion: the common animations run app-wide (page and pane transitions,
  list enter and exit, hover and press, the value-change afterglow, the
  rail's hide, popovers), on one set of duration tokens in `src/style.css`.
  Settings > Legibility carries Motion: System, Reduced, Full. System
  follows `prefers-reduced-motion`; Reduced and Full override it. Every
  animation keys off one class, `html.still`, which the theme's motion 0
  also sets, and a minimized shell window too (WebView2 keeps drawing a
  minimized page); no component reads the media query itself.
- The motion system (ruled 2026-10-18, `ph-kgck`). Tokens in
  `src/style.css`: `--t-quick` 120 ms (hover, press, tooltips, menus),
  `--t-move` 200 ms (pages, drawers, dialogs, list rows, boxes sliding),
  `--t-slow` 320 ms (the link dot's color);
  `--ease-out` (cubic-bezier(.2, .7, .2, 1)) for things arriving and
  `--ease-settle` (a critically damped spring, soft start, no overshoot) for
  things travelling to a new place. Script motion uses the primitives in
  `src/ui/motion.js` (`fade`, `rise`, `drawer`, `flipMove`, `flipFollowers`,
  `riseIn`), never a duration of its own. Rules:
  - Purposeful: motion says where a thing came from or went (a drawer from
    its edge, a list row to its new place, the boxes after an opened card),
    never decoration.
  - Interruptible: a change the user can reverse runs on a CSS transition or
    a Svelte `transition:` (both continue from where they are); keyframes
    only for one-way changes.
  - Arrivals animate, dismissals are instant: the phone drawer, a dialog,
    popover, menu, Key help, F3 or the Dash edit chrome arrives in motion and is
    gone on the frame it is closed, out of the DOM and the focus order at
    once. Things that change place (list rows, boxes after a height change,
    the rail's faces) animate both ways.
  - Transform and opacity only. A height change (a card or a `<details>`
    opening) moves the boxes after it by FLIP: the layout changes at once and
    they slide from where they were by `translate`. A sticky or fixed bar
    (the Dash edit toolbar) and an arriving page fade and never travel: a
    transform on them sends a scroll-into-view made meanwhile to the wrong
    place (measured: the Dash scrolled 440 px past its grid).
  - Nothing blocks input. No view transitions: in Chromium 151 every form,
    document or scoped, takes the pointer events in its scope for its
    length, and `pointer-events: none` on the pseudo-elements does not pass
    them (measured 2026-10-18); a document one would hold the stop pair. A
    page switch keeps the arriving page's own fade, opacity only, so the
    page answers from its first frame: a travel transform on it threw a
    scrollIntoView made in its first frames (F3's jump to a setting) 12 px
    off. A theme change is atomic.
  - Safety UI is never animated in or out: the top strip, the stop pair, the
    status slot, the home menu and the confirm prompt change on the frame
    they change. The rail's faces cross-fade, the leaving face inert at once.
  - A degradation shows on the frame it happens (the link dot going stale
    or offline, a fault, a refusal); only a recovery may settle (connecting
    to live morphs the dot's fill over slow).
  - Live readouts are never smoothed (the numerals show the newest sample);
    the Dash grid never animates a card's place.
  - Under `html.still` every token is 0 ms and no primitive runs.
  - Proof: `test/motion-probe.mjs` (boxes of the bar, strip and stop pair
    every frame, frame pacing at 4x CPU throttle, a press on the e-stop
    mid-transition, no animation under Reduced, idle main-thread time).
  - The operator's rulings (2026-10-18, on the prototype):
    1. Things open with motion and close instantly.
    2. Page switches keep the plain fade.
    3. The rail's faces cross-fade; the outgoing face drops input at once.
    4. The desktop right dock slides in over the page, then the content
       re-fits once, at the end (`Dock.svelte`, `slideIn`). Closing is
       instant; the handheld drawer slides in from the right edge.
    5. Fault, refusal, halt, override and unattended always appear in the
       status slot on the frame; notes and idle text may cross-fade.
    6. The next batch starts with the HeroStrip collapse (it animates
       `grid-template-rows`, layout every frame), then the funscript player's
       panels, the node editor, the sidebar collapse and the segmented
       controls' indicator: child beads of `ph-kgck`.
- The context menu (operator 2026-10-09, `ph-kyjd`; 2026-10-10, `ph-hi4i`):
  the shell's own menu replaces the webview's everywhere, text entry
  included; a release build turns WebView2's off at the source and a dev
  build keeps it behind Shift. A right-click, a long press, the menu key or
  Shift+F10 lists the targets under it, innermost first: a plugin's own
  element (`api.ui.menu`), the field (Copy path, Copy value, Paste value,
  Reset to default, Send to node editor, Show in history), the module or
  card (Copy path, Send fields to node editor), the page (Edit layout, Show
  advanced, Show diagnostic, Reset page to defaults; on a plugin page
  Fullscreen and Manage plugins); plugins add items (docs/PLUGINS.md,
  Context menus). Text entry lists Undo, Cut, Copy, Paste and Select all
  first, then the field's items when it is a field's input. No menu reads
  the clipboard to open: Paste and Paste value read it on the pick, through
  the native clipboard in the shell, and a value that does not fit is
  refused in the status slot. Copy path is the Valence path,
  `valence://<hub>/<identity>` (Blender's Copy Data Path). It opens in the
  top layer under the strip and moves nothing. Seams:
  `src/ui/contextmenu.js`, `src/model/identity.js`.
- Add to Dash (operator ruling 2026-10-10, `ph-hi4i.1`): a field or module
  item on the full class (§10.1) that opens a submenu: every Dash in sidebar
  order, then New Dash…. A Dash that holds the item wears a check (a mark:
  the row stays a menu item), and choosing it opens that Dash with the card
  in view; any other takes the item. New Dash… turns into a name field in place with the Add layout
  rules: Enter keeps, a taken name is marked, Escape or an empty name goes
  back. The submenu opens beside the menu on hover, a click, ArrowRight or
  Enter, and ArrowLeft or Escape closes it back to its opener; a tap opens
  it inline under the opener. Seam: `src/plugins/kit.js` `menu` (`items`,
  `checked`, `ask`).
- Touch (operator 2026-10-17, `ph-7v53`, `ph-5wsk.4`): a control in a
  scrolling page reacts to a touch or pen only once the gesture's intent is
  clear, the touch-slop rule of the native platforms (Android
  `ViewConfiguration.getScaledTouchSlop`, 8 dp; iOS `UIScrollView` delaying
  its content's touches; Material and the Apple HIG on controls inside scroll
  views). A press changes nothing. Past 8 CSS px (already device-independent,
  so no further scaling), movement along the control's axis claims the
  gesture and the control adjusts from the value it had, never jumping to the
  finger; movement across it is the page's scroll and the control never
  changes; a 400 ms hold also claims; a cancel (the browser took the scroll)
  ends with the value untouched. A tap on a slider's track moves nothing and
  focuses it. Every draggable declares the `touch-action` the page keeps:
  `pan-y` on a horizontal control, `pan-x` on a vertical one, `none` only
  where a control owns both axes outside any scroller along them (the engaged
  node editor, the arcade canvas, a layout card in edit mode). Under touch a
  knob turns on a sideways drag (under a mouse, a vertical one); a plugin's
  2D handle claims on intent along its own way. Buttons and toggles act on a
  clean tap (the click), never on a press; the stop pair keeps firing on its
  tap with no added wait. A mouse keeps its behavior: a press on a track
  jumps and drags at once, Shift fine, Ctrl snap (§10.5). The wheel scrolls
  the page over a slider or knob unless it holds focus. One helper, the
  kit's `drag()` (`src/plugins/kit.js`); every native range rides it through
  `src/ui/touchrange.js`. Tests: `test/drag-slop.test.mjs`,
  `test/touch-slop.test.mjs`.
- The right dock (operator 2026-10-09, `ph-kyjd`; amended 2026-10-10,
  `ph-6ydd`): a region plugins register, hidden until a dock exists and
  closed until the user opens it from its toggle at the right end of the
  bottom status row, beside the UI scale (§10.3). Open on the desktop it is a
  column beside the content and narrows it; on the other non-phone classes a
  drawer from the right edge between the top strip and the bottom bars, never
  over the stop pair or its own toggle. One open state serves the dock, the
  toggle and the stored pref; withdrawing the last dock closes it, so the
  next one arrives closed. Quick access docks per connected hub: its toggle
  exists while that hub has pins, and the last unpin there withdraws the dock
  and closes it, whatever other hubs hold. The phone class
  has no dock (operator: "unlikely to be used with mobile, have to cut some
  things for space"): no toggle, no drawer, and a plugin's dock-bound menu
  items (`needsDock`) are left out; what a plugin stored stays for the desktop
  and the plugin stays installed. The quick access tray is a factory plugin
  on it (docs/PLUGINS.md, The dock). Seams: `src/ui/Dock.svelte`, the toggle in
  `src/ui/FootStrip.svelte`, `host.js` (`dockable`).

### 10.14 Health (operator rulings 2026-10-09, `ph-9t5l`, `ph-9t5l.1`)

When something degrades, Phosphor says what and why, in plain words, with
one thing to do. Nothing degrades silently, and nothing leaves the device on
its own: no continuous telemetry, ever.

- The Link card also lists the address and the control list, the Machine
  card the firmware: the readings the top bar dropped (§10.3).
- Three areas: Link, This device, Machine. The 29 conditions, their
  thresholds, holds and words are one table, `CONDITIONS` in
  `src/model/health/core.js`; the design survey is the `ph-9t5l` note. A
  condition's line is a measured fact with the number that raised it
  ("Memory up 140 MB in 35 min", "Motion paused 420 ms · WiFi delay 300 ms
  (likely)"), never a verdict about Phosphor; its tooltip and its incident
  say what was measured, since when, the threshold and one action, never the
  line again (COPY.md rule 11), with one plain sentence for an average DIYer
  in the incident. Jargon (RTT, loop lag) lives only in the evidence line.
- Growth (D4) is a leak, never a GC sawtooth: each 5-minute block's lowest
  memory reading higher than the block before for 30 minutes or more, and
  100 MB up over the run; it holds while the floor stays 50 MB up. Workers
  piling up (D6) are their own condition with their own count.
- The flagship case is a stream cutout, classified by cause, first match
  wins: CLIENT (a move left after the hub's last one ended, or with less lead
  than the hub needs; or the hub ran dry right after this page stalled or
  hid), NETWORK (the uplink delay, CLOCK at 2 Hz while streaming, ate the
  lead; or a position-update gap while this page ran), HUB (the hub reported
  no plan in flight while moves it was sent should run, nothing else
  explains it, and it logged warnings), else UNKNOWN. Phase 1 has no
  hub-side arrival stamps: CLIENT from the send itself is decisive, every
  other verdict is marked likely. The hub's own word on a starvation is read
  from roles alone (`plan.duration`, `plan.elapsed`); the first second after
  a stream starts is the hub ramping in and is never a cutout.
- Video drops (`ph-9t5l.7`): a playing video's counters
  (`getVideoPlaybackQuality`) are read once a second while it plays and the
  page shows, never per frame. Drops count only past what the screen can
  show: a screen at hz shows at most hz frames a second, so a 120 fps file on
  a 60 Hz screen skips half by design, and the judge is min(video fps x
  speed, hz). The screen's refresh is the frame bursts' rate over 30 s (the
  mean of those within 10% of the fastest); the video's frame rate is its
  decoded frames over media time, never the presented cadence a slower
  screen caps. Raised over 1% of the frames the screen could show in 30 s,
  in 3 separate seconds or more, after 20 s of play, held 5 s; clears under
  0.5%. A one-frame blip every few seconds stays under it ("Video dropped 42
  frames in 30 s").
- Hysteresis: a condition enters after its hold and clears after its clear
  hold; same-condition episodes within 10 s are one; a re-entry within 60 s
  of a clear reopens the incident (count + 1); severity rises inside an
  incident (warn to act by rate, 3 cutouts in 60 s) and falls only when it
  closes. A measured cause is never overwritten by an inferred one.
- Where it shows: one Log line per incident (source and tag `health`), its
  text updated in place and its tooltip the detail; the row opens to an
  Incident button that shows it on the Health view; the Health view (Log page,
  Health tab) with the three cards, the Link card's 2-minute strip (round
  trip, sent ahead, pauses) and the incident list; the top strip's status slot
  takes act and warn, below link fault, unattended, refusal, the jog note, the
  history message and the latch notices, act above the safety edge, warn below
  it, a 5 s minimum dwell (`health.slot`, drawn by TopStrip); the slot's line
  opens its incident on the Health view.
- Local only: a 10-minute ring at 1 Hz, 10 Hz for the last 2 minutes of the
  stream signals; an incident keeps a snapshot of -60 to +30 s, the last 20
  in memory and the last 5 in `localStorage` so a reload keeps them.
- A machine value with no role (WiFi signal and drops, arrival lead, late
  plans, faults, hub memory, log drops) reads "not reported by this
  machine": those conditions bind when the Health roles RFC lands, never by
  a field name.

Reports (`ph-9t5l.1`): a report is a conversation, so it is a public GitHub
issue the user submits under their own account; Phosphor sends nothing.

- The review lists the exact bundle (`phosphor.health-report/1`), one row
  per field (plain name, what, why, value, raw JSON) from the one table the
  builder walks (`FIELDS` in `src/model/health/report.js`), so no field
  leaves without a row. The builder is an allowlist: numbers, fixed enums
  and version-shaped strings only; times count from the incident; no script
  or video name, position, clock time or date, machine name, address,
  session or instance id, token or log text. A report made while a video
  played adds the optional media block (size, both rates, speed, the
  window's frame counts, HDR screen, fullscreen, analyzer open) and the
  dropped-frame history; without one neither appears, so the bundle stays
  `/1`.
- Hold to send (1.5 s, `hold.js`) opens
  `issues/new?template=diag-report.yml` with the title and the `bundle`
  field filled in; over 7,500 encoded characters the full bundle is saved as
  `diag-report-<id>.json` to attach and the link carries the summary. Save
  report writes the same JSON with no account. In the shell the two acts are
  `src-tauri/src/report.rs` (the system browser, the Downloads folder).
- Sent reports (About in the shell, the foot of Health on the served page):
  id, local date, size, View, Request removal, Forget. Removal copies
  `/remove` and opens the issue; `.github/workflows/diag-report-remove.yml`
  deletes a `diag-report` issue when its author comments `/remove`.
- Operator setup: create the `diag-report` label (the form applies only an
  existing label), and the `DIAG_REMOVE_TOKEN` repository secret: a token
  whose user is an admin of openvalence/Phosphor, with the org setting that
  lets repository admins delete issues on; a fine-grained token scoped to
  Phosphor with Issues read/write (whether `deleteIssue` also wants
  Administration write is checked at setup). The workflow's run log is the
  audit trail.

### 10.15 The Link page (operator rulings 2026-10-10, `ph-bszw`)

- Sections, in order: Link health, Session and identity, Traffic, Channels
  and map, Refusals. The first three share a row from 60 rem of page; from
  36 rem Link health and Traffic stack beside Session and identity; below
  that, one column. The page is the one scroller: no table or list scrolls
  on its own. The channel list measures its own width: under 40 rem it drops
  dir, category and offered, under 24 rem class and last; a grant under the
  offer reads in emphasis, never amber. Copy identity sits in its card, not the
  lifted head, so it holds 44 px under a coarse pointer.
- Refusals: one row per NACK code, newest first: the registry name, its
  family (the `nack_codes` range comment), its meaning (the code's registry
  note, first sentence), the count since the hub was chosen, the age of the
  last one, the channels that drew it with their counts (channel 0 and ids
  outside the catalog read by their registry range), and the hub's last
  `detail`. A safety-family row (0x04xx, which the registry says UIs SHOULD
  render distinctly) wears `--warn`, never `--bad`. Log opens the Log page
  with `logView.find` set to the code name (`ph-s5mu.1`). Refusals come last,
  so a new code never moves anything else; the Link health row counts them
  and jumps there. Counts live in `machine.stats.nacks`; the 60-deep
  `events.nacks` ring stays for the Log.
- The channel map (`src/ui/ChannelMap.svelte`): the 16-bit id space as a
  256 x 256 grid, row the high byte, column the low byte. Device grid shows
  rows 0x00 to 0x7F as the RFC-047 0xCDSS grid: bands by class nibble,
  labeled from the registry, rules every 16 rows (class) and 16 slots
  (family); the box stays square, so its cells are twice as tall. Ranges on
  the neutral ramp: SESSION `--tx-mut`, spec-core `--line-4`, device-defined
  `--line-2`, its experimental span `--line-1`, user `--line-3`, reserved
  `--line-0`. Channels by class in the two accents, blue for what the hub
  reports and violet for what clients command: STATE `--reality`, EVENT
  `--reality` mixed half with `--tx-hi`, INTENT `--intent`, STREAM
  `--intent` mixed half with `--tx-hi`, STORE `--tx-val`. `--highlight` rings
  the selection only. The legend gives occupancy as allocated over range
  size, per range and for all 65,536 ids, and the count per class.
- Interaction: the pointer snaps to the nearest channel within 8 px (22 px
  under a coarse pointer); a one-line readout gives id, name, class, offered
  rate and subscribed state, or the range and `free` off a channel. A click
  or Enter selects the channel's list row and scrolls it into view. The
  selection is shared with the top bar's channel heatmap
  (`src/ui/linkview.svelte.js`): a heatmap click selects the same way from
  any page, its row centered when the click opens the page, and the page
  opened from the nav starts with none. The map
  is one tab stop, a listbox: the arrows step through the channels in id
  order, Home and End jump. The map box, the readout and the legend keep
  their size across hover and view, so nothing moves.
- Registry data the Valence JS client does not emit (`channel_id_ranges`, the
  grid's class nibbles and experimental span, the NACK families and
  meanings) is `src/model/registry-tables.js`, generated by
  `tools/registry-tables.mjs` from the sibling `registry.yaml`; `npm run
  check` fails when it is stale. Its upstream home is the Valence codegen.
- A refusal's meaning reads `src/model/nack-text.js` first: each code in the
  user's words, hand-written, falling back to the registry note for a code
  set to null (operator 2026-11-02). `test/nack-text.test.mjs` fails a
  registry code that has neither.
- Guard: `test/link-page.test.mjs` (`npm run check:link`).

### 10.16 Themes and variants (operator rulings 2026-10-10)

A **Theme** is a whole style: chrome, controls, typography, icons, textures, motion. A
**Variant** is one palette of a Theme; a pure recolor is a Variant, never a Theme. The color presets
(Phosphor, Tracer, Synth, Ember, Arctic, Vapor, Ultra, Sakura, Stealth, Slate, Warm ink, Paper) are the Variants
of the default Theme, **Phosphor**. The Display pane lists Themes first, then the active Theme's Variants.

- A Theme lives in `src/themes/<id>/` (manifest, theme.css, icons, optional fonts) and joins by one line in
  `src/themes/index.js`; its stylesheet is scoped by `html[data-style]`, loads by being in the folder, and
  reaches only shipped Theme ids. The engine's theme object gains `style` (the Theme; the earlier `skin` reads
  as it) and keeps `id` (a Variant's id): an old stored preset id maps to Phosphor plus that Variant.
- The shell's own surfaces carry stable part names (`data-part`: `top`, `bar`, `strip`, `stop-frame`, `rail`,
  `card`, `caption-btn` and the rest, `docs/THEMES.md`, Parts), the rail's glyphs an icon registry (`data-icon`),
  and `style.css` a few Theme tokens (`--font-head`, `--tex-page`, `--tex-card`, `--frame-w`) a Theme's sheet sets.
- Safety is not a Theme's to restyle (law 13): the stop pair, the safety edge, the write ladder, warn and error
  states and the stale states look the same in every Theme; a Theme dresses their surroundings. The kit
  (`node test/theme-skins.test.mjs --theme <id>`) lints and measures it.
- A Theme may ask the window for an OS material (Mica, Acrylic, macOS vibrancy and `NSGlassEffectView`); the window
  is created transparent on Windows and macOS, every other Theme paints an opaque body, and a fullscreen page is
  always opaque. Without the material the Theme draws an opaque look of the same style.

### 10.17 Neutrino, the dev tool (operator 2026-10-16, `ph-1wa3`)

A standalone desktop app, `neutrino/` in this repo, for visual testing and
validation of Valence clients: one window, one machine you can see. The wasm
Neutrino built into Phosphor stays exactly as it is (10.10).

- **Processes.** The app (Tauri 2 + Svelte 5) runs the native Neutrino, the
  Nucleus twin that compiles the board's own hub, delegate, arbiter and
  generators, as a sidecar on a real WebSocket port with discovery and
  `/uitoken`, so Phosphor, Garnet, MultiFunPlayer and scripts connect to it as
  to a machine. Build and pin: docs/BUILD.md, Neutrino, the dev tool.
- **The channel.** The page talks only to the machine's dev tool channel
  (Nucleus `sim/neutrino/README.md`): 127.0.0.1, text commands in, JSON
  snapshots out at 30 Hz with the 1 ms samples. It carries what the protocol
  never may: the PAIR and HOME buttons, the e-stop contacts, drive and switch
  faults, network faults. The page reuses Phosphor's tokens, themes and tips
  and nothing of `src/model/` but the theme engine: it is not a Valence
  client and never appears in the clients list.
- **The window.** Header: the `ν` badge, the machine's name and version, its
  WebSocket address (a click copies it), the client count, the theme, Launch
  another, and a big E-STOP that presses and releases the machine's contacts
  (the latch is the hub's; a client releases it). Rail to scale: travel, rail
  ends, the stroke window, the target, the carriage, and the plan strip's
  128 ms drawn running down from the rail. Rail and scope draw on every
  display frame at one render instant: the display's time minus a jitter
  buffer (Phosphor's render clock, about 37 ms at 30 Hz snapshots), the 1 ms
  samples interpolated there; the loop stops when nothing in view changes.
  Blur (Off, 180°, 360°, remembered) is a shutter: the carriage's time
  coverage of each pixel column over that share of the frame interval.
  Readouts: position, speed, acceleration, state, window, limits. Scope:
  position and velocity from the 1 ms samples, each lane scaled to what the
  window holds; spans 0.5 to 60 s by button or wheel, Pause (Space). Clients:
  slot, name, tier, session state, RTT at the hub, queued frames, drops,
  retransmits, each client's own latency, jitter and loss, Disconnect.
  Physical: PAIR (hold it, or Tap, Double, Hold 5 s) with its light, HOME (a
  press homes, a 3 s hold reboots and the app restarts the machine), Drive
  alarm, Switch fault. Network: latency, jitter and loss for every client,
  Drop Wi-Fi for N s. Log with a filter and a level.
- **Faults are a network's.** A frame is never lost: loss is a 200 ms
  retransmit that holds the frames behind it, as TCP under a WebSocket does.

### 10.18 The Windows portable build (operator 2026-10-17, `ph-5fdg`)

MSIX is the preferred Windows route, NSIS the standard one. The portable build
is contained: it writes only to its own folder, and that folder holds nothing
else.

- **The zip.** One top-level folder, `Phosphor/`, holding `phosphor.exe` and
  `phosphor.portable`, so Extract here and Extract all both give the app a
  folder of its own. The exe inside is the signed release exe.
- **The marker.** A file named `phosphor.portable` beside the exe turns
  portable mode on; its contents are not read. Only the marker does it, never
  the path. Delete it and the exe uses the installed locations.
- **The data folder.** `PhosphorData` beside the exe holds every write: the
  WebView2 user data folder (`EBWebView`: localStorage, IndexedDB, cookies,
  cache, so every page-side store including Neutrino's and the saved hubs),
  `logs`, `plugins`, `buttplug` (settings, device names), and saved health
  reports. Each app path goes through `src-tauri/src/portable.rs` `or()`; the
  main window is built in setup with the data folder as its WebView2 data
  directory. The Rust-side fetch keeps no cookie jar (its file lives in the
  user cache folder). No registry writes in either mode.
- **Not a folder of its own.** Before any write (data folder, log file,
  webview), a native Windows task dialog stops a launch from the root of a
  drive, Downloads, Desktop, Documents or the user folder: Move to its own
  folder (creates `Phosphor`, or `Phosphor (2)` and on, beside the exe, moves
  the exe, the marker and any `PhosphorData` into it, starts it there and
  quits; a failed move is put back and reported), Continue here (stored in
  `PhosphorData\location-accepted` once chosen, for that folder only), Quit.
  A launch from the temporary folder (an exe opened inside a zip) says to
  extract first and quits. An unwritable folder gets an error and quits. A
  launch that ends in Quit leaves no file anywhere. The dialogs are native
  because the webview writes its data folder the moment it starts.
- **About.** Settings, About shows Install: Portable and the data folder.

### 10.19 Upload firmware (operator rulings 2026-10-18, `ph-z6pz`; ruled 2026-10-19)

The flasher puts a Nucleus `.bin` on the connected machine over the hub's own
HTTP `/ota` (plain HTTP on :80, never over Valence: SPEC 1.2-8). The machine
is the authority: it takes an update only after a PAIR double press at the
machine and only while halted with motor power off (Nucleus `val-ktal`,
`flagship_p4/src/system/ValenceOta.h`). Phosphor checks, labels and reports;
it never decides.

- Where: one Firmware card at the top of the machine's System page, the
  registry's home for firmware (`ui_categories.system`: "power, thermals,
  memory, firmware, logs"). Setup is commissioning (RFC-079), not upkeep. The
  page exists only while a catalog is adopted, which is the "machine
  connected" gate. Shell only (Windows, macOS, Linux, Android; not iOS): the
  web builds are https and cannot reach a hub's plain HTTP, so the card is
  absent there. Absent for Neutrino; on a Bluetooth link the card says
  "Needs a Wi-Fi link: connect by address". Any tier sees it: the press is
  the authority, not the session.
- Checks before anything is sent, all local: ESP image magic 0xE9, chip id
  P4 (0x0012 at header offset 12), the `esp_app_desc` magic, project name
  and build, and the FIRMWARE_VERSION string compiled in (exactly one, the
  rule `tools/ota.py` uses). A failed check names the fault with one action
  and disables Update.
- Board: the descriptor's version is `<product>/<git label>` (Nucleus
  `flagship_p4/CMakeLists.txt`, `val-3yls`); `nucleus-p4` reads "Flagship
  image" and `nucleus-p4b` "Barnacle image" in the Image row, an image built
  before the board went in "No board". The machine refuses another board's
  image, and one naming none, with a 409 before it erases anything (Nucleus
  `OtaArm.h` `imageFit()`); Phosphor says so first, while the file waits, in
  the status slot ("Barnacle image on a Flagship: the machine refuses it",
  "Image names no board: the machine refuses it, use USB"), the running
  board read off `/diag`'s FIRMWARE_VERSION suffix (`-p4hub-barnacle` the
  barnacle, any other `-p4hub` the Flagship). Update stays on: the machine
  decides.
- Origin: the file's SHA-256 against every file of every release in the
  site's firmware index, https://openvalence.org/flash/fw/index.json
  (openvalence.github.io `tools/fw_index.py`: product, version, prerelease,
  per-file sha256), the web flasher's own list. "Official <board> <version>"
  on a match, with " · prerelease" for a prerelease, "Unrecognized build"
  otherwise, "Can't check: no published checksums" or "Can't check:
  openvalence.org didn't answer". Every label flashes; the label informs, it
  does not gate. This is the flasher's only request off the LAN, made when a
  file is picked, and the privacy page says so (openvalence.github.io
  `privacy.html`).
- Flow, one status slot: Update arms (`POST /ota/arm`), then "Double-press
  PAIR on the machine" with the window's countdown (60 s), polling once a
  second; approved starts the upload at once (the machine holds an approval
  30 s); progress in percent; "Restarting"; then `/diag` every 2 s for up to
  150 s. Done: the running slot changed and `img=valid` ("Updated to
  <version>"). On trial: the new slot with `img=pending` ("Confirming
  <version>"). Rollback: the machine restarted and the old slot is back
  ("The new firmware failed to start: back on <version>"). A same-version
  reflash moves the slot, so the slot, not the version, is the evidence.
- Refusals, plain words and one action each: motion running ("Motion is
  running: stop the machine first"), motor power on ("Motor power is on:
  latch the E-stop first"), the window closed ("The window closed: try
  again"), not approved (403: "Not approved: press Update, then double-press
  PAIR"), another request waiting, an image the machine refused, a broken
  upload ("The upload broke off: the machine keeps its firmware, try
  again"), no answer, an unreadable file. A 409 the machine words itself
  (another board's image, no board, busy) reads verbatim. A bench
  image's token path is not offered; a bench machine shows the same press
  flow and its 403 speaks.
- Layout: the card's rows (Running, File, Image, Origin, the status slot,
  the progress bar and the buttons) are drawn in every state, empty when
  unused, so no step changes the card's height (§10.12, no page shifting).
  The status slot changes on the frame (§10.13: a refusal or a degradation
  is never animated). Another machine connected clears the card: nothing
  of the last machine is shown as this one's.
- Mechanism: `src/model/flasher.svelte.js` holds the flow outside the card
  (the link drops during the restart and the page may re-render);
  `src-tauri/src/ota.rs` streams the image (the HTTP plugin's JS fetch sends
  a body as a JSON number array and reports no upload progress) and emits
  `ota-progress`, with one 120 s deadline over the request; Android's IPC
  has no raw body, so the command also takes the image as a JSON number
  array. Arm, status, `/diag` and the firmware index ride the plugin's fetch. An IPv6
  hub is bracketed in the URL.

### 10.20 The connecting page (2026-10-18, `ph-u3b2.1`, `ph-u3b2.2`, PROPOSED)

Until a catalog is in, the page area is the connecting page
(`src/ui/HubPicker.svelte`; in the shell its lists are
`src/shell/ConnectPane.svelte`, handed over by `src/shell/panes.js`
`bootPane`). It is never a dead end: every way out is on the page, none
behind the menu.

- Status: one line names the phase and the hub (Connecting, Handshaking,
  Receiving catalog, Redialing, Closed, Stopped). Redialing adds a line of its own,
  `Next try in N s · attempt N`, over a bar that drains to the next try
  (the backoff the library chose), and the close reason on a third line.
- Retry now and Stop sit in fixed slots, each disabled where it does not
  apply. Retry now skips the wait; Stop ends the redial for this session
  (the launch redial on the next start stays, pref `reconnect`).
- Address: the dialed address in an editable field; Connect dials what it
  holds.
- Machines: the saved hubs, the one being dialed marked, then Neutrino last
  with its `ν` badge (§10.10), each with Connect.
- Found: a LAN scan runs once when the page appears (UDP, no permission
  prompt); Scan repeats it, LAN then Bluetooth, as the Hubs pane does.
  Found rows append below everything else, so nothing moves.
- Troubleshooting, at the head's right end, carries the external-link mark
  and the tip `Open link`; it opens
  `openvalence.org/phosphor/docs/troubleshooting/#s-find` through the shared
  leave-app confirm below.
- Leaving the app (operator 2026-10-18): every link that leaves Phosphor
  asks first, in the one confirm layer (ConfirmLayer, never over the stop
  pair): `Open link?`, the destination as host and path, `Open link` and
  `Cancel`; Escape and Android back cancel. Only `Open link` hands it on:
  the system browser through tauri-plugin-opener (`open_url`, http and https:
  a LAN Stash server is http; the confirm is the safeguard) in the shell, a
  new tab in a browser build. A link
  never displaces a pending confirm (a hazard write's): it is not asked. One helper
  (`src/ui/external.js`) and one link (`src/ui/ExtLink.svelte`, the mark
  and the tip) carry it: this page's link, the credits (About, Plugins),
  the web build's Downloads, a plugin's `openUrl` and the health reports.
  F1 twice is the one link that does not ask: the second press is the
  confirm (§10.13, Docs).
- The hosted page keeps its address field and recent hubs; the status
  lines, Retry now and Stop are shared.

## Amendments

| Date | Section | Change | Approved by |
|---|---|---|---|
| 2026-09-26 | §4 | `renders` zones (instrument, card) superseded by grid placement; plugin widgets are placeable controls (§10.2). | operator |
| 2026-09-26 | §4, §7 | Plugin API freeze re-timed behind the control contract (§10.2). | operator |
| 2026-09-26 | §8 | Hub-served page is the backup delivery; parity may break (§10.7). | operator |
| 2026-09-26 | §8 | "Divergence is build configuration, never code" no longer binds shell-only capabilities; "mobile-first" under review (§10.7, §10.9). | operator |
| 2026-09-26 | §10 | The builder rulings (§10.1 to §10.9) established. | operator |
| 2026-09-26 | §10.1, §10.2 | Presentation-by-read/write-class rule, range-narrowing rule recorded; a momentary toggle mode was considered and withdrawn the same day (toggles are two-valued). Home-vs-derived-pages question closed: the home is additional, the catalog-built UI stays canonical. Law 10 uid carve-out and the presentation rule handed to a draft Valence RFC ("User-authored surfaces and presentation choice"). | operator |
| 2026-10-01 | §10.2 | Design as though RFC-080 is accepted: read/write-class presentations on (`CROSS_ARCHETYPE`), per-placement `look` (range narrowing, two-valued toggles) carried in the layout store, single fields placeable anywhere (RFC-080 leaves it open). Codes against a DRAFT RFC by ruling; C-5 flag recorded in §10.2. | operator |
| 2026-10-01 | §10.8 | An app's stop or disconnect leaves the machine holding its last target; the hub e-stop stays the only latch. | operator |
| 2026-10-01 | §10, §10.1, §10.2 | `ph-e82.1` items 1 (the home is an additional surface) and 3 (uid keys for unroled fields, inert when absent) confirmed as coded; the "nothing coded yet" note replaced by the per-phase commit list; §10.1 records the home's coded decisions. | operator |
| 2026-10-02 | §10.6 | Nests are fixed and grow to fit (scroll and fold retired); nothing on the home or a category page scrolls on its own; placements are absolute; two surfaces, card and sunken nest; the scale control moves into the edit-mode Layout menu (`ph-e82.22`). | operator |
| 2026-10-02 | §10.3 | RFC-085: the strip's mandatory pair is e-stop plus pause, each one two-state control (hold-to-release, Halted, Halt label without `estop_cuts_power`); stop, hold and every clear button retired; modules are one per pair (`ph-e82.12`). | operator (RFC-085 ruling) |
| 2026-10-02 | §10.10 | Virtual Valence (demo and configure mode) and the Merge pane established (`ph-6iu`). | operator (request) |
| 2026-10-02 | §10.3 | The page footer: the category page bar moves to a fixed bottom bar on every page, carrying the UI scale control and its Ctrl shortcuts (`ph-vdk.60.12`). | operator |
| 2026-10-02 | §10.1, §10.11 | Navigation follows Valence RFC-094's three tiers (Machine, Valence, Phosphor), replacing the client's own Machine/Console/Phosphor rule; the home page is named Dash, the protocol view Link, category 1 Generator; one registry-keyed icon table. | operator (RFC-094 ruling) |
| 2026-10-02 | §10.11 | Sections: a " / " in a group string names a section (Valence RFC-096 landed, RENDERING §3); a folded subgroup keeps one card per heading under one header row, unsectioned cards first (`ph-efai`). | operator (the page order is the agent's, veto-able) |
| 2026-10-02 | §10.3 | The shell's e-stop press also broadcasts the RFC-053 ESTOP datagram on every IPv4 interface, opt-out by a Settings pref, default on (`ph-y4er`). | operator (RFC-053 ruling 2026-07-29; the LAN-wide reach is the agent's reading, veto-able) |
| 2026-10-03 | §10.3 | Page fullscreen for plugin pages: in window or borderless, a caret hides the bar and strip, the stop pair stays top right at half opacity at rest (`ph-wb4j`). | operator (the pair's wake on pointer movement and its backing are the agent's, veto-able) |
| 2026-10-03 | §10.3 | The UI scale moves from the page footer into the right end of the bottom status row; a page with no controls has no footer; the rail and content outer edges match the hero panel's frame (`ph-5q67`). | operator (hiding the empty footer is the agent's, veto-able) |
| 2026-10-03 | §10.6 | Click to engage the node editor in its grid card, outside pointerdown, wheel or Escape to leave, focus-ring glow while engaged (`ph-n18c`). | operator (the click-not-pointerdown trigger and Open-only toolbar are the agent's, veto-able) |
| 2026-10-03 | §10.3 | The target numeral takes a typed jog: the rail tape's move, clamped to the tape's domain, disabled where the tape is (`ph-9kjh`). | operator (the recess at rest, the clamp note in the slot and leaving a source-owned rail to the hub's SOURCE_CONFLICT are the agent's, veto-able) |
| 2026-10-03 | §10.3 | The target numeral's recess goes: it reads as the plain intent numeral, a hidden feature (`ph-akeq`). | operator |
| 2026-10-03 | §10.3 | The bottom status row is one line always, with fixed-width compact values, the exact value on hover, one UI build:etag cell and ordered cell drops (`ph-wt7r`). | operator |
| 2026-10-03 | §10.3 | The rail row is the track alone, the panel inset equal on all sides; a generator's run shows the planned segment at the window's width, a foreign owner the plan strip; the plan readback moves into the strip (`ph-ryi7`). | operator (amber on a stalled or overrun plan, as the hub states no infeasibility, the readback while any plan streams, and the window description in the band's tooltip are the agent's, veto-able) |
| 2026-10-03 | §10.3 | Recess shadows replace scrollbars as the scroll affordance; scrollbars become a pref, off by default, asked once by the guided onboarding (`ph-inh5`). | operator (the 1 px lip on the shade, the page footer casting its own shade and the toggle's home in Legibility are the agent's, veto-able) |
| 2026-10-03 | §10.3 | The planned target, lag and speed stack vertically beside the big numeral, one row each, at every width but a handheld strip; the 1280 px side-by-side form clipped speed (`ph-pmor`). | operator (the row font one step down so three rows fit the numeral's box is the agent's, veto-able) |
| 2026-10-03 | §10.3 | A page registered `mediaFullscreen` (the funscript player) offers Fullscreen and In window / Borderless in its own hover bar; the footer offers neither (`ph-n4t7`). | operator (the event and html attribute seam are the agent's, veto-able) |
| 2026-10-03 | §10.3 | Page fill is a page property: a plugin page registered `fill` (the funscript player first) fills the desktop content pane's width and height, no bottom gap; other pages keep their flow (`ph-yuce`). | operator (desktop only, the 340 px card floor and the half-page Settings cap are the agent's, veto-able) |
| 2026-10-03 | §10.10 | Virtual Valence in the desktop shell is the real neutrino-sim run as a Tauri sidecar: a full hub that moves, dialed like a LAN hub; Sim on a saved hub stays the replay (`ph-wrml`). | operator ("yeah sidecar"; the ports, `--homed`, discovery off and no datagram are the agent's, veto-able) |
| 2026-10-05 | §10.3 | The page frame has one padding on all four sides, and no dead band between the hero rail's bottom edge and the first control row or above the rail (`ph-p43h`). | operator |
| 2026-10-05 | §10.11 | Saved layouts are sub-items of Dash in the sidebar, as plugin pages are rows; ButtplugIO stays its own row (the server is shell, the toys are the plugin half); the layout picker, Edit layout and the advanced/diagnostic toggle leave the page head (`ph-lxea`). | operator (where the head controls land is the agent's, veto-able) |
| 2026-10-05 | §10.5 | Spacing is a scale derived from the cell, so padding follows the UI scale; components carry no raw px padding or gap, enforced by a check (`ph-acnj`). | advisor, operator yes |
| 2026-10-05 | §10.5 | The rank seed gives a card its floor width, never the row, and packs the rest of the row by rank; each presentation has two density rungs, compact and normal, picked by the cells it holds, never under the 40 px target (law 12) and never hiding the four-state reason (law 5); plugin widgets take the same rungs through the plugin contract before its freeze (`ph-z50z`). No rewrite of the grid model: absolute placements, floors and nests stand. | advisor, operator yes |
| 2026-10-05 | §10.9 | A plugin page declares its layout per renderer class or takes the host's stacked default; the host guarantees no horizontal overflow and the 40 px target at handheld; every plugin page runs in the responsive matrix at the phone sizes; the funscript player first, the Pixel is the bench (`ph-cqz6`). | operator |
| 2026-10-05 | §10.3 | The no-page-shifting rule (2026-10-02) is written down and reads "no shifting from non-user input": a user's own act may change heights, state never may (`ph-mdqo`). | operator |
| 2026-10-05 | §10.3 | The page frame: no window side margin, the bars full bleed, the frame `--gap` on all four sides and between sidebar and content; the old 5 px reach to the hero outline goes (`ph-p43h`). | operator (2026-10-05 later: the sidebar sits flush left, no gap before it; the agent's four-side reading is withdrawn) |
| 2026-10-05 | §10.3 | Scroll recesses cover the scroller's padding and corners, take a theme ink, toggle with 2 px of hysteresis and move no box. | operator (`--bg-sunken` as the ink is the agent's, veto-able) |
| 2026-10-05 | §10.3 | The rail joins the strip as one hero bar with a divider; tape always shown; the span pill in the band, start and end on the axis row; a hide tab with a 64 px live mini rail, disableable in Settings; buckets 1 and 2 keep the mini and open a vertical rail pop-up. The slim/expanded flipper is withdrawn. | operator (the hidden state persisting and the pop-up held open during a drag are the agent's reading, veto-able) |
| 2026-10-05 | §10.3 | Strip buttons are one icon-above-word box with taller icons; Override draws arrows out of the window (lift) and in (return); Flip draws two arrows around a struck 0, one grey. Supersedes the 2026-10-02 glyph rulings of `ph-l1y6` and `ph-0hdh`. | operator |
| 2026-10-05 | §10.3, §10.11 | The advanced and diagnostic toggles and Reset move into the selected page's sidebar pill (count then item, Reset a 1 s hold); a category page on the rail has no footer; the tab strip classes keep them in the footer (`ph-lxea`). | operator (dropping the page's in-flight count on the rail, since every card head carries its own, is the agent's, veto-able) |
| 2026-10-05 | §10.5 | One card-body layout for fields and composites: whole field floors across the card, remainder stretched, no private grid in a composite, one type step per sub-group title and section header. | operator (the 8-column field floor is the agent's, veto-able) |
| 2026-10-05 | §10.5 | The spacing scale is five fractions of the 2 rem layout column, `--gap` among them (`ph-acnj`). | advisor, operator yes (the fractions are the agent's, veto-able) |
| 2026-10-05 | §10.5 | Modifier keys everywhere: Shift = fine, Ctrl = snap to the decade below the range's magnitude; the Shift x10 nudge flips; relative drags lower their gain. | operator (Shift's old "send on release" during a drag moving to Alt is the agent's, veto-able, flagged) |
| 2026-10-05 | §10.6 | The Dash is the only customizable page; its named layouts are sub-items under Dash with Default pinned first, `+ Add layout` last, a wrench on the selected layout, no pane head, drag reorder and hold-to-delete; category pages lay out from the seed and their saved placements stay inert. | operator (a new layout starting from the seed, the Layout menu's contents joining the edit-mode chrome and the second UI scale going, `ph-rk0`, are the agent's, veto-able) |
| 2026-10-05 | §10.6 | F2 or a double-click renames anything with a user name. | operator |
| 2026-10-05 | §10.9 | Mobile is no longer unresolved: §10.12's buckets 1 and 2 answer it; desktop-to-handheld projection stays `ph-e82.7`'s. | operator |
| 2026-10-05 | §10.12 | Responsive layout: five buckets counted in field floors of the 2 rem layout column, doubling per step; each sets the hero budget, rail form, sidebar form inside the renderer class, card columns, seed rung and plugin page layout; published as `data-bucket` and `--cols` on `<html>`. | operator (the five-bucket proposal; the 2 rem unit, the 8-column floor, the doubling, the 45/33 % budgets and the no-hysteresis call are the agent's, veto-able, count flagged) |
| 2026-10-05 | §10.13 | F3 indexes every page, settings entry, plugin-page control and dash layout and matches fuzzily; a 256-write session history with undo and Revert changes to the connect-time baseline, hazards skipped and named; app-wide motion with a System / Reduced / Full toggle on `html.still`. | operator (the Changes feed in the Log pane, Ctrl+Z outside editors and settings-only history are the agent's, veto-able) |
| 2026-10-05 | plugins | Funscript player: Open files leaves the main bar; Motion, Offset (in ms) and Invert join the wave preview's control bundle on a shadow plate at its corner; the preview takes the advanced generator's screen; a draggable viewer split; hiding a panel never shrinks the player; one transport row (prev, play, next, elapsed, heatmap timeline, remaining, volume, rate, graph toggle with its key, screenshot, layout, close). Text lands in [plugins/FUNSCRIPT.md](plugins/FUNSCRIPT.md) with the code. | operator (Open files moving to the Library head, and what screenshot, layout and close do, are the agent's, veto-able) |
| 2026-10-05 | plugins | Advanced generator: every input and handle sits on the sunk screen plate; the wave scope becomes a to-scale planned-motion strip (10 s default window, 1 s grid, up / number / down stepper, no caption); a plus spawns a 0.01-stroke dwell; handles drag at a lower gain. Text lands in [PLUGINS.md](PLUGINS.md) with the code. | operator |
| 2026-10-05 | §10.3 | The tape shows wherever a jog is possible; a source-owned rail keeps the planned segment in its slot (`ph-ryi7` stands) (`ph-mdqo.4`). | operator (the reading of "always visible" is the agent's, veto-able) |
| 2026-10-05 | plugins | Funscript player: the page's Settings take the library column's slot at full width instead of a half-page cap; the card turns handheld only when the card itself is narrow (`ph-mdqo.7`, supersedes the `ph-yuce` half-page cap). | agent, veto-able |
| 2026-10-05 | §10.3 | The strip's safety buttons draw at 75 % of the first icon-above-word size; Flip's struck zero is the hero numerals' slashed zero (`ph-9zdy`). | operator |
| 2026-10-05 | §10.12 | Bucket floor is 12 layout columns, doubling: under 12, 12 to 23, 24 to 47, 48 to 95, 96 and up; at 100 % about 430, 860, 1720 and 3441 CSS px; the field floor stays 8 columns. Bucket 3 now holds the launch window, so its seed rung is normal and plugin pages lay out by their card width there. | operator (the bucket 3 row is the agent's, veto-able) |
| 2026-10-06 | §10.5 | The resize floor is the card's own floor at its density rung: the seed's floor width (`ph-z50z`) joins the static and measured minimums, so no handle or key sizes a card under what the seed gives it (`ph-s7lj.1`). | operator (the floor binding the long side of a vertical placement, not its width, is the agent's, veto-able) |
| 2026-10-06 | §10.6 | A drag displaces: the dragged card lands where asked and pushes the cards it covers down, live; the cards it moved fall back upward; displacement over an insertion target because `place` already pushes down (`ph-s7lj.2`). | operator (gravity on the moved cards only, the old slot staying a hole, and Align taking the same push are the agent's, veto-able) |
| 2026-10-06 | §10.5 | The Dash grid is centered: cells stay square and the remainder is split evenly on both sides; resolves `ph-mdqo.15` (`ph-s7lj.3`). | operator (every DashGrid, category pages and nest subgrids too, is the agent's, veto-able) |
| 2026-10-06 | §10.5 | The resize floor is each card's own content minimum: the 16 rem field floor binds text and number-row cards only; a knob, toggle, indicator, action or safety op keeps its measured minimum and never grows on load to the field floor. Narrows the first 2026-10-06 floor row. | operator |
| 2026-10-06 | §10.5, §10.6 | Overlap and under-floor are allowed while editing and drawn red (`--warn` border, tinted plate, one-fragment tooltip); nothing saves while any card is red and it saves the moment the red clears; the drag displacement of `ph-s7lj.2` and every grow to the content floor are gone, so a saved layout is valid by construction; right-click opens the add menu at the pointer, the whole card moves it, the edit footer sits over the scroll shade, chrome selects no text (`ph-cxvc`). | operator (a resize also overlapping, ending edit mode red dropping back to the last save, a placed nest no longer growing to fit a member, a dropped add written at its content height once measured, right-click in edit mode only, a plugin's body not moving its card and no red when stacked are the agent's, veto-able) |
| 2026-10-08 | §10.10 | The built-in machine runs in process on every platform as wasm (the Nucleus twin, `neutrino.wasm`, in a worker); the desktop sidecar is retired and the exe is standalone; Android's built-in machine moves (`ph-5u0g.1`, Nucleus `val-atu`). | operator (the worker, the inlined bundle, the pinned vendored wasm, state in `localStorage` and the built-in replay's removal are the agent's, veto-able) |
| 2026-10-08 | §10.10 | The end user sees just "Virtual": the picker row reads `Virtual` and the badge `ν virtual`, from one constant (`src/model/builtin.js`); no "Valence", "sim" or "emulator" where a user reads. Neutrino is the tool's name in the repos and docs (the hub firmware built to wasm), never a UI string: "an end user doesn't need to know how it works under the hood, if it acts the same to a user, that's all they need to know". | operator |
| 2026-10-08 | §10.3 | On the phone class the page footer and the bottom status row are pinned to the viewport's bottom edge at one fixed height; a page registered `status` gets a footer status slot (3 px tone bar, `--tx` text, never `--warn`) and so a footer of its own (`ph-5u0g` peeve 1, the redesign's callout 14). | operator ("yes, I like this" on the redesign; the footer staying 48 px instead of the mockup's 40 is the agent's, veto-able) |
| 2026-10-08 | §10.3 | Android is immersive at all times: system bars hidden, shown for a moment by an edge swipe; a media page's fullscreen there owns the screen (`ph-5u0g` peeve 1, redesign amendment (a)). | operator (always immersive rather than only in fullscreen, and so no JS bridge, is the agent's, veto-able) |
| 2026-10-08 | §10.11, §10.12 | Buckets 1 and 2 replace the tab strip with a hamburger at the left of the top bar opening the sidebar's content as a left drawer; the Dash's + moves into it (`ph-5u0g` peeve 2). | operator (the drawer form and bucket 2 included are the agent's, veto-able) |
| 2026-10-08 | §10.3 | The quick rail: the hero's rail opened from a mini-rail icon in a page's control bar (footer on native pages, the host for plugin pages). Phones: the vertical pop-up on the right, in the page and in fullscreen. Desktop: no bottom dock; the rail stays in the hero, and only in page fullscreen the icon opens the horizontal rail as a pop-up, to pause and jog without leaving the video. Supersedes the redesign mockup's 76 px desktop dock and its "dock while the hero rail shows?" question (`ph-5u0g` peeve 6, redesign amendments (b) and (c)). | operator (the icon absent inline on the desktop, rather than inert, is the agent's, veto-able) |
| 2026-10-08 | §10.3 | Compact hero: a page registered `compactHero` draws the bucket 1 and 2 hero as one row (numeral without its label line or planned stack, mini rail, the five strip buttons); the funscript player asks for it. | operator (the agent's pick on the redesign's open item stood unvetoed; what the one row keeps is the agent's, veto-able) |
| 2026-10-08 | §10.3 | Fullscreen or not: a `mediaFullscreen` page's fullscreen is always bare (Borderless on the desktop shell); its In window / Borderless choice goes. Supersedes, for such pages, `ph-wb4j`'s mode and `ph-n4t7`'s mode glyph in the hover bar; footer pages keep the mode. | operator (ruled 2026-10-08, `ph-5u0g` peeve 9) |
| 2026-10-08 | plugins | Funscript player redesign: shell card chrome, the stage at the video's aspect on phones, Open video and Open script, motion-only play, one player bar with Motion beside Play, a timeline head row, fullscreen as one mode, the hover bar in fullscreen only, Settings as sheet / drawer / side card, the Library as tab / drawer / column, status in the footer slot or the card's last row, landscape with a video as fullscreen, native settings rows with lowercase labels. Supersedes the 2026-10-05 plugins row's corner plate and ten-item transport and parts of `ph-mdqo.7`, `ph-n4t7` and `ph-mcfe`; text in [plugins/FUNSCRIPT.md](plugins/FUNSCRIPT.md), The card (`ph-1qs5`, `ph-5u0g` peeves 5 to 9). | operator ("yes, I like this", accepted as drawn with three amendments; the card compositions adopting the bar and head, and the agent's other readings named in FUNSCRIPT.md, veto-able) |
| 2026-10-09 | §10.12, plugins | The plugin UI kit: `api.ui` hands a plugin the shell's own controls and layout primitives in plain DOM (one look, the global classes the shell's components wear; no page shifting, the 40 px targets, the touch-intent rule, the modifier keys, the overlays' swallowed outside tap with the safety strip exempt, the footer status, the corner inset by construction); the funscript player ports onto it ([PLUGINS.md](PLUGINS.md), The UI kit, `ph-5wsk`). | operator ("make it EASY for plugin developers"; plain-DOM factories over custom elements or mounted Svelte components, the element as its own handle, top-layer overlays, the 0.3 r corner inset and the bar's overflow order are the agent's, veto-able) |
| 2026-10-09 | §10.3 | One quick-rail icon per screen: the footer's hides while a plugin page shows its own (`ph-5u0g` peeve 11). | operator |
| 2026-10-09 | §10.3 | Pause and Halt stand a clear gap apart in every hero form and no hit area spans it; the compact hero keeps the full hero's padding and its gaps at that width (tight where the full hero stacks, its one-row group gaps where it does not), so it returns about 70 px at 420x860 and 27 at 860x420 (was 40 at both); its numeral sits centered in the row and shrinks to fit (1.35 to .85 rem) instead of the row falling back to the full hero when a value streams (`ph-5u0g` peeves 16, 27, 28). | operator (the shrinking numeral is Fable's pick; the 9 px pair gap, the full hero's 7 px padding kept at the cost of 13 px at 860x420, and reading "the same gaps" per width are the agent's, veto-able) |
| 2026-10-09 | §10.3 | The screen's shape: the activity pushes the rounded corners and the top cutout into the page; edge rows clear the corners, the top bar rises into the cutout's band and lays out either side of it (`ph-5u0g` peeves 12, 20, 23). Side cutouts stay open (`ph-5u0g.12`). | operator (the radius-less-distance inset, the evaluateJavascript plus document-start push and `--corner-r` as the largest radius are the agent's, veto-able) |
| 2026-10-09 | §10.12 | The phone menu's drawer is compact: one narrow width, as tall as its rows, rows at the compact tap height, the Phosphor section in flow (`ph-5u0g` peeve 13). | operator (12 rem, the 40 px floor scaled as the tap, no shading on the drawer's Phosphor section, are the agent's, veto-able) |
| 2026-10-09 | §10.14 | Health: three areas (Link, This device, Machine), 26 conditions in plain words with one action each, the stream cutout classified CLIENT / NETWORK / HUB / UNKNOWN, hysteresis, Log lines, the Health view and the status slot; a local ring and incident snapshots, no telemetry; reports as public GitHub issues the user submits, reviewed field by field, Hold to send, Save report, Sent reports with removal by `/remove` (`ph-9t5l`, `ph-9t5l.1`). | operator (no continuous telemetry; plain language with one action; nothing degrades silently; the GitHub issue flow, ruled 2026-10-09. The Health view as a Log page tab until it gets its own row, the 1 s ramp-in exemption, CLIENT likely on a starvation after a page stall, the 5 s uplink look-back and saving to Downloads without a dialog are the agent's, veto-able) |
| 2026-10-09 | §10.3, plugins | A page's status moves from the phone footer's slot and the desktop card's last row into the strip's status slot on every class: no row, no reserved height; a warn status ranks under an act health condition and over the safety edge, any other under a warn health condition; informational states the page already shows are not sent (the funscript player drops `No scene loaded`, `Motion only`, `Positioning`, `Buffering`). The compact row's fit counts an overflow into the strip's end padding (a live numeral at 420x860 had pushed the stop pair 9 px into the gutter) and keeps its decisions while a condition hides the numeral, so a condition moves no control. Supersedes the 2026-10-08 §10.3 footer status slot and FUNSCRIPT.md PR14 (`ph-5u0g` peeve 19, `ph-5u0g.16`). | operator ("the status line takes its own row: remove it or move it somewhere that costs no space"; restated 2026-10-09 on the desktop card's last row: "I thought we were removing this?". The warn status above the safety edge (the edge stands for the whole session and the compact hero hides it, so below it a warning would never show), the quiet tier for notes, and `No script for this video` kept as a note because it explains a grayed Play, are the agent's, veto-able) |
| 2026-10-09 | §10.3, plugins | A plugin card's status (a hero on the Dash or a category page) goes to the strip's status slot too: the card draws no status row (the funscript player's Dash card drops its row), its status is that page's, ranked like a page's status; one source shows per page, the newest warn or bad, else the newest other. The kit-demo example sends a warning, never an informational status. Extends the row above (`ph-5u0g` peeve 19, `ph-5u0g.17`). | operator's peeve 19 as extended by Fable's ruling ("warnings and refusals go to the shell's status slot; one source at a time per page, the newest warning wins"). The newest note showing when no source warns, category-page cards counting as Dash cards, and a card unmounted on screen keeping its status until that page's next status or a page switch, are the agent's, veto-able) |
| 2026-10-09 | §10.13 | The node editor's F3 searches every node source on the shell's matcher (Enter adds at the pointer, Shift+Enter or a show button finds the placed node); the add menu groups as the pages do (hub, category, section, card, then plugin modules, ButtplugIO, the node families); a field or toy node names its card, desc, range, socket roles and live state, one accent per card (`ph-5wo6`). | operator ("this is 0 info"; F3 and categorization by card and module). The device after the card in a node's label, the accent order, a flat list naming each source once under its card (modules browse in the tree only), Enter on a placed field showing it, the hub's Other for fields no page draws and Ctrl+F staying the shell's are the agent's, veto-able |
| 2026-10-09 | §10.13, plugins | The shell context menu replaces the webview's (Print, Reload, Inspect) outside text entry: field, module and page items innermost first, Copy path as the Valence path `valence://<hub>/<identity>`, Copy and Paste value, Reset to default, Send to node editor (`phosphor-node-add`, else a queue the node editor drains), Show in history; plugins add items behind a new `menu` permission (`ph-kyjd`). | operator ("replace the right click system print and bullshit menu with something actually useful"; the path format, the item set, Paste enabled only for a fitting value, the queue seam and Inspect behind Shift in a dev build are the agent's, veto-able) |
| 2026-10-09 | §10.3, plugins | The right dock: a plugin-registered region, its toggle in the top bar only while a dock exists, closed until the user opens it; a column that narrows the content on the desktop, a drawer under the strip on the phone class. Field-bound kit controls, `ui.field` and `ui.module`, draw the shell's own control by identity behind `intent`. The quick access tray is the factory plugin built on these and the menu (`ph-kyjd`, `ph-5wsk.6`). | operator ("hidden by default, useful in more than 1 way", "factory plugin"; the toggle appearing only once something is pinned, the phone drawer closing on an outside tap and not persisting, the 21 rem column and the rail pinned as its mini are the agent's, veto-able) |
| 2026-10-09 | §10.14 | Health lines are measured facts with their number and the tooltip is the detail (measured, since, threshold, one action, the click), never a repeat (COPY.md rule 11); the slot opens its incident. D4 growth judged on the 5-minute floors of the memory sawtooth, rising every block for 30 min and 100 MB up, the loop-lag arm gone; D6 workers its own condition. A report's least, typical and worst values are over its stated window (`evidence.from_ms`, `to_ms`), a growth report carries what grew, from, to, over and how fast, an event's kind is its condition, and a condition with no classifier reports where it was measured as its cause (`ph-9t5l`). | operator ("the worst error/anomaly message of ALL time": vague, no number, no cause, no action, a tooltip repeating it); the coordinator's read of report KMCBXOPP (a GC sawtooth, 28 to 49 MB, raised growth; maxima that were point samples). The 5-minute blocks, the 100 MB and 50 MB figures, the run a plateau breaks, the area-to-cause map, the stall measured from the overdue tick and the uplink delay counted up to a starvation's classification are the agent's, veto-able |
| 2026-10-10 | §10.1, §10.6 | Add to Dash writes any named layout, the Dashes being §10.6's layouts with nothing parallel: the first free rect, written once measured; an unbuilt layout takes its seed as placements first (`ph-hi4i.1`). | operator ("opens a SUBMENU for picking which Dash"; the seed copy on an unbuilt Default, operator-accepted pick; corrected the same day: "Phosphor already has multiple Dashes ... build nothing parallel". The seed copy on every unbuilt layout and not only Default, New Dash… holding only the item, an add leaving the user on the page, and Add to Dash absent off the full class instead of read-only reflowed Dashes are the agent's, veto-able) |
| 2026-10-10 | §10.13, plugins | The context menu's Add to Dash submenu: every Dash with a check on those holding the item, New Dash… naming in place, ArrowRight or Enter to open and ArrowLeft or Escape to close, a tap opening it inline; `kit.js` `menu` items take `items`, `checked` and `ask`, plugin items stay flat (`ph-hi4i.1`). | operator (the keys and the inline tap are the ruling's; hover opening the flyout with a 300 ms grace on the way to it, a checked Dash opening with the card's first control focused, the `Dash name` placeholder, and no submenu for `registerMenu` items are the agent's, veto-able; the review's: the check a mark on a row that stays a menu item, a flyout holding focus staying open when the pointer leaves, and a height-only resize keeping the New Dash… field open, also veto-able) |
| 2026-10-10 | §10.3 | The hero numerals show the newest sample, not the rail's interpolated instant; the comet, tape cursor and mini rail keep the render delay. Measured against neutrino-sim, wire to painted numeral 82 to 22 ms in Chromium and 63 to 19 ms in the shell's WebView2 (`test/latency-probe.mjs`, `ph-6vh`). | agent (the brief allowed raw numerals with smoothed motion drawing; keeping the rail's delay unchanged is the agent's, veto-able) |
| 2026-10-10 | §10.5 | A field's write-state and gate words show whole at every rung (law 5): the compact head (under 22 rem) carries the label and the value chip on its first line and the words on a line of their own; under 13 rem the chip takes a line of its own between them, and a pair's two values take theirs under 28 rem. In the normal row the chip keeps its width and the label yields to the words down to its 3 em. The label text shortens before a tag drops, a tag that does not fit drops whole and never sets the label's floor; the unit yields last; heights follow the width alone (`ph-4j5f`). | operator (the bead, accepted on the board, and the 2026-10-05 §10.5 row's "never hiding the four-state reason"; the chip on the label's line, the 22, 28 and 13 rem breakpoints (measured in Chromium and WebKit: 22 rem keeps a terse field's longest words whole beside its info and reset buttons, a restart tag and a unit at UI scale 0.9 to 1.6 and falls 3 px short at 0.8; 28 rem does the same for a pair at every scale; 24 rem covered 0.8 too but its taller cards put Motion's diagnostic cards ahead of Planner), the label shortening while the words show, tags dropping whole and the unit yielding behind an ellipsis are the agent's, veto-able) |
| 2026-10-10 | §10.3 | Close immediately when idle: a Settings switch, on by default, lets the X and an OS close request close with no hold while every connected machine is idle (at rest, no stream or player, no pattern, oscillator, homing or trial); anything busy or stale keeps the hold, and a machine not connected counts as idle. | operator ("the hold to close can be ignored when the machine is idle, make that a setting"; the idle list, stale reading busy and not connected reading idle are the ruling's; on by default is the coordinator's, veto-able. Not connected read as no frame since the hub was chosen, so a dropped link holds; any held control-owner slot, a jog or remote included, reading busy; a declared role never reported, or a position with no speed, holding; homing covered only by the speed until a registry role exists; the switch under a new Window heading, desktop only, are the agent's, veto-able) |
| 2026-10-10 | §10.12, plugins | The funscript library pages as many scenes as its box holds at every size class, six or more: compact rows (a small 16:9 shot, title, meta, badges) side by side in columns where the box is wide (the kit list gains `row.min`), a 16:9 tile grid only where three tiles fit across and a page holds six; 44 px rows and targets under a coarse pointer (docs/plugins/FUNSCRIPT.md, Library browser; `ph-0hvq`). | operator ("the funscript player library being kinda useless? ... most sizes only 1 vid shows"; the density bar of six, the size classes, search, sort, a has-script filter, paging that never jumps and the now-playing and queued state per row are the ruling's. Rows winning wherever the grid pages fewer than six, the badges in the kit tile's slots, V8 V9 from parsed scripts only, Duration and Plays as the added sorts and the 560 px landscape drawer are the agent's, veto-able: FUNSCRIPT.md L1 to L5) |
| 2026-10-10 | §10.11 | Diagnostic cards last: within their section after the live cards, and a diagnostic card with no section after every section under one Diagnostics header row; shown, a diagnostic group named like a live one rides that card instead of drawing a one-field card of its own (`ph-vrg`). | agent (the bead asks diagnostic groups last and the one-field card folded into its neighbor; keeping sections together, the header row and folding by group name are the agent's, veto-able) |
| 2026-10-10 | §10.6 | Widgets drop their own card box at the source (Pattern, Limits, Advanced generator, Telemetry, the toy module's scroll); a roster shows 4 rows in slot order and an `N more` button opening every slot in the kit's sheet; the handheld drill-in page is one card under its title (`ph-e82.22.1`). | agent (the 2026-10-02 ruling's "fixed rows with More"; the row count, slot order and the kit sheet as its pane are the agent's, veto-able) |
| 2026-10-10 | §10.12, §10.13, §10.14 | The Log page fits the window at every size, as the funscript page does: the tabs and tools stay put and the open feed is the one scroller, filling what the chrome leaves down to a 6 rem floor, under which the window scrolls. Repeated events (same source, level, tag, channel and message once numbers and ids read `#`; a digit inside a name, `axis1` or `E12`, stays) fold into one row with ×N; the newest repeat moves its row to the tail, and the row opens to its fields, first and last time, up to 20 instances and Copy row. Level toggles with counts (error, warn, info, debug), a source select (hub, client, plugin, health) and a search; the tail is followed until a scroll up or Pause, an `N new` pill jumps back, Clear empties the feed. A level is an icon and a color; time is absolute, relative on hover. F3 focuses the search; Up, Down, Home and End walk the rows; Enter opens one. A health row's tooltip is its incident's detail and its Incident button opens it on Health (the Details fold under health lines is gone, `ph-qf1s`). 5000 rows stay smooth: off-screen rows skip layout, the feed renders at most once a frame and never while idle (`ph-s5mu`, `ph-e1q`). | operator ("the contents of that page need to fit in the window, similar to the funscript ... combine duplicate log events", 2026-10-10, with the coordinator's seven-point brief the same day. Reading "bumps" as moving the row to the tail; two channels and a digit inside a name never folding; Safety and Session never folding, each edge being evidence; the 5000-row and 20-instance caps; the folded history outliving the 400-line ring until Clear or a new session; the tag select replaced by the search; Revert changes moved into the Changes feed; the status slot at the end of the tools row; a line with no level filing under info; F3's second press going on to Look for; a scroll back to the tail resuming while Pause holds; and `content-visibility` rows instead of a windowed list (measured headless: median 18 ms, p95 25 ms a frame scrolling 5000 rows) are the agent's, veto-able) |
| 2026-10-10 | §10.13, plugins | No menu reads the clipboard to open (WebView2 asked the user for clipboard access on the first right-click): Paste value is always offered, reads once on the pick through `tauri-plugin-clipboard-manager` in the shell (read and write text only) and refuses a value that does not fit in the status slot. The shell menu replaces the webview's in text entry too (Undo, Cut, Copy, Paste, Select all, then the field's items), and a release build disables WebView2's default menus. Every plugin page gets the page menu; `api.ui.menu` puts a plugin's own items on its own elements; `api.net.open` opens a URL in the system browser inside the user's act; the funscript player's stage, timeline, scene rows and queue rows carry menus (`ph-hi4i`). | operator ("never read the clipboard just to open a menu"; the text-entry menu, the release switch, the three plugin layers and the player's item lists are the ruling's. Fullscreen and Manage plugins as the plugin page's items, a long press in text entry keeping the platform's selection bar, `net.open` behind `net.fetch` and the user's act, the keyboard's "here" being the playhead, Play next moving an already queued scene to the head, B before A swapping, and losing the webview's spelling suggestions are the agent's, veto-able) |
| 2026-10-10 | §10.15 | The Link page: five sections in one scroller; refusals grouped by NACK code, newest first, with the registry family and meaning, count, last time, cause and a Log link; a map of the 16-bit channel id space (registry ranges on the neutral ramp, channels by class in the accents, occupancy per range) with a Device grid view on the RFC-047 0xCDSS grid; registry tables generated from registry.yaml (`ph-bszw`). | operator (2026-10-10: "the link tab is cool, but I don't know what the NACKS are ... I always loved a visual representation of the valence channel space ... the rest of the link page could be way better laid out and organized", and the coordinator's brief; the agent's calls, veto-able: refusals last with a jump from Link health; meanings are the note's first sentence trimmed by rule, not reworded; ranges neutral and classes in two accent families; NACK counts since the hub was chosen; publish grants as list rows) |
| 2026-10-10 | §10.3, §10.13, plugins | The right dock's toggle leaves the top bar for the bottom status row's right end, beside the UI scale, in a slot held from the start so its arrival moves nothing; the top bar's under-560 px rx hide for it goes. The phone class drops quick access: no toggle, no drawer, no Pin item (the host leaves out `needsDock` menu items where it has no dock); pins stay stored and the plugin installed. One open state for the dock, the toggle and the stored pref; withdrawing the last dock closes it (the last unpin left the toggle reading open and the next pin reopened the dock, behind a teardown crash in the plugin slot) (`ph-6ydd`). | operator ("perhaps at the bottom, and fwiw, unlikely to be used with mobile, have to cut some things for space"; the unpin bug report. The toggle at the very end right of the scale, the build cell giving the held slot its room, the drawer kept for the non-phone handheld classes and now persisted with the column, and `needsDock` as the menu flag are the agent's, veto-able) |
| 2026-10-10 | §10.3, §10.10, §10.14 | The top bar keeps what someone looks at when something goes wrong: heatmap, hub name, phase, tier, rx, fps. The catalog chip and the hub chip (address, firmware) move to the Health view's Link and Machine cards. Render reads `N fps`, its tooltip the smoothing delay, the held share and the clock skew in words; held over 10 % and skew over 2 ms show inline, warn toned, in a held slot; the fps and rx values hold fixed widths (`ph-6ydd`). | operator ("most of those indicators on the top can be condensed ... the fps keep"; the audit is the agent's, veto-able: the heatmap stays (activity at a glance, sheds first on handhelds), tier stays (why a control will not drive), the hub chip moves (the name says which machine; the address and firmware are for support), and the slot sits left of the fps with rx last so rx sheds whole) |
| 2026-10-10 | §10.3, §10.14 | The top bar's reserved render-warning slot goes (it read as a big empty gap beside the fps): the fps chip reads only `N fps`, its tooltip the frame rate and how far behind the rail draws to smooth arrivals. The two render warnings are Health conditions, not bar chips: `rail-stalled` ("Rail stalled on 14% of frames", over 10 % for 10 s) and `clock-drift` ("Clock drift 12 ms", over 2 ms for 10 s), both warn, raised in the status slot, the Log and the Health list, and in diag reports like the rest. "Held" and "skew" leave every user-facing string (`ph-6ydd`). | operator ("big gap" screenshot; "don't know what held and skew mean"; the warnings in the health slot, not the fps chip. The condition names, the area (rail-stalled in Link, clock-drift in This device), warn severity, the 10 s hold, 30 s clear and the 5 % / 1 ms clear bands are the agent's, veto-able) |
| 2026-10-10 | §10.3, §10.13, plugins | Quick access docks per connected hub: the toggle exists while that hub has pins, and the last unpin there withdraws and closes the dock whatever other hubs hold (`api.onHub` re-checks on a hub change; with no hub yet the dock stays as it is). The top bar orders rx, the warning slot, fps, so fps sheds before rx; the fps chip wears the warn tone with either warning. Phones keep no fps: measured at 420 px the freed room holds rx and leaves about 64 px, short of the fps chip's 69 beside a five-letter hub name (`ph-6ydd`). | coordinator picks, veto-able: emptying closes per connected hub, keep the drawer on narrow windows and tablets; fps on phones was picked and not applied (it would need the hub name to yield on phones, or a narrower tier chip), the operator's to rule |
| 2026-10-10 | §10.3 | The channel heatmap replaces the top bar's activity decor: a block per catalog channel grouped by class, then link traffic, round trip, late samples, frame budget and Health blocks; brightness is each block's share of its own budget, levels glide on a 500 ms tick and never step per arrival, a refusal wears the warn tint and a slash; a channel block opens the Link page on that channel through a selection shared with the map, Health opens the Health view (`ph-8yga`, `ph-8yga.1`). | operator ("a heatmap showing how the channels are being used ... a block for every channel, + a few more, brightness based on activity etc, like netdata inspired", "lerp pls, no need for flashing"; STORE as a fifth group, the five link blocks and their full scales, the 10 s idle cut, the 30 s peak decay, the compact form per class and counting at the socket are the agent's, veto-able; the selection shared with the Link page and Health opening the Health view are the coordinator's) |
| 2026-10-10 | §10.10 | Open to LAN: the desktop shell shares the running Virtual on the LAN as more sessions of the same hub, with discovery, a Pairing window button and GOODBYE on every ending; Windows' first-run firewall prompt is the only firewall step (`ph-li30`, Nucleus `val-0o5`). | operator (the name; the Rust listener, the page relay, the ABI additions, the port fallback, booting with the window closed when opened to the LAN, no `/uitoken` on the LAN and the hub-side GOODBYE teardown are the agent's, veto-able) |
| 2026-10-10 | §10.15 | The Log feed lists the hub's refusals: one warn row per NACK from the hub, tagged `refusal`, reading the code's name with its code, channel and detail as fields, folded like any repeat (code and channel are its identity, never shaped). The Link page's Log link opens the Log feed searched for that name with the level and source filters cleared; the next visit starts with no search (`ph-s5mu.1`). | coordinator (the Link page's seam, ph-s5mu.1; the Log feed rather than a feed of its own, the warn level, the `refusal` tag and the filters clearing are the agent's, veto-able) |
| 2026-10-10 | §10.14, plugins | Video drops: a playing video's dropped frames past what the screen can show, over 1% in 30 s in 3 separate seconds, a This device warn ("Video dropped 42 frames in 30 s"); the report's optional media block and dropped-frame history; the stage overlay hides as `display: none` and the bare strip drops the plan readback, so at rest only the stop pair sits over a fullscreen video; a media page's bare fullscreen goes edge to edge with the caret as a corner hotspot shown on pointer movement, and the player's analyzer stops painting its rows behind the fullscreen video (`ph-9t5l.7`). | coordinator (a friend's 4K HDR 120 fps fullscreen playback with the analyzer open, "we have no measurement of whether playback is actually smooth"; judging against min(video fps, screen refresh) is the brief's. The 1% / 30 s / 3 seconds / 5 s hold thresholds, warn, Close other apps as the action, the analyzer flag read from the player's `data-an`, and Tab showing the hidden overlay are the agent's, veto-able; edge to edge, the hotspot and the analyzer are the coordinator's follow-up, the top left corner on the pair's inset and the overlay's 2.5 s idle the agent's) |
| 2026-10-10 | §10.3 | The top bar's live chip becomes a link dot right of the hub name (live 2 s, connecting 1 s, stale dim, offline hollow; a ripple behind the row on the write-ack ring's easing and glow); "tier control" becomes "AUTH: control"; "RX 0s" becomes the data rate, down and up in KB/s from the hub session's socket bytes (250 ms samples, 1 s average, smoothed), with the last frame's age in its tooltip; a resent chip (the share of TCP sent again, this client's and the machine's, labeled with the scope and unit the model reports) reads `machine.stats.link` and shows `--` for what is not reported (`src/model/linkbar.js`, `test/linkbar.test.mjs`, responsive-matrix `barstates`). | operator (the design as agreed 2026-10-10; the agent's calls, veto-able: the dot's reality color for live and the intent color for connecting; a virtual session wearing the warn tone; 1 KB = 1000 B; each number three characters wide with `999+` past it; the auth value held to the width of `configure`; the chip labeled `loss` (the operator renamed it from `resent` the same day; the tooltip says the figures are TCP sent again), showing the client's and the machine's share with the radio retries and signal strength in its tooltip only; phones dropping the `KB/s` text to keep the rate whole at 420 px; the ripple clipped to the bar's row rather than bleeding over the strip) |
| 2026-10-10 | §10.3 | The link dot's ripple is a faint thin ring (peak opacity .22, about a third of before) on its own cycle, two beats long and started a fifth of a beat late (live 4 s after 0.4 s, connecting 2 s after 0.2 s), on a slow-start, speed-up, slow-rest curve; the swell is 18 %, not 36 %; the `resent` chip is labeled `loss`, its tooltip still saying TCP sent again (`src/ui/LinkBar.svelte`, `src/model/linkbar.js`, responsive-matrix `barstates`). | operator (feedback 2026-10-10: "resent sounds like a grudge indicator", the ripple "softer, slower at the start, more of a ripple in water than a pulse") |
| 2026-10-10 | §10.3 | The channel heatmap's per-block tooltips become one enlarged, labeled panel in the top layer, below the top strip, with the details of the hovered block at its foot (the bar's block count, groups and live brightness, click routing and keyboard kept; 350 ms grace; coarse pointers keep the one button); the stalled-updates line shows only past a real 1 s gap (`src/ui/ChannelHeat.svelte`, `test/channel-heat.test.mjs`). | operator ("hovering brings a slightly larger labelled view of the same group of blocks instead of individually"; the tile size 18 px, the 350 ms grace, the 1 s gap and hanging below the strip rather than the bar are the agent's, veto-able) |
| 2026-10-10 | §10.16, themes | Themes and variants: a Theme is a whole style (chrome, controls, type, icons, textures, motion), a Variant one palette of it; the twelve color presets become Variants of the default Theme Phosphor; each Theme is a folder (`src/themes/<id>/`) joined by one registry line, scoped by `html[data-style]`, with part names, an icon registry and Theme tokens as its hooks; an old stored preset id maps to Phosphor plus that Variant; a Theme may ask the window for an OS material, and a fullscreen page is always opaque; one command (`test/theme-skins.test.mjs --theme <id>`) checks a Theme (docs/THEMES.md). | operator |
| 2026-10-11 | §10.3, §10.12, themes | Phones get a two-row top bar: at 560 px and under the first row keeps the menu, the whole hub name, the link dot and auth, rising into the camera band beside the cutout; a second fixed row under it holds the heatmap, the data rate (with its unit), loss and fps (`data-part="bar-info"`). Beside the cutout the row's ends clear the true corner arc at its content instead of the linear bound. Android back closes what is on top, then returns through the page history, opens the menu, and at the root asks for a second press within 2 s, which goes through the close gate (`model/back.js`). The page itself never overscrolls (`overscroll-behavior: none` on the root, `OVER_SCROLL_NEVER` on the Android WebView). | operator ("the top bar needs a second row for all the phosphor and hub info"; "back command to go to the previous page or the hamburger menu, tap, gesture 2x to exit, standard android"; "the stretchy scroll should be the scrolled section not the whole application". The agent's, veto-able: 560 px as the switch (the old chip-shed width), one row on a phone on its side, the second row a full row high, the arc measured from the tallest row item, 4 px between the dot and the hole, the page history kept to user page switches, the exit notice in the status slot, exit finishing the activity, and no stretch at all where only the root could stretch) |
| 2026-10-12 | §10.3, §10.12 | On the phone's two-row top bar the menu button moves down to the second row's left and the heatmap slides right after it; the first row keeps the hub name, the dot and auth. Both rows take the first row's side gutter, so the name and the menu glyph share a left edge and auth and fps a right edge; the second row's chips tighten (4 px gaps) so rate, loss and fps still fit whole at 412 px. | operator ("just move the menu button down and slide the heatmap right"; "position the name and auth better") |
| 2026-10-11 | §10.3, plugins | The funscript player behaves like the video players people know (`ph-bw0o`, docs/plugins/FUNSCRIPT.md PP1 to PP6): on a phone upright the stage is the video's own box with the timeline and bar right under it; a touch tap on the video shows or hides the controls and never plays, the center glyph (the kit's play or pause, no disc) and the bar play and pause, the controls hide after 2.5 s playing and stay paused; a mouse click plays or pauses and a double-click toggles fullscreen, the pointer hiding with the controls; previous and next walk videos (previous restarts past 3 s) and the chapters move to the stage's and timeline's menus; a mute button beside the volume and a time readout over the heat on the desktop. A `mediaFullscreen` page's fullscreen draws no caret and the close ask leaves it, so the removed In window mode is gone for good. | operator (the double-tap side skip of 10 s is the orchestrator's addition, veto-able; loads by previous and next never playing, the measured stage cap and the chapters in the menus are the agent's, veto-able) |
| 2026-10-13 | plugins, §10.11 | Saved Wi-Fi networks (RFC-116 draft): the Network page's card is the factory plugin `saved-networks`: at configure the names, signal and the live mark with Add, a confirmed Remove and reorder by drag or arrows; below it `N of M saved` and no names. A plugin hero may claim a whole channel by id (`channels`, `optionalChannels`) while the registry gives it no roles, to be replaced by roles when the RFC lands; a refused action write returns the NACK's code and detail; 0x0308 is named LIVE_NETWORK as a draft name. | operator (the list, add, remove, reorder and occupancy-only tier split are the brief's; the by-id claim, the card's own status line beside the strip's refusal chip, and the two-tap confirm where the catalog does not flag the op destructive are the agent's, veto-able) |
| 2026-10-13 | plugins, §10.11 | The Wi-Fi picker (RFC-118 draft, `ph-nqbh`): where the hub lists networks the Network card opens on the networks it hears, strongest first (signal bars, a lock on secured ones, a check on the connected one, which leads even when the scan missed it, `Saved` on saved ones); a tap asks one write-only password for a secured network and acts, an open one acts at once; progress, then the outcome in the card's one status line. At the bottom `Other network…` (a hidden SSID by hand) and `Advanced`, which reveals the saved-slot card; the generic cards for provisioning and the network channels do not draw while the plugin is on. Set up a machine shows the same picker in place of the setup wizard; there the act is `wifi_join` (Join), on the Network card `save` (Save: stored, joined at the next connect when strongest). Opening asks one scan; the rows pushed at the grant show greyed and untappable until the scan counter changes (RFC-118 item 6), a scan refused INTERLOCK in motion reads `Machine is moving` and is asked again, one that never lands times out at 30 s. Rows are keyed by SSID and the order is held while the user interacts. A saved row never acts on a tap: its sheet offers the passphrase again, move and remove. Without RFC-118, or below configure, the card is the saved-slot card and the setup flow the wizard. | operator ("hide all the extra boxes behind an advanced mode, start by showing available networks, then an advanced or custom at the bottom, ie phone"); Save rather than Join on the Network card, the setup flow's other settings left to the Setup page, the password asked for every secured network in the setup flow, and the provisioning op claimed by role are the agents', veto-able (`bd notes ph-nqbh`) |
| 2026-10-15 | §10.10 | The built-in machine's name is Neutrino everywhere a name appears (Hubs row, hub name in the top bar, Connect, logs, Open to LAN text, docs, site); the word "virtual" stays only in its badge, now the `ν` glyph alone in the third accent (`--highlight`) with a tip and aria-label, never amber (caution). Supersedes the 2026-10-08 "just Virtual" row. Replays of a saved hub (Sim) keep "virtual". | operator ("can we name virtual to neutrino so it shows neutrino in the top bar and virtual stays only in the badge"; "it's pink or the tertiary color not yellow"; "the V and remove virtual, make it hover and find out") |
| 2026-10-16 | §10.17 | Neutrino as a standalone dev tool: a second Tauri 2 + Svelte 5 app in this repo (`neutrino/`) running the native Neutrino as its sidecar on a real port, drawn from a localhost dev tool channel with physical inputs and network faults; the wasm Neutrino in Phosphor is unchanged (`ph-1wa3`, Nucleus `val-sf7.7`). | operator ("neutrino available as a dev tool, standalone ... a virtual machine you can see on your screen, simple gui"; the stack); text commands in and JSON out, loss as a retransmit, RTT measured at the hub, the default `--homed --home-sense-at -20`, port 80 for the first window only, the portable pair of files and the panel layout are the agent's (the icon, Valence assets/icons/neutrino-*.svg, is the orchestrator's), veto-able |
| 2026-10-16 | copy, §10.17 | Copy voice (COPY.md rule 12): plain technical terms of motion control and industrial equipment, no jokes, winks, reassurance or the obvious. The Neutrino dev tool's strings say what each control does in network and machine terms; Virtual Valence's standing status reads `Virtual: settings stage for Merge`, its link dot `Virtual: replay of the saved catalog`, and Neutrino's badge tip drops "machine". | operator ("no need for this smarmy voice ... use standardized and recognized verbiage for motion machines, industrial equipment"; "not literally banned": a voice rule, no lint). The wording of each string is the agent's, veto-able |
| 2026-10-16 | §10.17 | Neutrino's rail and scope play the 1 ms samples back on the display's frames at a render instant behind a jitter buffer, and the rail gains a motion-blur shutter (Off, 180°, 360°). The twin's broadcaster wakes on the hub's publish instead of sleeping (a sleep in the windowless sidecar rounded to 47 ms). | operator ("neutrino also seems to be fps limited or not smooth ... add a blur option, to the rail, so rapid movements make sense"); 30 Hz snapshots kept, the shutter choices, the square-root tone curve and the outline at the render instant are the agent's, veto-able |
| 2026-10-17 | §10.x top bar, ambient | The animated mark (connecting spinner, launch splash) runs at the display's frame rate, exempt from the 30 fps ambient step: it never runs alongside time-sensitive tasks. | operator |
| 2026-10-17 | §10.18 | The Windows portable build is contained: a `Phosphor/` folder in the zip, `phosphor.portable` beside the exe turns portable mode on, every write goes to `PhosphorData` beside it (the WebView2 data folder included), a launch from a shared folder root (drive, Downloads, Desktop, Documents, user folder) or the temporary folder is stopped by a native dialog before any write (`ph-5fdg`). | operator ("the portable needs to be genuinely portable, writing only to the folder it is run from, and an alert if it's running straight in the downloads etc"; "phosphor.exe and its storage folders sit in their OWN folder"; "a user doesn't accidentally just run the bare app and have it create its stores in the root of a user library folder"; Move / Continue here / Quit); the marker and folder names, `Phosphor (2)` numbering, dropping the cookie jar and the dialog wording are the agent's, veto-able |
| 2026-10-17 | §10.13 | Touch slop: a touch or pen adjusts a control only past 8 px along its axis or a 400 ms hold, from the value it had; across its axis it scrolls the page; a slider track tap moves nothing; buttons act on a clean tap; each draggable declares its `touch-action`; the wheel scrolls past an unfocused slider or knob. The Android, iOS, Material and HIG touch-slop practice (`ph-7v53`). | operator ("it's still WAY too easy to adjust a control while scrolling ... there must be a best practice standardized for this"); a knob turning sideways under touch, a 2D handle claiming along its own way, a cancel dropping a plugin handle's draft and the per-press axis on `drag()` are the agent's, veto-able |
| 2026-10-18 | §10.13 | The motion system: duration and easing tokens (`--ease-settle` added), the `src/ui/motion.js` primitives and the rules (purposeful; interruptible; arrivals animate and dismissals are instant; transform and opacity, FLIP for height changes; sticky bars and the arriving page fade and never travel; no view transitions, which take pointer input in their scope (Chromium 151, measured); safety UI never animated; a degradation shows on the frame; readouts never smoothed). On it: the phone drawer, `<details>` and plugin card carets, hub rows, F1, F3 and the setup dialogs, Dash edit chrome, the rail's face cross-fade, the link dot's fill on connect, scroll shades; page switches keep their opacity fade and the theme changes atomically; the right dock slides in over the page and the content re-fits once at the end (`ph-kgck`). | operator ("transitions etc in phosphor, fluidity is the identity ... make it resume worthy"; ruled 2026-10-18 on the prototype: opening animates and closing is instant, the plain page fade, the rail face cross-fade with the outgoing face inert at once, the dock sliding over then re-fitting once, safety states instant in the status slot with notes and idle free to cross-fade, the HeroStrip collapse first in the next batch); every token, curve, the dock's handheld slide and the safety list are the agent's, veto-able |
| 2026-10-18 | §10.19 | Upload firmware: a Firmware card on the machine's System page, shell only; local image checks (magic, chip P4, app descriptor, compiled version); Official or Unrecognized by SHA-256 against the Nucleus releases' SHA256SUMS, can't-check allowed; the PAIR press flow with countdown, progress, restart and the /diag verdict by slot (done, on trial, rollback); refusals mapped to one action each (`ph-z6pz`). | operator, ruled 2026-10-19 (the flow, checks, labels, refusal words, desktop and Android, System or Setup); the System page over Setup, the slot as evidence, any tier seeing the card, the Bluetooth line, the 150 s wait and the first page of releases are the agent's, veto-able |
| 2026-10-18 | §10.20 | The connecting page: never a dead end. The phase and hub, a countdown line (`Next try in N s · attempt N`) over a bar draining to the next try and the close reason on its own line; Retry now and Stop in fixed slots; the dialed address editable in place; the saved hubs with Neutrino last; a LAN scan on arrival and Scan; a Troubleshooting link to the find section of the docs; every link that leaves the app asks first in one shared confirm (`Open link?`, the destination, Open link, Cancel) and opens through tauri-plugin-opener, http and https (`ph-u3b2.1`, `ph-u3b2.2`). | PROPOSED: operator (2026-10-18, stuck on a phone redialing a saved address that no longer answers: other hubs, a Virtual button, previous machines, troubleshooting, cancel, edit the address, a clearer countdown); Neutrino named in place of "Virtual" (the 2026-10-15 naming ruling), the LAN scan on arrival, Stop ending this session's redial only, the drain bar are the agent's, veto-able; ruled 2026-10-18: the Neutrino row stays, the link confirms before leaving the app ("open link"), through the opener plugin on every platform, the copy fallback dropped, http allowed beside https (the confirm is the safeguard), the shell's own URL launchers deleted |
| 2026-10-18 | §10.3, plugins | The funscript player's media fullscreen (docs/plugins/FUNSCRIPT.md PP7 to PP11; PP11 is the state table, the source of truth the tests read): three layers over the video, none of which moves another. The bar is the stage's overlay in a fixed slot at the bottom edge (the heat seek, no hover tip, over one row of buttons), fading in place with the controls; the stack (the motion preview over the quick rail's travel window) stands fixed on the slot's top edge, a 40 % ghost until hovered on mouse systems (hovered it is full and keeps the controls up), full under touch while paused and the ghost while playing (its first touch only wakes it); it is the page's own surface over the video (`data-stage-surface`: the pointer shows over it, a tap on it is never the stage's); the wave's height grip (pref `fsWave`) and a sideways drag on the wave that scrubs (while playing it pauses for the drag and plays on at release); the moving layers slide on sub-pixel transforms (no judder). The transport (previous, Play, next, the times) sits in the bar's middle on a fine pointer and on the video's center on a coarse one, clear of the stop pair and the stack. While the player runs the preview and the window are a display but for the wave's scrub; paused, all take input, the jog tape included. The timeline toggle (Preview) shows or hides the wave (pref, on by default). The stop pair is never part of any of it and keeps its 50 % rest (2026-10-03). A media page's fullscreen takes the quick rail's horizontal form on the phone class too; stacked, it is part of that fullscreen: a tap on the video never closes it, Escape and back leave the fullscreen, a library or Settings drawer puts the stack away until it closes. A return to the app rejoins the shell's media fullscreen if the page's stage drifted out of it. The motion preview's playhead is fixed at its center with the script moving past it, a hatch outside the first and last action; telemetry drawn stays while paused and while scrubbing and clears when playback starts (`ph-7ri8`, `ph-10c4`, `ph-f012`). | operator (superfan feedback 2026-10-18; on the builds 2026-10-18 and 2026-10-19; 2026-10-19 "what if wins": the what-if layout of lp/player-alt over rounds 4 to 7, which are parked on lp/connect-player-r7; the hatch, the copy and the state table as the source of truth); the rulings on PP11's six questions 2026-10-19 |
| 2026-10-20 | §10.13, §10.12, §10.20 | F1 opens the docs: the first press shows a 3 s note in the status slot (over a link fault), the second inside it opens the docs page for what is on screen with no `Open link?`, Escape or the timeout cancel; the page map lives in `src/ui/docs.js`; the phone menu ends with Docs through `Open link?`; Key help moves from F1 to ? (Shift+/), never from a text field (`ph-fhu8`). | operator (2026-10-20: "press F1, small notice, F1 again to open docs, Esc to cancel"); the page map, the note over a link fault and Key help on ? are the agent's, veto-able |
| 2026-10-23 | §6 | RFC-121 consumer (`ph-ad5x`): Bluetooth opens only to a hub in config mode; a normal-mode advertisement is a WS endpoint hint (private and link-local only, identity from WELCOME); WiFi clear outside config mode reads "offline, reconnecting"; the BLE-to-WS upgrade and the Upgrade to WiFi button are gone; the catalog cache is etag-keyed in IndexedDB with per-hub machine and setup pointers, a config-mode catalog never the machine (connecting page, "needs setup"); setup opens on "Can't reach <SSID>, retrying, or set up a different network" and the handover keeps looking, "Found at <ip>, not reachable". | PROPOSED: RFC-121 as landed (Valence 28a0051) and the bead's copy; the setup list showing config-mode hubs only, the Set up label on a config-mode row's one button, "(+N)" for more saved networks and "Not on WiFi yet, still looking" are the agent's, veto-able |
| 2026-10-23 | §10.3, §10.13 | The footer's UI build:etag cell has its own context menu (right-click, or the long press that is the touch right-click): Copy versions (Phosphor version and build, firmware, the Valence version) and Copy diagnostics (JSON), an allowlist of versions, platform, build mode (app, web, mini), hub product and transport, catalog etag, boot id, tier, deadman, link counters and the health readouts; never tokens, session or instance ids, the hub's name, network names or addresses. The shell menu stays out of the cell; the status slot says Versions copied or Diagnostics copied, over a link fault too (`src/model/stamp.js`, `src/ui/stampmenu.js`, `ph-75yn`). | operator (2026-10-18: "context menu on the footer stamp ... Copy versions, Copy diagnostics"); the JSON field set, the menu holding only the two items, the copy words showing over a link fault and no keyboard path (the cell is not focusable) are the agent's, veto-able |
| 2026-10-24 | §10.3 | The funscript player's timeline head gets a Color by speed control (`ph-piak`, the full card only like the zoom group): a toggle stepping off, Speed tint, Tint and line (pref `speedColor`, off by default) and a tint-opacity slider (pref `speedTint`, 0 to 60 %, default 30 with a detent; Shift fine, Ctrl snap). One color per moment from the planner render's speed against the machine's speed limit, on a turbo-like ramp (deep blue at rest through cyan, green, yellow, orange to red at the limit; tokens `--spd-0` to `--spd-8`, locked, per chassis, 3:1 on the timeline surfaces, in `src/model/theme.js`) and a magenta `--spd-over` past the limit. Speed tint fills the Range band behind the line over the script's time, the line keeping `--intent` over a `--screen` halo; Tint and line also strokes the line with the ramp, thicker past the limit. The readout carries the legend: the ramp with 0, half and the limit in mm/s. The ramp is red at the limit by the operator's ruling (law 13 keeps red for hazards; the limit is the hazard edge). Trimmed knots are not marked (the render reports anomalies as totals only). | PROPOSED: the bead text and the operator's rulings 2026-10-24 (ramp, tint, slider); the stop colors, the halo and the readout form are the agent's, veto-able |
| 2026-10-24 | §10.10 | The vault keeps a machine's catalog in the catalog cache, pinned by machine key (`ph-rfo2`): the vault entry is the etag, existing hex entries move once when IndexedDB is open, the settings backup carries the etag and a restored backup needs one connect before Sim has the catalog. | PROPOSED: the bead text; the backup's etag-only catalog is the agent's, veto-able |
| 2026-11-01 | §10.19 | The flasher reads the image's board from its app descriptor (`<product>/<git label>`, Nucleus `val-3yls`): "Flagship image", "Barnacle image" or "No board" in the Image row, and before arming the status slot says when the machine will refuse it (another board than `/diag` names, or none); the machine's 409 reads verbatim. Origin reads the site's firmware index (https://openvalence.org/flash/fw/index.json, per-file sha256) instead of the Nucleus releases API: "Official <board> <version>" with " · prerelease" (`ph-q07p`). | operator, go 2026-11-01 (the hub refuses, Phosphor shows the board and the refusal, the site index); the clash copy, the label shape, the running board from the FIRMWARE_VERSION suffix and Update staying on under a clash are the agent's, veto-able |
| 2026-11-01 | copy | Every user-visible string meets the family standard and runs its string pass (extract, blind Haiku rewrite from context, Sonnet checker against facts, specifiers, byte limits and refs, a veto page for bulk sweeps); the standard's one home is Nucleus `.claude/rules/strings.md`. `docs/COPY.md` points there and keeps only Phosphor's mechanics; its rule 12 keeps the Neutrino clause and takes its voice from `strings.md`. | operator ("All we need to do is make that the standard", 2026-11-01). The COPY.md wording is the agent's, veto-able |
| 2026-12-03 | §10.12, plugins | The funscript library's density bar on short phones: a portrait phone under 800 px tall shows at least five scenes in its Library tab, not six (the 2026-10-10 row). The phone chrome is 210 px and rows are at the 44 px coarse-pointer floor, so 360 x 780 holds five; Look 0.8 still shows six, and the fullscreen drawer and every other size keep six (docs/plugins/FUNSCRIPT.md (L); `ph-xrvi`). | operator (2026-12-03 "Lower it to 5") |
