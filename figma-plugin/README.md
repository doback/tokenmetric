# Sorti → Figma Variables

A local dev plugin that turns the JSON from Sorti's **Export → Figma
Variables (JSON)** option into real Figma Variables (a collection named
"Sorti", one variable per tint/shade step, secondary color, and background).

## Install (once)

1. Open the Figma **desktop app** (variables plugins need desktop, not the browser).
2. Menu → **Plugins → Development → Import plugin from manifest…**
3. Select `figma-plugin/manifest.json` in this repo.

## Use

1. In Sorti, click **Export → Figma Variables (JSON)** — this downloads a
   `sorti-palette.json` file.
2. In a Figma file, run **Plugins → Development → Sorti → Variables**.
3. In the plugin panel, choose that downloaded file (or paste its contents),
   then click **Create / update variables**.
4. Open the **Variables** panel (Right-click canvas → *Edit variables*, or the
   icon in the toolbar) to see the new "Sorti" collection, grouped
   into folders by color name.

Re-running the import (e.g. after changing colors in the app and exporting
again) updates existing variables in place by name rather than creating
duplicates.

## Format

The plugin expects:

```json
{
  "collections": [
    {
      "name": "Sorti",
      "modes": ["Value"],
      "variables": [
        {
          "name": "core/yellow/L80",
          "type": "COLOR",
          "valuesByMode": { "Value": "#DDBC12" },
          "description": "Yellow · L80 (base color) · 4.52:1 vs background (AA)"
        }
      ]
    }
  ]
}
```

`name` uses `/` to nest variables into folders in Figma's Variables panel.
Currently everything lives on a single "Value" mode; adding a second mode
(e.g. light/dark background) only requires listing it in `modes` and adding
a matching key to `valuesByMode` — the import code already loops over every
mode present.
