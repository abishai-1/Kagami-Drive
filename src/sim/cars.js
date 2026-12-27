// The garage. top = km/h; accel, grip, drift and offroad are multipliers around 1. paint = material name(s) to recolour.
export const CARS = [
  { id: 'rx7', name: 'Mazda RX-7 Spirit R', price: 0, top: 262, accel: 1.0, grip: 1.0, drift: 1.2, offroad: 0.9, paint: 'CarPaint' },
  { id: 'r32', name: 'Nissan Skyline R32', price: 0, top: 255, accel: 1.02, grip: 1.04, drift: 1.1, offroad: 1.0, paint: '^paint' },
  { id: 'ironhowl', name: 'Iron Howl V8', price: 0, top: 225, accel: 1.08, grip: 0.92, drift: 1.1, offroad: 1.35, paint: null },
  { id: 'rs72', name: 'Porsche 911 Carrera RS', price: 12000, top: 238, accel: 0.96, grip: 1.0, drift: 1.12, offroad: 1.12, paint: null },
  { id: 'm1', name: 'BMW M1 AHG', price: 18000, top: 262, accel: 1.0, grip: 1.06, drift: 0.98, offroad: 0.9, paint: null },
  { id: 'p930', name: 'Porsche 911 Turbo (930)', price: 20000, top: 260, accel: 1.06, grip: 0.98, drift: 1.15, offroad: 0.95, paint: '^(paint|coat)' },
  { id: 'p964', name: 'Porsche 911 Turbo S (964)', price: 28000, top: 282, accel: 1.1, grip: 1.04, drift: 1.05, offroad: 0.95, paint: null },
  { id: 'v600', name: 'Aston Martin V600', price: 35000, top: 300, accel: 1.12, grip: 1.0, drift: 1.0, offroad: 0.9, paint: null },
  { id: 'st', name: 'Porsche 911 S/T', price: 45000, top: 300, accel: 1.18, grip: 1.12, drift: 1.0, offroad: 0.9, paint: null },
  { id: 'gt3', name: 'Porsche 911 GT3', price: 50000, top: 318, accel: 1.2, grip: 1.16, drift: 0.96, offroad: 0.85, paint: 'Paint_' },
  { id: 'm8', name: 'BMW M8 GTE', price: 70000, top: 315, accel: 1.22, grip: 1.24, drift: 0.85, offroad: 0.75, paint: null },
  { id: 'caliburn', name: 'Rayfield Caliburn', price: 90000, top: 345, accel: 1.32, grip: 1.16, drift: 0.95, offroad: 0.85, paint: null },
  { id: 'rb16b', name: 'Red Bull RB16b', price: 150000, top: 350, accel: 1.45, grip: 1.4, drift: 0.7, offroad: 0.5, paint: null },
];
export const carById = (id) => CARS.find((c) => c.id === id) ?? CARS[0];
