"""Build every generated asset for the Godot project.

  tools/venv/Scripts/python.exe pipeline/build_assets.py [--out DIR]
      [--skip-terrain] [--skip-sculta] [--skip-props] [--skip-characters]

Steps:
  1. terrain        plain Python + numpy -> terrain.glb, terrain.json
  2. sculta         Node + sculta-3d      -> shrine_plinth.glb, lute.glb
  3. props          headless Blender      -> buildings, props, trees .glb
  4. characters     headless Blender + MPFB2 -> rigged, dressed, textured characters .glb
  5. summary        triangle counts and material slots for every .glb

Normally run it through `bun run assets`, which also runs the Godot import step.
Exit code 0 only if every generator succeeded and every output is a valid GLB.
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent
ROOT = PIPELINE.parent
sys.path.insert(0, str(PIPELINE))

from generators import terrain  # noqa: E402
from glb import stats  # noqa: E402

def _project_dir() -> Path:
    """Twisted Tempo project folder (override with TWISTED_TEMPO_HOME)."""
    override = os.environ.get("TWISTED_TEMPO_HOME")
    if override:
        return Path(override)
    return Path.home() / "Documents" / "twisted-temp"


DEFAULT_OUT = _project_dir() / "assets" / "models"
BLENDER = ROOT / "tools" / "blender" / "blender.exe"
BLENDER_SCRIPT = PIPELINE / "generators" / "blender_props.py"
CHARACTERS_SCRIPT = PIPELINE / "generators" / "blender_characters.py"
SCULTA_SCRIPT = PIPELINE / "generators" / "sculta_export.mjs"


def _node() -> str | None:
    # Bun is the project's runner (it resolves sculta-3d without a local node_modules folder).
    return shutil.which("bun") or shutil.which("node")


def main() -> int:
    parser = argparse.ArgumentParser(description="Rebuild the generated Godot assets.")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="output folder (default: Twisted Tempo assets/models)")
    parser.add_argument("--skip-props", action="store_true", help="skip the Blender step")
    parser.add_argument("--skip-terrain", action="store_true", help="skip the terrain step")
    parser.add_argument("--skip-sculta", action="store_true", help="skip the Sculta export step")
    parser.add_argument("--skip-characters", action="store_true", help="skip the MPFB2 character step")
    args = parser.parse_args()
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)

    if not args.skip_terrain:
        print("> terrain (python + numpy)", flush=True)
        for path in terrain.build(out):
            print(f"  wrote {path.name} ({path.stat().st_size / 1024:.0f} KB)", flush=True)

    if not args.skip_sculta:
        node = _node()
        if node is None:
            print("x Node/Bun not found; needed for pipeline/generators/sculta_export.mjs", file=sys.stderr)
            return 1
        print("> sculta (node + sculta-3d)", flush=True)
        result = subprocess.run([node, str(SCULTA_SCRIPT), "--out", str(out)], cwd=str(ROOT))
        if result.returncode != 0:
            print(f"x Sculta export exited with code {result.returncode}", file=sys.stderr)
            return result.returncode

    if not args.skip_props:
        if not BLENDER.exists():
            print(f"x Blender not found at {BLENDER}. Run `bun run tools:check` first.", file=sys.stderr)
            return 1
        print("> props (headless Blender)", flush=True)
        result = subprocess.run(
            [
                str(BLENDER),
                "--background",
                "--factory-startup",
                "--python-exit-code",
                "1",
                "--python",
                str(BLENDER_SCRIPT),
                "--",
                "--out",
                str(out),
            ],
            cwd=str(ROOT),
        )
        if result.returncode != 0:
            print(f"x Blender exited with code {result.returncode}", file=sys.stderr)
            return result.returncode

    if not args.skip_characters:
        if not BLENDER.exists():
            print(f"x Blender not found at {BLENDER}. Run `bun run tools:check` first.", file=sys.stderr)
            return 1
        print("> characters (headless Blender + MPFB2)", flush=True)
        from generators import character_assets

        character_assets.prepare()  # recolored skin, hair, brows and eyes (PIL, local)
        # No --factory-startup here: the MPFB extension lives in the portable Blender's user prefs.
        result = subprocess.run(
            [
                str(BLENDER),
                "--background",
                "--python-exit-code",
                "1",
                "--python",
                str(CHARACTERS_SCRIPT),
                "--",
                "--out",
                str(out),
            ],
            cwd=str(ROOT),
        )
        if result.returncode != 0:
            print(f"x character build exited with code {result.returncode}", file=sys.stderr)
            return result.returncode

    print("> summary", flush=True)
    failed = False
    for path in sorted(out.glob("*.glb")):
        try:
            tris, materials = stats(path)
            print(f"  {path.name:<20} {tris:>5} tris  slots: {', '.join(materials)}", flush=True)
        except Exception as err:  # noqa: BLE001
            failed = True
            print(f"  x {path.name}: {err}", file=sys.stderr)
    if not any(out.glob("*.glb")):
        failed = True
        print("  x no .glb files were produced", file=sys.stderr)
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
