"""Simulated guided capture ("move, then hold still") and comparison with ordinary stitching."""
import sys, json, os, time, pickle, cv2, numpy as np
from concurrent.futures import ProcessPoolExecutor
from scene import Shelf, rot, intrinsics
import plane as pl
cv2.setNumThreads(1)
SW, SH, PW, PH = 1512, 2016, 540, 720
OUT = os.environ.get("OUT", "out")
MOVES = dict(walk="шаг вбок", pivot="поворот на месте", pivot_wide="поворот слишком широкий", mixed="шаг и поворот вместе")

def path(kind, s):
    """s in 0..1 -> x, yaw, z of the camera; turning happens around the body, not the lens."""
    r = .35
    if kind == "walk": return .7 + 2.6 * s, 0., 1.3
    if kind == "mixed": y = np.radians(-18 + 36 * s); return 1.2 + 1.6 * s + r * np.sin(y), y, 1.3 + r - r * np.cos(y)
    a = 18 if kind == "pivot" else 36
    y = np.radians(-a + 2 * a * s); return 2 + r * np.sin(y), y, 1.3 + r - r * np.cos(y)

def capture(job):
    kind, identical, seed = job; rng = np.random.default_rng(seed * 7 + 1)
    shelf = Shelf(seed=seed, identical=identical); K, Kp = intrinsics(SW, SH), intrinsics(PW, PH)
    Ke = K.copy(); fe = 1 + rng.normal(0, .008); Ke[0, 0] *= fe; Ke[1, 1] *= fe      # estimator's focal length is slightly wrong
    ph = rng.uniform(0, 6.28, (5, 3)); amp = [np.radians(1.), np.radians(1.), np.radians(1.2), .015, .02]
    def shake(t): return [a * sum(np.sin(w * t + p) for w, p in zip((1.1, 2.3, 5.1), q)) / 2 for a, q in zip(amp, ph)]
    def pose(s, t): x, y, z = path(kind, s); d = shake(t); return np.array([y + d[2], d[0], d[1], x, 1.05 + d[3], z + d[4]])
    bias = rng.normal(0, np.radians(.3), 2); gy = 0.
    dur = dict(walk=10.4, mixed=9., pivot=5., pivot_wide=9.)[kind]; dt = 1 / 30; s = t = 0.; hold = 0; v = 0.
    frames = []; prev = pose(0, 0); tr = None; stills = []; true = []; gyro = []; grav = []; Hs = []; nfr = 0
    S = np.diag([SW / PW, SH / PH, 1.]); lost = 0
    def shoot(p, n):
        stills.append(shelf.render(p[3:], rot(*p[:3]), K, (SW, SH), seed=n)); true.append(p.copy()); gyro.append(p[0] + gy + rng.normal(0, 2e-4)); grav.append(p[1:3] + bias + rng.normal(0, 1e-3, 2))
    while True:
        p = pose(s, t); gy += rng.normal(0, np.radians(.02) * np.sqrt(dt)); px = abs(p[3] - prev[3]) / 1.3 * Kp[0, 0] + abs(p[0] - prev[0]) * Kp[0, 0]
        g = cv2.cvtColor(shelf.render(p[3:], rot(*p[:3]), Kp, (PW, PH), noise=4, blur=px * .33, seed=nfr), cv2.COLOR_BGR2GRAY); nfr += 1
        if tr is None: shoot(p, nfr); tr = pl.Tracker(g)
        else:
            H = tr.step(g); lost += not tr.ok; c = pl.app(H, np.array([[PW / 2, PH / 2]]))[0]
            left = pl.app(H, np.array([[PW, PH / 2.]]))[0, 0] / PW                    # part of the last photo still in view
            want = left < .45 or s >= 1
            hold = hold + 1 if want else 0
            if hold > 14: Hs.append(S @ H @ np.linalg.inv(S)); shoot(p, nfr); tr.reset(g); hold = 0; tr.ok = True; 
            if s >= 1 and hold == 0 and len(Hs): break
        v += ((0 if hold else 1 / dur) - v) * .25; s = min(1., s + v * dt); prev = p; t += dt
    return dict(stills=stills, true=true, gyro=gyro, grav=grav, Hs=Hs, items=[{k: i[k] for k in "xyzwh"} for i in shelf.items], K=K, Ke=Ke, nfr=nfr, lost=lost)

def run(job):
    kind, identical, seed = job; t0 = time.time(); f = f"{OUT}/cap_{kind}_{int(identical)}_{seed}.pkl"; os.makedirs(OUT, exist_ok=True)
    if not os.path.exists(f): d = capture(job); pickle.dump(d, open(f + ".tmp", "wb")); os.replace(f + ".tmp", f)
    d = pickle.load(open(f, "rb")); stills, true, gyro, grav, Hs, items, K, Ke, nfr, lost = [d[k] for k in ("stills", "true", "gyro", "grav", "Hs", "items", "K", "Ke", "nfr", "lost")]
    n = len(stills); F = [pl.feats(i) for i in stills]
    ctr = np.array([[i["x"] + i["w"] / 2, i["y"] + i["h"] / 2, i["z"]] for i in items])
    def proj(p): c = (ctr - p[3:]) @ rot(*p[:3]) @ K.T; q = c[:, :2] / c[:, 2:]; return q, (q[:, 0] > 25) & (q[:, 0] < SW - 25) & (q[:, 1] > 25) & (q[:, 1] < SH - 25) & (np.abs(ctr[:, 0] - p[3]) / p[5] < np.tan(np.radians(50)))
    PJ = [proj(p) for p in true]; res = dict(move=kind, identical=identical, seed=seed, photos=n, preview=nfr, lost=lost)
    def err(H, i, j):                         # how far each product lands from its true place, cm
        k = PJ[i][1] & PJ[j][1]
        if H is None or not k.any(): return None
        Hi = np.linalg.inv(pl.plane_to_img(true[j], K)); return np.abs((pl.app(Hi, pl.app(H, PJ[i][0][k])) - pl.app(Hi, PJ[j][0][k]))[:, 0]) * 100
    E = dict(track=[], plain=[], ours=[]); pairs = []
    for i in range(n - 1):
        E["track"].append(err(Hs[i], i, i + 1)); E["plain"].append(err(pl.unguided(F[i], F[i + 1])[0], i, i + 1))
        H, a, b = pl.guided(F[i], F[i + 1], Hs[i], 40); pairs.append((i, i + 1, a, b) if H is not None else (i, i + 1, a[:0], b[:0]))
    P = pl.solve(stills, Ke, gyro, np.array(grav), pairs); G = [pl.plane_to_img(p, Ke) for p in P]
    for i in range(n - 1): E["ours"].append(err(G[i + 1] @ np.linalg.inv(G[i]), i, i + 1))
    for k, v_ in E.items():
        res[k + "_med"] = [None if e is None else round(float(np.median(e)), 2) for e in v_]; res[k + "_max"] = [None if e is None else round(float(e.max()), 2) for e in v_]
    # merge duplicates with an ideal detector
    X = [pl.app(np.linalg.inv(G[i]), PJ[i][0]) for i in range(n)]; clusters = []; seen = set()
    o = np.array([q for i in range(n) for q in X[i][PJ[i][1]]]); T = np.array([c[:2] for i in range(n) for c in ctr[PJ[i][1]]])
    k = ((o - o.mean(0)) * (T - T.mean(0))).sum() / ((o - o.mean(0)) ** 2).sum(); ab = (o - o.mean(0)) * k + T.mean(0) - T
    res["global_max_cm"] = round(float(np.abs(ab[:, 0]).max() * 100), 2); wrong = 0
    for i in range(n):
        used = set()
        for m in np.where(PJ[i][1])[0]:
            q = X[i][m] * k; seen.add(m); best = min(((abs(q[0] - c[0][0]), ci) for ci, c in enumerate(clusters) if ci not in used and c[2] != i and abs(q[1] - c[0][1]) < .05), default=(9, None))
            if best[0] < .036: used.add(best[1]); wrong += clusters[best[1]][1] != m; clusters[best[1]] = (q, m, i)
            else: clusters.append((q, m, i)); used.add(len(clusters) - 1)
    res["true_count"], res["our_count"], res["wrong_merges"] = len(seen), len(clusters), int(wrong)
    tag = f"{kind}_{'same' if identical else 'mix'}_{seed}"; os.makedirs(OUT, exist_ok=True); sc = P[0][5] / true[0][5]
    dy = P[0][4] - true[0][4] * sc
    pano, seams = pl.compose(stills, P, Ke, ppm=700 / sc, ylim=((.2 * sc + dy), (1.8 * sc + dy))); cv2.imwrite(f"{OUT}/{tag}_ours.jpg", pano, [1, 88])
    cuts = 0                                  # products visibly cut or doubled by a seam (mismatch over 5 mm)
    for i, j, sx, y1 in seams:
        for m in np.where(PJ[i][1] & PJ[j][1])[0]:
            for q in (.2, .5, .8):
                y = ctr[m][1] + (q - .5) * items[m]["h"]; row = int((y1 - (X[i][m][1] + (q - .5) * items[m]["h"] * sc)) * 700 / sc)
                if 0 <= row < len(sx) and abs(sx[row] - (X[i][m][0] + X[j][m][0]) / 2) < items[m]["w"] / 2 * sc and np.abs(X[i][m] - X[j][m]).max() / sc > .005: cuts += 1; break
    res["cut_products"] = cuts
    for name, mode in (("scans", cv2.Stitcher_SCANS), ("panorama", cv2.Stitcher_PANORAMA)):
        try:
            st = cv2.Stitcher_create(mode); c, im = st.stitch(stills); used = len(st.component()) if c == 0 else 0
            if c == 0: cv2.imwrite(f"{OUT}/{tag}_{name}.jpg", im if max(im.shape) < 6000 else cv2.resize(im, None, fx=.4, fy=.4), [1, 88])
        except cv2.error as e: c, used = "error", 0
        res["opencv_" + name] = f"{'OK' if c == 0 else 'FAIL'} {used}/{n}"
    res["sec"] = round(time.time() - t0); json.dump(res, open(f"{OUT}/{tag}.json", "w"), default=float); return res

if __name__ == "__main__":
    jobs = [(m, i, s) for m in MOVES for i in (False, True) for s in (1, 2, 3)]
    if len(sys.argv) > 1: jobs = jobs[int(sys.argv[1])::int(sys.argv[2])][:int(sys.argv[3])]
    with ProcessPoolExecutor(10) as ex:
        for r in ex.map(run, jobs): print(json.dumps(r, default=float), flush=True)
