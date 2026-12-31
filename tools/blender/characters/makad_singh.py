"""Makad Singh — golden chitin spider-warrior with four red eyes, slate bracer plates and a dark red-marked abdomen."""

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
    "emission_strength": 2.6,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": ["Crawl", "WebShot"],
    "weapon": "none",
    "body": {},
    "zones": {
        "chitin": {"color": "#e2b53b", "accent": "#b8821e", "pattern": "obsidian", "roughness": 0.32, "metallic": 0.18},
        "armor": {"color": "#4b566d", "accent": "#8a96b0", "pattern": "metal", "roughness": 0.30, "metallic": 0.78},
        "neon": {"color": "#e63a2e", "accent": "#ffb0a0", "pattern": "emissive", "emission": "#e63a2e", "roughness": 0.22, "metallic": 0.25},
        "eye": {"color": "#e63a2e", "accent": "#ffd0c0", "pattern": "eye", "emission": "#ff3a2e", "roughness": 0.10},
        "mandible": {"color": "#262a35", "accent": "#4b566d", "pattern": "claws", "roughness": 0.28, "metallic": 0.45},
        "joint": {"color": "#4b566d", "accent": "#9aa6c0", "pattern": "metal", "roughness": 0.34, "metallic": 0.82},
        "belly": {"color": "#262a35", "accent": "#e2b53b", "pattern": "scales", "roughness": 0.44, "metallic": 0.30},
        "claw": {"color": "#1c1d24", "accent": "#e2b53b", "pattern": "claws", "roughness": 0.22, "metallic": 0.42},
    },
    "look": {
        "chitin": "chitin", "armor": "armor", "emblem": "neon", "neon": "neon", "eye": "eye",
        "mandible": "mandible", "joint": "joint", "belly": "belly", "claw": "claw",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
