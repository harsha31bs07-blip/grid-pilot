//! Every number on the page "How good is it?": cargo run --release --bin results [runs per case of the stress test]
//! Writes public/results.json. Nothing there is typed by hand.
use engine::{json::Json, july::*};
use std::fmt::Write;

/// How well our grid fits the readings from before the blackout, which it was not told: one row per pair of places.
fn fit(day: &mut Day) -> (f64, f64, f64, usize) {
    let f = day.model();
    let mut rows: Vec<(&str, f64, f64)> = vec![];
    for t in day.ties.iter().filter(|t| t.name != "Bina-Gwalior") {
        match rows.iter_mut().find(|r| r.0 == t.name) {
            Some(r) => {
                r.1 += t.first;
                r.2 += f[t.line];
            }
            None => rows.push((&t.name, t.first, f[t.line])),
        }
    }
    let n = rows.len() as f64;
    let mean = |g: &dyn Fn(&(&str, f64, f64)) -> f64| rows.iter().map(g).sum::<f64>() / n;
    let (a, b) = (mean(&|r| r.1), mean(&|r| r.2));
    let r = mean(&|r| (r.1 - a) * (r.2 - b)) / (mean(&|r| (r.1 - a).powi(2)) * mean(&|r| (r.2 - b).powi(2))).sqrt();
    (r, mean(&|r| (r.1 - r.2).abs()), mean(&|r| r.1.abs()), rows.len())
}

struct Run {
    once: f64,
    after: f64,
    alone: f64,
    share: f64,
    rounds: usize,
}
/// 31 July with the AI at the switch, when things go wrong: some switches do not obey, and the readings are a little off.
/// After every cut the AI measures again and adds what is missing, at most four times. After each cut it knows which of the switches it used did not obey, not more.
fn stress(day: &Day, first: &Cut, stuck: f64, error: f64, seed: u64) -> Run {
    let mut s = seed.wrapping_mul(0x9e37_79b9_7f4a_7c15) ^ 0x1234_5678_9abc_def1;
    let mut u = || {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        ((s >> 11) as f64 + 0.5) / (1u64 << 53) as f64
    };
    for _ in 0..8 {
        u();
    }
    let dead: Vec<bool> = day.homes.iter().map(|_| u() < stuck).collect();
    let truth: Vec<Option<f64>> = day
        .read(LAST)
        .iter()
        .map(|r| {
            let bell = (-2.0 * u().ln()).sqrt() * (2.0 * std::f64::consts::PI * u()).cos();
            r.map(|r| r * (1.0 + error * bell))
        })
        .collect();
    // what an order really does: stuck switches stay shut, and the stations go down by as much as was really cut
    let carry = |c: &Cut| {
        let homes: Vec<f64> = c.homes.iter().zip(&dead).map(|(x, d)| if *d { 0.0 } else { *x }).collect();
        let k = homes.iter().sum::<f64>() / c.mw().max(1e-9);
        Cut { stations: c.stations.iter().map(|x| x * k).collect(), homes }
    };
    let (mut done, mut rounds, mut once, mut now, mut deaf) =
        (carry(first), 0, 0.0, (0.0, 0.0), vec![false; dead.len()]);
    let learn = |deaf: &mut [bool], c: &Cut| {
        for i in 0..dead.len() {
            if dead[i] && c.homes[i] > 0.0 {
                deaf[i] = true;
            }
        }
    };
    learn(&mut deaf, first);
    while rounds < 4 {
        let o = day.order(LAST, &day.read(LAST), &done, SPARE, &deaf).expect("a plan");
        if rounds > 0 && o.cut.mw() < 1.0 {
            break;
        }
        done = done.add(&carry(&o.cut));
        learn(&mut deaf, &o.cut);
        rounds += 1;
        now = day.worst(LAST, &truth, &done);
        if rounds == 1 {
            once = now.1;
        }
    }
    // alone: against what a line stands for a short time, as after a loss
    let alone = day
        .ties
        .iter()
        .enumerate()
        .filter_map(|(t, x)| truth[t].map(|r| (r + day.change(LAST, t, &done)).abs() / limits(x.kv).1))
        .fold(0.0, f64::max);
    Run { once, after: now.1, alone, share: done.mw() / day.north, rounds }
}

fn main() {
    let each: usize = std::env::args().nth(1).and_then(|x| x.parse().ok()).unwrap_or(1000);
    let read = |f: &str| Json::read(&std::fs::read_to_string(format!("public/{f}")).expect(f)).expect(f);
    let (india, july) = (read("india.json"), read("july.json"));
    let mut out = String::from("{\"days\":[");
    let mut second = None;
    for (i, d) in july.get("days").list().iter().enumerate() {
        let mut day = Day::new(&india, d).unwrap();
        let ((r, gap, size, n), (r0, ..)) = (fit(&mut day), fit(&mut Day::with(&india, d, false).unwrap()));
        let one = day.order(FIRST, &day.read(FIRST), &day.none(), SPARE, &[]).unwrap().cut;
        let last = day.read(LAST);
        let (normal, later) = day.worst(LAST, &last, &one);
        let two =
            if normal.max(later) > 1.0 { day.order(LAST, &last, &one, SPARE, &[]).unwrap().cut } else { day.none() };
        let both = one.add(&two);
        let (mut s, mut f) = (vec![0.0; day.people.len()], vec![0.0; day.flow.m]);
        let mut most = |cuts: &[(f64, f64, &Cut)]| {
            (1..=(day.hours * 6.0) as usize)
                .map(|k| day.moment(cuts, day.start + 10.0 * k as f64, &mut s, &mut f))
                .fold(0.0, f64::max)
                / 1e6
        };
        let (a, b) = (d.get("first").num(), d.get("last").num());
        let people = [most(&[]), most(&[(a, PHONE, &one), (b, PHONE, &two)]), most(&[(a, 0.0, &one), (b, 0.0, &two)])];
        // lines inside a region that are above our limit just before the blackout, without and with the cuts. Nobody read them that day, so neither the AI nor the guard watches them
        let mut count = |cuts: &[(f64, f64, &Cut)]| {
            day.moment(cuts, day.last, &mut s, &mut f);
            (0..f.len()).filter(|&i| f[i].abs() > 1.0 && !day.ties.iter().any(|t| t.line == i)).count()
        };
        let inside = [count(&[]), count(&[(a, 0.0, &one), (b, 0.0, &two)])];
        write!(out, "{}{{\"date\":\"{}\",\"first\":{a},\"last\":{b},\"people\":[{:.0},{:.0},{:.0}],\"mw\":{:.0},\"share\":{:.1},\"later\":{:.0},\"normal\":{:.0},\"more\":{:.0},\"all\":{:.1},\"worst\":{:.0},\"full\":{:.0},\"ties\":{},\"inside\":[{},{}],\"r\":{r:.2},\"before\":{r0:.2},\"gap\":{gap:.0},\"size\":{size:.0},\"pairs\":{n}}}",
            if i > 0 { "," } else { "" }, day.date, people[0], people[1], people[2], one.mw(), 100.0 * one.mw() / day.north, 100.0 * later, 100.0 * normal, two.mw(), 100.0 * both.mw() / day.north, 100.0 * day.worst(LAST, &last, &both).1, 100.0 * day.worst(LAST, &last, &both).0, last.iter().flatten().count(), inside[0], inside[1]).unwrap();
        second = Some((day, one));
    }
    let (day, first) = second.expect("two days");
    write!(
        out,
        "],\"grid\":[{},{},{}],\"spare\":{SPARE},\"stress\":[",
        india.get("buses").list().len(),
        india.get("lines").list().len(),
        india.get("gens").list().len()
    )
    .unwrap();
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get().saturating_sub(4).max(1));
    for (c, (stuck, error)) in
        [(0.1, 0.0), (0.2, 0.0), (0.3, 0.0), (0.0, 0.03), (0.0, 0.05), (0.2, 0.03)].into_iter().enumerate()
    {
        let (day, first) = (&day, &first);
        let mut runs: Vec<Run> = std::thread::scope(|s| {
            (0..cores)
                .map(|w| {
                    s.spawn(move || {
                        (w..each)
                            .step_by(cores)
                            .map(|i| stress(day, first, stuck, error, (c * 1_000_000 + i + 1) as u64))
                            .collect::<Vec<_>>()
                    })
                })
                .collect::<Vec<_>>()
                .into_iter()
                .flat_map(|h| h.join().unwrap())
                .collect()
        });
        runs.sort_by(|a, b| a.after.total_cmp(&b.after));
        let count = |f: &dyn Fn(&Run) -> bool| runs.iter().filter(|r| f(r)).count();
        write!(out, "{}{{\"stuck\":{stuck},\"error\":{error},\"runs\":{each},\"once\":{},\"safe\":{},\"alone\":{},\"middle\":{:.2},\"bad\":{:.2},\"fullest\":{:.2},\"rounds\":{},\"most\":{:.1}}}", if c > 0 { "," } else { "" }, count(&|r| r.once <= HOLDS), count(&|r| r.after <= HOLDS), count(&|r| r.alone <= 1.0),
            runs[each / 2].after, runs[each * 95 / 100].after, runs.iter().map(|r| r.alone).fold(0.0, f64::max), runs.iter().map(|r| r.rounds).max().unwrap_or(0), 100.0 * runs.iter().map(|r| r.share).fold(0.0, f64::max)).unwrap();
    }
    out.push_str("]}");
    std::fs::write("public/results.json", &out).unwrap();
    println!("{}", out.replace("},{", "},\n{"));
}
