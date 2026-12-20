"""Minimal glTF 2.0 binary (.glb) writer and reader for the asset pipeline.

The writer covers what generated meshes need: non-indexed flat-shaded triangles
with positions, flat normals, per-vertex linear colours and named material
slots. The material names are the contract with Godot: MaterialLibrary.gd maps
each slot ("flat", "glow", "foliage", "grass", "stone", ...) to the shader
library in the Godot project's materials/ folder. Everything with UVs, textures or materials beyond
those slots is built in Blender and exported there.
"""
from __future__ import annotations

import json
import struct

_MAGIC = 0x46546C67
_CHUNK_JSON = 0x4E4F534A
_CHUNK_BIN = 0x004E4942


def _rgba(colour) -> tuple[float, float, float, float]:
    return tuple(colour) if len(colour) == 4 else (*colour, 1.0)


def write_glb(path, name: str, positions, normals, colors, material: str = "flat") -> None:
    """Write one triangle mesh with a single material slot."""
    write_glb_multi(path, name, [{"material": material, "positions": positions, "normals": normals, "colors": colors}])


def write_glb_multi(path, name: str, primitives) -> None:
    """Write one mesh with one primitive per material slot.

    primitives: list of {"material": str, "positions": [...], "normals": [...],
    "colors": [...]}. Every list holds flat-shaded, expanded triangle vertices
    (3 per triangle). Empty primitives are skipped.
    """
    chunks: list[bytes] = []
    buffer_views: list[dict] = []
    accessors: list[dict] = []
    materials: list[dict] = []
    material_index: dict[str, int] = {}
    prims: list[dict] = []
    offset = 0

    def add_view(data: bytes, target: int = 34962) -> int:
        nonlocal offset
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        chunks.append(data)
        offset += len(data)
        return len(buffer_views) - 1

    for prim in primitives:
        positions = list(prim["positions"])
        normals = list(prim["normals"])
        colors = [_rgba(c) for c in prim["colors"]]
        count = len(positions)
        if count == 0:
            continue
        if count % 3 != 0 or len(normals) != count or len(colors) != count:
            raise ValueError(f"{name}: bad primitive '{prim['material']}' (positions/normals/colors must be aligned triangles)")

        mat = prim["material"]
        if mat not in material_index:
            material_index[mat] = len(materials)
            materials.append(
                {
                    "name": mat,
                    "pbrMetallicRoughness": {
                        "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                        "metallicFactor": 0.0,
                        "roughnessFactor": 1.0,
                    },
                }
            )

        pos = b"".join(struct.pack("<3f", *p) for p in positions)
        nrm = b"".join(struct.pack("<3f", *n) for n in normals)
        col = b"".join(struct.pack("<4f", *c) for c in colors)
        pos_view = add_view(pos)
        nrm_view = add_view(nrm)
        col_view = add_view(col)

        xs = [p[0] for p in positions]
        ys = [p[1] for p in positions]
        zs = [p[2] for p in positions]
        base = len(accessors)
        accessors.append(
            {
                "bufferView": pos_view,
                "componentType": 5126,
                "count": count,
                "type": "VEC3",
                "min": [min(xs), min(ys), min(zs)],
                "max": [max(xs), max(ys), max(zs)],
            }
        )
        accessors.append({"bufferView": nrm_view, "componentType": 5126, "count": count, "type": "VEC3"})
        accessors.append({"bufferView": col_view, "componentType": 5126, "count": count, "type": "VEC4"})
        prims.append(
            {
                "attributes": {"POSITION": base, "NORMAL": base + 1, "COLOR_0": base + 2},
                "material": material_index[mat],
                "mode": 4,
            }
        )

    if not prims:
        raise ValueError(f"{name}: no triangles to write")

    binary = b"".join(chunks)
    binary += b"\x00" * (-len(binary) % 4)

    doc = {
        "asset": {"version": "2.0", "generator": "songbinder pipeline"},
        "scene": 0,
        "scenes": [{"name": name, "nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "meshes": [{"name": name, "primitives": prims}],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(binary)}],
    }
    json_bytes = json.dumps(doc, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * (-len(json_bytes) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(binary)
    with open(path, "wb") as f:
        f.write(struct.pack("<3I", _MAGIC, 2, total))
        f.write(struct.pack("<2I", len(json_bytes), _CHUNK_JSON))
        f.write(json_bytes)
        f.write(struct.pack("<2I", len(binary), _CHUNK_BIN))
        f.write(binary)


def read_document(path) -> dict:
    """Return the JSON chunk of a GLB file."""
    with open(path, "rb") as f:
        data = f.read()
    magic, version, _length = struct.unpack_from("<3I", data, 0)
    if magic != _MAGIC or version != 2:
        raise ValueError(f"{path} is not a GLB 2.0 file")
    offset = 12
    while offset + 8 <= len(data):
        length, kind = struct.unpack_from("<2I", data, offset)
        start = offset + 8
        if kind == _CHUNK_JSON:
            return json.loads(data[start : start + length].decode("utf-8"))
        offset = start + length
    raise ValueError(f"{path} has no JSON chunk")


def stats(path) -> tuple[int, list[str]]:
    """Return (triangle count, material names) for a GLB."""
    doc = read_document(path)
    tris = 0
    for mesh in doc.get("meshes", []):
        for prim in mesh.get("primitives", []):
            if prim.get("mode", 4) != 4:
                continue
            attrs = prim.get("attributes", {})
            accessor = prim["indices"] if "indices" in prim else attrs.get("POSITION")
            if accessor is not None:
                tris += doc["accessors"][accessor]["count"] // 3
    materials = [m.get("name", "?") for m in doc.get("materials", [])]
    return tris, materials
