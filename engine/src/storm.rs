//! A cyclone as a moving wind field, and what it does to lines and homes.
//! Wind: Holland's profile of 1980 (B = 1.5), stronger on the right of the track. Damage: rates per km and hour that grow steeply with the gust,
//! and homes cut off by local poles; both were fitted to the reports on one real cyclone, Michaung (December 2023), and are estimates for all others.
const KM: f64 = 111.2;
/// A storm drawn by hand: as strong as Fani at the coast in 2019 (115 knots), 25 km/h.
pub const WIND: f64 = 59.0;
pub const SPEED: f64 = 25.0;

#[derive(Clone, Copy, Default)]
pub struct Eye {
    pub lon: f64,
    pub lat: f64,
    /** strongest wind, 3-minute mean, m/s */
    pub wind: f64,
    /** km from the eye to that wind */
    pub ring: f64,
    /** its way, m/s to the east and to the north */
    pub go: (f64, f64),
}
/// One position per hour.
pub struct Storm {
    pub start: usize,
    pub hours: Vec<Eye>,
}

/// How far out the strongest wind blows when nobody measured it (Willoughby and others, 2006).
pub fn ring(wind: f64, lat: f64) -> f64 {
    46.4 * (-0.0155 * wind + 0.0169 * lat.abs()).exp()
}
fn east(lat: f64) -> f64 {
    KM * lat.to_radians().cos()
}
pub fn far(a: (f64, f64), b: (f64, f64)) -> f64 {
    ((b.0 - a.0) * east((a.1 + b.1) / 2.0)).hypot((b.1 - a.1) * KM)
}

impl Storm {
    /// points: longitude, latitude, wind (m/s), ring (km, or 0 for unknown), one per hour
    pub fn new(points: &[[f64; 4]]) -> Storm {
        let way = |i: usize| {
            let (a, b) = (points[i.saturating_sub(1)], points[(i + 1).min(points.len() - 1)]);
            let h = (i + 1).min(points.len() - 1) - i.saturating_sub(1);
            if h == 0 {
                (0.0, 0.0)
            } else {
                let s = h as f64 * 3.6;
                ((b[0] - a[0]) * east(a[1]) / s, (b[1] - a[1]) * KM / s)
            }
        };
        Storm {
            start: 0,
            hours: points
                .iter()
                .enumerate()
                .map(|(i, p)| Eye {
                    lon: p[0],
                    lat: p[1],
                    wind: p[2],
                    ring: if p[3] > 0.0 { p[3] } else { ring(p[2], p[1]) },
                    go: way(i),
                })
                .collect(),
        }
    }
    /// A storm drawn by hand: it follows the line at a steady speed (km/h) and keeps its strength, which real ones lose over land.
    pub fn drawn(line: &[(f64, f64)], wind: f64, speed: f64, most: usize) -> Storm {
        let (mut out, mut left) = (vec![[line[0].0, line[0].1, wind, 0.0]], speed);
        for w in line.windows(2) {
            let (mut a, b) = (w[0], w[1]);
            loop {
                let d = far(a, b);
                if d < left {
                    left -= d;
                    break;
                }
                let k = left / d;
                a = (a.0 + (b.0 - a.0) * k, a.1 + (b.1 - a.1) * k);
                left = speed;
                out.push([a.0, a.1, wind, 0.0]);
                if out.len() > most {
                    return Storm::new(&out);
                }
            }
        }
        Storm::new(&out)
    }
    /// The eye at a minute. After the last position the wind dies down within hours.
    pub fn at(&self, minute: f64) -> Eye {
        let h = (minute / 60.0).max(0.0);
        let (hour, n) = (h as usize, self.hours.len());
        if hour < self.start {
            return self.hours[0];
        }
        let i = hour - self.start;
        if i >= n - 1 {
            let e = self.hours[n - 1];
            return Eye { wind: e.wind * (-(h - (self.start + n - 1) as f64) / 4.0).exp(), go: (0.0, 0.0), ..e };
        }
        let (a, b, k) = (self.hours[i], self.hours[i + 1], h - hour as f64);
        let mix = |x: f64, y: f64| x + (y - x) * k;
        Eye {
            lon: mix(a.lon, b.lon),
            lat: mix(a.lat, b.lat),
            wind: mix(a.wind, b.wind),
            ring: mix(a.ring, b.ring),
            go: (mix(a.go.0, b.go.0), mix(a.go.1, b.go.1)),
        }
    }
}
impl Eye {
    /// The 3-second gust at a place, m/s: 0.85 for the ground's drag, 1.5 from the mean wind to the gust.
    pub fn gust(&self, lon: f64, lat: f64) -> f64 {
        let (x, y) = ((lon - self.lon) * east(self.lat), (lat - self.lat) * KM);
        let r = x.hypot(y).max(0.5);
        let speed = self.go.0.hypot(self.go.1);
        let push = if speed > 0.0 { (0.5 * speed).min(0.2 * self.wind) / speed } else { 0.0 };
        // on the right of its way (north of the equator) the storm's own speed adds to the wind
        let right = (x * self.go.1 - y * self.go.0) / r * push;
        let z = (self.ring / r).powf(1.5);
        1.275 * (self.wind + right) * (z * (1.0 - z).exp()).sqrt()
    }
    /// Beyond this many km no gust reaches the given strength.
    pub fn reach(&self, gust: f64) -> f64 {
        let top = 1.275 * 1.2 * self.wind;
        if top < gust {
            0.0
        } else {
            self.ring * (std::f64::consts::E * (top / gust).powi(2)).powf(2.0 / 3.0)
        }
    }
}
/// Chance per km and hour that a line trips, and that a tower falls.
pub fn rates(gust: f64) -> (f64, f64) {
    let u = ((gust - 15.0) / 15.0).max(0.0).powi(4);
    (0.00055 * u, 0.000017 * u * u)
}
/// Share of the homes at a place that local poles cut off.
pub fn poles(gust: f64) -> f64 {
    let s = |g: f64| 1.0 / (1.0 + ((24.0 - g) / 1.8).exp());
    if gust < 20.0 {
        0.0
    } else {
        0.9 * (s(gust) - s(20.0)) / (1.0 - s(20.0))
    }
}
/// Random numbers between 0 and 1 that are the same on every machine.
pub struct Dice(pub u64);
impl Dice {
    pub fn roll(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (((z ^ (z >> 31)) >> 11) as f64 + 0.5) / (1u64 << 53) as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn the_wind_is_strongest_on_the_ring_and_on_the_right() {
        let e = Eye { lon: 85.0, lat: 20.0, wind: 50.0, ring: 30.0, go: (0.0, 5.0) };
        let g = |km: f64| e.gust(85.0 + km / east(20.0), 20.0);
        assert!((g(30.0) - 1.275 * 52.5).abs() < 0.01 && g(10.0) < g(30.0) && g(90.0) < g(30.0) && g(-30.0) < g(30.0));
        assert!(g(e.reach(20.0)) <= 20.0 && g(e.reach(20.0) * 0.6) > 15.0);
    }
    #[test]
    fn a_drawn_storm_moves_at_the_speed_we_say() {
        let s = Storm::drawn(&[(80.0, 20.0), (84.0, 20.0)], 50.0, 25.0, 60);
        assert_eq!(s.hours.len(), 1 + (4.0 * east(20.0) / 25.0) as usize);
        for w in s.hours.windows(2) {
            assert!((far((w[0].lon, w[0].lat), (w[1].lon, w[1].lat)) - 25.0).abs() < 0.1);
        }
    }
}
