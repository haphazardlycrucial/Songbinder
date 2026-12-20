"""Blender characters — Phase 3, built with MPFB2 (MakeHuman Plugin For Blender).

Run through pipeline/build_assets.py, or alone (WITHOUT --factory-startup so the
MPFB extension installed in the portable Blender stays enabled):

  tools/blender/blender.exe --background --python pipeline/generators/blender_characters.py \
      -- --out C:/Users/hapha/Documents/twisted-temp/assets/models [--only wren]

For each entry in CHARACTERS the script:
  1. creates a basemesh with MPFB2 HumanService.create_human(macro_detail_dict=...)
     (detailed helper cubes stay on until the rig is fitted to them)
  2. layers the detail targets in spec["targets"] (face shape, body measures) as
     extra shape keys on top of the macro phenotype
  3. adds the built-in "game_engine_with_breast" rig BEFORE clothes, as MPFB2
     requires, then _extend_rig adds spine_04, scapula_l/r (shoulder blades),
     upperarm_twist / lowerarm_twist and eye_l/r: 64 bones, UE-style names
  4. sets the CC0 MakeHuman skin (GAMEENGINE material = Principled BSDF + image
     textures, which the glTF exporter can embed) and equips CC0 assets from the
     makehuman_system_assets pack (eyes, brows, lashes, hair) — the recolored
     wren_suntan / braid01_copper / eyebrow006_auburn / low-poly-green assets
     come from pipeline/generators/character_assets.py
  5. bakes the shape-key mix, applies the MASK modifiers (helper geometry and
     covered body faces are removed), keeps the ARMATURE modifier
  6. builds the outfit. spec["outfit"] == "rogue" (Wren now) builds the slim
     layered battle-rogue set in code (_build_outfit_rogue): fitted dark wrap top
     with front lacing and a diagonal chest sash, cropped open leather jacket with
     long coat tails at the back (bare midriff between), dark cloth sleeves with
     leather straps and bracers, olive twill leggings with thigh straps and a
     thigh knife, slim tall boots built from the body legs (folded cuff, straps,
     soles), low double belt with brass buckle, studs, pouch, green potion flask
     and hip dagger, a three-piece layered leather shoulder guard with steel rims,
     a dusk wool hood-mantle and a bone linen neckline trim, matte earth colours.
     spec["outfit"] == "armor" fits the Sketchfab plate set "Free - Female
     Armor - GameReady" by Kaan Tezcan (CC-BY 4.0) with _build_armor —
     breastplate with pauldrons, back plate with hip skirt (with its own
     normal/metal maps), bracers and greaves over the boots. Any other truthy
     value builds the ranger set in code (_build_outfit): an open cropped leather vest
     with gold piping over an embroidered grey camisole, a bare midriff, a
     studded leather belt with buckle and pouch, a layered ragged wrap skirt
     (embroidered wool over a dark under-skirt), leather bracers with gold
     bands, one engraved steel pauldron on the left shoulder, and a gem pendant.
     Most pieces are radial shells generated from the body's own outline and
     painted procedural textures (grain, weave, embroidery, engraving); the
     garments carry skin weights and deform with the rig. The boots are the CC0
     "viking boots" asset from the suits02 pack (the rogue outfit builds its own
     slim boots from the body legs instead). The outfit maps listed above and the
     hair are the same for every outfit. The hair is the braided style
     from "12 Real-time woman Hairstyles collection 02" by Vincent Freelance
     (CC-BY 4.0, fitted by _build_hair_cards).
  7. shrinks textures above 1024 px and exports one GLB per character: meshes,
     skeleton, skin weights, UVs and embedded textures. No animation is exported
     in the GLB; for Wren _bake_motion retargets the CC0 Quaternius clips
     (walk, jog, sprint) onto her rig and writes wren_motion.json next to the
     GLB, which Twisted Tempo's Bard.gd plays (idle and lute playing stay in
     GDScript).

Everything is local: the MPFB2 2.0.18 extension and the CC0 asset pack are installed
inside tools/blender/portable (gitignored). No account, no API key, no network call.

Coordinates: Blender Z up, front at -Y; the glTF exporter turns that into Godot's
Y up, front at +Z. Feet sit at z = 0, height ~1.66 m.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
import traceback
from pathlib import Path

import bmesh
import bpy
import mathutils
import mathutils
from mathutils import Quaternion, Vector

from bl_ext.user_default.mpfb.services.humanservice import HumanService
from bl_ext.user_default.mpfb.services.locationservice import LocationService
from bl_ext.user_default.mpfb.services.targetservice import TargetService

# Where MPFB2 keeps the unpacked CC0 asset pack (inside the portable Blender).
USER_DATA = Path(LocationService.get_user_data())
TARGET_ROOT = Path(__file__).resolve().parents[2] / "tools" / "blender" / "portable" / "extensions" / "user_default" / "mpfb" / "data" / "targets"

MAX_TEXTURE = 1024

# Wren's hair cards: the braided style (back row, third from the left) from
# "12 Real-time woman Hairstyles collection 02" by Vincent Freelance (CC-BY 4.0).
# The download lives in the gitignored tools/downloads folder.
HAIR_CARDS_SRC = (
    Path(__file__).resolve().parents[2] / "tools" / "downloads" / "sketchfab_hairstyles09"
    / "12_real-time_woman_hairstyles_collection_02.glb"
)
# Landmarks of that figure in the imported file (Blender metres: x right, y back,
# z up; 12 figures stand in two rows, the back row sits at y 0.28..0.52).
# The target figure is boxed by x -1.05..-0.76, y > 0.235, z 1.20..1.97.
HAIR_BOX = (-1.05, -0.76, 0.235, 0.60, 1.20, 1.97)   # x0, x1, y0, y1, z0, z1
HAIR_SRC_CX = -0.900      # head centre x
HAIR_SRC_CY = 0.385       # head centre y (depth)
HAIR_SRC_HALF = 0.089     # head half width at the ears
HAIR_SRC_CROWN = 1.901    # top of the skull (hair top is 1.916)

# Wren's plate armour: "Free - Female Armor - GameReady" by Kaan Tezcan (CC-BY 4.0).
# The "(1)" download has the smaller textures; both files hold the same three meshes
# (breastplate + pauldrons, back plate + hip skirt, bracers + greaves).
ARMOR_SRC = (
    Path(__file__).resolve().parents[2] / "tools" / "downloads" / "sketchfab_hairstyles09"
    / "free_-_female_armor_-_gameready (1).glb"
)
# Landmarks of the armour file (Blender metres: x right, y back, z up), measured
# from its meshes: waist = bottom of the breastplate, top = collar top, chest centre.
ARMOR_WAIST_Z, ARMOR_TOP_Z, ARMOR_Y_C = 1.867, 2.444, -0.052
# Fit tuning (found by overlaying the armour on Wren in Blender):
ARMOR_TORSO_S = 1.10      # multiplier on (collar - waist) span match
ARMOR_FRONT_DZ = 0.030    # breastplate + pauldrons raised so the collar meets the neck
ARMOR_BACK_DY = -0.012    # back plate + hip skirt moved forward to close the waist gap
ARMOR_BRACER_S = 0.64     # along the forearm
ARMOR_BRACER_START = -0.02
ARMOR_GREAVE_SR = 1.10    # radial scale so the greaves wrap the viking boots
ARMOR_GREAVE_GX, ARMOR_GREAVE_GY = 0.028, -0.010
ARMOR_GREAVE_UP, ARMOR_GREAVE_DOWN = 0.02, 0.02

# Wren's locomotion clips: Quaternius "Universal Animation Library 1" (Standard),
# CC0 1.0, no credit required. The download lives in the gitignored tools/downloads
# folder. UAL1_Standard.glb holds the in-place clips, UAL1_Standard_RM.glb the same
# clips with root motion (used only to measure each clip's real travel speed).
UAL_DIR = Path(__file__).resolve().parents[2] / "tools" / "downloads" / "quaternius_ual"
UAL_SRC = UAL_DIR / "UAL1_Standard.glb"
UAL_RM_SRC = UAL_DIR / "UAL1_Standard_RM.glb"
UAL_CLIPS = (("walk", "Walk_Loop"), ("jog", "Jog_Fwd_Loop"), ("sprint", "Sprint_Loop"))
MOTION_FILE = "wren_motion.json"
# Lighter, swifter variants of jog and sprint for Wren's default gait (the raw
# clips stay in the file as "jog" and "sprint" for later use): chest lean target
# (rad), arm swing kept (fraction), bounce kept, finger curl kept, stride scale,
# body/twist kept (fraction of the cycle-mean residual), thigh swing kept, knee
# bend kept around its mean (kick), fore-aft pelvis pitch kept (over body damp),
# side sway kept, fore-aft travel kept, clavicle motion kept and shoulder drop.
LIGHT_CLIPS = {
    "jog": {"lean": 0.07, "arms": 0.60, "bob": 0.34, "fingers": 0.55, "cycle": 0.62,
            "body": 0.42, "twist": 0.44, "legs": 0.76, "knee": 1.14, "pitch": 1.15,
            "sway": 0.35, "fore": 1.25, "shoulders": 0.36, "drop": 0.055,
            "arms_in": 0.46, "legs_in": 0.060},
    "sprint": {"lean": 0.08, "arms": 0.56, "bob": 0.30, "fingers": 0.50, "cycle": 0.64,
               "body": 0.40, "twist": 0.42, "legs": 0.72, "knee": 1.18, "pitch": 1.15,
               "sway": 0.35, "fore": 1.25, "shoulders": 0.34, "drop": 0.065,
               "arms_in": 0.36, "legs_in": 0.055},
}
# The walk clip keeps its own natural shape; it only gets the limb tuck (arms
# and legs a little closer to the body's centre line). Radians about the back
# axis at the shoulder / hip; left and right are mirrored.
WALK_TUCK = {"arms_in": 0.05, "legs_in": 0.050}

# Source bone -> Wren bone. The UAL mannequin uses the same UE-style names as the
# MPFB "game_engine" rig for the body, the fingers and the toes.
MOTION_BONES = {
    "pelvis": "pelvis", "spine_01": "spine_01", "spine_02": "spine_02", "spine_03": "spine_03",
    "neck_01": "neck_01", "head": "Head",
    "clavicle_l": "clavicle_l", "clavicle_r": "clavicle_r",
    "upperarm_l": "upperarm_l", "upperarm_r": "upperarm_r",
    "lowerarm_l": "lowerarm_l", "lowerarm_r": "lowerarm_r",
    "hand_l": "hand_l", "hand_r": "hand_r",
    "thigh_l": "thigh_l", "thigh_r": "thigh_r", "calf_l": "calf_l", "calf_r": "calf_r",
    "foot_l": "foot_l", "foot_r": "foot_r", "ball_l": "ball_l", "ball_r": "ball_r",
}
for _finger in ("thumb", "index", "middle", "ring", "pinky"):
    for _seg in ("01", "02", "03"):
        for _side in ("l", "r"):
            MOTION_BONES[f"{_finger}_{_seg}_{_side}"] = f"{_finger}_{_seg}_{_side}"

# Character roster. Add a new entry here and run the generator again.
#   macro   MPFB2 phenotype: gender (0 male .. 1 female), age, muscle, weight,
#           proportions, height, cupsize, firmness (0..1) and race mix
#   targets (target path under data/targets without .target.gz, weight 0..1)
#   skin    (subdir, folder, extension) under the MPFB user data dir
#   parts   (asset_type, subdir, asset name, material type), equipped in order
#   outfit  build the procedural outfit (bodice, skirt, boots, bands, jewelry)
CHARACTERS = {
    "wren": {
        "macro": {
            "gender": 1.0, "age": 0.35, "muscle": 0.42, "weight": 0.36,
            "proportions": 0.80, "height": 0.62, "cupsize": 0.65, "firmness": 0.72,
            "race": {"asian": 0.05, "caucasian": 0.90, "african": 0.05},
        },
        "targets": [
            # Face: soft but defined jaw (visible jaw corner, full cheeks, rounded
            # chin), large eyes, small nose, fuller lips, gently arched brows (the
            # brow asset supplies the thickness).
            ("head/head-oval", 0.65), ("head/head-fat-decr", 0.25), ("head/head-scale-horiz-decr", 0.30),
            ("chin/chin-width-decr", 0.22), ("chin/chin-bones-decr", 0.08), ("chin/chin-prominent-decr", 0.05),
            ("chin/chin-height-decr", 0.15),
            ("cheek/l-cheek-bones-incr", 0.45), ("cheek/r-cheek-bones-incr", 0.45),
            ("cheek/l-cheek-volume-decr", 0.12), ("cheek/r-cheek-volume-decr", 0.12),
            ("cheek/l-cheek-inner-decr", 0.04), ("cheek/r-cheek-inner-decr", 0.04),
            ("eyes/l-eye-scale-incr", 0.58), ("eyes/r-eye-scale-incr", 0.58),
            ("eyes/l-eye-corner2-up", 0.42), ("eyes/r-eye-corner2-up", 0.42),
            ("eyes/l-eye-eyefold-angle-up", 0.36), ("eyes/r-eye-eyefold-angle-up", 0.36),
            ("eyes/l-eye-height2-incr", 0.26), ("eyes/r-eye-height2-incr", 0.26),
            ("eyes/l-eye-bag-decr", 0.38), ("eyes/r-eye-bag-decr", 0.38),
            ("eyebrows/eyebrows-angle-up", 0.14), ("eyebrows/eyebrows-trans-down", 0.10),
            ("nose/nose-scale-horiz-decr", 0.40), ("nose/nose-point-width-decr", 0.45),
            ("nose/nose-hump-decr", 0.55), ("nose/nose-scale-depth-decr", 0.30),
            ("nose/nose-nostrils-width-decr", 0.35),
            ("mouth/mouth-upperlip-volume-incr", 0.62), ("mouth/mouth-lowerlip-volume-incr", 0.66),
            ("mouth/mouth-cupidsbow-incr", 0.45), ("mouth/mouth-scale-horiz-decr", 0.20),
            ("ears/l-ear-scale-decr", 0.22), ("ears/r-ear-scale-decr", 0.22),
            ("neck/neck-scale-horiz-decr", 0.30), ("neck/neck-scale-depth-decr", 0.18),
            # Figure: lean and athletic with a fuller bust — toned waist and limbs,
            # long legs, soft hourglass hips, narrow shoulders.
            ("torso/measure-bust-circ-incr", 0.50), ("torso/measure-underbust-circ-decr", 0.26),
            ("torso/measure-waist-circ-decr", 0.48), ("torso/measure-hips-circ-incr", 0.36),
            ("torso/measure-waisttohip-dist-incr", 0.24), ("torso/measure-shoulder-dist-decr", 0.45),
            ("torso/torso-vshape-decr", 0.25), ("torso/torso-muscle-dorsi-incr", 0.25),
            ("torso/torso-scale-depth-decr", 0.12),
            ("stomach/stomach-tone-incr", 0.55), ("stomach/stomach-pregnant-decr", 0.30),
            ("arms/measure-upperarm-circ-decr", 0.25),
            ("legs/measure-thigh-circ-decr", 0.28), ("legs/measure-calf-circ-decr", 0.18),
            ("legs/measure-knee-circ-decr", 0.10),
            ("legs/upperlegs-height-incr", 0.14), ("legs/lowerlegs-height-incr", 0.08),
            # Fuller, closer bust (cleavage and definition); fuller glutes that sit a
            # touch lower and further back, without changing the overall silhouette much.
            ("breast/breast-dist-incr", 0.22), ("breast/breast-volume-vert-up", 0.28),
            ("breast/breast-point-incr", 0.20),
            ("buttocks/buttocks-volume-incr", 0.40), ("hip/hip-scale-horiz-incr", 0.12),
            ("hip/hip-trans-down", 0.12), ("hip/hip-trans-backward", 0.10),
        ],
        "rig": "game_engine_with_breast",
        "skin": ("skins", "wren_suntan", "mhmat"),
        "parts": [
            ("Eyes", "eyes", "low-poly-green", "GAMEENGINE"),
            ("Eyebrows", "eyebrows", "eyebrow006_auburn", "MAKESKIN"),
            ("Eyelashes", "eyelashes", "eyelashes04", "MAKESKIN"),
            ("Clothes", "clothes", "rehmanpolanski_viking_boots", "GAMEENGINE"),
        ],
        "outfit": "rogue",   # "rogue" = fitted battle-rogue set, "armor" = Sketchfab plate set, "ranger" = old ranger set
    },
}


def _asset(subdir: str, folder: str, ext: str) -> str:
    path = USER_DATA / subdir / folder / f"{folder}.{ext}"
    if not path.exists():
        # Some folders (eyes/low-poly-green) keep the original file base name.
        found = sorted((USER_DATA / subdir / folder).glob(f"*.{ext}"))
        if len(found) == 1:
            path = found[0]
    if not path.exists():
        raise FileNotFoundError(f"MPFB asset missing: {path}")
    return str(path)


def _clear_scene() -> None:
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def _select_only(obj) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def _apply_targets(basemesh, targets: list) -> None:
    for rel, weight in targets:
        path = TARGET_ROOT / f"{rel}.target.gz"
        if not path.exists():
            raise FileNotFoundError(f"MPFB target missing: {path}")
        TargetService.load_target(basemesh, str(path), weight=weight)


def _bake_shape_keys_and_masks(basemesh) -> None:
    """Freeze the phenotype shape mix, then apply the MASK modifiers.

    MPFB stores macro and detail targets as shape keys, so mask modifiers cannot
    be applied until the mix is baked (shape_key_remove with apply_mix). Clothes
    add MASK modifiers to the basemesh that delete body faces hidden under clothes.
    """
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            continue
        if obj.data.shape_keys is not None:
            _select_only(obj)
            bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
        for mod in list(obj.modifiers):
            if mod.type == "MASK":
                _select_only(obj)
                bpy.ops.object.modifier_apply(modifier=mod.name)
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            for mod in obj.modifiers:
                if mod.type not in {"ARMATURE"}:
                    raise RuntimeError(f"{obj.name}: unexpected modifier {mod.type} left after baking")


def _limit_textures(limit: int) -> list[str]:
    shrunk = []
    for img in bpy.data.images:
        if img.size[0] > limit or img.size[1] > limit:
            img.scale(limit, limit)
            shrunk.append(img.name)
    return shrunk


def _mesh_bounds(obj) -> tuple[float, float, float, float]:
    xs, ys, zs = [], [], []
    for v in obj.data.vertices:
        co = obj.matrix_world @ v.co
        xs.append(co.x)
        ys.append(co.y)
        zs.append(co.z)
    return min(xs), max(xs), min(zs), max(zs)


def _export_glb(rig, meshes: list, path: Path) -> None:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes + [rig]:
        obj.hide_set(False)
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig
    supported = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    wanted = {
        "filepath": str(path),
        "export_format": "GLB",
        "use_selection": True,
        "export_apply": False,
        "export_yup": True,
        "export_animations": False,
        "export_skins": True,
        "export_def_bones": False,
        "export_morph": False,
        "export_cameras": False,
        "export_lights": False,
        "export_extras": False,
        "export_materials": "EXPORT",
        "export_image_format": "AUTO",
        "export_tangents": False,
        "export_texcoords": True,
        "export_normals": True,
        "export_rest_position_armature": True,
    }
    kwargs = {k: v for k, v in wanted.items() if k == "filepath" or k in supported}
    bpy.ops.export_scene.gltf(**kwargs)


# ---- outfit (procedural garments skinned to the game_engine rig) ---------------

ARM_BONES = (
    "clavicle_l", "clavicle_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r",
    "hand_l", "hand_r",
)


def _wren_material(name: str, hex_colour: str, roughness: float, metallic: float = 0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.node_tree else None
    r = int(hex_colour[1:3], 16) / 255.0
    g = int(hex_colour[3:5], 16) / 255.0
    b = int(hex_colour[5:7], 16) / 255.0

    def _lin(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (_lin(r), _lin(g), _lin(b), 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        spec = bsdf.inputs.get("Specular IOR Level")
        if spec is not None:
            spec.default_value = 0.5
    mat.diffuse_color = (r, g, b, 1.0)
    return mat


def _body_info(basemesh):
    """Per-vertex world position, arm weight and skin weights of the body."""
    mw = basemesh.matrix_world.copy()
    arm_groups = set()
    for g in basemesh.vertex_groups:
        if g.name in ARM_BONES or g.name.startswith(("thumb_", "index_", "middle_", "ring_", "pinky_")):
            arm_groups.add(g.index)
    gnames = {g.index: g.name for g in basemesh.vertex_groups}
    pos = {}
    armw = {}
    vw = {}
    for v in basemesh.data.vertices:
        pos[v.index] = mw @ v.co
        w = 0.0
        weights = {}
        for ge in v.groups:
            if ge.group in arm_groups:
                w += ge.weight
            if ge.weight > 0.001:
                weights[gnames[ge.group]] = ge.weight
        armw[v.index] = w
        vw[v.index] = weights
    return pos, armw, vw


def _apply_solidify(obj, thickness: float) -> None:
    if thickness <= 0.0:
        return
    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = -1.0
    _select_only(obj)
    bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def _copy_region(basemesh, info, name: str, keep_face, offset_fn, material, thickness: float, min_arm: float = -1.0):
    """Duplicate the body faces that pass keep_face and push them along the normal.

    keep_face(centroid: Vector, arm_weight: float) -> bool. The copy keeps the
    body's vertex groups and armature modifier, so it follows the rig.
    min_arm >= 0 also requires the face to sit on an arm (arm weight >= min_arm).
    """
    pos, armw = info[0], info[1]
    obj = basemesh.copy()
    obj.data = basemesh.data.copy()
    obj.name = name
    obj.data.name = name
    obj.animation_data_clear()
    bpy.context.scene.collection.objects.link(obj)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    bm.normal_update()
    mw = obj.matrix_world.copy()
    rot = mw.to_3x3()
    # Key the normals by the BMVert objects themselves: bmesh renumbers v.index
    # once faces are deleted, so index lookups would use a neighbour's normal.
    vn = {v: (rot @ v.normal).normalized() for v in bm.verts}
    empty_n = sum(1 for n in vn.values() if n.length < 0.5)
    # Vertex indices are still the mesh indices here, before the delete below.
    kill = []
    for f in bm.faces:
        c = Vector((0.0, 0.0, 0.0))
        aw = 0.0
        for v in f.verts:
            c += pos[v.index]
            aw += armw[v.index]
        c /= len(f.verts)
        aw /= len(f.verts)
        if not keep_face(c, aw) or (min_arm >= 0.0 and aw < min_arm):
            kill.append(f)
    if kill:
        bmesh.ops.delete(bm, geom=kill, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    inv = mw.inverted().to_3x3()
    offs = []
    for v in bm.verts:
        wco = mw @ v.co
        n = vn[v]
        off = offset_fn(wco, n)
        offs.append(off)
        v.co = v.co + inv @ (n * off)
    faces_left = len(bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    # Drop the body's painted vertex colours; they would tint the garment.
    for ca in list(obj.data.color_attributes):
        obj.data.color_attributes.remove(ca)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    for p in obj.data.polygons:
        p.material_index = 0
    _apply_solidify(obj, thickness)
    print(f"[outfit] {name}: src_faces={faces_left} final_polys={len(obj.data.polygons)} "
          f"offset={min(offs):.3f}..{max(offs):.3f} empty_normals={empty_n}", flush=True)
    return obj


def _make_skinned(basemesh, rig, name: str, verts_world: list, faces: list, material, weights_fn,
                  thickness: float = 0.0, smooth: bool = True, uvs: list | None = None):
    """New mesh object from world-space points, skinned to the rig."""
    mw = basemesh.matrix_world.copy()
    inv = mw.inverted()
    local = [inv @ p for p in verts_world]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in local], [], faces)
    mesh.update()
    if uvs is not None:
        layer = mesh.uv_layers.new(name="UVMap")
        for loop in mesh.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
    mesh.materials.append(material)
    for p in mesh.polygons:
        p.use_smooth = smooth
        p.material_index = 0
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = mw
    groups = {}

    def _group(gname: str):
        if gname not in groups:
            groups[gname] = obj.vertex_groups.new(name=gname)
        return groups[gname]

    for i, p in enumerate(verts_world):
        for gname, w in weights_fn(p).items():
            if w > 1e-4:
                _group(gname).add([i], w, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    obj.parent = rig
    _apply_solidify(obj, thickness)
    return obj


def _ring_band(basemesh, info, rig, name: str, z0: float, z1: float, gap: float, material, weights_fn,
               n_seg: int = 36, thickness: float = 0.003):
    """A slim band circling the torso between heights z0 (bottom) and z1 (top)."""
    pos, armw = info[0], info[1]
    verts = []
    for zr in (z0, z1):
        pts = [p for i, p in pos.items() if abs(p.z - zr) <= 0.04 and armw[i] <= 0.3 and abs(p.x) <= 0.32]
        if not pts:
            pts = [Vector((0.14, 0.09, zr)), Vector((-0.14, -0.09, zr))]
        ys = [q.y for q in pts]
        cy = (min(ys) + max(ys)) * 0.5
        rs = []
        for j in range(n_seg):
            th = 2.0 * math.pi * j / n_seg
            c, s = math.cos(th), math.sin(th)
            rs.append(max(q.x * c + (q.y - cy) * s for q in pts))
        rs = [(rs[j - 1] + 2.0 * rs[j] + rs[(j + 1) % n_seg]) * 0.25 for j in range(n_seg)]
        for j in range(n_seg):
            th = 2.0 * math.pi * j / n_seg
            rad = rs[j] + gap
            verts.append(Vector((rad * math.cos(th), cy + rad * math.sin(th), zr)))
    faces = []
    for j in range(n_seg):
        j2 = (j + 1) % n_seg
        a, b, c, d = j, j2, n_seg + j2, n_seg + j
        p0, p1, p2 = verts[a], verts[b], verts[c]
        nrm = (p1 - p0).cross(p2 - p0)
        mid = (p0 + p1 + p2 + verts[d]) * 0.25
        if nrm.dot(Vector((mid.x, mid.y, 0.0))) < 0.0:
            faces.append([a, d, c, b])
        else:
            faces.append([a, b, c, d])
    return _make_skinned(basemesh, rig, name, verts, faces, material, weights_fn, thickness)


def _icosphere(center: Vector, radius: float, subdivisions: int = 2):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    bm.verts.ensure_lookup_table()
    verts = [center + v.co.copy() for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return verts, faces


def _torus(center: Vector, axis: str, major_r: float, minor_r: float, n_major: int = 14, n_minor: int = 6):
    """Torus around X, Y or Z axis at center."""
    a = {"x": Vector((1, 0, 0)), "y": Vector((0, 1, 0)), "z": Vector((0, 0, 1))}[axis]
    u = Vector((0, 0, 1)) if axis != "z" else Vector((1, 0, 0))
    v = a.cross(u).normalized()
    verts = []
    for i in range(n_major):
        th = 2.0 * math.pi * i / n_major
        radial = u * math.cos(th) + v * math.sin(th)
        for j in range(n_minor):
            ph = 2.0 * math.pi * j / n_minor
            verts.append(center + radial * (major_r + minor_r * math.cos(ph)) + a * (minor_r * math.sin(ph)))
    faces = []
    for i in range(n_major):
        i2 = (i + 1) % n_major
        for j in range(n_minor):
            j2 = (j + 1) % n_minor
            faces.append([i * n_minor + j, i2 * n_minor + j, i2 * n_minor + j2, i * n_minor + j2])
    return verts, faces


def _tube(p0: Vector, p1: Vector, radius: float, sides: int = 6, rings: int = 4):
    """Thin cylinder from p0 to p1 with capped ends (slightly segmented for smooth skinning)."""
    d = (p1 - p0)
    length = d.length
    if length < 1e-6:
        return [], []
    w = d / length
    u = w.cross(Vector((0, 0, 1)) if abs(w.z) < 0.9 else Vector((1, 0, 0))).normalized()
    v = w.cross(u).normalized()
    verts = []
    for r in range(rings):
        c = p0 + d * (r / (rings - 1))
        for i in range(sides):
            a = 2.0 * math.pi * i / sides
            verts.append(c + (u * math.cos(a) + v * math.sin(a)) * radius)
    faces = []
    for r in range(rings - 1):
        for i in range(sides):
            i2 = (i + 1) % sides
            faces.append([r * sides + i, r * sides + i2, (r + 1) * sides + i2, (r + 1) * sides + i])
    return verts, faces


def _merge(parts):
    """Merge [(verts, faces), ...] into one (verts, faces) pair."""
    verts = []
    faces = []
    for vs, fs in parts:
        base = len(verts)
        verts.extend(vs)
        faces.extend([[base + i for i in f] for f in fs])
    return verts, faces


TAU = 2.0 * math.pi
OUTFIT_TEX = Path(__file__).resolve().parents[1] / "_gen" / "characters"


def _wren_texture_material(name: str, image: str, roughness: float, metallic: float = 0.0,
                           normal_image: str | None = None, normal_strength: float = 1.0):
    """Outfit material whose base colour is a generated texture (pipeline/_gen),
    plus an optional generated tangent-space normal map (weave, grain, creases)."""
    mat = _wren_material(name, "#808080", roughness, metallic)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF") if nt else None
    path = OUTFIT_TEX / image
    if bsdf is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(str(path), check_existing=True)
        tex.location = (-420, 260)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if normal_image:
            ntex = nt.nodes.new("ShaderNodeTexImage")
            ntex.image = bpy.data.images.load(str(OUTFIT_TEX / normal_image), check_existing=True)
            ntex.image.colorspace_settings.name = "Non-Color"
            ntex.location = (-640, -160)
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.location = (-320, -160)
            nmap.inputs["Strength"].default_value = normal_strength
            nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def _body_outline(pos, armw, n_seg: int, zr: float, half: float = 0.04):
    """Radial reach of the torso slab around zr for each ring column, plus its centre y.

    Returns (rs, cy): rs[j] is the largest reach of the body in the direction of
    column j (angle TAU*j/n_seg in the XY plane), lightly smoothed around the ring.
    """
    pts = [p for i, p in pos.items() if abs(p.z - zr) <= half and armw[i] <= 0.3 and abs(p.x) <= 0.34]
    if not pts:
        return None
    ys = [q.y for q in pts]
    cy = (min(ys) + max(ys)) * 0.5
    rs = []
    for j in range(n_seg):
        th = TAU * j / n_seg
        c, s = math.cos(th), math.sin(th)
        rs.append(max(q.x * c + (q.y - cy) * s for q in pts))
    rs = [(rs[j - 1] + 2.0 * rs[j] + rs[(j + 1) % n_seg]) * 0.25 for j in range(n_seg)]
    return rs, cy


def _poly_tube(points: list, radius: float, sides: int = 6, closed: bool = False):
    """Thin tube along a polyline (or closed loop)."""
    parts = []
    n = len(points)
    last = n if closed else n - 1
    for k in range(last):
        parts.append(_tube(points[k], points[(k + 1) % n], radius, sides, 2))
    return _merge(parts)


def _rbox(center: Vector, ax: Vector, ay: Vector, az: Vector, half, bevel: float = 0.0):
    """Rounded box: half extents along the three (orthonormal) axes."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=2.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * half[0], v.co.y * half[1], v.co.z * half[2]))
    if bevel > 0.0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, offset_type="OFFSET", segments=2,
                        profile=0.5, affect="EDGES")
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    idx = {v: i for i, v in enumerate(bm.verts)}
    verts = [center + ax * v.co.x + ay * v.co.y + az * v.co.z for v in bm.verts]
    faces = [[idx[v] for v in f.verts] for f in bm.faces]
    bm.free()
    return verts, faces


def _dome_patch(center: Vector, axis: Vector, outer: Vector, radius: float, phi0: float, phi1: float,
                n_lon: int = 32, n_lat: int = 5, lon0: float = 0.0, lon1: float = TAU, closed: bool = True,
                planar_uv: bool = False, planar_scale: float = 1.0):
    """Spherical shell piece around `axis` from polar angle phi0 to phi1 (rad).

    Angle 0 on the shell points along `outer` (projected perpendicular to axis);
    lon0..lon1 (rad, may be negative) spans the patch around that direction.
    Returns (verts, faces, uvs).
    """
    a = axis.normalized()
    o = (outer - a * outer.dot(a)).normalized()
    e2 = a.cross(o).normalized()
    verts = []
    uvs = []
    for i in range(n_lat):
        phi = phi0 + (phi1 - phi0) * i / (n_lat - 1)
        for j in range(n_lon):
            th = lon0 + (lon1 - lon0) * j / (n_lon - 1 if not closed else n_lon)
            dirv = a * math.cos(phi) + (o * math.cos(th) + e2 * math.sin(th)) * math.sin(phi)
            p = center + dirv * radius
            verts.append(p)
            if planar_uv:
                uvs.append((0.5 + (p - center).dot(o) / (2.0 * planar_scale),
                            0.5 + (p - center).dot(e2) / (2.0 * planar_scale)))
            else:
                uvs.append((j / max(1, n_lon - 1), i / max(1, n_lat - 1)))
    faces = []
    cols = n_lon if closed else n_lon - 1
    for i in range(n_lat - 1):
        for j in range(cols):
            j2 = (j + 1) % n_lon
            a_, b_ = i * n_lon + j, i * n_lon + j2
            c_, d_ = (i + 1) * n_lon + j2, (i + 1) * n_lon + j
            p0, p1, p2 = verts[a_], verts[b_], verts[c_]
            nrm = (p1 - p0).cross(p2 - p0)
            if nrm.dot(p0 - center) < 0.0:
                faces.append([a_, d_, c_, b_])
            else:
                faces.append([a_, b_, c_, d_])
    return verts, faces, uvs


def _build_hair_cards(basemesh, rig) -> list:
    """Fit the Sketchfab braided hair cards (collection 02) onto Wren's head.

    The collection file holds 12 full-body figures in a row. The wanted style is the
    third figure of the back row: center part, face-framing strands, two braids in
    front. Its hair is plain triangle cards with a flat grey material (no texture,
    UVs all zero), so it is recoloured with a plain copper Principled material. It is
    scaled and placed by head landmarks (half width, depth centre, crown) and skinned:
    head bone at the top, spine_03 at the braid ends so they rest on the chest.
    """
    if not HAIR_CARDS_SRC.exists():
        raise FileNotFoundError(f"hair cards source missing: {HAIR_CARDS_SRC}")
    mw = basemesh.matrix_world.copy()
    body = [mw @ v.co for v in basemesh.data.vertices]
    crown = max(p.z for p in body)
    band = [p for p in body if crown - 0.14 <= p.z <= crown - 0.04]
    cx = 0.5 * (min(p.x for p in band) + max(p.x for p in band))
    cy = 0.5 * (min(p.y for p in band) + max(p.y for p in band))
    half = 0.5 * (max(p.x for p in band) - min(p.x for p in band))
    s = half / HAIR_SRC_HALF

    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(HAIR_CARDS_SRC))
    imported = [o for o in bpy.context.scene.objects if o not in before]
    verts = []
    faces = []
    for obj in imported:
        if obj.type != "MESH":
            continue
        names = " ".join(sl.material.name.lower() for sl in obj.material_slots if sl.material)
        if "hair" not in names:
            continue
        omw = obj.matrix_world
        wco = [omw @ v.co for v in obj.data.vertices]
        remap = {}
        for poly in obj.data.polygons:
            c = omw @ poly.center
            if not (HAIR_BOX[0] < c.x < HAIR_BOX[1] and HAIR_BOX[2] < c.y < HAIR_BOX[3]
                    and HAIR_BOX[4] < c.z < HAIR_BOX[5]):
                continue
            face = []
            for vi in poly.vertices:
                if vi not in remap:
                    p = wco[vi]
                    z = (p.z - HAIR_SRC_CROWN) * s + crown
                    # Braids hang over the chest: ease them forward below the shoulders.
                    t = max(0.0, min(1.0, (1.40 - z) / 0.20))
                    y = (p.y - HAIR_SRC_CY) * s + cy - 0.030 * (t * t * (3.0 - 2.0 * t))
                    remap[vi] = len(verts)
                    verts.append(Vector(((p.x - HAIR_SRC_CX) * s + cx, y, z)))
                face.append(remap[vi])
            if len(face) >= 3:
                faces.append(tuple(face))
    for obj in imported:
        bpy.data.objects.remove(obj, do_unlink=True)
    if not faces:
        raise RuntimeError("hair cards: the braided style was not found in the collection file")
    zs = [v.z for v in verts]
    ys = [v.y for v in verts]
    xs = [v.x for v in verts]
    print(f"[hair] cards: faces={len(faces)} verts={len(verts)} scale={s:.3f} "
          f"x={min(xs):.3f}..{max(xs):.3f} y={min(ys):.3f}..{max(ys):.3f} z={min(zs):.3f}..{max(zs):.3f}", flush=True)

    def weights(p: Vector) -> dict:
        t = max(0.0, min(1.0, (p.z - 1.26) / 0.24))
        t = t * t * (3.0 - 2.0 * t)
        w = 0.05 + 0.95 * t
        return {"head": w, "spine_03": 1.0 - w}

    mat = _wren_material("wren_hair_cards", "#733c1e", 0.46)
    obj = _make_skinned(basemesh, rig, "wren.hair_cards", verts, faces, mat, weights, thickness=0.0, smooth=True)
    return [obj]



def _build_eyelids(basemesh, rig) -> list:
    """Two moving upper eyelids (eyelid_l/r, children of the eye bones) for blinking.

    Each lid is a thin spherical cap around the eyeball, authored open: the lash
    edge (the dark band at the top of eyelid.png) sits under the static upper lid
    rim and the rest of the cap wraps back over the top of the eyeball, hidden
    inside the head. Rotating eyelid_l/r about the eye's left-right axis by
    about 0.86 rad (Bard.gd) sweeps the lash edge down over the eye and back up.
    """
    mat = _wren_texture_material("wren_eyelid", "eyelid.png", 0.58)
    mw = rig.matrix_world.copy()
    R = 0.0162
    phi0, phi1 = math.radians(16.0), math.radians(128.0)
    psi0, psi1 = math.radians(-60.0), math.radians(76.0)   # inner corner .. outer corner
    n_lon, n_lat = 17, 11
    made = []
    for side, sgn in (("l", 1.0), ("r", -1.0)):
        c = mw @ rig.data.bones["eye_" + side].head_local
        c0 = Vector((c.x, c.y + 0.004, c.z))
        verts, uvs = [], []
        for i in range(n_lat):
            phi = phi0 + (phi1 - phi0) * i / (n_lat - 1)
            for j in range(n_lon):
                psi = psi0 + (psi1 - psi0) * j / (n_lon - 1)
                # psi > 0 points to her outer side (+x on the left eye, -x on the right)
                d = Vector((sgn * math.cos(phi) * math.sin(psi), -math.cos(phi) * math.cos(psi), math.sin(phi)))
                verts.append(c0 + d * R)
                uvs.append((j / (n_lon - 1), 1.0 - i / (n_lat - 1)))
        faces = []
        for i in range(n_lat - 1):
            for j in range(n_lon - 1):
                a, b = i * n_lon + j, i * n_lon + j + 1
                c_, d_ = (i + 1) * n_lon + j + 1, (i + 1) * n_lon + j
                faces.append([a, b, c_, d_] if sgn > 0 else [a, d_, c_, b])
        gname = "eyelid_" + side
        made.append(_make_skinned(basemesh, rig, "wren.eyelid_" + side, verts, faces, mat,
                                  lambda p, g=gname: {g: 1.0}, 0.0, smooth=True, uvs=uvs))
    return made


def _build_jewelry(basemesh, rig, m_gold, m_gem, with_pendant: bool = True) -> list:
    """Gold hoop earrings with a gem drop (both outfits) and the camisole pendant."""
    pos = _body_info(basemesh)[0]
    made = []

    def bone(name: str) -> Vector:
        b = rig.data.bones[name]
        return rig.matrix_world @ b.head_local

    head = bone("head")
    sh_z = bone("upperarm_l").z
    z_bust = sh_z - 0.135

    # 7. Earrings: gold hoops with a green gem drop, hung from each ear lobe.
    for sgn in (1.0, -1.0):
        lobe = None
        for p in pos.values():
            if p.x * sgn < 0.060 or abs(p.y) > 0.045:
                continue
            if head.z + 0.005 <= p.z <= head.z + 0.075:
                if lobe is None or p.z < lobe.z:
                    lobe = p.copy()
        if lobe is None:
            lobe = Vector((0.075 * sgn, 0.0, head.z + 0.03))
        hoop = _torus(lobe + Vector((0.005 * sgn, 0.0, -0.012)), "x", 0.0095, 0.0022)
        gem = _icosphere(lobe + Vector((0.005 * sgn, 0.0, -0.040)), 0.0052, 1)
        vs, fs = _merge([hoop])
        made.append(_make_skinned(basemesh, rig, "wren.earring_hoop_" + ("l" if sgn > 0 else "r"),
                                  vs, fs, m_gold, lambda p: {"head": 1.0}, 0.0))
        vs, fs = _merge([gem])
        made.append(_make_skinned(basemesh, rig, "wren.earring_gem_" + ("l" if sgn > 0 else "r"),
                                  vs, fs, m_gem, lambda p: {"head": 1.0}, 0.0))

    if with_pendant:
        # 8. Pendant: green gem in a gold bezel on the camisole, on a fine chain
        #    that runs up to both sides of the neck base.
        z_pend = z_bust + 0.060
        y_front = None
        for p in pos.values():
            if abs(p.x) < 0.015 and abs(p.z - z_pend) < 0.02 and p.y < 0.0:
                y_front = p.y if y_front is None else min(y_front, p.y)
        if y_front is None:
            y_front = -0.11
        gem_c = Vector((0.0, y_front - 0.026, z_pend))
        bezel = _torus(gem_c, "y", 0.0125, 0.0026)
        gem = _icosphere(gem_c, 0.0115, 2)
        vs, fs = _merge([bezel, gem])
        made.append(_make_skinned(basemesh, rig, "wren.pendant_gem", vs, fs, m_gem,
                                  lambda p: {"spine_03": 1.0}, 0.0))
        top = gem_c + Vector((0.0, 0.0, 0.014))
        for sgn in (1.0, -1.0):
            ax, az = 0.050 * sgn, sh_z + 0.085
            y_anchor = -0.02
            for p in pos.values():
                if abs(p.x - ax) < 0.02 and abs(p.z - az) < 0.02 and p.y < 0.05:
                    y_anchor = min(y_anchor, p.y) if y_anchor != -0.02 else p.y
            anchor = Vector((ax, y_anchor - 0.022, az))
            mid = (top + anchor) * 0.5 + Vector((0.0, -0.006, 0.0))

            def cord_w(p: Vector, _top=top, _anchor=anchor) -> dict:
                t = (p.z - _top.z) / max(1e-5, (_anchor.z - _top.z))
                t = min(1.0, max(0.0, t))
                return {"spine_03": 1.0 - 0.6 * t, "neck_01": 0.6 * t}

            vs, fs = _merge([_tube(top, mid, 0.0017), _tube(mid, anchor, 0.0017)])
            made.append(_make_skinned(basemesh, rig, "wren.pendant_chain_" + ("l" if sgn > 0 else "r"),
                                      vs, fs, m_gold, cord_w, 0.0))

    return made


def _build_armor(basemesh, rig) -> list:
    """Fit the Sketchfab plate armour ("Free - Female Armor - GameReady", Kaan Tezcan,
    CC-BY 4.0) onto Wren and skin it to the body.

    The file holds three meshes: breastplate with pauldrons, back plate with the hip
    skirt, and the limb pieces (bracers and greaves in A-pose). Each piece is placed
    by landmarks: the torso pieces by the breastplate span (waist to collar) and chest
    centre; the bracers along Wren's forearm bone (elbow to wrist); the greaves along
    the shin bone (knee to ankle), widened a little so they wrap the viking boots.
    The imported Principled materials (base colour, normal and metal/rough maps) are
    renamed wren_armor_* so Bard.gd keeps their metal and roughness. Vertex groups
    come from the nearest body vertex, so every plate follows the same bones as the
    body under it. The body's upper arms, thighs and upper back stay bare by design.
    """
    import numpy as np

    if not ARMOR_SRC.exists():
        raise FileNotFoundError(f"armour source missing: {ARMOR_SRC}")
    pos, _armw, vw = _body_info(basemesh)
    body_ids = sorted(pos)
    body_xyz = np.array([tuple(pos[i]) for i in body_ids], dtype=np.float64)

    def bone(name: str) -> Vector:
        b = rig.data.bones[name]
        return rig.matrix_world @ b.head_local

    wa_z = bone("spine_01").z + 0.045
    co_z = bone("neck_01").z - 0.015
    chest = [pos[i] for i in body_ids if abs(pos[i].x) < 0.20 and 1.15 <= pos[i].z <= 1.30]
    y_c = 0.5 * (min(p.y for p in chest) + max(p.y for p in chest))
    elbows = {"l": bone("lowerarm_l"), "r": bone("lowerarm_r")}
    wrists = {"l": bone("hand_l"), "r": bone("hand_r")}
    knees = {"l": bone("calf_l"), "r": bone("calf_r")}
    ankles = {"l": bone("foot_l"), "r": bone("foot_r")}

    def rot_from_to(a, b):
        a = a / np.linalg.norm(a)
        b = b / np.linalg.norm(b)
        v = np.cross(a, b)
        c = float(np.dot(a, b))
        if np.linalg.norm(v) < 1e-9:
            return np.eye(3)
        vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
        return np.eye(3) + vx + vx @ vx * (1.0 / (1.0 + c))

    def torso(w, s_mult, dz, dy):
        s_t = (co_z - wa_z) / (ARMOR_TOP_Z - ARMOR_WAIST_Z) * s_mult
        return np.stack([
            w[:, 0] * s_t,
            (w[:, 1] - ARMOR_Y_C) * s_t + y_c + dy,
            (w[:, 2] - ARMOR_WAIST_Z) * s_t + wa_z + dz,
        ], axis=1)

    def bracer_fit(p, prox, dist_bone):
        c = p.mean(0)
        target = dist_bone - prox
        _, _, vt = np.linalg.svd(p - c, full_matrices=False)
        e = vt[0]
        if np.dot(e, target) < 0:
            e = -e
        t = (p - c) @ e
        near = p[t < t.min() + 0.015].mean(0)
        far = p[t > t.max() - 0.015].mean(0)
        axis = far - near
        r = rot_from_to(axis / np.linalg.norm(axis), target / np.linalg.norm(target))
        return prox + target * ARMOR_BRACER_START + ((p - near) @ r.T) * ARMOR_BRACER_S

    def greave_fit(p, top, bottom, gx):
        centre = 0.5 * (top + bottom) + np.array([gx, ARMOR_GREAVE_GY, 0.0])
        ext = p[:, 2].max() - p[:, 2].min()
        sz = (top[2] - bottom[2]) / ext
        r = rot_from_to(np.array([0.0, 0.0, -1.0]), bottom - top)
        q = (p - p.mean(0)) * np.array([ARMOR_GREAVE_SR, ARMOR_GREAVE_SR, sz])
        return centre + q @ r.T

    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(ARMOR_SRC))
    imported = [o for o in bpy.context.scene.objects if o not in before]
    # Material / mesh names in the file: "Chest" = breastplate with pauldrons
    # (mesh Chest2_Chest_0), "Chest2" = back plate with hip skirt (mesh Chest_Chest2_0),
    # "Arm3" = bracers and greaves (mesh ArmA_Arm3_0).
    names = {"breastplate": "wren_armor_chest", "backskirt": "wren_armor_back", "limbs": "wren_armor_limbs"}
    meshes = []
    for obj in imported:
        if obj.type != "MESH":
            continue
        key = obj.material_slots[0].material.name.lower()
        if key == "arm3":
            tag = "limbs"
        elif key == "chest":
            tag = "breastplate"
        else:
            tag = "backskirt"
        n = len(obj.data.vertices)
        co = np.empty(n * 3)
        obj.data.vertices.foreach_get("co", co)
        mw = np.array(obj.matrix_world)
        w = co.reshape(n, 3) @ mw[:3, :3].T + mw[:3, 3]
        if tag == "limbs":
            out = w.copy()
            for side, sgn in (("l", 1.0), ("r", -1.0)):
                sel = w[:, 0] * sgn > 0.50
                out[sel] = bracer_fit(w[sel], np.array(elbows[side]), np.array(wrists[side]))
                sel = (~sel) & (w[:, 0] * sgn > 0.0)
                top = np.array(knees[side]) + np.array([0.0, 0.0, ARMOR_GREAVE_UP])
                bottom = np.array(ankles[side]) - np.array([0.0, 0.0, ARMOR_GREAVE_DOWN])
                out[sel] = greave_fit(w[sel], top, bottom, ARMOR_GREAVE_GX * sgn)
        elif tag == "breastplate":
            out = torso(w, ARMOR_TORSO_S, ARMOR_FRONT_DZ, 0.0)
        else:
            out = torso(w, ARMOR_TORSO_S, 0.0, ARMOR_BACK_DY)
        obj.parent = None
        obj.matrix_parent_inverse = mathutils.Matrix.Identity(4)
        obj.matrix_world = mathutils.Matrix.Identity(4)
        inv = np.array(basemesh.matrix_world.inverted())
        local = out @ inv[:3, :3].T + inv[:3, 3]
        obj.data.vertices.foreach_set("co", local.astype(np.float32).reshape(-1))
        obj.data.update()
        obj.matrix_world = basemesh.matrix_world.copy()
        obj.name = "wren.armor_" + tag
        for sl in obj.material_slots:
            if sl.material is not None:
                sl.material.name = names[tag]
        for p in obj.data.polygons:
            p.use_smooth = True
        # Skin: copy the armature modifier and the weights of the nearest body vertex.
        obj.parent = rig
        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = rig
        world = out
        groups = {}
        for start in range(0, n, 1500):
            chunk = world[start:start + 1500]
            d2 = ((chunk[:, None, :] - body_xyz[None, :, :]) ** 2).sum(axis=2)
            nearest = d2.argmin(axis=1)
            for k, bi in enumerate(nearest):
                src = vw[body_ids[int(bi)]]
                top4 = sorted(src.items(), key=lambda kv: -kv[1])[:4]
                total = sum(wt for _, wt in top4) or 1.0
                for gname, wt in top4:
                    if wt / total > 1e-4:
                        if gname not in groups:
                            groups[gname] = obj.vertex_groups.new(name=gname)
                        groups[gname].add([start + k], wt / total, "REPLACE")
        meshes.append(obj)
        print(f"[armor] {obj.name}: verts={n} polys={len(obj.data.polygons)} "
              f"x={world[:, 0].min():.3f}..{world[:, 0].max():.3f} z={world[:, 2].min():.3f}..{world[:, 2].max():.3f}",
              flush=True)
    for obj in imported:
        if obj not in meshes:
            bpy.data.objects.remove(obj, do_unlink=True)
    if len(meshes) != 3:
        raise RuntimeError(f"armour: expected 3 meshes, found {len(meshes)}")
    return meshes


# ---- rig extras + motion bake ---------------------------------------------------

def _ss(a: float, b: float, x: float) -> float:
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


def _rig_rest_info(rig) -> dict:
    """World rest rotation, head and tail of every bone (model space)."""
    mw = rig.matrix_world.copy()
    info = {}
    for b in rig.data.bones:
        M = mw @ b.matrix_local
        info[b.name] = {
            "quat": M.to_quaternion(),
            "head": (mw @ b.head_local).copy(),
            "tail": (mw @ b.tail_local).copy(),
            "parent": b.parent.name if b.parent else None,
        }
    return info


def _extend_rig(basemesh, rig) -> None:
    """Add Wren's extra deform bones on top of MPFB's game_engine_with_breast rig.

    spine_04 splits the upper back off spine_03; scapula_l/r sit on the shoulder
    blades (children of spine_04); upperarm_twist / lowerarm_twist take the skin
    around the elbows; eye_l/r turn each eyeball. Weights are moved out of the
    existing body groups, so every garment that copies body weights afterwards
    (armour, outfit, hair) picks the new bones up automatically.
    """
    _select_only(rig)
    mw = rig.matrix_world.copy()
    imw = mw.inverted()
    bpy.ops.object.mode_set(mode="EDIT")
    try:
        eb = rig.data.edit_bones
        # 1. spine_04 between spine_03 and the neck / clavicles.
        s3 = eb["spine_03"]
        h3, t3 = mw @ s3.head, mw @ s3.tail
        mid = (h3 + t3) * 0.5
        s4 = eb.new("spine_04")
        s4.head = imw @ mid
        s4.tail = imw @ t3
        s4.roll = s3.roll
        s4.parent = s3
        s4.use_connect = True
        s4.use_deform = True
        s3.tail = imw @ mid
        for child in ("neck_01", "clavicle_l", "clavicle_r"):
            eb[child].parent = s4
            eb[child].use_connect = False
        # 2. shoulder blades + twist bones.
        for side, sgn in (("l", 1.0), ("r", -1.0)):
            ua = eb["upperarm_" + side]
            la = eb["lowerarm_" + side]
            sh = mw @ ua.head
            # Back surface behind the shoulder: highest y of the body in the blade window.
            bw = basemesh.matrix_world.copy()
            back = [bw @ v.co for v in basemesh.data.vertices
                    if sh.z - 0.11 < (bw @ v.co).z < sh.z + 0.04 and 0.035 < (bw @ v.co).x * sgn < 0.16]
            if not back:
                raise RuntimeError(f"no back vertices found for scapula_{side}")
            back_y = max(p.y for p in back)
            sc = eb.new("scapula_" + side)
            sc.head = imw @ Vector((sh.x - 0.075 * sgn, back_y, sh.z - 0.045))
            sc.tail = imw @ Vector((sh.x, back_y, sh.z - 0.005))
            sc.parent = eb["spine_04"]
            sc.use_connect = False
            sc.use_deform = True
            for base, name in ((ua, "upperarm_twist_" + side), (la, "lowerarm_twist_" + side)):
                tb = eb.new(name)
                tb.head = base.head.copy()
                tb.tail = base.tail.copy()
                tb.roll = base.roll
                tb.parent = base
                tb.use_connect = False
                tb.use_deform = True
        # 3. eye bones at the centre of each eyeball (the eye asset is one mesh, wren.low-poly).
        eye_obj = next((o for o in bpy.context.scene.objects
                        if o.type == "MESH" and "low-poly" in o.name.lower()), None)
        if eye_obj is None:
            raise RuntimeError("eye mesh (low-poly) not found for the eye bones")
        emw = eye_obj.matrix_world.copy()
        pts = [emw @ v.co for v in eye_obj.data.vertices]
        for side, sgn in (("l", 1.0), ("r", -1.0)):
            sel = [p for p in pts if p.x * sgn > 0.0]
            c = sum(sel, Vector((0.0, 0.0, 0.0))) / max(1, len(sel))
            ebn = eb.new("eye_" + side)
            ebn.head = imw @ c
            ebn.tail = imw @ (c + Vector((0.0, -0.025, 0.0)))
            ebn.parent = eb["head"]
            ebn.use_connect = False
            ebn.use_deform = True
            # Moving upper eyelid: child of the eye bone, same centre, pointing forward.
            elb = eb.new("eyelid_" + side)
            elb.head = imw @ (c + Vector((0.0, 0.002, 0.0)))
            elb.tail = imw @ (c + Vector((0.0, -0.023, 0.002)))
            elb.parent = ebn
            elb.use_connect = False
            elb.use_deform = True
    finally:
        bpy.ops.object.mode_set(mode="OBJECT")

    rest = {b.name: (mw @ b.head_local, mw @ b.tail_local) for b in rig.data.bones}
    cut_z = rest["spine_04"][0].z
    side_geo = {}
    for side, sgn in (("l", 1.0), ("r", -1.0)):
        S, E, Wr = rest["upperarm_" + side][0], rest["lowerarm_" + side][0], rest["hand_" + side][0]
        au = (E - S)
        al = (Wr - E)
        C = (rest["scapula_" + side][0] + rest["scapula_" + side][1]) * 0.5
        side_geo[side] = (S, au, au.length, E, al, al.length, C)

    # ---- body weights
    vg = basemesh.vertex_groups
    gnames = {g.index: g.name for g in vg}
    bmw = basemesh.matrix_world.copy()
    updates = {}
    for v in basemesh.data.vertices:
        cur = {}
        for ge in v.groups:
            if ge.weight > 1e-5:
                cur[gnames[ge.group]] = ge.weight
        if not cur:
            continue
        wco = bmw @ v.co
        new = dict(cur)
        w3 = new.get("spine_03", 0.0)
        if w3 > 0.0:
            f = _ss(cut_z - 0.045, cut_z + 0.045, wco.z)
            new["spine_03"] = w3 * (1.0 - f)
            new["spine_04"] = w3 * f
        for side in ("l", "r"):
            S, au, lu, E, al, ll, C = side_geo[side]
            wu = new.get("upperarm_" + side, 0.0)
            if wu > 0.0:
                t = (wco - S).dot(au) / lu
                f = 0.45 * _ss(0.55, 1.0, t)
                if f > 1e-4:
                    new["upperarm_" + side] = wu * (1.0 - f)
                    new["upperarm_twist_" + side] = wu * f
            wl = new.get("lowerarm_" + side, 0.0)
            if wl > 0.0:
                t = (wco - E).dot(al) / ll
                f = 0.45 * (1.0 - _ss(0.0, 0.45, t))
                if f > 1e-4:
                    new["lowerarm_" + side] = wl * (1.0 - f)
                    new["lowerarm_twist_" + side] = wl * f
            if new.get("upperarm_" + side, 0.0) < 0.45:
                dx = (wco.x - C.x) / 0.080
                dy = (wco.y - C.y) / 0.055
                dz = (wco.z - C.z) / 0.095
                m = max(0.0, 1.0 - (dx * dx + dy * dy + dz * dz))
                if m > 0.0:
                    sp4 = new.get("spine_04", 0.0)
                    cl = new.get("clavicle_" + side, 0.0)
                    avail = sp4 + cl
                    f = 0.55 * (m ** 1.2)
                    if avail > 1e-4 and f > 0.01:
                        take = avail * f
                        new["spine_04"] = sp4 - take * sp4 / avail
                        new["clavicle_" + side] = cl - take * cl / avail
                        new["scapula_" + side] = new.get("scapula_" + side, 0.0) + take
        updates[v.index] = new
    needed = set()
    for new in updates.values():
        needed.update(new.keys())
    for name in needed:
        if vg.get(name) is None:
            vg.new(name=name)
    grp = {g.name: g for g in vg}
    for vidx, new in updates.items():
        for name, w in new.items():
            if w > 1e-4:
                grp[name].add([vidx], w, "REPLACE")
            else:
                grp[name].remove([vidx])
    moved = sum(1 for new in updates.values() if "scapula_l" in new or "scapula_r" in new)
    print(f"[rig] body weights: spine_04 cut at z={cut_z:.3f}, scapula verts={moved}", flush=True)

    # ---- eye mesh weights
    for g in list(eye_obj.vertex_groups):
        if g.name not in ("eye_l", "eye_r"):
            eye_obj.vertex_groups.remove(g)
    gl = eye_obj.vertex_groups.new(name="eye_l")
    gr = eye_obj.vertex_groups.new(name="eye_r")
    for v in eye_obj.data.vertices:
        x = (emw @ v.co).x
        (gl if x > 0.0 else gr).add([v.index], 1.0, "REPLACE")
    print(f"[rig] wren: bones={len(rig.data.bones)} (+spine_04, scapula_l/r, upperarm_twist_l/r, "
          f"lowerarm_twist_l/r, eye_l/r, eyelid_l/r, breast_l/r from game_engine_with_breast)", flush=True)


def _clip_payload(frames: list, poss: list, peak: int, n: int) -> dict:
    def gq(q) -> list:
        # Blender (x left, y back, z up) -> Godot (x left, y up, z front)
        return [round(q.x, 4), round(q.z, 4), round(-q.y, 4), round(q.w, 4)]

    return {
        "frames": n,
        "duration": round(n / 30.0, 4),
        "shift": round(peak / n, 4),
        "bones": {tgt: [gq(D[tgt]) for D in frames] for tgt in frames[0]},
        "pelvis_pos": [[round(p.x, 4), round(p.z, 4), round(-p.y, 4)] for p in poss],
    }


def _mean_quat(quats: list) -> Quaternion:
    acc = quats[0].copy()
    if acc.w < 0.0:
        acc.negate()
    for q in quats[1:]:
        qq = q.copy()
        if qq.w < 0.0:
            qq.negate()
        acc = Quaternion((acc.w + qq.w, acc.x + qq.x, acc.y + qq.y, acc.z + qq.z))
    return acc.normalized()


def _scale_quat(q: Quaternion, k: float) -> Quaternion:
    """Rotation by k times the angle of q (k may be above 1; slerp stops at 1)."""
    if q.w < 0.0:
        q = Quaternion((-q.w, -q.x, -q.y, -q.z))
    v = Vector((q.x, q.y, q.z))
    ln = v.length
    if ln < 1e-9:
        return Quaternion()
    return Quaternion(v / ln, 2.0 * math.atan2(ln, q.w) * k)


def _tuck_limbs(out: list, opt: dict) -> list:
    """Bring the arms and legs closer to the body centre line.

    A world-space rotation about the back axis (Y) through the shoulder turns the
    whole arm chain in (opt["arms_in"] rad; left +, right -) and the same rotation
    through each hip narrows the leg track (opt["legs_in"] rad). Swing angles,
    elbow bends and knee bends inside the chains do not change.
    """
    y_back = Vector((0.0, 1.0, 0.0))
    arm_bones = ["upperarm_", "lowerarm_", "hand_"]
    for finger in ("thumb", "index", "middle", "ring", "pinky"):
        for seg in ("01", "02", "03"):
            arm_bones.append("%s_%s_" % (finger, seg))
    leg_bones = ["thigh_", "calf_", "foot_", "ball_"]
    a_in, l_in = opt.get("arms_in", 0.0), opt.get("legs_in", 0.0)
    for D in out:
        for side, sgn in (("l", 1.0), ("r", -1.0)):
            qa = Quaternion(y_back, sgn * a_in)
            for base in arm_bones:
                key = base + side
                if key in D:
                    D[key] = qa @ D[key]
            ql = Quaternion(y_back, sgn * l_in)
            for base in leg_bones:
                key = base + side
                if key in D:
                    D[key] = ql @ D[key]
    return out


def _light_variant(frames: list, poss: list, opt: dict, chest_dir: Vector) -> tuple:
    """Soften a retargeted clip into a lighter, swifter gait.

    1. Upright chest: the forward lean is reduced to opt["lean"] by counter-rotating
       along the pelvis and spine chain (hips un-hinge too, so the torso stays long);
       the neck and head keep most of their raw world motion so the face looks ahead
       instead of tipping up, and the legs keep their world motion.
    2. Calmer body: pelvis and chest are slerped toward their cycle-mean orientation
       (less yaw and roll of the whole body, less torso twist and rocking); the
       pelvis keeps more of its forward-back pitch (opt["pitch"]) than its side lean.
    3. Quicker, lighter steps: each thigh swings less around its cycle-mean angle
       (opt["legs"]) and the knee bend around its cycle-mean angle is scaled by
       opt["knee"] for a livelier heel kick (a light flutter kick).
    4. Arms swing less around their own cycle-mean posture, fingers stay relaxed.
    5. Calm shoulders: the raw clips shrug and pull the shoulders back; only part
       of the clavicle motion is kept, both clavicles are dropped a little, and
       the shoulder blades follow the softened arms at 12% (raw bake: 30%).
    6. Pelvis travel: side-to-side sway is scaled by opt["sway"] (less left-right),
       fore-aft travel by opt["fore"] (more forward-back) and bounce by opt["bob"].
    """
    x_axis = Vector((1.0, 0.0, 0.0))   # her left; + rotation pitches the top forward
    n = len(frames)
    out = []
    for D in frames:
        d = {k: v.copy() for k, v in D.items()}
        cdir = d["spine_04"] @ chest_dir
        pitch = math.atan2(-cdir.y, cdir.z)
        delta = max(0.0, pitch - opt["lean"])
        for bone, w in (("pelvis", 0.45), ("spine_01", 0.60), ("spine_02", 0.75), ("spine_03", 0.88),
                        ("spine_04", 1.0), ("neck_01", 0.22), ("head", 0.10)):
            d[bone] = Quaternion(x_axis, -delta * w) @ D[bone]
        out.append(d)
    mean_p = _mean_quat([d["pelvis"] for d in out])
    for i in range(n):
        rel = mean_p.inverted() @ out[i]["pelvis"]
        rx = 2.0 * math.atan2(rel.x, rel.w)   # fore-aft pitch part about her left axis
        rel = Quaternion(x_axis, rx * (opt["pitch"] - 1.0)) @ rel
        out[i]["pelvis"] = mean_p @ Quaternion().slerp(rel, opt["body"])
    mean_c = _mean_quat([d["spine_04"] for d in out])
    for i in range(n):
        c_old = out[i]["spine_04"]
        c_new = mean_c @ Quaternion().slerp(mean_c.inverted() @ c_old, opt["twist"])
        E = c_new @ c_old.inverted()
        for bone, w in (("spine_01", 0.25), ("spine_02", 0.50), ("spine_03", 0.75), ("spine_04", 1.0)):
            out[i][bone] = Quaternion().slerp(E, w) @ out[i][bone]
    for side in ("l", "r"):
        mean_t = _mean_quat([out[i]["thigh_" + side] for i in range(n)])
        for i in range(n):
            out[i]["thigh_" + side] = mean_t @ Quaternion().slerp(mean_t.inverted() @ out[i]["thigh_" + side], opt["legs"])
    for side in ("l", "r"):
        rels = [frames[i]["thigh_" + side].inverted() @ frames[i]["calf_" + side] for i in range(n)]
        mean_k = _mean_quat(rels)
        for i in range(n):
            knee = mean_k @ _scale_quat(mean_k.inverted() @ rels[i], opt["knee"])
            out[i]["calf_" + side] = out[i]["thigh_" + side] @ knee
    for side in ("l", "r"):
        rel_u = [out[i]["spine_04"].inverted() @ frames[i]["upperarm_" + side] for i in range(n)]
        mean = _mean_quat(rel_u)
        for i in range(n):
            chest = out[i]["spine_04"]
            up_old = frames[i]["upperarm_" + side]
            lo_old = frames[i]["lowerarm_" + side]
            ha_old = frames[i]["hand_" + side]
            up_new = chest @ mean.slerp(chest.inverted() @ up_old, opt["arms"])
            lo_new = up_new @ (up_old.inverted() @ lo_old)
            ha_new = lo_new @ (lo_old.inverted() @ ha_old)
            out[i]["upperarm_" + side] = up_new
            out[i]["lowerarm_" + side] = lo_new
            out[i]["hand_" + side] = ha_new
            for finger in ("thumb", "index", "middle", "ring", "pinky"):
                for seg in ("01", "02", "03"):
                    name = "%s_%s_%s" % (finger, seg, side)
                    rel = ha_old.inverted() @ frames[i][name]
                    out[i][name] = ha_new @ Quaternion().slerp(rel, opt["fingers"])
    y_back = Vector((0.0, 1.0, 0.0))   # back axis; + rotation lowers her left shoulder, - the right
    for side, sgn in (("l", 1.0), ("r", -1.0)):
        for i in range(n):
            cl_old = frames[i]["clavicle_" + side]
            out[i]["clavicle_" + side] = Quaternion(y_back, sgn * opt["drop"]) @ Quaternion().slerp(cl_old, opt["shoulders"])
            out[i]["scapula_" + side] = Quaternion().slerp(out[i]["upperarm_" + side], 0.12)
    mean_x = sum(p.x for p in poss) / n
    mean_y = sum(p.y for p in poss) / n
    mean_z = sum(p.z for p in poss) / n
    lposs = [Vector((mean_x + (p.x - mean_x) * opt["sway"],
                     mean_y + (p.y - mean_y) * opt["fore"],
                     mean_z + (p.z - mean_z) * opt["bob"])) for p in poss]
    out = _tuck_limbs(out, opt)
    return out, lposs


def _bake_motion(rig_info: dict, path: Path) -> None:
    """Retarget the CC0 Quaternius clips (walk, jog, sprint) onto Wren's rig.

    Writes wren_motion.json next to the model: per clip, per frame (30 fps), the
    model-space rotation delta of every bone relative to its rest pose (Godot
    model space: x her left, y up, z her front) plus the pelvis position offset.
    Each bone's delta is the UAL mannequin's world rotation change, aligned from
    the mannequin's T-pose rest direction to Wren's A-pose rest direction, so the
    A/T-pose difference cancels out. Derived bones: spine_04 takes 45% of the
    spine_03 bend, scapula_l/r follow 30% of the upper arm swing, and the twist
    bones take half of the elbow / forearm roll around the limb axis.
    """
    for src in (UAL_SRC, UAL_RM_SRC):
        if not src.exists():
            raise FileNotFoundError(f"motion source missing: {src}")
    hip_scale = rig_info["pelvis"]["head"].z / 0.917   # UAL rest pelvis height (m)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(UAL_SRC))
    arm = next(o for o in scene.objects if o.type == "ARMATURE")
    src_rest = _rig_rest_info(arm)
    align = {}
    for tgt, src in MOTION_BONES.items():
        if src not in src_rest:
            raise KeyError(f"UAL bone missing: {src}")
        d_t = (rig_info[tgt]["tail"] - rig_info[tgt]["head"]).normalized()
        d_s = (src_rest[src]["tail"] - src_rest[src]["head"]).normalized()
        align[tgt] = d_t.rotation_difference(d_s)
    arm_u, arm_l = {}, {}
    for side in ("l", "r"):
        arm_u[side] = (rig_info["upperarm_" + side]["tail"] - rig_info["upperarm_" + side]["head"]).normalized()
        arm_l[side] = (rig_info["lowerarm_" + side]["tail"] - rig_info["lowerarm_" + side]["head"]).normalized()
    src_pelvis_rest = src_rest["pelvis"]["head"].copy()
    thigh_dir = (rig_info["thigh_l"]["tail"] - rig_info["thigh_l"]["head"]).normalized()
    chest_dir = (rig_info["spine_04"]["tail"] - rig_info["spine_04"]["head"]).normalized()

    clips = {}
    for clip, action in UAL_CLIPS:
        act = bpy.data.actions.get(action)
        if act is None:
            raise KeyError(f"UAL action missing: {action}")
        arm.animation_data.action = act
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception:  # noqa: BLE001 - older Blender without action slots
            pass
        n = int(round(act.frame_range[1] - act.frame_range[0]))
        frames, poss = [], []
        for f in range(n):
            scene.frame_set(f)
            bpy.context.view_layer.update()
            D = {}
            for tgt, src in MOTION_BONES.items():
                w_s = (arm.matrix_world @ arm.pose.bones[src].matrix).to_quaternion()
                D[tgt] = w_s @ src_rest[src]["quat"].inverted() @ align[tgt]
            inc = D["spine_02"].inverted() @ D["spine_03"]
            d3 = D["spine_03"].copy()
            D["spine_03"] = D["spine_02"] @ Quaternion().slerp(inc, 0.55)
            D["spine_04"] = d3
            for side in ("l", "r"):
                du, dl, dh = D["upperarm_" + side], D["lowerarm_" + side], D["hand_" + side]
                D["scapula_" + side] = Quaternion().slerp(du, 0.30)
                for prefix, parent_d, child_d, axis in (
                    ("upperarm_twist_", du, dl, arm_u[side]),
                    ("lowerarm_twist_", dl, dh, arm_l[side]),
                ):
                    q = child_d @ parent_d.inverted()
                    ang = math.atan2(Vector((q.x, q.y, q.z)).dot(axis), q.w)
                    D[prefix + side] = parent_d @ Quaternion(axis, ang)
            frames.append(D)
            p = (arm.matrix_world @ arm.pose.bones["pelvis"].head) - src_pelvis_rest
            poss.append(p * hip_scale)
        ys = [(D["thigh_l"] @ thigh_dir).y for D in frames]
        peak = min(range(n), key=lambda i: ys[i])
        if clip == "walk":
            frames = _tuck_limbs([dict(D) for D in frames], WALK_TUCK)
        clips[clip] = _clip_payload(frames, poss, peak, n)
        # Lighter, swifter variant for Wren's default gait; the raw clip stays.
        light = LIGHT_CLIPS.get(clip)
        if light is not None:
            lframes, lposs = _light_variant(frames, poss, light, chest_dir)
            clips[clip + "_light"] = _clip_payload(lframes, lposs, peak, n)
    # Natural travel per cycle from the root-motion file (scaled to Wren's hip height).
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    bpy.ops.import_scene.gltf(filepath=str(UAL_RM_SRC))
    arm = next(o for o in scene.objects if o.type == "ARMATURE")
    for clip, action in UAL_CLIPS:
        act = bpy.data.actions.get(action)
        arm.animation_data.action = act
        try:
            arm.animation_data.action_slot = act.slots[0]
        except Exception:  # noqa: BLE001
            pass
        n = clips[clip]["frames"]
        scene.frame_set(0)
        bpy.context.view_layer.update()
        p0 = (arm.matrix_world @ arm.pose.bones["pelvis"].head).copy()
        scene.frame_set(n)
        bpy.context.view_layer.update()
        p1 = (arm.matrix_world @ arm.pose.bones["pelvis"].head).copy()
        raw_cycle = math.hypot(p1.x - p0.x, p1.y - p0.y) * hip_scale
        clips[clip]["cycle"] = round(raw_cycle, 4)
        light = LIGHT_CLIPS.get(clip)
        if light is not None and (clip + "_light") in clips:
            clips[clip + "_light"]["cycle"] = round(raw_cycle * light["cycle"], 4)
    payload = {"fps": 30, "hip_scale": round(hip_scale, 4), "clips": clips}
    path.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    summary = ", ".join(
        f"{c}: {clips[c]['frames']} frames, cycle {clips[c]['cycle']:.2f} m, shift {clips[c]['shift']:.2f}"
        for c in clips)
    print(f"[motion] wren: {summary}; {len(clips['walk']['bones'])} bones; "
          f"{path.stat().st_size / 1024:.0f} KB -> {path.name}", flush=True)


def _build_outfit(basemesh, rig) -> list:
    """Ranger outfit for Wren: layered garments and armour built from the body outline."""
    pos, armw, vw = _body_info(basemesh)
    info = (pos, armw, vw)

    def copy_region(name, keep_face, offset_fn, material, thickness, min_arm=-1.0):
        return _copy_region(basemesh, info, name, keep_face, offset_fn, material, thickness, min_arm)

    # Nearest-body-vertex weight lookup, bucketed on a 3 cm grid for speed.
    cell = 0.03
    grid: dict = {}
    for k, p in pos.items():
        grid.setdefault((int(math.floor(p.x / cell)), int(math.floor(p.y / cell)), int(math.floor(p.z / cell))), []).append(k)

    def near_w(p: Vector) -> dict:
        cx = int(math.floor(p.x / cell))
        cy_ = int(math.floor(p.y / cell))
        cz = int(math.floor(p.z / cell))
        cand = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    cand += grid.get((cx + dx, cy_ + dy, cz + dz), [])
        if not cand:
            cand = pos.keys()
        i = min(cand, key=lambda k: (pos[k] - p).length_squared)
        ws = sorted(vw[i].items(), key=lambda kv: -kv[1])[:4]
        total = sum(w for _, w in ws) or 1.0
        return {k: w / total for k, w in ws}

    def bone(name: str) -> Vector:
        b = rig.data.bones[name]
        return rig.matrix_world @ b.head_local

    pelvis = bone("pelvis")
    s1 = bone("spine_01")
    s3 = bone("spine_03")
    neck = bone("neck_01")
    head = bone("head")
    sh = bone("upperarm_l")
    el = bone("lowerarm_l")
    wr = bone("hand_l")
    hip = bone("thigh_l")
    knee = bone("calf_l")

    sh_z = sh.z
    z_bust = sh_z - 0.135
    z_waist = s1.z + 0.045
    z_under = z_bust - 0.080          # camisole hem, just under the bust
    z_belt = z_waist - 0.070          # belt sits low on the hips
    z_hem = knee.z - 0.090            # wrap-skirt hem, just below the knee
    FRONT = 1.5 * math.pi

    def ang_dist(th: float, ref: float) -> float:
        d = (th - ref) % TAU
        return min(d, TAU - d)

    # ---- materials ---------------------------------------------------------
    m_skirt = _wren_texture_material("wren_skirt_wool", "skirt_wine.png", 0.78)
    m_under = _wren_material("wren_cloth_under", "#33151a", 0.82)
    m_vest = _wren_texture_material("wren_leather_vest", "leather_dark.png", 0.58)
    m_cloth = _wren_texture_material("wren_cloth_embroidered", "cloth_grey.png", 0.84)
    m_belt = _wren_texture_material("wren_belt_leather", "belt_brown.png", 0.55)
    m_plate = _wren_texture_material("wren_pauldron_engraved", "steel_engraved.png", 0.36, 0.85)
    m_steel = _wren_material("wren_steel", "#5d626c", 0.38, 0.9)
    m_dark = _wren_material("wren_leather_dark", "#2b1a13", 0.6)
    m_pouch = _wren_material("wren_leather_brown", "#3a2314", 0.62)
    m_strap = _wren_material("wren_strap_cloth", "#8d8880", 0.82)
    m_gold = _wren_material("wren_gold", "#d2a54c", 0.32, 0.85)
    m_gem = _wren_material("wren_gem", "#1f8a55", 0.18, 0.25)

    made = []

    # ---- radial shell builder ----------------------------------------------
    def shell(name, n_seg, n_rings, z_bot, z_top, gap, material, weights_fn, thickness=0.004,
              skip_fn=None, u_tiles=1.0, swirl_fn=None, slab=0.04):
        """Garment shell that follows the body outline from z_bot (t=0) to z_top (t=1).

        z_bot and z_top may be constants or functions of the ring angle th;
        gap may be a constant or gap(th, t); skip_fn(th_mid, t_mid) cuts openings.
        UV: u = angle * u_tiles, v = 1 - t (so v=1 sits at the lower edge).
        """
        zb_fn = z_bot if callable(z_bot) else (lambda th: z_bot)
        zt_fn = z_top if callable(z_top) else (lambda th: z_top)
        gap_fn = gap if callable(gap) else (lambda th, t: gap)
        cache: dict = {}
        verts = []
        uvs = []
        cys = []
        for r in range(n_rings):
            t = r / (n_rings - 1)
            for j in range(n_seg):
                th = TAU * j / n_seg
                zb, zt = zb_fn(th), zt_fn(th)
                z = zb + (zt - zb) * t
                key = round(z, 3)
                if key not in cache:
                    cache[key] = _body_outline(pos, armw, n_seg, z, slab)
                o = cache[key]
                rs, cy = o if o is not None else ([0.14] * n_seg, 0.0)
                rad = rs[j] + gap_fn(th, t)
                if swirl_fn is not None:
                    rad += swirl_fn(th, t)
                verts.append(Vector((rad * math.cos(th), cy + rad * math.sin(th), z)))
                uvs.append((j / n_seg * u_tiles, 1.0 - t))
                cys.append(cy)
        faces = []
        for r in range(n_rings - 1):
            t_mid = (r + 0.5) / (n_rings - 1)
            for j in range(n_seg):
                j2 = (j + 1) % n_seg
                th_mid = TAU * (j + 0.5) / n_seg
                if skip_fn is not None and skip_fn(th_mid, t_mid):
                    continue
                a, b = r * n_seg + j, r * n_seg + j2
                c, d = (r + 1) * n_seg + j2, (r + 1) * n_seg + j
                p0, p1, p2 = verts[a], verts[b], verts[c]
                nrm = (p1 - p0).cross(p2 - p0)
                mid = (p0 + p1 + p2 + verts[d]) * 0.25
                cy_mid = (cys[a] + cys[b] + cys[c] + cys[d]) * 0.25
                if nrm.dot(Vector((mid.x, mid.y - cy_mid, 0.0))) < 0.0:
                    faces.append([a, d, c, b])
                else:
                    faces.append([a, b, c, d])
        return _make_skinned(basemesh, rig, name, verts, faces, material, weights_fn, thickness,
                             smooth=True, uvs=uvs)

    def ring_pt(n_seg: int, j: int, z: float, extra: float, cache: dict | None = None) -> Vector:
        key = round(z, 3)
        o = None
        if cache is not None and key in cache:
            o = cache[key]
        else:
            o = _body_outline(pos, armw, n_seg, z)
            if cache is not None:
                cache[key] = o
        rs, cy = o if o is not None else ([0.14] * n_seg, 0.0)
        th = TAU * j / n_seg
        rad = rs[j] + extra
        return Vector((rad * math.cos(th), cy + rad * math.sin(th), z))

    def surf_y(x0: float, z0: float, front: bool) -> float:
        ys = [p.y for i, p in pos.items() if abs(p.x - x0) < 0.02 and abs(p.z - z0) < 0.018 and armw[i] <= 0.25]
        if not ys:
            return -0.09 if front else 0.09
        return min(ys) if front else max(ys)

    def shoulder_top(x0: float, y0: float) -> float:
        zs = [p.z for p in pos.values() if abs(p.x - x0) < 0.018 and abs(p.y - y0) < 0.016]
        return max(zs) if zs else sh_z + 0.09

    def strap_path(x0: float, z_lo: float, lift: float, out: float) -> list:
        """Ribbon path: front edge -> over the shoulder -> back edge."""
        z_hi = sh_z + 0.030
        path = []
        for k in range(4):
            zq = z_lo + (z_hi - z_lo) * k / 3.0
            path.append(Vector((x0, surf_y(x0, zq, True) - out * (1.0 - 0.35 * k / 3.0), zq)))
        y0 = surf_y(x0, z_hi, True) - out * 0.55
        y1 = surf_y(x0, z_hi, False) + out * 0.55
        n_y = 6
        for k in range(n_y + 1):
            yq = y0 + (y1 - y0) * (k / n_y)
            path.append(Vector((x0, yq, shoulder_top(x0, yq) + lift)))
        for k in range(4):
            zq = z_hi + (z_lo - z_hi) * k / 3.0
            path.append(Vector((x0, surf_y(x0, zq, False) + out * (1.0 - 0.35 * k / 3.0), zq)))
        return path

    # 1. Layered wrap skirt: dark under-skirt under an embroidered wool wrap with
    #    a ragged hem, fluted folds and two slits.
    def skirt_weights(p: Vector) -> dict:
        # The skirt hangs from the pelvis above the hip joint and follows the
        # thighs below it, so the legs never push through the cloth in a stride
        # or when the legs roll inward in the standing pose.
        k = min(1.0, max(0.0, (hip.z + 0.035 - p.z) / 0.11))
        k = k * k * (3.0 - 2.0 * k)
        w_thigh = 0.88 * k
        side = max(-1.0, min(1.0, p.x / 0.07))
        wl = w_thigh * (0.5 + 0.5 * side)
        wr_ = w_thigh * (0.5 - 0.5 * side)
        out = {"pelvis": 1.0 - wl - wr_}
        if wl > 1e-4:
            out["thigh_l"] = wl
        if wr_ > 1e-4:
            out["thigh_r"] = wr_
        if p.z > z_belt - 0.02:
            out = {"pelvis": 0.5, "spine_01": 0.5}
        return out

    z_sk_top = z_belt - 0.004          # tucked under the belt
    made.append(shell(
        "wren.skirt_under", 36, 11,
        lambda th: z_hem - 0.048 + 0.014 * math.cos(2.0 * th + 0.6), z_sk_top,
        lambda th, t: 0.020 + 0.028 * (1.0 - t) + 0.030 * (1.0 - t) ** 2,
        m_under, skirt_weights, 0.004, u_tiles=2.0, slab=0.065,
    ))

    def outer_hem(th: float) -> float:
        # Ragged hem: longest at the back-right, shortest at the front-left.
        return (z_hem + 0.028 + 0.060 * math.cos(th - 2.30) + 0.012 * math.sin(3.0 * th + 0.7))

    def outer_skip(th: float, t: float) -> bool:
        if t < 0.58 and ang_dist(th, FRONT + 0.42) < 0.17:
            return True      # front-left slit
        if t < 0.42 and ang_dist(th, 0.50) < 0.15:
            return True      # back-right slit
        return False

    made.append(shell(
        "wren.skirt_wrap", 48, 15,
        outer_hem, z_sk_top,
        lambda th, t: 0.027 + 0.028 * (1.0 - t) + 0.048 * (1.0 - t) ** 2,
        m_skirt, skirt_weights, 0.004,
        skip_fn=outer_skip, u_tiles=2.0, slab=0.065,
        swirl_fn=lambda th, t: (0.004 + 0.022 * (1.0 - t)) * (1.0 - t) * math.sin(9.0 * th + 2.0 * (1.0 - t) + 0.4),
    ))

    # 2. Embroidered grey camisole with a sweetheart neckline, gold edge, straps.
    def cami_top(th: float) -> float:
        d = ang_dist(th, FRONT)
        return z_bust + 0.108 - 0.060 * math.exp(-(d / 0.19) ** 2)

    made.append(shell(
        "wren.camisole", 48, 8,
        z_under, cami_top,
        lambda th, t: 0.008 + 0.006 * t,
        m_cloth, near_w, 0.003, u_tiles=2.0,
    ))

    trim_pts = [ring_pt(48, j, cami_top(TAU * j / 48), 0.0125) + Vector((0.0, 0.0, 0.001)) for j in range(48)]
    vs, fs = _poly_tube(trim_pts, 0.0034, 6, closed=True)
    made.append(_make_skinned(basemesh, rig, "wren.camisole_trim", vs, fs, m_gold, near_w, 0.0))

    # Small gold-set green brooch at the centre dip of the neckline.
    brooch = ring_pt(48, 36, cami_top(FRONT), 0.015)
    vs, fs = _merge([_torus(brooch, "y", 0.011, 0.0026), _icosphere(brooch, 0.0085, 2)])
    made.append(_make_skinned(basemesh, rig, "wren.brooch", vs, fs, m_gem, near_w, 0.0))

    for sgn in (1.0, -1.0):
        path = strap_path(0.058 * sgn, z_bust + 0.093, 0.006, 0.007)
        parts = [_tube(path[k], path[k + 1], 0.0040, 6, 2) for k in range(len(path) - 1)]
        vs, fs = _merge(parts)
        made.append(_make_skinned(basemesh, rig, "wren.cami_strap_" + ("l" if sgn > 0 else "r"),
                                  vs, fs, m_strap, near_w, 0.0))

    # 3. Open cropped leather vest with gold piping on the front edges and hem.
    def vest_top(th: float) -> float:
        d = ang_dist(th, FRONT)
        s = min(1.0, max(0.0, (d - 0.38) / 0.56))
        s = s * s * (3.0 - 2.0 * s)
        return z_bust + 0.032 + 0.086 * s

    z_vest_b = z_under - 0.022

    made.append(shell(
        "wren.vest", 48, 8,
        z_vest_b, vest_top,
        lambda th, t: 0.020 + 0.006 * t,
        m_vest, near_w, 0.005,
        skip_fn=lambda th, t: ang_dist(th, FRONT) < 0.38,
        u_tiles=2.0,
    ))

    # Gold piping down both front edges of the vest.
    for sgn in (1.0, -1.0):
        j_col = 36 + int(round(sgn * 3.0))          # columns at +-0.39 rad from the front
        pts = []
        for r in range(7):
            t = r / 6.0
            th = TAU * j_col / 48
            zq = z_vest_b + (vest_top(th) - z_vest_b) * t
            pts.append(ring_pt(48, j_col % 48, zq, 0.020 + 0.006 * t + 0.0045))
        vs, fs = _poly_tube(pts, 0.0040, 6)
        made.append(_make_skinned(basemesh, rig, "wren.vest_piping_" + ("l" if sgn > 0 else "r"),
                                  vs, fs, m_gold, near_w, 0.0))
        # Three small gold studs beside the piping.
        z_hi_edge = vest_top(TAU * j_col / 48)
        for n_stud, zq in enumerate((z_vest_b + 0.030, (z_vest_b + z_hi_edge) * 0.5, z_hi_edge - 0.030)):
            j2 = (j_col + int(sgn * 2.0)) % 48
            c = ring_pt(48, j2, zq, 0.0265)
            vs, fs = _icosphere(c, 0.0052, 1)
            made.append(_make_skinned(basemesh, rig, "wren.vest_stud_%s%d" % ("l" if sgn > 0 else "r", n_stud),
                                      vs, fs, m_gold, near_w, 0.0))

    # Gold piping along the lower hem of the vest (open at the front gap).
    hem_cols = [j for j in list(range(39, 48)) + list(range(0, 34))]
    pts = [ring_pt(48, j, z_vest_b, 0.020 + 0.0045) for j in hem_cols]
    vs, fs = _poly_tube(pts, 0.0034, 6)
    made.append(_make_skinned(basemesh, rig, "wren.vest_hem", vs, fs, m_gold, near_w, 0.0))

    # Leather shoulder straps that join the front and back of the vest.
    for sgn in (1.0, -1.0):
        x0 = 0.088 * sgn
        path = strap_path(x0, z_bust + 0.100, 0.020, 0.020)
        parts = [_tube(path[k], path[k + 1], 0.0066, 6, 2) for k in range(len(path) - 1)]
        vs, fs = _merge(parts)
        made.append(_make_skinned(basemesh, rig, "wren.vest_strap_" + ("l" if sgn > 0 else "r"),
                                  vs, fs, m_dark, near_w, 0.0))

    # 4. Wide studded belt with a gold buckle, gem and a hip pouch.
    made.append(shell(
        "wren.belt", 48, 4,
        z_belt - 0.031, z_belt + 0.031,
        lambda th, t: 0.037,
        m_belt, near_w, 0.005, u_tiles=2.0, slab=0.065,
    ))
    o_belt = _body_outline(pos, armw, 48, z_belt, 0.065) or ([0.14] * 48, 0.0)
    rs_b, cy_b = o_belt
    y_front = cy_b - (rs_b[36] + 0.037 + 0.009)
    bk = Vector((0.0, y_front, z_belt))
    hw, hh = 0.030, 0.033
    corners = [bk + Vector((-hw, 0.0, -hh)), bk + Vector((hw, 0.0, -hh)),
               bk + Vector((hw, 0.0, hh)), bk + Vector((-hw, 0.0, hh))]
    vs, fs = _merge([_poly_tube(corners, 0.0050, 6, closed=True),
                     _tube(bk + Vector((-hw, -0.002, 0.0)), bk + Vector((hw, -0.002, 0.0)), 0.0036, 6, 2)])
    made.append(_make_skinned(basemesh, rig, "wren.buckle", vs, fs, m_gold, near_w, 0.0))
    vs, fs = _icosphere(bk + Vector((0.0, -0.006, 0.0)), 0.0095, 2)
    made.append(_make_skinned(basemesh, rig, "wren.buckle_gem", vs, fs, m_gem, near_w, 0.0))

    stud_parts = []
    for j in range(0, 48, 3):
        th = TAU * j / 48
        if ang_dist(th, FRONT) < 0.52:
            continue
        c = ring_pt(48, j, z_belt, 0.037 + 0.004, cache={round(z_belt, 3): o_belt})
        stud_parts.append(_icosphere(c, 0.0062, 1))
    vs, fs = _merge(stud_parts)
    made.append(_make_skinned(basemesh, rig, "wren.belt_studs", vs, fs, m_gold, near_w, 0.0))

    # Pouch on her right hip, hanging from the belt.
    j_p = 27
    th_p = TAU * j_p / 48
    outward = Vector((math.cos(th_p), math.sin(th_p), 0.0))
    tangent = Vector((-math.sin(th_p), math.cos(th_p), 0.0))
    up = Vector((0.0, 0.0, 1.0))
    rad_p = rs_b[j_p] + 0.037 + 0.026
    pc = Vector((rad_p * math.cos(th_p), cy_b + rad_p * math.sin(th_p), z_belt - 0.050))
    w_p = near_w(Vector(((rs_b[j_p] + 0.02) * math.cos(th_p), cy_b + (rs_b[j_p] + 0.02) * math.sin(th_p), z_belt - 0.04)))
    vb, fb = _rbox(pc, tangent, outward, up, (0.030, 0.020, 0.042), 0.007)
    used_parts = []
    used_parts.append((vb, fb))
    vf, ff = _rbox(pc + up * 0.030 + outward * 0.002, tangent, outward, up, (0.033, 0.023, 0.014), 0.005)
    used_parts.append((vf, ff))
    vs, fs = _merge(used_parts)
    made.append(_make_skinned(basemesh, rig, "wren.pouch", vs, fs, m_pouch, lambda p: w_p, 0.0))
    vs, fs = _icosphere(pc + up * 0.015 + outward * 0.026, 0.0052, 1)
    made.append(_make_skinned(basemesh, rig, "wren.pouch_stud", vs, fs, m_gold, lambda p: w_p, 0.0))

    # 5. Leather bracers on both forearms with gold bands at both ends.
    for side, sgn in (("l", 1.0), ("r", -1.0)):
        elbow = Vector((el.x * sgn, el.y, el.z))
        wrist = Vector((wr.x * sgn, wr.y, wr.z))
        v = (wrist - elbow).normalized()
        lf = (wrist - elbow).length

        def axis_keep(origin: Vector, axis: Vector, lo: float, hi: float, radius: float, sgn: float = sgn):
            def keep(c: Vector, aw: float) -> bool:
                if c.x * sgn < 0.10:
                    return False
                s = (c - origin).dot(axis)
                if s < lo or s > hi:
                    return False
                perp = (c - origin) - axis * s
                return perp.length <= radius
            return keep

        made.append(copy_region("wren.bracer_" + side, axis_keep(elbow, v, 0.46 * lf, 0.86 * lf, 0.070),
                                 lambda c, n: 0.010, m_dark, 0.004, min_arm=0.5))
        for tag, lo, hi in (("top", 0.46, 0.52), ("low", 0.80, 0.86)):
            made.append(copy_region("wren.bracer_%s_%s" % (tag, side),
                                     axis_keep(elbow, v, lo * lf, hi * lf, 0.070),
                                     lambda c, n: 0.0135, m_gold, 0.003, min_arm=0.5))

    # 6. One ornate pauldron on the left shoulder: an engraved steel top plate,
    #    two overlapping lames, gold rims and studs, a boss with a green gem.
    sh_c = Vector((sh.x + 0.006, sh.y + 0.004, sh.z + 0.024))
    p_axis = Vector((0.55, 0.0, 0.835)).normalized()
    p_outer = Vector((0.835, 0.0, -0.55)).normalized()

    def pauldron_w(p: Vector) -> dict:
        ln = (p - sh_c).length
        inward = p + (sh_c - p).normalized() * min(0.060, ln * 0.55)
        return near_w(inward)

    R = 0.082
    v1, f1, uv1 = _dome_patch(sh_c, p_axis, p_outer, R, 0.0, 0.60, n_lon=32, n_lat=6,
                              planar_uv=True, planar_scale=1.03 * R)
    made.append(_make_skinned(basemesh, rig, "wren.pauldron_plate", v1, f1, m_plate, pauldron_w, 0.005,
                              smooth=True, uvs=uv1))

    lame_parts = []
    trim_parts = []
    for ph0, ph1, dr in ((0.55, 1.02, 0.007), (0.97, 1.38, 0.014)):
        rk = R + dr
        vl, fl, _ = _dome_patch(sh_c, p_axis, p_outer, rk, ph0, ph1, n_lon=29, n_lat=4,
                                lon0=-2.05, lon1=2.05, closed=False)
        lame_parts.append((vl, fl))
        # Gold rim along the lower edge of the lame.
        rim = [sh_c + (p_axis * math.cos(ph1) + (p_outer * math.cos(th) + p_axis.cross(p_outer) * math.sin(th)) * math.sin(ph1)) * (rk + 0.002)
               for th in [-2.05 + 4.10 * k / 28 for k in range(29)]]
        trim_parts.append(_poly_tube(rim, 0.0036, 6))
    vs, fs = _merge(lame_parts)
    made.append(_make_skinned(basemesh, rig, "wren.pauldron_lames", vs, fs, m_steel, pauldron_w, 0.005))

    # Gold studs around the top plate and a central boss with a gem.
    e2 = p_axis.cross(p_outer).normalized()
    for k in range(8):
        th = TAU * k / 8 + 0.39
        ph = 0.46
        dirv = p_axis * math.cos(ph) + (p_outer * math.cos(th) + e2 * math.sin(th)) * math.sin(ph)
        trim_parts.append(_icosphere(sh_c + dirv * (R + 0.003), 0.0052, 1))
    boss_c = sh_c + p_axis * (R + 0.010)
    trim_parts.append(_icosphere(boss_c, 0.0165, 2))
    vs, fs = _merge(trim_parts)
    made.append(_make_skinned(basemesh, rig, "wren.pauldron_trim", vs, fs, m_gold, pauldron_w, 0.0))
    vs, fs = _icosphere(sh_c + p_axis * (R + 0.022), 0.0095, 2)
    made.append(_make_skinned(basemesh, rig, "wren.pauldron_gem", vs, fs, m_gem, pauldron_w, 0.0))

    # 7 + 8. Earrings and pendant (shared with the armour outfit).
    made.extend(_build_jewelry(basemesh, rig, m_gold, m_gem, with_pendant=True))

    return made


def _build_outfit_rogue(basemesh, rig) -> list:
    """Slim, layered battle-rogue outfit for Wren: fitted, matte, earth palette.

    Layers, closest to the skin first: a dark cloth wrap top with front lacing and
    a diagonal chest sash, a bone linen trim along the neckline; a cropped open
    leather jacket with long pointed coat tails hanging from the back; dark cloth
    sleeves with leather straps and leather bracers; olive twill leggings with
    leather thigh straps and a thigh knife; slim tall boots built from the body's
    own legs (shaft, foot, sole, folded cuff, straps, studs); a low belt with
    brass buckle and studs, a slanted second belt, pouch, green potion flask and
    sheathed hip dagger; a three-piece layered leather shoulder guard with steel
    rims on the left shoulder; a dusk wool hood-mantle round the neck and
    shoulders. The midriff stays bare between the wrap top and the low belt.
    Every piece copies body weights (so it follows spine_04, scapulae, twists).
    """
    pos, armw, vw = _body_info(basemesh)
    info = (pos, armw, vw)

    def copy_region(name, keep_face, offset_fn, material, thickness, min_arm=-1.0):
        return _copy_region(basemesh, info, name, keep_face, offset_fn, material, thickness, min_arm)

    # Nearest-body-vertex weight lookup on a 3 cm grid.
    cell = 0.03
    grid: dict = {}
    for k, p in pos.items():
        grid.setdefault((int(math.floor(p.x / cell)), int(math.floor(p.y / cell)), int(math.floor(p.z / cell))), []).append(k)

    def near_w(p: Vector) -> dict:
        cx = int(math.floor(p.x / cell))
        cy_ = int(math.floor(p.y / cell))
        cz = int(math.floor(p.z / cell))
        cand = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    cand += grid.get((cx + dx, cy_ + dy, cz + dz), [])
        if not cand:
            cand = pos.keys()
        i = min(cand, key=lambda k: (pos[k] - p).length_squared)
        ws = sorted(vw[i].items(), key=lambda kv: -kv[1])[:4]
        total = sum(w for _, w in ws) or 1.0
        return {k: w / total for k, w in ws}

    def bone(name: str) -> Vector:
        b = rig.data.bones[name]
        return rig.matrix_world @ b.head_local

    s1 = bone("spine_01")
    neck = bone("neck_01")
    sh = bone("upperarm_l")
    el = bone("lowerarm_l")
    wr = bone("hand_l")
    hip = bone("thigh_l")

    sh_z = sh.z
    z_bust = sh_z - 0.135
    z_waist = s1.z + 0.035
    z_belt = z_waist - 0.092
    z_shoulder = sh_z + 0.050
    BOOT_TOP = 0.465
    FRONT = 1.5 * math.pi
    X_AXIS = Vector((1.0, 0.0, 0.0))
    Y_AXIS = Vector((0.0, 1.0, 0.0))
    Z_AXIS = Vector((0.0, 0.0, 1.0))

    def ang_dist(th: float, ref: float) -> float:
        d = (th - ref) % TAU
        return min(d, TAU - d)

    # ---- materials: matte painted textures and flat earth colours ------------
    m_leather = _wren_texture_material("wren_rogue_leather", "leather_rogue.png", 0.56,
                                       normal_image="leather_rogue_n.png", normal_strength=1.20)
    m_twill = _wren_texture_material("wren_rogue_twill", "twill_olive.png", 0.94,
                                     normal_image="twill_olive_n.png", normal_strength=1.30)
    m_wrap = _wren_texture_material("wren_rogue_wrap", "cloth_wrap.png", 0.94,
                                    normal_image="cloth_wrap_n.png", normal_strength=1.30)
    m_hood = _wren_texture_material("wren_rogue_hood", "wool_dusk.png", 0.97,
                                    normal_image="wool_dusk_n.png", normal_strength=1.25)
    m_linen = _wren_texture_material("wren_rogue_linen", "linen_bone.png", 0.93,
                                     normal_image="linen_bone_n.png", normal_strength=1.25)
    m_belt = _wren_texture_material("wren_rogue_belt", "belt_brown.png", 0.55)
    m_dark = _wren_material("wren_rogue_dark", "#241811", 0.62)
    m_sole = _wren_material("wren_rogue_sole", "#1a1410", 0.9)
    m_brass = _wren_material("wren_rogue_brass", "#9a7f4c", 0.34, 0.85)
    m_steel = _wren_material("wren_rogue_steel", "#8a8d90", 0.30, 0.90)
    m_cord = _wren_material("wren_rogue_cord", "#b3a17d", 0.9)
    m_flask = _wren_material("wren_rogue_flask", "#5f9e3c", 0.14)
    m_leather_flat = _wren_material("wren_rogue_leather_dark", "#3a2718", 0.6)
    made = []
    brass_parts = []
    steel_parts = []

    # ---- radial shell builder (torso) -----------------------------------------
    def shell(name, n_seg, n_rings, z_bot, z_top, gap, material, weights_fn, thickness=0.0024,
              skip_fn=None, u_tiles=1.0, swirl_fn=None, slab=0.04):
        zb_fn = z_bot if callable(z_bot) else (lambda th: z_bot)
        zt_fn = z_top if callable(z_top) else (lambda th: z_top)
        gap_fn = gap if callable(gap) else (lambda th, t: gap)
        cache: dict = {}
        verts = []
        uvs = []
        cys = []
        for r in range(n_rings):
            t = r / (n_rings - 1)
            for j in range(n_seg):
                th = TAU * j / n_seg
                zb, zt = zb_fn(th), zt_fn(th)
                z = zb + (zt - zb) * t
                key = round(z, 3)
                if key not in cache:
                    cache[key] = _body_outline(pos, armw, n_seg, z, slab)
                o = cache[key]
                rs, cy = o if o is not None else ([0.14] * n_seg, 0.0)
                rad = rs[j] + gap_fn(th, t)
                if swirl_fn is not None:
                    rad += swirl_fn(th, t)
                verts.append(Vector((rad * math.cos(th), cy + rad * math.sin(th), z)))
                uvs.append((j / n_seg * u_tiles, 1.0 - t))
                cys.append(cy)
        faces = []
        for r in range(n_rings - 1):
            t_mid = (r + 0.5) / (n_rings - 1)
            for j in range(n_seg):
                j2 = (j + 1) % n_seg
                th_mid = TAU * (j + 0.5) / n_seg
                if skip_fn is not None and skip_fn(th_mid, t_mid):
                    continue
                a, b = r * n_seg + j, r * n_seg + j2
                c, d = (r + 1) * n_seg + j2, (r + 1) * n_seg + j
                p0, p1, p2 = verts[a], verts[b], verts[c]
                nrm = (p1 - p0).cross(p2 - p0)
                mid = (p0 + p1 + p2 + verts[d]) * 0.25
                cy_mid = (cys[a] + cys[b] + cys[c] + cys[d]) * 0.25
                if nrm.dot(Vector((mid.x, mid.y - cy_mid, 0.0))) < 0.0:
                    faces.append([a, d, c, b])
                else:
                    faces.append([a, b, c, d])
        return _make_skinned(basemesh, rig, name, verts, faces, material, weights_fn, thickness,
                             smooth=True, uvs=uvs)

    # ---- per-leg builders -----------------------------------------------------
    def leg_outline(sgn: float, n_seg: int, zr: float, half: float = 0.035):
        pts = [p for p in pos.values() if p.x * sgn > 0.0 and abs(p.z - zr) <= half and p.x * sgn < 0.30]
        if not pts:
            return None
        cx = sum(p.x for p in pts) / len(pts)
        cy = sum(p.y for p in pts) / len(pts)
        rs = []
        for j in range(n_seg):
            th = TAU * j / n_seg
            c, s = math.cos(th), math.sin(th)
            rs.append(max((p.x - cx) * c + (p.y - cy) * s for p in pts))
        rs = [(rs[j - 1] + 2.0 * rs[j] + rs[(j + 1) % n_seg]) * 0.25 for j in range(n_seg)]
        return rs, cx, cy

    def limb_shell(name, sgn, n_seg, n_rings, z_bot, z_top, gap, material, thickness=0.004, u_tiles=1.0):
        gap_fn = gap if callable(gap) else (lambda th, t: gap)
        cache: dict = {}
        verts = []
        uvs = []
        cys = []
        for r in range(n_rings):
            t = r / (n_rings - 1)
            for j in range(n_seg):
                th = TAU * j / n_seg
                z = z_bot + (z_top - z_bot) * t
                key = round(z, 3)
                if key not in cache:
                    cache[key] = leg_outline(sgn, n_seg, z)
                o = cache[key]
                if o is None:
                    rs, cx, cy = [0.06] * n_seg, 0.09 * sgn, 0.0
                else:
                    rs, cx, cy = o
                rad = rs[j] + gap_fn(th, t)
                verts.append(Vector((cx + rad * math.cos(th), cy + rad * math.sin(th), z)))
                uvs.append((j / n_seg * u_tiles, 1.0 - t))
                cys.append((cx, cy))
        faces = []
        for r in range(n_rings - 1):
            for j in range(n_seg):
                j2 = (j + 1) % n_seg
                a, b = r * n_seg + j, r * n_seg + j2
                c, d = (r + 1) * n_seg + j2, (r + 1) * n_seg + j
                p0, p1, p2 = verts[a], verts[b], verts[c]
                nrm = (p1 - p0).cross(p2 - p0)
                mid = (p0 + p1 + p2 + verts[d]) * 0.25
                ccx = (cys[a][0] + cys[b][0] + cys[c][0] + cys[d][0]) * 0.25
                ccy = (cys[a][1] + cys[b][1] + cys[c][1] + cys[d][1]) * 0.25
                if nrm.dot(Vector((mid.x - ccx, mid.y - ccy, 0.0))) < 0.0:
                    faces.append([a, d, c, b])
                else:
                    faces.append([a, b, c, d])
        return _make_skinned(basemesh, rig, name, verts, faces, material, near_w, thickness, smooth=True, uvs=uvs)

    def surf_y(x0: float, z0: float, front: bool) -> float:
        ys = [p.y for p in pos.values() if abs(p.x - x0) < 0.032 and abs(p.z - z0) < 0.022 and abs(p.x) < 0.24]
        if not ys:
            return -0.10 if front else 0.10
        return min(ys) if front else max(ys)

    def shoulder_z(x0: float, y0: float) -> float:
        zs = [p.z for p in pos.values() if abs(p.x - x0) < 0.022 and abs(p.y - y0) < 0.020]
        return max(zs) if zs else sh_z + 0.06

    # =====================================================================
    # 1. Slim tall boots: leather shaft (body legs from the ankle to the boot
    #    top), a shaped shoe foot lofted from heel to toe, a slim sole and heel
    #    block, folded cuff, ankle and top straps with brass studs.
    # =====================================================================
    for side, sgn in (("l", 1.0), ("r", -1.0)):
        made.append(copy_region("wren.boot_" + side,
                                lambda c, aw, sgn=sgn: 0.074 < c.z < BOOT_TOP and c.x * sgn > 0.0,
                                lambda wco, n: 0.0075, m_leather, 0.0022))

        pts = [p for p in pos.values() if p.x * sgn > 0.0 and p.z < 0.075]
        cxs = sum(p.x for p in pts) / len(pts)
        y0 = min(p.y for p in pts)
        y1 = max(p.y for p in pts)
        Lf = y1 - y0

        # Shoe foot: elliptical sections from the heel (f = 0) to the toe (f = 1).
        sec = [(0.00, 0.020, 0.030, 0.046), (0.06, 0.034, 0.044, 0.048), (0.22, 0.040, 0.050, 0.052),
               (0.48, 0.043, 0.044, 0.046), (0.72, 0.044, 0.034, 0.036), (0.90, 0.038, 0.026, 0.028),
               (0.98, 0.024, 0.019, 0.021), (1.00, 0.010, 0.013, 0.015)]
        n_fr = 14
        fv = []
        fuv = []
        for f, hw, hh, zc in sec:
            y = y1 - Lf * f
            for j in range(n_fr):
                a = TAU * j / n_fr
                fv.append(Vector((cxs + hw * math.cos(a), y, zc + hh * math.sin(a))))
                fuv.append((j / n_fr * 2.0, 1.0 - f))
        ff = []
        for k in range(len(sec) - 1):
            for j in range(n_fr):
                j2 = (j + 1) % n_fr
                a, b = k * n_fr + j, k * n_fr + j2
                c, d = (k + 1) * n_fr + j2, (k + 1) * n_fr + j
                p0, p1, p2 = fv[a], fv[b], fv[c]
                nrm = (p1 - p0).cross(p2 - p0)
                mid = (p0 + p1 + p2 + fv[d]) * 0.25
                zc_m = (sec[k][3] + sec[k + 1][3]) * 0.5
                if nrm.dot(Vector((mid.x - cxs, 0.0, mid.z - zc_m))) < 0.0:
                    ff.append([a, d, c, b])
                else:
                    ff.append([a, b, c, d])
        heel_c = len(fv)
        fv.append(Vector((cxs, y1 + 0.006, 0.044)))
        fuv.append((0.5, 1.0))
        toe_c = len(fv)
        fv.append(Vector((cxs, y0 - 0.008, 0.020)))
        fuv.append((0.5, 0.0))
        last = (len(sec) - 1) * n_fr
        for j in range(n_fr):
            j2 = (j + 1) % n_fr
            ff.append([heel_c, j2, j])
            ff.append([toe_c, last + j, last + j2])
        foot_w = near_w(Vector((cxs, y1 - 0.3 * Lf, 0.07)))
        made.append(_make_skinned(basemesh, rig, "wren.boot_foot_" + side, fv, ff, m_leather,
                                  lambda p, w=foot_w: w, 0.0, smooth=True, uvs=fuv))

        # Foot-shaped outsole: lofted from the foot's own plan sections (narrow
        # heel, wide ball, rounded toe) with a flat bottom and a rounded rim, so
        # no rectangular slab shows under the shoe.
        def sole_loft(out_sections, z_bot: float, z_top: float, grow: float):
            half_z = (z_top - z_bot) * 0.5
            zc_s = (z_top + z_bot) * 0.5
            n_s = 14
            sv, sf = [], []
            for f, hw_s in out_sections:
                y = y1 - Lf * f
                for j in range(n_s):
                    a = TAU * j / n_s
                    ca, sa = math.cos(a), math.sin(a)
                    sx = math.copysign(abs(ca) ** 0.60, ca)   # superellipse: flat sole, round edge
                    sz = math.copysign(abs(sa) ** 0.60, sa)
                    sv.append(Vector((cxs + (hw_s + grow) * sx, y, zc_s + half_z * sz)))
            for k in range(len(out_sections) - 1):
                for j in range(n_s):
                    j2 = (j + 1) % n_s
                    a, b = k * n_s + j, k * n_s + j2
                    c, d = (k + 1) * n_s + j2, (k + 1) * n_s + j
                    p0, p1, p2 = sv[a], sv[b], sv[c]
                    nrm = (p1 - p0).cross(p2 - p0)
                    mid = (p0 + p1 + p2 + sv[d]) * 0.25
                    if nrm.dot(Vector((mid.x - cxs, 0.0, mid.z - zc_s))) < 0.0:
                        sf.append([a, d, c, b])
                    else:
                        sf.append([a, b, c, d])
            first = len(sv)
            sv.append(Vector((cxs, y1 - Lf * out_sections[0][0] + 0.004, zc_s)))
            last = len(sv)
            sv.append(Vector((cxs, y1 - Lf * out_sections[-1][0] - 0.004, zc_s)))
            base = (len(out_sections) - 1) * n_s
            for j in range(n_s):
                j2 = (j + 1) % n_s
                sf.append([first, j, j2])
                sf.append([last, base + j2, base + j])
            return sv, sf

        sole_plan = [(-0.030, 0.006), (-0.012, 0.017), (0.0, 0.020), (0.06, 0.034), (0.22, 0.040),
                     (0.48, 0.043), (0.72, 0.044), (0.90, 0.038), (0.98, 0.024), (1.00, 0.010), (1.012, 0.005)]
        vs, fs = sole_loft(sole_plan, 0.0, 0.025, 0.0050)
        made.append(_make_skinned(basemesh, rig, "wren.boot_sole_" + side, vs, fs, m_sole,
                                  lambda p, w=foot_w: w, 0.0, smooth=True))
        heel_plan = [(-0.030, 0.006), (-0.012, 0.017), (0.0, 0.021), (0.06, 0.035), (0.16, 0.039), (0.22, 0.038)]
        vs, fs = sole_loft(heel_plan, 0.0, 0.016, 0.0065)
        made.append(_make_skinned(basemesh, rig, "wren.boot_heel_" + side, vs, fs, m_sole,
                                  lambda p, w=foot_w: w, 0.0, smooth=True))

        made.append(limb_shell("wren.boot_cuff_" + side, sgn, 32, 5, 0.400, 0.482,
                               lambda th, t: 0.010 + 0.007 * (1.0 - t) ** 1.3, m_leather, 0.0032, u_tiles=2.0))
        for tag, z0s, z1s in (("ankle", 0.104, 0.138), ("top", 0.350, 0.386)):
            made.append(copy_region("wren.boot_strap_%s_%s" % (tag, side),
                                    lambda c, aw, sgn=sgn, z0s=z0s, z1s=z1s: z0s < c.z < z1s and c.x * sgn > 0.0,
                                    lambda wco, n: 0.0115, m_leather_flat, 0.0028))
        for zq in (0.121, 0.368):
            o = leg_outline(sgn, 24, zq, 0.03)
            if o is not None:
                rs_l, cx_l, cy_l = o
                j_o = 0 if sgn > 0 else 12
                th_o = TAU * j_o / 24
                brass_parts.append(_icosphere(Vector((cx_l + (rs_l[j_o] + 0.017) * math.cos(th_o),
                                                      cy_l + (rs_l[j_o] + 0.017) * math.sin(th_o), zq)), 0.0052, 1))

    # =====================================================================
    # 2. Olive twill leggings: body legs from inside the boot tops to just
    #    under the belt (low on the hips, so the midriff above stays bare).
    # =====================================================================
    z_leg_top = z_belt + 0.018

    def legging_keep(c, aw):
        if not (BOOT_TOP - 0.045 < c.z < z_leg_top and aw < 0.3 and abs(c.x) < 0.36):
            return False
        if c.y < -0.01:
            # worn-through rips on the front of the left knee and the right thigh
            if math.hypot(c.x - 0.082, (c.z - 0.512) * 1.35) < 0.029 + 0.007 * math.sin(c.z * 170.0):
                return False
            if math.hypot(c.x + 0.092, (c.z - 0.655) * 1.5) < 0.020 + 0.006 * math.sin(c.z * 190.0 + 1.0):
                return False
        return True

    made.append(copy_region("wren.leggings", legging_keep,
                            lambda wco, n: 0.0032, m_twill, 0.002))

    # =====================================================================
    # 3. Leather thigh straps (one on the left, two on the right) with studs,
    #    and a small knife strapped to the outer left thigh.
    # =====================================================================
    for side, sgn, bands in (("l", 1.0, ((0.585, 0.622),)), ("r", -1.0, ((0.580, 0.614), (0.662, 0.694)))):
        for k, (z0s, z1s) in enumerate(bands):
            made.append(copy_region("wren.thigh_strap_%s%d" % (side, k),
                                    lambda c, aw, sgn=sgn, z0s=z0s, z1s=z1s: z0s < c.z < z1s and c.x * sgn > 0.0,
                                    lambda wco, n: 0.0095, m_dark, 0.0028))
    for sgn, zs_list in ((1.0, (0.603,)), (-1.0, (0.597, 0.678))):
        for zq in zs_list:
            o = leg_outline(sgn, 24, zq, 0.03)
            if o is not None:
                rs_l, cx_l, cy_l = o
                j_o = 0 if sgn > 0 else 12
                th_o = TAU * j_o / 24
                brass_parts.append(_icosphere(Vector((cx_l + (rs_l[j_o] + 0.015) * math.cos(th_o),
                                                      cy_l + (rs_l[j_o] + 0.015) * math.sin(th_o), zq)), 0.0052, 1))
    o = leg_outline(1.0, 24, 0.603, 0.03)
    if o is not None:
        rs_l, cx_l, cy_l = o
        kn_c = Vector((cx_l + rs_l[0] + 0.030, cy_l + 0.004, 0.560))
        w_kn = near_w(Vector((cx_l, cy_l, 0.60)))
        vb, fb = _rbox(kn_c, X_AXIS, Y_AXIS, Z_AXIS, (0.011, 0.008, 0.070), 0.005)
        made.append(_make_skinned(basemesh, rig, "wren.thigh_knife_sheath", vb, fb, m_dark, lambda p, w=w_kn: w, 0.0))
        vb, fb = _rbox(kn_c + Vector((0.0, 0.0, 0.086)), X_AXIS, Y_AXIS, Z_AXIS, (0.0095, 0.0095, 0.024), 0.004)
        made.append(_make_skinned(basemesh, rig, "wren.thigh_knife_grip", vb, fb, m_dark, lambda p, w=w_kn: w, 0.0))
        vs, fs = _icosphere(kn_c + Vector((0.0, 0.0, 0.114)), 0.0095, 1)
        made.append(_make_skinned(basemesh, rig, "wren.thigh_knife_pommel", vs, fs, m_brass, lambda p, w=w_kn: w, 0.0))

    # =====================================================================
    # 4. Fitted dark wrap top (bust to ribs), bone linen neckline trim,
    #    front lacing through brass eyelets, diagonal chest sash.
    # =====================================================================
    z_inner_b = z_bust - 0.116

    def inner_top(th: float) -> float:
        c = math.cos(th)
        s_ = math.sin(th)
        ax = abs(c)
        dip_side = _ss(0.86, 0.996, ax) * 0.175
        # Low, narrow front neckline: shows the collarbones and a little cleavage.
        dip_front = (1.0 - _ss(0.0, 0.36, ax)) * max(0.0, -s_) * 0.200
        dip_back = (1.0 - _ss(0.0, 0.42, ax)) * max(0.0, s_) * 0.050
        return z_shoulder - dip_side - dip_front - dip_back

    made.append(shell("wren.wrap_top", 48, 15, z_inner_b, inner_top,
                      lambda th, t: 0.0034 + 0.0012 * (1.0 - t), m_wrap, near_w, 0.0016, u_tiles=2.0))

    # Narrow bone-linen band along the neckline (not a filled chest panel, so the
    # wrap top's low front stays open).
    made.append(shell("wren.neck_trim", 48, 3, lambda th: inner_top(th) - 0.024,
                      lambda th: inner_top(th) + 0.008,
                      lambda th, t: 0.0056 + 0.0008 * (1.0 - t), m_linen, near_w, 0.0014, u_tiles=2.0))

    def front_pt(x0: float, z0: float, lift: float) -> Vector:
        o = _body_outline(pos, armw, 48, z0, 0.04)
        rs, cy = o if o is not None else ([0.14] * 48, 0.0)
        rad = rs[36] + lift
        return Vector((x0, cy - math.sqrt(max(0.0, rad * rad - x0 * x0)), z0))

    rows = 4
    z_lace_lo = z_bust - 0.102
    z_lace_hi = z_bust - 0.044
    lace_rows = []
    for r in range(rows):
        zq = z_lace_lo + (z_lace_hi - z_lace_lo) * r / (rows - 1)
        pair = []
        for sg in (-1.0, 1.0):
            xq = 0.026 * sg
            pair.append(front_pt(xq, zq, 0.0088))
            brass_parts.append(_icosphere(front_pt(xq, zq, 0.0058), 0.0040, 1))
        lace_rows.append(pair)
    cord_parts = []
    for r in range(rows - 1):
        a_l, a_r = lace_rows[r]
        b_l, b_r = lace_rows[r + 1]
        cord_parts.append(_tube(a_l, b_r, 0.0021, 5, 2))
        cord_parts.append(_tube(a_r, b_l, 0.0021, 5, 2))
    vs, fs = _merge(cord_parts)
    made.append(_make_skinned(basemesh, rig, "wren.wrap_lace", vs, fs, m_cord, near_w, 0.0))

    # Diagonal chest sash: her right shoulder over to her left waist, front and back.
    sash = []
    n_f = 7
    z_s0 = z_bust + 0.075
    z_s1 = z_bust - 0.125
    for k in range(n_f):
        tt = k / (n_f - 1.0)
        xq = -0.070 + 0.185 * tt
        zq = z_s0 + (z_s1 - z_s0) * tt
        sash.append(Vector((xq, surf_y(xq, zq, True) - 0.007, zq)))
    xt = -0.070
    y_f = surf_y(xt, z_s0, True) - 0.004
    y_b = surf_y(xt, z_shoulder - 0.045, False) + 0.004
    for k in range(1, 6):
        yq = y_f + (y_b - y_f) * k / 6.0
        sash.append(Vector((xt, yq, shoulder_z(xt, yq) + 0.008)))
    n_b = 7
    for k in range(n_b):
        tt = k / (n_b - 1.0)
        xq = -0.070 + 0.185 * tt
        zq = (z_shoulder - 0.045) + ((z_bust - 0.105) - (z_shoulder - 0.045)) * tt
        sash.append(Vector((xq, surf_y(xq, zq, False) + 0.007, zq)))
    vs, fs = _poly_tube(sash, 0.0055, 6)
    made.append(_make_skinned(basemesh, rig, "wren.chest_sash", vs, fs, m_dark, near_w, 0.0))
    brass_parts.append(_icosphere(sash[4] + Vector((0.0, -0.005, 0.0)), 0.0055, 1))

    # =====================================================================
    # 5. Cropped open leather jacket: open front, lapel edges falling to the
    #    under-bust hem, armholes and shoulder straps, long pointed coat tails
    #    hanging from the back to mid-thigh (weighted to pelvis + thighs).
    # =====================================================================
    z_jacket_crop = z_bust - 0.085

    def jacket_tail(th: float) -> float:
        s_ = math.sin(th)
        if s_ <= 0.35:
            return 0.0
        # pointed tails with a torn, uneven hem
        rag = 0.020 * (math.sin(15.0 * th + 0.4) + 0.55 * math.sin(6.0 * th + 1.7)) * _ss(0.42, 0.95, s_)
        return _ss(0.35, 0.97, s_) * 0.50 * (0.84 + 0.16 * math.cos(4.0 * (th - 0.5 * math.pi))) + rag

    def jacket_bot(th: float) -> float:
        return z_jacket_crop - jacket_tail(th)

    def jacket_open(th: float) -> float:
        return ang_dist(th, FRONT)

    def jacket_top(th: float) -> float:
        c = math.cos(th)
        s_ = math.sin(th)
        ax = abs(c)
        dip_side = _ss(0.84, 0.998, ax) * 0.230
        dip_lapel = (1.0 - _ss(0.34, 0.72, jacket_open(th))) * (z_shoulder - (z_bust - 0.010))
        dip_back = (1.0 - _ss(0.0, 0.42, ax)) * max(0.0, s_) * 0.030
        return z_shoulder - dip_side - dip_lapel - dip_back

    def jacket_skip(th: float, t: float) -> bool:
        if jacket_open(th) < 0.33 - 0.045 * (1.0 - t):
            return True
        if math.sin(th) > 0.55 and t < 0.50:
            # two diagonal tears worn through the back tails
            if 0.06 < t < 0.34 and abs((th - 1.52) + 1.9 * (t - 0.20)) < 0.052:
                return True
            if 0.12 < t < 0.44 and abs((th - 1.95) - 1.5 * (t - 0.28)) < 0.048:
                return True
        return False

    def jacket_weights(p: Vector) -> dict:
        if p.z < hip.z + 0.035:
            k = min(1.0, max(0.0, (hip.z + 0.035 - p.z) / 0.12))
            k = k * k * (3.0 - 2.0 * k)
            wt = 0.60 * k
            side = max(-1.0, min(1.0, p.x / 0.07))
            wl = wt * (0.5 + 0.5 * side)
            wr_ = wt * (0.5 - 0.5 * side)
            outw = {"pelvis": 1.0 - wl - wr_}
            if wl > 1e-4:
                outw["thigh_l"] = wl
            if wr_ > 1e-4:
                outw["thigh_r"] = wr_
            return outw
        return near_w(p)

    made.append(shell("wren.jacket", 48, 19, jacket_bot, jacket_top,
                      lambda th, t: 0.008 + 0.004 * (1.0 - t) + 0.012 * max(0.0, math.sin(th)) * (1.0 - t) ** 2,
                      m_leather, jacket_weights, 0.0024, skip_fn=jacket_skip, u_tiles=2.0))

    # =====================================================================
    # 6. Low belt with brass buckle and studs, slanted second belt, pouch on
    #    the right hip, green potion flask at the front right, sheathed dagger.
    # =====================================================================
    def belt_gap(th: float) -> float:
        return 0.009 + 0.014 * _ss(0.10, 0.70, math.sin(th))

    made.append(shell("wren.belt", 48, 4, z_belt - 0.026, z_belt + 0.026,
                      lambda th, t: belt_gap(th), m_belt, near_w, 0.0034, u_tiles=2.0, slab=0.07))

    def belt_pt(th: float, lift: float, z=None) -> Vector:
        zq = z_belt if z is None else z
        o = _body_outline(pos, armw, 48, zq, 0.07)
        rs, cy = o if o is not None else ([0.14] * 48, 0.0)
        j = int(round((th % TAU) / TAU * 48)) % 48
        rad = rs[j] + belt_gap(th) + lift
        return Vector((rad * math.cos(th), cy + rad * math.sin(th), zq))

    bkp = belt_pt(FRONT, 0.006)
    hw, hh = 0.022, 0.026
    corners = [bkp + Vector((-hw, 0.0, -hh)), bkp + Vector((hw, 0.0, -hh)),
               bkp + Vector((hw, 0.0, hh)), bkp + Vector((-hw, 0.0, hh))]
    vs, fs = _merge([_poly_tube(corners, 0.0046, 6, closed=True),
                     _tube(bkp + Vector((-hw, -0.002, 0.0)), bkp + Vector((hw, -0.002, 0.0)), 0.0030, 6, 2)])
    made.append(_make_skinned(basemesh, rig, "wren.buckle", vs, fs, m_brass, near_w, 0.0))
    for k in range(24):
        th = TAU * k / 24 + 0.13
        if ang_dist(th, FRONT) < 0.45:
            continue
        brass_parts.append(_icosphere(belt_pt(th, 0.004), 0.0052, 1))

    def slant_c(th: float) -> float:
        return z_belt - 0.040 + 0.036 * math.sin(th - 0.35)

    made.append(shell("wren.belt2", 48, 3, lambda th: slant_c(th) - 0.010, lambda th: slant_c(th) + 0.010,
                      lambda th, t: belt_gap(th) + 0.002, m_dark, near_w, 0.0028, u_tiles=2.0, slab=0.06))
    th_s = FRONT + 0.55
    z_s = slant_c(th_s)
    o = _body_outline(pos, armw, 48, z_s, 0.06)
    if o is not None:
        rs_s, cy_s = o
        j_s = int(round((th_s % TAU) / TAU * 48)) % 48
        rad_s = rs_s[j_s] + belt_gap(th_s) + 0.003 + 0.003
        brass_parts.append(_icosphere(Vector((rad_s * math.cos(th_s), cy_s + rad_s * math.sin(th_s), z_s)), 0.0065, 1))

    # Pouch on her right hip, a little behind the side seam.
    th_p = 2.72
    op = _body_outline(pos, armw, 48, z_belt, 0.07)
    rs_p, cy_p = op if op is not None else ([0.14] * 48, 0.0)
    j_p = int(round((th_p % TAU) / TAU * 48)) % 48
    outward = Vector((math.cos(th_p), math.sin(th_p), 0.0))
    tangent = Vector((-math.sin(th_p), math.cos(th_p), 0.0))
    rad_p = rs_p[j_p] + belt_gap(th_p) + 0.020
    pc = Vector((rad_p * math.cos(th_p), cy_p + rad_p * math.sin(th_p), z_belt - 0.050))
    w_p = near_w(Vector(((rs_p[j_p] + 0.02) * math.cos(th_p), cy_p + (rs_p[j_p] + 0.02) * math.sin(th_p), z_belt - 0.04)))
    vb, fb = _rbox(pc, tangent, outward, Z_AXIS, (0.026, 0.017, 0.038), 0.007)
    vf, ff = _rbox(pc + Z_AXIS * 0.027 + outward * 0.002, tangent, outward, Z_AXIS, (0.029, 0.020, 0.012), 0.005)
    vs, fs = _merge([(vb, fb), (vf, ff)])
    made.append(_make_skinned(basemesh, rig, "wren.pouch", vs, fs, m_dark, lambda p, w=w_p: w, 0.0))
    vs, fs = _icosphere(pc + Z_AXIS * 0.014 + outward * 0.023, 0.0046, 1)
    made.append(_make_skinned(basemesh, rig, "wren.pouch_stud", vs, fs, m_brass, lambda p, w=w_p: w, 0.0))

    # Green potion flask at the front right, hanging from the belt.
    th_f = FRONT - 0.50
    fp = belt_pt(th_f, 0.024, z_belt - 0.085)
    w_f = near_w(belt_pt(th_f, 0.0, z_belt - 0.03))
    vs, fs = _icosphere(fp, 0.0195, 2)
    made.append(_make_skinned(basemesh, rig, "wren.flask_body", vs, fs, m_flask, lambda p, w=w_f: w, 0.0))
    neck_a = fp + Vector((0.0, 0.0, 0.016))
    neck_b = fp + Vector((0.0, 0.0, 0.036))
    vs, fs = _tube(neck_a, neck_b, 0.0068, 8, 2)
    made.append(_make_skinned(basemesh, rig, "wren.flask_neck", vs, fs, m_flask, lambda p, w=w_f: w, 0.0))
    vs, fs = _tube(neck_b, neck_b + Vector((0.0, 0.0, 0.012)), 0.0080, 8, 2)
    made.append(_make_skinned(basemesh, rig, "wren.flask_cork", vs, fs, m_dark, lambda p, w=w_f: w, 0.0))
    strap_top = belt_pt(th_f, 0.005, z_belt - 0.012)
    vs, fs = _merge([_torus(neck_a + Vector((0.0, 0.0, 0.006)), "z", 0.0095, 0.0024),
                     _tube(neck_a + Vector((0.0, 0.0, 0.015)), strap_top, 0.0032, 5, 2)])
    made.append(_make_skinned(basemesh, rig, "wren.flask_strap", vs, fs, m_dark, lambda p, w=w_f: w, 0.0))

    # Dagger in its sheath on her left hip, leaning a little outward at the tip.
    th_d = TAU * 4.0 / 48.0
    out_d = Vector((math.cos(th_d), math.sin(th_d), 0.0))
    tan_d = Vector((-math.sin(th_d), math.cos(th_d), 0.0))
    d_top = belt_pt(th_d, 0.014, z_belt)
    dc = Vector((d_top.x, d_top.y, z_belt - 0.055)) + out_d * 0.016
    w_d = near_w(belt_pt(th_d, 0.0, z_belt - 0.05))
    axis_up = (Z_AXIS * 0.95 - out_d * 0.31).normalized()
    axis_out = tan_d.cross(axis_up).normalized()
    vs, fs = _merge([_rbox(dc, tan_d, axis_out, axis_up, (0.015, 0.007, 0.095), 0.005),
                     _rbox(dc + axis_up * 0.045, tan_d, axis_out, axis_up, (0.019, 0.009, 0.008), 0.003)])
    made.append(_make_skinned(basemesh, rig, "wren.dagger_sheath", vs, fs, m_dark, lambda p, w=w_d: w, 0.0))
    guard_c = dc + axis_up * 0.100
    grip_c = guard_c + axis_up * 0.034
    pommel_c = grip_c + axis_up * 0.040
    vs, fs = _merge([_rbox(guard_c, tan_d, axis_out, axis_up, (0.036, 0.009, 0.0055), 0.003),
                     _icosphere(pommel_c, 0.0100, 1)])
    made.append(_make_skinned(basemesh, rig, "wren.dagger_fittings", vs, fs, m_brass, lambda p, w=w_d: w, 0.0))
    vs, fs = _rbox(grip_c, tan_d, axis_out, axis_up, (0.0100, 0.0090, 0.019), 0.004)
    made.append(_make_skinned(basemesh, rig, "wren.dagger_grip", vs, fs, m_dark, lambda p, w=w_d: w, 0.0))

    # =====================================================================
    # 7. Arms: fitted dark cloth sleeves to the elbow with two leather straps,
    #    leather bracers with brown top and bottom straps.
    # =====================================================================
    for side, sgn in (("l", 1.0), ("r", -1.0)):
        elbow = Vector((el.x * sgn, el.y, el.z))
        wrist = Vector((wr.x * sgn, wr.y, wr.z))
        S = bone("upperarm_" + side)

        def seg_param(c: Vector, a: Vector, b: Vector):
            ab = b - a
            tt = max(0.0, min(1.0, (c - a).dot(ab) / ab.length_squared))
            return tt, (c - (a + ab * tt)).length

        def arm_keep(t0: float, t1: float, radius: float, S=S, elbow=elbow, wrist=wrist, fray: float = 0.0):
            # t: 0 = shoulder joint, 0.5 = elbow, 1 = wrist; distance to the two arm segments
            def keep(c: Vector, aw: float) -> bool:
                tp, dp = seg_param(c, S, elbow)
                tf, df = seg_param(c, elbow, wrist)
                if dp <= df:
                    u, dist = tp * 0.5, dp
                else:
                    u, dist = 0.5 + tf * 0.5, df
                t1_eff = t1
                if fray > 0.0:
                    # worn, uneven cloth end: the cut edge wanders over the arm
                    t1_eff = t1 - fray * (0.5 + 0.5 * math.sin(c.x * 130.0 + c.y * 95.0 + c.z * 70.0))
                return t0 <= u <= t1_eff and dist <= radius
            return keep

        made.append(copy_region("wren.sleeve_" + side, arm_keep(-0.03, 0.56, 0.115, fray=0.085),
                                lambda c, n: 0.0040, m_wrap, 0.0018, min_arm=0.35))
        for tag, lo, hi in (("a", 0.05, 0.22), ("b", 0.26, 0.41)):
            made.append(copy_region("wren.sleeve_strap_%s_%s" % (tag, side), arm_keep(lo, hi, 0.115),
                                    lambda c, n: 0.0090, m_dark, 0.0024, min_arm=0.45))
        made.append(copy_region("wren.bracer_" + side, arm_keep(0.48, 0.90, 0.10),
                                lambda c, n: 0.0080, m_leather, 0.0026, min_arm=0.5))
        for tag, lo, hi in (("top", 0.47, 0.56), ("low", 0.82, 0.90)):
            made.append(copy_region("wren.bracer_%s_%s" % (tag, side), arm_keep(lo, hi, 0.10),
                                    lambda c, n: 0.0110, m_leather_flat, 0.0022, min_arm=0.5))

    # =====================================================================
    # 8. Layered shoulder guard on her left shoulder: leather top cap, two
    #    overlapping lames, steel rims along both lames, steel studs.
    # =====================================================================
    # Only the deltoid cap around the shoulder joint counts; a wider window picks
    # up chest and neck vertices and blows the guard up off the shoulder.
    near_sh = [(p - sh).length for p in pos.values()
               if 0.0 < (p - sh).length < 0.082 and p.z > sh.z - 0.045 and p.x > sh.x - 0.035
               and abs(p.y - sh.y) < 0.065]
    R = min(0.070, (max(near_sh) if near_sh else 0.056) + 0.003)
    sh_c = Vector((sh.x + 0.003, sh.y + 0.002, sh.z + 0.004))
    p_axis = Vector((0.52, 0.0, 0.85)).normalized()
    p_outer = Vector((0.85, 0.0, -0.52)).normalized()
    e2 = p_axis.cross(p_outer).normalized()

    def cap_w(p: Vector) -> dict:
        ln = (p - sh_c).length
        inward = p + (sh_c - p).normalized() * min(0.060, ln * 0.55)
        return near_w(inward)

    v1, f1, uv1 = _dome_patch(sh_c, p_axis, p_outer, R, 0.0, 0.56, n_lon=26, n_lat=5,
                              lon0=-1.9, lon1=1.9, closed=False, planar_uv=True, planar_scale=1.03 * R)
    made.append(_make_skinned(basemesh, rig, "wren.shoulder_cap", v1, f1, m_leather, cap_w, 0.0030,
                              smooth=True, uvs=uv1))
    for k, (ph0, ph1, dr, lon) in enumerate(((0.52, 0.82, 0.005, 1.72), (0.78, 1.06, 0.009, 1.48))):
        rk = R + dr
        vl, fl, _ = _dome_patch(sh_c, p_axis, p_outer, rk, ph0, ph1, n_lon=25, n_lat=4,
                                lon0=-lon, lon1=lon, closed=False)
        made.append(_make_skinned(basemesh, rig, "wren.shoulder_lame%d" % k, vl, fl, m_leather_flat, cap_w, 0.0024))
        rim = [sh_c + (p_axis * math.cos(ph1) + (p_outer * math.cos(th) + e2 * math.sin(th)) * math.sin(ph1)) * (rk + 0.002)
               for th in [-lon + 2.0 * lon * q / 22 for q in range(23)]]
        steel_parts.append(_poly_tube(rim, 0.0028, 6))
    for k in range(5):
        th = -1.4 + 2.8 * k / 4.0
        ph = 0.42
        dirv = p_axis * math.cos(ph) + (p_outer * math.cos(th) + e2 * math.sin(th)) * math.sin(ph)
        steel_parts.append(_icosphere(sh_c + dirv * (R + 0.003), 0.0042, 1))

    # =====================================================================
    # 9. Dusk wool hood-mantle draped round the neck and shoulders: higher at
    #    the front, long pointed drape down the back, rolled rim and clasp.
    # =====================================================================
    z_hood_top = neck.z - 0.004

    def hood_bot(th: float) -> float:
        return 1.410 - 0.175 * max(0.0, math.sin(th)) ** 2.4 + 0.006 * math.sin(3.0 * th + 0.8)

    def hood_top(th: float) -> float:
        return z_hood_top - 0.048 * max(0.0, -math.sin(th)) * (1.0 - _ss(0.0, 0.42, abs(math.cos(th))))

    made.append(shell(
        "wren.hood", 44, 9, hood_bot, hood_top,
        lambda th, t: 0.0055 + 0.008 * (1.0 - t) ** 1.3 + 0.007 * max(0.0, math.sin(th)) * (1.0 - t) ** 2,
        m_hood, near_w, 0.0022, u_tiles=2.0, slab=0.030,
        swirl_fn=lambda th, t: (0.002 + 0.007 * (1.0 - t)) * (1.0 - t) * math.sin(6.0 * th + 1.5 * t + 0.5),
    ))
    rim_pts = []
    n_rim = 44
    for j in range(n_rim):
        th = TAU * j / n_rim
        zt = hood_top(th)
        o = _body_outline(pos, armw, 44, zt, 0.035)
        rad = (o[0][j] if o is not None else 0.14) + 0.0052 + 0.0018
        cy_j = o[1] if o is not None else 0.0
        rim_pts.append(Vector((rad * math.cos(th), cy_j + rad * math.sin(th), zt + 0.002)))
    vs, fs = _poly_tube(rim_pts, 0.0032, 6, closed=True)
    made.append(_make_skinned(basemesh, rig, "wren.hood_rim", vs, fs, m_hood, near_w, 0.0))
    clasp = rim_pts[33]   # front centre (index 33 of 44 = 270 degrees)
    brass_parts.append(_icosphere(clasp + Vector((0.0, -0.004, -0.005)), 0.0062, 1))

    # ---- small metal parts ----------------------------------------------------
    vs, fs = _merge(brass_parts)
    made.append(_make_skinned(basemesh, rig, "wren.brass_trim", vs, fs, m_brass, near_w, 0.0))
    vs, fs = _merge(steel_parts)
    made.append(_make_skinned(basemesh, rig, "wren.steel_trim", vs, fs, m_steel, near_w, 0.0))

    # Hide the body inside the boots (they are closed). Done last, after every
    # body-face copy above, because deleting faces renumbers the body vertices.
    mw = basemesh.matrix_world.copy()
    bm = bmesh.new()
    bm.from_mesh(basemesh.data)
    bm.faces.ensure_lookup_table()
    kill = []
    for f in bm.faces:
        c = Vector((0.0, 0.0, 0.0))
        for v in f.verts:
            c += mw @ v.co
        if c.z / len(f.verts) < BOOT_TOP - 0.035:
            kill.append(f)
    if kill:
        bmesh.ops.delete(bm, geom=kill, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(basemesh.data)
    bm.free()
    basemesh.data.update()
    print("[outfit] body under rogue boots removed: %d faces" % len(kill), flush=True)
    return made


def build_character(name: str, spec: dict, out: Path) -> Path:
    _clear_scene()

    macro = TargetService.get_default_macro_info_dict()
    macro.update(spec["macro"])
    basemesh = HumanService.create_human(
        scale=0.1,
        feet_on_ground=True,
        mask_helpers=True,
        # MPFB2 fits the rig to joint helper cubes, so detailed helpers and extra
        # vertex groups must stay on while the rig is added. The helper geometry is
        # masked and removed later by _bake_shape_keys_and_masks().
        detailed_helpers=True,
        extra_vertex_groups=True,
        macro_detail_dict=macro,
    )
    targets = spec.get("targets", [])
    if targets:
        _apply_targets(basemesh, targets)

    rig = HumanService.add_builtin_rig(basemesh, spec["rig"])
    if rig is None:
        raise RuntimeError(f"MPFB2 rig '{spec['rig']}' not found")
    rig.name = f"{name}.rig"

    skin_subdir, skin_folder, skin_ext = spec["skin"]
    HumanService.set_character_skin(
        _asset(skin_subdir, skin_folder, skin_ext),
        basemesh,
        skin_type="GAMEENGINE",
        material_instances=False,
    )

    for asset_type, subdir, folder, material_type in spec["parts"]:
        if spec.get("outfit") == "rogue" and folder == "rehmanpolanski_viking_boots":
            continue      # the rogue outfit builds its own slim tall boots from the body legs
        HumanService.add_mhclo_asset(
            _asset(subdir, folder, "mhclo"),
            basemesh,
            asset_type=asset_type,
            subdiv_levels=0,
            material_type=material_type,
            set_up_rigging=True,
            interpolate_weights=True,
            import_subrig=False,
            import_weights=True,
        )

    # Keep names tidy for Godot: Human -> wren, Human.braid01 -> wren.braid01 ...
    basemesh.name = name
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and obj.name.startswith("Human."):
            obj.name = name + "." + obj.name.split(".", 1)[1]
        elif obj.type == "MESH" and obj.name == "Human":
            obj.name = name

    _bake_shape_keys_and_masks(basemesh)
    # Extra deform bones (spine_04, shoulder blades, twist, eyes) before any garment
    # copies body weights.
    _extend_rig(basemesh, rig)
    # Boots: lift the asset so the soles sit on the ground plane (z = 0).
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH" and "boots" in obj.name.lower():
            zmin = min((obj.matrix_world @ v.co).z for v in obj.data.vertices)
            if abs(zmin) > 0.002:
                shift = obj.matrix_world.inverted().to_3x3() @ Vector((0.0, 0.0, -zmin))
                for v in obj.data.vertices:
                    v.co = v.co + shift
                print(f"[characters] boots lifted by {-zmin:.3f} m", flush=True)
    if spec.get("outfit"):
        # Hide the body inside the boots: delete skin faces below the boot top
        # (the boots are closed shoes, so those faces could never be seen and
        # bare toes would otherwise peek out under the soles).
        boot_top_z = None
        for obj in bpy.context.scene.objects:
            if obj.type == "MESH" and "boots" in obj.name.lower():
                boot_top_z = max((obj.matrix_world @ v.co).z for v in obj.data.vertices)
        if boot_top_z is not None:
            mw = basemesh.matrix_world.copy()
            bm = bmesh.new()
            bm.from_mesh(basemesh.data)
            bm.faces.ensure_lookup_table()
            kill = []
            for f in bm.faces:
                c = Vector((0.0, 0.0, 0.0))
                for v in f.verts:
                    c += mw @ v.co
                if c.z / len(f.verts) < boot_top_z - 0.020:
                    kill.append(f)
            if kill:
                bmesh.ops.delete(bm, geom=kill, context="FACES")
            loose = [v for v in bm.verts if not v.link_faces]
            if loose:
                bmesh.ops.delete(bm, geom=loose, context="VERTS")
            bm.to_mesh(basemesh.data)
            bm.free()
            basemesh.data.update()
            print(f"[characters] body under boots removed: {len(kill)} faces (boot top z={boot_top_z:.3f})", flush=True)
        if spec.get("outfit") == "armor":
            _build_armor(basemesh, rig)
            _build_jewelry(basemesh, rig, _wren_material("wren_gold", "#d2a54c", 0.32, 0.85),
                           _wren_material("wren_gem", "#1f8a55", 0.18, 0.25), with_pendant=False)
        elif spec.get("outfit") == "rogue":
            _build_outfit_rogue(basemesh, rig)
            _build_eyelids(basemesh, rig)
            _build_jewelry(basemesh, rig, _wren_material("wren_gold", "#c29a54", 0.40, 0.70),
                           _wren_material("wren_gem", "#2f6a4c", 0.25, 0.15), with_pendant=False)
        else:
            _build_outfit(basemesh, rig)
        _build_hair_cards(basemesh, rig)
    shrunk = _limit_textures(MAX_TEXTURE)

    # MPFB keeps joint-helper objects in the scene (no rig binding): leave them out.
    for o in [o for o in bpy.context.scene.objects
              if o.type == "MESH" and not any(m.type == "ARMATURE" for m in o.modifiers)]:
        bpy.data.objects.remove(o, do_unlink=True)
    meshes = sorted((o for o in bpy.context.scene.objects if o.type == "MESH"), key=lambda o: o.name)
    polys = sum(len(o.data.polygons) for o in meshes)
    z_min = min(_mesh_bounds(o)[2] for o in meshes)
    z_max = max(_mesh_bounds(o)[3] for o in meshes)
    x_min = min(_mesh_bounds(o)[0] for o in meshes)
    x_max = max(_mesh_bounds(o)[1] for o in meshes)

    path = out / f"{name}.glb"
    _export_glb(rig, meshes, path)
    print(
        f"[characters] {name}: bones={len(rig.data.bones)} meshes={len(meshes)} polys={polys} "
        f"x={x_min:.2f}..{x_max:.2f} z={z_min:.3f}..{z_max:.3f} textures_shrunk={len(shrunk)} "
        f"size={path.stat().st_size / 1e6:.1f}MB -> {path.name}",
        flush=True,
    )
    for obj in meshes:
        print(f"  {obj.name:<28} polys={len(obj.data.polygons):>5} mats={[s.material.name for s in obj.material_slots if s.material]}", flush=True)
    if name == "wren":
        _bake_motion(_rig_rest_info(rig), out / MOTION_FILE)
    return path


def main() -> int:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    parser.add_argument("--only", default="", help="build just this character (name from CHARACTERS)")
    args = parser.parse_args(argv)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    names = [args.only] if args.only else list(CHARACTERS)
    for name in names:
        if name not in CHARACTERS:
            print(f"x unknown character '{name}' (known: {', '.join(CHARACTERS)})", file=sys.stderr)
            return 1
        started = time.time()
        try:
            build_character(name, CHARACTERS[name], out)
        except Exception:  # noqa: BLE001
            print(f"x character '{name}' failed", file=sys.stderr)
            traceback.print_exc()
            return 1
        print(f"[characters] {name} done in {time.time() - started:.1f}s", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
