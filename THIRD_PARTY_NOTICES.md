# Third-party notices

Lodalite.com's own site code is MIT-licensed under [`LICENSE`](LICENSE)
(Copyright (c) 2026 Jarad Peckenpaugh). The ten games are vendored from their
author-owned upstream repositories; see [`docs/game-sources.md`](docs/game-sources.md)
for upstream sources and per-game license status.

This file lists third-party components and fonts embedded or vendored in the
repository. Full license texts are in [`LICENSES/`](LICENSES/), with copies
also kept alongside the vendored files where noted.

## Embedded code

### qrcode-generator (MIT)

- **Where:** `shared/display/qr.js` (QR Code Generator for JavaScript, header
  credits Copyright (c) 2009 Kazuhiko Arase, <http://www.d-project.com/>).
- **Used by:** the shared display pairing overlay to render the pairing QR
  code locally without a network request.
- **License:** MIT.
- **License text:** [`LICENSES/qrcode-generator-MIT.txt`](LICENSES/qrcode-generator-MIT.txt).

### onnxruntime-web 1.19.2 (MIT)

- **Where:** `minesweeper/vendor/onnxruntime-web/`
  (`ort.wasm.min.mjs`, `ort-wasm-simd-threaded.mjs`,
  `ort-wasm-simd-threaded.wasm`, and the bundled `LICENSE`).
- **Used by:** `minesweeper/src/policy.js` for in-browser ONNX policy
  inference in Minesweeper's AI/race/concurrent modes (pinned to version
  1.19.2).
- **License:** MIT, Copyright (c) Microsoft Corporation.
- **License text:** [`LICENSES/onnxruntime-web-MIT.txt`](LICENSES/onnxruntime-web-MIT.txt)
  (also `minesweeper/vendor/onnxruntime-web/LICENSE`).

## Fonts (SIL Open Font License 1.1)

These fonts are self-hosted by the games rather than loaded from a CDN. The
OFL applies to the font software only; it does not cover the surrounding game
code or art.

### DM Sans

- **Where:** `vacuum-town/fonts/dm-sans-latin.woff2`,
  `vacuum-town/fonts/dm-sans-latin-ext.woff2`.
- **Copyright:** Copyright 2014 The DM Sans Project Authors
  (<https://github.com/googlefonts/dm-fonts>).
- **License:** SIL Open Font License, Version 1.1.
- **License text:** [`LICENSES/DM-Sans-OFL-1.1.txt`](LICENSES/DM-Sans-OFL-1.1.txt)
  (also `vacuum-town/fonts/OFL-DM-Sans.txt`).

### Space Grotesk

- **Where:** `vacuum-town/fonts/space-grotesk-latin.woff2`,
  `vacuum-town/fonts/space-grotesk-latin-ext.woff2`,
  `vacuum-town/fonts/space-grotesk-vietnamese.woff2`.
- **Copyright:** Copyright 2020 The Space Grotesk Project Authors
  (<https://github.com/floriankarsten/space-grotesk>).
- **License:** SIL Open Font License, Version 1.1.
- **License text:** [`LICENSES/Space-Grotesk-OFL-1.1.txt`](LICENSES/Space-Grotesk-OFL-1.1.txt)
  (also `vacuum-town/fonts/OFL-Space-Grotesk.txt`).

### Turbo Tails fonts

- **Lilita One** — `turbo-tails/title.woff2`. Copyright (c) 2011 Juan
  Montoreano (juan@remolacha.biz), with Reserved Font Name "Lilita One".
  License: SIL Open Font License, Version 1.1. Text:
  [`LICENSES/Lilita-One-OFL-1.1.txt`](LICENSES/Lilita-One-OFL-1.1.txt)
  (from upstream `lilita-license.txt`).
- **Nunito** — `turbo-tails/body.woff2`. Copyright 2014 The Nunito Project
  Authors (<https://github.com/googlefonts/nunito>). License: SIL Open Font
  License, Version 1.1. Text:
  [`LICENSES/Nunito-OFL-1.1.txt`](LICENSES/Nunito-OFL-1.1.txt) (from upstream
  `nunito-license.txt`).

## Upstream game assets

- **Lumentera:** `lumentera/guest.wasm` and `lumentera/atlas/*` are build
  artifacts from the author-owned `jpeckenpaugh/lumentera` project; its Rust
  `Cargo.toml` has no third-party crate dependencies. No third-party runtime is
  bundled by the browser build.
- **Minesweeper:** `minesweeper/models/policy-m*.onnx` and
  `models/manifest.json` are author-owned assets from
  `jpeckenpaugh/mines-livive-net`, not third-party software. Upstream has no
  separate license file for them.
- **Other games:** game code, art, audio, and generated assets are from the
  respective author-owned upstream repositories listed in
  [`docs/game-sources.md`](docs/game-sources.md).

## Development/test dependencies (not shipped in the site)

`tests/package.json` / `tests/package-lock.json` declare `playwright-core`
(Apache-2.0) for the E2E suite, installed by `npm ci` and not committed under
`node_modules`. The test runner fetches Wrangler via `npx` for the local relay
Worker; neither is included in the deployed static site.
