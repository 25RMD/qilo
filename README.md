# Qilo

Said "kilo". Every signature has a weight. Live at https://useqilo.vercel.app

Open benchmark of what post-quantum signature verification costs on Solana: transaction size, compute units and fees for **Falcon-512, ML-DSA-44, Winternitz (w=16 and w=256) and XMSS-SHA2_10_256**.

Three parts:

1. **Harness**: one on-chain verifier program per scheme (`crates/`), fixtures, and a runner that measures real transactions (`bench/`).
2. **Website** (`web/`): landing page, `bench` (charts, calculator, delivery routes), `weigh` (signs with throwaway keys in the browser), `method`, `token` and `brand`.
3. **Launch kit** (`launch/`): teaser videos and posts, rendered from the site's own 3D scenes by `studio/`.
4. **Pinned film** (`web/film.html`, `web/src/film.ts`): 45 seconds of motion design drawn in code, one dot per byte. Open `/film?play` on the dev server to watch it, or render it with `studio/pinned.mjs`. The recorded sounds are licensed from Mixkit and are not in this repository.

Not built yet (future): wallet-connected demo that executes the plan on devnet from the browser, SLH-DSA and other schemes, native-syscall "what-if" estimates.

## Results (Solana devnet, 4.5.0, December 2026)

| Scheme | Public key | Signature | One v1 transaction, all inline | Verify CU (net) |
|---|---|---|---|---|
| Falcon-512 | 897 B | 666 B | 1,782 B | 615,195 |
| ML-DSA-44 | 1,312 B | 2,420 B | 3,951 B | 1,315,094 (1,314,638 to 1,315,284) |
| Winternitz w=16 | 32 B | 2,144 B | 2,391 B | 65,190 (56,091 to 68,820) |
| Winternitz w=256 | 32 B | 1,088 B | 1,335 B | 557,894 (434,477 to 588,752) |
| XMSS-SHA2_10_256 | 68 B | 2,500 B | 2,783 B | 421,539 (394,675 to 457,361) |

Net CU is the verify transaction minus an identical no-op transaction. Cost depends on the message for every scheme but Falcon (one fixture), so the others show the median and range over 13 messages. With v1 transactions (SIMD-0385, 4,096 bytes, active on mainnet and devnet) every scheme is small enough for one transaction.

## Status: what has and has not been verified

| Piece | State |
|---|---|
| TypeScript library and transaction planner | 19 tests pass (`npm --prefix bench test`) |
| Rust verifiers against the shared fixtures | 5 of 5 pass (`cargo test -p pq-verify --features all --test fixtures`). The Falcon fixture is also checked by a second, independent FN-DSA verifier in `bench/src/lib/fndsa.ts` |
| On-chain, all five schemes | Valid signatures accepted; a tampered signature and a tampered message are both rejected (`npm run check`) |
| ML-DSA-44 verifier (`crates/pq-verify/src/mldsa44.rs`) | Written for this project because the RustCrypto `ml-dsa` crate needs a 96,512-byte stack frame and SBF allows 4,096. Agrees with that crate on 300 signatures from a third implementation (@noble/post-quantum) and 11,982 damaged copies (`tests/mldsa_compare.rs`; six signatures ship as a fixture). It uses 94% of the 1.4M compute limit. **Not run** against the NIST ACVP vectors, and not audited |
| Devnet | Deployed (addresses in `programs.json`) and measured. `results/results.json` holds the signature of every transaction sent. Medians and ranges are simulated against the same devnet programs. An earlier run on a local 4.4.2 validator gave the same readings to within a few units |
| XMSS vs the RFC 8391 / xmss-reference known-answer tests | Verifier accepts 1,023 signatures from the authors' reference code (commit `171ccbd`) and rejects an altered copy of each; the reference accepts our fixture and rejects an altered one (`scripts/wsl-xmss-reference.sh`). Leaf 1,023 is left out: the reference signer wipes its key before using it, so that signature is void for the reference too |

Say "devnet" when quoting these numbers. They are not mainnet measurements.

## Quick start

```bash
# 1. TypeScript side (works anywhere with Node 20+)
git clone https://github.com/25RMD/qilo && cd qilo
cd bench && npm install && npm test
npm run fixtures            # regenerates ../fixtures except Falcon (XMSS takes ~25 s)
npm run bench -- --dry      # offline plan -> ../results/results.dry.json

# 2. Website
cd ../web && npm install && npm run dev      # http://localhost:5173

# 3. Rust verifiers (Linux, macOS or WSL2)
cargo run -p pq-verify --features all --example gen_falcon   # Falcon fixture
cargo test -p pq-verify --features all --test fixtures       # cross-implementation check
bash scripts/build-all.sh                    # out/<scheme>.so (needs Solana CLI)
bash scripts/deploy-all.sh                   # devnet, writes programs.json
cd bench && npm run bench                    # live measurements -> ../results/results.json
npm run check                                # tamper tests + CU range; run after bench
```

The payer key for live runs is `bench/.keys/payer.json` (generated on first run, git-ignored). The public devnet faucet API is closed, so fund the printed address at https://faucet.solana.com. Set `RPC_URL` to use another endpoint.

### Windows (WSL2)

`scripts/wsl-setup.sh` and `scripts/wsl-solana.sh` install the toolchain inside an Ubuntu WSL distro. Then `wsl-test.sh` runs the Rust tests, `wsl-build.sh` builds the programs, and `wsl-localnet.sh` starts a local validator with all five programs loaded. Run the benchmark against it with `RPC_URL=http://127.0.0.1:8899`.

## How measurement works

- **Size**: every transaction is compiled and its serialized length is checked against its format's limit: 1,232 bytes for legacy, 4,096 for v1.
- **Compute**: the verify transaction is simulated, then sent. Net CU is the verify transaction minus an identical transaction whose body is a no-op, so compute-budget and account overhead cancel.
- **Fees**: read from confirmed transactions (`meta.fee`). Priority fee is modelled as `ceil(cuLimit * µlamports / 1e6)` on the verify transaction.
- **Strategies**: `inline` (everything in one instruction), `account-pk` (key stored once in an account), `buffer` (reusable staging account filled by chunked writes), plus `inline-v1` and `account-pk-v1` using v1 transactions. A strategy that cannot fit is recorded as `tx_too_large`, not hidden.
- **Failures are results**: a build that needs a stack frame above 4,096 bytes and then fails is recorded as `stack_exceeded`, which says the crate cannot run, not what the scheme costs.
- **Rent**: 2,575 lamports per byte, the mainnet and devnet rate since SIMD-0437-3 (checked by RPC, December 2026).

Results schema: `bench/src/lib/types.ts`.

## Design choices worth knowing

- The program has **no authority checks**. It exists to be measured; do not use it as a wallet.
- Winternitz here is plain WOTS over SHA-256 (not WOTS+), the construction used by Solana Winternitz-vault style programs. Its public key is a single 32-byte hash.
- Falcon uses the padded 666-byte signature to match `fn-dsa`'s fixed-size format. FN-DSA is a draft standard; encodings may change. It is not interchangeable with round-3 Falcon, which the try-it page signs, so that page shows Falcon sizes only.
- Fixture keys are deterministic and public. Never reuse them.

## Layout

```
bench/        TypeScript library, fixture generator, runner, tests
crates/       pq-verify (verifiers) and pq-program (Solana program, one build per scheme feature)
fixtures/     signed test vectors shared by TS and Rust
results/      results.json (live) / results.dry.json (offline plan)
scripts/      build-all.sh, deploy-all.sh
web/          website (Vite, vanilla TypeScript, three.js); lab.html and poster.html are dev-only
studio/       renders stills, brand kit, posts and teaser from the running dev server
launch/       posts and videos written by studio/ (not in the repository)
```

## Built with

Vite 8, TypeScript, three.js (3D), GSAP (hero motion) and Lenis (wheel scrolling). The number on the scale is real text placed over the 3D by `web/src/stage/reading.ts`, so it stays sharp at any render resolution.

## Playing with the sculptures

Every feather, bead, link and leaf hangs on its own spring (`web/src/stage/chaos.ts`). Moving the mouse stirs them, a click or tap bursts them, and a hard drag flings them outward (`web/src/stage/play.ts`). The scale reads lighter while parts are in the air and always settles on the measured figure. Reduced motion keeps the drag and leaves the parts still.

## Living sculptures

`web/src/stage/alive.ts` gives each sculpture its own surface and its own idle motion: feathers with barbs that breathe and shiver, glass atoms crossed by a slow wave, metal links that sway while a light climbs each chain to the link the signature stops at, beads that run along their strands, and a tree in the wind with light running down the signed path. It all happens on the graphics chip, and the shadow follows. Beads and fruit are drawn as small domes facing the viewer and shaded as perfect spheres, which takes a fraction of the triangles. The page steps the 3D density down in small stages if a machine misses 60 frames a second, and reduced motion holds everything still. After changing the look, run `node speed.mjs` in `studio/` (with the dev server on) for frame times and a contact sheet, then `node stills.mjs`.

## Sound

On by default, starting at the first click, tap or key press on each page (browsers allow no sound before that; scrolling does not count). The speaker in the top bar turns it off, and the choice is remembered between pages. Everything is synthesised in the browser, so there are no audio files: `web/src/sound.ts` is the switch and the hooks, and `web/src/audio.ts`, the engine, downloads once the page has loaded, unless sound is turned off. A soft chord follows the sculpture on the scale, each sculpture's parts rustle in their own material when stirred, the scale lifts, lands and rings, the reading settles with a bell, and a woven name plays a short tune from its letters. A hidden tab is silent and uses no processor.

## Loading and the splash

- Fonts are self-hosted in `web/public/fonts` and preloaded; the 3D engine is its own file, loaded after the page paints.
- `web/public/vercel.json` sets long caching for hashed files and fonts. Deploy from `web/dist` (`vercel deploy --prod`).
- The set's realism lives in `web/src/stage/realism.ts`: contact shading, the pan's reflection and the floor shadow, measured once per sculpture in short slices (`job.ts`). Softboxes and the room are in `studioEnv()`; `room()` sets how much wall and floor colour bounces in. After changing the look, also run `node stills.mjs`.
- The studio lighting is filtered ahead of time into `web/src/stage/light.webp`. After changing `studioEnv()` in `stage.ts`, or updating three.js, run `node light.mjs` in `studio/` with the dev server on.
- The splash moves slowly while the 3D set is prepared and makes its big move once `stage.settled()` reports the graphics chip is free. The other sculptures are drawn once out of sight while the page is at rest.
- The dots and the weave draw only what changed since the last frame, start when they are near the screen, and use one canvas pixel per screen pixel.
- The splash lives in `web/partials/splash.js` (inlined into the landing page so it shows first) and `web/src/splash.ts`. It plays on every arrival and refresh (not when moving between pages) and its ring and number follow real loading steps. The plan is in `design/splash-plan.md`.
- Pages are served without `.html` (`cleanUrls` in `web/public/vercel.json`); link to them as `./bench`.

## Rendering the launch kit

Start `npm run dev` in `web/`, then in `studio/` (Chrome and Python with Pillow and NumPy needed):

```bash
npm install
node stills.mjs            # 3D stills and coin used by the site
node kit.mjs               # brand images and launch posts
node banner.mjs            # X header
node teaser.mjs square     # 8 s looping coin teaser with sound; "wide" gives 1920x1080
python soundtrack.py       # tmp/launch.wav, synthesised from scratch
node launch-video.mjs wide # 30 s launch video; "tall" gives 1080x1920; --sheet for test frames
```

Avoid editing files in `web/src` while a video renders; the dev server would reload the page.

## Licence

MIT, see `LICENSE`. The fonts in `web/public/fonts` are under the SIL Open Font License (texts alongside them). Dependencies keep their own licences. Nothing here has been audited.

## Before going live

- The link-preview image uses `https://useqilo.vercel.app`; change it in `web/partials/head.html` if you move to your own domain.
- After launch, fill in `mint` and `pumpUrl` in `web/src/config.ts`; the token page shows them.

## About the token

Keep the project and the token clearly separate: the data and code are free, and the token carries no promised utility, revenue share or returns. The token page describes it as a contribution to the project; add a plain disclosure there before launch. Disclose creator holdings wherever the token is promoted.
