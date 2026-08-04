/**
 * A real "Solids" design-system palette (12 families x 10 shades, 1-10),
 * used to seed Analyse mode with realistic test data instead of random
 * hexes - see useAnalyseStore.ts's `seedTestData`.
 */
export interface DecorativeShade {
  label: string;
  hex: string;
}

export interface DecorativeFamily {
  name: string;
  shades: DecorativeShade[];
}

function family(name: string, hexes: string[]): DecorativeFamily {
  return { name, shades: hexes.map((hex, i) => ({ label: String(i + 1), hex })) };
}

export const DECORATIVE_PALETTE: DecorativeFamily[] = [
  family('primary', ['#EFEFFE', '#D9D8FD', '#BBB9FB', '#9C99F9', '#7D7AF7', '#5D59F5', '#534FD0', '#4642AE', '#38358C', '#2C2A6E']),
  family('gray', ['#EBEBEC', '#CFD1D6', '#A8ADB5', '#808793', '#596073', '#354054', '#2D3647', '#262D3C', '#1E2430', '#181D26']),
  family('success', ['#E7F9F0', '#C6EFDB', '#99E0BF', '#6AD2A1', '#3DC485', '#10B76A', '#0F9E5A', '#0D824B', '#0A683C', '#085230']),
  family('warning', ['#FFFAED', '#FFF2D4', '#FFE7B0', '#FFDC8E', '#FFD26B', '#FFC84B', '#D9AA40', '#AD8233', '#91722B', '#735A22']),
  family('error', ['#FEECEC', '#FCD2CF', '#F9AFA9', '#F68981', '#F4665A', '#F14437', '#CD3A2F', '#AB3027', '#89271F', '#6C1F19']),
  family('orange', ['#FFF3EB', '#FFE1D0', '#FECBAA', '#FEB383', '#FD9B5A', '#FD853A', '#D37131', '#A05E29', '#904C21', '#723C1A']),
  family('rose', ['#FEECF0', '#FDD0DB', '#FBACBF', '#F985A1', '#F76085', '#F53D69', '#D03459', '#AE2B4B', '#8C233C', '#6E1B2F']),
  family('pink', ['#FEF1F9', '#FDDCF1', '#FAC1EB', '#F6A4DA', '#F488CF', '#F16EC4', '#CD5EA7', '#AB4E8B', '#893F70', '#6C3158']),
  family('blue-gray', ['#EDEDF0', '#D4D8EA', '#B2B8D5', '#8F98C0', '#6D79A3', '#485B92', '#414D8C', '#374176', '#2C345F', '#23294B']),
  family('purple', ['#EFEBFB', '#DACFF9', '#BCA8F3', '#9D80E9', '#7F59E9', '#5A35E4', '#542DC2', '#4626A2', '#381E82', '#2B1865']),
  family('dark-blue', ['#E8F1FD', '#C7DCF9', '#9BC2F4', '#6CA6F4', '#408BF1', '#1671EE', '#1360CA', '#1050A9', '#0D4088', '#0A336B']),
  family('blue', ['#E7F5FD', '#BEE9F8', '#97DAF2', '#67D2EC', '#39AEE6', '#069CE0', '#0C85C1', '#0A6FA0', '#085980', '#064665']),
];
