"""Bhasma — 1.95 m fire elemental: obsidian charcoal body, sculpted flame crest, sand-gold trousers, black boots."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "bhasma",
    "name": "Bhasma",
    "archetype": "biped",
    "style": "bhasma_magma",
    "height": 1.95,
    "seed": 303,
    "emission_strength": 2.8,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.130, "hip_w": 0.072, "chest_w": 0.114, "waist_w": 0.090, "hip_body_w": 0.096,
        "chest_d": 0.088, "waist_d": 0.070, "hip_d": 0.078, "arm_r": 0.042, "forearm_r": 0.038,
        "thigh_r": 0.060, "shin_r": 0.047, "neck_r": 0.037, "head_w": 0.053, "head_d": 0.058, "head_h": 0.072,
        "arm_out": 0.35, "upper_arm_len": 0.164, "forearm_len": 0.154, "hand_len": 0.086,
        "thigh_len": 0.232, "shin_len": 0.218,
    },
    "zones": {
        "magma_rock": {"color": "#1c1618", "accent": "#3a2c2a", "pattern": "rock", "roughness": 0.62, "metallic": 0.08},
        "obsidian": {"color": "#1c1618", "accent": "#473b3c", "pattern": "obsidian", "roughness": 0.26, "metallic": 0.24},
        "magma_glow": {"color": "#ff7a1e", "accent": "#ffe36a", "pattern": "magma", "emission": "#ff8a22", "roughness": 0.30, "metallic": 0.05},
        "flame": {"color": "#ff9a2e", "accent": "#ffe36a", "pattern": "flame", "emission": "#ffb23a", "roughness": 0.35},
        "ash": {"color": "#4a4447", "accent": "#7c7578", "pattern": "rock", "roughness": 0.84},
        "trim": {"color": "#b58a3c", "accent": "#ffe29a", "pattern": "metal", "roughness": 0.34, "metallic": 0.72},
        "eye": {"color": "#fff07a", "accent": "#fffbe0", "pattern": "eye", "emission": "#ffb21a", "roughness": 0.12},
        "socket": {"color": "#120d10", "accent": "#2e2428", "pattern": "obsidian", "roughness": 0.40, "metallic": 0.15},
        "sole": {"color": "#121012", "accent": "#2c2728", "pattern": "rock", "roughness": 0.85},
        "magma_claw": {"color": "#1a1518", "accent": "#ff8a2e", "pattern": "claws", "roughness": 0.24, "metallic": 0.32},
        "pants_gold": {"color": "#c7a166", "accent": "#e6c98c", "pattern": "fabric", "roughness": 0.74},
        "boots_black": {"color": "#121012", "accent": "#2a2324", "pattern": "leather", "roughness": 0.44, "metallic": 0.12},
    },
    "look": {
        "head_type": "magma",
        "skin": "obsidian", "obsidian": "obsidian", "flame": "flame", "flame_alt": "magma_glow",
        "trim": "trim", "socket": "socket", "eye": "eye", "spike": "obsidian",
        "upper": "magma_rock", "pelvis": "pants_gold", "pants": "pants_gold", "thigh": "pants_gold", "shin": "pants_gold",
        "upper_arm": "magma_rock", "forearm": "magma_rock", "hand": "magma_rock", "glove": "magma_rock",
        "hand_style": "clawed", "hand_scale": 1.10, "claw": "magma_claw",
        "sleeve_style": "none", "bracer": "obsidian", "bracer_style": "armored",
        "armor": "obsidian", "pauldron_style": "rock", "pauldron": "obsidian", "pauldron_scale": 1.0,
        "collar_style": "none",
        "belt": "trim", "buckle": "trim", "emblem": "magma_glow", "gem": "magma_glow", "pouch": "magma_rock",
        "buckle_scale": 1.20,
        "skirt_style": "none", "skirt": "pants_gold", "skirt_alt": "obsidian", "tasset": "obsidian",
        "thigh_armor": "none", "leg_armor": "none", "knee_guard": "obsidian", "knee_guard_style": "none",
        "knee_spike": False, "foot_type": "boot", "boots": "boots_black", "sole": "sole",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
