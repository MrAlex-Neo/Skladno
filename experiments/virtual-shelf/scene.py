"""Virtual shelf + pinhole phone camera. Units: metres. Shelf front plane is z=0,
x to the right, y up, the camera stands at z>0 and looks towards -z."""
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont

PPM = 1400  # texture pixels per metre
F = "/System/Library/Fonts/Supplemental/"

def font(name, size): return ImageFont.truetype(F + name, max(6, int(size)))

def label(w, h, color, brand, flavour, vol, dark):
    W, H = max(8, int(w * PPM)), max(8, int(h * PPM))
    im = Image.new("RGB", (W, H), color); d = ImageDraw.Draw(im)
    fg = (255, 255, 255)
    d.rectangle([0, 0, W, H * .16], fill=dark)
    d.rectangle([0, H * .84, W, H], fill=dark)
    d.ellipse([W * .16, H * .45, W * .84, H * .45 + W * .68], fill=fg)
    d.ellipse([W * .26, H * .45 + W * .1, W * .74, H * .45 + W * .58], fill=dark)
    def text(t, cy, maxw, fn, fill):
        s = H * .2
        f = font(fn, s)
        while d.textlength(t, font=f) > maxw and s > 7: s *= .92; f = font(fn, s)
        d.text((W / 2, cy), t, font=f, fill=fill, anchor="mm")
    text(brand, H * .27, W * .9, "Arial Black.ttf", fg)
    text(flavour, H * .38, W * .85, "Arial Bold.ttf", fg)
    text(vol, H * .92, W * .6, "Arial Bold.ttf", fg)
    return np.array(im)[:, :, ::-1].copy()

BRANDS = ["SADOVO", "BAHORI", "ZUMARA", "LEDNIK", "KRONIK", "VELTA"]
FLAV = [("Apple", (60, 150, 60), (25, 85, 35)), ("Orange", (240, 140, 30), (180, 80, 10)),
        ("Cherry", (175, 25, 55), (100, 10, 30)), ("Tomato", (215, 55, 40), (130, 25, 20)),
        ("Lemon", (225, 195, 40), (150, 120, 10)), ("Mint", (40, 160, 160), (10, 90, 95)),
        ("Classic", (45, 60, 140), (20, 25, 75)), ("Berry", (120, 50, 150), (65, 20, 90))]

def rot(yaw, pitch, roll):
    """Camera-to-world rotation. yaw>0 turns right, pitch>0 looks up. Radians."""
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    base = np.array([[1, 0, 0], [0, -1, 0], [0, 0, -1.]])     # image x,y,forward -> world
    Ry = np.array([[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]])
    Rx = np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]])
    Rz = np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return Ry @ Rx @ base @ Rz

def intrinsics(w, h, hfov=53.):
    f = w / 2 / np.tan(np.radians(hfov / 2))
    return np.array([[f, 0, w / 2], [0, f, h / 2], [0, 0, 1.]])

class Shelf:
    def __init__(self, length=4.0, levels=(0.35, 0.72, 1.09, 1.46), seed=1, identical=False, max_setback=.05):
        r = np.random.default_rng(seed)
        self.L, self.levels, self.items, self.r = length, levels, [], r
        pid = 0
        for li, y0 in enumerate(levels):
            x = .03
            while x < length - .12:
                b = BRANDS[r.integers(len(BRANDS))]; fl, col, dk = FLAV[r.integers(len(FLAV))]
                kind = ["box", "can", "box"][r.integers(3)]
                w, h, dep = (.072, .20, .09) if kind == "box" else (.066, .165, .066)
                if r.random() < .35: h *= .8
                n = int(r.integers(9, 15)) if identical else int(r.integers(2, 7))
                sku = f"{b}-{fl}-{kind}-{h:.2f}"
                front = label(w, h, col, b, fl, "1 L" if h > .18 else "0.5 L", dk)
                side = label(dep, h, dk, b, fl, "", col)
                wrap = label(w * np.pi / 2, h, col, b, fl, "0.45 L", dk)
                for _ in range(n):
                    if x + w > length - .02: break
                    if r.random() > .04:                       # 4% empty slots
                        self.items.append(dict(id=pid, sku=sku, x=x + r.normal(0, .001), y=y0, w=w, h=h, d=dep,
                                               z=-float(r.uniform(0, max_setback)), kind=kind, front=front, side=side, wrap=wrap, level=li)); pid += 1
                    x += w + .005
                x += .012
        self.rails = [self._rail(r) for _ in levels]
        g = np.full((400, 400, 3), 196, np.uint8)
        for i in range(0, 400, 40):
            for j in range(0, 400, 40): cv2.circle(g, (i + 20, j + 20), 5, (150, 150, 150), -1)
        self.back = np.tile(g, (4, 10, 1))

    def _rail(self, r):
        im = Image.new("RGB", (int(self.L * PPM), int(.045 * PPM)), (225, 225, 228)); d = ImageDraw.Draw(im); x = .05
        while x < self.L - .1:
            a = x * PPM; d.rectangle([a, 5, a + .062 * PPM, .04 * PPM], fill=(255, 250, 225), outline=(120, 120, 120))
            d.text((a + 5, 10), f"{r.integers(3, 60)} {r.integers(100, 999)}", font=font("Arial Bold.ttf", 25), fill=(20, 20, 20))
            d.text((a + 5, 38), str(r.integers(10**7, 10**8)), font=font("Arial.ttf", 13), fill=(60, 60, 60))
            x += r.uniform(.12, .3)
        return np.array(im)[:, :, ::-1].copy()

    def render(self, C, R, K, size, noise=2.5, blur=0, seed=0):
        W, H = size; img = np.full((H, W, 3), 120, np.uint8); C = np.asarray(C, float)
        def quad(tex, P, shade=1.):
            cam = (np.asarray(P, float) - C) @ R
            if cam[:, 2].min() < .05: return
            p = (cam @ K.T); p = p[:, :2] / p[:, 2:]
            x0, y0 = np.floor(p.min(0)).astype(int) - 1; x1, y1 = np.ceil(p.max(0)).astype(int) + 2
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
            if x1 <= x0 or y1 <= y0: return
            th, tw = tex.shape[:2]
            M = cv2.getPerspectiveTransform(np.float32([[0, 0], [tw, 0], [tw, th], [0, th]]), np.float32(p - [x0, y0]))
            ratio = tw * th / max(1., abs(cv2.contourArea(np.float32(p))))
            t = tex if shade == 1 else np.clip(tex * shade, 0, 255).astype(np.uint8)
            if ratio > 3:                                      # avoid aliasing
                s = 1 / np.sqrt(ratio); t = cv2.resize(t, None, fx=max(s, 4 / tw), fy=max(s, 4 / th), interpolation=cv2.INTER_AREA)
                M = M @ np.diag([tw / t.shape[1], th / t.shape[0], 1.])
            sz = (x1 - x0, y1 - y0)
            w = cv2.warpPerspective(t, M, sz, flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
            m = np.zeros(sz[::-1], np.uint8); cv2.fillConvexPoly(m, np.round((p - [x0, y0]) * 16).astype(np.int32), 255, cv2.LINE_AA, 4)
            a = m[..., None].astype(np.float32) / 255; roi = img[y0:y1, x0:x1]
            roi[:] = (w * a + roi * (1 - a)).astype(np.uint8)
        def strip(tex, P, shade=1., n=16):
            P = np.asarray(P, float); tw = tex.shape[1]
            for k in range(n):
                a, b = k / n, (k + 1) / n; t0 = P[0] + (P[1] - P[0]) * a; t1 = P[0] + (P[1] - P[0]) * b; b0 = P[3] + (P[2] - P[3]) * a; b1 = P[3] + (P[2] - P[3]) * b
                quad(tex if tw < 64 else tex[:, tw * k // n:tw * (k + 1) // n], [t0, t1, b1, b0], shade)
        L = self.L; top = self.levels[-1] + .3
        flat = np.full((8, 8, 3), 205, np.uint8)
        strip(self.back, [[0, top, -.4], [L, top, -.4], [L, .3, -.4], [0, .3, -.4]], .8)
        order = [i for i, y in enumerate(self.levels) if y < C[1]] + [i for i, y in reversed(list(enumerate(self.levels))) if y >= C[1]]
        for li in order:
            y0 = self.levels[li]
            if C[1] > y0: strip(flat, [[0, y0, -.4], [L, y0, -.4], [L, y0, 0], [0, y0, 0]], .85)
            else: strip(flat, [[0, y0 - .045, -.4], [L, y0 - .045, -.4], [L, y0 - .045, 0], [0, y0 - .045, 0]], .45)
            its = sorted([i for i in self.items if i["level"] == li], key=lambda i: -abs(i["x"] + i["w"] / 2 - C[0]))
            for row in (1, 0):
                for i in its:
                    x, y, w, h, d = i["x"], y0, i["w"], i["h"], i["d"]; z = i["z"] - row * (d + .01); sh = .7 if row else 1.
                    if i["kind"] == "box":
                        if C[0] < x: quad(i["side"], [[x, y + h, z - d], [x, y + h, z], [x, y, z], [x, y, z - d]], .8 * sh)
                        if C[0] > x + w: quad(i["side"], [[x + w, y + h, z], [x + w, y + h, z - d], [x + w, y, z - d], [x + w, y, z]], .8 * sh)
                        if C[1] > y + h: quad(flat, [[x, y + h, z - d], [x + w, y + h, z - d], [x + w, y + h, z], [x, y + h, z]], sh)
                        quad(i["front"], [[x, y + h, z], [x + w, y + h, z], [x + w, y, z], [x, y, z]], sh)
                    else:
                        n = 8; a = np.linspace(-np.pi / 2, np.pi / 2, n + 1); rr = w / 2; cx, cz = x + rr, z - rr; tw = i["wrap"].shape[1]
                        for k in sorted(range(n), key=lambda k: -abs(cx + rr * np.sin((a[k] + a[k + 1]) / 2) - C[0]) - 10 * (abs(k - 3.5))):
                            pa, pb = [(cx + rr * np.sin(t), cz + rr * np.cos(t)) for t in (a[k], a[k + 1])]
                            nx, nz = np.sin((a[k] + a[k + 1]) / 2), np.cos((a[k] + a[k + 1]) / 2)
                            if nx * (C[0] - cx) + nz * (C[2] - cz) < 0: continue
                            quad(i["wrap"][:, tw * k // n:tw * (k + 1) // n], [[pa[0], y + h, pa[1]], [pb[0], y + h, pb[1]], [pb[0], y, pb[1]], [pa[0], y, pa[1]]], sh * (.6 + .4 * nz))
            if C[1] <= y0: strip(flat, [[0, y0 - .045, -.4], [L, y0 - .045, -.4], [L, y0 - .045, 0], [0, y0 - .045, 0]], .45)
            strip(self.rails[li], [[0, y0, .002], [L, y0, .002], [L, y0 - .045, .002], [0, y0 - .045, .002]])
        if blur > 1: img = cv2.blur(img, (int(round(blur)), 1))
        if noise:
            n = np.zeros(img.shape, np.int16); cv2.setRNGSeed(int(seed) + 1); cv2.randn(n, 0, noise)
            img = np.clip(img + n, 0, 255).astype(np.uint8)
        return img
