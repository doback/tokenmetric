/**
 * Hidden SVG `feColorMatrix` filter defs backing the Accessibility menu's
 * color-blindness simulation (lib/colorBlindness.ts maps each mode to one of
 * these ids). Matrices are the standard Brettel/Viénot-derived presets also
 * used by browsers' own "emulate vision deficiencies" devtools panel -
 * deuteranopia for "Red-Green", tritanopia for "Blue-Yellow", and a
 * luminance-only grayscale for "Complete" (achromatopsia).
 */
export function ColorBlindnessFilters() {
  return (
    <svg aria-hidden className="absolute h-0 w-0 overflow-hidden">
      <defs>
        <filter id="colorblind-red-green" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.367 0.861 -0.228 0 0
                    0.280 0.673 0.047 0 0
                    -0.012 0.043 0.969 0 0
                    0     0     0     1 0"
          />
        </filter>
        <filter id="colorblind-blue-yellow" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="1.256 -0.077 -0.179 0 0
                    -0.078 0.931 0.148 0 0
                    0.005  0.691 0.304 0 0
                    0      0     0     1 0"
          />
        </filter>
        <filter id="colorblind-complete" colorInterpolationFilters="sRGB">
          <feColorMatrix
            type="matrix"
            values="0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0.299 0.587 0.114 0 0
                    0     0     0     1 0"
          />
        </filter>
      </defs>
    </svg>
  );
}
