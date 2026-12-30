//! The grid of 30 and 31 July 2012, as far as the two official reports describe it, on today's network inside each region.
//! From the reports: the demand of every state, what the regions sent each other, which lines between them were in service and what they carried,
//! about half an hour before the blackout (the plan is made with that) and just before it (the plan is tested against that).
//! Everything else, the lines inside a region and which station gave how much, is today's grid scaled down.
use crate::{
    flow::Flow,
    json::Json,
    least::{least, Row},
};

/// Limits of a line between the regions: as it runs now, and after one of the others is lost. The report gives 691 MW as the natural load of the
/// lines at Gwalior; on 31 July the line from Bina was taken for a fault at 923 MW, so 900. 210 MW for 220 kV is an estimate.
pub fn limits(kv: f64) -> (f64, f64) {
    if kv >= 400.0 {
        (691.0, 900.0)
    } else {
        (210.0, 210.0)
    }
}
/// The plan stays this far below every limit, because readings are never exact.
pub const SPARE: f64 = 0.05;
/// Up to here a line counts as inside its limit; the same for the replay and for the stress test.
pub const HOLDS: f64 = 1.0005;
/// The two moments when the AI reads the meters. In between a line may trip, and then every MW takes other ways.
/// Stands for a line that is gone, where the page expects how full it is.
pub const LOST: f64 = -99.0;
pub const FIRST: usize = 0;
pub const LAST: usize = 1;
/// No place gives more than a fifth of its power, no station slows down by more than 30%, and never more than a tenth of the north is off.
pub const PLACE: f64 = 0.2;
pub const STATION: f64 = 0.3;
pub const CAP: f64 = 0.1;
/// A cut stays for five hours and comes back within the next one. By phone it takes half an hour until it is done.
pub const HOLD: f64 = 300.0;
pub const BACK: f64 = 60.0;
pub const PHONE: f64 = 30.0;

pub struct Tie {
    pub name: String,
    pub circuit: usize,
    pub kv: f64,
    pub line: usize,
    pub first: f64,
    pub last: Option<f64>,
}
pub struct Day {
    pub date: String,
    pub start: f64,
    pub hours: f64,
    pub first: f64,
    pub last: f64,
    pub trip: f64,
    pub north: f64,
    pub region: Vec<String>,
    pub people: Vec<f64>,
    pub load: Vec<f64>,
    pub flow: Flow,
    pub limit: Vec<f64>,
    pub ties: Vec<Tie>,
    /// places of the north that can be cut, and stations outside it that can slow down: (place, MW)
    pub homes: Vec<(usize, f64)>,
    pub stations: Vec<(usize, f64)>,
    /// All plants in grid order, and the indices of the ones that can slow down.
    gens: Vec<(usize, f64)>,
    slow: Vec<usize>,
    pub generation: Vec<f64>,
    back: Vec<(String, Vec<(f64, f64)>)>,
    put: Vec<f64>,
    /// MW on tie t for one MW put in at place i, at the first and at the last reading
    push: [Vec<Vec<f64>>; 2],
}
/// How much every place gives up and every station slows down, in MW.
#[derive(Clone, Default)]
pub struct Cut {
    pub homes: Vec<f64>,
    pub stations: Vec<f64>,
}
impl Cut {
    pub fn mw(&self) -> f64 {
        self.homes.iter().sum()
    }
    pub fn add(&self, o: &Cut) -> Cut {
        let f = |a: &[f64], b: &[f64]| a.iter().zip(b).map(|(x, y)| x + y).collect();
        Cut { homes: f(&self.homes, &o.homes), stations: f(&self.stations, &o.stations) }
    }
    pub fn part(&self, k: f64) -> Cut {
        Cut {
            homes: self.homes.iter().map(|x| x * k).collect(),
            stations: self.stations.iter().map(|x| x * k).collect(),
        }
    }
}
/// One order of the AI, and everything the guard needs to work it out again by itself.
pub struct Order {
    pub cut: Cut,
    pub over: f64,
    pub ties: Vec<usize>,
    pub flow: Vec<f64>,
    pub limit: Vec<f64>,
    pub after: Vec<f64>,
    pub effect: Vec<f64>,
    pub loss: Vec<f64>,
    pub most: Vec<f64>,
    pub total: f64,
    pub already: f64,
}

impl Day {
    pub fn new(india: &Json, d: &Json) -> Result<Day, String> {
        Day::with(india, d, true)
    }

    /// corrected: false leaves out the two corrections made after the first comparison with the readings (lines out of service, Bhinmal), so that both results can be shown.
    pub fn with(india: &Json, d: &Json, corrected: bool) -> Result<Day, String> {
        let buses = india.get("buses").list();
        let region: Vec<String> = india.get("region").list().iter().map(|r| r.text().into()).collect();
        let n = buses.len();
        let of = |r: &str, key: &str| d.get("regions").get(r).get(key).num();
        // demand: every state as reported, then the region as reported; the south was a grid of its own
        let mut load: Vec<f64> = buses.iter().map(|b| b.at(6).num()).collect();
        for (state, mw) in d.get("states").map() {
            let now: f64 = (0..n).filter(|&i| buses[i].at(4).text() == state).map(|i| load[i]).sum();
            if now > 0.0 {
                for i in 0..n {
                    if buses[i].at(4).text() == state {
                        load[i] *= mw.num() / now;
                    }
                }
            }
        }
        let named: Vec<bool> = buses.iter().map(|b| d.get("states").get(b.at(4).text()) != &Json::Null).collect();
        for i in 0..n {
            if region[i] == "SR" && !named[i] {
                load[i] = 0.0;
            }
        }
        const REGIONS: [&str; 4] = ["NR", "WR", "ER", "NER"];
        for r in REGIONS {
            let all: f64 = (0..n).filter(|&i| region[i] == r).map(|i| load[i]).sum();
            for i in 0..n {
                if region[i] == r {
                    load[i] *= of(r, "demand") / all;
                }
            }
        }
        // stations: today's coal, gas, water and nuclear stations, scaled to what each region gave (there was hardly any sun or wind power)
        let mut gens: Vec<(usize, f64)> = india
            .get("gens")
            .list()
            .iter()
            .map(|g| {
                (
                    g.at(0).int(),
                    if matches!(g.at(1).text(), "solar" | "wind" | "diesel") || region[g.at(0).int()] == "SR" {
                        0.0
                    } else {
                        g.at(5).num()
                    },
                )
            })
            .collect();
        for r in REGIONS {
            let all: f64 = gens.iter().filter(|g| region[g.0] == r).map(|g| g.1).sum();
            for g in &mut gens {
                if region[g.0] == r {
                    g.1 *= (of(r, "demand") - of(r, "comes_in")) / all;
                }
            }
        }
        // lines inside a region as today, between the regions only what the reports list. Two places belong to those lines only: the west side of the
        // Gwalior lines (1129) and Zerda's neighbour (175). Bhinmal (298) parted from the north when two 220 kV lines tripped, so nothing bigger held it there
        struct Line {
            a: usize,
            b: usize,
            kv: f64,
            circuits: f64,
            x: f64,
            limit: f64,
        }
        let mut lines: Vec<Line> = india
            .get("lines")
            .list()
            .iter()
            .map(|l| Line {
                a: l.at(0).int(),
                b: l.at(1).int(),
                kv: l.at(2).num(),
                circuits: l.at(3).num(),
                x: l.at(5).num(),
                limit: l.at(6).num(),
            })
            .collect();
        lines.retain(|l| {
            let (p, q, ends) = (region[l.a].as_str(), region[l.b].as_str(), [l.a, l.b]);
            (p == q
                && p != "SR"
                && !ends.contains(&175)
                && !ends.contains(&1129)
                && !(corrected && l.kv == 400.0 && ends.contains(&298)))
                || matches!((p, q), ("ER", "NER") | ("NER", "ER"))
        });
        // lines that were out of service that day: every one whose two ends we find by name
        for o in d.get("out").list().iter().filter(|_| corrected) {
            let find = |k: &Json| {
                let k = k.text().to_lowercase();
                (0..n)
                    .filter(|&i| k.len() >= 4 && buses[i].at(0).text().to_lowercase().starts_with(&k))
                    .collect::<Vec<_>>()
            };
            let (p, q, gone) = (find(o.get("ends").at(0)), find(o.get("ends").at(1)), o.get("circuits").num());
            if p.is_empty() || q.is_empty() {
                continue;
            }
            lines.retain_mut(|l| {
                if !((p.contains(&l.a) && q.contains(&l.b)) || (p.contains(&l.b) && q.contains(&l.a))) {
                    return true;
                }
                let left = if gone > 0.0 { l.circuits - gone } else { 0.0 };
                if left > 0.0 {
                    l.x *= l.circuits / left;
                    l.limit *= left / l.circuits;
                    l.circuits = left;
                }
                left > 0.0
            });
        }
        let mut ties = vec![];
        for t in d.get("ties").list() {
            let (a, b, kv) = (t.get("ends").at(0).int(), t.get("ends").at(1).int(), t.get("kv").num());
            let km = ((buses[a].at(2).num() - buses[b].at(2).num()) * 0.92)
                .hypot(buses[a].at(3).num() - buses[b].at(3).num())
                * 111.2
                * 1.12; // wires take 12% more than the straight way
            ties.push(Tie {
                name: t.get("name").text().into(),
                circuit: t.get("circuit").int(),
                kv,
                line: lines.len(),
                first: t.get("first").num(),
                last: t.get("last").some(),
            });
            lines.push(Line {
                a,
                b,
                kv,
                circuits: 1.0,
                x: km * if kv >= 400.0 { 0.0002075 } else { 0.00083 },
                limit: limits(kv).0,
            });
        }
        // what goes in and out at every place. Direct current: two links into the north as reported; what the regions gave beyond that went south (assumed: at Bhadrawati)
        let mut put: Vec<f64> = load.iter().map(|x| -x).collect();
        for g in &gens {
            put[g.0] += g.1;
        }
        let south = -REGIONS.iter().map(|r| of(r, "comes_in")).sum::<f64>();
        for (from, to, mw) in [
            (1276, 246, d.get("direct").get("mundra").num()),
            (368, 380, d.get("direct").get("vindhyachal").num()),
            (420, 563, south),
        ] {
            put[from] -= mw;
            put[to] += mw;
        }
        let back = d
            .get("back")
            .map()
            .iter()
            .map(|(r, l)| (r.clone(), l.list().iter().map(|p| (p.at(0).num(), p.at(1).num())).collect()))
            .collect();
        let homes = (0..n).filter(|&i| region[i] == "NR" && load[i] > 0.0).map(|i| (i, load[i])).collect();
        let slow: Vec<usize> = (0..gens.len())
            .filter(|&k| matches!(region[gens[k].0].as_str(), "WR" | "ER" | "NER") && gens[k].1 > 1.0)
            .collect();
        let stations = slow.iter().map(|&k| gens[k]).collect();
        let flow = Flow::new(
            n,
            lines.iter().map(|l| l.a).collect(),
            lines.iter().map(|l| l.b).collect(),
            lines.iter().map(|l| 1.0 / l.x).collect(),
        );
        let mut day = Day {
            date: d.get("date").text().into(),
            start: d.get("start").num(),
            hours: d.get("hours").num(),
            first: d.get("first").num(),
            last: d.get("last").num(),
            trip: d.get("trip").num(),
            north: of("NR", "demand"),
            people: buses.iter().map(|b| b.at(5).num()).collect(),
            limit: lines.iter().map(|l| l.limit).collect(),
            region,
            load,
            flow,
            ties,
            homes,
            stations,
            generation: gens.iter().map(|g| g.1).collect(),
            gens,
            slow,
            back,
            put,
            push: [vec![], vec![]],
        };
        if let Some(i) = (0..n).find(|&i| !day.put[i].is_finite()) {
            return Err(format!("{}: place {i} has no number", day.date));
        }
        // the first reading of Bina-Gwalior: the next line's, plus what our grid takes off in between at Gwalior. Nothing that was read later
        let f = day.model();
        let line = |name: &str| day.ties.iter().position(|t| t.name == name).ok_or(format!("{name} is missing"));
        let (bina, agra) = (line("Bina-Gwalior")?, line("Gwalior-Agra")?);
        day.ties[bina].first = day.ties[agra].first + f[day.ties[bina].line] - f[day.ties[agra].line];
        // one MW from one end of a tie to the other says what one MW at any place does to the tie
        let (mut p, mut th) = (vec![0.0; n], vec![0.0; n]);
        for k in [FIRST, LAST] {
            for t in &day.ties {
                day.flow.set(t.line, k == FIRST || t.last.is_some());
            } // tripped before the last reading
            for t in &day.ties {
                if !day.flow.on[t.line] {
                    day.push[k].push(vec![0.0; n]);
                    continue;
                }
                let (a, b) = (day.flow.a[t.line], day.flow.b[t.line]);
                p.fill(0.0);
                p[a] = 1.0;
                p[b] = -1.0;
                day.flow.angles(&p, &mut th);
                let y = day.flow.y[t.line] * 100.0;
                day.push[k].push(th.iter().map(|x| x * y).collect());
            }
        }
        for t in &day.ties {
            day.flow.set(t.line, true);
        }
        Ok(day)
    }

    /// What our grid says every line carried at the first reading, without looking at the readings of the lines.
    pub fn model(&mut self) -> Vec<f64> {
        let mut f = vec![0.0; self.flow.m];
        self.flow.solve(&self.put, &mut f);
        f
    }

    /// MW on tie t when tie k sends one MW from its one end to the other
    fn pair(&self, when: usize, t: usize, k: usize) -> f64 {
        let (l, p) = (self.ties[k].line, &self.push[when][t]);
        p[self.flow.a[l]] - p[self.flow.b[l]]
    }
    /// The share of a lost tie k that moves to tie t. None: nothing goes around k.
    fn moves(&self, when: usize, t: usize, k: usize) -> Option<f64> {
        let own = 1.0 - self.pair(when, k, k);
        (t != k && own >= 0.02).then(|| self.pair(when, t, k) / own)
    }
    /// What a cut changes on tie t.
    pub fn change(&self, when: usize, t: usize, c: &Cut) -> f64 {
        let p = &self.push[when][t];
        self.homes.iter().zip(&c.homes).map(|(h, x)| p[h.0] * x).sum::<f64>()
            - self.stations.iter().zip(&c.stations).map(|(s, x)| p[s.0] * x).sum::<f64>()
    }

    pub fn none(&self) -> Cut {
        Cut { homes: vec![0.0; self.homes.len()], stations: vec![0.0; self.stations.len()] }
    }
    /// What the meters say.
    pub fn read(&self, when: usize) -> Vec<Option<f64>> {
        self.ties.iter().map(|t| if when == FIRST { Some(t.first) } else { t.last }).collect()
    }

    /// The smallest cut after which every tie is inside its limit, also when any one of the others is lost.
    /// read: what the lines carried before any cut. done: what is already cut; the order only adds to it. dead: places whose switches do not obey.
    pub fn order(&self, when: usize, read: &[Option<f64>], done: &Cut, spare: f64, dead: &[bool]) -> Option<Order> {
        let ties: Vec<usize> = (0..self.ties.len()).filter(|&t| read[t].is_some()).collect();
        let now: Vec<f64> = ties.iter().map(|&t| read[t].unwrap() + self.change(when, t, done)).collect();
        let effect = |t: usize| {
            self.homes
                .iter()
                .map(move |h| self.push[when][t][h.0])
                .chain(self.stations.iter().map(move |s| -self.push[when][t][s.0]))
                .collect::<Vec<f64>>()
        };
        let on: Vec<Vec<f64>> = ties.iter().map(|&t| effect(t)).collect();
        let (mut rows, mut loss) = (vec![], vec![0.0; ties.len() * ties.len()]);
        let row =
            |a: Vec<f64>, now: f64, max: f64| Row { a, lo: -max * (1.0 - spare) - now, hi: max * (1.0 - spare) - now };
        for (i, &t) in ties.iter().enumerate() {
            let (alone, after) = limits(self.ties[t].kv);
            rows.push(row(on[i].clone(), now[i], alone));
            for (j, &k) in ties.iter().enumerate() {
                let Some(f) = self.moves(when, t, k) else { continue };
                loss[i * ties.len() + j] = f;
                rows.push(row(on[i].iter().zip(&on[j]).map(|(x, y)| x + f * y).collect(), now[i] + f * now[j], after));
            }
        }
        let (h, s) = (self.homes.len(), self.stations.len());
        let most: Vec<f64> = self
            .homes
            .iter()
            .zip(&done.homes)
            .enumerate()
            .map(|(i, (x, d))| if dead.get(i) == Some(&true) { 0.0 } else { (x.1 * PLACE - d).max(0.0) })
            .chain(self.stations.iter().zip(&done.stations).map(|(x, d)| (x.1 * STATION - d).max(0.0)))
            .collect();
        let (cost, balance): (Vec<f64>, Vec<f64>) =
            (0..h + s).map(|j| if j < h { (1.0, 1.0) } else { (0.001, -1.0) }).unzip();
        let mut a = least(&cost, &most, &balance, &rows)?;
        for x in &mut a.x {
            if *x < 1e-9 {
                *x = 0.0;
            }
        }
        let stations = a.x.split_off(h);
        Some(Order {
            over: a.over,
            flow: now,
            limit: ties.iter().map(|&t| limits(self.ties[t].kv).0).collect(),
            after: ties.iter().map(|&t| limits(self.ties[t].kv).1).collect(),
            effect: on.concat(),
            loss,
            most,
            total: self.homes.iter().map(|h| h.1).sum::<f64>() * CAP,
            already: done.mw(),
            cut: Cut { homes: a.x, stations },
            ties,
        })
    }

    /// The states of the north that can be cut: (name, MW it uses). `state` names the state of every place.
    pub fn states<'a>(&self, state: &'a [String]) -> Vec<(&'a str, f64)> {
        let mut all: Vec<(&str, f64)> = vec![];
        for &(place, mw) in &self.homes {
            let name = state[place].as_str();
            match all.iter_mut().find(|s| s.0 == name) {
                Some(s) => s.1 += mw,
                None => all.push((name, mw)),
            }
        }
        all.sort_by(|a, b| b.1.total_cmp(&a.1));
        all
    }

    /// An order that a human puts together: `give` says for every state which share of its power it gives up (0 to PLACE), the same in every place of it.
    /// The power stations outside the north slow down by as much, and are chosen as the AI would choose them. Whether it is enough is for the guard to say.
    pub fn by_hand(&self, when: usize, read: &[Option<f64>], state: &[String], give: &[(&str, f64)]) -> Option<Order> {
        let homes: Vec<f64> = self
            .homes
            .iter()
            .map(|&(place, mw)| give.iter().find(|g| g.0 == state[place]).map_or(0.0, |g| mw * g.1.clamp(0.0, PLACE)))
            .collect();
        let off: f64 = homes.iter().sum();
        let mut o = self.order(when, read, &self.none(), SPARE, &vec![true; self.homes.len()])?; // everything the guard needs; the places are free again below
        let s = self.stations.len();
        let n = o.ties.len();
        for (m, h) in o.most.iter_mut().zip(&self.homes) {
            *m = h.1 * PLACE;
        }
        // what every tie carries once the homes are off, before the stations follow
        let k = homes.len() + s;
        let now: Vec<f64> =
            (0..n).map(|i| o.flow[i] + o.effect[i * k..].iter().zip(&homes).map(|(e, x)| e * x).sum::<f64>()).collect();
        let on: Vec<&[f64]> = (0..n).map(|i| &o.effect[i * k + homes.len()..(i + 1) * k]).collect();
        let row =
            |a: Vec<f64>, now: f64, max: f64| Row { a, lo: -max * (1.0 - SPARE) - now, hi: max * (1.0 - SPARE) - now };
        let mut rows = vec![Row { a: vec![100.0; s], lo: 100.0 * off, hi: 100.0 * off }]; // as much less as the homes take, whatever it costs
        for i in 0..n {
            rows.push(row(on[i].to_vec(), now[i], o.limit[i]));
            for j in (0..n).filter(|&j| j != i && o.loss[i * n + j] != 0.0) {
                let f = o.loss[i * n + j];
                rows.push(row(
                    on[i].iter().zip(on[j]).map(|(x, y)| x + f * y).collect(),
                    now[i] + f * now[j],
                    o.after[i],
                ));
            }
        }
        let a = least(&vec![0.001; s], &o.most[homes.len()..], &vec![0.0; s], &rows)?;
        o.over = a.over;
        o.cut = Cut { homes, stations: a.x.iter().map(|&x| if x < 1e-9 { 0.0 } else { x }).collect() };
        Some(o)
    }

    /// How full the fullest tie is: (as it runs, of its normal limit; after the worst loss of another one, of what it stands for a short time).
    pub fn worst(&self, when: usize, read: &[Option<f64>], c: &Cut) -> (f64, f64) {
        let now: Vec<Option<f64>> =
            read.iter().enumerate().map(|(t, r)| r.map(|r| r + self.change(when, t, c))).collect();
        let (mut alone, mut after) = (0.0f64, 0.0f64);
        for t in 0..now.len() {
            let Some(x) = now[t] else { continue };
            let (a, b) = limits(self.ties[t].kv);
            alone = alone.max(x.abs() / a);
            after = after.max(x.abs() / b);
            for (k, y) in now.iter().enumerate() {
                if let (Some(y), Some(f)) = (y, self.moves(when, t, k)) {
                    after = after.max((x + f * y).abs() / b);
                }
            }
        }
        (alone, after)
    }

    /// The share of a region that has power at a minute, when it happened as in the reports.
    pub fn restored(&self, region: &str, minute: f64) -> f64 {
        let Some((_, points)) = self.back.iter().find(|b| b.0 == region) else { return 1.0 };
        if minute < self.trip {
            return 1.0;
        }
        if minute <= points[0].0 {
            return 0.0;
        }
        points
            .windows(2)
            .find(|w| minute <= w[1].0)
            .map_or(1.0, |w| w[0].1 + (w[1].1 - w[0].1) * (minute - w[0].0) / (w[1].0 - w[0].0))
    }

    /// The whole grid at one minute. cuts: every cut with the minute it starts and how long it takes until it is done.
    /// If the grid could not lose a line at the moment of the trip, everything goes dark as in the reports. Returns the people without power.
    pub fn moment(&mut self, cuts: &[(f64, f64, &Cut)], minute: f64, served: &mut [f64], full: &mut [f64]) -> f64 {
        let begun = |start: f64, takes: f64, m: f64| {
            if m < start {
                0.0
            } else if takes > 0.0 {
                ((m - start) / takes).min(1.0)
            } else {
                1.0
            }
        };
        let mut now = self.none();
        for (start, takes, c) in cuts {
            now = now.add(
                &c.part(begun(*start, *takes, minute) * (1.0 - ((minute - cuts[0].0 - HOLD) / BACK).clamp(0.0, 1.0))),
            );
        }
        served.fill(1.0);
        let dark = minute >= self.trip && !self.holds(cuts);
        if dark {
            for i in 0..served.len() {
                served[i] = self.restored(&self.region[i], minute);
            }
            now = self.none();
        } else {
            for (h, x) in self.homes.iter().zip(&now.homes) {
                served[h.0] = 1.0 - x / h.1;
            }
        }
        // what every line carries: our grid with the homes and stations that are on now; the lines between the regions as they were read
        for (out, &(bus, mw)) in self.generation.iter_mut().zip(&self.gens) {
            *out = if dark { mw * served[bus] } else { mw };
        }
        let mut put: Vec<f64> = self.put.iter().zip(&*served).map(|(p, s)| p * s).collect();
        if now.mw() > 0.0 {
            put.copy_from_slice(&self.put);
            for (h, x) in self.homes.iter().zip(&now.homes) {
                put[h.0] += x;
            }
            for (&k, x) in self.slow.iter().zip(&now.stations) {
                put[self.gens[k].0] -= x;
                self.generation[k] -= x;
            }
        }
        let when = if minute < self.last { FIRST } else { LAST };
        for i in 0..self.flow.m {
            let on = served[self.flow.a[i]].min(served[self.flow.b[i]]) > 0.03;
            self.flow.set(i, on);
        }
        if when == LAST {
            for t in &self.ties {
                if t.last.is_none() {
                    self.flow.set(t.line, false);
                }
            }
        }
        self.flow.solve(&put, full);
        let k = ((minute - self.first) / (self.last - self.first)).clamp(0.0, 1.0);
        for t in 0..self.ties.len() {
            let x = &self.ties[t];
            if self.flow.on[x.line]
                && (minute < self.trip || served[self.flow.a[x.line]].min(served[self.flow.b[x.line]]) > 0.5)
            {
                full[x.line] = x.first + (x.last.unwrap_or(x.first) - x.first) * k + self.change(when, t, &now);
            }
        }
        for (f, l) in full.iter_mut().zip(&self.limit) {
            *f /= l;
        } // with its sign: from a to b, or back
        if when == LAST {
            for t in self.ties.iter().filter(|t| t.last.is_none()) {
                full[t.line] = LOST;
            }
        } // tripped before the last reading
        if dark {
            for t in self.ties.iter().filter(|t| t.name == "Bina-Gwalior") {
                full[t.line] = LOST;
            }
        } // the line that tripped
        for i in 0..self.flow.m {
            self.flow.set(i, true);
        }
        self.people.iter().zip(served).map(|(p, s)| p * (1.0 - *s)).sum()
    }

    /// Could the grid lose any one tie at the moment when the line from Bina tripped? Tested with the last readings, which the first plan did not know.
    pub fn holds(&self, cuts: &[(f64, f64, &Cut)]) -> bool {
        self.worst(LAST, &self.read(LAST), &self.sent(cuts)).1 <= HOLDS
    }
    /// What of the cuts is done at that moment.
    pub fn sent(&self, cuts: &[(f64, f64, &Cut)]) -> Cut {
        let mut c = self.none();
        for (start, takes, x) in cuts {
            if self.trip >= *start {
                c = c.add(&x.part(if *takes > 0.0 { ((self.trip - start) / takes).min(1.0) } else { 1.0 }));
            }
        }
        c
    }
}
