import { createWorker } from 'tesseract.js';
import { normalizeToHex } from './parse';

const HEX_WORD_RE = /^#[0-9a-fA-F]{6}$|^#[0-9a-fA-F]{3}$/;
/** Recognized words that are never a scale's name, however they line up positionally. */
const LABEL_STOPWORDS = new Set(['light', 'dark', 'colors', 'color', 'colours', 'colour']);
/**
 * A swatch cell often prints more than one short number near its hex code
 * (a contrast score alongside the actual shade step, e.g. "50 AAA 103
 * #FAFAFA") - picking whichever number is closest would just as often grab
 * the wrong one. Restricting matches to conventional shade-scale steps
 * disambiguates correctly in the common case instead of guessing.
 */
const CANONICAL_SHADE_LABELS = new Set(['25', '50', '100', '150', '200', '300', '400', '500', '600', '700', '800', '900', '950', '975']);

interface Word {
  text: string;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface ScannedToken {
  /** Best-effort shade label (e.g. "500") read from near the hex code - blank if nothing plausible was found nearby. */
  name: string;
  hex: string;
}

export interface ScannedColorScale {
  name: string;
  tokens: ScannedToken[];
}

/**
 * Finds a plausible shade-step number sitting near (above, below, or
 * beside) a hex word within the same swatch cell. `yTolerance` is the
 * caller's already-computed row band, not a fresh guess from the hex
 * word's own text height - a shade number commonly sits well above or
 * below its hex code within a tall swatch, further apart than the hex
 * text itself is tall, so a per-row tolerance (bounded by the gap to the
 * next row) is the right scale to search at.
 */
function findShadeLabel(hexWord: Word, allWords: Word[], yTolerance: number): string {
  const hexCenterX = (hexWord.bbox.x0 + hexWord.bbox.x1) / 2;
  const hexCenterY = (hexWord.bbox.y0 + hexWord.bbox.y1) / 2;
  const hexWidth = hexWord.bbox.x1 - hexWord.bbox.x0;
  const xTolerance = Math.max(hexWidth, 24);

  const candidates = allWords.filter((w) => {
    if (!CANONICAL_SHADE_LABELS.has(w.text)) return false;
    const wCenterX = (w.bbox.x0 + w.bbox.x1) / 2;
    const wCenterY = (w.bbox.y0 + w.bbox.y1) / 2;
    return Math.abs(wCenterX - hexCenterX) <= xTolerance && Math.abs(wCenterY - hexCenterY) <= yTolerance;
  });

  if (candidates.length === 0) return '';
  candidates.sort((a, b) => {
    const aY = (a.bbox.y0 + a.bbox.y1) / 2;
    const bY = (b.bbox.y0 + b.bbox.y1) / 2;
    return Math.abs(aY - hexCenterY) - Math.abs(bY - hexCenterY);
  });
  return candidates[0].text;
}

/**
 * OCRs an image client-side (Tesseract.js, no network/API calls beyond
 * fetching the OCR engine's own assets) and groups whatever hex codes it
 * finds into one color scale per row - for a reference chart like a design
 * token sheet (a family name on the left, a run of shade swatches with
 * printed hex codes to its right, one row per family), this reproduces
 * that same row structure instead of dumping every code into one flat
 * list. Reads the exact printed hex value rather than sampling/guessing at
 * pixel colors, and only matches codes with a literal "#" prefix to keep
 * false positives from stray OCR'd text low.
 *
 * Grouping and naming are both best-effort - rows are clustered purely by
 * vertical position (words whose vertical centers land within one line
 * height of each other), a row's name is the nearest plausible label word
 * to the left of its first hex code, and each token's own name is a
 * conventional shade-scale number (50/100/.../950) found near its hex
 * code, if any. Callers should let the user review/rename the result
 * rather than trust it blindly.
 */
export async function scanImageForColorScales(source: File | Blob): Promise<ScannedColorScale[]> {
  const worker = await createWorker('eng');
  try {
    const {
      data: { blocks },
    } = await worker.recognize(source, {}, { blocks: true });

    const words: Word[] = [];
    for (const block of blocks ?? []) {
      for (const paragraph of block.paragraphs) {
        for (const line of paragraph.lines) {
          for (const word of line.words) {
            if (word.text.trim()) words.push({ text: word.text.trim(), bbox: word.bbox });
          }
        }
      }
    }

    const hexWords = words
      .map((w) => ({ ...w, hex: normalizeToHex(w.text) }))
      .filter((w): w is Word & { hex: string } => w.hex !== null && HEX_WORD_RE.test(w.text));

    if (hexWords.length === 0) return [];

    const yCenter = (w: Word) => (w.bbox.y0 + w.bbox.y1) / 2;
    const height = (w: Word) => w.bbox.y1 - w.bbox.y0;
    const medianHeight = [...hexWords].map(height).sort((a, b) => a - b)[Math.floor(hexWords.length / 2)];
    const rowTolerance = Math.max(medianHeight * 0.6, 4);

    // Cluster hex words into rows purely by vertical position, top to bottom.
    const sortedByY = [...hexWords].sort((a, b) => yCenter(a) - yCenter(b));
    const rows: (Word & { hex: string })[][] = [];
    for (const w of sortedByY) {
      const openRow = rows.find((row) => Math.abs(yCenter(row[0]) - yCenter(w)) <= rowTolerance);
      if (openRow) openRow.push(w);
      else rows.push([w]);
    }

    // Sort each row's own words left-to-right up front, so every Y-center
    // computed below (both for the gap-to-neighbor math and per-row use)
    // comes from the same reference word consistently - computing it twice
    // from different elements (pre- and post-sort) let floating-point noise
    // make a row look like its own "nearest neighbor" a few pixels away,
    // collapsing the tolerance below to almost nothing.
    for (const row of rows) row.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const rowYCenters = rows.map((row) => yCenter(row[0]));

    // A row's family-name label tends to be vertically centered against the
    // whole swatch block, while its hex codes are small text hugging one
    // edge of that block - the two rarely share a Y-center, so the tight
    // rowTolerance above (right for telling one row's hex codes from the
    // next) is too strict for finding that row's own label. Widen the
    // search band per row instead, capped at half the gap to its nearest
    // neighboring row so it still can't reach into an adjacent row's label.
    function labelToleranceFor(rowIndex: number): number {
      const gaps = rowYCenters.filter((_, j) => j !== rowIndex).map((c) => Math.abs(c - rowYCenters[rowIndex]));
      const nearestGap = gaps.length > 0 ? Math.min(...gaps) : null;
      return nearestGap !== null ? Math.max(nearestGap * 0.5, rowTolerance) : rowTolerance * 4;
    }

    return rows.map((row, i) => {
      const leftmostX = row[0].bbox.x0;
      const rowYCenter = rowYCenters[i];
      const labelTolerance = labelToleranceFor(i);

      // Best-effort name: the plausible label word closest to (but left of)
      // this row's first hex code - "plausible" means letters/hyphens only.
      // That single constraint does a lot of work: it excludes hex codes,
      // step/contrast numbers, and - importantly - a badly-misread hex code
      // that lost its "#" and no longer matches HEX_WORD_RE (still not a
      // real label, but would otherwise slip through as one; real family
      // names never contain a digit, so requiring letters-only rejects it).
      const candidates = words
        .filter((w) => {
          if (w.bbox.x0 >= leftmostX) return false;
          if (Math.abs(yCenter(w) - rowYCenter) > labelTolerance) return false;
          if (LABEL_STOPWORDS.has(w.text.toLowerCase())) return false;
          if (/^A{1,3}$/.test(w.text)) return false;
          return /^[a-zA-Z][a-zA-Z-]*$/.test(w.text);
        })
        .sort((a, b) => b.bbox.x0 - a.bbox.x0);

      const name = candidates[0]?.text.replace(/[^a-zA-Z0-9 _-]/g, '').trim() || `Scale ${i + 1}`;

      const seen = new Set<string>();
      const tokens: ScannedToken[] = [];
      for (const w of row) {
        if (!seen.has(w.hex)) {
          seen.add(w.hex);
          tokens.push({ hex: w.hex, name: findShadeLabel(w, words, labelTolerance) });
        }
      }

      return { name, tokens };
    });
  } finally {
    await worker.terminate();
  }
}
