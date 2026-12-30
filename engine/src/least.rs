//! The smallest answer that keeps every promise: a linear programme with limits on both sides, solved with the simplex method.
//! Of the hundreds of promises (every line, after the loss of every other one) only a few matter. So it starts with the broken ones,
//! solves, looks which others are broken now, adds them, and solves again.

/// lo <= a * x <= hi. Breaking it is possible, but costs PENALTY for every unit.
pub struct Row {
    pub a: Vec<f64>,
    pub lo: f64,
    pub hi: f64,
}
pub struct Answer {
    pub x: Vec<f64>,
    /** by how much the promises are broken, in all */
    pub over: f64,
    pub rounds: usize,
}
const PENALTY: f64 = 50.0;
const TINY: f64 = 1e-9;

/// Smallest cost * x with 0 <= x <= top, balance * x = 0, and the rows.
pub fn least(cost: &[f64], top: &[f64], balance: &[f64], rows: &[Row]) -> Option<Answer> {
    let (mut x, mut used, mut rounds) = (vec![0.0; cost.len()], vec![false; rows.len()], 0);
    loop {
        let broken: Vec<usize> = (0..rows.len())
            .filter(|&k| {
                !used[k] && {
                    let v = dot(&rows[k].a, &x);
                    v > rows[k].hi + 1e-7 || v < rows[k].lo - 1e-7
                }
            })
            .collect();
        if broken.is_empty() {
            let over = rows
                .iter()
                .map(|r| {
                    let v = dot(&r.a, &x);
                    (v - r.hi).max(r.lo - v).max(0.0)
                })
                .sum();
            return Some(Answer { x, over, rounds });
        }
        for k in broken {
            used[k] = true;
        }
        x = simplex(cost, top, balance, &rows.iter().zip(&used).filter(|r| *r.1).map(|r| r.0).collect::<Vec<_>>())?;
        rounds += 1;
    }
}

fn dot(a: &[f64], b: &[f64]) -> f64 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}

/// A table with one line per promise and one column per unknown. Every unknown is at 0, at its top, or in the basis.
fn simplex(cost: &[f64], top: &[f64], balance: &[f64], rows: &[&Row]) -> Option<Vec<f64>> {
    let (n, k) = (cost.len(), rows.len());
    // columns: the unknowns, then for every row the room that is left, too much, too little; last the helper of the balance
    let (wide, high) = (n + 3 * k + 1, k + 1);
    let (mut t, mut value, mut basis) = (vec![0.0; wide * high], vec![0.0; high], vec![0usize; high]);
    let (mut c, mut max, mut full) = (cost.to_vec(), top.to_vec(), vec![false; wide]);
    c.resize(wide, 0.0);
    max.resize(wide, f64::INFINITY);
    for (i, r) in rows.iter().enumerate() {
        let (room, much, little) = (n + 3 * i, n + 3 * i + 1, n + 3 * i + 2);
        c[much] = PENALTY;
        c[little] = PENALTY;
        max[room] = r.hi - r.lo;
        let sign = if r.hi < 0.0 { -1.0 } else { 1.0 };
        let line = &mut t[i * wide..(i + 1) * wide];
        for (l, a) in line.iter_mut().zip(&r.a) {
            *l = sign * a;
        }
        line[room] = sign;
        line[much] = -sign;
        line[little] = sign;
        (basis[i], value[i]) = if r.hi < 0.0 {
            (much, -r.hi)
        } else if r.lo > 0.0 {
            full[room] = true;
            (little, r.lo)
        } else {
            (room, r.hi)
        };
    }
    t[k * wide..k * wide + n].copy_from_slice(balance);
    t[k * wide + wide - 1] = 1.0;
    max[wide - 1] = 0.0;
    basis[k] = wide - 1;
    // what one more unit of each unknown costs now
    let mut d = c.clone();
    for i in 0..high {
        let w = c[basis[i]];
        if w != 0.0 {
            for (d, t) in d.iter_mut().zip(&t[i * wide..(i + 1) * wide]) {
                *d -= w * t;
            }
        }
    }
    let mut inside = vec![false; wide];
    for &b in &basis {
        inside[b] = true;
    }
    let mut stuck = 0;
    for _ in 0..20_000 {
        // which unknown to change: the one that saves most; when nothing moves for long, the first one, which cannot go round in circles
        let gain = |j: usize| {
            if inside[j] || max[j] <= 0.0 {
                0.0
            } else if full[j] {
                d[j]
            } else {
                -d[j]
            }
        };
        let mut j = usize::MAX;
        let mut best = TINY;
        for q in 0..wide {
            let g = gain(q);
            if g > best {
                j = q;
                best = g;
                if stuck > 60 {
                    break;
                }
            }
        }
        if j == usize::MAX {
            let mut x: Vec<f64> = (0..n).map(|j| if full[j] { max[j] } else { 0.0 }).collect();
            for i in 0..high {
                if basis[i] < n {
                    x[basis[i]] = value[i].clamp(0.0, max[basis[i]]);
                }
            }
            return Some(x);
        }
        // how far: until one in the basis reaches 0 or its top, or this one reaches its own other end
        let way = if full[j] { -1.0 } else { 1.0 };
        let (mut far, mut out, mut size) = (max[j], usize::MAX, 0.0);
        for i in 0..high {
            let g = way * t[i * wide + j];
            let room = if g > TINY {
                value[i].max(0.0) / g
            } else if g < -TINY && max[basis[i]].is_finite() {
                (max[basis[i]] - value[i]).max(0.0) / -g
            } else {
                continue;
            };
            if room < far - TINY || (room <= far + TINY && g.abs() > size) {
                far = room.min(far);
                out = i;
                size = g.abs();
            }
        }
        if !far.is_finite() {
            return None;
        }
        stuck = if far > TINY { 0 } else { stuck + 1 };
        for i in 0..high {
            value[i] -= way * t[i * wide + j] * far;
        }
        if out == usize::MAX {
            full[j] = !full[j];
            continue;
        }
        let old = basis[out];
        full[old] = way * t[out * wide + j] < 0.0; // it left at its top
        inside[old] = false;
        inside[j] = true;
        basis[out] = j;
        value[out] = if full[j] { max[j] - far } else { far };
        full[j] = false;
        let by = t[out * wide + j];
        for v in &mut t[out * wide..(out + 1) * wide] {
            *v /= by;
        }
        let line = t[out * wide..(out + 1) * wide].to_vec();
        for i in 0..high {
            let f = t[i * wide + j];
            if i != out && f != 0.0 {
                for (v, l) in t[i * wide..(i + 1) * wide].iter_mut().zip(&line) {
                    *v -= f * l;
                }
                t[i * wide + j] = 0.0;
            }
        }
        let f = d[j];
        for (v, l) in d.iter_mut().zip(&line) {
            *v -= f * l;
        }
        d[j] = 0.0;
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn takes_the_cheaper_helper_first_and_respects_its_top() {
        // two homes, one station: the line needs 30 less; home 0 helps fully but may give only 20, home 1 helps by half
        let a = least(
            &[1.0, 1.0, 0.001],
            &[20.0, 100.0, 100.0],
            &[1.0, 1.0, -1.0],
            &[Row { a: vec![-1.0, -0.5, 0.0], lo: -900.0, hi: -30.0 }],
        )
        .unwrap();
        assert!(
            (a.x[0] - 20.0).abs() < 1e-6 && (a.x[1] - 20.0).abs() < 1e-6 && (a.x[2] - 40.0).abs() < 1e-6,
            "{:?}",
            a.x
        );
        assert!(a.over < 1e-6);
    }
    #[test]
    fn says_how_much_is_missing_when_it_cannot_be_done() {
        let a = least(&[1.0, 0.001], &[10.0, 10.0], &[1.0, -1.0], &[Row { a: vec![-1.0, 0.0], lo: -900.0, hi: -30.0 }])
            .unwrap();
        assert!((a.over - 20.0).abs() < 1e-6);
    }
    #[test]
    fn nobody_does_better_by_chance() {
        // random programmes: the answer keeps the promises, and no random point that keeps them too is cheaper
        let mut s = 7u64;
        let mut r = move || {
            s ^= s << 13;
            s ^= s >> 7;
            s ^= s << 17;
            (s >> 11) as f64 / (1u64 << 53) as f64
        };
        for _ in 0..200 {
            let n = 6;
            let (cost, top): (Vec<f64>, Vec<f64>) = (0..n).map(|_| (0.1 + r(), 10.0 * r())).unzip();
            let balance: Vec<f64> = (0..n).map(|j| if j < 3 { 1.0 } else { -1.0 }).collect();
            let rows: Vec<Row> = (0..5)
                .map(|_| {
                    let hi = 6.0 * r() - 3.0;
                    Row { a: (0..n).map(|_| 2.0 * r() - 1.0).collect(), lo: hi - 4.0 * r(), hi }
                })
                .collect();
            let price = |x: &[f64]| {
                dot(&cost, x)
                    + PENALTY
                        * rows
                            .iter()
                            .map(|q| {
                                let v = dot(&q.a, x);
                                (v - q.hi).max(q.lo - v).max(0.0)
                            })
                            .sum::<f64>()
            };
            let a = least(&cost, &top, &balance, &rows).unwrap();
            assert!(
                dot(&balance, &a.x).abs() < 1e-6 && a.x.iter().zip(&top).all(|(x, t)| *x >= -1e-9 && *x <= t + 1e-9)
            );
            for _ in 0..300 {
                let mut x: Vec<f64> = top.iter().map(|t| t * r()).collect();
                let (p, q): (f64, f64) = (x[..3].iter().sum(), x[3..].iter().sum());
                let (big, small) = (p.max(q), p.min(q));
                if big > 0.0 {
                    for (j, v) in x.iter_mut().enumerate() {
                        if (j < 3) == (p > q) {
                            *v *= small / big;
                        }
                    }
                }
                assert!(price(&a.x) <= price(&x) + 1e-6);
            }
        }
    }
}
