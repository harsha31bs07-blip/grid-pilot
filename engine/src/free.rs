//! Free play: today's grid runs on and on, and somebody breaks things while it runs. Accidents, failed power stations, heat and storms,
//! as many as they like. Both sides get the same trouble at the same moment.
//! How long repairs take, how fast heat comes and what a storm does are our estimates.
use crate::{storm::*, today::*};

/// Heat raises the demand by at most this share of the normal one per ten minutes.
const WARMER: f64 = 0.04;
/// A place never asks for more than half as much again as on the day of our data.
const HOTTEST: f64 = 1.5;

/// What is wrong at the moment, apart from what the storm does.
pub struct Trouble {
    normal: Vec<f64>,
    want: Vec<f64>,
    /// stations that stand still: number, step at which they may start again, its size, how quick it was
    still: Vec<(usize, usize, f64, f64)>,
}
impl Trouble {
    pub fn new(g: &Grid) -> Trouble {
        Trouble { normal: g.need.clone(), want: g.need.clone(), still: vec![] }
    }
    /// These lines break now and are repaired after some hours.
    pub fn lines(&self, d: &mut Damage, step: usize, lines: &[usize], hours: f64) {
        let t = step as f64 * STEP;
        for &l in lines {
            if l < d.trip.len() && !d.fallen[l] {
                d.back[l] = if d.trip[l] <= t && d.back[l] > t { d.back[l] } else { 0.0 }.max(t + STEP + hours * 60.0);
                d.trip[l] = d.trip[l].min(t + STEP);
            }
        }
    }
    /// A power station falls out at once, on both sides, and may start again after some hours.
    pub fn station(&mut self, g: &mut Grid, sides: &mut [World], step: usize, k: usize, hours: f64) {
        if k >= g.stations.len() {
            return;
        }
        let until = step + (hours * 60.0 / STEP).ceil() as usize;
        if let Some(s) = self.still.iter_mut().find(|s| s.0 == k) {
            s.1 = s.1.max(until);
            return;
        }
        let s = &mut g.stations[k];
        self.still.push((k, until, s.top, s.quick));
        (s.top, s.quick) = (0.0, 0.0);
        for w in sides {
            w.stand(k);
        }
    }
    /// Heat in a circle: the demand there grows by this share of the normal one, step by step.
    pub fn heat(&mut self, g: &Grid, at: (f64, f64), km: f64, share: f64) {
        for i in 0..g.n {
            if far(at, g.at[i]) <= km {
                self.want[i] = (self.want[i] + share * self.normal[i]).clamp(self.normal[i], HOTTEST * self.normal[i]);
            }
        }
    }
    /// A storm that begins at the next full hour. The one before it is over then.
    pub fn storm(&self, d: &mut Damage, step: usize, line: &[(f64, f64)]) {
        let hour = step.div_ceil(6) + 1;
        let way = Storm::drawn(line, WIND, SPEED, 120);
        let calm = Eye { wind: 0.01, go: (0.0, 0.0), ..way.hours[0] };
        d.storm = Storm { hours: std::iter::repeat_n(calm, hour).chain(way.hours).collect() };
    }
    /// Before each step: the heat goes on, repaired stations may start again.
    pub fn tick(&mut self, g: &mut Grid, step: usize) {
        for i in 0..g.n {
            let most = WARMER * self.normal[i];
            g.need[i] += (self.want[i] - g.need[i]).clamp(-most, most);
        }
        self.still.retain(|&(k, until, top, quick)| {
            if step < until {
                return true;
            }
            (g.stations[k].top, g.stations[k].quick) = (top, quick);
            false
        });
    }
}
/// Quiet air, for as long as somebody plays.
pub fn quiet(g: &Grid, seed: u64) -> Damage {
    let mut d = Damage::new(g, Storm::new(&[[60.0, 0.0, 0.01, 30.0], [60.0, 0.0, 0.01, 30.0]]), seed, 0);
    d.steps = usize::MAX;
    d
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::json::Json;
    fn grid() -> Grid {
        Grid::new(
            &Json::read(&std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../public/india.json")).unwrap())
                .unwrap(),
        )
    }
    fn step(g: &mut Grid, d: &mut Damage, w: &mut World) {
        w.open(g, d);
        w.close(g, d, false);
    }
    #[test]
    fn a_quiet_grid_stays_as_it_is() {
        let mut g = grid();
        let (mut d, mut w, mut t) = (quiet(&g, 1), World::new(&g), Trouble::new(&g));
        for _ in 0..40 {
            t.tick(&mut g, w.step);
            step(&mut g, &mut d, &mut w);
        }
        assert!(w.people(&g, &d).0 < 1.0 && w.overload == 0);
    }
    #[test]
    fn broken_lines_are_off_and_come_back_and_heat_grows_slowly() {
        let mut g = grid();
        let (mut d, mut w, mut t) = (quiet(&g, 1), World::new(&g), Trouble::new(&g));
        t.lines(&mut d, w.step, &[5, 6], 2.0);
        let before: f64 = g.need.iter().sum();
        t.heat(&g, (77.0, 28.0), 5000.0, 0.1);
        for k in 1..=20 {
            t.tick(&mut g, w.step);
            step(&mut g, &mut d, &mut w);
            assert_eq!(w.on[5], k > 12, "step {k}");
            let more = g.need.iter().sum::<f64>() / before - 1.0;
            assert!((more - (0.04 * k as f64).min(0.1)).abs() < 1e-9);
        }
    }
    #[test]
    fn a_failed_station_gives_nothing_until_it_is_repaired() {
        let mut g = grid();
        let k = (0..g.stations.len()).max_by(|&a, &b| g.stations[a].mw.total_cmp(&g.stations[b].mw)).unwrap();
        let (mut d, mut w, mut t) = (quiet(&g, 1), vec![World::new(&g)], Trouble::new(&g));
        t.station(&mut g, &mut w, 0, k, 1.0);
        for s in 0..12 {
            t.tick(&mut g, s);
            step(&mut g, &mut d, &mut w[0]);
            assert!(s >= 6 || w[0].gives(k) == 0.0);
        }
        assert!(g.stations[k].top > 0.0);
    }
    #[test]
    fn a_repaired_fixed_station_only_starts_on_a_live_bus() {
        let mut g = grid();
        let (mut d, mut sides, mut t) = (quiet(&g, 1), [World::new(&g), World::new(&g)], Trouble::new(&g));
        let k = 371; // Kudankulam
        let (bus, mw) = (g.stations[k].bus, g.stations[k].mw);
        assert!(mw > 0.0 && g.stations[k].quick == 0.0);
        t.station(&mut g, &mut sides, 0, k, 1.0);
        for s in 0..18 {
            t.tick(&mut g, s);
            for (i, w) in sides.iter_mut().enumerate() {
                w.dark[bus] = i == 1 && s < 8;
                step(&mut g, &mut d, w);
                let expected = ((s as f64 - 5.0 - 2.0 * i as f64) / 10.0).clamp(0.0, 1.0);
                assert!((w.gives(k) / mw - expected).abs() < 1e-6, "side {i}, step {s}: {}", w.gives(k) / mw);
            }
        }
    }
    #[test]
    fn a_storm_can_begin_in_the_middle() {
        let mut g = grid();
        let (mut d, mut w, t) = (quiet(&g, 1), World::new(&g), Trouble::new(&g));
        for _ in 0..9 {
            step(&mut g, &mut d, &mut w);
        }
        t.storm(&mut d, w.step, &[(86.0, 19.0), (84.0, 24.0)]);
        assert!(d.storm.at(90.0).wind < 1.0 && d.storm.at(185.0).wind > 50.0);
        for _ in 0..40 {
            step(&mut g, &mut d, &mut w);
        }
        assert!(w.people(&g, &d).1 > 1e5);
    }
}
