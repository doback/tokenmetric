# Brand Color Lab

A tool for design-system teams to add brand colors (hex/RGB/HSL) and analyze
them on a lightness/contrast chart plus a 3D CAM02-UCS (or OKLab/Lab/LCh/HSL)
plot.

## Status

This is a **Phase 1 scaffold**: project setup, the color math layer, state
management, and both charts are wired up and seeded with sample data so the
app is visually meaningful the moment it runs. Not yet built: APCA contrast,
WCAG AA/AAA pass/fail table, colorblind simulation, export, accounts.

## ⚠️ Read before running

This scaffold was built in a sandbox **with no package registry access**, so
`npm install` has never actually been run against it here, and nothing has
been executed end to end. Everything is written carefully against each
library's documented API, but you should treat the first `npm install && npm
run dev` as the real first test.

The one piece most worth double-checking first is `src/lib/color/ciecam02.ts`
— it wraps `ciecam02-ts` (a TypeScript port of `@baskerville/ciecam02`),
which is a low-download, not-actively-maintained package. The CIECAM02 math
itself is a fixed published spec, so this isn't a correctness risk in the
usual "unmaintained package" sense, but the API surface is a little unusual
(you build a `cam` model, then `fillOut()` extra correlates before handing
off to `ucs.fromCam()`), so it's worth a smoke test:

```ts
import { sanityCheckCam02 } from '@/lib/color/ciecam02';
console.log(sanityCheckCam02());
// expect white ≈ {J: ~100, a: ~0, b: ~0}, black ≈ {J: ~0, a: ~0, b: ~0}
```

If the numbers look wrong, the likely fix is in how `fillOut`/`ucs.fromCam`
are called, not in the surrounding app code.

## Setup

```bash
npm install
npm run dev
```

Then open the printed localhost URL. `npm run build` type-checks and
produces a production build; `npm run lint` just type-checks.

## Project structure

```
src/
  types/color.ts            Domain types: BrandColor, Project, ColorReadout
  lib/color/
    parse.ts                 hex/rgb/hsl string -> normalized hex
    contrast.ts               WCAG 2 contrast ratio (culori)
    ciecam02.ts                hex -> CAM02-UCS J'a'b' (ciecam02-ts + ciebase-ts)
    analysisSpace.ts          unifies all spaces into {lightness, coords3d, axisLabels}
  lib/plotly.ts              Plot component (plotly.js-dist-min via factory)
  store/useProjectStore.ts   Zustand store, persisted to localStorage
  data/sampleProject.ts      Seed palette matching the reference screenshots
  components/
    ColorInputPanel.tsx       add colors by hex/rgb/hsl
    ColorSwatchList.tsx        editable palette list w/ live lightness+contrast
    BackgroundSelector.tsx     reference color for contrast ratio
    AnalysisSpaceSelector.tsx  global space picker (drives both charts)
    charts/
      LightnessContrastChart.tsx   2-pane step chart (Plotly)
      Cam02UcsPlot.tsx               3D scatter (Plotly)
    layout/AppShell.tsx        page layout
```

## Design decisions worth knowing about

- **Contrast model**: every color's contrast ratio is computed against a
  single project-level `background`, not against each other. This matches
  what the reference screenshots show (lightness descending while contrast
  climbs — consistent with everything being measured against one light
  background). If you actually want pairwise contrast between every color
  in the palette, that's a different data shape — say so and I'll adjust it.
- **Analysis space is global**, not per-chart — the same `AnalysisSpace`
  setting drives the lightness axis on the 2D chart and all three axes on
  the 3D plot, the way Leonardo's "Analysis color space" setting does.
  CAM02-UCS is the default.
- **Persistence** is `localStorage` only for now (see `useProjectStore.ts`).
  All reads/writes go through that one hook, so swapping in a real backend
  later means changing the `persist()` middleware, not the components.

## Roadmap

- **Phase 2**: APCA as an alternate contrast formula, WCAG AA/AAA pass/fail
  table, colorblind simulation, export to CSS variables / JSON / design
  tokens.
- **Phase 3**: accounts + database + shareable project links, multi-palette
  comparison, image color extraction.
