"""Makad Singh — radioactive neon-yellow and black armored spider with 8 articulated legs."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "makad_singh",
    "name": "Makad Singh",
    "archetype": "spider",
    "style": "spider",
    "height": 1.40,
    "rig_height": 1.40,
    "seed": 505,
    "emission_strength": 5.5,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": ["Crawl", "WebShot"],
    "weapon": "none",
    "body": {},
    "zones": {
        "chitin": {"color": "#0b0c12", "accent": "#2b2e3d", "pattern": "obsidian", "roughness": 0.24, "metallic": 0.38},
        "armor": {"color": "#20232e", "accent": "#5e6479", "pattern": "metal", "roughness": 0.30, "metallic": 0.78},
        "neon": {"color": "#f4f51a", "accent": "#ffffd0", "pattern": "emissive", "emission": "#f2ff16", "roughness": 0.22, "metallic": 0.25},
        "eye": {"color": "#ffd41a", "accent": "#1a1600", "pattern": "eye", "emission": "#ffcf18", "roughness": 0.10},
        "mandible": {"color": "#1e2029", "accent": "#4a4f61", "pattern": "claws", "roughness": 0.28, "metallic": 0.45},
        "joint": {"color": "#3a3d4c", "accent": "#8c92a4", "pattern": "metal", "roughness": 0.34, "metallic": 0.82},
        "belly": {"color": "#14151c", "accent": "#2e3140", "pattern": "scales", "roughness": 0.44, "metallic": 0.32},
        "claw": {"color": "#111116", "accent": "#eaea1c", "pattern": "claws", "roughness": 0.22, "metallic": 0.42},
    },
    "look": {
        "chitin": "chitin", "armor": "armor", "emblem": "neon", "neon": "neon", "eye": "eye",
        "mandible": "mandible", "joint": "joint", "belly": "belly", "claw": "claw",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
