//! Today's grid living through a storm in steps of ten minutes: lines fall, areas come apart, overloaded lines open, homes go dark, some comes back.
//! Left alone, only the automatic protection acts. With the AI at the switch, a new order goes out within the same step, before an overloaded line gives way.
use crate::{
    flow::Flow,
    json::Json,
    least::{least, Row},
    storm::*,
};

pub const STEP: f64 = 10.0;
/// An overloaded line opens when its heat is used up: 20 minutes at 120%, 7 minutes at 150% of its limit; above 160% the protection opens it at once.
const HEAT: f64 = 9.0;
const TRIP: f64 = 1.6;
/// Automatic load shedding can drop three tenths of an area's homes. If more is missing, or two fifths too much is there, the area goes dark.
/// With less than that too much, stations trip until it fits.
const SHED: f64 = 0.3;
const EXCESS: f64 = 0.4;
/// A line that the storm tripped comes back four hours after the wind, one with a fallen tower not on that day; an overloaded one can be tried after an hour.
const RETURN: f64 = 240.0;
const RETRY: f64 = 60.0;
/// A dark area is picked up after two hours at the earliest, a quarter of its homes per hour. Coal stations need six hours.
const WAKE: f64 = 120.0;
const PICK: f64 = 0.25;
const COAL: f64 = 360.0;
/// The AI keeps lines at 97% of their limit, takes at most a fifth of a place, and a tenth of everything.
const KEEP: f64 = 0.97;
const FIRST: f64 = 40.0;
/// In an emergency the automatic control throws off this share of a station more than it can go down in normal running.
const SHUT: f64 = 0.25;
const PLACE: f64 = 0.2;
pub const CAP: f64 = 0.1;

pub struct Station {
    pub bus: usize,
    pub mw: f64,
    pub top: f64,
    /** share of its size that it can change in one step */
    pub quick: f64,
    coal: bool,
}
pub struct Grid {
    pub n: usize,
    pub people: Vec<f64>,
    pub need: Vec<f64>,
    pub at: Vec<(f64, f64)>,
    pub flow: Flow,
    pub limit: Vec<f64>,
    pub stations: Vec<Station>,
    /// what comes from abroad and over direct current, MW per place
    fixed: Vec<f64>,
    links: Vec<(usize, usize, f64)>,
    km: Vec<f64>,
    spans: Vec<Vec<(f64, f64)>>,
}
impl Grid {
    pub fn new(india: &Json) -> Grid {
        let (buses, lines) = (india.get("buses").list(), india.get("lines").list());
        let n = buses.len();
        let at: Vec<(f64, f64)> = buses.iter().map(|b| (b.at(2).num(), b.at(3).num())).collect();
        let need: Vec<f64> = buses.iter().map(|b| b.at(6).num() + b.at(7).num()).collect();
        let mut fixed = vec![0.0; n];
        for x in india.get("abroad").list() {
            fixed[x.at(1).int()] += x.at(2).num();
        }
        let mut stations: Vec<Station> = india
            .get("gens")
            .list()
            .iter()
            .map(|g| {
                let mw = g.at(5).num();
                let kind = g.at(1).text();
                let quick = match kind {
                    "coal" => 0.1,
                    "gas" => 0.25,
                    "hydro" => 0.55,
                    _ => 0.0,
                };
                Station {
                    bus: g.at(0).int(),
                    mw,
                    top: if quick > 0.0 { g.at(4).num().max(mw) } else { mw },
                    quick,
                    coal: kind == "coal",
                }
            })
            .collect();
        // the small difference between the reports of the stations and of the states
        let k = (need.iter().sum::<f64>() - fixed.iter().sum::<f64>()) / stations.iter().map(|s| s.mw).sum::<f64>();
        for s in &mut stations {
            s.mw *= k;
            s.top = s.top.max(s.mw);
        }
        let (a, b): (Vec<usize>, Vec<usize>) = lines.iter().map(|l| (l.at(0).int(), l.at(1).int())).unzip();
        // the wind is felt about every 10 km along a line; a transformer stands inside a substation
        let km: Vec<f64> = lines.iter().map(|l| if l.at(2).num() > 1.0 { l.at(4).num() } else { 0.0 }).collect();
        let spans = (0..a.len())
            .map(|i| {
                if km[i] == 0.0 {
                    vec![]
                } else {
                    let (p, q) = (at[a[i]], at[b[i]]);
                    let c = (far(p, q) / 10.0).ceil().max(1.0) as usize;
                    (0..c)
                        .map(|k| {
                            let k = (k as f64 + 0.5) / c as f64;
                            (p.0 + (q.0 - p.0) * k, p.1 + (q.1 - p.1) * k)
                        })
                        .collect()
                }
            })
            .collect();
        Grid {
            n,
            people: buses.iter().map(|b| b.at(5).num()).collect(),
            need,
            at,
            flow: Flow::new(n, a, b, lines.iter().map(|l| 1.0 / l.at(5).num()).collect()),
            limit: lines.iter().map(|l| l.at(6).num()).collect(),
            stations,
            fixed,
            links: india.get("dc").list().iter().map(|d| (d.at(1).int(), d.at(2).int(), d.at(3).num())).collect(),
            km,
            spans,
        }
    }
}

/// What the storm will do to every line and place. The same for whoever holds the switch.
/// It is worked out step by step, as far as somebody asks for it.
pub struct Damage {
    pub storm: Storm,
    pub trip: Vec<f64>,
    pub back: Vec<f64>,
    pub fallen: Vec<bool>,
    pub steps: usize,
    start: usize,
    poles: Vec<Vec<f32>>,
    luck: Vec<(f64, f64)>,
}
impl Damage {
    pub fn new(g: &Grid, storm: Storm, seed: u64, after: usize) -> Damage {
        let (m, steps) = (g.limit.len(), (storm.hours.len() - 1) * 6 + after * 6);
        let mut dice = Dice(seed);
        let luck: Vec<(f64, f64)> = (0..m).map(|_| (-dice.roll().ln(), -dice.roll().ln())).collect();
        let mut d = Damage {
            storm,
            trip: vec![f64::INFINITY; m],
            back: vec![f64::INFINITY; m],
            fallen: vec![false; m],
            steps,
            start: 0,
            poles: Vec::with_capacity(steps + 1),
            luck,
        };
        d.until(g, 0);
        d
    }
    /// Free play only needs the last reading once both sides have seen it.
    pub fn forget_before(&mut self, step: usize) {
        let keep = step.min(self.steps);
        self.poles.drain(..keep - self.start);
        self.start = keep;
    }
    fn poles_at(&self, step: usize) -> &[f32] {
        &self.poles[(step - self.start).min(self.poles.len() - 1)]
    }
    /// Share of the homes at a place that the storm itself has cut off.
    pub fn lost(&self, step: usize, place: usize) -> f64 {
        self.poles_at(step)[place] as f64
    }
    /// Work the damage out up to this step.
    pub fn until(&mut self, g: &Grid, step: usize) {
        let m = g.limit.len();
        while self.start + self.poles.len() <= step.min(self.steps) {
            let t = (self.start + self.poles.len()) as f64 * STEP;
            let eye = self.storm.at(t);
            let Damage { trip, back, fallen, luck, .. } = self;
            let mut lost: Vec<f32> = self.poles.last().cloned().unwrap_or_else(|| vec![0.0; g.n]);
            let (r15, r20) = (eye.reach(15.0), eye.reach(20.0));
            if r15 > 0.0 {
                for i in 0..m {
                    let p = &g.spans[i];
                    if p.is_empty() || fallen[i] || far((eye.lon, eye.lat), p[p.len() / 2]) > r15 + g.km[i] {
                        continue;
                    }
                    let (mut x, mut y, mut top) = (0.0, 0.0, 0.0f64);
                    for q in p {
                        let v = eye.gust(q.0, q.1);
                        let (a, b) = rates(v);
                        x += a;
                        y += b;
                        top = top.max(v);
                    }
                    let k = g.km[i] / p.len() as f64 * STEP / 60.0;
                    luck[i].0 -= x * k;
                    luck[i].1 -= y * k;
                    if luck[i].1 <= 0.0 {
                        fallen[i] = true;
                        back[i] = f64::INFINITY;
                        if trip[i] == f64::INFINITY {
                            trip[i] = t;
                        }
                    } else if luck[i].0 <= 0.0 {
                        if trip[i] == f64::INFINITY {
                            trip[i] = t;
                            back[i] = t + RETURN;
                        } else if top >= 25.0 {
                            back[i] = t + RETURN;
                        }
                    }
                }
            }
            for i in 0..g.n {
                let v = if r20 > 0.0 && far((eye.lon, eye.lat), g.at[i]) < r20 {
                    eye.gust(g.at[i].0, g.at[i].1)
                } else {
                    0.0
                };
                lost[i] = if v < 20.0 { lost[i] * 0.995_198_1 } else { lost[i].max(poles(v) as f32) };
            } // half of them are back after a day
            self.poles.push(lost);
        }
    }
}

/// An order of the AI in a storm, with everything the guard needs: the lines it watches, and what one MW at every place does to them.
pub struct Order {
    pub homes: Vec<usize>,
    pub cut: Vec<f64>,
    pub turn: Vec<(usize, f64)>,
    pub watch: Vec<usize>,
    pub flow: Vec<f64>,
    pub limit: Vec<f64>,
    pub effect: Vec<f64>,
    pub order: Vec<f64>,
    pub most: Vec<f64>,
    pub total: f64,
    pub already: f64,
    pub up: usize,
}
impl Order {
    /// What the guard will say (it does the same again in Blood): no line above its limit, or fuller than it already is, and never more than a tenth of the homes off.
    pub fn passes(&self) -> bool {
        let k = self.order.len();
        self.cut.iter().sum::<f64>() + self.already <= self.total * 1.0005
            && self.flow.iter().enumerate().all(|(l, f)| {
                (f + self.effect[l * k..(l + 1) * k].iter().zip(&self.order).map(|(e, x)| e * x).sum::<f64>()).abs()
                    <= self.limit[l] * 1.0005
            })
    }
}

/// One side of the picture.
pub struct World {
    pub step: usize,
    pub on: Vec<bool>,
    heat: Vec<f64>,
    shut: Vec<f64>,
    storm: Vec<bool>,
    pub dark: Vec<bool>,
    since: Vec<f64>,
    auto: Vec<f64>,
    /** share cut on purpose, by turns */
    pub cut: Vec<f64>,
    pub(crate) now: Vec<f64>,
    restarting: Vec<usize>,
    again: Vec<f64>,
    pub put: Vec<f64>,
    /** MW that each place takes now */
    load: Vec<f64>,
    /** how far every station can still go down and up in this step, whoever asks */
    may: Vec<(f64, f64)>,
    pub f: Vec<f64>,
    pub served: Vec<f64>,
    pub ever: usize,
    pub overload: usize,
}
impl World {
    pub fn new(g: &Grid) -> World {
        let (n, m) = (g.n, g.limit.len());
        World {
            step: 0,
            on: vec![true; m],
            heat: vec![0.0; m],
            shut: vec![-1e9; m],
            storm: vec![false; m],
            dark: vec![false; n],
            since: vec![0.0; n],
            auto: vec![0.0; n],
            cut: vec![0.0; n],
            now: g.stations.iter().map(|s| s.mw).collect(),
            restarting: vec![],
            again: vec![-1.0; g.stations.len()],
            put: vec![0.0; n],
            load: g.need.clone(),
            may: vec![(0.0, 0.0); g.stations.len()],
            f: vec![0.0; m],
            served: vec![1.0; n],
            ever: 0,
            overload: 0,
        }
    }
    /// A station stands still at once; the rest has to make up for it.
    pub fn stand(&mut self, k: usize) {
        self.now[k] = 0.0;
        self.may[k] = (0.0, 0.0);
        if !self.restarting.contains(&k) {
            self.restarting.push(k);
        }
    }
    pub fn gives(&self, k: usize) -> f64 {
        self.now[k]
    }
    pub fn minute(&self) -> f64 {
        self.step as f64 * STEP
    }

    /// The storm and the protection move the grid on by ten minutes. After this the AI may speak, and `close` ends the step.
    pub fn open(&mut self, g: &mut Grid, d: &mut Damage) {
        self.step += 1;
        d.until(g, self.step);
        let t = self.minute();
        for i in 0..self.on.len() {
            if self.on[i] {
                if t >= d.trip[i] && t < d.back[i] {
                    self.on[i] = false;
                    self.storm[i] = true;
                    self.shut[i] = t;
                    self.ever += 1;
                }
                continue;
            }
            let (a, b) = (g.flow.a[i], g.flow.b[i]);
            if self.dark[a] && self.dark[b] {
                continue;
            }
            if if self.storm[i] {
                t >= d.back[i]
            } else {
                t >= self.shut[i] + RETRY && !(t >= d.trip[i] && t < d.back[i])
            } {
                self.on[i] = true;
                self.storm[i] = false;
                self.heat[i] = 0.0;
            }
        }
        for i in 0..g.n {
            if !self.dark[i] {
                self.auto[i] = (self.auto[i] - PICK * STEP / 60.0).max(0.0);
                self.cut[i] = if self.cut[i] < 0.005 { 0.0 } else { self.cut[i] * 0.8 };
            }
        }
        let wake: Vec<usize> = (0..self.on.len())
            .filter(|&i| self.on[i])
            .filter_map(|i| {
                let (a, b) = (g.flow.a[i], g.flow.b[i]);
                match (self.dark[a], self.dark[b]) {
                    (true, false) => Some(a),
                    (false, true) => Some(b),
                    _ => None,
                }
            })
            .filter(|&i| t - self.since[i] >= WAKE)
            .collect();
        for i in wake {
            self.dark[i] = false;
            self.auto[i] = 1.0;
            self.cut[i] = 0.0;
        }
        for ((s, x), m) in g.stations.iter().zip(&self.now).zip(&mut self.may) {
            *m = (
                ((s.quick + if s.quick > 0.0 { SHUT } else { 1.0 }) * s.top).min(*x),
                (s.quick * s.top).min(s.top - x),
            );
        }
        // Only stations stopped by hand need this restart. The others balance the extra power as it returns.
        self.restarting.retain(|&k| {
            let s = &g.stations[k];
            if s.quick > 0.0 || s.mw == 0.0 {
                return false;
            }
            if s.top == 0.0 || self.dark[s.bus] {
                return true;
            }
            self.may[k] = (0.0, 0.0);
            self.now[k] = (self.now[k] + s.mw / 10.0).min(s.mw);
            self.now[k] < s.mw
        });
        self.settle(g, d);
    }
    /// Heat counts only after the AI had its chance: it acts within a second, the wires need minutes.
    pub fn close(&mut self, g: &mut Grid, d: &Damage, acted: bool) {
        if acted {
            self.settle(g, d);
        }
        for i in 0..self.on.len() {
            let q = self.f[i].abs() / g.limit[i];
            self.heat[i] = (self.heat[i] + if q > 1.0 { q * q - 1.0 } else { -0.5 } * STEP).max(0.0);
            if self.on[i] && self.heat[i] > HEAT {
                self.lose(i);
            }
        }
    }
    fn lose(&mut self, i: usize) {
        self.on[i] = false;
        self.storm[i] = false;
        self.shut[i] = self.minute();
        self.overload += 1;
    }

    /// Balance every area, find the flows, let the protection open what is far too full, until nothing more happens.
    fn settle(&mut self, g: &mut Grid, d: &Damage) {
        let poles = d.poles_at(self.step);
        for _ in 0..80 {
            for i in 0..self.on.len() {
                let on = self.on[i] && !self.dark[g.flow.a[i]] && !self.dark[g.flow.b[i]];
                g.flow.set(i, on);
            }
            g.flow.factor();
            if self.balance(g, poles) {
                continue;
            }
            g.flow.solve(&self.put, &mut self.f);
            let far: Vec<usize> = (0..self.on.len()).filter(|&i| self.f[i].abs() > TRIP * g.limit[i]).collect();
            if far.is_empty() {
                break;
            }
            for i in far {
                self.lose(i);
            }
        }
    }
    /// True if an area went dark, so that the rest has to be balanced again.
    fn balance(&mut self, g: &Grid, poles: &[f32]) -> bool {
        let (isl, c, t) = (&g.flow.island, g.flow.islands, self.minute());
        let (mut need, mut have, mut up, mut down, mut homes) =
            (vec![0.0; c], vec![0.0; c], vec![0.0; c], vec![0.0; c], vec![0.0; c]);
        for i in 0..g.n {
            self.served[i] = if self.dark[i] { 0.0 } else { (1.0 - self.cut[i]) * (1.0 - self.auto[i]) };
            self.put[i] =
                if self.dark[i] { 0.0 } else { g.fixed[i] - g.need[i] * (1.0 - poles[i] as f64) * self.served[i] };
        }
        for l in &g.links {
            if !self.dark[l.0] && !self.dark[l.1] {
                self.put[l.0] -= l.2;
                self.put[l.1] += l.2;
            }
        }
        for i in 0..g.n {
            need[isl[i]] -= self.put[i];
            homes[isl[i]] += g.need[i] * (1.0 - poles[i] as f64) * self.served[i];
        }
        for (k, s) in g.stations.iter().enumerate() {
            if self.dark[s.bus] {
                if self.now[k] > 0.0 {
                    self.now[k] = 0.0;
                    self.again[k] = if s.coal { t + COAL } else { t };
                }
                self.may[k] = (0.0, 0.0);
                continue;
            }
            if t < self.again[k] {
                self.may[k].1 = 0.0;
            }
            let a = isl[s.bus];
            have[a] += self.now[k];
            down[a] += self.may[k].0;
            up[a] += self.may[k].1;
        }
        let (mut keep, mut trip, mut dead, mut fell) = (vec![1.0; c], vec![1.0; c], vec![false; c], false);
        for a in 0..c {
            let gap = need[a] - have[a];
            if gap > 0.0 {
                let left = gap - up[a];
                if left > 0.0 {
                    keep[a] = 1.0 - left / homes[a].max(1e-9);
                    if left > SHED * homes[a] {
                        dead[a] = true;
                    }
                }
            } else if -gap - down[a] > EXCESS * need[a].max(1.0) {
                dead[a] = true;
            } else if -gap > down[a] {
                trip[a] = need[a].max(0.0) / (have[a] - down[a]);
            }
        }
        for i in 0..g.n {
            let a = isl[i];
            if self.dark[i] {
                continue;
            }
            if dead[a] {
                self.dark[i] = true;
                self.since[i] = t;
                self.auto[i] = 0.0;
                self.cut[i] = 0.0;
                self.served[i] = 0.0;
                fell = true;
            } else if keep[a] < 1.0 {
                // the relays drop the same share everywhere in the area
                let mw = g.need[i] * (1.0 - poles[i] as f64) * self.served[i];
                self.put[i] += mw * (1.0 - keep[a]);
                self.served[i] *= keep[a];
                self.auto[i] = 1.0 - self.served[i] / (1.0 - self.cut[i]).max(1e-6);
            }
        }
        if fell {
            return true;
        }
        for (k, s) in g.stations.iter().enumerate() {
            if self.dark[s.bus] {
                continue;
            }
            let a = isl[s.bus];
            let gap = need[a] - have[a];
            let x = if gap > 0.0 && up[a] > 0.0 {
                self.may[k].1 * (gap / up[a]).min(1.0)
            } else if gap < 0.0 && down[a] > 0.0 {
                -self.may[k].0 * (-gap / down[a]).min(1.0)
            } else {
                0.0
            };
            self.now[k] += x;
            if x > 0.0 {
                self.may[k].1 -= x;
            } else {
                self.may[k].0 += x;
            }
            self.now[k] *= trip[a];
            self.put[s.bus] += self.now[k];
        }
        for i in 0..g.n {
            self.load[i] = g.need[i] * (1.0 - poles[i] as f64) * self.served[i];
        }
        false
    }

    /// The smallest cut, with stations moved along, that brings every line back under its limit. None: nothing is too full.
    pub fn order(&mut self, g: &mut Grid) -> Option<Order> {
        let full = |f: &[f64], i: usize| f[i].abs() / g.limit[i];
        let worst = (0..self.on.len()).max_by(|&a, &b| full(&self.f, a).total_cmp(&full(&self.f, b)))?;
        if full(&self.f, worst) <= 1.0 {
            return None;
        }
        let area = g.flow.island[g.flow.a[worst]];
        let homes: Vec<usize> =
            (0..g.n).filter(|&i| g.flow.island[i] == area && !self.dark[i] && self.load[i] > 0.5).collect();
        let run: Vec<usize> = (0..g.stations.len())
            .filter(|&k| {
                let s = &g.stations[k];
                s.quick > 0.0 && !self.dark[s.bus] && g.flow.island[s.bus] == area && s.top > 5.0
            })
            .collect();
        let (h, r) = (homes.len(), run.len());
        // a place gives at most a fifth of what it would take now; a station only what it has not yet moved in these ten minutes
        let most: Vec<f64> = homes
            .iter()
            .map(|&i| (self.load[i] * (1.0 - (1.0 - PLACE) / (1.0 - self.cut[i]))).max(0.0))
            .chain(run.iter().map(|&k| self.may[k].1.max(0.0)))
            .chain(run.iter().map(|&k| (self.may[k].0 - SHUT * g.stations[k].top).max(0.0)))
            .collect();
        let cost: Vec<f64> = (0..h + 2 * r).map(|j| if j < h { 1.0 } else { 0.01 }).collect();
        let balance: Vec<f64> = (0..h + 2 * r).map(|j| if j < h + r { 1.0 } else { -1.0 }).collect();
        let mut watch: Vec<usize> = (0..self.on.len())
            .filter(|&i| self.on[i] && full(&self.f, i) > 0.9 && g.flow.island[g.flow.a[i]] == area)
            .collect();
        let (mut effect, mut seen, mut x): (Vec<Vec<f64>>, usize, Vec<f64>) = (vec![], 0, vec![]);
        let (mut p, mut th, mut then) = (vec![0.0; g.n], vec![0.0; g.n], vec![0.0; self.f.len()]);
        let feel = |l: usize, flow: &mut Flow, p: &mut [f64], th: &mut [f64], stations: &[Station]| -> Vec<f64> {
            p.fill(0.0);
            p[flow.a[l]] = 1.0;
            p[flow.b[l]] = -1.0;
            flow.angles(p, th);
            let y = flow.y[l] * 100.0;
            homes
                .iter()
                .map(|&i| th[i] * y)
                .chain(run.iter().map(|&k| th[stations[k].bus] * y))
                .chain(run.iter().map(|&k| -th[stations[k].bus] * y))
                .collect()
        };
        for _ in 0..5 {
            for &l in &watch[seen..] {
                effect.push(feel(l, &mut g.flow, &mut p, &mut th, &g.stations));
            }
            seen = watch.len();
            // Every line back under its limit. If ten minutes are not enough for that: as far as it goes, but no line may get fuller than it is, which weighs FIRST times as much.
            let row = |l: usize, e: &[f64], most: f64, k: f64| Row {
                a: e.iter().map(|x| x * k).collect(),
                lo: (-most - self.f[l]) * k,
                hi: (most - self.f[l]) * k,
            };
            let rows: Vec<Row> = watch
                .iter()
                .zip(&effect)
                .map(|(&l, e)| row(l, e, KEEP * g.limit[l], 1.0))
                .chain(watch.iter().zip(&effect).map(|(&l, e)| row(l, e, g.limit[l].max(self.f[l].abs()), FIRST)))
                .collect();
            x = least(&cost, &most, &balance, &rows)?.x;
            // does it push another line over its limit?
            p.copy_from_slice(&self.put);
            for (j, &i) in homes.iter().enumerate() {
                p[i] += x[j];
            }
            for (j, &k) in run.iter().enumerate() {
                p[g.stations[k].bus] += x[h + j] - x[h + r + j];
            }
            g.flow.solve(&p, &mut then);
            let more: Vec<usize> =
                (0..then.len()).filter(|&i| then[i].abs() > g.limit[i] && !watch.contains(&i)).collect();
            if more.is_empty() {
                break;
            }
            watch.extend(more);
        }
        for &l in &watch[effect.len()..] {
            effect.push(feel(l, &mut g.flow, &mut p, &mut th, &g.stations));
        } // the guard sees every line that we know of
        let total: f64 = CAP * homes.iter().map(|&i| g.need[i]).sum::<f64>();
        Some(Order {
            cut: x[..h].to_vec(),
            turn: run
                .iter()
                .enumerate()
                .map(|(j, &k)| (k, x[h + j] - x[h + r + j]))
                .filter(|t| t.1.abs() > 1e-6)
                .collect(),
            flow: watch.iter().map(|&l| self.f[l]).collect(),
            limit: watch.iter().map(|&l| g.limit[l].max(self.f[l].abs())).collect(),
            up: r,
            effect: effect.concat(),
            order: x,
            most,
            already: homes.iter().map(|&i| self.load[i] * self.cut[i] / (1.0 - self.cut[i])).sum(),
            total,
            watch,
            homes,
        })
    }
    pub fn obey(&mut self, o: &Order) {
        for (&i, x) in o.homes.iter().zip(&o.cut) {
            if *x > 1e-6 {
                self.cut[i] = 1.0 - (1.0 - self.cut[i]) * (1.0 - x / self.load[i]).max(0.0);
            }
        }
        for &(k, x) in &o.turn {
            self.now[k] += x;
            if x > 0.0 {
                self.may[k].1 -= x;
            } else {
                self.may[k].0 += x;
            }
        }
    }
    /// People without power now: (in all, cut off by local poles, by turns on purpose).
    pub fn people(&self, g: &Grid, d: &Damage) -> (f64, f64, f64) {
        let poles = d.poles_at(self.step);
        (0..g.n).fold((0.0, 0.0, 0.0), |s, i| {
            let (p, l) = (g.people[i], poles[i] as f64);
            (
                s.0 + p * (1.0 - self.served[i] * (1.0 - l)),
                s.1 + p * l,
                s.2 + p * (1.0 - l) * if self.dark[i] { 0.0 } else { self.cut[i] },
            )
        })
    }
}

/// What the wind of the coming days can do.
pub struct Outlook {
    /** lines we expect to trip */
    pub trips: f64,
    /** and to lose a tower */
    pub falls: f64,
    /** lines that feel damaging gusts */
    pub windy: usize,
    /** of those, lines whose loss would push another one over its limit */
    pub tight: usize,
}
/// spots: places of the forecast with the gust in every hour. In between, the four nearest count, the nearer the more.
pub fn outlook(g: &mut Grid, spots: &[(f64, f64, Vec<f64>)]) -> Outlook {
    let (m, hours) = (g.limit.len(), spots[0].2.len());
    let (mut out, mut windy) = (Outlook { trips: 0.0, falls: 0.0, windy: 0, tight: 0 }, vec![]);
    for i in 0..m {
        let (mut x, mut y) = (0.0, 0.0);
        for q in &g.spans[i] {
            let mut near: Vec<(f64, usize)> =
                spots.iter().enumerate().map(|(k, s)| (far(*q, (s.0, s.1)).max(1.0), k)).collect();
            near.select_nth_unstable_by(3, |a, b| a.0.total_cmp(&b.0));
            let all: f64 = near[..4].iter().map(|n| n.0.powi(-2)).sum();
            for h in 0..hours {
                let v = near[..4].iter().map(|n| spots[n.1].2[h] * n.0.powi(-2)).sum::<f64>() / all;
                let (a, b) = rates(v);
                x += a;
                y += b;
            }
        }
        let km = g.km[i] / g.spans[i].len().max(1) as f64;
        if x > 0.0 {
            windy.push(i);
            out.trips += 1.0 - (-x * km).exp();
            out.falls += 1.0 - (-y * km).exp();
        }
    }
    out.windy = windy.len();
    // lose each of them once
    let mut put: Vec<f64> = g.fixed.iter().zip(&g.need).map(|(f, n)| f - n).collect();
    for l in &g.links {
        put[l.0] -= l.2;
        put[l.1] += l.2;
    }
    for s in &g.stations {
        put[s.bus] += s.mw;
    }
    let (mut whole, mut f) = (vec![0.0; m], vec![0.0; m]);
    g.flow.solve(&put, &mut whole);
    for i in windy {
        g.flow.set(i, false);
        g.flow.solve(&put, &mut f);
        if (0..m).any(|k| k != i && f[k].abs() > g.limit[k] && whole[k].abs() <= g.limit[k]) {
            out.tight += 1;
        }
        g.flow.set(i, true);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Through whole storms: what the guard was told is what then happens on the lines, and a station never moves faster with the AI than without.
    #[test]
    fn an_order_does_what_the_guard_was_told_and_no_station_is_faster_for_it() {
        let india =
            Json::read(&std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../public/india.json")).unwrap())
                .unwrap();
        let (mut orders, mut far_off, mut too_fast, mut left) = (0, 0.0f64, 0.0f64, 0.0f64);
        for (seed, way) in [(5, [(72.0, 22.0), (84.0, 25.0)]), (6, [(70.0, 22.0), (86.0, 25.0)])] {
            let mut g = Grid::new(&india);
            let mut d = Damage::new(&g, Storm::drawn(&way, WIND, SPEED, 48), seed, 6);
            let mut w = World::new(&g);
            while w.step < d.steps {
                let start = w.now.clone();
                w.open(&mut g, &mut d);
                let mut sum = vec![0.0; g.flow.islands];
                for i in 0..g.n {
                    if !w.dark[i] {
                        sum[g.flow.island[i]] += w.put[i];
                    }
                }
                left = sum.iter().fold(left, |a, x| a.max(x.abs()));
                let o = w.order(&mut g).filter(|o| o.passes());
                if let Some(o) = &o {
                    w.obey(o);
                    orders += 1;
                }
                let dark = w.dark.clone();
                if o.is_some() {
                    w.settle(&mut g, &d);
                }
                if let Some(o) = &o {
                    if dark == w.dark {
                        let k = o.order.len();
                        for (l, &i) in o.watch.iter().enumerate() {
                            if w.on[i] {
                                let told = o.flow[l] + (0..k).map(|j| o.effect[l * k + j] * o.order[j]).sum::<f64>();
                                far_off = far_off.max((w.f[i] - told).abs() / g.limit[i]);
                            }
                        }
                    }
                }
                for (k, s) in g.stations.iter().enumerate() {
                    if !w.dark[s.bus] {
                        too_fast = too_fast.max((w.now[k] - start[k]) / s.top - s.quick);
                        if w.now[k] < start[k] {}
                    }
                }
                w.close(&mut g, &d, false);
            }
        }
        println!("{orders} orders, a line at most {:.2}% of its limit away from what the guard was told, a station at most {:.2}% of its size too fast, {left:.4} MW lost or found in an area", far_off * 100.0, too_fast * 100.0);
        assert!(orders > 20 && far_off < 0.002 && too_fast < 1e-6 && left < 0.01);
    }
}
