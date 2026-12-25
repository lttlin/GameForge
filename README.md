# GameForge

**[Build a cottage ↗](https://lttlin.github.io/GameForge/)** · [简体中文](README.zh-CN.md) · [MIT license](LICENSE)

![GameForge showing a timber cabin with a tiled roof, spruce trees and a stone path](docs/studio.png)

## One recipe, eight views

Type **blue cottage 6 m detailed seed 42**. Turn the cottage until the front door faces you. That angle becomes the first frame when you export the eight-way sprite sheet.

Keeping a 3D scene? Take the GLB. Building a second cottage down the street? Change just the seed, then save the recipe alongside your art. Here is a [second cottage](examples/blue-cottage.json) to import. The generator understands a small vocabulary of shapes, colors and dimensions.

## Make an asset

1. Select a preset or enter a description and press Enter. Try `blue cottage 6 m detailed seed 42`, `tall pine without a base`, or `宽大的岩石 2 米 种子 21`.
2. Edit the seed, total height, horizontal scale, shape and colors. The dice button changes the seed. Select Low, Medium or High for separate levels of detail. Disable **Terrain base** to remove the plinth and scenery, including the cabin's surrounding trees.
3. Drag to orbit, scroll or pinch to zoom. The toolbar controls the grid, wireframe, bounds, turntable, home view and expanded preview. Click **Geometry verified** to inspect the bounds.
4. **Export GLB** downloads the current mesh. The adjacent menu saves or loads a JSON recipe. Try importing [blue-cottage.json](examples/blue-cottage.json). The bookmark stores the recipe in this browser. Keep a JSON copy when moving between files, devices or origins.

### Compare seed variants

Try a **Mossy rocks** preset with seed `42`. Drag to pick a viewing angle, then open **Seed variants** beside the seed field. Compare six rendered previews, starting at seed `43`. The model type, shape, scale, detail, palette and terrain settings stay fixed. Rocks and trees often change silhouette, while a building may differ mainly in roof shading or surrounding scenery.

- Select a thumbnail and choose **Apply seed**. With the keyboard, move with the arrow keys, jump with Home or End and press Enter to apply.
- **Next set** continues after the last seed. The sequence wraps from `999999999` to `0`, skips the original seed and avoids identical thumbnails in a set.
- Close the dialog or press Esc to keep the original model. Applying a seed takes one undo step. The bookmark, GLB, JSON, PNG icon and sprite sheet all use the applied recipe.

Previews reuse the workspace's WebGL 2 renderer and work offline in `dist/GameForge.html`. If there are too few distinct views, try another angle. You can still enter a seed directly when WebGL 2 is unavailable.

### Back up and restore saved assets

1. Bookmark the models you want to keep. Open **Saved → Back up JSON** to download `gameforge-saved.json`. The file contains a UTF-8 array of complete recipes in display order. It excludes unsaved edits, descriptions, language preferences and meshes.
2. On the same or another device, open **Saved → Restore JSON** and select the backup. You can also import [woodland.json](examples/woodland.json) into an empty library. This works offline in `dist/GameForge.html`.
3. Check the added, skipped and total counts. Existing recipes stay first. New recipes follow in file order. To open a restored model, select it in **Saved**. Restoring alone leaves the current model and undo history unchanged.

The app fills in preset defaults and compares every recipe field. Field order and letter case in hex colors do not matter. Different settings with the same seed stay separate. Restoring the same file twice adds no duplicates.

Choose a non-empty array with at most **500 entries** before deduplication and a file size of **256 KiB or less**. The merged library can hold up to **500 recipes**. The app validates the whole file before saving. If any entry is invalid, the limit is exceeded or browser storage cannot be updated, nothing is added. The dialog identifies invalid recipes by position, starting at 1. A single recipe object or GameForge GLB belongs in **Load JSON or GLB**.

To turn the backup into GLBs, put the downloaded file in the project directory and run the existing batch command with a fresh output directory.

```sh
npm run batch -- gameforge-saved.json output/from-backup
```

### Export an eight-direction sprite sheet

1. Try `blue cottage 6 m detailed seed 42`. Drag to choose the starting angle and tilt. Switch off **Terrain base** if you want just the building.
2. Open the arrow next to **Export GLB** and choose **8-way sprite sheet**. This downloads `gameforge-cottage-42-sprites.png` for the example. The feature works in the browser and offline HTML with WebGL 2.
3. Slice the transparent **1024 × 512** PNG into **4 columns × 2 rows** of **256 × 256** pixels with zero offset and spacing. Read left to right, starting at the top left. The top row shows 0°, 45°, 90° and 135° relative to the starting view. The bottom row continues from 180° through 315°.

The camera orbits the model about +Y (from +Z toward +X) at a fixed elevation. All eight frames share one scale, pivot position and lighting setup. Framing fits every angle regardless of preview zoom. Use the same anchor in each cell and disable automatic trimming to keep the model steady. Grid, guides, wireframe and floor shadows are omitted. Exporting leaves the preview and recipe unchanged.

### Make an icon or reopen a model

- **Transparent PNG** in the export menu renders a 1024 × 1024 icon from the current angle. The whole silhouette fits inside the image, even if you zoomed into a detail. Grid, bounds, wireframe and the floor shadow stay out of the PNG. Turn off **Terrain base** for the model alone. This export needs WebGL 2.
- **Load JSON or GLB** restores a recipe from a JSON file or a GLB exported by GameForge 0.1. You can undo an import. Try saving a model, choosing a different preset and reopening the GLB.
- GLB recovery rebuilds the asset from the embedded recipe. Edits made to the mesh in another program are outside the recipe. The reader checks the container and reads up to 64 KiB of JSON. It never loads the geometry or follows external links. Save a separate JSON copy before using tools that remove metadata.

### Languages and descriptions

The interface includes English, 简体中文, 繁體中文, 日本語, 한국어 and Español. On first use, the app takes the first supported browser language and falls back to English. Chinese script tags take precedence over region. TW, HK and MO select Traditional Chinese by default. The language menu saves your choice in local storage. Each language has an independent [translation file](src/locales), with English as the fallback for missing keys.

Choose **Follow browser** to clear the manual override. The interface and built-in examples then follow browser language changes. A custom description and the current model stay in place.

All 36 localized example descriptions work as written. **Custom keywords work in all six interface languages, regardless of the selected language.** Generation starts from preset defaults. Supported modifiers include colors, a height in metres, tall/short, wide/slim, simple/detailed, no base and seed. A color word changes the first swatch. Unknown modifiers are ignored. An unknown subject leaves the current model unchanged. This is a deterministic rule parser.

These prompts produce the same blue cottage. Full-width digits and Spanish decimal commas also work.

~~~text
blue cottage 6 m detailed seed 42
蓝色木屋 6 米 精细 种子 42
藍色木屋 6 公尺 精細 種子 42
青い小屋 6メートル 精密 シード42
파란 오두막 6미터 정교하게 시드 42
cabaña azul de 6 metros detallada semilla 42
~~~

## Recipes and batches

```sh
npm run batch -- examples/woodland.json output/woodland
```

The [sample batch](examples/woodland.json) creates six GLBs. Pass one recipe object or an array. Only `type` is required. The command validates parameters, writes sequentially, and stops at an existing filename to protect earlier results. Use a fresh output directory for another run.

| Type | Shape parameter |
| --- | --- |
| `cottage` | Roof pitch, 25–58 degrees |
| `pine` | Canopy tiers, 3–8 |
| `rock` | Boulders, 1–9 |
| `tower` | Storeys, 1–5 |
| `maple` | Main branches, 3–10 |
| `crystal` | Crystal columns, 2–12 |

For reproducibility, keep the entire recipe and generator version. The seed controls variation within a preset.

| Field | Values |
| --- | --- |
| `seed` | Integer from 0 to 999999999 |
| `height` | 0.5–20 m in 0.1 m steps, including terrain when enabled |
| `width` | 55–160 percent on both X and Z |
| `shape` | Integer, preset-specific range above |
| `detail` | 0, 1, 2 for low, medium, high |
| `base`, `scatter` | Boolean terrain toggle and integer decoration density from 0 to 100 |
| `colors` | Four sRGB hex strings, each in `#rrggbb` format, in panel order |

## Engine integration

GLB uses glTF 2.0, metres, Y up, a bottom-centre pivot and one static triangle mesh with flat normals and linear RGB vertex colors. Use a material that reads `COLOR_0` in the target engine. The JSON recipe is embedded in the mesh node's `extras.gameforge`. Grid, guides, lights and camera stay in the preview.

The generator checks finite coordinates, non-degenerate triangle areas, normals, colors, positive extents and contact with Y = 0. The axis-aligned box is a placement guide. Intersecting parts are intentional. There is no watertightness guarantee, physical collider, UV texture set, rig or automatic runtime LOD switching. Export individual detail levels if needed.

## Make a portable copy

Use Node.js 22.12+ and npm. A WebGL 2 browser is needed for interactive 3D.

```sh
npm ci
npm run dev
```

Open [127.0.0.1:4312](http://127.0.0.1:4312). The first install fetches the locked dependencies. To make a portable copy, run `npm run build`, then open **`dist/GameForge.html`** directly in your browser. This file includes the scripts, styles, translations and licenses. For a local HTTP preview, stop the development server and run `npm run preview`.

## Verify and extend

```sh
npm test
npm run build
npm run check:ui
```

The Node tests run Khronos glTF Validator and read each preset at each detail level through Three.js GLTFLoader. They also cover reproducibility, boundary parameters, invalid data, parser behavior, language matching and translation parity. The UI check uses an isolated, offline Playwright session and installed Google Chrome. Set `GAMEFORGE_BROWSER=chromium` if using a Playwright Chromium installation. It decodes the PNGs and checks all eight frames for transparency, distinct views and complete silhouettes. It also downloads a backup, runs it through the batch CLI, restores it twice, and checks invalid files and simulated storage failure. Screenshots and test downloads go to `output/playwright/`.

Contributions are welcome. Define presets and input rules in [recipes.js](src/recipes.js), build shapes in [models](src/models), register them in [generate.js](src/generate.js), and add labels to all six dictionaries. Include a deterministic test and a sample recipe. Keep the runtime offline.

GameForge uses Three.js and Lucide. The generated distribution includes their notices. Project code and example recipes are available under the [MIT license](LICENSE).

---

[Field guide](https://lttlin.github.io/tools/gameforge/) · [Other projects](https://lttlin.github.io/)
