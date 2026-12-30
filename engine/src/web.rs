//! What the page can ask. Everything stays in here; the page gets short texts (JSON) and looks straight at the lists of numbers.
use crate::{json::Json, july::*};
use std::{cell::RefCell, fmt::Write};

struct World { days: Vec<Day>, orders: Vec<[Option<Order>; 2]>, sides: [Vec<(f64, f64, usize)>; 2], state: Vec<String>, served: Vec<f64>, full: Vec<f64>, facts: Vec<f64>, text: String }
thread_local!(static WORLD: RefCell<Option<World>> = const { RefCell::new(None) });
fn with<T>(f: impl FnOnce(&mut World) -> T) -> T { WORLD.with(|w| f(w.borrow_mut().as_mut().expect("load first"))) }

/// Room for a text of the page.
#[no_mangle]
pub extern "C" fn give(n: usize) -> *mut u8 { Box::leak(vec![0u8; n].into_boxed_slice()).as_mut_ptr() }

/// Reads india.json and july.json. 0: all well, 1: not readable.
/// # Safety
/// Both places come from `give` with the same lengths, and are given back here.
#[no_mangle]
pub unsafe extern "C" fn load(a: *mut u8, an: usize, b: *mut u8, bn: usize) -> u32 {
    let take = |p, n| String::from_utf8(Vec::from(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, n)) })).ok().and_then(|s| Json::read(&s).ok());
    let (Some(india), Some(july)) = (take(a, an), take(b, bn)) else { return 1 };
    let days: Result<Vec<Day>, String> = july.get("days").list().iter().map(|d| Day::new(&india, d)).collect();
    let Ok(days) = days else { return 1 };
    let widest = days.iter().map(|d| d.flow.m).max().unwrap_or(0);
    WORLD.with(|w| *w.borrow_mut() = Some(World {
        orders: days.iter().map(|_| [None, None]).collect(), sides: [vec![], vec![]], state: india.get("buses").list().iter().map(|b| b.at(4).text().into()).collect(),
        served: vec![0.0; india.get("buses").list().len()], full: vec![0.0; widest], facts: vec![], text: String::new(), days,
    }));
    0
}

#[no_mangle]
pub extern "C" fn text_at() -> *const u8 { with(|w| w.text.as_ptr()) }
#[no_mangle]
pub extern "C" fn text_len() -> usize { with(|w| w.text.len()) }

/// The times of a day, its lines as pairs of places, and which of them are between the regions.
#[no_mangle]
pub extern "C" fn day(d: usize) { with(|w| {
    let (x, t) = (&w.days[d], &mut w.text);
    t.clear();
    write!(t, "{{\"date\":\"{}\",\"start\":{},\"hours\":{},\"first\":{},\"last\":{},\"trip\":{},\"north\":{},\"lines\":[", x.date, x.start, x.hours, x.first, x.last, x.trip, x.north).unwrap();
    for i in 0..x.flow.m { write!(t, "{}{},{}", if i > 0 { "," } else { "" }, x.flow.a[i], x.flow.b[i]).unwrap(); }
    write!(t, "],\"ties\":[").unwrap();
    for (i, k) in x.ties.iter().enumerate() { write!(t, "{}{{\"name\":\"{} {}\",\"line\":{},\"first\":{:.0},\"last\":{}}}", if i > 0 { "," } else { "" }, k.name, k.circuit, k.line, k.first, k.last.map_or("null".into(), |v| format!("{v:.0}"))).unwrap(); }
    write!(t, "]}}").unwrap();
}) }

/// The AI looks at the readings and plans. k = 0: at the first reading; k = 1: at the last one, on top of the first order. The text says what it wants.
#[no_mangle]
pub extern "C" fn plan(d: usize, k: usize) { with(|w| {
    let day = &w.days[d];
    let done = if k == 1 { w.orders[d][0].as_ref().expect("the first order comes first").cut.clone() } else { day.none() };
    let read = if k == 1 { day.last() } else { day.first() };
    let before = day.worst(&read, &done);
    let o = day.order(&read, &done, SPARE, &[]).expect("the plan has an answer");
    let all = done.add(&o.cut);
    let (now, later) = (day.worst(&read, &all), day.worst(&day.last(), &all));
    let mut states: Vec<(&str, f64)> = vec![];
    for (h, x) in day.homes.iter().zip(&o.cut.homes) { let s = w.state[h.0].as_str(); match states.iter_mut().find(|q| q.0 == s) { Some(q) => q.1 += x, None => states.push((s, *x)) } }
    states.sort_by(|a, b| b.1.total_cmp(&a.1));
    let line = |name: &str| day.ties.iter().position(|t| t.name == name).unwrap_or(0);
    let (agra, bina) = (line("Gwalior-Agra"), line("Bina-Gwalior"));
    w.text.clear();
    write!(w.text, "{{\"mw\":{},\"all\":{},\"share\":{},\"over\":{},\"before\":{},\"now\":{},\"later\":{},\"agra\":{:.0},\"bina\":[{:.0},{:.0}],\"states\":[", o.cut.mw(), all.mw(), all.mw() / day.north, o.over, before.1, now.1, later.1, read[agra].unwrap_or(0.0), day.ties[bina].last.unwrap_or(0.0), day.later(bina, &all).unwrap_or(0.0)).unwrap();
    for (i, (s, x)) in states.iter().filter(|s| s.1 > 1.0).enumerate() { write!(w.text, "{}[\"{s}\",{x:.0}]", if i > 0 { "," } else { "" }).unwrap(); }
    write!(w.text, "],\"lines\":[").unwrap();
    for (i, &t) in o.ties.iter().enumerate() { write!(w.text, "{}\"{} {}\"", if i > 0 { "," } else { "" }, day.ties[t].name, day.ties[t].circuit).unwrap(); }
    write!(w.text, "],\"homes\":{},\"total\":{},\"already\":{}}}", day.homes.len(), o.total, o.already).unwrap();
    w.orders[d][k] = Some(o);
}) }

/// The numbers that the guard gets to check an order: 0 flow, 1 limit, 2 after, 3 effect, 4 loss, 5 order, 6 most. Look with facts_at.
#[no_mangle]
pub extern "C" fn facts(d: usize, k: usize, which: usize) -> usize { with(|w| {
    let o = w.orders[d][k].as_ref().expect("plan first");
    w.facts = match which { 0 => o.flow.clone(), 1 => o.limit.clone(), 2 => o.after.clone(), 3 => o.effect.clone(), 4 => o.loss.clone(), 5 => [o.cut.homes.clone(), o.cut.stations.clone()].concat(), _ => o.most.clone() };
    w.facts.len()
}) }
#[no_mangle]
pub extern "C" fn facts_at() -> *const f64 { with(|w| w.facts.as_ptr()) }

/// Forget what a side did (0: left, 1: right).
#[no_mangle]
pub extern "C" fn clear(side: usize) { with(|w| w.sides[side].clear()) }
/// Order k is carried out on a side from this minute on, and takes so many minutes until it is done.
#[no_mangle]
pub extern "C" fn send(side: usize, k: usize, minute: f64, takes: f64) { with(|w| w.sides[side].push((minute, takes, k))) }

fn cuts<'a>(orders: &'a [Option<Order>; 2], side: &[(f64, f64, usize)]) -> Vec<(f64, f64, &'a Cut)> { side.iter().filter_map(|s| orders[s.2].as_ref().map(|o| (s.0, s.1, &o.cut))).collect() }
/// Could the grid of this side lose a line at the moment of the trip?
#[no_mangle]
pub extern "C" fn holds(d: usize, side: usize) -> u32 { with(|w| w.days[d].holds(&cuts(&w.orders[d], &w.sides[side])) as u32) }
/// The grid of one side at a minute: how many people have no power. served (per place) and full (per line) show the rest.
#[no_mangle]
pub extern "C" fn moment(d: usize, side: usize, minute: f64) -> f64 { with(|w| {
    let c = cuts(&w.orders[d], &w.sides[side]);
    let m = w.days[d].flow.m;
    w.days[d].moment(&c, minute, &mut w.served, &mut w.full[..m])
}) }
#[no_mangle]
pub extern "C" fn served_at() -> *const f64 { with(|w| w.served.as_ptr()) }
#[no_mangle]
pub extern "C" fn full_at() -> *const f64 { with(|w| w.full.as_ptr()) }
