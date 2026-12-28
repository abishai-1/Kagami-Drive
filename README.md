# Kagami Drive

A 3D arcade racing game for the browser, built with Three.js. One 8 x 8 km island holds every region and race, alone or with a friend online.

## Play

```
npm install
npm run dev      # then open the address it prints
npm run build    # finished game in dist/
npm start        # serves dist/ and online play on port 8080, or the port in PORT
npm test         # simulates the map, all races, drifting and online play, without graphics
```

| Action | Keys | Gamepad |
|---|---|---|
| Drive | Arrows or WASD | Triggers, left stick |
| Drift | Hold Space while turning | A or RB |
| Boost | X or E | X or B |
| Map and fast travel | M or Tab | |
| Camera, photo mode | C, F | |
| Reset, skip 2 hours, sound on/off, pause | R, T, V, P | |

- **Free roam:** traffic, changing weather, a 12-minute day, race markers, speed cameras, 40 hidden lanterns, drift pay.
- **Races:** Tokyo Midnight, Bayside Expressway, Kagami Downhill, Kagami Uphill, Polar Circuit, Pinewood Rally, Meadowlands GP, Grand Tour, Sunset Coast, Windmill Ridge, Hayate Drag.
- **Garage:** 13 cars. Three are free; prize money buys the rest. Progress is saved in the browser.

## Play online

Choose **Play online**, create a room and send the link or five-letter code. Both players share traffic, weather and time, can travel to each other on the map, and can race with or without computer rivals. If one leaves mid-race, the other's race carries on.

Friends elsewhere need an address they can reach, so the game has to run on a host that supports Node 20+ and WebSockets. Build command: `npm install && npm run build`. Start command: `npm start`. Use one instance only: rooms are kept in memory.

To try it alone: create a room, then run `node test/bot.js CODE` for a computer-driven second player.

## Code

| Path | Contents |
|---|---|
| `src/world/layout.js` | The map: roads, regions, race definitions |
| `src/sim/car.js` | Car physics. Edit `TUNING` to change how every car feels |
| `src/sim/cars.js` | Car list, prices and stats |
| `src/sim/race.js` | Rivals, race rules, drift scoring, traffic |
| `src/render/` | Terrain, roads, plants, city, sky, effects, post-processing |
| `src/game/`, `src/main.js` | Free roam, menus, HUD, main loop |
| `server/` | Web server and two-player rooms |
| `src/net/online.js`, `src/sim/remote.js` | Connection and shared clock; smoothing the friend's car |
| `tools/` | Scripts that download textures and convert models with Blender |

## Model and texture credits

The licences matter if you publish the game.

**Non-commercial only (these cars cannot be in a game you sell):** RX-7, 911 Turbo S (964) by Ddiaz Design; 911 Carrera RS, BMW M1 by OUTPISTON; 911 GT3 by Outlaw Games; Caliburn by vecarz; RB16b by MattsActuallyUsefulModels.

**CC BY (credit required):** 911 S/T by Ddiaz Design; 911 Turbo (930) by Lionsharp Studios; V600 by ChoochooLi; M8 GTE by vecarz; Iron Howl by dark_igorek; truck by ROY; van by Daniel Zhabotinsky.

**Unknown licence:** Nissan Skyline R32. Find its source before publishing.

**Others:** buildings by Max Hay; textures, rocks, plants and lamp from Poly Haven (CC0); trees generated with ez-tree (MIT). Real car names and badges are trademarks and may need permission.
