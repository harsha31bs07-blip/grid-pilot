"""A second calculation, apart from the engine: another language, other libraries, no line of code in common.

    cargo run --release --manifest-path engine/Cargo.toml --bin check FOLDER 300
    python tools/check.py FOLDER            (numpy and scipy; writes public/check.json)

30 and 31 July 2012: builds both days again from public/india.json and public/july.json, solves the flow on every line with SuperLU,
finds the smallest cut again with HiGHS, and takes out every line between the regions for real instead of using a formula.
Free play: the engine says what goes in and out at every place and which lines are on; this program says what every line then carries.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.sparse.linalg import splu

HERE = Path(__file__).parent.parent
FOLDER = Path(sys.argv[1])
india = json.loads((HERE / "public/india.json").read_text(encoding="utf-8"))
buses, region = india["buses"], np.array(india["region"])
N = len(buses)


class Net:
    """The power flow on a set of lines. Every island balances itself: what is too much or too little is shared by its places."""

    def __init__(self, a, b, x, on=None):
        self.a, self.b = np.asarray(a), np.asarray(b)
        self.on = np.ones(len(self.a), bool) if on is None else np.asarray(on, bool)
        self.y = np.where(self.on, 1 / np.asarray(x), 0.0)
        a, b, y = self.a[self.on], self.b[self.on], self.y[self.on]
        full = coo_matrix((np.r_[y, y, -y, -y], (np.r_[a, b, a, b], np.r_[a, b, b, a])), shape=(N, N)).tocsc()
        self.k, self.island = connected_components(full, directed=False)
        self.size = np.bincount(self.island, minlength=self.k)
        first = np.unique(self.island, return_index=True)[1]  # one place of every island stands at angle zero
        self.rest = np.setdiff1d(np.arange(N), first)
        self.lu = splu(full[self.rest][:, self.rest])

    def flow(self, put):
        put = put - (np.bincount(self.island, put, self.k) / self.size)[self.island]
        angle = np.zeros(N)
        angle[self.rest] = self.lu.solve(put[self.rest])
        return (angle[self.a] - angle[self.b]) * self.y


# ---------------------------------------------------------------- July 2012
AREAS = ["NR", "WR", "ER", "NER"]
SPARE, PLACE, STATION, CAP = 0.05, 0.2, 0.3, 0.1


def day_of(d):
    state = np.array([b[4] for b in buses])
    load = np.array([b[6] for b in buses], float)
    for name, mw in d["states"].items():
        here = state == name
        if load[here].sum() > 0:
            load[here] *= mw / load[here].sum()
    load[(region == "SR") & ~np.isin(state, list(d["states"]))] = 0
    gens = india["gens"]
    at = np.array([g[0] for g in gens])
    mw = np.array([0.0 if g[1] in ("solar", "wind", "diesel") else g[5] for g in gens], float)
    mw[region[at] == "SR"] = 0
    for r in AREAS:
        here, own = region == r, region[at] == r
        load[here] *= d["regions"][r]["demand"] / load[here].sum()
        mw[own] *= (d["regions"][r]["demand"] - d["regions"][r]["comes_in"]) / mw[own].sum()

    # inside a region today's lines, and between the east and the north-east; every other line between regions comes from the reports
    lines = []
    for a, b, kv, n, _, x, _ in india["lines"]:
        same = region[a] == region[b] != "SR" and not {a, b} & {175, 1129} and not (kv == 400 and 298 in (a, b))
        if same or {region[a], region[b]} == {"ER", "NER"}:
            lines.append([a, b, n, x])
    names = [b[0].lower() for b in buses]
    find = lambda word: {i for i, s in enumerate(names) if len(word) >= 4 and s.startswith(word.lower())}
    for o in d["out"]:
        p, q = map(find, o["ends"])
        kept = []
        for a, b, n, x in lines if p and q else []:
            if (a in p and b in q) or (a in q and b in p):
                left = n - o["circuits"] if o["circuits"] else 0
                if left <= 0:
                    continue
                n, x = left, x * n / left
            kept.append([a, b, n, x])
        lines = kept or lines
    start = len(lines)
    for t in d["ties"]:
        (a, b), high = t["ends"], t["kv"] >= 400
        km = math.hypot((buses[a][2] - buses[b][2]) * 0.92, buses[a][3] - buses[b][3]) * 111.2 * 1.12
        lines.append([a, b, 1, km * (0.0002075 if high else 0.00083)])

    put = -load
    np.add.at(put, at, mw)
    south = -sum(d["regions"][r]["comes_in"] for r in AREAS)
    for a, b, x in [(1276, 246, d["direct"]["mundra"]), (368, 380, d["direct"]["vindhyachal"]), (420, 563, south)]:
        put[a] -= x
        put[b] += x
    homes = np.flatnonzero((region == "NR") & (load > 0))
    slow = np.flatnonzero(np.isin(region[at], ["WR", "ER", "NER"]) & (mw > 1))
    a, b, _, x = zip(*lines)
    return dict(d=d, a=a, b=b, x=x, start=start, put=put, homes=(homes, load[homes]), stations=(at[slow], mw[slow]))


def moment(day, last):
    """The lines between the regions at one of the two readings: what one MW anywhere does to each, and the grid again without each of them."""
    ties, start = day["d"]["ties"], day["start"]
    alive = [t for t, x in enumerate(ties) if not last or x["last"] is not None]
    on = np.ones(len(day["a"]), bool)
    on[[start + t for t in range(len(ties)) if t not in alive]] = False
    ends = lambda t: ties[t]["ends"]

    def push(net):  # one MW put in at every place, taken out all over the island: the same as one MW from end to end, seen the other way round
        out = np.zeros((len(alive), N))
        for i, t in enumerate(alive):
            if net.on[start + t]:
                one = np.zeros(N)
                one[ends(t)[0]], one[ends(t)[1]] = 1, -1
                angle = np.zeros(N)
                angle[net.rest] = net.lu.solve(one[net.rest])
                out[i] = angle * net.y[start + t]
        return out

    normal = push(Net(day["a"], day["b"], day["x"], on))
    loss = np.full((len(alive), len(alive)), np.nan)  # loss[t, k]: the share of k that t takes when k is really gone
    for j, k in enumerate(alive):
        gone = on.copy()
        gone[start + k] = False
        net = Net(day["a"], day["b"], day["x"], gone)
        a, b = ends(k)
        if net.island[a] == net.island[b]:
            p = push(net)
            loss[:, j] = p[:, a] - p[:, b]
            loss[j, j] = np.nan
    limit = np.array([(691, 900) if ties[t]["kv"] >= 400 else (210, 210) for t in alive], float)
    return alive, normal, loss, limit


def smallest(day, now, push, loss, limit, done):
    """The smallest cut that keeps every line inside its limit, also when any one other line is lost. HiGHS looks for it."""
    (h, hmw), (s, smw) = day["homes"], day["stations"]
    effect = np.hstack([push[:, h], -push[:, s]])
    rows, low, high = [effect], [-limit[:, 0] * (1 - SPARE) - now], [limit[:, 0] * (1 - SPARE) - now]
    for t, k in np.argwhere(~np.isnan(loss)):
        rows.append((effect[t] + loss[t, k] * effect[k])[None])
        both, most = now[t] + loss[t, k] * now[k], limit[t, 1] * (1 - SPARE)
        low.append([-most - both])
        high.append([most - both])
    A, low, high = np.vstack(rows), np.concatenate(low), np.concatenate(high)
    top = np.concatenate([hmw * PLACE - done[: len(h)], smw * STATION - done[len(h) :]]).clip(0)
    r = linprog(
        np.r_[np.ones(len(h)), np.full(len(s), 0.001)],
        A_ub=np.vstack([A, -A]),
        b_ub=np.r_[high, -low],
        A_eq=np.r_[np.ones(len(h)), -np.ones(len(s))][None],
        b_eq=[0],
        bounds=np.c_[np.zeros(len(top)), top],
        method="highs",
    )
    assert r.success, r.message
    return r.x[: len(h)].sum()


def fullest(day, now, push, loss, limit, cut):
    (h, _), (s, _) = day["homes"], day["stations"]
    now = now + push[:, h] @ cut[: len(h)] - push[:, s] @ cut[len(h) :]
    after = np.abs(now[:, None] + loss * now[None])
    return (np.abs(now) / limit[:, 0]).max(), max((np.abs(now) / limit[:, 1]).max(), np.nanmax(after / limit[:, 1:]))


out = {"days": []}
for d, e in zip(json.loads((HERE / "public/july.json").read_text(encoding="utf-8"))["days"], json.loads((FOLDER / "july.json").read_text())):
    day = day_of(d)
    flow = Net(day["a"], day["b"], day["x"]).flow(day["put"])
    theirs = np.array(e["flow"])
    assert len(flow) == len(theirs), "not the same lines"
    first = np.array([t["first"] or 0 for t in d["ties"]], float)
    name = [t["name"] for t in d["ties"]]
    bina, agra = name.index("Bina-Gwalior"), name.index("Gwalior-Agra")
    first[bina] = first[agra] + flow[day["start"] + bina] - flow[day["start"] + agra]
    one, two = np.r_[e["homes"], e["stations"]], np.r_[e["homes2"], e["stations2"]]
    mine, full = [], []
    for last, done, given in [(False, one * 0, one), (True, one, two)]:
        alive, push, loss, limit = moment(day, last)
        read = np.array([d["ties"][t]["last"] for t in alive], float) if last else first[alive]
        (h, _), (s, _) = day["homes"], day["stations"]
        now = read + push[:, h] @ done[: len(h)] - push[:, s] @ done[len(h) :]
        mine.append(smallest(day, now, push, loss, limit, done))
        full += fullest(day, read, push, loss, limit, done + given)
    out["days"].append(
        {
            "date": d["date"],
            "lines": len(flow),
            "flow": float(np.abs(flow - theirs).max()),
            "cut": [round(x, 1) for x in e["mw"]],
            "again": [round(float(x), 1) for x in mine],
            "full": [round(float(x), 4) for x in full],
            "off": float(np.abs(np.array(full) - e["worst"]).max()),
        }
    )
    print(out["days"][-1])

# ---------------------------------------------------------------- today's grid after an accident
a, b, _, _, _, x, _ = zip(*india["lines"])
M = len(a)
raw = np.fromfile(FOLDER / "today.bin", "<f8")
at = states = orders = 0
worst = big = over = 0.0
while at < len(raw):
    order, n = raw[at], int(raw[at + 1])
    watch = raw[at + 2 : at + 2 + 2 * n].reshape(-1, 2)
    at += 2 + 2 * n
    on, put, theirs = raw[at : at + M] > 0.5, raw[at + M : at + M + N], raw[at + M + N : at + 2 * M + N]
    at += 2 * M + N
    flow = Net(a, b, x, on).flow(put)
    worst = max(worst, float(np.abs(flow - theirs).max()))
    big = max(big, float(np.abs(flow).max()))
    if order:
        orders += 1
        over = max(over, float((np.abs(flow[watch[:, 0].astype(int)]) / watch[:, 1]).max()))
    states += 1
out["today"] = {"states": states, "orders": orders, "lines": M, "flow": worst, "largest": round(big), "full": round(over, 4)}
print(out["today"])
(HERE / "public/check.json").write_text(json.dumps(out), encoding="utf-8")
