//! What the engine worked out, written down in full, so that a second program can work it out again: tools/check.py does that in Python.
//! cargo run --release --bin check <folder> <accidents>
use engine::{free::*, json::Json, july::*, storm::*, today::*};
use std::io::Write;

fn numbers(out: &mut impl Write, all: &[f64]) {
    for x in all {
        out.write_all(&x.to_le_bytes()).unwrap();
    }
}
fn list(x: &[f64]) -> String {
    format!("[{}]", x.iter().map(|v| format!("{v}")).collect::<Vec<_>>().join(","))
}
fn main() {
    let arg = |i: usize| std::env::args().nth(i);
    let (folder, cases) = (arg(1).expect("a folder"), arg(2).and_then(|x| x.parse::<u64>().ok()).unwrap_or(300));
    let read = |f: &str| Json::read(&std::fs::read_to_string(f).unwrap()).unwrap();
    let (india, july) = (read("public/india.json"), read("public/july.json"));
    // the two days: every line, both orders of the AI, and how full the fullest line between the regions is after them
    let mut days = vec![];
    for d in july.get("days").list() {
        let mut day = Day::new(&india, d).unwrap();
        let (none, dead) = (day.none(), vec![false; day.homes.len()]);
        let one = day.order(FIRST, &day.read(FIRST), &none, SPARE, &dead).unwrap();
        let two = day.order(LAST, &day.read(LAST), &one.cut, SPARE, &dead).unwrap();
        let both = one.cut.add(&two.cut);
        let (a, b) = (day.worst(FIRST, &day.read(FIRST), &one.cut), day.worst(LAST, &day.read(LAST), &both));
        let model = day.model();
        days.push(format!(
            "{{\"date\":\"{}\",\"flow\":{},\"first\":{},\"mw\":[{},{}],\"homes\":{},\"stations\":{},\"homes2\":{},\"stations2\":{},\"worst\":[{},{},{},{}]}}",
            day.date,
            list(&model),
            list(&day.ties.iter().map(|t| t.first).collect::<Vec<_>>()),
            one.cut.mw(),
            two.cut.mw(),
            list(&one.cut.homes),
            list(&one.cut.stations),
            list(&two.cut.homes),
            list(&two.cut.stations),
            a.0, a.1, b.0, b.1,
        ));
    }
    std::fs::write(format!("{folder}/july.json"), format!("[{}]", days.join(","))).unwrap();
    // free play: the same accidents as in bin/free.rs. Each time the AI gives an order, the grid as it is afterwards, and once without any order
    let mut out = std::io::BufWriter::new(std::fs::File::create(format!("{folder}/today.bin")).unwrap());
    let mut states = 0;
    for seed in 0..cases {
        let mut g = Grid::new(&india);
        let mut r = Dice((5000 + seed) * 7919 + 101);
        let all: f64 = g.people.iter().sum();
        let mut left = r.roll() * all;
        let town = (0..g.n)
            .find(|&i| {
                left -= g.people[i];
                left <= 0.0
            })
            .unwrap_or(0);
        let (km, warm) = (40.0 + 160.0 * r.roll(), r.roll());
        let heat = if warm < 0.5 { 0.0 } else { (warm - 0.5) * 0.4 };
        let near = |l: usize| far(g.at[town], g.at[g.flow.a[l]]).min(far(g.at[town], g.at[g.flow.b[l]])) <= km;
        let lines: Vec<usize> = (0..g.limit.len()).filter(|&l| r.roll() < 0.6 && near(l)).collect();
        let (mut d, mut t, mut w) = (quiet(&g, 5000 + seed), Trouble::new(&g), World::new(&g));
        t.heat(&g, g.at[town], 1e5, heat);
        t.lines(&mut d, 0, &lines, 8.0);
        let mut taken = 0;
        for step in 0..60 {
            t.tick(&mut g, step);
            w.open(&mut g, &mut d);
            if step == 0 {
                keep(&mut out, &g, &w, &[], 0.0);
                states += 1;
            }
            let mut acted = false;
            if let Some(o) = w.order(&mut g) {
                acted = o.passes();
                if acted {
                    let limits: Vec<f64> = o.watch.iter().zip(&o.limit).flat_map(|(&l, &m)| [l as f64, m]).collect();
                    w.obey(&o);
                    w.close(&mut g, &d, true);
                    if taken < 4 {
                        keep(&mut out, &g, &w, &limits, 1.0);
                        states += 1;
                        taken += 1;
                    }
                }
            }
            if !acted {
                w.close(&mut g, &d, false);
            }
        }
    }
    out.flush().unwrap();
    println!("{states} states of today's grid");
}
/// Which lines were on, what went in and out everywhere, and what the engine says every line carries.
fn keep(out: &mut impl Write, g: &Grid, w: &World, watch: &[f64], order: f64) {
    numbers(out, &[order, watch.len() as f64 / 2.0]);
    numbers(out, watch);
    numbers(out, &g.flow.on.iter().map(|&x| if x { 1.0 } else { 0.0 }).collect::<Vec<_>>());
    numbers(out, &w.put);
    numbers(out, &w.f);
}
