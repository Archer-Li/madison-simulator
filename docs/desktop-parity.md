# Matched desktop test

[main · dfda8a2](https://github.com/odysa/madverse/commit/dfda8a278552b26d369bc18bf8d6f609ba171208) and [candong/staging · 225f4f7](https://github.com/odysa/madverse/commit/225f4f713d8af52ad5386cc72c1010ad1fc664fa) · [66 measured windows](desktop-parity.csv)

| Resolution · RT | main FPS | staging FPS | Change | P95 interval in ms, main / staging |
| --- | ---: | ---: | ---: | ---: |
| 1080p · Off | 119.97 | 106.20 | -11.48% | 9.06 / 12.36 |
| 4K · Off | 95.00 | 52.58 | -44.65% | 12.10 / 29.96 |
| 4K · On | 71.44 | 53.27 | -25.43% | 16.14 / 27.68 |

## How to read these numbers

Each view has equal weight. The FPS change compares the two arithmetic means. The last column averages the per-view 95th percentile intervals. The 0.69 FPS difference between staging RT modes is not evidence that enabling tracing makes the game faster. The counter records game frames on animation callbacks. It does not measure isolated shader time. Display refresh near 120 Hz may limit fast views. The measurements cover complete builds, with different surface shading, models, lighting and shadow filters.

The run used one desktop Chrome session, first main on WebGL 2 and then staging on WebGPU. Main's baseline is reused after the staging shader change. Each scene has one window per setting. All 6,244 RT frames passed the trace count checks. The matching RT views used the same reflection and indirect-light buffer dimensions. The fixture rejects a background tab, compact assets, software adapters, API crossover, lost context, target or mode changes, and BVH rebuilds during sampling. One WebGPU load timed out before the first frame and contributes no samples.

## Reproduce

1. Use the same benchmark script from staging in both build roots. Run `node /path/to/staging/scripts/build-backend-benchmark.mjs` with each checkout as the working directory. Install each checkout's dependencies first.
2. Serve the combined assets and static files at one HTTPS origin. Copy the main index as `qa-main.html`, staging as `qa-next.html` and keep `isolate.js` and `rt.html` next to them.
3. Open `rt.html?renderer=webgl2&rt=off&capture=1` and repeat with `renderer=webgpu` for 13 matching 1080p views. Each window has a one-second minimum warm-up and two seconds of sampling. Export the real-time canvas only after timing.
4. Use `rt.html?renderer=webgl2` and `rt.html?renderer=webgpu` to run the ten 4K views with tracing on and off. Allow at least two seconds to warm up and five seconds to sample. The background simulation and traffic continue, so poses match but individual moving objects can differ.
5. Inspect the JSON rows before comparing. Both builds must use High, bloom, full textures, native resolution, a four-sample RGBA16F scene target and active temporal history. The QA-only override bypasses WebGL 2's interactive 2× choice and 4K HDR memory threshold. Unsupported devices fail the checks. Normal builds retain their own memory policy.

## Diagnostic controls

`rt.html?renderer=webgpu&rt=off&hd=1&diagnose=1&views=1,4` isolates costs by dropping one feature or draw category per step, followed by a GPU queue fence. Compare synchronized frame durations only with other steps on this page. The unmodified [earlier run](desktop-pre-specialization.csv) had a 4K mean of 19.32 FPS with RT off and 19.11 with it on. A separate terrace probe at 1080p changed from roughly 140 ms at 4× to 5.5 ms at 1×. Removing near-field lighting or the lake individually did not produce a similar improvement. Keep the coverage settings matched for release comparisons.

## Coverage

- Temporal history, camera cuts, near/far focus, four exposures and multisample depth resolve.
- Native rays with static and moving receivers, toggles and API isolation.
- Sailboat masks, fishing line visibility, tackle, waterfowl, wakes, rider poses, meal shadows, indoor outlooks, traffic and cornhole shadows.
- Desktop captures and software-adapter correctness checks. No physical mobile-device test. No claim of pixel identity, exhaustive multiplayer coverage or statistical significance.

## Follow-up on the slowdown

Compiling material-specific multisample pipelines brought the wet terrace from 6.47 to 120.00 FPS at 1080p, and the terrace from 2.34 to 76.17 FPS at 4K with tracing on. Both measurements keep four samples, temporal history and HDR. The remaining slowest 4K RT view is 06-night at 23.20 FPS. This run does not substantiate a blanket performance advantage for WebGPU.
