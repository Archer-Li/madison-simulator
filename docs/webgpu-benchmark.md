# Desktop WebGL 2 and WebGPU comparison

On one desktop, the V22 candidate sustained about 120 application frames per second on WebGPU at both tested viewpoints through 6144 × 3456 with the game's minimum frame interval removed. WebGL 2 averaged 79 FPS at 4K and 30 FPS at 6K under the same pacing rule. The existing pacing rule substantially changes the visitor experience. At 4K both paths averaged about 61 FPS with it enabled.

This supports offering WebGPU for high-resolution play while retaining WebGL 2. An opt-in renderer lets more people test visual consistency and performance before changing the default. The measurements cover the V22 candidate before integration with the latest main branch. Repeat them on the proposed merge commit before attributing the same gains to that build.

## Results

Each cell gives FPS at the tree view followed by FPS at the lakeside view. The ratio divides the arithmetic mean of the two WebGPU readings by the mean of the two WebGL 2 readings. [All 28 measurement windows](webgpu-benchmark.csv) include actual counts, elapsed time, callback rate, median and 95th-percentile frame intervals, and the number of intervals above 25 ms.

| Minimum interval | Main color target | WebGL 2 | WebGPU | FPS ratio |
| --- | --- | ---: | ---: | ---: |
| 9 ms | 3840 × 2160 | 61.00 / 60.79 | 61.08 / 61.16 | 1.00× |
| 9 ms | 5120 × 2880 | 47.05 / 49.12 | 61.17 / 60.58 | 1.27× |
| 9 ms | 6144 × 3456 | 33.08 / 34.27 | 60.79 / 60.62 | 1.80× |
| Removed | 1920 × 1080 | 119.92 / 118.75 | 120.04 / 119.99 | 1.01× |
| Removed | 3840 × 2160 | 79.25 / 79.12 | 119.98 / 120.00 | 1.52× |
| Removed | 5120 × 2880 | 43.15 / 45.65 | 120.00 / 120.00 | 2.70× |
| Removed | 6144 × 3456 | 29.59 / 29.45 | 120.00 / 120.09 | 4.07× |

At 6K without the minimum interval, WebGL 2 had a P95 frame interval of 38.9 ms in both views. WebGPU measured 9.9 ms in both. The small gain at 1080p is within the range where browser pacing dominates. Removing the gate also lowered mean WebGL throughput in the two largest modes in this run. Treat pacing and renderer selection as separate decisions.

## Method

- Desktop Chrome, 2026-12-31. The connected browser delivered about 120 animation callbacks per second under light load. At 8.33 ms per callback, a 9 ms minimum interval can skip alternate callbacks. Removing the game gate leaves browser timing and the renderer's in-flight limit intact.
- Candidate source [624997f](https://github.com/odysa/madverse/tree/624997f93525e5bd55096137b7b0689207739514/lakewalk). Lab bundle SHA-256 starts with `395bf08922b8`. The second build, `4b80bd5f1bea`, changes only the active minimum interval from 9 ms to 0 ms. Both paths retain software idle pacing.
- Camera in walk mode, final color view, sunny at 09:00, bloom enabled. High preset (quality 2), primary scale 1.0, ray tracing off. Checked the requested renderer, software fallback flag, canvas size and primary color texture dimensions at both ends of each measurement. Each 16:9 render surface was scaled down for display. The dimensions describe internal rendering, independent of panel resolution.
- Tree pose `-201.5,200.9,86,2,walk` and lakeside pose `85.5,76.8,31,-13,walk` in X, Z, yaw, pitch and mode order. Wait two seconds after each arrival. Measure at least six seconds in the foreground. Divide the increase in the game's render counter by actual elapsed seconds. Sample on animation callbacks and record intervals between changes of the counter. Count every interval, including long ones.
- Normal gate order was WebGL 2 followed by WebGPU. With the gate removed, WebGPU ran first. Each pass used increasing resolution and the tree view first. There was one window per combination. No multi-device or statistical confidence claim follows from this sample.

## Repeating on the integration branch

Run `npm run build:lab` and `npm run preview:lab`. Open `lighting-lab.html?renderer=webgpu&quality=high&rt=off&resolution=4k&uncapped=1` on the preview origin. Use `renderer=webgl` for the comparison. Omit `uncapped=1` for the normal gate. Select `5k` or `6k` only on hardware that supports the target. For 1080p use a 1920 × 1080 physical viewport without a lock. See the [lab controls](../devtool/lab/README.md).

Use a 16:9 viewport, start a solo outdoor session and run the same two poses. Use `madison.lights({hour:9,weather:'sunny',bloom:true})`, then await `madison.go(pose,{view:0,freeze:false})`. Verify `madison.stats()` reports the intended backend, pacing, canvas, render target and live animation. Sample its frame counter over wall time. Check for fallback and frame counter resets after each run. Record the commit, GPU, browser version and viewport alongside new data. Keep candidate and integration results separate.

## Limits

These are application rendering rates. They do not measure GPU-only execution time or validate presentation of every frame. WebGPU reached the browser callback ceiling, so the test cannot identify its maximum throughput. The device model and power state were not recorded.

The two renderers have different lighting, shadow, material and post-processing paths. The same preset can produce different images. At high pixel counts the candidate WebGL path disables multisampling above 4.45 million pixels. The CSV reports zero for disabled WebGL MSAA and one for a single-sample WebGPU texture. The water, sky, pavement and foliage deserve side-by-side checks. Moving cameras, streaming, rain, interiors, mirrors and phones need separate measurements.
