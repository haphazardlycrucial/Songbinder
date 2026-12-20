"""Colour helpers for the asset pipeline.

Every colour is authored as an sRGB hex string and stored linear, because
glTF COLOR_0 and Godot shaders work in linear space. Jitter is applied to
the linear value so it reads as a small brightness change per face.
"""
from __future__ import annotations


def hex_to_linear(value: str) -> tuple[float, float, float]:
    """'#rrggbb' in sRGB -> (r, g, b) linear floats."""
    h = value.lstrip("#")
    r, g, b = (int(h[i : i + 2], 16) / 255.0 for i in (0, 2, 4))

    def to_linear(c: float) -> float:
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (to_linear(r), to_linear(g), to_linear(b))


def jitter_color(rgb: tuple[float, float, float], jitter: float, rng) -> tuple[float, float, float, float]:
    """Apply a uniform brightness jitter and return an RGBA tuple."""
    k = 1.0 + rng.uniform(-jitter, jitter)
    return (min(1.0, max(0.0, rgb[0] * k)), min(1.0, max(0.0, rgb[1] * k)), min(1.0, max(0.0, rgb[2] * k)), 1.0)
