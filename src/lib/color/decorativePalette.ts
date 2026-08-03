/**
 * A real "Decorative Colours" palette (16 families x 11 shades, 50-950),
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
  const labels = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'];
  return { name, shades: hexes.map((hex, i) => ({ label: labels[i], hex })) };
}

export const DECORATIVE_PALETTE: DecorativeFamily[] = [
  family('netural', ['#FAFAFA', '#F5F5F5', '#E5E5E5', '#D4D4D4', '#A3A3A3', '#737373', '#525252', '#404040', '#262626', '#171717', '#0A0A0A']),
  family('red', ['#FFFAFA', '#FFD3D3', '#FDADAD', '#F88787', '#F86363', '#F43F3F', '#EE1717', '#C61111', '#9A0F0F', '#6F0D0D', '#450909']),
  family('pink-brand', ['#FFD9E8', '#FFB8D3', '#FF97BD', '#FF76A6', '#FF558F', '#FD3177', '#FB0D5E', '#DB064F', '#B50742', '#8E0735', '#690628']),
  family('fuchsia', ['#FFFAFF', '#FED4FE', '#FCAEFC', '#F98AF9', '#F568F5', '#EF46EF', '#E81FE8', '#C316C3', '#981498', '#6E106E', '#450B45']),
  family('purple', ['#F0D8FF', '#E3B6FE', '#D795FC', '#CC75FA', '#C155F7', '#B332F3', '#A511EF', '#8B0FCA', '#720EA5', '#5A0C81', '#410A5D']),
  family('violet', ['#E2D9FF', '#CAB9FD', '#B599FC', '#A17AF9', '#8F5CF6', '#773AF2', '#5F18ED', '#5012CD', '#4311A8', '#360F84', '#280C61']),
  family('indigo', ['#DADAFE', '#BABAFD', '#9C9CFA', '#7F7FF6', '#6363F1', '#4242EC', '#2121E6', '#1919C9', '#1616A5', '#131382', '#0F0F60']),
  family('blue', ['#F2F7FF', '#D2E3FF', '#ABCAFE', '#85B0FC', '#6095F9', '#3B79F6', '#125CF1', '#0F4CC7', '#0E3C9A', '#0B2C6E', '#081C44']),
  family('sky', ['#DEF5FF', '#B1E6FE', '#85D7FC', '#5AC6F9', '#30B5F5', '#0EA0E9', '#0E81BC', '#0C628F', '#0A4564', '#062739', '#020B10']),
  family('cyan-brand', ['#F5FDFF', '#D2F6FF', '#AAEFFF', '#82E8FF', '#5AE2FF', '#32DCFF', '#07D2FC', '#04AED1', '#0587A2', '#056175', '#043C48']),
  family('teal', ['#D7FCF5', '#ADF8EA', '#64F3DF', '#5BEED4', '#34E7C9', '#18D2B4', '#16A991', '#11806E', '#0C584B', '#072F28', '#010706']),
  family('green', ['#F7FEF8', '#CEF9D4', '#A5F4B1', '#7CEF8E', '#54E96C', '#2BE44A', '#1CC539', '#189B2F', '#137224', '#0E4A18', '#07230C']),
  family('lime-brand', ['#FDFFFA', '#EBFECF', '#D7FBA6', '#C3F77F', '#ADF15A', '#97E936', '#81D71B', '#68AC18', '#508214', '#37590F', '#1F3109']),
  family('yellow', ['#FFFBE8', '#FEF3BB', '#FDEB8E', '#FAE463', '#F7DC38', '#F3D40E', '#C7AD0D', '#9A860C', '#6E600A', '#433B07', '#191603']),
  family('amber', ['#FFF5E7', '#FEE2BA', '#FDD08D', '#FBBF61', '#F8AE36', '#F59E0B', '#C7810B', '#99640B', '#6D470A', '#422B07', '#181003']),
  family('orange', ['#FFF9F6', '#FFDBC8', '#FEBF9B', '#FDA46E', '#FB8B42', '#F97316', '#D95E08', '#AC4B08', '#7F3907', '#522505', '#271203']),
];
