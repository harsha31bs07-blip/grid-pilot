//! What the page can ask. Everything stays in here; the page gets short texts (JSON) and looks straight at the lists of numbers.
use crate::{json::Json, july::*};
use std::{cell::RefCell, fmt::Write};

struct World {
    india: Json,
    days: Vec<Day>,
    orders: Vec<[Option<Order>; 4]>,
    sides: [Vec<Sent>; 2],
    state: Vec<String>,
    served: Vec<f64>,
    full: Vec<f64>,
    facts: Vec<f64>,
    text: String,
}
thread_local!(static WORLD: RefCell<Option<World>> = const { RefCell::new(None) });
fn with<T>(f: impl FnOnce(&mut World) -> T) -> T {
    WORLD.with(|w| f(w.borrow_mut().as_mut().expect("load first")))
}

/// Room for a text of the page.
#[no_mangle]
pub extern "C" fn give(n: usize) -> *mut u8 {
    Box::leak(vec![0u8; n].into_boxed_slice()).as_mut_ptr()
}

/// Reads india.json and july.json. 0: all well, 1: not readable.
/// # Safety
/// Both places come from `give` with the same lengths, and are given back here.
#[no_mangle]
pub unsafe extern "C" fn load(a: *mut u8, an: usize, b: *mut u8, bn: usize) -> u32 {
    let take = |p, n| {
        String::from_utf8(Vec::from(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n)) }))
            .ok()
            .and_then(|s| Json::read(&s).ok())
    };
    let (Some(india), Some(july)) = (take(a, an), take(b, bn)) else { return 1 };
    let days: Result<Vec<Day>, String> = july.get("days").list().iter().map(|d| Day::new(&india, d)).collect();
    let Ok(days) = days else { return 1 };
    let widest = days.iter().map(|d| d.flow.m).max().unwrap_or(0);
    WORLD.with(|w| {
        *w.borrow_mut() = Some(World {
            orders: days.iter().map(|_| [None, None, None, None]).collect(),
            sides: [vec![], vec![]],
            state: india.get("buses").list().iter().map(|b| b.at(4).text().into()).collect(),
            served: vec![0.0; india.get("buses").list().len()],
            full: vec![0.0; widest],
            facts: vec![],
            text: String::new(),
            days,
            india,
        })
    });
    0
}

#[no_mangle]
pub extern "C" fn text_at() -> *const u8 {
    with(|w| w.text.as_ptr())
}
#[no_mangle]
pub extern "C" fn text_len() -> usize {
    with(|w| w.text.len())
}

/// The times of a day, its lines as pairs of places, and which of them are between the regions.
#[no_mangle]
pub extern "C" fn day(d: usize) {
    with(|w| {
        let (x, t) = (&w.days[d], &mut w.text);
        t.clear();
        write!(
            t,
            "{{\"date\":\"{}\",\"start\":{},\"hours\":{},\"first\":{},\"last\":{},\"trip\":{},\"north\":{},\"lines\":[",
            x.date, x.start, x.hours, x.first, x.last, x.trip, x.north
        )
        .unwrap();
        for i in 0..x.flow.m {
            write!(t, "{}{},{}", if i > 0 { "," } else { "" }, x.flow.a[i], x.flow.b[i]).unwrap();
        }
        write!(t, "],\"ties\":[").unwrap();
        for (i, k) in x.ties.iter().enumerate() {
            write!(
                t,
                "{}{{\"name\":\"{} {}\",\"line\":{},\"first\":{:.0},\"last\":{}}}",
                if i > 0 { "," } else { "" },
                k.name,
                k.circuit,
                k.line,
                k.first,
                k.last.map_or("null".into(), |v| format!("{v:.0}"))
            )
            .unwrap();
        }
        write!(t, "],\"limits\":[").unwrap();
        for (i, x) in x.limit.iter().enumerate() {
            write!(t, "{}{x:.0}", if i > 0 { "," } else { "" }).unwrap();
        }
        write!(t, "]}}").unwrap();
    })
}

/// The orders of a day that the page can look at and send.
const BEGIN: usize = 0; // the AI at the first reading
const MORE: usize = 1; // the AI at the last reading, on top of the first order
                       // 2, ALONE: the AI at the last reading, with nothing done before
const HAND: usize = 3; // put together by a human at the last reading

/// The AI looks at the readings and plans: 0 at the first reading, 1 at the last one on top of the first order, 2 at the last one from nothing. The text says what it wants.
#[no_mangle]
pub extern "C" fn plan(d: usize, k: usize) {
    with(|w| {
        let day = &w.days[d];
        let (when, done) = match k {
            BEGIN => (FIRST, day.none()),
            MORE => (LAST, w.orders[d][BEGIN].as_ref().expect("the first order comes first").cut.clone()),
            _ => (LAST, day.none()), // ALONE
        };
        let o = day.order(when, &day.read(when), &done, SPARE, &[]).expect("the plan has an answer");
        w.tell(d, k, when, &done, o);
    })
}

/// The states of the north and what they use, for the one who wants to try it by hand: [["Punjab", MW], ...]
#[no_mangle]
pub extern "C" fn states(d: usize) {
    with(|w| {
        let all =
            w.days[d].states(&w.state).iter().map(|(s, mw)| format!("[\"{s}\",{mw:.1}]")).collect::<Vec<_>>().join(",");
        w.text = format!("[{all}]");
    })
}
/// An order put together by a human at the last reading: [["Punjab", share from 0 to 0.2], ...]. 0: it cannot be read. The text is the same as for a plan of the AI.
/// # Safety
/// The place comes from `give` with the same length, and is given back here.
#[no_mangle]
pub unsafe extern "C" fn hand(d: usize, a: *mut u8, n: usize) -> u32 {
    let Some(j) = String::from_utf8(Vec::from(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(a, n)) }))
        .ok()
        .and_then(|s| Json::read(&s).ok())
    else {
        return 0;
    };
    let give: Vec<(&str, f64)> = j.list().iter().map(|s| (s.at(0).text(), s.at(1).num())).collect();
    if give.iter().any(|g| !g.1.is_finite()) {
        return 0;
    }
    with(|w| {
        let day = &w.days[d];
        let Some(o) = day.by_hand(LAST, &day.read(LAST), &w.state, &give) else { return 0 };
        let none = day.none();
        w.tell(d, HAND, LAST, &none, o);
        1
    })
}

impl World {
    /// Keeps an order and says what is in it.
    fn tell(&mut self, d: usize, k: usize, when: usize, done: &Cut, o: Order) {
        let day = &self.days[d];
        let read = day.read(when);
        let all = done.add(&o.cut);
        let (before, now) = (day.worst(when, &read, done), day.worst(when, &read, &all));
        let mut states: Vec<(&str, f64)> = vec![];
        for (h, x) in day.homes.iter().zip(&o.cut.homes) {
            let s = self.state[h.0].as_str();
            match states.iter_mut().find(|q| q.0 == s) {
                Some(q) => q.1 += x,
                None => states.push((s, *x)),
            }
        }
        states.sort_by(|a, b| b.1.total_cmp(&a.1));
        let agra = day.ties.iter().position(|t| t.name == "Gwalior-Agra").unwrap_or(0);
        let t = &mut self.text;
        t.clear();
        write!(t, "{{\"mw\":{},\"all\":{},\"share\":{},\"over\":{},\"before\":[{},{}],\"now\":[{},{}],\"agra\":{:.0},\"states\":[", o.cut.mw(), all.mw(), all.mw() / day.north, o.over, before.0, before.1, now.0, now.1, read[agra].unwrap_or(0.0)).unwrap();
        for (i, (s, x)) in states.iter().filter(|s| s.1 > 1.0).enumerate() {
            write!(t, "{}[\"{s}\",{x:.2}]", if i > 0 { "," } else { "" }).unwrap();
        }
        write!(t, "],\"lines\":[").unwrap();
        for (i, &x) in o.ties.iter().enumerate() {
            write!(t, "{}\"{} {}\"", if i > 0 { "," } else { "" }, day.ties[x].name, day.ties[x].circuit).unwrap();
        }
        write!(t, "],\"ties\":{:?},\"places\":[", o.ties).unwrap();
        for (i, (h, x)) in day.homes.iter().zip(&o.cut.homes).filter(|p| *p.1 > 1.0).enumerate() {
            write!(t, "{}[{},{x:.0}]", if i > 0 { "," } else { "" }, h.0).unwrap();
        }
        write!(t, "],\"homes\":{},\"total\":{},\"already\":{}}}", day.homes.len(), o.total, o.already).unwrap();
        self.orders[d][k] = Some(o);
    }
}

/// The numbers that the guard gets to check an order: 0 flow, 1 limit, 2 after, 3 effect, 4 loss, 5 order, 6 most. Look with facts_at.
#[no_mangle]
pub extern "C" fn facts(d: usize, k: usize, which: usize) -> usize {
    with(|w| {
        let o = w.orders[d][k].as_ref().expect("plan first");
        w.facts = match which {
            0 => o.flow.clone(),
            1 => o.limit.clone(),
            2 => o.after.clone(),
            3 => o.effect.clone(),
            4 => o.loss.clone(),
            5 => [o.cut.homes.clone(), o.cut.stations.clone()].concat(),
            _ => o.most.clone(),
        };
        w.facts.len()
    })
}
#[no_mangle]
pub extern "C" fn facts_at() -> *const f64 {
    with(|w| w.facts.as_ptr())
}

/// Forget what a side did (0: left, 1: right).
#[no_mangle]
pub extern "C" fn clear(side: usize) {
    with(|w| w.sides[side].clear())
}
/// Order k is carried out on a side from this minute on, and takes so many minutes until it is done.
#[no_mangle]
pub extern "C" fn send(side: usize, k: usize, minute: f64, takes: f64) {
    with(|w| w.sides[side].push((minute, takes, k, 1.0)))
}
/// Everything on a side that is still under way at this minute is done at once. An order that is half done becomes two: what is done, as slowly as it was, and the rest.
#[no_mangle]
pub extern "C" fn hurry(side: usize, minute: f64) {
    with(|w| {
        let all = std::mem::take(&mut w.sides[side]);
        for (start, takes, k, part) in all {
            if start + takes <= minute {
                w.sides[side].push((start, takes, k, part));
                continue;
            }
            let done = ((minute - start) / takes).max(0.0);
            if done > 0.0 {
                w.sides[side].push((start, minute - start, k, part * done));
            }
            w.sides[side].push((minute.max(start), 0.0, k, part * (1.0 - done)));
        }
    })
}

type Sent = (f64, f64, usize, f64); // the minute, how long it takes, which order, which part of it
fn cuts(orders: &[Option<Order>; 4], side: &[Sent]) -> Vec<(f64, f64, Cut)> {
    side.iter().filter_map(|s| orders[s.2].as_ref().map(|o| (s.0, s.1, o.cut.part(s.3)))).collect()
}
fn refs(all: &[(f64, f64, Cut)]) -> Vec<(f64, f64, &Cut)> {
    all.iter().map(|s| (s.0, s.1, &s.2)).collect()
}
/// Could the grid of this side lose a line at the moment of the trip?
#[no_mangle]
pub extern "C" fn holds(d: usize, side: usize) -> u32 {
    with(|w| w.days[d].holds(&refs(&cuts(&w.orders[d], &w.sides[side]))) as u32)
}
/// That moment, looked at afterwards with the last readings: how full the fullest line is (of its normal limit; after a loss, of what it stands for a short time),
/// and what the line from Bina carried and would carry on this side.
#[no_mangle]
pub extern "C" fn seen(d: usize, side: usize) {
    with(|w| {
        let day = &w.days[d];
        let c = day.sent(&refs(&cuts(&w.orders[d], &w.sides[side])));
        let (x, t) =
            (day.worst(LAST, &day.read(LAST), &c), day.ties.iter().position(|t| t.name == "Bina-Gwalior").unwrap_or(0));
        let bina = day.ties[t].last.unwrap_or(0.0);
        w.text.clear();
        write!(
            w.text,
            "{{\"normal\":{},\"after\":{},\"bina\":[{:.0},{:.0}]}}",
            x.0,
            x.1,
            bina,
            bina + day.change(LAST, t, &c)
        )
        .unwrap();
    })
}
/// The grid of one side at a minute: how many people have no power. served (per place) and full (per line) show the rest.
#[no_mangle]
pub extern "C" fn moment(d: usize, side: usize, minute: f64) -> f64 {
    with(|w| {
        let c = cuts(&w.orders[d], &w.sides[side]);
        let m = w.days[d].flow.m;
        w.days[d].moment(&refs(&c), minute, &mut w.served, &mut w.full[..m])
    })
}
#[no_mangle]
pub extern "C" fn served_at() -> *const f64 {
    with(|w| w.served.as_ptr())
}
#[no_mangle]
pub extern "C" fn full_at() -> *const f64 {
    with(|w| w.full.as_ptr())
}
#[no_mangle]
pub extern "C" fn generation_at(d: usize) -> *const f64 {
    with(|w| w.days[d].generation.as_ptr())
}

// ---- a storm over today's grid
use crate::{
    free::{quiet, Trouble},
    storm::Storm,
    today::{self, Damage, Grid, World as Side},
};
struct Live {
    grid: Grid,
    trouble: Trouble,
    damage: Option<Damage>,
    sides: Vec<Side>,
    order: Option<today::Order>,
    text: String,
    served: Vec<f64>,
    full: Vec<f64>,
    facts: Vec<f64>,
}
thread_local!(static LIVE: RefCell<Option<Live>> = const { RefCell::new(None) });
fn live<T>(f: impl FnOnce(&mut Live, &mut Damage) -> T) -> T {
    LIVE.with(|l| {
        let mut l = l.borrow_mut();
        let l = l.as_mut().expect("a storm first");
        let mut d = l.damage.take().expect("a storm first");
        let r = f(l, &mut d);
        l.damage = Some(d);
        r
    })
}

/// A new storm: {"line":[[lon,lat],...]} drawn by hand, or {"points":[[lon,lat,wind,ring],...]} one per hour. Returns the number of steps, 0 if it cannot be read.
/// # Safety
/// The place comes from `give` with the same length, and is given back here.
#[no_mangle]
pub unsafe extern "C" fn storm(a: *mut u8, n: usize, seed: u32) -> usize {
    let Some(j) = String::from_utf8(Vec::from(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(a, n)) }))
        .ok()
        .and_then(|s| Json::read(&s).ok())
    else {
        return 0;
    };
    let line: Vec<(f64, f64)> = j.get("line").list().iter().map(|p| (p.at(0).num(), p.at(1).num())).collect();
    let points: Vec<[f64; 4]> =
        j.get("points").list().iter().map(|p| [p.at(0).num(), p.at(1).num(), p.at(2).num(), p.at(3).num()]).collect();
    if line.is_empty() == points.is_empty()
        || line.len() + points.len() < 2
        || line.iter().any(|&(x, y)| !place(x, y))
        || points.iter().any(|&[x, y, wind, ring]| {
            !place(x, y) || !wind.is_finite() || wind < 0.0 || !ring.is_finite() || ring < 0.0
        })
    {
        return 0;
    }
    let way = if points.is_empty() {
        Storm::drawn(&line, crate::storm::WIND, crate::storm::SPEED, 48)
    } else {
        Storm::new(&points)
    };
    fresh(|g| Damage::new(g, way, seed as u64, 6))
}
/// The whole grid again, with nothing broken, and the damage that will come. Returns the number of steps.
fn fresh(damage: impl FnOnce(&Grid) -> Damage) -> usize {
    let grid = with(|w| Grid::new(&w.india));
    let d = damage(&grid);
    let steps = d.steps;
    LIVE.with(|l| {
        *l.borrow_mut() = Some(Live {
            served: vec![1.0; grid.n],
            full: vec![0.0; grid.limit.len()],
            sides: vec![Side::new(&grid), Side::new(&grid)],
            trouble: Trouble::new(&grid),
            grid,
            damage: Some(d),
            order: None,
            text: String::new(),
            facts: vec![],
        })
    });
    steps
}
/// Free play: today's grid in quiet air, for as long as somebody plays.
#[no_mangle]
pub extern "C" fn free_play(seed: u32) {
    fresh(|g| quiet(g, seed as u64));
}

fn place(lon: f64, lat: f64) -> bool {
    lon.abs() <= 180.0 && lat.abs() <= 90.0
}

fn index(x: &Json, count: usize) -> bool {
    let k = x.num();
    k >= 0.0 && k < count as f64 && k.fract() == 0.0
}

/// Something breaks: {"lines":[..],"hours":h}, {"station":k,"hours":h}, {"heat":[lon,lat,km,share]} or {"storm":[[lon,lat],..]}. 1: done, 0: not readable.
/// # Safety
/// The place comes from `give` with the same length, and is given back here.
#[no_mangle]
pub unsafe extern "C" fn trouble(a: *mut u8, n: usize) -> u32 {
    let Some(j) = String::from_utf8(Vec::from(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(a, n)) }))
        .ok()
        .and_then(|s| Json::read(&s).ok())
    else {
        return 0;
    };
    let hours = j.get("hours").num();
    let lines = j.get("lines").list();
    let station = j.get("station");
    if j.map().iter().filter(|(k, _)| matches!(k.as_str(), "lines" | "station" | "heat" | "storm")).count() != 1 {
        return 0;
    }
    let line: Vec<(f64, f64)> = j.get("storm").list().iter().map(|p| (p.at(0).num(), p.at(1).num())).collect();
    live(|l, d| {
        let Live { grid, sides, trouble, .. } = l;
        let step = sides[0].step;
        let heat = j.get("heat").list();
        let duration = hours > 0.0 && hours * 60.0 / today::STEP <= (usize::MAX - step) as f64;
        if duration && !lines.is_empty() && lines.iter().all(|x| index(x, d.trip.len())) {
            let lines: Vec<usize> = lines.iter().map(Json::int).collect();
            trouble.lines(d, step, &lines, hours);
        } else if heat.len() == 4
            && place(heat[0].num(), heat[1].num())
            && heat[2..].iter().all(|x| x.num().is_finite() && x.num() >= 0.0)
        {
            trouble.heat(grid, (heat[0].num(), heat[1].num()), heat[2].num(), heat[3].num());
        } else if line.len() > 1 && line.iter().all(|&(x, y)| place(x, y)) {
            trouble.storm(d, step, &line);
        } else if duration && index(station, grid.stations.len()) {
            trouble.station(grid, sides, step, station.int(), hours);
        } else {
            return 0;
        }
        1
    })
}
/// Before both sides move on by ten minutes: the heat grows, repaired stations may start again.
#[no_mangle]
pub extern "C" fn trouble_tick() {
    live(|l, d| {
        d.forget_before(l.sides[0].step.min(l.sides[1].step));
        l.trouble.tick(&mut l.grid, l.sides[0].step)
    })
}
/// The lines of today's grid as pairs of places. Works before any storm.
#[no_mangle]
pub extern "C" fn today() {
    with(|w| {
        w.text.clear();
        w.text.push('[');
        for (i, l) in w.india.get("lines").list().iter().enumerate() {
            write!(w.text, "{}{},{}", if i > 0 { "," } else { "" }, l.at(0).int(), l.at(1).int()).unwrap();
        }
        w.text.push(']');
    })
}
/// Ten more minutes on one side. 1: the AI wants to give an order, see storm_text and storm_facts. After that storm_close ends the step.
#[no_mangle]
pub extern "C" fn storm_open(side: usize, ai: u32) -> u32 {
    live(|l, d| {
        let Live { grid, sides, order, text, .. } = l;
        let s = &mut sides[side];
        s.open(grid, d);
        *order = if ai == 1 { s.order(grid) } else { None };
        text.clear();
        let Some(o) = order else { return 0 };
        let worst = (0..s.f.len())
            .max_by(|&a, &b| (s.f[a].abs() / grid.limit[a]).total_cmp(&(s.f[b].abs() / grid.limit[b])))
            .unwrap_or(0);
        let moved: f64 = o.turn.iter().map(|t| t.1.max(0.0)).sum();
        write!(text, "{{\"homes\":{},\"up\":{},\"total\":{},\"already\":{},\"cut\":{:.1},\"moved\":{:.1},\"line\":{worst},\"full\":{:.3},\"watch\":{}", o.homes.len(), o.up, o.total, o.already, o.cut.iter().sum::<f64>(), moved, s.f[worst].abs() / grid.limit[worst], o.watch.len()).unwrap();
        // what moves most, for the page to tell and to draw
        let mut most: Vec<(usize, f64)> = o.turn.clone();
        most.sort_by(|a, b| b.1.abs().total_cmp(&a.1.abs()));
        let mut homes: Vec<(usize, f64)> = o.homes.iter().copied().zip(o.cut.iter().copied()).collect();
        homes.sort_by(|a, b| b.1.total_cmp(&a.1));
        for (name, list) in [("turn", &most), ("gives", &homes)] {
            write!(text, ",\"{name}\":[").unwrap();
            for (i, (k, mw)) in list.iter().filter(|x| x.1.abs() >= 1.0).take(24).enumerate() {
                write!(text, "{}[{k},{mw:.1}]", if i > 0 { "," } else { "" }).unwrap();
            }
            text.push(']');
        }
        text.push('}');
        1
    })
}
#[no_mangle]
pub extern "C" fn storm_close(side: usize, yes: u32) {
    live(|l, d| {
        let o = l.order.take();
        if let (1, Some(o)) = (yes, &o) {
            l.sides[side].obey(o);
        }
        l.sides[side].close(&mut l.grid, d, yes == 1);
    })
}
#[no_mangle]
pub extern "C" fn storm_text() -> *const u8 {
    live(|l, _| l.text.as_ptr())
}
#[no_mangle]
pub extern "C" fn storm_text_len() -> usize {
    live(|l, _| l.text.len())
}
/// The same list numbers as in `facts`. After a loss nothing is promised here: the limits after a loss are open, and no loss is passed on.
#[no_mangle]
pub extern "C" fn storm_facts(which: usize) -> usize {
    live(|l, _| {
        let o = l.order.as_ref().expect("no order waits");
        let n = o.flow.len();
        l.facts = match which {
            0 => o.flow.clone(),
            1 => o.limit.clone(),
            2 => vec![1e9; n],
            3 => o.effect.clone(),
            4 => vec![0.0; n * n],
            5 => o.order.clone(),
            _ => o.most.clone(),
        };
        l.facts.len()
    })
}
#[no_mangle]
pub extern "C" fn storm_facts_at() -> *const f64 {
    live(|l, _| l.facts.as_ptr())
}
/// One side as it is now: people without power (0 in all, 1 cut off by the storm itself, 2 by turns on purpose), and the lists storm_served and storm_full.
#[no_mangle]
pub extern "C" fn storm_people(side: usize, which: usize) -> f64 {
    live(|l, d| {
        let s = &l.sides[side];
        for i in 0..l.grid.n {
            l.served[i] = s.served[i] * (1.0 - d.lost(s.step, i));
        }
        for i in 0..l.full.len() {
            l.full[i] = if s.on[i] { s.f[i] / l.grid.limit[i] } else { LOST };
        }
        let p = s.people(&l.grid, d);
        [p.0, p.1, p.2][which]
    })
}
#[no_mangle]
pub extern "C" fn storm_served() -> *const f64 {
    live(|l, _| l.served.as_ptr())
}
#[no_mangle]
pub extern "C" fn storm_full() -> *const f64 {
    live(|l, _| l.full.as_ptr())
}
#[no_mangle]
pub extern "C" fn storm_generation(side: usize) -> *const f64 {
    live(|l, _| l.sides[side].now.as_ptr())
}
/// The eye at a minute: 0 longitude, 1 latitude, 2 wind in m/s, 3 km from the eye to the strongest wind. 4: how far gusts of 20 m/s reach, km.
#[no_mangle]
pub extern "C" fn storm_eye(minute: f64, which: usize) -> f64 {
    live(|_, d| {
        let e = d.storm.at(minute);
        [e.lon, e.lat, e.wind, e.ring, e.reach(20.0)][which]
    })
}

/// The wind that is forecast now: places with their gusts per hour, [[lon, lat, [m/s, ...]], ...]. Leaves in storm_text what it can do to today's grid:
/// how many lines we expect to trip and to lose a tower, how many feel damaging wind at all, and how many of those could not be lost without another line going over its limit.
/// # Safety
/// The place comes from `give` with the same length, and is given back here.
#[no_mangle]
pub unsafe extern "C" fn wind_now(a: *mut u8, n: usize) -> u32 {
    let Some(j) = String::from_utf8(Vec::from(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(a, n)) }))
        .ok()
        .and_then(|s| Json::read(&s).ok())
    else {
        return 0;
    };
    let spots: Vec<(f64, f64, Vec<f64>)> = j
        .list()
        .iter()
        .map(|p| (p.at(0).num(), p.at(1).num(), p.at(2).list().iter().map(|x| x.num()).collect()))
        .collect();
    if spots.len() < 4
        || spots.iter().any(|(x, y, gusts)| {
            !place(*x, *y)
                || gusts.is_empty()
                || gusts.len() != spots[0].2.len()
                || gusts.iter().any(|g| !g.is_finite() || *g < 0.0)
        })
    {
        return 0;
    }
    let mut grid = with(|w| Grid::new(&w.india));
    let r = today::outlook(&mut grid, &spots);
    with(|w| {
        w.text.clear();
        write!(
            w.text,
            "{{\"trips\":{:.3},\"falls\":{:.4},\"windy\":{},\"tight\":{},\"lines\":{}}}",
            r.trips,
            r.falls,
            r.windy,
            r.tight,
            grid.limit.len()
        )
        .unwrap();
    });
    1
}
