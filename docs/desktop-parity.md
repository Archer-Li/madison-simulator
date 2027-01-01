# Matched desktop test

[main · dfda8a2](https://github.com/odysa/madverse/commit/dfda8a278552b26d369bc18bf8d6f609ba171208) and [candong/staging · 3a2ed2e](https://github.com/odysa/madverse/commit/3a2ed2e0282b5280eb084a0f3e74ee72f9efe584) · [66 measured windows](desktop-parity.csv)

| Resolution · RT | main FPS | staging FPS | Change | P95 interval in ms, main / staging |
| --- | ---: | ---: | ---: | ---: |
| 1080p · Off | 119.97 | 120.01 | +0.04% | 10.02 / 10.05 |
| 4K · Off | 84.99 | 105.06 | +23.61% | 14.05 / 14.17 |
| 4K · On | 68.98 | 95.79 | +38.87% | 16.98 / 16.05 |

## How to read these numbers

Each view has equal weight. The FPS change compares the two arithmetic means. The last column averages the per-view 95th percentile intervals. The counter records game frames on animation callbacks. It does not measure isolated shader time. Display refresh near 120 Hz may limit fast views. The measurements cover complete builds, with different surface shading, models, lighting and shadow filters.

The run used one desktop Chrome session, first main on WebGL 2 and then staging on WebGPU. Both builds were measured again after the storefront change. The WebGPU adapter reported Apple, metal-3. Each scene has one window per setting. All 8,247 RT frames passed the trace count checks. The matching RT views used the same reflection and indirect-light buffer dimensions. The fixture rejects a background tab, compact assets, software adapters, API crossover, lost context, target or mode changes, and BVH rebuilds during sampling.

## Reproduce

1. Use the same benchmark script from staging in both build roots. Run `node /path/to/staging/scripts/build-backend-benchmark.mjs` with each checkout as the working directory. Install each checkout's dependencies first.
2. Serve the combined assets and static files at one HTTPS origin. Copy the main index as `qa-main.html`, staging as `qa-next.html` and keep `isolate.js` and `rt.html` next to them.
3. Open `rt.html?renderer=webgl2&rt=off&capture=1` and repeat with `renderer=webgpu` for 13 matching 1080p views. Each window has a one-second minimum warm-up and two seconds of sampling.Export the real-time canvas only after timing.
4. Use `rt.html?renderer=webgl2` and `rt.html?renderer=webgpu` to run the ten 4K views with tracing on and off. Allow at least two seconds to warm up and five seconds to sample. The background simulation and traffic continue, so poses match but individual moving objects can differ.
5. Inspect the JSON rows before comparing. Both builds must use High, bloom, full textures, native resolution, a four-sample RGBA16F scene target and active temporal history. The QA-only override bypasses WebGL 2's interactive 2× choice and 4K HDR memory threshold. Unsupported devices fail the checks. Normal builds retain their own memory policy.

## Diagnostic controls

`rt.html?renderer=webgpu&rt=off&hd=1&diagnose=1&views=1,4` isolates costs by dropping one feature or draw category per step, followed by a GPU queue fence. Compare synchronized frame durations only with other steps on this page. The unmodified [earlier run](desktop-pre-specialization.csv) had a 4K mean of 19.32 FPS with RT off and 19.11 with it on. A separate terrace probe at 1080p changed from roughly 140 ms at 4× to 5.5 ms at 1×. Removing near-field lighting or the lake individually did not produce a similar improvement. Keep the coverage settings matched for release comparisons.

## Coverage

- Temporal history, camera cuts, near/far focus, four exposures and multisample depth resolve.
- Native rays with static and moving receivers, toggles and API isolation.
- Sailboat masks, fishing line visibility, tackle, waterfowl, wakes, rider poses, meal shadows, indoor outlooks, traffic and cornhole shadows.
- Desktop captures and software-adapter correctness checks. No physical mobile-device test. No claim of pixel identity, exhaustive multiplayer coverage or statistical significance.

## Storefront regression

The 4× facade shader on desktop Chrome (Apple GPU, metal-3) slowed down when it included a nine-way signed shop lookup. Replacing the WGSL `switch` with paired `select` expressions kept the textures, signed plate numbers, positions, fades and room shading. The change is in [native-windows.js](../src/native-windows.js). The shared shader affected views far from a shop. The test identifies a source-level trigger. It cannot distinguish Tint translation, Metal compilation or GPU scheduling.

### Isolated 4K times in milliseconds

| View | Original switch | Paired selects | If chain | Lookup table | Same switch, shared sample |
| --- | ---: | ---: | ---: | ---: | ---: |
| State Street at night | 43.5 | 13.5 | 13.4 | 13.7 | 41.1 |
| Storefront | 38.5 | 10.6 | 12.0 | 12.9 | 39.7 |
| Garden pond | 33.2 | 10.4 | 11.9 | 12.1 | 34.3 |
| Terrace | 15.3 | 8.5 | 9.4 | 8.8 | 15.2 |

[152 diagnostic windows](desktop-storefront.csv) cover three successive experiments with RT off. Each used two warm-up frames and five timed frames. Time covers a zero-delta game render through GPU queue completion, including CPU work. The table uses medians from the dispatch experiment. Each view began and ended with the original shader. Use the ending control throughout because the first night frame group recorded more geometry. The selected groups reported identical draw and triangle counts per view.

- **Facade** varied depth resolve, glass, coverage, shadow and shading work. **Glass** isolated room and tenant code. These tests include intentionally incomplete images and only guide profiling.
- **Dispatch** changed the shop lookup for opaque material kinds 0 and 12. The first four columns retain the shop and its shading. The last column shares a texture operation while keeping the switch. The CSV also records changing both operations, removing displays, removing the library branch and bypassing the tenant function.
- The game ships only paired selects. The window fixture exercises positive, negative, library and unknown tags, camera shifts, day/night, distance and texture loading. A separate 4× comparison on SwiftShader returned identical RGBA8 bytes across 92 renders of 64 × 32 pixels. The complete game uses RGBA16F and live simulation, so exact equality is limited to the fixture.

To repeat a full comparison, use the benchmark procedure above on [the prior build](https://github.com/odysa/madverse/commit/182634b038bf9542abc0318a5f9e63bc2145a90f) and the tested revision. The [prior desktop results](https://github.com/odysa/madverse/blob/182634b038bf9542abc0318a5f9e63bc2145a90f/docs/desktop-parity.csv) averaged 52.58 FPS with RT off and 53.27 with RT on at 4K. Those runs were in an earlier session.

## Reverse-order check

On the terrace, night street, storefront and garden pond, the original 4K RT-off run averaged 77.83 FPS on main followed by 100.38 on staging. [Repeating in reverse](desktop-reverse.csv) gave 110.36 on staging followed by 83.06 on main. Conditions varied between runs. The same three slow views improved in both orders. These eight additional samples are separate from the 66 windows above.
