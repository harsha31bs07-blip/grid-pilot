//! Free play, as a visitor may do it, on random accidents: does the AI help?
//! One case: a town drawn by its people, a circle of 40 to 200 km around it in which six of ten lines break for eight hours, and in every second case
//! also heat over the whole country, up to a fifth more demand. Then ten hours pass, with and without the AI.
//! cargo run --release --bin free <cases> <first seed> [write]
use engine::{free::*, json::Json, storm::*, today::*};
#[derive(Clone, Copy, Default)]
struct Side {
    most: f64,
    hours: f64,
    orders: usize,
    refused: usize,
}
struct Case {
    km: f64,
    heat: f64,
    lines: usize,
    sides: [Side; 2],
}
fn play(india: &Json, seed: u64) -> Case {
    let mut g = Grid::new(india);
    let mut r = Dice(seed * 7919 + 101);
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
    let (mut d, mut t) = (quiet(&g, seed), Trouble::new(&g));
    let (mut worlds, mut sides) = ([World::new(&g), World::new(&g)], [Side::default(); 2]);
    t.heat(&g, g.at[town], 1e5, heat);
    t.lines(&mut d, 0, &lines, 8.0);
    for step in 0..60 {
        t.tick(&mut g, step);
        for ai in [0, 1] {
            let (w, s) = (&mut worlds[ai], &mut sides[ai]);
            w.open(&mut g, &mut d);
            let mut acted = false;
            if ai == 1 {
                if let Some(o) = w.order(&mut g) {
                    acted = o.passes();
                    if acted {
                        w.obey(&o);
                        s.orders += 1;
                    } else {
                        s.refused += 1;
                    }
                }
            }
            w.close(&mut g, &d, acted);
            let p = w.people(&g, &d).0 / 1e6;
            s.most = s.most.max(p);
            s.hours += p / 6.0;
        }
    }
    Case { km, heat, lines: lines.len(), sides }
}
fn main() {
    let arg = |i: usize| std::env::args().nth(i);
    let number = |i: usize| arg(i).and_then(|x| x.parse::<u64>().ok()).unwrap_or(0);
    let (n, first) = (number(1), number(2));
    let india = Json::read(&std::fs::read_to_string("public/india.json").unwrap()).unwrap();
    let next = std::sync::atomic::AtomicU64::new(0);
    let cores = std::thread::available_parallelism().map_or(4, |n| n.get().saturating_sub(4).max(1));
    let mut all: Vec<(u64, Case)> = std::thread::scope(|sc| {
        (0..cores)
            .map(|_| {
                sc.spawn(|| {
                    let mut out = vec![];
                    loop {
                        let k = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        if k >= n {
                            return out;
                        }
                        out.push((k, play(&india, first + k)));
                    }
                })
            })
            .collect::<Vec<_>>()
            .into_iter()
            .flat_map(|h| h.join().unwrap())
            .collect()
    });
    all.sort_by_key(|c| c.0);
    let m = all.len() as f64;
    let mean = |f: &dyn Fn(&Case) -> f64| all.iter().map(|c| f(&c.1)).sum::<f64>() / m;
    // better or worse: by the hours that people spend without power, one million hours is the least that counts
    let gain = |c: &Case| c.sides[0].hours - c.sides[1].hours;
    let (better, worse) =
        (all.iter().filter(|c| gain(&c.1) > 1.0).count(), all.iter().filter(|c| gain(&c.1) < -1.0).count());
    let worst = all.iter().map(|c| c.1.sides[1].most - c.1.sides[0].most).fold(0.0, f64::max);
    let text = format!(
        "{{\"cases\":{},\"seed\":{first},\"lines\":{:.0},\"most\":[{:.1},{:.1}],\"hours\":[{:.1},{:.1}],\"better\":{better},\"worse\":{worse},\"same\":{},\"worst\":{worst:.1},\"orders\":{:.1},\"refused\":{:.1}}}\n",
        all.len(),
        mean(&|c| c.lines as f64),
        mean(&|c| c.sides[0].most),
        mean(&|c| c.sides[1].most),
        mean(&|c| c.sides[0].hours),
        mean(&|c| c.sides[1].hours),
        all.len() - better - worse,
        mean(&|c| c.sides[1].orders as f64),
        mean(&|c| c.sides[1].refused as f64)
    );
    print!("{text}");
    for (name, test) in [
        ("up to 90 km, no heat", (|c| c.km < 90.0 && c.heat == 0.0) as fn(&Case) -> bool),
        ("up to 90 km, heat", |c| c.km < 90.0 && c.heat > 0.0),
        ("wider, no heat", |c| c.km >= 90.0 && c.heat == 0.0),
        ("wider, heat", |c| c.km >= 90.0 && c.heat > 0.0),
    ] {
        let q: Vec<&Case> = all.iter().map(|c| &c.1).filter(|c| test(c)).collect();
        let k = q.len().max(1) as f64;
        println!(
            "{name}: {} cases, worst moment {:.1} against {:.1} million, better {}, worse {}",
            q.len(),
            q.iter().map(|c| c.sides[0].most).sum::<f64>() / k,
            q.iter().map(|c| c.sides[1].most).sum::<f64>() / k,
            q.iter().filter(|c| gain(c) > 1.0).count(),
            q.iter().filter(|c| gain(c) < -1.0).count()
        );
    }
    if arg(3).as_deref() == Some("write") {
        std::fs::write("public/free-results.json", text).unwrap();
    }
}
