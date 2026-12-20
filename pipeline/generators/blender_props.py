"""Blender art kit — Phase 2 buildings and props, built by a headless Blender script.

Run through pipeline/build_assets.py; the script is also usable alone:
  tools/blender/blender.exe --background --factory-startup \
      --python pipeline/generators/blender_props.py -- --out C:/Users/hapha/Documents/twisted-temp/assets/models

Every asset is one flat-shaded mesh with baked per-face colours (linear
FLOAT_COLOR corner attribute -> glTF COLOR_0) and material slots. The slot
names are the contract with Godot's MaterialLibrary.gd, which swaps each slot
for the library material of the same name in the project's materials/ folder:

  flat     untextured vertex-colour surface
  glow     unlit HDR glow (windows, lantern glass, runes, embers)
  foliage  tree canopy (wind sway)
  shrub    bush leaves (small wind sway)
  tuft     grass blades (small wind sway)
  stone    stonework (triplanar CC0 texture detail)
  plaster  plastered walls       thatch  thatched roofs
  planks   boards and doors       timber  beams, posts and logs
  bark     tree trunks            rock    boulders and standing stones

Coordinates: Blender Z up, front at -Y. The glTF exporter turns that into
Godot's Y up, front at +Z. Origins sit on the ground (z = 0) unless noted.
"""
from __future__ import annotations

import argparse
import math
import random
import sys
from pathlib import Path

import bpy

# Allow "from colors import ..." when Blender runs this file by path.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from colors import hex_to_linear, jitter_color  # noqa: E402

SLOTS = (
    "flat", "glow", "foliage", "shrub", "tuft",
    "stone", "plaster", "thatch", "planks", "timber", "bark", "rock",
)


# ---- geometry helpers (all return (verts, faces) with outward winding) -------

def _rot(p, pitch=0.0, yaw=0.0, roll=0.0):
    """Rotate a point: roll about Y, then pitch about X, then yaw about Z."""
    x, y, z = p
    if roll:
        c, s = math.cos(roll), math.sin(roll)
        x, z = x * c + z * s, -x * s + z * c
    if pitch:
        c, s = math.cos(pitch), math.sin(pitch)
        y, z = y * c - z * s, y * s + z * c
    if yaw:
        c, s = math.cos(yaw), math.sin(yaw)
        x, y = x * c - y * s, x * s + y * c
    return (x, y, z)


def box(center, size, yaw=0.0, pitch=0.0, roll=0.0):
    cx, cy, cz = center
    hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
    raw = [
        (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
        (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz),
    ]
    verts = []
    for p in raw:
        x, y, z = _rot(p, pitch, yaw, roll)
        verts.append((x + cx, y + cy, z + cz))
    faces = [
        (0, 3, 2, 1),  # bottom -Z
        (4, 5, 6, 7),  # top +Z
        (0, 1, 5, 4),  # front -Y
        (1, 2, 6, 5),  # right +X
        (2, 3, 7, 6),  # back +Y
        (3, 0, 4, 7),  # left -X
    ]
    return verts, faces


def prism(center_xy, z0, z1, radius_bottom, radius_top, sides, twist=0.0, offset_top=(0.0, 0.0)):
    """N-sided frustum with caps, flat sides. radius_top 0 makes a cone."""
    cx, cy = center_xy
    ox, oy = offset_top
    verts = []
    n = sides
    for i in range(n):
        a = 2.0 * math.pi * i / n
        verts.append((cx + radius_bottom * math.cos(a), cy + radius_bottom * math.sin(a), z0))
    if radius_top <= 1e-6:
        apex = len(verts)
        verts.append((cx + ox, cy + oy, z1))
        faces = [(i, (i + 1) % n, apex) for i in range(n)]
        faces.append(tuple(reversed(range(n))))  # bottom cap
        return verts, faces
    for i in range(n):
        a = 2.0 * math.pi * i / n + twist
        verts.append((cx + ox + radius_top * math.cos(a), cy + oy + radius_top * math.sin(a), z1))
    faces = []
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    faces.append(tuple(n + i for i in range(n)))  # top cap
    faces.append(tuple(n - 1 - i for i in range(n)))  # bottom cap
    return verts, faces


def cone(center_xy, base_z, radius, height, sides, twist=0.0):
    return prism(center_xy, base_z, base_z + height, radius, 0.0, sides, twist=twist)


def gable(x0, x1, y_half, z_base, z_peak):
    """Triangular prism running along X: a roof gable wall, thickness x1 - x0."""
    verts = [
        (x0, -y_half, z_base), (x1, -y_half, z_base),
        (x0, y_half, z_base), (x1, y_half, z_base),
        (x0, 0.0, z_peak), (x1, 0.0, z_peak),
    ]
    faces = [
        (1, 3, 5),        # +X end
        (0, 4, 2),        # -X end
        (0, 1, 5, 4),     # front slope (-Y)
        (3, 2, 4, 5),     # back slope (+Y)
    ]
    return verts, faces


def sloped_slab(center_xy, z_center, length_x, run, drop, thickness, toward_minus_y=True):
    """A roof slab centred on (0,0): ridge edge at z_center + drop/2, eave lower."""
    cx, cy = center_xy
    slope_len = math.hypot(run, drop)
    angle = math.atan2(drop, run)
    pitch = angle - math.pi if toward_minus_y else -angle
    cy = cy - run * 0.5 if toward_minus_y else cy + run * 0.5
    return box((cx, cy, z_center), (length_x, slope_len + 0.04, thickness), pitch=pitch)


def ico(center, rx, ry, rz, rng=None, jitter=0.0):
    """Faceted icosahedron blob (20 faces), optionally distorted per vertex."""
    t = (1.0 + math.sqrt(5.0)) / 2.0
    raw = [
        (-1, t, 0), (1, t, 0), (-1, -t, 0), (1, -t, 0),
        (0, -1, t), (0, 1, t), (0, -1, -t), (0, 1, -t),
        (t, 0, -1), (t, 0, 1), (-t, 0, -1), (-t, 0, 1),
    ]
    faces = [
        (0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11),
        (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
        (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9),
        (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1),
    ]
    verts = []
    for (x, y, z) in raw:
        length = math.sqrt(x * x + y * y + z * z)
        x, y, z = x / length, y / length, z / length
        k = 1.0 + (rng.uniform(-jitter, jitter) if rng is not None and jitter else 0.0)
        verts.append((center[0] + x * rx * k, center[1] + y * ry * k, center[2] + z * rz * k))
    out = []
    for face in faces:
        a, b, c = (verts[i] for i in face)
        u = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
        v = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
        n = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
        m = ((a[0] + b[0] + c[0]) / 3.0 - center[0], (a[1] + b[1] + c[1]) / 3.0 - center[1], (a[2] + b[2] + c[2]) / 3.0 - center[2])
        if n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0.0:
            face = (face[0], face[2], face[1])
        out.append(face)
    return verts, out


def bipyramid(center, radius, half_height, sides, twist=0.0):
    """Double-ended crystal: a ring of sides with an apex above and below."""
    cx, cy, cz = center
    verts = []
    for i in range(sides):
        a = 2.0 * math.pi * i / sides + twist
        verts.append((cx + radius * math.cos(a), cy + radius * math.sin(a), cz))
    top = len(verts)
    verts.append((cx, cy, cz + half_height))
    bottom = len(verts)
    verts.append((cx, cy, cz - half_height))
    faces = []
    for i in range(sides):
        j = (i + 1) % sides
        faces.append((i, j, top))
        faces.append((j, i, bottom))
    return verts, faces


# ---- mesh builder ------------------------------------------------------------

class Builder:
    def __init__(self, seed: int = 1):
        self.verts: list[tuple[float, float, float]] = []
        self.faces: list[tuple[int, ...]] = []
        self.face_mats: list[str] = []
        self.face_cols: list[tuple[float, float, float, float]] = []
        self.rng = random.Random(seed)

    def add(self, verts, faces, colour_hex: str, mat: str = "flat", jitter: float = 0.06):
        base = hex_to_linear(colour_hex)
        offset = len(self.verts)
        self.verts.extend(verts)
        for face in faces:
            self.faces.append(tuple(offset + i for i in face))
            self.face_mats.append(mat)
            self.face_cols.append(jitter_color(base, jitter, self.rng))

    def build(self, name: str, materials: dict):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        mesh.update()
        slots: list[str] = []
        for mat in self.face_mats:
            if mat not in slots:
                slots.append(mat)
        for mat in slots:
            mesh.materials.append(materials[mat])
        attr = mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="CORNER")
        for poly, mat, col in zip(mesh.polygons, self.face_mats, self.face_cols):
            poly.material_index = slots.index(mat)
            poly.use_smooth = False
            for loop_index in poly.loop_indices:
                attr.data[loop_index].color = col
        mesh.color_attributes.active_color_index = 0
        mesh.color_attributes.render_color_index = 0
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj


# ---- Phase 2 buildings -------------------------------------------------------

def build_cottage(b: Builder):
    """Timber-framed stone-and-plaster cottage with a thatched roof."""
    # Stone plinth and door step.
    b.add(*box((0, 0, 0.11), (5.20, 4.20, 0.22)), "#8d897e", mat="stone", jitter=0.07)
    b.add(*box((0, 0, 0.36), (4.96, 3.96, 0.30)), "#a39e92", mat="stone", jitter=0.07)
    b.add(*box((-0.75, -2.24, 0.20), (1.70, 0.62, 0.40)), "#9a968b", mat="stone", jitter=0.07)
    # Stone lower walls (0.50 .. 1.10) and plaster upper walls (1.10 .. 2.32).
    b.add(*box((0, 0, 0.80), (4.70, 3.70, 0.60)), "#a6a195", mat="stone", jitter=0.06)
    b.add(*box((0, 0, 1.71), (4.58, 3.58, 1.22)), "#dcc196", mat="plaster", jitter=0.05)

    # Timber frame: corner posts, sill beams, top plates, side rails and braces.
    timber = "#6b4a2f"
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(*box((sx * 2.24, sy * 1.74, 1.43), (0.24, 0.24, 1.86)), timber, mat="timber")
    for sy in (-1, 1):
        b.add(*box((0, sy * 1.82, 1.08), (4.72, 0.16, 0.16)), timber, mat="timber")
        b.add(*box((0, sy * 1.82, 2.26), (4.80, 0.18, 0.18)), timber, mat="timber")
    for sx in (-1, 1):
        b.add(*box((sx * 2.32, 0, 1.08), (0.16, 3.60, 0.16)), timber, mat="timber")
        b.add(*box((sx * 2.32, 0, 2.26), (0.18, 3.60, 0.18)), timber, mat="timber")
        b.add(*box((sx * 2.31, 0, 1.63), (0.12, 3.50, 0.12)), timber, mat="timber")
    # Diagonal braces on both side walls.
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.add(*box((sx * 2.31, sy * 0.92, 1.66), (0.10, 1.52, 0.13), pitch=-sy * 0.70), timber, mat="timber")

    # Gable walls (ridge runs along X) and their timber trim + small glow windows.
    for sx in (-1, 1):
        x0 = sx * 2.29 if sx > 0 else -2.40
        x1 = 2.40 if sx > 0 else -2.29
        b.add(*gable(x0, x1, 1.80, 2.32, 4.00), "#d8bc90", mat="plaster", jitter=0.05)
        bx = sx * 2.42
        b.add(*box((bx, 0, 3.22), (0.12, 0.14, 1.42)), timber, mat="timber")
        b.add(*box((sx * 2.36, 0, 3.02), (0.07, 0.46, 0.46), pitch=math.pi * 0.25), "#ffd489", mat="glow", jitter=0.0)
        b.add(*box((sx * 2.41, 0, 3.02), (0.05, 0.58, 0.10)), timber, mat="timber")
        b.add(*box((sx * 2.41, 0, 3.02), (0.05, 0.10, 0.58)), timber, mat="timber")

    # Thatched roof: two slabs, ridge cap and eave trim.
    b.add(*sloped_slab((0, 0), 3.015, 6.10, 2.42, 2.17, 0.24, True), "#c9a24b", mat="thatch", jitter=0.06)
    b.add(*sloped_slab((0, 0), 3.015, 6.10, 2.42, 2.17, 0.24, False), "#c9a24b", mat="thatch", jitter=0.06)
    b.add(*box((0, 0, 4.20), (6.22, 0.52, 0.28)), "#a8833a", mat="thatch", jitter=0.06)
    for sy in (-1, 1):
        b.add(*box((0, sy * 2.40, 1.96), (6.10, 0.16, 0.16)), "#8f6f36", mat="thatch", jitter=0.06)

    # Stone chimney.
    b.add(*box((1.55, 0.75, 3.72), (0.68, 0.68, 1.70)), "#918c81", mat="stone", jitter=0.08)
    b.add(*box((1.55, 0.75, 4.61), (0.90, 0.90, 0.16)), "#7a766d", mat="stone", jitter=0.07)
    b.add(*prism((1.55, 0.75), 4.69, 5.08, 0.16, 0.13, 8), "#8a5a44", mat="stone", jitter=0.07)

    # Front door (x center -0.75, on the -Y wall): planks, frame, iron straps, latch.
    dx = -0.75
    b.add(*box((dx, -1.84, 1.38), (0.98, 0.10, 1.72)), "#6b4a2f", mat="planks", jitter=0.07)
    for x in (-1.32, -0.18):
        b.add(*box((x, -1.86, 1.38), (0.14, 0.20, 1.88)), "#5a3d26", mat="timber", jitter=0.06)
    b.add(*box((dx, -1.87, 2.30), (1.44, 0.22, 0.18)), "#5a3d26", mat="timber", jitter=0.06)
    for z in (0.98, 1.80):
        b.add(*box((dx - 0.05, -1.895, z), (0.84, 0.05, 0.08)), "#2f2a26", mat="flat", jitter=0.04)
    b.add(*box((dx + 0.38, -1.90, 1.34), (0.07, 0.07, 0.14)), "#2f2a26", mat="flat", jitter=0.04)

    # Front window (x=1.05): glow pane, frame, mullions, shutters and flower box.
    wx, wz = 1.05, 1.64
    b.add(*box((wx, -1.82, wz), (0.86, 0.08, 0.72)), "#ffcf7d", mat="glow", jitter=0.0)
    for z in (wz - 0.41, wz + 0.41):
        b.add(*box((wx, -1.85, z), (1.10, 0.16, 0.11)), timber, mat="timber")
    for x in (wx - 0.50, wx + 0.50):
        b.add(*box((x, -1.85, wz), (0.11, 0.16, 0.72)), timber, mat="timber")
    b.add(*box((wx, -1.87, wz), (0.055, 0.12, 0.72)), timber, mat="timber")
    b.add(*box((wx, -1.87, wz), (0.86, 0.12, 0.055)), timber, mat="timber")
    for x in (wx - 0.72, wx + 0.72):
        b.add(*box((x, -1.87, wz), (0.32, 0.07, 0.78)), "#5c7a5a", mat="planks", jitter=0.07)
        b.add(*box((x, -1.865, wz + 0.30), (0.32, 0.09, 0.07)), "#4c684b", mat="timber", jitter=0.05)
        b.add(*box((x, -1.865, wz - 0.30), (0.32, 0.09, 0.07)), "#4c684b", mat="timber", jitter=0.05)
    b.add(*box((wx, -2.02, 1.20), (0.98, 0.24, 0.18)), "#7a5a3a", mat="planks", jitter=0.06)
    for i, (ox, col) in enumerate(((-0.32, "#e86a7a"), (-0.10, "#f2c14e"), (0.12, "#e86a7a"), (0.32, "#f3e9d2"))):
        b.add(*ico((wx + ox, -2.04, 1.35), 0.075, 0.075, 0.075), col, mat="flat", jitter=0.05)
        b.add(*ico((wx + ox * 0.6, -2.01, 1.31), 0.07, 0.06, 0.05), "#4e7d3f", mat="flat", jitter=0.06)

    # Side windows on the +X and -X walls.
    for sx, wy in ((1, 0.35), (-1, -0.25)):
        x = sx * 2.31
        b.add(*box((sx * 2.30, wy, wz), (0.08, 0.68, 0.64)), "#ffcf7d", mat="glow", jitter=0.0)
        for z in (wz - 0.38, wz + 0.38):
            b.add(*box((x, wy, z), (0.16, 0.92, 0.11)), timber, mat="timber")
        for y in (wy - 0.42, wy + 0.42):
            b.add(*box((x, y, wz), (0.16, 0.11, 0.64)), timber, mat="timber")
        b.add(*box((sx * 2.35, wy, wz), (0.12, 0.055, 0.64)), timber, mat="timber")
        b.add(*box((sx * 2.35, wy, wz), (0.12, 0.68, 0.055)), timber, mat="timber")


def build_dock(b: Builder):
    """Wooden pier: origin at the land end, deck runs toward -Y (Godot +Z)."""
    n = 17
    y0, step = 0.52, 0.345
    for i in range(n):
        y = y0 - i * step
        col = "#a1825c" if i % 2 == 0 else "#94754f"
        b.add(*box((0, y, 0.125), (1.72, 0.30, 0.07)), col, mat="planks", jitter=0.07)
    # Stringers and cross bearers under the deck.
    for sx in (-0.62, 0.62):
        b.add(*box((sx, -2.24, 0.02), (0.16, 6.10, 0.16)), "#5f4228", mat="timber", jitter=0.06)
    for yy in (0.60, -2.2, -5.02):
        b.add(*box((0, yy, 0.02), (1.90, 0.16, 0.14)), "#5f4228", mat="timber", jitter=0.06)
    # Posts down to the lake bed, rising above the deck as mooring posts.
    for py in (0.45, -1.75, -3.95, -5.05):
        for sx in (-0.88, 0.88):
            top = 0.64 if py < -1.0 else 0.42
            b.add(*prism((sx, py), -2.9, top, 0.115, 0.095, 6, twist=0.3), "#5a3e26", mat="timber", jitter=0.08)
            b.add(*box((sx, py, top + 0.035), (0.26, 0.26, 0.07)), "#4a3320", mat="timber", jitter=0.05)
    # Rope coil at the far corner.
    b.add(*box((0.52, -4.78, 0.20), (0.20, 0.20, 0.12)), "#c9b68c", mat="flat", jitter=0.05)


def build_bridge(b: Builder):
    """Short plank bridge: origin at the west (island) end of the deck top.
    The deck runs +X for 9.6 m, 1.8 m wide, with railings on both sides and
    posts down into the channel. Godot spawns it at (12.6, 1.0, 0.0) so it
    spans the gap between the vale island and the plains."""
    length = 9.6
    half_w = 0.90
    # Deck planks laid across the span.
    n = 30
    x0 = 0.16
    step = (length - 0.32) / (n - 1)
    for i in range(n):
        x = x0 + i * step
        col = "#a1825c" if i % 2 == 0 else "#94754f"
        b.add(*box((x, 0.0, -0.035), (step * 0.86, 2.0 * half_w, 0.07)), col, mat="planks", jitter=0.07)
    # Stringers along the span and a cross bearer at each post pair.
    for sy in (-0.62, 0.62):
        b.add(*box((length * 0.5, sy, -0.15), (length, 0.16, 0.16)), "#5f4228", mat="timber", jitter=0.06)
    post_x = (0.35, 2.58, 4.80, 7.02, 9.25)
    for px in post_x:
        b.add(*box((px, 0.0, -0.15), (0.16, 1.90, 0.14)), "#5f4228", mat="timber", jitter=0.06)
    # Railing posts on both sides, down into the water bed, with caps.
    for px in post_x:
        for sy in (-0.86, 0.86):
            b.add(*prism((px, sy), -3.2, 0.90, 0.105, 0.085, 6, twist=0.3), "#5a3e26", mat="timber", jitter=0.08)
            b.add(*box((px, sy, 0.935), (0.24, 0.24, 0.07)), "#4a3320", mat="timber", jitter=0.05)
    # Top rail and mid rail between the posts on each side.
    for i in range(len(post_x) - 1):
        xa, xb = post_x[i], post_x[i + 1]
        cx, span = (xa + xb) * 0.5, (xb - xa)
        for sy in (-0.86, 0.86):
            b.add(*box((cx, sy, 0.74), (span, 0.075, 0.11)), "#6b4a2c", mat="timber", jitter=0.06)
            b.add(*box((cx, sy, 0.40), (span, 0.06, 0.08)), "#6b4a2c", mat="timber", jitter=0.06)
    # End sills resting on the two banks.
    for px in (0.02, length - 0.02):
        b.add(*box((px, 0.0, -0.10), (0.22, 2.06, 0.12)), "#5f4228", mat="timber", jitter=0.06)


def build_well(b: Builder):
    """Stone well with a small thatched roof and winding bar."""
    n = 12
    for i in range(n):
        a = 2.0 * math.pi * (i + 0.5) / n
        x, y = math.cos(a) * 0.72, math.sin(a) * 0.72
        col = "#9d988c" if i % 2 else "#8f8a7f"
        b.add(*box((x, y, 0.42), (0.46, 0.30, 0.84), yaw=a + math.pi * 0.5), col, mat="stone", jitter=0.07)
        col2 = "#a8a397" if i % 2 else "#9a958a"
        b.add(*box((x * 1.03, y * 1.03, 0.90), (0.47, 0.37, 0.12), yaw=a + math.pi * 0.5), col2, mat="stone", jitter=0.06)
    b.add(*prism((0, 0), 0.30, 0.34, 0.58, 0.58, 12), "#2f6f73", mat="flat", jitter=0.04)
    # Posts, crossbeam and winding bar.
    for sx in (-1, 1):
        b.add(*box((sx * 0.74, 0, 1.52), (0.15, 0.15, 1.42)), "#5f4228", mat="timber", jitter=0.07)
    b.add(*box((0, 0, 2.25), (1.80, 0.15, 0.15)), "#5f4228", mat="timber", jitter=0.07)
    b.add(*box((0, -0.30, 1.64), (1.16, 0.085, 0.085)), "#4f3824", mat="timber", jitter=0.06)
    b.add(*box((0.55, -0.30, 1.50), (0.06, 0.06, 0.28)), "#4f3824", mat="timber", jitter=0.06)
    b.add(*box((0, -0.08, 1.26), (0.035, 0.035, 0.76)), "#c9b68c", mat="flat", jitter=0.04)
    # Bucket hanging over the water.
    b.add(*prism((0, -0.30), 0.92, 1.18, 0.155, 0.14, 8), "#7a5a3a", mat="planks", jitter=0.07)
    b.add(*prism((0, -0.30), 1.10, 1.14, 0.165, 0.16, 8), "#3b3835", mat="flat", jitter=0.04)
    # Small thatched roof.
    b.add(*sloped_slab((0, 0), 2.60, 1.95, 0.98, 0.64, 0.11, True), "#c9a24b", mat="thatch", jitter=0.06)
    b.add(*sloped_slab((0, 0), 2.60, 1.95, 0.98, 0.64, 0.11, False), "#c9a24b", mat="thatch", jitter=0.06)
    b.add(*box((0, 0, 2.96), (2.00, 0.22, 0.13)), "#a8833a", mat="thatch", jitter=0.06)


def build_shrine_crystal(b: Builder):
    """Floating teal crystal with two small shards. Origin = crystal centre."""
    b.add(*bipyramid((0, 0, 0.0), 0.32, 0.74, 6, twist=0.3), "#22b8aa", mat="glow", jitter=0.0)
    b.add(*bipyramid((0.52, 0.14, 0.16), 0.11, 0.30, 5, twist=0.6), "#4fdccd", mat="glow", jitter=0.0)
    b.add(*bipyramid((-0.46, -0.16, -0.26), 0.095, 0.25, 5, twist=0.2), "#1aa397", mat="glow", jitter=0.0)


# ---- Phase 2 props -----------------------------------------------------------

def build_rock(b: Builder):
    rng = random.Random(31)
    b.add(*ico((0.05, 0.0, 0.22), 0.58, 0.44, 0.50, rng=rng, jitter=0.16), "#8a867d", mat="rock", jitter=0.08)
    b.add(*ico((-0.40, 0.20, 0.10), 0.30, 0.22, 0.28, rng=rng, jitter=0.14), "#7c786f", mat="rock", jitter=0.08)


def build_bush(b: Builder):
    rng = random.Random(21)
    blobs = [
        ((0.0, 0.0, 0.44), 0.44, 0.40, 0.40),
        ((0.38, 0.06, 0.33), 0.32, 0.28, 0.28),
        ((-0.36, 0.08, 0.31), 0.30, 0.26, 0.26),
        ((0.04, -0.30, 0.30), 0.28, 0.25, 0.25),
        ((-0.04, 0.28, 0.56), 0.28, 0.25, 0.25),
    ]
    for (c, rx, ry, rz) in blobs:
        col = rng.choice(["#4e7d3f", "#5b8c47", "#43713a", "#628f4b"])
        b.add(*ico(c, rx, ry, rz, rng=rng, jitter=0.10), col, mat="shrub", jitter=0.06)
    # A few pale blossoms on the crown.
    for (x, y, z, col) in ((-0.2, -0.26, 0.68, "#f3e9d2"), (0.24, 0.12, 0.74, "#f2c14e"), (0.34, -0.22, 0.52, "#e86a7a")):
        b.add(*ico((x, y, z), 0.065, 0.065, 0.065), col, mat="shrub", jitter=0.05)


def build_grass_tuft(b: Builder):
    rng = random.Random(8)
    for i in range(9):
        a = 2.0 * math.pi * i / 9.0 + rng.uniform(-0.35, 0.35)
        r = rng.uniform(0.02, 0.15)
        h = rng.uniform(0.30, 0.54)
        lean = rng.uniform(0.06, 0.24)
        cx, cy = math.cos(a) * r, math.sin(a) * r
        col = rng.choice(["#5d8a3f", "#6a9a48", "#52803a", "#78a552"])
        b.add(
            *prism((cx, cy), 0.0, h, 0.038, 0.0, 3, offset_top=(math.cos(a) * lean, math.sin(a) * lean)),
            col, mat="tuft", jitter=0.06,
        )


def build_bench(b: Builder):
    """Backed wooden bench; model front (seat edge) is -Y."""
    timber = "#6b4a2f"
    for sx in (-0.62, 0.62):
        b.add(*box((sx, 0.0, 0.22), (0.10, 0.46, 0.44)), timber, mat="timber", jitter=0.06)
    for i, yy in enumerate((-0.17, 0.0, 0.17)):
        col = "#9a7b55" if i % 2 else "#8d6f4b"
        b.add(*box((0, yy, 0.47), (1.62, 0.155, 0.06)), col, mat="planks", jitter=0.06)
    for sx in (-0.68, 0.68):
        b.add(*box((sx, 0.24, 0.74), (0.09, 0.09, 0.96)), timber, mat="timber", jitter=0.06)
        b.add(*box((sx, 0.0, 0.72), (0.08, 0.50, 0.07)), timber, mat="timber", jitter=0.06)
        b.add(*box((sx, -0.20, 0.61), (0.06, 0.06, 0.22)), timber, mat="timber", jitter=0.06)
    for zz in (0.88, 1.08):
        b.add(*box((0, 0.26, zz), (1.66, 0.06, 0.15)), "#93744f", mat="planks", jitter=0.06)


def build_crate(b: Builder):
    b.add(*box((0, 0, 0.31), (0.60, 0.60, 0.60)), "#8f6f4a", mat="planks", jitter=0.06)
    timber = "#6b4a2f"
    for sx in (-0.31, 0.31):
        for sy in (-0.31, 0.31):
            b.add(*box((sx, sy, 0.31), (0.07, 0.07, 0.64)), timber, mat="timber", jitter=0.05)
    for zz in (0.06, 0.56):
        for sy in (-0.31, 0.31):
            b.add(*box((0, sy, zz), (0.64, 0.07, 0.07)), timber, mat="timber", jitter=0.05)
        for sx in (-0.31, 0.31):
            b.add(*box((sx, 0, zz), (0.07, 0.64, 0.07)), timber, mat="timber", jitter=0.05)
    b.add(*box((0, -0.33, 0.31), (0.76, 0.05, 0.07), roll=math.pi * 0.25), timber, mat="timber", jitter=0.05)


def build_barrel(b: Builder):
    b.add(*prism((0, 0), 0.0, 0.26, 0.27, 0.33, 10), "#8a6a44", mat="planks", jitter=0.07)
    b.add(*prism((0, 0), 0.26, 0.54, 0.33, 0.27, 10), "#8a6a44", mat="planks", jitter=0.07)
    b.add(*prism((0, 0), 0.10, 0.17, 0.315, 0.328, 10), "#3b3835", mat="flat", jitter=0.04)
    b.add(*prism((0, 0), 0.43, 0.50, 0.328, 0.305, 10), "#3b3835", mat="flat", jitter=0.04)
    b.add(*prism((0, 0), 0.54, 0.57, 0.24, 0.24, 10), "#7a5c3a", mat="planks", jitter=0.06)


def build_fence(b: Builder):
    """2.4 m wooden fence section along X, origin at the centre of the run."""
    timber = "#5f4228"
    for sx in (-1.1, 1.1):
        b.add(*box((sx, 0, 0.52), (0.15, 0.15, 1.04)), timber, mat="timber", jitter=0.07)
        b.add(*prism((sx, 0), 1.04, 1.17, 0.105, 0.0, 4, twist=math.pi * 0.25), timber, mat="timber", jitter=0.07)
    for zz in (0.42, 0.80):
        b.add(*box((0, 0, zz), (2.26, 0.07, 0.13)), "#7a5a3a", mat="timber", jitter=0.06)
    for i in range(6):
        x = -0.9 + i * 0.36
        col = "#94724c" if i % 2 else "#886843"
        b.add(*box((x, -0.04, 0.52), (0.12, 0.05, 0.86)), col, mat="planks", jitter=0.06)


def build_signpost(b: Builder):
    b.add(*prism((0, 0), 0.0, 0.18, 0.24, 0.20, 6, twist=0.2), "#8a867d", mat="stone", jitter=0.07)
    b.add(*box((0, 0, 1.30), (0.15, 0.15, 2.44)), "#6b4a2f", mat="timber", jitter=0.07)
    b.add(*prism((0, 0), 2.52, 2.66, 0.12, 0.0, 4, twist=math.pi * 0.25), "#6b4a2f", mat="timber", jitter=0.07)
    # Board pointing +X at z=2.06.
    b.add(*box((0.30, -0.10, 2.06), (0.86, 0.06, 0.24)), "#a07d55", mat="planks", jitter=0.06)
    b.add(*box((0.795, -0.10, 2.12), (0.18, 0.06, 0.075), roll=math.pi * 0.25), "#a07d55", mat="planks", jitter=0.06)
    b.add(*box((0.795, -0.10, 2.00), (0.18, 0.06, 0.075), roll=-math.pi * 0.25), "#a07d55", mat="planks", jitter=0.06)
    # Board pointing -X at z=1.68.
    b.add(*box((-0.28, -0.10, 1.68), (0.86, 0.06, 0.24)), "#93714c", mat="planks", jitter=0.06)
    b.add(*box((-0.775, -0.10, 1.74), (0.18, 0.06, 0.075), roll=-math.pi * 0.25), "#93714c", mat="planks", jitter=0.06)
    b.add(*box((-0.775, -0.10, 1.62), (0.18, 0.06, 0.075), roll=math.pi * 0.25), "#93714c", mat="planks", jitter=0.06)


# ---- upgraded Phase 1 assets -------------------------------------------------

def build_pine(b: Builder):
    b.add(*prism((0, 0), 0.0, 1.6, 0.25, 0.15, 6, twist=0.3), "#6a4630", mat="bark", jitter=0.08)
    tiers = [
        (0.95, 1.48, 1.68, "#2f5d3a"),
        (1.85, 1.24, 1.58, "#356640"),
        (2.70, 0.96, 1.52, "#3c7047"),
        (3.48, 0.66, 1.58, "#447a4e"),
    ]
    for base_z, radius, height, colour in tiers:
        b.add(*cone((0, 0), base_z, radius, height, 7, twist=base_z * 0.7), colour, mat="foliage", jitter=0.07)


def build_stone(b: Builder):
    # Six-sided standing stone with one flat face toward -Y (the front, +Z in Godot).
    b.add(*prism((0, 0), 0.0, 2.7, 0.60, 0.44, 6), "#96938a", mat="rock", jitter=0.09)
    b.add(*prism((0, 0), 0.0, 0.32, 0.74, 0.60, 6), "#807d74", mat="rock", jitter=0.08)
    # Teal rune embedded in the front face: a tall bar and a diamond above it.
    # The face leans in with the taper (y = -0.52 at the foot, -0.38 at the top),
    # so the glow pieces sit half sunk into the stone across their full height.
    b.add(*box((0.0, -0.45, 1.42), (0.11, 0.10, 0.72)), "#22b8aa", mat="glow", jitter=0.0)
    b.add(*box((0.0, -0.425, 2.06), (0.16, 0.12, 0.16), roll=math.pi * 0.25), "#22b8aa", mat="glow", jitter=0.0)


def build_lantern(b: Builder):
    b.add(*box((0, 0, 0.11), (0.40, 0.40, 0.22)), "#8a867c", mat="stone", jitter=0.08)
    b.add(*box((0, 0, 1.16), (0.15, 0.15, 2.10)), "#5f4228", mat="timber", jitter=0.08)
    b.add(*box((0.34, 0, 2.12), (0.78, 0.11, 0.11)), "#5f4228", mat="timber", jitter=0.08)
    b.add(*box((0.21, 0, 1.88), (0.48, 0.07, 0.07), roll=-math.pi * 0.25), "#5f4228", mat="timber", jitter=0.07)
    b.add(*box((0.62, 0, 2.02), (0.05, 0.05, 0.12)), "#3a2f28", mat="flat", jitter=0.05)
    cx, cz = 0.62, 1.80
    b.add(*box((cx, 0, cz), (0.24, 0.24, 0.32)), "#ffc46b", mat="glow", jitter=0.0)
    b.add(*box((cx, 0, cz + 0.20), (0.36, 0.36, 0.07)), "#3a2f28", mat="flat", jitter=0.06)
    b.add(*box((cx, 0, cz + 0.27), (0.22, 0.22, 0.08)), "#3a2f28", mat="flat", jitter=0.06)
    b.add(*box((cx, 0, cz - 0.19), (0.32, 0.32, 0.06)), "#3a2f28", mat="flat", jitter=0.06)
    for dx in (-0.14, 0.14):
        for dy in (-0.14, 0.14):
            b.add(*box((cx + dx, dy, cz), (0.045, 0.045, 0.38)), "#3a2f28", mat="flat", jitter=0.05)


def build_campfire(b: Builder):
    rng = random.Random(5)
    for i in range(7):
        a = 2.0 * math.pi * i / 7 + 0.2
        cx, cy = math.cos(a) * 0.66, math.sin(a) * 0.66
        colour = rng.choice(["#7d7970", "#8f8a80", "#706d66"])
        b.add(
            *prism((cx, cy), 0.0, rng.uniform(0.18, 0.27), rng.uniform(0.17, 0.23), rng.uniform(0.10, 0.15), 5, twist=a),
            colour, mat="rock", jitter=0.08,
        )
    for i, yaw in enumerate((0.25, 1.05, 1.85, 2.65)):
        z = 0.15 if i % 2 == 0 else 0.27
        b.add(*box((0, 0, z), (1.08, 0.15, 0.15), yaw=yaw), "#4a3426", mat="timber", jitter=0.08)
    b.add(*cone((0, 0), 0.02, 0.34, 0.26, 7, twist=0.4), "#ff8a3a", mat="glow", jitter=0.05)
    for i in range(4):
        a = 1.3 + i * 1.55
        b.add(*box((math.cos(a) * 0.36, math.sin(a) * 0.36, 0.11), (0.12, 0.12, 0.09), yaw=a), "#ffb04a", mat="glow", jitter=0.06)


ASSETS = [
    ("cottage", build_cottage),
    ("dock", build_dock),
    ("bridge", build_bridge),
    ("well", build_well),
    ("shrine_crystal", build_shrine_crystal),
    ("rock", build_rock),
    ("bush", build_bush),
    ("grass_tuft", build_grass_tuft),
    ("bench", build_bench),
    ("crate", build_crate),
    ("barrel", build_barrel),
    ("fence", build_fence),
    ("signpost", build_signpost),
    ("pine", build_pine),
    ("stone", build_stone),
    ("lantern_post", build_lantern),
    ("campfire", build_campfire),
]


# ---- Blender plumbing --------------------------------------------------------

def make_material(name: str):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.node_tree else None
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bsdf.inputs["Roughness"].default_value = 1.0
        bsdf.inputs["Metallic"].default_value = 0.0
    mat.diffuse_color = (1.0, 1.0, 1.0, 1.0)
    return mat


def export_glb(obj, path: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    supported = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    wanted = {
        "filepath": str(path),
        "export_format": "GLB",
        "use_selection": True,
        "export_apply": True,
        "export_yup": True,
        "export_animations": False,
        "export_skins": False,
        "export_morph": False,
        "export_cameras": False,
        "export_lights": False,
        "export_extras": False,
        "export_texcoords": False,
        "export_normals": True,
        "export_tangents": False,
        "export_materials": "EXPORT",
        "export_vertex_color": "ACTIVE",
        "export_all_vertex_colors": False,
        "export_attributes": False,
        "export_image_format": "NONE",
    }
    kwargs = {k: v for k, v in wanted.items() if k == "filepath" or k in supported}
    bpy.ops.export_scene.gltf(**kwargs)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args(argv)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials = {name: make_material(name) for name in SLOTS}
    for index, (name, builder_fn) in enumerate(ASSETS):
        builder = Builder(seed=101 + index)
        builder_fn(builder)
        obj = builder.build(name, materials)
        export_glb(obj, out / f"{name}.glb")
        print(f"[blender] {name}: {len(builder.faces)} faces -> {name}.glb")
        bpy.data.objects.remove(obj, do_unlink=True)


if __name__ == "__main__":
    main()
