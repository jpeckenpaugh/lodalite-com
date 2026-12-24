# Game sources, licenses, and controller coverage

Lodalite.com serves all ten games as static files from the repository root so
GitHub Pages can host them with no build step. Each game remains owned and
maintained in its upstream repository; the local copies add the Lodalite
display shell, phone-controller adapters, and small integration seams.

The Lodalite site itself (lobby, shared display shell, phone controller, relay
Worker, tests, and scripts) is MIT-licensed under the root
[`LICENSE`](../LICENSE): Copyright (c) 2026 Jarad Peckenpaugh.

## Sources and licenses

Upstream snapshots were audited against each repository's `main` branch on
2026-12-24; the commit column is the upstream commit that matched the audit
clone. Upstream repositories other than Turbo Tails have no LICENSE file in
the repository; those games are author-owned and are not relicensed by the
site-level MIT license. Turbo Tails's two OFL files cover only its bundled
fonts, not the game code. See [`THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md)
for third-party components and [`LICENSES/`](../LICENSES/) for license texts.

| Game | Local path | Upstream repository | Live origin | Upstream snapshot | License status |
| --- | --- | --- | --- | --- | --- |
| Game Pending | `game-pending/` | <https://github.com/jpeckenpaugh/game-pending> | <https://gp.livive.net/> | [`39eb28d`](https://github.com/jpeckenpaugh/game-pending/commit/39eb28d613871390cafc3ff40438df3459de34e3) (2026-12-13) | No LICENSE file present in upstream; author-owned. |
| Vacuum Town | `vacuum-town/` | <https://github.com/jpeckenpaugh/vt-livive-net> | <https://vt.livive.net/> | [`b211164`](https://github.com/jpeckenpaugh/vt-livive-net/commit/b2111642cff26b3600c79499e6efcd445e314226) (2026-12-13) | No LICENSE file present in upstream; author-owned. Bundled DM Sans and Space Grotesk fonts are OFL-1.1 (see third-party notices). |
| Rooftop Rush | `rooftop-rush/` | <https://github.com/jpeckenpaugh/rj-livive-net> | <https://rj.livive.net/> | [`3ac447e`](https://github.com/jpeckenpaugh/rj-livive-net/commit/3ac447e8a9ec6cf20ccd890881d92de537a0f4de) (2026-12-13) | No LICENSE file present in upstream; author-owned. |
| Cupcake 2048 | `cupcake-2048/` | <https://github.com/jpeckenpaugh/cupcake-livive-net> | <https://cupcake.livive.net/> | [`ed2d889`](https://github.com/jpeckenpaugh/cupcake-livive-net/commit/ed2d8893ebc207b98ed73582ea8fa91ed57a6e66) (2026-12-16) | No LICENSE file present in upstream; author-owned. |
| SCALE//SHIFT | `scale-shift/` | <https://github.com/jpeckenpaugh/ss-livive-net> | <https://ss.livive.net/> | [`94a3664`](https://github.com/jpeckenpaugh/ss-livive-net/commit/94a366471ce7c11c73c177b497eb41a6fd4dd726) (2026-12-16) | No LICENSE file present in upstream; author-owned. |
| River Rush | `river-rush/` | <https://github.com/jpeckenpaugh/rr-livive-net> | <https://rr.livive.net/> | [`020f1cb`](https://github.com/jpeckenpaugh/rr-livive-net/commit/020f1cbd52415aa31d33f661ab36659d36542878) (2026-12-16) | No LICENSE file present in upstream; author-owned. |
| Lumentera | `lumentera/` | <https://github.com/jpeckenpaugh/lumentera> | <https://lum.livive.net/> | [`2a03f71`](https://github.com/jpeckenpaugh/lumentera/commit/2a03f71ea3391f638985355f2e1596083c6e898d) (2026-12-13) | No LICENSE file present in upstream; author-owned. |
| Threat Sweep | `threat-sweep/` | <https://github.com/jpeckenpaugh/threat-sweep> | <https://t-sweep.livive.net/> | [`6cf8807`](https://github.com/jpeckenpaugh/threat-sweep/commit/6cf88075459f2477f26bbc36fcffb223a16cadb5) (2026-10-18) | No LICENSE file present in upstream; author-owned. |
| Minesweeper | `minesweeper/` | <https://github.com/jpeckenpaugh/mines-livive-net> | <https://mines.livive.net/> | [`74e7e38`](https://github.com/jpeckenpaugh/mines-livive-net/commit/74e7e3813cf42186176e1f697880fe67e576490c) (2026-12-15) | No LICENSE file present in upstream; author-owned. Local `vendor/onnxruntime-web/` is MIT (Microsoft). |
| Turbo Tails | `turbo-tails/` | <https://github.com/jpeckenpaugh/tt-livive-net> | <https://tt.livive.net/> | [`01cbfcd`](https://github.com/jpeckenpaugh/tt-livive-net/commit/01cbfcd051ea7e9e8833e8706cb3af26c2330e00) (2026-12-21) | No LICENSE file for the game code or repository; author-owned. Upstream has `lilita-license.txt` and `nunito-license.txt`, both SIL OFL-1.1, covering only the bundled fonts (`title.woff2` = Lilita One, `body.woff2` = Nunito), not the whole repository. License texts are copied to `LICENSES/`. |

## Controller profiles and known laptop-only gaps

Profiles are defined in [`shared/games.js`](../shared/games.js). Every game
keeps its original keyboard, mouse, and touch controls on the laptop; the
controller is an additional input path. The laptop is still required to open
the game, show the pairing QR/code, and (unless the phone is already paired)
complete pairing.

| Game | Controller profile summary | Known laptop-only controls / limitations |
| --- | --- | --- |
| Game Pending | All 10 buttons. D-pad moves/aims/climbs; A jump/glide; B attack; X dash; Y power-ups; START pause/confirm; SELECT restart modal. Menus, Customize, How to Play, and restart modal are remote-navigable. | No gameplay or menu gaps known. Fullscreen (`F`/HUD button), help (`H`), quick restart (`R`), and the on-screen touch gamepad remain laptop-local alternatives. |
| Vacuum Town | D-pad, A, B, START only (X/Y/SELECT hidden). A start/confirm; B back/pause; START pause/resume. | Map, mouth, and extra setup selectors stay on the laptop; the coin shop dialog can be closed with B/START from the controller, but browsing/purchasing shop items and the sound toggle remain laptop-only. The laptop's mouse/touch steering is also local. |
| Rooftop Rush | D-pad, A, B, START, SELECT. D-pad lanes/jump; A jump; B crouch; START pause; SELECT shop. Title, tutorial, pause, game-over, and shop are remote-navigable. | The header Shop button on the title screen is not in the remote focus cycle (open the shop with SELECT during a run or on the game-over screen instead). Keyboard and touch-swipe controls remain laptop-local. |
| Cupcake 2048 | D-pad, A, B, START. D-pad slides; A or START new game; B cycles style. | No gameplay gaps known. The style `<select>` dropdown, direct clicks, and on-screen arrow buttons remain laptop-local alternatives. |
| SCALE//SHIFT | All 10 buttons. D-pad menu focus; hold A to shrink; B back; X toggles SFX mute; Y ranks; START pause/confirm; SELECT shop. Level, speed, shop, ranks, and pause overlays are remote-navigable. | The header BGM toggle (`BGM: ON`) is not mapped to the controller (X controls SFX only). Holding Space/click/touch on the canvas and BGM control remain laptop-only. |
| River Rush | D-pad, A, B, START, SELECT. A/Right steer right; B/Left steer left; START pause/resume; SELECT restart modal (A confirms, B cancels). Title pace select, shop, pause, and restart are remote-navigable. | No gameplay gaps known. Holding Space/touch on the river and the on-screen shop/pause buttons remain laptop-local alternatives. |
| Lumentera | D-pad, A, B, START, SELECT. D-pad moves; A jump/glide; B fires; Up/Down invoke powers; START pause; SELECT restart modal. Title world selection, pause, campaign advance, and restart are remote-navigable. | Live world switching (`1`–`4`), mute (`M`), reset (`R`), input record/replay (`G`/`P`), debug overlay (`F3`), and touch/host debug controls remain laptop-only. |
| Threat Sweep | All 10 buttons. D-pad cursor/menu; A use tool/activate; B cycle tool/back; X scan; Y clear; SELECT mark; START pause. Mission queue, mission play, pause, and result actions are remote-navigable. | The sound on/off toggle in the header/home screen remains laptop-only (pointer/keyboard). Direct mouse/touch grid input remains available locally. |
| Minesweeper | All 10 buttons. D-pad cursor/menu; A reveal/activate; B flag/back; X flag mode; Y new board; START pause; SELECT cycles the five modes. Pause overlay navigation works from the controller. | Seed entry, checkpoint/model selection, LINK copy, heatmap/flag/mask toggles, AI/concurrent speed sliders, and model/tab detail panels remain laptop-only; choosing a specific seed or ONNX model requires the laptop UI or URL. |
| Turbo Tails | All 10 buttons. D-pad steers/gas/brake; A boost; B item; X drift; Y special; START pause; SELECT restart modal. DOM menus are focus-navigable with D-pad/A/B and cinematic skips with A/B/START. | Some exotic side flows remain laptop-keyboard/pointer oriented (e.g. custom model-related flows); Retire Cup now uses an inline controller-navigable confirm/cancel flow. Keyboard (WASD/arrows/Shift/Q/E/P) and touch controls remain laptop-local. |

## Per-game source notes

- **Game Pending** (`game-pending/`): vendored from upstream's `html/`
  directory at `39eb28d` (`index.html`, `src/**`). The Lodalite copy adds
  `display/integration.js`, `display/remote-input.js`, `display/restart-modal.js`,
  and integration edits in `src/input.js`, `src/main.js`, `src/menus.js`,
  `src/player.js`, `src/customize.js`, `src/state.js`, and related files; it
  imports the shared shell from `shared/display/`. Upstream docs, tests, CI,
  and demo assets are not copied. Zero-build ES modules, no third-party
  dependencies.
- **Vacuum Town** (`vacuum-town/`): vendored root files (`index.html`,
  `style.css`, `game.js`, `economy.js`) at `b211164`. Local changes drop the
  upstream `idx.getops.net` script, self-host DM Sans/Space Grotesk under
  `vacuum-town/fonts/` with their OFL texts, add the remote seam in `game.js`,
  and add `display/integration.js`. Upstream README, docs, tests, Docker, and
  config files are not copied.
- **Rooftop Rush** (`rooftop-rush/`): vendored single-file `index.html` at
  `3ac447e`, modified for the Connect Controller button and remote seam, plus
  `display/integration.js`. Upstream docs, tests, Docker, and config files are
  not copied.
- **Cupcake 2048** (`cupcake-2048/`): vendored `index.html`, `style.css`,
  `game.js`, and `assets/*.png` at `ed2d889`, plus `display/integration.js`
  and integration edits in the page/script/style. Upstream docs, tests,
  Docker, and config files are not copied.
- **SCALE//SHIFT** (`scale-shift/`): vendored `index.html`, `style.css`, and
  `game.js` at `94a3664`; upstream has no README or license file. Local copies
  add the remote seam and `display/integration.js`.
- **River Rush** (`river-rush/`): vendored `index.html`, `style.css`,
  `game.js`, and `shop.js` at `020f1cb`; local copies add the adapter,
  controller restart overlay, and remote seam edits. Upstream README is not
  copied.
- **Lumentera** (`lumentera/`): vendored the Rust/WASM browser build from
  upstream `rust/web/` (`index.html`, `style.css`, `host.js`) at `2a03f71`,
  plus generated `guest.wasm` and `atlas/` artifacts. Upstream `.gitignore`
  excludes `rust/web/guest.wasm` and `rust/web/atlas/`; they are produced by
  upstream's `tools/build_rust.py` and `tools/pack_rust_atlas.py` pipeline.
  `rust/Cargo.toml` has no third-party crate dependencies. Local edits add the
  remote seam and adapter, remove the `idx.getops.net` script, and update the
  title/connect button. The Python/Pygame desktop game, docs, tests, and
  `submodules/` in the upstream repo are not copied.
- **Threat Sweep** (`threat-sweep/`): vendored upstream's
  `browser-edition/` (`index.html`, `styles.css`, modules, worker, favicon) at
  `6cf8807`, plus remote-control seams in `app.js` and
  `display/integration.js`. The Python/FastAPI backend and React frontend are
  not copied. Zero-build ES modules/worker, no third-party dependencies.
- **Minesweeper** (`minesweeper/`): vendored the static site (`index.html`,
  `src/**`, `models/**`, `favicon.ico`) at `74e7e38`, plus controller adapters
  and edits in `src/app.js`, `src/ui.js`, and `src/style.css`. Upstream
  fetches ONNX Runtime from jsDelivr; the local tree additionally vendors
  `vendor/onnxruntime-web/` (1.19.2, MIT) with its `LICENSE`. The bundled
  `models/*.onnx` checkpoints are upstream project assets. Upstream
  tools/tests/docs/demos/Docker/config files are not copied.
- **Turbo Tails** (`turbo-tails/`): vendored all upstream root game scripts,
  `index.html`, `style.css`, fonts, and `hero.jpg` at `01cbfcd`, plus
  `display/integration.js` and remote seam edits. Upstream's font license files
  (`lilita-license.txt`, `nunito-license.txt`) were not present in the local
  vendored folder; copies are provided in `LICENSES/`. The OFL grant covers
  only the two fonts, not the game code or art.

## Retro Arcade originals

The 20 Retro Arcade cartridges (`arcade/games/ldl-001.js` through
`ldl-020.js`), the shared arcade engine, cartridge covers, and console shell
are original implementations created for Lodalite.com and are covered by the
site's MIT license in `LICENSE`. Sprint references (Pong, Breakout, etc.) are
mechanical shorthand only; all names, artwork, and code are original. See
`docs/arcade-contract.md` for the cartridge interface and controller mappings.
