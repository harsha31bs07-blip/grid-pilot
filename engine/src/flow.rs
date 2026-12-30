//! Power flow on a grid whose lines come and go: the flow on a line is the angle difference between its ends divided by its reactance.
//! Sparse LDL' with a fixed elimination order. When a line changes, only the rows above it in the elimination tree are worked out again.

const NONE: usize = usize::MAX;

pub struct Flow {
    pub n: usize,
    pub m: usize,
    pub a: Vec<usize>,
    pub b: Vec<usize>,
    pub y: Vec<f64>,
    pub on: Vec<bool>,
    pub island: Vec<usize>,
    pub islands: usize,
    perm: Vec<usize>,
    inv: Vec<usize>,
    lo: Vec<usize>,
    hi: Vec<usize>,
    slot: Vec<usize>,
    ap: Vec<usize>,
    ai: Vec<usize>,
    parent: Vec<usize>,
    lp: Vec<usize>,
    li: Vec<usize>,
    lx: Vec<f64>,
    rp: Vec<usize>,
    ri: Vec<usize>,
    re: Vec<usize>,
    d: Vec<f64>,
    x: Vec<f64>,
    val: Vec<f64>,
    diag: Vec<f64>,
    work: Vec<f64>,
    stale: Vec<bool>,
    was: Vec<bool>,
    fresh: bool,
    tied: Vec<usize>,
    up: Vec<usize>,
    id: Vec<usize>,
    th: Vec<f64>,
}

/// The order in which the places are eliminated, so that few new entries appear: always the one with the fewest neighbours.
fn order(n: usize, a: &[usize], b: &[usize]) -> Vec<usize> {
    let (mut near, mut size, mut gone, mut out) =
        (vec![false; n * n], vec![0usize; n], vec![false; n], Vec::with_capacity(n));
    for (&p, &q) in a.iter().zip(b) {
        if p != q && !near[p * n + q] {
            near[p * n + q] = true;
            near[q * n + p] = true;
            size[p] += 1;
            size[q] += 1;
        }
    }
    for _ in 0..n {
        let mut v = NONE;
        for i in 0..n {
            if !gone[i] && (v == NONE || size[i] < size[v]) {
                v = i;
            }
        }
        gone[v] = true;
        out.push(v);
        let link: Vec<usize> = (0..n).filter(|&i| !gone[i] && near[v * n + i]).collect();
        for &i in &link {
            size[i] -= 1;
        }
        for (i, &p) in link.iter().enumerate() {
            for &q in &link[..i] {
                if !near[p * n + q] {
                    near[p * n + q] = true;
                    near[q * n + p] = true;
                    size[p] += 1;
                    size[q] += 1;
                }
            }
        }
    }
    out
}

fn root(up: &mut [usize], from: usize) -> usize {
    let mut p = from;
    while up[p] != p {
        up[p] = up[up[p]];
        p = up[p];
    }
    p
}

impl Flow {
    /// n places; lines from a to b with susceptance y (per unit, 100 MVA).
    pub fn new(n: usize, a: Vec<usize>, b: Vec<usize>, y: Vec<f64>) -> Flow {
        let m = a.len();
        let perm = order(n, &a, &b);
        let mut inv = vec![0; n];
        for k in 0..n {
            inv[perm[k]] = k;
        }
        let (mut lo, mut hi) = (vec![0; m], vec![0; m]);
        // the upper triangle by column, and where each line lands in it
        let mut cols: Vec<Vec<usize>> = vec![vec![]; n];
        for i in 0..m {
            let (p, q) = (inv[a[i]], inv[b[i]]);
            lo[i] = p.min(q);
            hi[i] = p.max(q);
            if p != q && !cols[hi[i]].contains(&lo[i]) {
                cols[hi[i]].push(lo[i]);
            }
        }
        let (mut ap, mut ai) = (vec![0; n + 1], vec![]);
        for k in 0..n {
            cols[k].sort_unstable();
            ai.extend(&cols[k]);
            ap[k + 1] = ai.len();
        }
        let mut slot = vec![NONE; m];
        for i in 0..m {
            if lo[i] != hi[i] {
                for p in ap[hi[i]]..ap[hi[i] + 1] {
                    if ai[p] == lo[i] {
                        slot[i] = p;
                    }
                }
            }
        }
        // the shape of the factor
        let (mut parent, mut flag, mut count) = (vec![NONE; n], vec![NONE; n], vec![0; n]);
        for k in 0..n {
            flag[k] = k;
            for p in ap[k]..ap[k + 1] {
                let mut i: usize = ai[p];
                while flag[i] != k {
                    if parent[i] == NONE {
                        parent[i] = k;
                    }
                    count[i] += 1;
                    flag[i] = k;
                    i = parent[i];
                }
            }
        }
        let mut lp = vec![0; n + 1];
        for k in 0..n {
            lp[k + 1] = lp[k] + count[k];
        }
        let size = lp[n];
        let (mut li, mut rp, mut ri, mut re) = (vec![0; size], vec![0; n + 1], vec![0; size], vec![0; size]);
        let (mut nz, mut pat, mut w) = (vec![0; n], vec![0; n], 0);
        flag.fill(NONE);
        for k in 0..n {
            let mut top = n;
            flag[k] = k;
            for p in ap[k]..ap[k + 1] {
                let (mut i, mut len) = (ai[p], 0);
                while flag[i] != k {
                    pat[len] = i;
                    len += 1;
                    flag[i] = k;
                    i = parent[i];
                }
                while len > 0 {
                    len -= 1;
                    top -= 1;
                    pat[top] = pat[len];
                }
            }
            for &i in &pat[top..n] {
                let e = lp[i] + nz[i];
                ri[w] = i;
                re[w] = e;
                li[e] = k;
                nz[i] += 1;
                w += 1;
            }
            rp[k + 1] = w;
        }
        let entries = ai.len();
        Flow {
            n,
            m,
            a,
            b,
            y,
            on: vec![true; m],
            island: vec![0; n],
            islands: 0,
            perm,
            inv,
            lo,
            hi,
            slot,
            ap,
            ai,
            parent,
            lp,
            li,
            lx: vec![0.0; size],
            rp,
            ri,
            re,
            d: vec![0.0; n],
            x: vec![0.0; n],
            val: vec![0.0; entries],
            diag: vec![0.0; n],
            work: vec![0.0; n],
            stale: vec![true; n],
            was: vec![false; m],
            fresh: false,
            tied: vec![],
            up: vec![0; n],
            id: vec![NONE; n],
            th: vec![0.0; n],
        }
    }

    pub fn set(&mut self, line: usize, on: bool) {
        if self.on[line] != on {
            self.on[line] = on;
            self.fresh = false;
        }
    }

    fn touch(&mut self, from: usize) {
        let mut k = from;
        while k != NONE && !self.stale[k] {
            self.stale[k] = true;
            k = self.parent[k];
        }
    }

    /// Find the separate islands and factorise. One place of each island is tied down as its reference.
    pub fn factor(&mut self) {
        if self.fresh {
            return;
        }
        self.fresh = true;
        let n = self.n;
        for i in 0..n {
            self.up[i] = i;
        }
        self.id.fill(NONE);
        self.diag.fill(0.0);
        self.val.fill(0.0);
        for i in 0..self.m {
            let (s, l, h) = (self.slot[i], self.lo[i], self.hi[i]);
            if self.on[i] != self.was[i] {
                self.was[i] = self.on[i];
                if s != NONE {
                    self.touch(l);
                    self.touch(h);
                }
            }
            if !self.on[i] {
                continue;
            }
            let (p, q) = (root(&mut self.up, self.a[i]), root(&mut self.up, self.b[i]));
            if p != q {
                self.up[p] = q;
            }
            if s != NONE {
                self.val[s] -= self.y[i];
                self.diag[l] += self.y[i];
                self.diag[h] += self.y[i];
            }
        }
        let (mut c, mut tied) = (0, vec![]);
        for i in 0..n {
            let r = root(&mut self.up, i);
            if self.id[r] == NONE {
                self.id[r] = c;
                c += 1;
                let k = self.inv[i];
                self.diag[k] += 1e5;
                tied.push(k);
            }
            self.island[i] = self.id[r];
        }
        self.islands = c;
        let old = std::mem::replace(&mut self.tied, tied.clone());
        for &k in &tied {
            if !old.contains(&k) {
                self.touch(k);
            }
        }
        for &k in &old {
            if !tied.contains(&k) {
                self.touch(k);
            }
        }
        for k in 0..n {
            if !self.stale[k] {
                continue;
            }
            self.stale[k] = false;
            for p in self.ap[k]..self.ap[k + 1] {
                self.work[self.ai[p]] = self.val[p];
            }
            let mut d = self.diag[k];
            for r in self.rp[k]..self.rp[k + 1] {
                let (i, e) = (self.ri[r], self.re[r]);
                let v = self.work[i];
                self.work[i] = 0.0;
                if v == 0.0 {
                    self.lx[e] = 0.0;
                    continue;
                }
                let from = self.lp[i];
                for (&j, &l) in self.li[from..e].iter().zip(&self.lx[from..e]) {
                    self.work[j] -= l * v;
                }
                let l = v / self.d[i];
                d -= l * v;
                self.lx[e] = l;
            }
            self.d[k] = d;
        }
    }

    /// The angle at every place for the power put in there (MW). What an island has too much or too little is shared by its places.
    pub fn angles(&mut self, p: &[f64], th: &mut [f64]) {
        self.factor();
        let n = self.n;
        let (mut sum, mut size) = (vec![0.0; self.islands], vec![0.0; self.islands]);
        for i in 0..n {
            sum[self.island[i]] += p[i];
            size[self.island[i]] += 1.0;
        }
        for k in 0..n {
            let i = self.perm[k];
            let s = self.island[i];
            self.x[k] = (p[i] - sum[s] / size[s]) / 100.0;
        }
        for k in 0..n {
            let v = self.x[k];
            let (from, to) = (self.lp[k], self.lp[k + 1]);
            if v != 0.0 {
                for (&i, &l) in self.li[from..to].iter().zip(&self.lx[from..to]) {
                    self.x[i] -= l * v;
                }
            }
        }
        for k in 0..n {
            self.x[k] /= self.d[k];
        }
        for k in (0..n).rev() {
            let mut v = self.x[k];
            let (from, to) = (self.lp[k], self.lp[k + 1]);
            for (&i, &l) in self.li[from..to].iter().zip(&self.lx[from..to]) {
                v -= l * self.x[i];
            }
            self.x[k] = v;
        }
        for k in 0..n {
            th[self.perm[k]] = self.x[k];
        }
    }

    /// The flow on every line in MW, positive from its first end to its second.
    pub fn solve(&mut self, p: &[f64], out: &mut [f64]) {
        let mut th = std::mem::take(&mut self.th);
        self.angles(p, &mut th);
        for i in 0..self.m {
            out[i] = if self.on[i] { (th[self.a[i]] - th[self.b[i]]) * self.y[i] * 100.0 } else { 0.0 };
        }
        self.th = th;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    /// Three places in a ring with equal lines, 90 MW from the first to the second: two thirds go the short way.
    fn ring() -> Flow {
        Flow::new(3, vec![0, 1, 2], vec![1, 2, 0], vec![10.0; 3])
    }
    fn near(a: f64, b: f64) {
        assert!((a - b).abs() < 0.01, "{a} is not {b}");
    }

    #[test]
    fn a_ring_shares_the_power_by_the_length_of_the_way() {
        let (mut f, mut out) = (ring(), [0.0; 3]);
        f.solve(&[90.0, -90.0, 0.0], &mut out);
        near(out[0], 60.0);
        near(out[1], -30.0);
    }
    #[test]
    fn after_a_line_is_lost_the_other_way_takes_all_of_it_and_it_comes_back_as_it_was() {
        let (mut f, mut out, p) = (ring(), [0.0; 3], [90.0, -90.0, 0.0]);
        f.solve(&p, &mut out);
        f.set(0, false);
        f.solve(&p, &mut out);
        near(out[0], 0.0);
        near(out[1], -90.0);
        f.set(0, true);
        f.solve(&p, &mut out);
        near(out[0], 60.0);
    }
    #[test]
    fn a_cut_off_place_is_an_island_of_its_own() {
        let (mut f, mut out) = (ring(), [0.0; 3]);
        f.set(0, false);
        f.set(1, false);
        f.solve(&[90.0, -90.0, 0.0], &mut out);
        assert_eq!(f.islands, 2);
        near(out[2], -45.0);
    }
}
