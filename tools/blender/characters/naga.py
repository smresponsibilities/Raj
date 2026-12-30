"""Naga — giant hooded cobra (3.20 m spine chain, 16 spine bones + flared hood rig)."""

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
    "emission_strength": 2.8,
    "tris_min": 8500,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": ["Slither", "CoilCrush"],
    "weapon": "none",
    "body": {},
    "zones": {
        "scales": {"color": "#0b6a4a", "accent": "#38d99c", "pattern": "scales", "roughness": 0.27, "metallic": 0.42},
        "scales_alt": {"color": "#07382e", "accent": "#14966b", "pattern": "scales", "roughness": 0.25, "metallic": 0.50},
        "belly": {"color": "#d2a03c", "accent": "#ffe8a6", "pattern": "scales", "roughness": 0.34, "metallic": 0.55},
        "hood": {"color": "#0a513d", "accent": "#c99a3a", "pattern": "scales", "roughness": 0.28, "metallic": 0.38},
        "hood_trim": {"color": "#0f6a4e", "accent": "#f0c451", "pattern": "scales", "roughness": 0.25, "metallic": 0.62},
        "hood_eye": {"color": "#0b3a3c", "accent": "#1fd6a4", "pattern": "eye_spot", "emission": "#1be6b4", "roughness": 0.24, "metallic": 0.35},
        "armor": {"color": "#d2a03a", "accent": "#fff0b0", "pattern": "ornate_metal", "roughness": 0.25, "metallic": 0.90},
        "trim": {"color": "#c19035", "accent": "#ffe9a8", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.88},
        "eye": {"color": "#ffcf3a", "accent": "#ff7a1a", "pattern": "eye", "emission": "#ffb21a", "roughness": 0.12},
        "fang": {"color": "#f4ecd6", "accent": "#c8b288", "pattern": "teeth", "roughness": 0.28},
        "tongue": {"color": "#3a1024", "accent": "#d6305a", "pattern": "skin", "roughness": 0.34},
        "socket": {"color": "#0b1a16", "accent": "#16342a", "pattern": "generic", "roughness": 0.55},
        "emblem": {"color": "#45ffd0", "accent": "#fff4b0", "pattern": "emissive", "emission": "#3affd0", "roughness": 0.22, "metallic": 0.30},
    },
    "look": {
        "scales": "scales", "scales_alt": "scales_alt", "belly": "belly", "hood": "hood", "hood_trim": "hood_trim",
        "hood_eye": "hood_eye", "armor": "armor", "trim": "trim", "eye": "eye", "fang": "fang", "tongue": "tongue",
        "socket": "socket", "emblem": "emblem",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
