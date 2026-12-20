"""Character assets — recolored MPFB2 assets for Wren's new look.

Builds a few derivative CC0 asset folders next to the originals inside the
portable Blender's MPFB user data (tools/blender/portable/.../mpfb/data), from
the CC0 makehuman_system_assets copies already unpacked there:

  skins/wren_suntan                    warm, lightly tanned skin; freckles, dark eyeliner
  hair/braid01_copper                  braid01 recolored to copper auburn
  hair/elvs_island_princess_copper     community hair pack (Elvaerwyn, CC-BY) recolored copper
  hair/elvs_island_princess_silver     the same hair recolored silver-white
  eyebrows/eyebrow006_auburn           eyebrow006 recolored to auburn
  eyebrows/wren_brows_auburn           Mindfront full brows (CC0) tinted auburn
  eyes/low-poly-green                  low-poly eyes with the pack's green iris material

It also paints the procedural outfit textures (leather grain, embroidered cloth,
steel engraving, embroidered wool) into pipeline/_gen/characters for the Blender
outfit builder.

Run through pipeline/build_assets.py before the characters step, or directly:
  tools/venv/Scripts/python.exe pipeline/generators/character_assets.py

Everything is local and deterministic: the same inputs always give the same
pixels, and no network or account is used.
"""
from __future__ import annotations

import hashlib
import random
import re
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
USER_DATA = ROOT / "tools" / "blender" / "portable" / "extensions" / ".user" / "user_default" / "mpfb" / "data"


# ---- helpers -------------------------------------------------------------------

def _load(path: Path) -> np.ndarray:
    return np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255.0


def _save(arr: np.ndarray, path: Path) -> None:
    img = Image.fromarray(np.clip(arr * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8), "RGB")
    img.save(path)


def _save_normal(hfield: np.ndarray, path: Path, slope: float = 0.38) -> None:
    """Tangent-space normal map (glTF / OpenGL convention) from a tileable height field.
    Normal maps stay at 512 px (2x2 box filter of a 1024 px field) to keep the GLB small."""
    h0 = hfield.shape[0]
    if h0 > 512 and h0 % 512 == 0:
        f = h0 // 512
        hfield = hfield.reshape(512, f, 512, f).mean(axis=(1, 3))
    dx = (np.roll(hfield, -1, axis=1) - np.roll(hfield, 1, axis=1)) * 0.5
    dy = (np.roll(hfield, -1, axis=0) - np.roll(hfield, 1, axis=0)) * 0.5
    g = np.sqrt(dx * dx + dy * dy)
    k = slope / (float(np.percentile(g, 97)) + 1e-6)
    nx = -dx * k
    ny = dy * k
    nz = np.ones_like(hfield)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    arr = np.stack([(nx / ln) * 0.5 + 0.5, (ny / ln) * 0.5 + 0.5, (nz / ln) * 0.5 + 0.5], axis=-1)
    _save(arr, path)


def _smoothstep(a: float, b: float, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _ramp(value: np.ndarray, stops: list[tuple[float, tuple[int, int, int]]]) -> np.ndarray:
    """Map 0..1 luminance-like values through a list of RGB colour stops."""
    xs = [s[0] for s in stops]
    out = np.empty(value.shape + (3,), dtype=np.float32)
    for ch in range(3):
        ys = [s[1][ch] / 255.0 for s in stops]
        out[..., ch] = np.interp(value, xs, ys)
    return out


# ---- skin: warm tan, freckles, dark eyeliner -----------------------------------

def _make_skin() -> None:
    src = USER_DATA / "skins" / "young_caucasian_female2"
    dst = USER_DATA / "skins" / "wren_suntan"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src / "young_caucasian_female2.thumb", dst / "wren_suntan.thumb")

    mat = (src / "young_caucasian_female2.mhmat").read_text(encoding="utf-8")
    mat = mat.replace("name young_caucasian_female2", "name wren_suntan", 1)
    mat = mat.replace("diffuseTexture young_lightskinned_female_diffuse2.png", "diffuseTexture wren_suntan_diffuse.png", 1)
    assert "wren_suntan_diffuse.png" in mat
    (dst / "wren_suntan.mhmat").write_text(mat, encoding="utf-8")

    rgb = _load(src / "young_lightskinned_female_diffuse2.png")
    h, w = rgb.shape[:2]

    # 1. Warm, lightly tanned skin: pull the fair pink base toward a warm tan.
    rgb = rgb * np.array([0.95, 0.855, 0.755], dtype=np.float32)
    rgb = np.clip(rgb, 0.0, 1.0)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    # The face island sits sideways on this atlas: forehead toward -X, chin
    # toward +X, face centre line at y = 1063 (texture pixels, 2048 base).
    sx, sy = w / 2048.0, h / 2048.0
    px, py = xx / sx, yy / sy

    # 2. Dark eyeliner: a soft ring round each eye, heavier on the upper lid,
    #    with a small wing at the outer corner.
    liner = np.zeros((h, w), dtype=np.float32)
    for cx, cy, outer in ((1721.0, 968.0, -1.0), (1721.0, 1130.0, 1.0)):
        u = (cx - px) / 19.0          # + toward the forehead (upper lid side)
        v = (py - cy) / 25.0          # + toward the chin
        r = np.sqrt(u * u + v * v)
        ring = _smoothstep(0.90, 1.02, r) * (1.0 - _smoothstep(1.07, 1.36, r))
        upper = 0.28 + 0.72 * _smoothstep(-0.35, 0.55, u)
        liner = np.maximum(liner, ring * upper)
        # Wing at the outer corner, angled up and out.
        wx, wy = (cx - 13.0), (cy + outer * 25.0)
        ddx, ddy = px - wx, py - wy
        ax, ay = -0.55, outer * 0.83      # along the wing: out and up
        along = ddx * ax + ddy * ay
        across = -ddx * ay + ddy * ax
        wm = np.sqrt((along / 12.0) ** 2 + (across / 3.4) ** 2)
        liner = np.maximum(liner, 0.80 * (1.0 - _smoothstep(0.45, 1.0, wm)))
    liner_col = np.array([0.13, 0.075, 0.065], dtype=np.float32)
    la = (liner * 0.80)[..., None]
    rgb = rgb * (1.0 - la) + liner_col * la

    # 3. Slight rose on the lips.
    lu, lv = (px - 1868.0) / 26.0, (py - 1070.0) / 40.0
    lips = 1.0 - _smoothstep(0.72, 1.0, np.sqrt(lu * lu + lv * lv))
    lc = np.array([0.72, 0.36, 0.33], dtype=np.float32)
    lm = (lips * 0.30)[..., None]
    rgb = rgb * (1.0 - lm) + lc * lm

    # 4. Freckles: soft dots across the nose bridge and the upper cheeks.
    rng = random.Random(7)
    freck = np.zeros((h, w), dtype=np.float32)
    clusters = [
        (1758.0, 1063.0, 10.0, 16.0, 22),   # nose bridge
        (1778.0, 990.0, 26.0, 34.0, 34),    # cheek, eye-lower side
        (1778.0, 1138.0, 26.0, 34.0, 34),   # cheek, other side
        (1735.0, 1040.0, 8.0, 12.0, 6),
        (1735.0, 1090.0, 8.0, 12.0, 6),
    ]
    for cx, cy, sdx, sdy, count in clusters:
        for _ in range(count):
            dx = rng.gauss(0.0, sdx)
            dy = rng.gauss(0.0, sdy)
            x, y = cx + dx, cy + dy
            # Keep freckles off the eyes, nostrils and lips.
            skip = False
            for ex, ey in ((1721.0, 968.0), (1721.0, 1130.0)):
                if ((x - ex) / 29.0) ** 2 + ((y - ey) / 36.0) ** 2 < 1.0:
                    skip = True
            if 1836.0 < x < 1902.0 and 1022.0 < y < 1118.0:
                skip = True
            if (x - 1790.0) ** 2 + (y - 1048.0) ** 2 < 15.0 ** 2 or (x - 1793.0) ** 2 + (y - 1080.0) ** 2 < 15.0 ** 2:
                skip = True
            if skip:
                continue
            rad = rng.uniform(1.5, 3.4)
            alpha = rng.uniform(0.10, 0.30)
            x0, x1 = int((x - rad * 2.2) * sx), int((x + rad * 2.2) * sx) + 1
            y0, y1 = int((y - rad * 2.2) * sy), int((y + rad * 2.2) * sy) + 1
            x0, y0 = max(x0, 0), max(y0, 0)
            x1, y1 = min(x1, w), min(y1, h)
            if x1 <= x0 or y1 <= y0:
                continue
            lx = (np.arange(x0, x1, dtype=np.float32)[None, :] / sx) - x
            ly = (np.arange(y0, y1, dtype=np.float32)[:, None] / sy) - y
            d2 = (lx * lx + ly * ly) / (rad * rad)
            freck[y0:y1, x0:x1] = np.maximum(freck[y0:y1, x0:x1], alpha * np.exp(-d2 * 1.3))
    fcol = np.array([0.42, 0.215, 0.12], dtype=np.float32)
    fa = freck[..., None]
    rgb = rgb * (1.0 - fa) + fcol * fa

    _save(rgb, dst / "wren_suntan_diffuse.png")


# ---- hair recolors ---------------------------------------------------------------

COPPER = [
    (0.00, (30, 15, 9)),
    (0.30, (92, 44, 21)),
    (0.60, (148, 72, 34)),
    (0.82, (196, 106, 56)),
    (1.00, (226, 144, 88)),
]
SILVER = [
    (0.00, (34, 34, 42)),
    (0.28, (104, 106, 118)),
    (0.58, (170, 174, 186)),
    (0.84, (222, 225, 234)),
    (1.00, (246, 247, 252)),
]


def _recolor_hair(src_folder: str, dst_folder: str, stops: list, amount: float = 0.40) -> None:
    """Copy an MPFB hair asset folder and recolor its RGBA diffuse map."""
    src = USER_DATA / "hair" / src_folder
    dst = USER_DATA / "hair" / dst_folder
    dst.mkdir(parents=True, exist_ok=True)
    for path in sorted(src.iterdir()):
        if path.suffix.lower() in (".obj", ".thumb"):
            shutil.copyfile(path, dst / path.name)

    mhclo_src = next(src.glob("*.mhclo"))
    mhmat_src = next(src.glob("*.mhmat"))
    mhmat = mhmat_src.read_text(encoding="utf-8")
    tex_old = next(line.split()[1] for line in mhmat.splitlines() if line.startswith("diffuseTexture "))
    tex_new = f"{dst_folder}_diffuse.png"
    assert tex_old in mhmat
    mhmat = mhmat.replace(f"diffuseTexture {tex_old}", f"diffuseTexture {tex_new}", 1)
    # The material name becomes the Godot material name: keep the folder name so
    # Bard.gd can find it ("hair" in the name).
    mhmat = re.sub(r"(?m)^name .*$", f"name {dst_folder}", mhmat, count=1)
    (dst / f"{dst_folder}.mhmat").write_text(mhmat, encoding="utf-8")

    mhclo = mhclo_src.read_text(encoding="utf-8")
    assert f"material {mhmat_src.name}" in mhclo
    mhclo = mhclo.replace(f"material {mhmat_src.name}", f"material {dst_folder}.mhmat", 1)
    # Fresh uuid so MPFB does not treat the copy as the source asset.
    old_uuid = next(line.split()[1] for line in mhclo.splitlines() if line.startswith("uuid "))
    digest = hashlib.md5(dst_folder.encode("utf-8")).hexdigest()
    new_uuid = f"{digest[:8]}-{digest[8:12]}-{digest[12:16]}-{digest[16:20]}-{digest[20:32]}"
    mhclo = mhclo.replace(old_uuid, new_uuid, 1)
    (dst / f"{dst_folder}.mhclo").write_text(mhclo, encoding="utf-8")

    im = Image.open(src / tex_old).convert("RGBA")
    arr = np.asarray(im, dtype=np.float32) / 255.0
    rgb = arr[..., :3]
    lum = rgb[..., 0] * 0.30 + rgb[..., 1] * 0.56 + rgb[..., 2] * 0.14
    t = np.clip(lum / amount, 0.0, 1.0)
    out = np.concatenate([_ramp(t, stops), arr[..., 3:4]], axis=-1)
    Image.fromarray(np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGBA").save(dst / tex_new)


def _make_hair() -> None:
    _recolor_hair("braid01", "braid01_copper", COPPER, 0.40)
    # Elvaerwyn's "Island Princess" (hair02 pack, CC-BY 4.0): hair gathered high
    # with long loose waves and face-framing locks.
    _recolor_hair("elvs_island_princess_hair", "elvs_island_princess_copper", COPPER, 0.42)
    _recolor_hair("elvs_island_princess_hair", "elvs_island_princess_silver", SILVER, 0.42)


# ---- eyebrows: auburn ----------------------------------------------------------

def _make_brows() -> None:
    src = USER_DATA / "eyebrows" / "eyebrow006"
    dst = USER_DATA / "eyebrows" / "eyebrow006_auburn"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("eyebrow006.obj", "eyebrow006.thumb"):
        shutil.copyfile(src / name, dst / name)

    mhmat = (src / "eyebrow006.mhmat").read_text(encoding="utf-8")
    mhmat = mhmat.replace("name eyebrow006", "name eyebrow006_auburn", 1)
    mhmat = mhmat.replace("diffuseTexture eyebrow006.png", "diffuseTexture eyebrow006_auburn.png", 1)
    mhmat = mhmat.replace("bumpTexture eyebrow006.png", "bumpTexture eyebrow006_auburn.png", 1)
    assert "eyebrow006_auburn.png" in mhmat
    (dst / "eyebrow006_auburn.mhmat").write_text(mhmat, encoding="utf-8")

    mhclo = (src / "eyebrow006.mhclo").read_text(encoding="utf-8")
    assert "material eyebrow006.mhmat" in mhclo
    mhclo = mhclo.replace("uuid bb953a1a-db43-44db-a0ad-ed8a5d6000c9", "uuid bb953a1a-db43-44db-a0ad-ed8a5d6000ca", 1)
    mhclo = mhclo.replace("material eyebrow006.mhmat", "material eyebrow006_auburn.mhmat", 1)
    (dst / "eyebrow006_auburn.mhclo").write_text(mhclo, encoding="utf-8")

    im = Image.open(src / "eyebrow006.png").convert("RGBA")
    arr = np.asarray(im, dtype=np.float32) / 255.0
    rgb = arr[..., :3]
    lum = rgb[..., 0] * 0.30 + rgb[..., 1] * 0.59 + rgb[..., 2] * 0.11
    auburn = _ramp(np.clip(lum, 0.0, 1.0), [
        (0.00, (30, 14, 8)),
        (0.35, (82, 38, 18)),
        (0.70, (130, 62, 30)),
        (1.00, (166, 88, 44)),
    ])
    # Bold brows: dilate the stroke mask (max filter over a small window) so the
    # brow line reads thicker and fuller, then tint it auburn.
    a = arr[..., 3]
    dil = a.copy()
    for dx, dy in ((-3, 0), (3, 0), (0, -2), (0, 2), (-2, -1), (2, -1), (-2, 1), (2, 1), (-1, -2), (1, -2), (-1, 2), (1, 2)):
        dil = np.maximum(dil, np.roll(np.roll(a, dy, axis=0), dx, axis=1))
    alpha = np.clip(dil[..., None] * 1.15, 0.0, 1.0)
    auburn = _ramp(np.clip(lum * 0.9, 0.0, 1.0), [
        (0.00, (28, 13, 7)),
        (0.35, (70, 32, 15)),
        (0.70, (108, 50, 24)),
        (1.00, (140, 72, 34)),
    ])
    out = np.concatenate([auburn, alpha], axis=-1)
    Image.fromarray(np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGBA").save(dst / "eyebrow006_auburn.png")

    # Full, hair-textured brows (eyebrows01 pack, Mindfront, CC0), tinted auburn.
    src = USER_DATA / "eyebrows" / "mindfront_eyebrows_06"
    dst = USER_DATA / "eyebrows" / "wren_brows_auburn"
    dst.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src / "mind_eyebrows_06.obj", dst / "mind_eyebrows_06.obj")
    shutil.copyfile(src / "mindfront_eyebrows_06.thumb", dst / "wren_brows_auburn.thumb")
    mhmat = (src / "mind_eyebrows_06.mhmat").read_text(encoding="utf-8")
    assert "diffuseColor  0 0 0" in mhmat
    mhmat = mhmat.replace("name mind_eyebrows_06", "name wren_brows_auburn", 1)
    mhmat = mhmat.replace("diffuseColor  0 0 0", "diffuseColor  0.205 0.055 0.018", 1)
    (dst / "wren_brows_auburn.mhmat").write_text(mhmat, encoding="utf-8")
    mhclo = (src / "mindfront_eyebrows_06.mhclo").read_text(encoding="utf-8")
    assert "material mind_eyebrows_06.mhmat" in mhclo
    mhclo = mhclo.replace("material mind_eyebrows_06.mhmat", "material wren_brows_auburn.mhmat", 1)
    mhclo = mhclo.replace("uuid 9d0f5259-97e1-4868-bd6f-22c2dac77ba4", "uuid 9d0f5259-97e1-4868-bd6f-22c2dac77bb1", 1)
    (dst / "wren_brows_auburn.mhclo").write_text(mhclo, encoding="utf-8")


# ---- eyes: green iris material --------------------------------------------------

def _make_eyes() -> None:
    src = USER_DATA / "eyes" / "low-poly"
    dst = USER_DATA / "eyes" / "low-poly-green"
    dst.mkdir(parents=True, exist_ok=True)
    for name in ("low-poly.obj", "low-poly.thumb"):
        shutil.copyfile(src / name, dst / name)
    mhclo = (src / "low-poly.mhclo").read_text(encoding="utf-8")
    assert "material ../materials/brown.mhmat" in mhclo
    mhclo = mhclo.replace("uuid 1cc97a30-85a1-42e6-a9f7-b3e753732baa", "uuid 1cc97a30-85a1-42e6-a9f7-b3e753732bad", 1)
    mhclo = mhclo.replace("material ../materials/brown.mhmat", "material ../materials/green.mhmat", 1)
    (dst / "low-poly.mhclo").write_text(mhclo, encoding="utf-8")


# ---- procedural outfit textures ------------------------------------------------

OUTFIT_TEX = ROOT / "pipeline" / "_gen" / "characters"


def _tile_noise(h: int, w: int, seed: int, passes: int = 3, cx: float = 1.0, cy: float = 1.0) -> np.ndarray:
    """Smooth, tileable zero-mean noise (-~1..1)."""
    rng = np.random.default_rng(seed)
    n = rng.random((h, w)).astype(np.float32)
    for _ in range(passes):
        acc = n.copy()
        for dy, dx, k in ((1, 0, cx), (-1, 0, cx), (0, 1, cy), (0, -1, cy)):
            acc += k * np.roll(n, (dy, dx), axis=(0, 1))
        n = acc / (1.0 + 2.0 * cx + 2.0 * cy)
    n -= n.mean()
    return n / (np.abs(n).max() + 1e-6)


def _finish(rgb: np.ndarray, im_ss: Image.Image | None, ss: int) -> np.ndarray:
    """Blend a supersampled RGBA ornament drawing over an RGB float base."""
    if im_ss is None:
        return rgb
    small = im_ss.resize((rgb.shape[1], rgb.shape[0]), Image.LANCZOS)
    over = np.asarray(small, dtype=np.float32) / 255.0
    a = over[..., 3:4]
    return rgb * (1.0 - a) + over[..., :3] * a


def _make_outfit_textures() -> None:
    OUTFIT_TEX.mkdir(parents=True, exist_ok=True)
    px = np.arange(1024, dtype=np.float32)

    # 1. Wine wool skirt with a golden embroidered hem band (image top = hem).
    h = w = 1024
    base = np.empty((h, w, 3), dtype=np.float32)
    base[:] = np.array([0.285, 0.085, 0.105], dtype=np.float32)
    xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    weave = 0.030 * np.sin(xx * 2.0 * np.pi * 128.0 / w) + 0.022 * np.sin((xx + yy) * 2.0 * np.pi * 64.0 / w)
    mott = _tile_noise(h, w, 11, 6) * 0.09 + _tile_noise(h, w, 12, 2) * 0.035
    base *= (1.0 + weave + mott)[..., None]
    # Slightly darker woven band under the embroidery.
    base[18:160, :, :] *= 0.80
    ss = 2
    orn = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(orn)
    gold = (206, 160, 86, 235)
    pale = (228, 204, 150, 215)
    deep = (120, 44, 40, 220)
    d.rectangle([0, 24 * ss, w * ss, 32 * ss], fill=gold)
    d.rectangle([0, 40 * ss, w * ss, 43 * ss], fill=pale)
    d.rectangle([0, 146 * ss, w * ss, 154 * ss], fill=gold)
    d.rectangle([0, 134 * ss, w * ss, 137 * ss], fill=pale)
    for k in range(16):
        cx = (k * 64 + 32) * ss
        cy = 90 * ss
        r = 24 * ss
        d.polygon([(cx - r, cy), (cx, cy - r), (cx + r, cy), (cx, cy + r)], fill=deep, outline=gold, width=4 * ss)
        r2 = 10 * ss
        d.polygon([(cx - r2, cy), (cx, cy - r2), (cx + r2, cy), (cx, cy + r2)], fill=gold)
        for sx in (-32, 32):
            bx = (k * 64 + 32 + sx) * ss
            d.ellipse([bx - 6 * ss, cy - 6 * ss, bx + 6 * ss, cy + 6 * ss], fill=pale)
            # tiny leaf accents between diamonds
            d.line([(bx, cy - 15 * ss), (bx, cy + 15 * ss)], fill=gold, width=2 * ss)
    _save(_finish(base, orn, ss), OUTFIT_TEX / "skirt_wine.png")

    # 2. Dark leather (vest, bracers, pouch).
    h = w = 512
    base = np.empty((h, w, 3), dtype=np.float32)
    base[:] = np.array([0.165, 0.100, 0.062], dtype=np.float32)
    mott = _tile_noise(h, w, 21, 7) * 0.16 + _tile_noise(h, w, 22, 2) * 0.06 + _tile_noise(h, w, 23, 1, 1.0, 0.2) * 0.045
    base *= (1.0 + mott)[..., None]
    _save(base, OUTFIT_TEX / "leather_dark.png")

    # 3. Grey embroidered linen for the camisole (tileable around the body).
    h = w = 512
    base = np.empty((h, w, 3), dtype=np.float32)
    base[:] = np.array([0.43, 0.41, 0.39], dtype=np.float32)
    xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    cloth = 0.035 * np.sin(xx * 2.0 * np.pi * 64.0 / w) + 0.030 * np.sin(yy * 2.0 * np.pi * 64.0 / h)
    mott = _tile_noise(h, w, 31, 5) * 0.07
    base *= (1.0 + cloth + mott)[..., None]
    ss = 2
    orn = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(orn)
    gold = (202, 168, 104, 225)
    cream = (232, 222, 200, 220)
    sage = (112, 132, 108, 215)
    rose = (158, 104, 92, 210)
    cell = 64
    for gy in range(8):
        for gx in range(8):
            cx, cy = (gx * cell + 32) * ss, (gy * cell + 32) * ss
            wrapped = [(cx + ox * w * ss, cy + oy * h * ss) for ox in (-1, 0, 1) for oy in (-1, 0, 1)] if (gx in (0, 7) or gy in (0, 7)) else [(cx, cy)]
            for (wx, wy) in wrapped:
                if (gx + gy) % 2 == 0:
                    # four-petal flower with gold centre
                    for ang in range(0, 360, 90):
                        ex = wx + int(10 * ss * np.cos(np.radians(ang)))
                        ey = wy + int(10 * ss * np.sin(np.radians(ang)))
                        col = sage if ((gx * 3 + gy) % 3) else rose
                        d.ellipse([ex - 7 * ss, ey - 7 * ss, ex + 7 * ss, ey + 7 * ss], fill=col)
                    d.ellipse([wx - 5 * ss, wy - 5 * ss, wx + 5 * ss, wy + 5 * ss], fill=gold)
                else:
                    # small lozenge with dots
                    r = 9 * ss
                    d.polygon([(wx - r, wy), (wx, wy - r), (wx + r, wy), (wx, wy + r)], outline=cream, width=2 * ss)
                    for ang in (45, 135, 225, 315):
                        ex = wx + int(17 * ss * np.cos(np.radians(ang)))
                        ey = wy + int(17 * ss * np.sin(np.radians(ang)))
                        d.ellipse([ex - 3 * ss, ey - 3 * ss, ex + 3 * ss, ey + 3 * ss], fill=gold)
    _save(_finish(base, orn, ss), OUTFIT_TEX / "cloth_grey.png")

    # 4. Brown leather belt with stitched edges.
    w, h = 512, 128
    base = np.empty((h, w, 3), dtype=np.float32)
    base[:] = np.array([0.33, 0.195, 0.095], dtype=np.float32)
    mott = _tile_noise(h, w, 41, 6) * 0.15 + _tile_noise(h, w, 42, 1, 1.0, 0.2) * 0.06
    base *= (1.0 + mott)[..., None]
    ss = 2
    orn = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(orn)
    stitch = (226, 204, 160, 225)
    groove = (64, 34, 16, 190)
    d.line([(0, 10 * ss), (w * ss, 10 * ss)], fill=groove, width=3 * ss)
    d.line([(0, (h - 10) * ss), (w * ss, (h - 10) * ss)], fill=groove, width=3 * ss)
    for y in (20, h - 20):
        for x in range(0, w, 24):
            d.line([((x + 4) * ss, y * ss), ((x + 16) * ss, y * ss)], fill=stitch, width=4 * ss)
    _save(_finish(base, orn, ss), OUTFIT_TEX / "belt_brown.png")

    # 5. Engraved pauldron steel: polar map (u = angle, v = ring).
    h = w = 512
    base = np.empty((h, w, 3), dtype=np.float32)
    base[:] = np.array([0.30, 0.325, 0.375], dtype=np.float32)
    brush = _tile_noise(h, w, 51, 2, 0.15, 1.0) * 0.10 + _tile_noise(h, w, 52, 6) * 0.07
    base *= (1.0 + brush)[..., None]
    ss = 2
    W = w * ss
    orn = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    d = ImageDraw.Draw(orn)
    gold = (214, 172, 92, 235)
    pale = (236, 214, 158, 150)
    shadow = (20, 22, 28, 170)
    cx = cy = W // 2
    for r, wd, col in ((W * 0.46, 10 * ss, shadow), (W * 0.46, 5 * ss, gold), (W * 0.30, 8 * ss, shadow), (W * 0.30, 4 * ss, gold), (W * 0.095, 5 * ss, gold)):
        d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=col, width=wd)
    # Eight scroll petals between the rings.
    for k in range(8):
        ang = np.radians(k * 45.0)
        for rr, span, col in ((W * 0.38, 13, gold), (W * 0.22, 12, pale)):
            ex, ey = cx + rr * np.cos(ang), cy + rr * np.sin(ang)
            rad = W * 0.062
            d.arc([ex - rad, ey - rad, ex + rad, ey + rad], start=int(np.degrees(ang) - 140), end=int(np.degrees(ang) + 140), fill=col, width=3 * ss)
        # radial link with a dot
        rr = W * 0.085
        ex, ey = cx + rr * np.cos(ang), cy + rr * np.sin(ang)
        d.ellipse([ex - 7 * ss, ey - 7 * ss, ex + 7 * ss, ey + 7 * ss], fill=gold)
    d.ellipse([cx - W * 0.035, cy - W * 0.035, cx + W * 0.035, cy + W * 0.035], fill=gold)
    _save(_finish(base, orn, ss), OUTFIT_TEX / "steel_engraved.png")

    # 6. Rogue leather: dark umber hide with grain, pores, soft creases, stitched
    #    panel seams, scuffs, scrapes, dirt, a stitched repair patch and lighter
    #    worn leather where it is rubbed (jacket, bracers, guard, boots).
    #    Normal: grain, pores, creases, seams, patch edge.
    h = w = 1024
    xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    col = np.array([0.205, 0.135, 0.090], dtype=np.float32)
    mott = _tile_noise(h, w, 61, 9) * 0.15 + _tile_noise(h, w, 62, 3) * 0.08
    grain = _tile_noise(h, w, 63, 1) * 0.085 + _tile_noise(h, w, 64, 1, 1.0, 0.3) * 0.07
    crease1 = 0.034 * np.sin(yy * 2.0 * np.pi * 16.0 / h + 6.0 * _tile_noise(h, w, 65, 3))
    crease2 = 0.022 * np.sin((xx * 0.6 + yy) * 2.0 * np.pi * 11.0 / h + 5.0 * _tile_noise(h, w, 68, 3))
    seam = np.zeros((h, w), dtype=np.float32)
    stitch = np.zeros((h, w), dtype=np.float32)
    for sx in (w // 4, 3 * w // 4):
        seam += np.exp(-((xx - sx) / 2.0) ** 2) * 0.9
        seam += np.exp(-(((xx - sx) / 7.0) ** 2 + ((yy - 2.0) / 2.0) ** 2)) * 0.35
        for row in range(6, h, 18):
            stitch += np.exp(-(((xx - sx - 5.0) / 2.6) ** 2 + ((yy - row) / 2.0) ** 2)) * 0.9
            stitch += np.exp(-(((xx - sx + 5.0) / 2.6) ** 2 + ((yy - row + 6) / 2.0) ** 2)) * 0.9
    # A stitched repair patch (the texture tiles twice round the body).
    cx0, cx1, cy0, cy1 = 0.56 * w, 0.76 * w, 0.60 * h, 0.74 * h
    patch = ((xx >= cx0) & (xx <= cx1) & (yy >= cy0) & (yy <= cy1)).astype(np.float32)
    d_edge = np.minimum(np.minimum(xx - cx0, cx1 - xx), np.minimum(yy - cy0, cy1 - yy))
    p_edge = np.exp(-(d_edge / 2.2) ** 2) * patch
    dash = (0.5 + 0.5 * np.sign(np.sin((xx + yy) * 2.0 * np.pi / 14.0))).astype(np.float32)
    p_stitch = np.exp(-((d_edge - 6.0) / 2.0) ** 2) * patch * (0.35 + 0.65 * dash)
    scuff = np.clip(_tile_noise(h, w, 66, 4) * 1.6 - 0.55, 0.0, 1.0) * 0.38
    scrape = np.clip(_tile_noise(h, w, 69, 2, 3.0, 0.25) * 1.5 - 0.62, 0.0, 1.0) * 0.55
    dirt = np.clip(-_tile_noise(h, w, 70, 6) * 1.3 - 0.35, 0.0, 1.0) * 0.35
    light = 1.0 + mott + grain + crease1 + crease2 + scuff - seam * 0.45 - dirt * 0.5
    base = col * np.clip(light, 0.25, 2.2)[..., None]
    worn = np.clip(scuff + scrape + p_edge * 0.3, 0.0, 1.0)[..., None] * 0.55
    tan = np.array([0.40, 0.285, 0.185], dtype=np.float32)
    base = base * (1.0 - worn) + tan * worn
    base += seam[..., None] * np.array([0.050, 0.032, 0.020], dtype=np.float32)
    patch_col = np.array([0.105, 0.068, 0.044], dtype=np.float32)
    base = base * (1.0 - patch[..., None] * 0.22) + patch_col * patch[..., None] * 0.22
    thread = np.array([0.52, 0.42, 0.28], dtype=np.float32)
    st = np.clip(stitch * 0.8 + p_stitch, 0.0, 1.0)[..., None] * 0.75
    base = base * (1.0 - st) + thread * st
    _save(base, OUTFIT_TEX / "leather_rogue.png")
    height = (mott * 0.28 + grain * 0.55 + crease1 * 0.55 + crease2 * 0.45 - seam * 0.9
              - p_edge * 0.8 + patch * 0.25 - scrape * 0.3 + _tile_noise(h, w, 67, 2) * 0.35)
    _save_normal(height, OUTFIT_TEX / "leather_rogue_n.png", 0.50)

    # 7. Olive twill leggings: strong diagonal twill ribs, thread fuzz, wear patches,
    #    sun-faded spots, dirt and horizontal wear wrinkles at knees and thighs.
    col = np.array([0.245, 0.215, 0.150], dtype=np.float32)
    ribs = np.sin((xx + yy) * 2.0 * np.pi * 128.0 / w)
    ribs_h = np.sin((xx + yy) * 4.0 * np.pi * 128.0 / w)
    cross = np.sin(xx * 2.0 * np.pi * 128.0 / w)
    thread = _tile_noise(h, w, 73, 1) * 0.055
    fuzz = _tile_noise(h, w, 76, 1, 1.0, 0.4) * 0.045
    wear = _tile_noise(h, w, 71, 7) * 0.13 + _tile_noise(h, w, 72, 2) * 0.06
    fade = np.clip(_tile_noise(h, w, 77, 5) * 1.5 - 0.15, 0.0, 1.0) * 0.30
    dirt = np.clip(-_tile_noise(h, w, 78, 6) * 1.4 - 0.25, 0.0, 1.0) * 0.35
    wrinkle = 0.030 * np.sin(yy * 2.0 * np.pi * 22.0 / h + 5.0 * _tile_noise(h, w, 79, 3))
    base = col * np.clip(1.0 + 0.10 * ribs + 0.035 * ribs_h + 0.03 * cross + thread + fuzz + wear + wrinkle
                         - dirt * 0.45, 0.25, 2.2)[..., None]
    light_col = np.array([0.36, 0.325, 0.235], dtype=np.float32)
    base = base * (1.0 - fade[..., None] * 0.5) + light_col * fade[..., None] * 0.5
    _save(base, OUTFIT_TEX / "twill_olive.png")
    height = (0.24 * ribs + 0.10 * ribs_h + 0.08 * cross + _tile_noise(h, w, 74, 1) * 0.30
              + _tile_noise(h, w, 75, 3) * 0.25 + wrinkle * 2.2 + fuzz * 1.5)
    _save_normal(height, OUTFIT_TEX / "twill_olive_n.png", 0.46)

    # 8. Bone linen: warm oat cloth, coarse plain weave with slubs, stains, creases.
    col = np.array([0.590, 0.515, 0.385], dtype=np.float32)
    warp = np.sin(xx * 2.0 * np.pi * 144.0 / w)
    weft = np.sin(yy * 2.0 * np.pi * 144.0 / h)
    slub = _tile_noise(h, w, 83, 2, 3.0, 0.5) * 0.07 + _tile_noise(h, w, 86, 2, 0.4, 3.0) * 0.045
    mott = _tile_noise(h, w, 81, 6) * 0.09 + _tile_noise(h, w, 82, 2) * 0.05
    stain = np.clip(-_tile_noise(h, w, 87, 6) * 1.4 - 0.25, 0.0, 1.0) * 0.35
    crease = 0.028 * np.sin(yy * 2.0 * np.pi * 18.0 / h + 5.0 * _tile_noise(h, w, 88, 3))
    base = col * (1.0 + 0.055 * warp + 0.055 * weft + slub + mott + crease - stain * 0.35)[..., None]
    _save(base, OUTFIT_TEX / "linen_bone.png")
    height = (0.30 * warp + 0.30 * weft + _tile_noise(h, w, 84, 1) * 0.24
              + _tile_noise(h, w, 85, 2, 3.0, 0.5) * 0.34 + crease * 2.0 + slub * 1.2)
    _save_normal(height, OUTFIT_TEX / "linen_bone_n.png", 0.46)

    # 9. Dusk wool: charcoal-brown felted wool with fuzzy nap, pilling and a faint weave.
    col = np.array([0.128, 0.115, 0.102], dtype=np.float32)
    weave = np.sin(xx * 2.0 * np.pi * 96.0 / w) + np.sin(yy * 2.0 * np.pi * 96.0 / h)
    twill = np.sin((xx + yy) * 2.0 * np.pi * 160.0 / w) * 0.5
    fuzz = _tile_noise(h, w, 93, 1) * 0.12
    fuzz2 = _tile_noise(h, w, 96, 1, 0.4, 1.0) * 0.07
    mott = _tile_noise(h, w, 91, 8) * 0.18 + _tile_noise(h, w, 92, 3) * 0.09
    pills = np.clip(_tile_noise(h, w, 97, 2, 1.5, 1.5) * 1.8 - 0.55, 0.0, 1.0) * 0.5
    base = col * np.clip(1.0 + 0.030 * weave + 0.020 * twill + fuzz + fuzz2 + mott + pills * 0.35, 0.3, 2.2)[..., None]
    _save(base, OUTFIT_TEX / "wool_dusk.png")
    height = (0.14 * weave + 0.10 * twill + 0.45 * fuzz + 0.30 * fuzz2 + _tile_noise(h, w, 94, 2) * 0.45
              + _tile_noise(h, w, 95, 4) * 0.25 + pills * 0.5)
    _save_normal(height, OUTFIT_TEX / "wool_dusk_n.png", 0.42)

    # 10. Dark wrap cloth: umber-charcoal basket weave with slub yarns, fuzz, stains
    #     and pale frayed threads (wrap top, sleeves).
    col = np.array([0.160, 0.136, 0.115], dtype=np.float32)
    a1 = np.sin((xx + yy) * 2.0 * np.pi * 112.0 / w)
    a2 = np.sin((xx - yy) * 2.0 * np.pi * 112.0 / w)
    slub = _tile_noise(h, w, 103, 1, 3.0, 0.35) * 0.07 + _tile_noise(h, w, 106, 2, 0.3, 3.0) * 0.05
    fuzz = _tile_noise(h, w, 107, 1) * 0.06
    mott = _tile_noise(h, w, 101, 7) * 0.13 + _tile_noise(h, w, 102, 2) * 0.06
    stain = np.clip(-_tile_noise(h, w, 108, 6) * 1.4 - 0.2, 0.0, 1.0) * 0.35
    fray = np.clip(_tile_noise(h, w, 109, 2, 3.0, 0.4) * 1.5 - 0.55, 0.0, 1.0) * 0.45
    base = col * np.clip(1.0 + 0.090 * a1 + 0.050 * a2 + slub + fuzz + mott - stain * 0.4, 0.25, 2.2)[..., None]
    pale = np.array([0.30, 0.26, 0.215], dtype=np.float32) * 0.75
    base = base * (1.0 - fray[..., None] * 0.55) + pale * fray[..., None] * 0.55
    _save(base, OUTFIT_TEX / "cloth_wrap.png")
    height = (0.28 * a1 + 0.26 * a2 + _tile_noise(h, w, 104, 1) * 0.28 + _tile_noise(h, w, 105, 3) * 0.28
              + fuzz * 1.6 + slub * 1.2)
    _save_normal(height, OUTFIT_TEX / "cloth_wrap_n.png", 0.46)

    # 11. Eyelid: skin-tone cap with the dark lash band along the top edge (v = 1);
    #     used by _build_eyelids for the moving upper eyelids (blinking).
    ew, eh = 128, 64
    rows = (np.arange(eh, dtype=np.float32)[:, None] / (eh - 1.0))
    cols = (np.arange(ew, dtype=np.float32)[None, :] / (ew - 1.0))
    # v = 1 (top row) is the lash edge; downward the skin lightens then darkens to the crease.
    skin = _ramp(np.clip(rows * 1.45, 0.0, 1.0), [(0.0, (214, 160, 122)), (0.42, (205, 150, 112)),
                                                    (0.75, (192, 135, 98)), (1.0, (176, 120, 86))])
    skin = np.broadcast_to(skin, (eh, ew, 3)).astype(np.float32).copy()
    noise = _tile_noise(eh, ew, 111, 2) * 0.035 + _tile_noise(eh, ew, 112, 1) * 0.02
    skin *= (1.0 + noise)[..., None]
    lash_w = 0.085 + 0.030 * np.sin(cols * np.pi) + 0.012 * np.sin(cols * 23.0)
    lash = np.clip((lash_w - rows) / 0.022, 0.0, 1.0)[..., None]
    lash_soft = np.clip((lash_w + 0.045 - rows) / 0.05, 0.0, 1.0)[..., None] * 0.45
    lash_col = np.array([0.075, 0.045, 0.038], dtype=np.float32)
    lid = skin * (1.0 - lash_soft) + lash_col * lash_soft
    lid = lid * (1.0 - lash) + lash_col * lash
    Image.fromarray(np.clip(lid + 0.5, 0, 255).astype(np.uint8), "RGB").save(OUTFIT_TEX / "eyelid.png")


def prepare() -> None:
    if not USER_DATA.exists():
        raise FileNotFoundError(f"MPFB user data not found: {USER_DATA}")
    _make_skin()
    _make_hair()
    _make_brows()
    _make_eyes()
    _make_outfit_textures()
    print(f"  character assets ready in {USER_DATA}", flush=True)


if __name__ == "__main__":
    prepare()
