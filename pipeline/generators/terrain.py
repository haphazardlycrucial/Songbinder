"""Terrain — the vale island and the plains across the bridge, built with plain Python + numpy.

Outputs, into the model folder:
  terrain.glb   flat-shaded triangles with baked per-face vertex colours,
                split into material slots: grass, dirt, sand, rock, seabed
  terrain.json  the height grid, so Godot can stand props and the player on
                the ground

Coordinates are Godot's: X east, Z south, Y up. World height 0 is the water
line; the island rises to about 1.6 m, the plains field rolls gently around
1.3 m, and both drop to -1.75 m under the lake. A short channel separates the
two landmasses; a wooden bridge crosses it at z = 0 (x 12.6 .. 22.2). The
plains field is about 50 m across.

The grid is rectangular: X from MIN_X to MIN_X + SIZE_X, Z from MIN_Z to
MIN_Z + SIZE_Z, with one cell size everywhere.

The slots are prefixes for MaterialLibrary.gd: each one maps to a textured
surface material (triplanar CC0 texture detail over the baked colours).
"""
from __future__ import annotations

import json
import math
import random
from pathlib import Path

import numpy as np

from colors import hex_to_linear, jitter_color
from glb import write_glb_multi

MIN_X = -18.0
MIN_Z = -35.0
SIZE_X = 103.6  # -18 .. +85.6 (island, channel, plains)
SIZE_Z = 70.0  # -35 .. +35
CELL = 0.7  # metres per cell
WATER_LEVEL = 0.0

PLAINS_CENTER = (48.0, 0.0)  # centre of the wide plains island

# Flat pads where the diorama puts buildings: (x, z, inner radius, outer radius, height)
PADS = [
    (3.1, -2.2, 3.7, 5.9, 1.30),  # cottage
    (-5.4, 2.2, 3.8, 5.6, 1.55),  # shrine ring
]

# Dirt trail through the diorama, in Godot XZ. Starts at the cottage door,
# runs past the campfire to the shrine, with a spur south to the dock.
PATH = [
    (1.55, 0.05),
    (1.05, 1.35),
    (0.55, 2.25),
    (0.40, 2.60),
    (-0.60, 2.90),
    (-2.20, 2.90),
    (-3.60, 2.60),
    (-5.00, 2.30),
]
SPUR = [
    (0.40, 2.60),
    (0.00, 4.20),
    (0.50, 6.00),
    (1.00, 7.60),
    (1.10, 9.00),
    (1.25, 10.30),
]
# Trail from the cottage front east to the bridge landing on the island side.
BRIDGE_TRAIL = [
    (1.55, 0.05),
    (3.20, 0.35),
    (5.20, 0.75),
    (7.40, 0.85),
    (9.60, 0.75),
    (11.40, 0.45),
    (12.60, 0.05),
]
# On the far side: a spur from the bridge into a running loop round the plains.
PLAINS_SPUR = [
    (22.20, 0.0),
    (28.50, 0.40),
    (34.70, 0.0),
]
# A 27 m wide running loop round the open plains field (same points as
# PLAINS_LOOP_POINTS in scripts/world/TestScene.gd).
PLAINS_LOOP = [
    (34.70, 0.0),
    (35.49, -4.90),
    (37.76, -9.05),
    (41.23, -11.84),
    (45.47, -12.80),
    (49.71, -11.84),
    (53.18, -9.05),
    (55.45, -4.90),
    (56.24, 0.0),
    (55.45, 4.90),
    (53.18, 9.05),
    (49.71, 11.84),
    (45.47, 12.80),
    (41.23, 11.84),
    (37.76, 9.05),
    (35.49, 4.90),
    (34.70, 0.0),
]
TRAILS = [PATH, SPUR, BRIDGE_TRAIL, PLAINS_SPUR, PLAINS_LOOP]

GRASS = ["#5d8a3f", "#679645", "#557c39", "#6f9a49"]
DIRT = ["#9a7b52", "#8b6e48"]
SAND = ["#cdbb8c", "#c2b083"]
SEABED = ["#6e7a5e", "#5c6b55"]
ROCK = ["#7d7b74", "#8a8880"]

# Fixed primitive order so the generated GLB is deterministic.
SLOTS = ["grass", "dirt", "sand", "rock", "seabed"]


def smoothstep(a: float, b: float, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _dist_to_polyline(x: float, z: float, pts) -> float:
    best = 1e9
    for (ax, az), (bx, bz) in zip(pts[:-1], pts[1:]):
        dx, dz = bx - ax, bz - az
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        best = min(best, math.hypot(x - (ax + dx * t), z - (az + dz * t)))
    return best


def island_height(x: float, z: float) -> float:
    """The original 36 m vale island, centred on the origin."""
    # Rolling base, a few sine waves with a fixed seed feel.
    h = (
        1.15
        + 0.34 * math.sin(x * 0.21 + 0.6) * math.cos(z * 0.24 - 0.4)
        + 0.18 * math.sin(x * 0.47 + z * 0.33 + 1.1)
        + 0.10 * math.cos(x * 0.83 - z * 0.61 + 0.3)
    )
    # Flatten the building pads.
    for px, pz, r0, r1, ph in PADS:
        w = float(1.0 - smoothstep(r0, r1, math.hypot(x - px, z - pz)))
        h = h * (1.0 - w) + ph * w
    # Island falloff into the lake, with a wavy coastline.
    angle = math.atan2(z, x)
    r = math.hypot(x * 0.96, z * 1.04)
    edge_start = 11.0 + 0.75 * math.sin(angle * 3.0 + 0.7) + 0.35 * math.sin(angle * 5.0 - 1.3)
    edge = float(smoothstep(edge_start, edge_start + 5.6, r))
    return h * (1.0 - edge) + (-1.75) * edge


def plains_height(x: float, z: float) -> float:
    """Wide plains island east of the vale: a big, gently rolling open field."""
    px, pz = PLAINS_CENTER
    dx, dz = x - px, z - pz
    r = math.hypot(dx * 0.95, dz * 1.02)
    angle = math.atan2(dz, dx)
    edge_start = 26.0 + 1.3 * math.sin(angle * 3.0 + 1.9) + 0.6 * math.sin(angle * 4.0 - 0.4)
    edge = float(smoothstep(edge_start, edge_start + 5.8, r))
    # Long, low swells only: the whole field (about 50 m across) stays gentle
    # and walkable, with no bumps that would break a run.
    h = (
        1.32
        + 0.22 * math.sin(dx * 0.11 + 0.4) * math.cos(dz * 0.095 - 0.2)
        + 0.08 * math.sin(dx * 0.23 + dz * 0.17)
    )
    return h * (1.0 - edge) + (-1.75) * edge


def height_function(x: float, z: float) -> float:
    """Island and plains: whichever landmass is higher (both are -1.75 far out)."""
    return max(island_height(x, z), plains_height(x, z))


def _face_look(cx: float, cz: float, normal_y: float, rng: random.Random) -> tuple[str, tuple[float, float, float, float]]:
    """Return (material slot, linear RGBA colour) for one triangle."""
    h = height_function(cx, cz)
    pick = rng.choice
    if h < -0.08:
        return "seabed", jitter_color(hex_to_linear(pick(SEABED)), 0.07, rng)
    if h < 0.36:
        return "sand", jitter_color(hex_to_linear(pick(SAND)), 0.07, rng)
    on_path = min(_dist_to_polyline(cx, cz, trail) for trail in TRAILS) < 0.62
    if on_path and h > 0.45:
        return "dirt", jitter_color(hex_to_linear(pick(DIRT)), 0.07, rng)
    if normal_y < 0.62:
        return "rock", jitter_color(hex_to_linear(pick(ROCK)), 0.07, rng)
    return "grass", jitter_color(hex_to_linear(pick(GRASS)), 0.07, rng)


def build(out_dir: Path) -> list[Path]:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    rng = random.Random(11)

    cells_x = int(round(SIZE_X / CELL))
    cells_z = int(round(SIZE_Z / CELL))
    stride = cells_x + 1
    heights = np.empty(stride * (cells_z + 1), dtype=np.float64)
    for iz in range(cells_z + 1):
        z = MIN_Z + iz * CELL
        for ix in range(stride):
            x = MIN_X + ix * CELL
            heights[iz * stride + ix] = height_function(x, z)

    buckets = {slot: {"positions": [], "normals": [], "colors": []} for slot in SLOTS}

    def add_tri(slot: str, a, b, c):
        ax, ay, az = a
        bx, by, bz = b
        cx, cy, cz = c
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        length = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
        nx, ny, nz = nx / length, ny / length, nz / length
        if ny < 0.0:  # never face the ground: flip and swap winding
            nx, ny, nz = -nx, -ny, -nz
            b, c = c, b
        mx, mz = (ax + bx + cx) / 3.0, (az + bz + cz) / 3.0
        face_slot, col = _face_look(mx, mz, ny, rng)
        bucket = buckets[face_slot]
        for p in (a, b, c):
            bucket["positions"].append(p)
            bucket["normals"].append((nx, ny, nz))
            bucket["colors"].append(col)

    def vertex(ix: int, iz: int):
        return (MIN_X + ix * CELL, float(heights[iz * stride + ix]), MIN_Z + iz * CELL)

    for iz in range(cells_z):
        for ix in range(cells_x):
            p00 = vertex(ix, iz)
            p10 = vertex(ix + 1, iz)
            p01 = vertex(ix, iz + 1)
            p11 = vertex(ix + 1, iz + 1)
            # Counter-clockwise seen from above (+Y), so glTF front faces point up.
            add_tri("", p00, p01, p11)
            add_tri("", p00, p11, p10)

    primitives = [{"material": slot, **buckets[slot]} for slot in SLOTS]
    glb_path = out_dir / "terrain.glb"
    write_glb_multi(glb_path, "terrain", primitives)

    meta = {
        "minX": MIN_X,
        "minZ": MIN_Z,
        "sizeX": SIZE_X,
        "sizeZ": SIZE_Z,
        "cellsX": cells_x,
        "cellsZ": cells_z,
        "waterLevel": WATER_LEVEL,
        "heights": [round(float(v), 4) for v in heights],
    }
    json_path = out_dir / "terrain.json"
    json_path.write_text(json.dumps(meta, separators=(",", ":")), encoding="utf-8")
    return [glb_path, json_path]
