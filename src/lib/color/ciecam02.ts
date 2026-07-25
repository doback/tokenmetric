import * as ciebase from 'ciebase-ts';
import * as ciecam02 from 'ciecam02-ts';
import type { IViewingConditions } from 'ciecam02-ts';

const { illuminant, rgb, workspace } = ciebase;
const { cfs } = ciecam02;

// ciecam02-ts ships CJS + ESM builds without an `exports` map, so
// depending on the bundler, `ciecam02.cam` / `ciecam02.ucs` sometimes arrive
// already-unwrapped and sometimes as `{ __esModule: true, default: fn }`
// (seen with Vite's esbuild-based dev pre-bundling). Unwrap defensively.
function resolveFactory<T>(mod: T | { default: T }): T {
  if (typeof mod === 'function') return mod;
  const maybeDefault = (mod as { default?: unknown })?.default;
  return typeof maybeDefault === 'function' ? (maybeDefault as T) : (mod as T);
}

const camFactory = resolveFactory(ciecam02.cam);
const ucsFactory = resolveFactory(ciecam02.ucs);

// sRGB -> XYZ (D65), matching how browsers/CSS interpret hex colors.
const xyzConv = ciebase.xyz(workspace.sRGB, illuminant.D65);

// "Average" office-lighting viewing conditions - the defaults used in the
// ciecam02-ts / baskerville/ciecam02 examples for on-screen sRGB colors.
// Exposed as a const (not hardcoded inline) so it's easy to expose as a
// user-facing setting later (e.g. "viewing environment: dim / average / dark").
export const DEFAULT_VIEWING_CONDITIONS: IViewingConditions = {
  whitePoint: illuminant.D65,
  adaptingLuminance: 40,
  backgroundLuminance: 20,
  surroundType: 'average',
  discounting: false,
};

const camModel = camFactory(DEFAULT_VIEWING_CONDITIONS, cfs('JCh'));
const ucsModel = ucsFactory(); // CAM02-UCS (Luo, Cui & Li, 2006)

export interface Cam02Ucs {
  /** UCS-transformed lightness J' (roughly 0-100). NOT the same scale as raw CIECAM02 J. */
  J: number;
  /** Red-green axis a'. */
  a: number;
  /** Blue-yellow axis b'. */
  b: number;
}

/**
 * Converts a hex color into CAM02-UCS J'a'b' coordinates.
 *
 * ⚠️ Build-sandbox note: this repo was scaffolded in an environment with no
 * package registry access, so this function has NOT been executed end to
 * end - only written against the documented API of ciecam02-ts / the
 * baskerville/ciecam02 library it ports. Run `sanityCheckCam02()` (see
 * below) as your first smoke test after `npm install`. Expected shape:
 * white ~ {J: ~100, a: ~0, b: ~0}, black ~ {J: ~0, a: ~0, b: ~0}.
 */
export function hexToCam02Ucs(hex: string): Cam02Ucs {
  const rgbColor = rgb.fromHex(hex);
  const xyz = xyzConv.fromRgb(rgbColor);
  const camJch = camModel.fromXyz(xyz);
  // UCS conversion needs the JMh correlates, not just JCh, hence fillOut().
  const camFull = camModel.fillOut(cfs('JMh'), camJch);
  const { J_p, a_p, b_p } = ucsModel.fromCam(camFull);
  return { J: J_p, a: a_p, b: b_p };
}

/** Manual smoke test - call from a dev scratch component or the console. */
export function sanityCheckCam02() {
  return {
    white: hexToCam02Ucs('#ffffff'),
    black: hexToCam02Ucs('#000000'),
    midGray: hexToCam02Ucs('#808080'),
  };
}
