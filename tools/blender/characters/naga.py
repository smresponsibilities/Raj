"""Naga — giant hooded cobra (3.20 m spine chain): emerald scales, cream belly plates, maroon hood lining and gold collar."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "naga",
    "name": "Naga",
    "archetype": "naga",
    "style": "naga",
    "height": 3.20,
    "raw_height": 2.05,
    "length": 3.20,
    "seed": 606,
    "emission_strength": 2.6,
    "tris_min": 8500,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": ["Slither", "CoilCrush"],
    "weapon": "none",
    "body": {},
    "zones": {
        "scales": {"color": "#3f8f34", "accent": "#7fce62", "pattern": "scales", "roughness": 0.30, "metallic": 0.28},
        "scales_alt": {"color": "#245c26", "accent": "#4f9f44", "pattern": "scales", "roughness": 0.28, "metallic": 0.34},
        "belly": {"color": "#c9d47c", "accent": "#edf0a8", "pattern": "scales", "roughness": 0.38, "metallic": 0.18},
        "hood": {"color": "#2f6e2c", "accent": "#5cad4c", "pattern": "scales", "roughness": 0.30, "metallic": 0.24},
        "hood_trim": {"color": "#8e1f3e", "accent": "#e9b44a", "pattern": "eye_spot", "roughness": 0.34, "metallic": 0.30},
        "hood_eye": {"color": "#8e1f3e", "accent": "#ffd870", "pattern": "eye_spot", "emission": "#ffb84a", "roughness": 0.24, "metallic": 0.25},
        "armor": {"color": "#e9b44a", "accent": "#fff0b0", "pattern": "ornate_metal", "roughness": 0.25, "metallic": 0.90},
        "trim": {"color": "#d9a53c", "accent": "#ffe9a8", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.88},
        "eye": {"color": "#ffe36a", "accent": "#ff9a1a", "pattern": "eye", "emission": "#ffc23a", "roughness": 0.12},
        "fang": {"color": "#f4ecd6", "accent": "#c8b288", "pattern": "teeth", "roughness": 0.28},
        "tongue": {"color": "#5a1024", "accent": "#d6305a", "pattern": "skin", "roughness": 0.34},
        "socket": {"color": "#0b1a16", "accent": "#16342a", "pattern": "generic", "roughness": 0.55},
        "emblem": {"color": "#ffd870", "accent": "#fff4c0", "pattern": "emissive", "emission": "#ffc24a", "roughness": 0.22, "metallic": 0.30},
    },
    "look": {
        "scales": "scales", "scales_alt": "scales_alt", "belly": "belly", "hood": "hood", "hood_trim": "hood_trim",
        "hood_eye": "hood_eye", "armor": "armor", "trim": "trim", "eye": "eye", "fang": "fang", "tongue": "tongue",
        "socket": "socket", "emblem": "emblem",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
