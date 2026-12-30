# Hand on the Switch

![31 July 2012 twice, as a simulation: on the left what happened, 807 million people without power, on the right the same day with the AI at the switch, 19 million](docs/opening.gif)

**In July 2012 the lights went out across north India, two days in a row. This plays both days again, with an AI in the control room. All of it is a simulation.**

On 30 July the AI only gives advice, half an hour before the blackout, and in our simulation the grid holds. On 31 July the same advice comes too late, because a phone call takes longer than the grid has left. Then you give the AI the switch, and it holds that day too: 19 million people without power by turns, instead of 807 million.

An AI should not get that switch without a check. So a second, separate program works out every order again, and only its yes lets an order out. You can try to trick it.

And you can take the AI's place. It is 12:57 on 31 July 2012, the line trips in three minutes: pull the states down with your finger until the guard says yes, then see how close you came to the AI.

| Million people without power at the worst moment | What happened | AI as adviser | AI at the switch |
| --- | --- | --- | --- |
| 30 July 2012 | 436 | 26 | 26 |
| 31 July 2012 | 807 | **807** | 19 |

People are counted as they live there today. "What happened" comes from the two official reports, the rest is our simulation.

## More to try

- **Touch the map.** Drag it, pinch it, tap a town: has it power, and which lines lead back to a power station? Slide the time. Pull the switch over to the AI, or back, at any moment.
- **Take the order with you** as a sheet for the control room, to print or as a table: how much, in which state, by when, and what the guard worked out for the fullest lines.
- **Draw your own storm.** Draw a line across India with your finger. A cyclone follows it over today's grid, towers fall, and overloaded lines fail one after another. Then take its path and bend it. On the other side the AI moves power between stations and cuts by turns, and the guard checks each order. Everything is worked out while the storm moves.
- **Real cyclones** on today's grid: Fani, Amphan, Yaas and Michaung.
- **India now.** The live wind forecast for the next three days, and what it can do to the lines.
- **Your town or state**, in every replay.
- **Sound**, if you turn it on: the hum of the grid, quieter on the side where lights go out. Both days, your turn, the switch and the real cyclones also work with a keyboard, and everything is calmer if your system asks for less motion.

## How it works

- **The grid.** 1,399 substations, 3,276 lines and 1,042 power stations from public data, set back to what stood in July 2012.
- **The engine, in Rust** (`engine/`). It has no outside packages: a JSON reader, the power flow, the wind of a cyclone, and our own optimiser. The optimiser is the AI: not a chatbot but a planner, which looks for the smallest cut that lets the grid lose any one of the lines between the regions, and finds the same answer every time. The AI reads the meters about half an hour before the blackout (02:00 and 12:30) and once more just before it (02:30 and 12:57), and never sees what comes later.
- **The guard, in Blood** (`guard/`). Blood is a new language for code that has to be right. The guard works out again what each order does to every line that the AI watches, and keeps five rules about who may do what. Blood's model checker went through all 5,412 states and 119,064 moves without finding a way around them. Take one rule away and it finds one.
- **The page** (`src/`) is plain JavaScript with our own small WebGL map, without a framework. Nothing is recorded: the Rust engine works out every picture in the browser while you watch.

## How good is it?

- **Against real readings.** Without being told the readings, our grid agrees with them at 0.76 (30 July) and 0.68 (31 July), where 1 is perfect, on 16 connections each. In a first comparison it was 0.60 and 0.67; then we corrected two mistakes, lines that the report lists as out of service and a station that was not built yet.
- **When things go wrong.** 6,000 more runs of 31 July: with three in ten places not obeying, the grid could still lose any one line in 990 of 1,000 runs. With every reading about 3% off, in 814; with 5%, in 711.
- **In storms.** In real cyclones the switch hardly matters: 50 cyclones from 1999 to 2026, 200 runs over today's grid, and beyond the storm's own damage 0.6 million people went dark at the worst moment on average, with and without the AI. In the worst of these runs the AI left 3.9 million more in the dark. In 300 storms drawn at random, which stay as strong as Fani was at the coast, it was 39.7 million without against 22.9 million with the AI. Counted over all hours the AI did better in 249 of them and worse in 18; in the worst one 35.0 million more people were dark. The side without the AI has only its automatic protection; people in a control room would do better.
- **What it leaves out.** Lines inside a region: only the 23 and 20 lines between the regions were read that day, so only those are watched and checked; in our grid one line inside a region is above our limit, with and without the cuts. Voltage and frequency, which a real control room needs. Hospitals, dams, factories and trains that need power first. Many real limits, which are not public; we set them by the usual rule for long lines. That a cut by phone takes 30 minutes and lasts six hours is our assumption. After 12:57 on 31 July no reading exists to check our result against.

Every number on the page "How good is it?" is written by two programs: `cargo run --release --manifest-path engine/Cargo.toml --bin results 1000` and `... --bin storms 4 300 4000 write`.

## Why

After 2012, an automatic cut-off was installed for the lines from Gwalior to Agra that the AI watches here. The rules tell every state to build a scheme that sheds load by itself. In 2015 the regulator found that most states had none that worked, and in 2023 Delhi's was still not fully automatic. The switch is wanted. What is missing is something that knows how much, where and when, and that people can trust with it.

## Run it

```sh
npm install
npm run dev
```

The two WebAssembly files are in `public/`. To build them again: `sh tools/engine.sh` (Rust with `wasm32-unknown-unknown`, we used 1.100.0) and `sh tools/guard.sh` (Blood 0.0.28 and LLVM). Tests: `npm test` and `cargo test --release --manifest-path engine/Cargo.toml`.

## What was made when

hackmas started on 30 December 2026 at 18:00 IST. That afternoon, before the start, we made a prototype in JavaScript with other parts, and prepared the data: the grid, the two days, the map, the borders and the ways of real cyclones (`data/prepared/`, `public/map/`, `public/storms.json`). This repository began after the start. The engine, the guard and the page were written after 18:00. The guard was written that evening inside the prototype's folder and moved here.

It was built with Claude Code by one student.

## Sources

- Enquiry committee, *Report on the grid disturbances on 30th July 2012 and 31st July 2012*; Central Electricity Regulatory Commission, orders of 2012 and order 5/SM/2014; Northern Regional Power Committee, agenda of 24 August 2023.
- Lines, substations, power stations: © OpenStreetMap contributors (ODbL). Power stations and demand: Central Electricity Authority.
- Cyclones: IBTrACS v04r01, from the best tracks of the India Meteorological Department and others. Wind forecast: Open-Meteo (CC BY 4.0).
- People: WorldPop (CC BY 4.0). Towns: GeoNames (CC BY 4.0). Borders: DataMeet (CC BY 4.0). Neighbours: Natural Earth.
- Font: Anek Latin (OFL). The switch sounds were rendered with earshot from public-domain recordings; the hum is worked out in the browser.
