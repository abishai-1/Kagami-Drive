# Kagami Drive

A 3D arcade racing game for the browser, built with Three.js. One open map holds every region and race.

## Play

```
npm install
npm run dev      # then open the address it prints
npm run build    # finished game in dist/
npm test         # simulates the map, all races and drifting, without graphics
```

| Action | Keys | Gamepad |
|---|---|---|
| Drive | Arrows or WASD | Triggers, left stick |
| Drift | Hold Space while turning | A or RB |
| Boost | X or E | X or B |
| Map and fast travel | Tab | |
| Camera, photo mode | C, F | |
| Reset, skip 2 hours, mute, pause | R, T, M, P | |

- **Free roam:** traffic, changing weather, a 12-minute day, race markers, speed cameras, 24 hidden lanterns, drift pay.
- **Races:** Tokyo Midnight, Bayside Expressway, Kagami Downhill, Kagami Uphill, Polar Circuit, Pinewood Rally, Meadowlands GP, Grand Tour.
- **Garage:** 13 cars. Three are free; prize money buys the rest. Progress is saved in the browser.

## Code

| Path | Contents |
|---|---|
| `src/world/layout.js` | The map: roads, regions, race definitions |
| `src/sim/car.js` | Car physics. Edit `TUNING` to change how every car feels |
| `src/sim/cars.js` | Car list, prices and stats |
| `src/sim/race.js` | Rivals, race rules, drift scoring, traffic |
| `src/render/` | Terrain, roads, plants, city, sky, effects, post-processing |
| `src/game/`, `src/main.js` | Free roam, menus, HUD, main loop |
| `tools/` | Scripts that download textures and convert models with Blender |

## Model and texture credits

The licences matter if you publish the game.

**Non-commercial only (these cars cannot be in a game you sell):** RX-7, 911 Turbo S (964) by Ddiaz Design; 911 Carrera RS, BMW M1 by OUTPISTON; 911 GT3 by Outlaw Games; Caliburn by vecarz; RB16b by MattsActuallyUsefulModels.

**CC BY (credit required):** 911 S/T by Ddiaz Design; 911 Turbo (930) by Lionsharp Studios; V600 by ChoochooLi; M8 GTE by vecarz; Iron Howl by dark_igorek; truck by ROY; van by Daniel Zhabotinsky.

**Unknown licence:** Nissan Skyline R32. Find its source before publishing.

**Others:** buildings by Max Hay; textures, rocks, plants and lamp from Poly Haven (CC0); trees generated with ez-tree (MIT). Real car names and badges are trademarks and may need permission.
