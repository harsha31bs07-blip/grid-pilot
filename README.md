# Grid Pilot

**Play it: https://grid-pilot.pages.dev** (phone or computer, nothing to install)

![31 July 2012 twice: on the left what happened, 807 million people without power, on the right the same day in our simulation with the AI at the switch, 19 million](docs/opening.gif)

**On 31 July 2012 the lights went out across half of India, for the second day in a row. We rebuilt India's grid in the browser, so that you can break it yourself and see who keeps their lights on when an AI is at the switch.**

Tap the map, and power lines break there on a hot evening. On the left nobody helps. On the right the AI moves power to other plants and, if it must, cuts some homes by turns. Drag the line between the two sides: green is lit thanks to the AI, orange is dark because of it. All of it is a simulation and never touches a real grid.

![One accident near Lucknow on a hot evening, both sides at once. Green: lit thanks to the AI](docs/accident.jpg)

![A cyclone as strong as Fani on its way from Chennai to Delhi, with both sides of the grid under it](docs/cyclone.jpg)

## Try this first

1. **Break something.** The button starts with a heat wave, then Lucknow loses its lines ([direct link](https://grid-pilot.pages.dev/#lucknow)). A tap on the map of the start page does the same at any other place. We begin on a hot evening because the grid has the least room then, so there is the most for the AI to do. For an accident without the heat, or your own heat wave or cyclone, take a tool above the map. You can also stop a power plant. On a computer, "Copy link" at the end gives you a link that plays the same accident again, with the same numbers.
2. **Find your town.** Type its name. You see its streets, whether it has power on each side, and which power plant its strongest line leads back to.
3. **Play the blackouts of July 2012.** On 30 July the AI only gives advice, and in our simulation that is enough. On 31 July the same advice comes too late, because a phone call takes longer than the grid has left. So you hand it the switch.
4. **Take the AI's place.** It is 12:57 on 31 July 2012 and the line trips in three minutes. Pull the states down with your finger until the guard says yes, then compare yourself with the AI.
5. **Try to trick the guard.** Spoil an order and send it.

![Lucknow's strongest line leads back over 390 km to Anpara, a coal power plant](docs/town.jpg)

## Does the AI help?

| Million people without power at the worst moment | Without the AI | With the AI at the switch |
| --- | --- | --- |
| 31 July 2012 | 807 | 19 |
| 30 July 2012 | 436 | 26 |
| 300 random accidents, on average | 23.0 | 16.8 |
| 300 cyclones drawn at random, on average, beyond the storm's own damage | 39.7 | 22.9 |
| 50 real cyclones, on average, beyond the storm's own damage | 0.6 | 0.6 |

"Without the AI" in 2012 is what happened, from the official reports, counted with the people who live there now (WorldPop, 2020). The reports name no number of people; we count everybody in the regions that went dark, also in the few places that kept some power. Everything else is our simulation.

For 2012 it follows one rule. If, at the minute when the line from Bina tripped, the grid could lose any one of the lines we watch and no other goes over its limit, it holds. If not, everything goes dark as in the reports. We do not work out the collapse itself.

As an adviser on the phone the AI reaches the same 26 million on 30 July, but on 31 July it stays at **807**: the switch matters more than a cleverer plan.

It does not always help, and the page says so each time:

- **Random accidents:** better in 173 of 300, worse in 23, no real difference in 104. In its worst case 7.2 million more people were dark at the worst moment.
- **When the four largest power plants stop on a hot day:** worse, 58.4 against 48.1 million at the worst moment. Nothing in it is random, so it goes like that every time. You can play it, as "One where our AI loses".
- **Real cyclones:** the switch hardly matters. We sent 50 cyclones from 1999 to 2026 over the grid of May 2026, 200 runs. Poles and wires in towns fail, and no switch helps against that. In the worst of these runs the AI left 3.9 million more in the dark.
- **Drawn cyclones:** in 300 storms drawn at random, which stay as strong as Fani was at the coast, it was 39.7 million without against 22.9 million with the AI. Counted over all hours the AI did better in 249 of them and worse in 18; in the worst one 35.0 million more people were dark.

The side without the AI has only its automatic protection. People in a control room would do better.

## Who checks the AI?

Three programs that share no code:

- **The AI, in Rust** (`engine/`). It is a planner, not a chatbot. For July 2012 it looks for the smallest cut that keeps every line it watches inside its limit, also if any one of the others fails. On the grid of 2026, after an accident, that is not always possible; then it brings the lines back as far as ten minutes allow. It may not push a line it watches over its limit, or one that is already over it any further. The same readings always give the same answer. The engine has no outside packages: the power flow, the optimiser, the wind of a cyclone and the reader for the data are our own.
- **The guard, in Blood** (`guard/`). Blood is a new language for code that has to be right. The guard works out each order again and lets it out only if it keeps to these limits. Blood's model checker went through all 5,412 states and 119,064 moves and found no way around its five rules. Take one rule away and it finds one.
- **A second program, in Python** (`tools/check.py`). It built both days of 2012 again from the same prepared data, with other libraries, and found the same smallest cuts with a solver that other people wrote. Over both days and 1,167 moments of random accidents, always the start and the AI's first orders, the largest difference on any line was 0.000000006 MW.

The page (`src/`) is plain JavaScript with MapLibre and our own WebGL layers for the lights, the mountains and the cyclone. The mountains are real heights, drawn many times higher than they are. Blender lit them (`tools/relief.blend.py`). The land and the sea are NASA photos (`tools/earth.py`). A cyclone's place, size and strength come from the model. Its cloud is worked out live on the graphics chip (`src/sky.js`): it turns faster near the eye and the moon lights it. It is drawn to look real and is not a weather forecast. The runs you see are not recordings: the engine works them out in your browser while you watch.

## How close is it to the real grid?

- **What it is made of.** 1,293 substations, 3,170 lines, 106 transformers and 1,042 power plants from public data. For 2012 it is set back to what the reports describe.
- **Against real readings.** Without being told the readings, our grid agrees with them at 0.76 (30 July) and 0.68 (31 July), where 1 is perfect, on 16 connections each. In a first comparison it was 0.60 and 0.67; then we corrected two mistakes: lines that the report lists as out of service, and 400 kV lines at Bhinmal, which cannot have held it to the north that day, because it parted when two smaller lines tripped.
- **When things go wrong.** We played 31 July 6,000 more times. With three in ten places not obeying, the grid could still lose any one of the lines we watch in 990 of 1,000 runs. With every reading about 3% off, in 814; with 5%, in 711.
- **What it leaves out.** Voltage and frequency, which a real control room needs. Hospitals, dams, factories and trains that need power first. For 2012, the lines inside a region: we have readings for 23 big lines on 30 July and 21 on 31 July, nearly all between the regions, so only those are watched. One of the 21 had tripped before the last reading, and the first reading from Bina to Gwalior is our estimate. Many limits are not public, so we set them by the usual rule for long lines. In 2012 a 400 kV line may carry 691 MW, a figure from the report, and 900 MW for a short time, because protection took 923 MW for a fault; 210 MW at 220 kV is our estimate. That a cut by phone takes 30 minutes and lasts six hours is our assumption. After 12:57 on 31 July there are only readings of single lines, too few to check our result against.

## Why

India already wants this switch. After 2012 an automatic cut-off was installed for the lines from Gwalior to Agra that the AI watches here, and the rules tell every state to build a scheme that sheds load by itself. In 2015 the regulator found that most states had none that worked. In 2023 Delhi's was still not fully automatic. What is missing is something that knows how much, where and when, and that people can trust with it.

## Run it

```sh
npm install
npm run dev
```

The two WebAssembly files are in `public/`. To build them again: `sh tools/engine.sh` (Rust with `wasm32-unknown-unknown`, we used 1.100.0) and `sh tools/guard.sh` (Blood 0.0.28 and LLVM). Tests: `npm test` and `cargo test --release --manifest-path engine/Cargo.toml`.

Every result comes from a program that you can run: `cargo run --release --manifest-path engine/Cargo.toml --bin` with `results 1000`, `storms 4 300 4000 write` or `free 300 5000 write`; `node tools/scenes.mjs 100 30` for the four situations; `tools/check.py` for the second calculation.

## What was made when

hackmas started on 30 December 2026 at 18:00 IST. That afternoon, before the start, we made a prototype in JavaScript with other parts, and prepared data: the grid, the two days, the borders, which substation feeds which place, and the ways of real cyclones (`data/prepared/`, `public/storms.json`, and `land.json`, `places.json` and `lights.bin` in `public/map/`). This repository began after the start. The engine, the guard, the page and everything else were written after 18:00. The guard was written that evening inside the prototype's folder and moved here.

It was built by one student with Claude Code, and reviewed with Codex.

## Sources

- Enquiry committee, *Report on the grid disturbances on 30th July 2012 and 31st July 2012*; Central Electricity Regulatory Commission, orders of 2012 and order 5/SM/2014; Northern Regional Power Committee, agenda of 24 August 2023.
- Lines, substations, power plants: © OpenStreetMap contributors (ODbL). Power plants and demand: Central Electricity Authority.
- Lights, land and sea: NASA Black Marble and Blue Marble, from NASA's Global Imagery Browse Services. Streets and small places: OpenFreeMap, © OpenMapTiles, data from OpenStreetMap.
- Heights: Terrain Tiles by Mapzen, from SRTM and GMTED2010 (U.S. Geological Survey) and ETOPO1 (NOAA).
- Cyclones: IBTrACS v04r01, from the best tracks of the India Meteorological Department and others. Wind forecast: Open-Meteo (CC BY 4.0).
- People: WorldPop (CC BY 4.0). Towns: GeoNames (CC BY 4.0). Borders: DataMeet (CC BY 4.0). Neighbours: Natural Earth.
- Font: Anek Latin (OFL). The switch sounds were rendered with earshot from public-domain recordings; the hum of the grid and the wind are worked out in the browser.
