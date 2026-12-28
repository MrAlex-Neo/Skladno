"""Shelf-plane stitching. The estimator sees only images, noisy gyro/gravity and nominal intrinsics."""
import cv2, numpy as np
from scipy.optimize import least_squares
from scipy.spatial import cKDTree
from scene import rot

def app(H, p):
    q = np.c_[p, np.ones(len(p))] @ H.T
    return q[:, :2] / q[:, 2:]

def plane_to_img(pose, K):
    yaw, pitch, roll, x, y, z = pose
    A = np.array([[1, 0, -x], [0, 1, -y], [0, 0, -z]], float)
    return K @ rot(yaw, pitch, roll).T @ A

class Tracker:
    """Follows the preview stream; keeps H: last photo -> current frame."""
    def __init__(self, g): self.reset(g)
    def _add(self, g, H):
        m = np.full(g.shape, 255, np.uint8)
        for p in self.cur: cv2.circle(m, tuple(int(v) for v in p), 7, 0, -1)
        c = cv2.goodFeaturesToTrack(g, 700 - len(self.cur), .01, 7, mask=m)
        if c is not None:
            c = c[:, 0]; self.cur = np.r_[self.cur, c].astype(np.float32); self.ref = np.r_[self.ref, app(np.linalg.inv(H), c)]
    def reset(self, g):
        self.g, self.H = g, np.eye(3); self.cur = np.zeros((0, 2), np.float32); self.ref = np.zeros((0, 2)); self._add(g, self.H); self.ok = True
    def step(self, g):
        kw = dict(winSize=(17, 17), maxLevel=3)
        n, s, _ = cv2.calcOpticalFlowPyrLK(self.g, g, self.cur[:, None], None, **kw)
        b, s2, _ = cv2.calcOpticalFlowPyrLK(g, self.g, n, None, **kw)
        k = (s[:, 0] == 1) & (s2[:, 0] == 1) & (np.linalg.norm(b[:, 0] - self.cur, axis=1) < .7)
        self.cur, self.ref = n[k, 0], self.ref[k]; self.g = g
        H, m = cv2.findHomography(self.ref, self.cur, cv2.RANSAC, 1.5) if len(self.cur) > 20 else (None, None)
        if H is None: self.ok = False; return self.H
        k = m[:, 0] == 1; self.cur, self.ref, self.H = self.cur[k], self.ref[k], H
        if len(self.cur) < 450: self._add(g, H)
        return H

def feats(img):
    k, d = cv2.SIFT_create(6000, contrastThreshold=.02).detectAndCompute(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), None)
    d = np.sqrt(d / (d.sum(1, keepdims=True) + 1e-6)); return np.float64([p.pt for p in k]), d

def guided(fa, fb, H0, radius):
    (pa, da), (pb, db) = fa, fb; q = app(H0, pa); near = cKDTree(pb).query_ball_point(q, radius); A, B = [], []
    for i, c in enumerate(near):
        if not c: continue
        s = np.linalg.norm(db[c] - da[i], axis=1); o = np.argsort(s)
        if s[o[0]] < .55 and (len(o) < 2 or s[o[0]] < .85 * s[o[1]] or np.linalg.norm(pb[c[o[0]]] - pb[c[o[1]]]) < 2): A.append(pa[i]); B.append(pb[c[o[0]]])
    return verify(np.array(A), np.array(B))

def unguided(fa, fb):
    m = cv2.BFMatcher().knnMatch(fa[1].astype(np.float32), fb[1].astype(np.float32), 2)
    g = [a for a, b in m if a.distance < .8 * b.distance]
    return verify(fa[0][[a.queryIdx for a in g]], fb[0][[a.trainIdx for a in g]])

def verify(A, B):
    if len(A) < 12: return None, A, B
    H, m = cv2.findHomography(A, B, cv2.USAC_MAGSAC, 3., maxIters=10000, confidence=.999)
    if H is None: return None, A, B
    k = m[:, 0] == 1; return H, A[k], B[k]

def lines(img):
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY); s = .5
    l = cv2.createLineSegmentDetector().detect(cv2.resize(g, None, fx=s, fy=s, interpolation=cv2.INTER_AREA))[0].reshape(-1, 4) / s
    return l[np.hypot(l[:, 0] - l[:, 2], l[:, 1] - l[:, 3]) > .1 * img.shape[1]]

def slopes(pose, K, l):
    Hi = np.linalg.inv(plane_to_img(pose, K)); a, b = app(Hi, l[:, :2]), app(Hi, l[:, 2:]); d = b - a
    return np.arctan2(d[:, 1] * np.sign(d[:, 0] + 1e-12), np.abs(d[:, 0]))

def solve(stills, K, gyro, grav, pairs):
    """pairs: list of (i, j, pts_i, pts_j). Returns poses with respect to the shelf plane."""
    n = len(stills); L = [lines(s) for s in stills]; w = [np.hypot(l[:, 0] - l[:, 2], l[:, 1] - l[:, 3]) for l in L]
    dy = np.asarray(gyro) - gyro[0]
    def score(y):                              # absolute yaw: shelf edges must become horizontal
        return sum((w[i] * np.exp(-(slopes([y + dy[i], *grav[i], 0, 0, 1.3], K, L[i]) / np.radians(.6)) ** 2)).sum() for i in range(n))
    ys = np.radians(np.arange(-50, 50.1, .5)); y0 = ys[np.argmax([score(y) for y in ys])]
    P = np.array([[y0 + dy[i], *grav[i], 0, 0, 1.3] for i in range(n)], float)
    for i, j, a, b in pairs:                   # chain initial positions
        if len(a) < 4: continue
        Xa = app(np.linalg.inv(plane_to_img(P[i], K)), a); best = None
        for z in P[i][5] * np.linspace(.75, 1.3, 23):
            Q = P[j].copy(); Q[3:] = 0, 0, z; Xb = app(np.linalg.inv(plane_to_img(Q, K)), b); t = np.median(Xa - Xb, 0); e = np.median(np.abs(Xa - Xb - t))
            if best is None or e < best[0]: best = (e, t, z)
        P[j][3:5], P[j][5] = best[1], best[2]
    keep = [l[np.abs(slopes(P[i], K, l)) < np.radians(1.5)] for i, l in enumerate(L)]
    r = np.random.default_rng(0); sub = []
    for i, j, a, b in pairs: k = r.permutation(len(a))[:400]; sub.append((i, j, a[k], b[k]))
    f = K[0, 0]; hub = lambda e, c: e / np.sqrt(np.sqrt(1 + (e / c) ** 2))
    def res(v):
        Q = P.copy(); Q[0, :3] = v[:3]; Q[1:] = v[3:].reshape(-1, 6); Hi = [np.linalg.inv(plane_to_img(q, K)) for q in Q]; o = []
        for i, j, a, b in sub: o.append(hub(((app(Hi[i], a) - app(Hi[j], b)) * f / 1.3).ravel(), 2) / np.sqrt(len(a)) * 12)
        for i in range(n):
            if len(keep[i]): o.append(hub(slopes(Q[i], K, keep[i]) / np.radians(.15), 2) / np.sqrt(len(keep[i])) * 6)
        o.append(((Q[:, 1:3] - grav) / np.radians(.5)).ravel()); o.append((np.diff(Q[:, 0]) - np.diff(gyro)) / np.radians(.3))
        return np.concatenate(o)
    s = least_squares(res, np.r_[P[0, :3], P[1:].ravel()], x_scale="jac", max_nfev=60)
    P[0, :3] = s.x[:3]; P[1:] = s.x[3:].reshape(-1, 6); return P

def compose(stills, P, K, ppm=800, ylim=None, maxang=50):
    h, w = stills[0].shape[:2]; mid = np.array([[0, h / 2], [w, h / 2], [w / 2, h / 2]], float); G = [plane_to_img(p, K) for p in P]; ext = []
    for p, g in zip(P, G):
        x = app(np.linalg.inv(g), mid)[:2, 0]; m = p[5] * np.tan(np.radians(maxang)); ext.append((max(x.min(), p[3] - m), min(x.max(), p[3] + m)))
    o = np.argsort([(a + b) / 2 for a, b in ext]); x0, x1 = min(e[0] for e in ext), max(e[1] for e in ext); y0, y1 = ylim
    W, H = int((x1 - x0) * ppm), int((y1 - y0) * ppm); T = np.array([[1 / ppm, 0, x0], [0, -1 / ppm, y1], [0, 0, 1]])
    out = None; seams = []
    for i in o:
        M = G[i] @ T; im = cv2.warpPerspective(stills[i], M, (W, H), flags=cv2.INTER_AREA | cv2.WARP_INVERSE_MAP)
        a, b = [int((e - x0) * ppm) for e in ext[i]]; a, b = max(a, 0), min(b, W)
        if out is None: out = np.zeros_like(im); out[:, a:b] = im[:, a:b]; end, last = b, i; continue
        if a >= end: out[:, a:b] = im[:, a:b]; end, last = b, i; continue
        A, B = out[:, a:end].astype(np.float32), im[:, a:end].astype(np.float32); c = np.abs(cv2.blur(A, (5, 5)) - cv2.blur(B, (5, 5))).sum(2)
        xs = x0 + np.arange(a, end) / ppm; c += 60 * np.abs(np.abs(xs - P[last][3]) / P[last][5] - np.abs(xs - P[i][3]) / P[i][5]) + 2
        D = c.copy()
        for y in range(1, H): q = np.pad(D[y - 1], 1, constant_values=1e12); D[y] += np.minimum(np.minimum(q[:-2] + 3, q[1:-1]), q[2:] + 3)
        s = np.zeros(H, int); s[-1] = D[-1].argmin()
        for y in range(H - 2, -1, -1):
            l = max(0, s[y + 1] - 1); s[y] = l + D[y, l:s[y + 1] + 2].argmin()
        for y in range(H): out[y, a + s[y]:b] = im[y, a + s[y]:b]
        seams.append((last, i, x0 + (a + s) / ppm, y1)); end, last = b, i
    return out, seams
