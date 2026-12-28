// The map. x = east, z = south, metres. Points are [x, height, z]. Edit freely, then run `npm test`.
export const SIZE = 8192;
export const SEA = 0;
// Tokyo's streets keep their own small grid; [DX, DZ] places the city on the island.
const DX = 1000, DZ = 250, east = (v) => v + DX, south = (v) => v + DZ;
export const CITY = { x0: east(880), x1: east(1720), z0: south(-450), z1: south(670), y: 6, street: 9, xs: [950, 1090, 1230, 1370, 1510, 1650].map(east), zs: [-380, -240, -100, 40, 180, 320, 460, 600].map(south) };
export const REGIONS = [
  { id: 'tokyo', name: 'Tokyo', x: 2300, z: 360, r: 720 },
  { id: 'pass', name: 'Kagami Pass', x: 200, z: -2560, r: 720 },
  { id: 'arctic', name: 'Arctic', x: -2250, z: -1650, r: 950 },
  { id: 'dirt', name: 'Pinewood Trails', x: -2200, z: 1950, r: 800 },
  { id: 'airfield', name: 'Hayate Airfield', x: 1000, z: 2230, r: 480 },
  { id: 'ridge', name: 'Windmill Ridge', x: 1600, z: -1500, r: 760 },
  { id: 'coast', name: 'Sunset Coast', x: 700, z: 2900, r: 1500, road: 'coast' },
  { id: 'country', name: 'Meadowlands', x: 0, z: 0, r: 9000 },
];
export const regionById = (id) => REGIONS.find((r) => r.id === id);

// The shoreline, clockwise from the east. Everything outside is sea.
export const ISLAND = [
  [2960, -350], [3010, 100], [2980, 500], [2910, 900], [2790, 1100], [2820, 1330], [2790, 1580], [2700, 1800], [2780, 2080], [2660, 2420], [2380, 2650], [2050, 2780], [1760, 2920], [1430, 3010], [1120, 2940], [880, 3050],
  [640, 3180], [300, 3260], [-20, 3130], [-290, 3000], [-540, 3050], [-860, 3170], [-1180, 3090], [-1450, 2880], [-1750, 2760], [-2100, 2820], [-2500, 2780], [-2900, 2600], [-3200, 2250], [-3260, 1850], [-3080, 1450], [-2720, 1130],
  [-2450, 800], [-2340, 400], [-2450, 0], [-2780, -350], [-3130, -700], [-3400, -1150], [-3480, -1700], [-3380, -2250], [-3020, -2650], [-2500, -2850], [-2000, -2780], [-1600, -2880], [-1200, -3150], [-800, -3400], [-300, -3650],
  [200, -3740], [700, -3650], [1150, -3330], [1450, -2930], [1720, -2500], [2150, -2150], [2420, -1700], [2480, -1200], [2620, -720]];
export const LIGHTHOUSE = { x: 330, z: 3165 };

// Move and scale a group of points: [from x, z] lands on [to x, z].
const place = (pts, [fx, fz], [tx, tz], k = 1, ky = 1, fy = 0, ty = fy) => pts.map(([x, y, z]) => [(x - fx) * k + tx, (y - fy) * ky + ty, (z - fz) * k + tz]);
const shift = (pts) => pts.map(([x, y, z]) => [x + DX, y, z + DZ]);
// Path through city junctions, with rounded corners.
function streets(pts, r, y) {
  const out = [];
  pts.forEach(([x, z], i) => {
    const [ax, az] = pts[(i + pts.length - 1) % pts.length], [bx, bz] = pts[(i + 1) % pts.length];
    const la = Math.hypot(ax - x, az - z), lb = Math.hypot(bx - x, bz - z);
    const a = [(ax - x) / la, (az - z) / la], b = [(bx - x) / lb, (bz - z) / lb];
    const cx = x + (a[0] + b[0]) * r, cz = z + (a[1] + b[1]) * r;
    for (let k = 0; k <= 4; k++) {
      const t = (k / 4) * Math.PI / 2;
      out.push([cx - b[0] * r * Math.cos(t) - a[0] * r * Math.sin(t), y, cz - b[1] * r * Math.cos(t) - a[1] * r * Math.sin(t)]);
    }
    const n = Math.floor((lb - 2 * r) / 45);
    for (let k = 1; k < n; k++) { const d = r + ((lb - 2 * r) * k) / n; out.push([x + b[0] * d, y, z + b[1] * d]); }
  });
  return out;
}

export const ROADS = [
  { id: 'country', closed: true, half: 9, rail: 4, surface: 'asphalt', style: 'race', points: place([
    [-60, 0, 220], [60, 0, 220], [190, 2, 208], [285, 6, 130], [262, 10, 35], [170, 11, -5], [128, 9, -70], [185, 6, -135], [250, 8, -205], [185, 13, -272],
    [70, 16, -262], [5, 14, -190], [-40, 10, -100], [-120, 7, -72], [-190, 9, -140], [-265, 12, -190], [-335, 11, -115], [-318, 6, 0], [-330, 2, 110], [-262, 0, 200], [-160, 0, 220]], [0, 0], [0, 0], 1.35, 1.2, 0, 10) },
  // The island highway: two lanes each way.
  { id: 'ring', closed: true, half: 10, surface: 'asphalt', style: 'highway', points: [
    [1720, 8, 250], [1700, 8, 490], [1610, 8, 720], [1410, 9, 960], [1120, 11, 1200], [800, 13, 1400], [420, 13, 1500], [0, 14, 1480], [-420, 16, 1400], [-800, 18, 1420], [-1150, 20, 1340], [-1420, 21, 1120], [-1560, 22, 800], [-1620, 23, 440],
    [-1540, 25, 80], [-1410, 28, -260], [-1380, 32, -620], [-1400, 35, -980], [-1250, 37, -1350], [-920, 37, -1600], [-540, 36, -1780], [-140, 36, -1940], [260, 38, -1920], [640, 35, -1700], [940, 30, -1400], [1180, 25, -1080], [1400, 20, -740], [1530, 16, -400], [1640, 11, -100]] },
  { id: 'pass', half: 6, rail: 1.1, surface: 'asphalt', style: 'pass', points: place([
    [-40, 33, -790], [0, 35, -835], [80, 40, -868], [200, 47, -880], [320, 55, -900], [405, 62, -940], [418, 66, -978], [380, 70, -1000], [300, 75, -990], [180, 83, -985], [30, 93, -1010], [-110, 103, -1000],
    [-195, 109, -1025], [-212, 112, -1060], [-175, 115, -1085], [-90, 121, -1078], [20, 128, -1095], [140, 136, -1130], [270, 145, -1115], [345, 150, -1140], [358, 153, -1175], [320, 157, -1200], [230, 163, -1192],
    [120, 170, -1200], [10, 177, -1225], [-62, 182, -1255], [-78, 185, -1290], [-45, 188, -1318], [30, 193, -1318], [130, 200, -1330], [210, 206, -1365], [225, 209, -1402], [190, 212, -1430], [100, 218, -1428],
    [0, 225, -1450], [-60, 230, -1490], [-40, 235, -1540], [40, 239, -1570], [130, 242, -1600]], [60, -800], [150, -2060], 1.3, 1.25, 33, 38) },
  { id: 'arctic', closed: true, half: 9, surface: 'snowroad', style: 'snow', points: place([
    [-1000, 30, -560], [-1150, 31, -510], [-1300, 34, -570], [-1420, 38, -690], [-1560, 41, -740], [-1650, 40, -880], [-1580, 35, -1030], [-1440, 31, -1080], [-1310, 29, -1000], [-1190, 29, -1010], [-1110, 31, -1130],
    [-970, 35, -1190], [-840, 37, -1100], [-850, 35, -950], [-960, 32, -870], [-1090, 31, -820], [-1080, 30, -720], [-960, 30, -650]], [-1250, -850], [-2250, -1650], 1.35, 1.1, 30, 40).reverse() },
  { id: 'dirt', closed: true, half: 7, surface: 'dirt', style: 'dirt', jumps: [0.12, 0.31, 0.52, 0.74], points: place([
    [-600, 18, 880], [-720, 22, 910], [-840, 28, 1000], [-980, 25, 970], [-1110, 30, 1050], [-1250, 37, 990], [-1400, 33, 1070], [-1470, 27, 1230], [-1370, 23, 1370], [-1210, 27, 1330], [-1080, 23, 1420],
    [-940, 17, 1500], [-790, 15, 1440], [-770, 18, 1300], [-880, 22, 1210], [-830, 23, 1120], [-690, 20, 1160], [-600, 17, 1270], [-480, 15, 1230], [-430, 16, 1080], [-490, 17, 930]], [-950, 1150], [-2200, 1950], 1.25) },
  { id: 'street', closed: true, half: 8, surface: 'asphalt', style: 'none', flat: true,
    points: shift(streets([[1090, 460], [1090, 180], [950, 180], [950, -240], [1230, -240], [1230, -380], [1510, -380], [1510, 40], [1370, 40], [1370, 320], [1650, 320], [1650, 600], [1230, 600], [1230, 460]], 17, 6)) },
  { id: 'expressway', closed: true, half: 7.5, rail: 0.8, surface: 'asphalt', style: 'express', bridge: true, points: shift([
    [950, 19, 100], [950, 19, 320], [955, 20, 500], [1000, 21, 585], [1090, 22, 602], [1300, 22, 600], [1500, 21, 608], [1660, 20, 650], [1770, 19, 580], [1790, 19, 420], [1740, 20, 280], [1770, 21, 120], [1790, 21, -60],
    [1745, 20, -220], [1690, 19, -330], [1590, 19, -385], [1420, 20, -375], [1230, 20, -382], [1050, 19, -375], [970, 19, -320], [950, 19, -200]]) },
  // The coast road, from Tokyo around the southern beaches.
  { id: 'coast', half: 8, surface: 'asphalt', style: 'coast', points: [
    [1760, 10, 1090], [1990, 10, 1200], [2260, 9, 1230], [2510, 9, 1330], [2630, 11, 1550], [2560, 14, 1790], [2620, 17, 2060], [2500, 18, 2310], [2240, 14, 2510], [1960, 10, 2630], [1700, 9, 2770], [1420, 9, 2860], [1120, 11, 2800], [860, 16, 2900], [600, 21, 3020],
    [300, 21, 3080], [0, 15, 2980], [-280, 10, 2860], [-560, 10, 2900], [-840, 15, 3000], [-1120, 18, 2920], [-1310, 17, 2700], [-1430, 16, 2470], [-1390, 16, 2230], [-1250, 17, 1990], [-1190, 19, 1700]] },
  // Through the hills north of Tokyo.
  { id: 'ridge', half: 7, rail: 1.1, surface: 'asphalt', style: 'pass', points: [
    [2230, 6, -125], [2230, 6.5, -260], [2225, 11, -430], [2140, 20, -680], [2160, 31, -930], [2070, 43, -1190], [1900, 55, -1400], [1870, 67, -1670], [1720, 79, -1900], [1480, 88, -2060], [1240, 88, -2060], [1110, 78, -1880], [1190, 66, -1660], [1350, 56, -1480], [1330, 43, -1300], [1200, 31, -1200]] },
  { id: 'runway', half: 20, surface: 'asphalt', style: 'runway', points: [[-100, 12, 2250], [500, 12, 2250], [1200, 12, 2250], [2050, 12, 2250]] },
  { id: 'apron', half: 21, surface: 'asphalt', style: 'apron', points: [[640, 12, 2210], [900, 12, 2210], [1150, 12, 2210]] },
  // Links join two roads; the nearest points on each are found automatically.
  { id: 'l-country', half: 7, surface: 'asphalt', style: 'pass', link: ['country', [-203, 297], 'ring', [-210, 1440]], points: [[-200, 13, 420], [-150, 14, 750], [-220, 14.5, 1100], [-215, 15, 1330]] },
  { id: 'l-pass', half: 6, surface: 'asphalt', style: 'pass', link: ['ring', [0, -1935], 'pass', [20, -2047]], points: [] },
  { id: 'l-arctic', half: 7.5, surface: 'snowroad', style: 'snow', link: ['ring', [-1400, -1000], 'arctic', [-1912, -1258]], points: [[-1560, 37, -1080], [-1740, 39, -1170]] },
  { id: 'l-dirt', half: 6, surface: 'dirt', style: 'dirt', link: ['ring', [-1380, 1170], 'dirt', [-1690, 1625]], points: [[-1480, 20.5, 1320], [-1590, 19.5, 1470]] },
  { id: 'l-city1', half: 8, surface: 'asphalt', style: 'highway', link: ['ring', [1720, 270], 'street', [1950, 290]], points: [[1800, 7.5, 285], [1880, 6.2, 290]] },
  { id: 'l-city2', half: 8, surface: 'asphalt', style: 'highway', link: ['ring', [1640, 660], null, [1950, 710]], points: [[1740, 7.5, 695], [1860, 6.2, 710]] },
  { id: 'l-express', half: 6, rail: 0.7, surface: 'asphalt', style: 'express', bridge: true, link: ['ring', [1650, -70], 'expressway', [1955, 0]], points: [[1740, 13, -85], [1840, 17, -68]] },
  { id: 'l-coast1', half: 7.5, surface: 'asphalt', style: 'coast', link: ['ring', [1540, 810], 'coast', [1760, 1090]], points: [[1620, 9, 920]] },
  { id: 'l-coast2', half: 7.5, surface: 'asphalt', style: 'coast', link: ['coast', [-1190, 1700], 'ring', [-1160, 1330]], points: [[-1180, 19.5, 1520]] },
  { id: 'l-ridge', half: 6.5, surface: 'asphalt', style: 'pass', link: ['ring', [1030, -1290], 'ridge', [1200, -1200]], points: [[1120, 28.5, -1215]] },
  { id: 'l-air1', half: 7, surface: 'asphalt', style: 'coast', link: ['ring', [420, 1500], 'apron', [700, 2210]], points: [[470, 13, 1680], [560, 12.5, 1900], [660, 12, 2080]] },
  { id: 'l-air2', half: 7, surface: 'asphalt', style: 'coast', link: ['runway', [1500, 2250], 'coast', [1560, 2820]], points: [[1500, 12, 2400], [1540, 11, 2600]] },
];

export const RACES = [
  { id: 'street', name: 'Tokyo Midnight', region: 'tokyo', road: 'street', laps: 2, hour: 22.5, weather: 'rain', reward: 9000, text: 'Tight neon streets on wet asphalt' },
  { id: 'express', name: 'Bayside Expressway', region: 'tokyo', road: 'expressway', laps: 2, hour: 19.2, weather: 'clear', reward: 9000, text: 'Flat-out laps above the city' },
  { id: 'downhill', name: 'Kagami Downhill', region: 'pass', road: 'pass', reverse: true, hour: 23.5, weather: 'fog', rivals: 1, drift: true, reward: 12000, text: 'One rival, five hairpins, drift all the way down' },
  { id: 'uphill', name: 'Kagami Uphill', region: 'pass', road: 'pass', hour: 17.6, weather: 'clear', rivals: 1, drift: true, reward: 10000, text: 'Climb to the summit at sunset' },
  { id: 'arctic', name: 'Polar Circuit', region: 'arctic', road: 'arctic', laps: 2, hour: 20.5, weather: 'clear', reward: 10000, text: 'Snow and ice under the aurora' },
  { id: 'dirt', name: 'Pinewood Rally', region: 'dirt', road: 'dirt', laps: 2, hour: 9, weather: 'clear', reward: 9000, text: 'Loose dirt and four big jumps' },
  { id: 'country', name: 'Meadowlands GP', region: 'country', road: 'country', laps: 3, hour: 15, weather: 'clear', reward: 8000, text: 'The original circuit' },
  { id: 'tour', name: 'Grand Tour', region: 'country', road: 'ring', laps: 1, hour: 6.2, weather: 'clear', reward: 15000, text: 'One lap of the island highway from sunrise' },
  { id: 'coast', name: 'Sunset Coast', region: 'coast', road: 'coast', hour: 18.1, weather: 'clear', reward: 12000, text: 'Beaches, headlands and a lighthouse at sundown' },
  { id: 'ridge', name: 'Windmill Ridge', region: 'ridge', road: 'ridge', hour: 7.5, weather: 'clear', reward: 11000, text: 'Fast sweeping climb out of Tokyo' },
  { id: 'drag', name: 'Hayate Drag', region: 'airfield', road: 'runway', runout: 520, hour: 13, weather: 'clear', reward: 6000, text: 'Straight down the runway, flat out' },
];
