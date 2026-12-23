# Changelog

Newest first. Each entry has two parts: what you will notice, and what changed in the code.

## 0.1.793 (2026-12-23)

### For users

- **Remove a paired device.** Each device in the trust ledger has a Revoke button, which asks first. The device loses access the next time it connects. The machine holds 8 devices. When the ledger is full, approving another one now says "Trust ledger full: revoke a device, then approve" instead of BUSY. The devices also show on machines whose firmware reports 0 paired devices after a restart (Nucleus before 0.1.92).
- **Setup counts the values you leave alone.** Next and Done send every setting the step shows. Before, a setting left at its default was never sent, so the machine still refused to run patterns.
- **The window slider ends at the measured rail.** It ran to 2000 mm on any machine, and the machine moved a longer window back to the rail without a reason on screen.
- **Home first.** Until the machine is homed, the jog tape and Override are gray and read "Home first". Nucleus 0.1.92 and later refuse both until then.
- **Funscript player.** A slow stroke with one long gap between actions plays as one movement, where it could stop halfway. Pause and seek also hold close to an action, where the hold could be dropped and the queued motion kept playing. Switching another plugin on or off no longer restarts a playing page.
- **Color by speed** no longer fills parts of the funscript timeline black.
- **Refusals read as sentences.** The Link page says in plain words what each refusal from the machine means.
- **Health blames the network for a network delay.** A delay over 1 second was reported as the machine falling behind.
- **Plugin controls follow the machine.** A control the machine disabled could stay enabled in a plugin, such as Advanced Penetration.
- The channel heatmap's panel no longer opens over the page you just picked from it.
- Neutrino, the built-in machine, runs the Nucleus 0.1.92 code.

### Technical

- **Setup wizard** (ph-guaj). Next and Done write every setting on the step as shown (hub `setup_written`, RFC-079), never a secret or an action. The wizard reads the whole catalog, not the page's own category.
- **Window track** (ph-uldn). It ends at the measured rail, then the configured travel, then the setting's ceiling.
- **Trust ledger** (ph-pp5j). Rows load when the roster count reads 0 (Valence rfc-hgon); names read `TRUST_LEDGER_K.name`; `pair_approve` BUSY reads as a full ledger. `test/setup-ledger-live.mjs` (`check:setuplive`) walks the wizard, the slider and the ledger against neutrino-sim.
- **Home required** (Valence RFC-127, Nucleus val-6kgp). The gray reads only the safety snapshot's `home_required`.
- **Funscript scheduler** (Nucleus val-t1y8, ph-qq6g). `knotVel` no longer declares a rest before a span over `EXPECT_MS`. `schedule()` reports `minSegmentMs` (latency plus `SEG_FLOOR_MS`) and `stop()` raises a hold to it. Plugin page objects keep their identity across other plugins' change events (ph-o3lk).
- **Refusal text** (`src/model/nack-text.js`). User text for every registry NACK code; `test/nack-text.test.mjs` fails on a missing or stray code.
- `PluginSlot` passes a change of `enabled_mask` alone to the plugin's `update()`. `ChannelHeat` cancels a pending open on a click or Escape. The Health clock exchange waits 2 s, past the 900 ms stream lead. The clock-drift condition cannot fire since the frame clock corrects itself past 2 ms; its two checks in `health-browser` fail (ph-y0xa).
- Neutrino pinned to Nucleus d71e1cd (Kinetic bcc612b), 731,623 B. The boot etag does not change.

## 0.1.773 (2026-11-01)

### For users

- **Phosphor in a browser.** The web app at phosphor.openvalence.org runs Phosphor in a browser tab against Neutrino, the built-in machine. It reaches Neutrino only.
- **The mini demo stores nothing.** phosphor.openvalence.org/mini/ is the Advanced Penetration demo the website embeds. It keeps everything in memory, so a reload or Reset demo starts fresh, and nothing is written to your browser. It starts at speed 25 %, with deep 100 % and shallow 0 % inside a window over the middle half of the rail.
- **Motion.** Drawers, menus, rows and cards slide or rise in instead of popping. Closing stays instant. Set Motion to Reduced, or turn on your system's reduced-motion setting, and nothing animates.
- **The connecting page is never a dead end.** It shows a countdown to the next try with a draining bar, Retry now and Stop, the address you can edit in place, your saved hubs with Neutrino last, a scan of your network, and a Troubleshooting link.
- **Links ask before they leave the app.** Every link that opens a browser shows "Open link?" with the destination first. Escape or back cancels.
- **A new fullscreen for the funscript player.** The control bar has a fixed slot at the bottom and fades in place. The motion preview and the rail window sit above it as one stack, dimmed to 40 % until you point at it. Drag the top edge of the wave to resize it, and drag sideways on the wave to scrub (while playing, it pauses for the drag and plays on when you let go). The wave no longer judders while it scrolls. The playhead stays in the center with a hatch where the script has no actions.
- **The rail's comet keeps up after the phone sleeps.** On Android it could trail the numbers by seconds, or park on an old sample, until the app restarted.
- **Health blames the right thing.** When the page itself stalled (a busy phone, for example), a slow round trip is now reported as this device with "Close other apps", not as the network.
- **Upload firmware.** The machine's System page has a Firmware card. Pick a Nucleus .bin and Phosphor checks it, shows which board it is for (Flagship or Barnacle), tells you whether it is an Official release or Unrecognized, warns when the machine will refuse it (another board's image, or an older image that names no board), then asks you to double-press PAIR on the machine. It shows progress, waits for the restart and tells you whether the new firmware is running or the machine rolled back. Desktop and Android apps only; Wi-Fi only; not for Neutrino.
- **Copy your versions for a bug report.** Right-click the build stamp in the footer (long press on touch) for Copy versions or Copy diagnostics (JSON). The diagnostics hold versions, platform and link readouts, and no tokens, ids or addresses.
- **Docs from any page.** Press F1, then F1 again within 3 s, to open the docs for the page you are on. Escape cancels. Key help moved to `?`. The phone menu has a Docs item.
- The Windows installer shows WebView2's own progress window while it installs it, so a slow machine no longer looks stuck.
- **Bluetooth is for setup.** Phosphor opens Bluetooth only to a machine in setup mode, and lists only those under Set up a machine. A machine found over Bluetooth that is on WiFi connects over WiFi at the address it advertises; one with no WiFi reads "offline, reconnecting". Upgrade to WiFi is gone. During setup, a machine that already knows a network says it can't reach it, and after the join Phosphor keeps looking for the machine and says "Found at <ip>, not reachable" when it sees it but cannot connect.

### Technical

- **Web builds** (ph-zvk7, docs/BUILD.md). Two Vite modes over the same app code: `npm run build:web` (dist-web/, published at /) and `npm run build:mini` (dist-mini/, published at /mini/). `.github/workflows/pages.yml` builds both, runs `test/mini-storage.test.mjs` (localStorage, sessionStorage, IndexedDB, cookies, Cache Storage and service workers empty after two runs of /mini/; / still persists as the control), then deploys with the CNAME phosphor.openvalence.org. `src/web/storage.js` gives the mini build Map-backed storage. Neutrino ships as a separate .wasm (208 KB gzipped). Neutrino's boot moved to `src/model/neutrino-boot.js`; the web builds pause it with the page and the embedded demo pauses off screen. The demo seed is in `src/web/web.js` (window 25 to 75 %, master 25, deep 100, shallow 0). The Pages job checks out ButtplugIO, which AboutPane imports its LICENSE from.
- **The motion system** (DESIGN 10.13, ruled 2026-10-18, ph-kgck). `src/ui/motion.js`: fade, rise, drawer, flipMove, flipFollowers and riseIn, with durations read from the tokens (`--ease-settle` added) and zero under `html.still`. Arrivals animate, dismissals are instant. The desktop right dock slides in over the content, then takes its grid column. View transitions were measured and left out (they take every pointer event in their scope, the e-stop's included). `test/motion-probe.mjs` (`npm run check:motion`) checks the strip and stop pair every frame, an e-stop press mid-transition, Reduced motion and pacing at 4x CPU throttle. The rail and pattern card skip layout and drawing nobody sees.
- **The connecting page** (DESIGN 10.20, ph-u3b2.1, ph-u3b2.2). Countdown line and drain bar, Retry now and Stop in fixed slots, the address editable in place, saved hubs, a LAN scan on arrival, rows animated with the motion primitives. Stop ends this session's redial only.
- **Leave-app confirm** (operator ruling 2026-10-18). One shared confirm in `src/ui/external.js`, then `tauri-plugin-opener` pinned =2.5.3 (2.6 and later need tauri 2.12), `open_url` scoped to `https://*` and `http://*` (LAN Stash servers). ExtLink carries the external mark. Credits, Troubleshooting, the web build's Downloads, plugin `openUrl`, Open in Stash and health reports route through it; a Cancel reaches a plugin as null. Nothing in the shell opens a URL any other way.
- **Funscript fullscreen** (docs/plugins/FUNSCRIPT.md PP7 to PP11, ph-7ri8, ph-10c4, ph-f012). Three layers over the video, none moving another: the bar, the stack (`data-stage-surface`) and the transport (the bar's middle on a fine pointer, the video's center on a coarse one). PP11 is the state table the tests read (`--states`). Pref `fsWave` holds the wave's height. Judder root cause: the moving layers were snapped to whole device pixels every frame (steps of 2, 2, 3 px at 60 Hz); only the still layers are snapped now. A media page's phone fullscreen takes the horizontal quick rail (DESIGN 10.3).
- **Rail comet clock** (ph-owiz). Android stops `performance.now()` during sleep while `Date.now()` keeps going (measured -162 s after 11 minutes). `telebuf.js epochMs()` converts a monotonic instant to `Date.now()` ms and re-anchors when the clocks part by over 2 ms. `test/meteor-sleep.mjs` (`check:meteor-sleep`).
- **Health split** (ph-owiz). `slow-link` is pinned on this device when the round trips that raise it were timed within 1 s of a page stall. CLOCK exchanges in the first 2 s after the page shows no longer count as round trips.
- **Upload firmware** (DESIGN 10.19, ruled 2026-10-19, ph-z6pz, ph-024l). `src/model/firmware.js` reads the ESP image header (magic 0xE9, chip P4, app descriptor, project `flagship_p4`, compiled FIRMWARE_VERSION, the board from the descriptor's `<product>/<git label>`, Nucleus val-3yls) and compares the SHA-256 with every file in the site's firmware index, https://openvalence.org/flash/fw/index.json (ph-q07p). `src-tauri/src/ota.rs` streams the image (the http plugin's stream feature; Android takes it as a JSON number array) after `POST /ota/arm` and the PAIR double press, under one 120 s deadline, then reads `/diag` for the slot verdict. Hidden for Neutrino and on iOS. Suite `check:flasher`.
- **F1 docs** (ph-fhu8). The page map is `src/ui/docs.js`; the second F1 is the confirm, so it opens with `ask: false`. Key help is on `?` (Shift+/), never from a text field. Covered in keys.test.
- **CI release job.** A `v*` tag's draft gets public file names, the Flatpak, SHA256SUMS.txt, the pre-release flag, title and a notes skeleton; the edit passes `--tag` and checks the draft kept it. Publish is the one manual step. The Windows installer's WebView2 bootstrapper runs with its progress window.
- **RFC-121 consumer** (ph-ad5x, DESIGN 6). `src/model/catalog-cache.js`: catalogs keyed by etag in IndexedDB (memory in the mini build), per-hub machine and setup pointers in localStorage; a config-mode session (BLE, or WELCOME identity config_mode) writes only the setup pointer, is not recorded in the vault, and renders on the connecting page as needs setup. The old `valence.catalog.<host>` keys move in once. `ble-adv.js advEndpoint` reads the scan-response endpoint tail (private and link-local only); `connectBle` refuses a hub not in config mode; the BLE-to-WS upgrade (`upgrade`, `hop`, `upgradeTarget`) is deleted. The setup handover adds the advertised endpoint after UDP discovery, verifies `hub_instance_id` before storing the token there, and keeps looking past 30 s.

## 0.1.678 (2026-10-18)

### For users

- Windows files are code-signed: the installer, the MSIX and the exe in the portable zip.
- New downloads: an MSIX package (the recommended Windows download), a portable zip that keeps everything in a `PhosphorData` folder beside the exe, and an Android APK (arm64, Android 8 and later).
- On touch, drag controls move only after 8 px along their axis or a 400 ms hold, so a swipe across them scrolls the page.
- A control session can set the stroke window and flip; every limit still needs configure.
- Advanced Penetration moves on the first Start: speed 10 %, max depth 100 %, min depth 0 % by default. A pattern started at speed 0 says "Speed is 0: raise it to move".
- The built-in machine is named Neutrino, with a ν badge, and runs the Nucleus 0.1.57 code.
- An animated mark shows while the app starts (when that takes over 250 ms) and while a hub connects.

### Technical

- Windows signing with Azure Artifact Signing, timestamped. The portable build carries a `phosphor.portable` marker and refuses to write from inside the zip or from a loose exe in Downloads, Desktop, Documents, the user folder or a drive root without asking.
- The Android APK is signed with the project's release key; the certificate's SHA-256 is in the release notes.
- Built against Nucleus 0.1.57 settings. The Wi-Fi picker, saved networks, Bluetooth setup, configure-only settings, window and flip at control and the new Advanced Penetration defaults need Nucleus 0.1.57 on the machine.
- TCode adapter example plugin in `plugins/examples` (TCode v0.4 L0 grammar, D0, D1, D2 and DSTOP); it does not ship in the app.
