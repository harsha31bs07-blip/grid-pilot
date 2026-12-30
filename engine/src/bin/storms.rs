//! Does the switch help in a storm? Every cyclone of public/storms.json on today's grid, many times with other luck for the towers, with and without the AI.
//! And storms as somebody may draw them: a straight way of any length over India, as strong all the way as Fani was at the coast.
//! cargo run --release --bin storms <draws per cyclone> <drawn storms> <first seed> [write]
use engine::{json::Json, storm::*, today::*};
use std::fmt::Write;
#[derive(Clone, Copy, Default)]
struct Side {
    most: f64,
    spread: f64,
    hours: f64,
    overload: usize,
    cut: f64,
    orders: usize,
    refused: usize,
}
/// Without and with the AI, step by step beside each other as on the page: nobody knows what the storm does later.
fn play(g: &mut Grid, d: &mut Damage) -> [Side; 2] {
    let (mut worlds, mut sides) = ([World::new(g), World::new(g)], [Side::default(); 2]);
    while worlds[1].step < d.steps {
        for ai in [false, true] {
            let (w, s) = (&mut worlds[ai as usize], &mut sides[ai as usize]);
            w.open(g, d);
            let mut acted = false;
            if ai {
                if let Some(o) = w.order(g) {
                    if o.passes() {
                        w.obey(&o);
                        acted = true;
                        s.orders += 1;
                    } else {
                        s.refused += 1;
                    }
                }
            }
            w.close(g, d, acted);
            let p = w.people(g, d);
            s.most = s.most.max(p.0 / 1e6);
            s.spread = s.spread.max((p.0 - p.1) / 1e6);
            s.cut = s.cut.max(p.2 / 1e6);
            s.hours += (p.0 - p.1) / 6e6;
            s.overload = w.overload;
        }
    }
    sides
}
const DRAWN: usize = 999;
fn main() {
    let arg = |i: usize| std::env::args().nth(i);
    let number = |i: usize| arg(i).and_then(|x| x.parse::<usize>().ok()).unwrap_or(0);
    let (draws, drawn, first) = (number(1), number(2), number(3));
    let read = |f: &str| Json::read(&std::fs::read_to_string(format!("public/{f}")).unwrap()).unwrap();
    let (india, storms) = (read("india.json"), read("storms.json"));
    let all: Vec<(usize, usize)> = (0..draws)
        .flat_map(|k| (0..storms.list().len()).map(move |s| (s, k)))
        .chain((0..drawn).map(|k| (DRAWN, k)))
        .collect();
    let next = std::sync::atomic::AtomicUsize::new(0);
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get().saturating_sub(4).max(1));
    let mut rows: Vec<(usize, usize, Side, Side)> = std::thread::scope(|sc| {
        (0..cores)
            .map(|_| {
                let (india, storms, all, next) = (&india, &storms, &all, &next);
                sc.spawn(move || {
                    let (mut g, mut out) = (Grid::new(india), vec![]);
                    while let Some(&(s, k)) = all.get(next.fetch_add(1, std::sync::atomic::Ordering::Relaxed)) {
                        let way = if s == DRAWN {
                            let mut r = Dice(((first + k) * 977 + 5) as u64);
                            Storm::drawn(
                                &[
                                    (69.0 + 20.0 * r.roll(), 10.0 + 22.0 * r.roll()),
                                    (69.0 + 20.0 * r.roll(), 10.0 + 22.0 * r.roll()),
                                ],
                                WIND,
                                SPEED,
                                48,
                            )
                        } else {
                            let points: Vec<[f64; 4]> = storms
                                .at(s)
                                .get("points")
                                .list()
                                .iter()
                                .map(|p| [p.at(0).num(), p.at(1).num(), p.at(2).num(), p.at(3).num()])
                                .collect();
                            Storm::new(&points)
                        };
                        let mut d = Damage::new(&g, way, ((first + k) * 1000 + s) as u64, 6);
                        let [a, b] = play(&mut g, &mut d);
                        out.push((s, k, a, b));
                    }
                    out
                })
            })
            .collect::<Vec<_>>()
            .into_iter()
            .flat_map(|h| h.join().unwrap())
            .collect()
    });
    rows.sort_by_key(|r| (r.0, r.1));
    let mean = |r: &[&(usize, usize, Side, Side)], f: &dyn Fn(&(usize, usize, Side, Side)) -> f64| {
        r.iter().map(|x| f(x)).sum::<f64>() / r.len() as f64
    };
    let mut out = String::from("[");
    for (s, storm) in storms.list().iter().enumerate() {
        let r: Vec<_> = rows.iter().filter(|r| r.0 == s).collect();
        if r.is_empty() {
            continue;
        }
        let v = [
            mean(&r, &|x| x.2.most),
            mean(&r, &|x| x.3.most),
            mean(&r, &|x| x.2.spread),
            mean(&r, &|x| x.3.spread),
            mean(&r, &|x| x.2.overload as f64),
            mean(&r, &|x| x.3.overload as f64),
            mean(&r, &|x| x.3.orders as f64),
            mean(&r, &|x| x.3.refused as f64),
            mean(&r, &|x| x.3.cut),
        ];
        println!("{:<12}{} dark at worst {:>6.1} -> {:>6.1} M | spread {:>5.1} -> {:>5.1} M | overloaded {:>5.1} -> {:>5.1} | orders {:>5.1} refused {:>4.1} cut {:>4.1} M", storm.get("name").text(), storm.get("year").num(), v[0], v[1], v[2], v[3], v[4], v[5], v[6], v[7], v[8]);
        write!(out, "{}{{\"name\":\"{}\",\"year\":{},\"most\":[{:.1},{:.1}],\"spread\":[{:.1},{:.1}],\"overload\":[{:.1},{:.1}]}}", if s > 0 { "," } else { "" }, storm.get("name").text(), storm.get("year").num(), v[0], v[1], v[2], v[3], v[4], v[5]).unwrap();
    }
    out.push(']');
    let sum = |name: &str, r: Vec<&(usize, usize, Side, Side)>| -> String {
        if r.is_empty() {
            return format!("\"{name}\":null");
        }
        let gap = |x: &&(usize, usize, Side, Side)| x.2.hours - x.3.hours;
        let (better, worse) = (r.iter().filter(|x| gap(x) > 0.1).count(), r.iter().filter(|x| gap(x) < -0.1).count());
        let mut far: Vec<f64> = r.iter().map(|x| x.2.spread - x.3.spread).collect();
        far.sort_by(f64::total_cmp);
        println!("{name}: more than ten million spared at the worst moment: {}, more than ten million worse: {} | best {:.1}, worst {:.1}, orders {:.1}, refused {:.1}, cut {:.1} M", far.iter().filter(|x| **x > 10.0).count(), far.iter().filter(|x| **x < -10.0).count(), far[far.len() - 1], far[0], mean(&r, &|x| x.3.orders as f64), mean(&r, &|x| x.3.refused as f64), mean(&r, &|x| x.3.cut));
        format!("\"{name}\":{{\"runs\":{},\"better\":{better},\"worse\":{worse},\"far\":[{:.1},{:.1}],\"most\":[{:.1},{:.1}],\"hours\":[{:.1},{:.1}],\"spread\":[{:.1},{:.1}],\"overload\":[{:.1},{:.1}]}}", r.len(), far[far.len() - 1], far[0], mean(&r, &|x| x.2.most), mean(&r, &|x| x.3.most), mean(&r, &|x| x.2.hours), mean(&r, &|x| x.3.hours), mean(&r, &|x| x.2.spread), mean(&r, &|x| x.3.spread), mean(&r, &|x| x.2.overload as f64), mean(&r, &|x| x.3.overload as f64))
    };
    let (real, by_hand) = (
        sum("real", rows.iter().filter(|r| r.0 != DRAWN).collect()),
        sum("drawn", rows.iter().filter(|r| r.0 == DRAWN).collect()),
    );
    println!("{real}\n{by_hand}");
    if arg(4).is_some() {
        std::fs::write("public/storm-results.json", format!("{{{real},{by_hand},\"storms\":{out}}}")).unwrap();
    }
}
