"""Download the CC0 art kit sources from Poly Haven (no account, no API key).

  tools/venv/Scripts/python.exe pipeline/fetch_cc0.py [--force]

Writes into the Twisted Tempo Godot project folder
(C:/Users/hapha/Documents/twisted-temp, override with TWISTED_TEMPO_HOME):
  assets/sky/<id>_2k.hdr      one equirectangular sky
  assets/textures/<name>.jpg  1K diffuse maps, one per surface
  assets/CC0_SOURCES.md       source list and licence (CC0)

Poly Haven publishes every asset under CC0 1.0 (public domain). The script
only reads the public JSON file listing for each asset to find its download
URL, then saves the file. Generated Godot files are kept with the project, so
this script is only needed to restore or change the set.
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.request
from pathlib import Path

# Twisted Tempo project folder; TWISTED_TEMPO_HOME overrides the default.
PROJECT = Path(os.environ.get("TWISTED_TEMPO_HOME") or (Path.home() / "Documents" / "twisted-temp"))
SKY_DIR = PROJECT / "assets" / "sky"
TEX_DIR = PROJECT / "assets" / "textures"
CREDITS = PROJECT / "assets" / "CC0_SOURCES.md"

SKY_ID = "evening_road_01_puresky"
SKY_SIZE = "2k"

# output file stem -> Poly Haven texture id
TEXTURES = {
    "grass": "leafy_grass",
    "dirt": "brown_mud_02",
    "sand": "coast_sand_01",
    "rock": "aerial_rocks_02",
    "stone": "stone_wall_04",
    "thatch": "reed_roof_04",
    "plaster": "clay_plaster",
    "planks": "old_planks_02",
    "timber": "rough_wood",
    "bark": "pine_bark",
}

USER_AGENT = "songbinder-asset-pipeline/1.0"


def _get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as res:
        return res.read()


def _download(url: str, dest: Path, force: bool) -> int:
    if dest.exists() and not force:
        return dest.stat().st_size
    dest.parent.mkdir(parents=True, exist_ok=True)
    data = _get(url)
    dest.write_bytes(data)
    return len(data)


def _files(asset: str) -> dict:
    return json.loads(_get(f"https://api.polyhaven.com/files/{asset}"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Download the CC0 sky and textures from Poly Haven.")
    parser.add_argument("--force", action="store_true", help="download again even if the file exists")
    args = parser.parse_args()

    rows = []

    files = _files(SKY_ID)
    url = files["hdri"][SKY_SIZE]["hdr"]["url"]
    dest = SKY_DIR / f"{SKY_ID}_{SKY_SIZE}.hdr"
    size = _download(url, dest, args.force)
    rows.append((dest.relative_to(PROJECT), f"Poly Haven HDRI `{SKY_ID}` ({SKY_SIZE})", url, size))
    print(f"sky    {dest.name:<44} {size / 1e6:5.2f} MB")

    for name, asset in TEXTURES.items():
        files = _files(asset)
        entry = files.get("Diffuse") or files.get("diff") or files.get("Color")
        url = entry["1k"]["jpg"]["url"]
        dest = TEX_DIR / f"{name}.jpg"
        size = _download(url, dest, args.force)
        rows.append((dest.relative_to(PROJECT), f"Poly Haven texture `{asset}` (1K diffuse)", url, size))
        print(f"tex    {dest.name:<44} {size / 1e6:5.2f} MB")

    lines = [
        "# CC0 art sources",
        "",
        "All files in `assets/sky/` and `assets/textures/` of the Twisted Tempo Godot project",
        "(`C:/Users/hapha/Documents/twisted-temp`, override with `TWISTED_TEMPO_HOME`) come from",
        "[Poly Haven](https://polyhaven.com) and are released under",
        "[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain).",
        "No account and no API key is needed. Re-download from the repo with:",
        "",
        "```",
        "tools/venv/Scripts/python.exe pipeline/fetch_cc0.py",
        "```",
        "",
        "| File | Source | Download URL |",
        "| --- | --- | --- |",
    ]
    for rel, label, url, _size in rows:
        lines.append(f"| `{rel.as_posix()}` | {label} | {url} |")
    CREDITS.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"wrote {CREDITS}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
