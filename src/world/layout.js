// The map. x = east, z = south, metres. Points are [x, height, z]. Edit freely, then run `npm test`.
export const SIZE = 4096;
export const SEA = 0;
export const CITY = { x0: 880, x1: 1720, z0: -450, z1: 670, y: 6, street: 9, xs: [950, 1090, 1230, 1370, 1510, 1650], zs: [-380, -240, -100, 40, 180, 320, 460, 600] };
export const REGIONS = [
  { id: 'tokyo', name: 'Tokyo', x: 1300, z: 110, r: 640 },
  { id: 'pass', name: 'Kagami Pass', x: 60, z: -1300, r: 640 },
  { id: 'arctic', name: 'Arctic', x: -1250, z: -850, r: 700 },
  { id: 'dirt', name: 'Pinewood Trails', x: -950, z: 1150, r: 640 },
  { id: 'country', name: 'Meadowlands', x: 0, z: 0, r: 5000 },
];

const lift = (pts, d) => pts.map(([x, y, z]) => [x, y + d, z]);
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
  { id: 'country', closed: true, half: 8, rail: 4, surface: 'asphalt', style: 'race', points: lift([
    [-60, 0, 220], [60, 0, 220], [190, 2, 208], [285, 6, 130], [262, 10, 35], [170, 11, -5], [128, 9, -70], [185, 6, -135], [250, 8, -205], [185, 13, -272],
    [70, 16, -262], [5, 14, -190], [-40, 10, -100], [-120, 7, -72], [-190, 9, -140], [-265, 12, -190], [-335, 11, -115], [-318, 6, 0], [-330, 2, 110], [-262, 0, 200], [-160, 0, 220]], 8) },
  { id: 'ring', closed: true, half: 7.5, surface: 'asphalt', style: 'highway', points: [
    [720, 8, 0], [700, 8, 240], [590, 8, 430], [420, 10, 540], [240, 11, 650], [40, 11, 690], [-180, 12, 640], [-360, 14, 660], [-540, 16, 580], [-680, 17, 400], [-720, 17, 200], [-800, 19, 20],
    [-790, 24, -180], [-690, 28, -330], [-640, 30, -500], [-500, 30, -640], [-320, 30, -650], [-160, 32, -730], [40, 34, -740], [220, 30, -660], [380, 24, -640], [530, 18, -540], [600, 14, -380], [700, 10, -220]] },
  { id: 'pass', half: 5.2, rail: 1.1, surface: 'asphalt', style: 'pass', points: [
    [-40, 33, -790], [0, 35, -835], [80, 40, -868], [200, 47, -880], [320, 55, -900], [405, 62, -940], [418, 66, -978], [380, 70, -1000], [300, 75, -990], [180, 83, -985], [30, 93, -1010], [-110, 103, -1000],
    [-195, 109, -1025], [-212, 112, -1060], [-175, 115, -1085], [-90, 121, -1078], [20, 128, -1095], [140, 136, -1130], [270, 145, -1115], [345, 150, -1140], [358, 153, -1175], [320, 157, -1200], [230, 163, -1192],
    [120, 170, -1200], [10, 177, -1225], [-62, 182, -1255], [-78, 185, -1290], [-45, 188, -1318], [30, 193, -1318], [130, 200, -1330], [210, 206, -1365], [225, 209, -1402], [190, 212, -1430], [100, 218, -1428],
    [0, 225, -1450], [-60, 230, -1490], [-40, 235, -1540], [40, 239, -1570], [130, 242, -1600]] },
  { id: 'arctic', closed: true, half: 8, surface: 'snowroad', style: 'snow', points: [
    [-1000, 30, -560], [-1150, 31, -510], [-1300, 34, -570], [-1420, 38, -690], [-1560, 41, -740], [-1650, 40, -880], [-1580, 35, -1030], [-1440, 31, -1080], [-1310, 29, -1000], [-1190, 29, -1010], [-1110, 31, -1130],
    [-970, 35, -1190], [-840, 37, -1100], [-850, 35, -950], [-960, 32, -870], [-1090, 31, -820], [-1080, 30, -720], [-960, 30, -650]].reverse() },
  { id: 'dirt', closed: true, half: 6, surface: 'dirt', style: 'dirt', jumps: [0.12, 0.31, 0.52, 0.74], points: [
    [-600, 18, 880], [-720, 22, 910], [-840, 28, 1000], [-980, 25, 970], [-1110, 30, 1050], [-1250, 37, 990], [-1400, 33, 1070], [-1470, 27, 1230], [-1370, 23, 1370], [-1210, 27, 1330], [-1080, 23, 1420],
    [-940, 17, 1500], [-790, 15, 1440], [-770, 18, 1300], [-880, 22, 1210], [-830, 23, 1120], [-690, 20, 1160], [-600, 17, 1270], [-480, 15, 1230], [-430, 16, 1080], [-490, 17, 930]] },
  { id: 'street', closed: true, half: 8, surface: 'asphalt', style: 'none', flat: true,
    points: streets([[1090, 460], [1090, 180], [950, 180], [950, -240], [1230, -240], [1230, -380], [1510, -380], [1510, 40], [1370, 40], [1370, 320], [1650, 320], [1650, 600], [1230, 600], [1230, 460]], 17, 6) },
  { id: 'expressway', closed: true, half: 7, rail: 0.8, surface: 'asphalt', style: 'express', bridge: true, points: [
    [950, 19, 100], [950, 19, 320], [955, 20, 500], [1000, 21, 585], [1090, 22, 602], [1300, 22, 600], [1500, 21, 608], [1660, 20, 650], [1770, 19, 580], [1790, 19, 420], [1740, 20, 280], [1770, 21, 120], [1790, 21, -60],
    [1745, 20, -220], [1690, 19, -330], [1590, 19, -385], [1420, 20, -375], [1230, 20, -382], [1050, 19, -375], [970, 19, -320], [950, 19, -200]] },
  // Links join two roads; the nearest points on each are found automatically.
  { id: 'l-country', half: 6, surface: 'asphalt', style: 'pass', link: ['country', [-150, 220], 'ring', [-180, 640]], points: [[-150, 9, 300], [-120, 10, 430], [-170, 11, 540]] },
  { id: 'l-pass', half: 5.2, surface: 'asphalt', style: 'pass', link: ['ring', [-60, -745], 'pass', [-40, -790]], points: [] },
  { id: 'l-arctic', half: 6.5, surface: 'snowroad', style: 'snow', link: ['ring', [-660, -440], 'arctic', [-1000, -560]], points: [[-770, 30, -450], [-890, 30, -500]] },
  { id: 'l-dirt', half: 5, surface: 'dirt', style: 'dirt', link: ['ring', [-450, 640], 'dirt', [-540, 890]], points: [[-450, 16, 730], [-500, 17, 810]] },
  { id: 'l-city1', half: 7.5, surface: 'asphalt', style: 'highway', link: ['ring', [720, 20], 'street', [950, 40]], points: [[800, 7.5, 35], [880, 6.2, 40]] },
  { id: 'l-city2', half: 7.5, surface: 'asphalt', style: 'highway', link: ['ring', [640, 360], null, [950, 460]], points: [[730, 7.5, 430], [860, 6.2, 460]] },
  { id: 'l-express', half: 5.5, rail: 0.7, surface: 'asphalt', style: 'express', bridge: true, link: ['ring', [660, -300], 'expressway', [955, -250]], points: [[740, 12, -330], [840, 17, -315]] },
];

export const RACES = [
  { id: 'street', name: 'Tokyo Midnight', region: 'tokyo', road: 'street', laps: 2, hour: 22.5, weather: 'rain', reward: 9000, text: 'Tight neon streets on wet asphalt' },
  { id: 'express', name: 'Bayside Expressway', region: 'tokyo', road: 'expressway', laps: 2, hour: 19.2, weather: 'clear', reward: 9000, text: 'Flat-out laps above the city' },
  { id: 'downhill', name: 'Kagami Downhill', region: 'pass', road: 'pass', reverse: true, hour: 23.5, weather: 'fog', rivals: 1, drift: true, reward: 12000, text: 'One rival, five hairpins, drift all the way down' },
  { id: 'uphill', name: 'Kagami Uphill', region: 'pass', road: 'pass', hour: 17.6, weather: 'clear', rivals: 1, drift: true, reward: 10000, text: 'Climb to the summit at sunset' },
  { id: 'arctic', name: 'Polar Circuit', region: 'arctic', road: 'arctic', laps: 2, hour: 20.5, weather: 'clear', reward: 10000, text: 'Snow and ice under the aurora' },
  { id: 'dirt', name: 'Pinewood Rally', region: 'dirt', road: 'dirt', laps: 2, hour: 9, weather: 'clear', reward: 9000, text: 'Loose dirt and four big jumps' },
  { id: 'country', name: 'Meadowlands GP', region: 'country', road: 'country', laps: 3, hour: 15, weather: 'clear', reward: 8000, text: 'The original circuit' },
  { id: 'tour', name: 'Grand Tour', region: 'country', road: 'ring', laps: 1, hour: 6.2, weather: 'clear', reward: 15000, text: 'One lap of the whole region from sunrise' },
];
