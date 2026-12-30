//! The key numbers of both days, from the engine: cargo run --release --bin numbers
use engine::{json::Json, july::*};
fn main() {
    let read = |f: &str| Json::read(&std::fs::read_to_string(format!("public/{f}")).expect(f)).expect(f);
    let (india, july) = (read("india.json"), read("july.json"));
    for d in july.get("days").list() {
        let t0 = std::time::Instant::now();
        let mut day = Day::new(&india, d).unwrap();
        let t1 = t0.elapsed();
        let one = day.order(&day.first(), &day.none(), SPARE, &[]).unwrap();
        let t2 = t0.elapsed();
        let w = day.worst(&day.last(), &one.cut);
        println!("{}: {} ties, {} places, {} stations, {} lines; first cut {:.0} MW = {:.1}%, over {:.2}, later worst {:.3} alone {:.3}; loading {:.1} ms, plan {:.1} ms", day.date, day.ties.len(), day.homes.len(), day.stations.len(), day.flow.m, one.cut.mw(), 100.0 * one.cut.mw() / day.north, one.over, w.1, w.0, t1.as_secs_f64() * 1e3, (t2 - t1).as_secs_f64() * 1e3);
        let two = day.order(&day.last(), &one.cut, SPARE, &[]).unwrap();
        let both = one.cut.add(&two.cut);
        let w = day.worst(&day.last(), &both);
        println!("  more at the last reading {:.0} MW, together {:.1}%, over {:.2}, worst {:.3} alone {:.3}", two.cut.mw(), 100.0 * both.mw() / day.north, two.over, w.1, w.0);
        let (mut s, mut f) = (vec![0.0; day.people.len()], vec![0.0; day.flow.m]);
        let sides: [(&str, Vec<(f64, f64, &Cut)>); 3] = [("what happened", vec![]), ("by phone", vec![(day.first, PHONE, &one.cut), (day.last, PHONE, &two.cut)]), ("switch", vec![(day.first, 0.0, &one.cut), (day.last, 0.0, &two.cut)])];
        for (name, cuts) in &sides {
            let t = std::time::Instant::now();
            let (mut most, mut k) = (0.0f64, 0);
            for q in 1..=(day.hours * 6.0) as usize { let m = day.start + 10.0 * q as f64; most = most.max(day.moment(cuts, m, &mut s, &mut f)); k += 1; }
            println!("  {name}: holds {}, {:.0} million without power at the worst moment ({:.2} ms per moment)", day.holds(cuts), most / 1e6, t.elapsed().as_secs_f64() * 1e3 / k as f64);
        }
    }
}
