"""Bhasma — fiery magma humanoid (1.90 m) with cracked obsidian plates and a flame-crown headcrest."""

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
    "height": 1.90,
    "seed": 303,
    "emission_strength": 5.0,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.126, "hip_w": 0.070, "chest_w": 0.110, "waist_w": 0.088, "hip_body_w": 0.094,
        "chest_d": 0.086, "waist_d": 0.068, "hip_d": 0.076, "arm_r": 0.041, "forearm_r": 0.037,
        "thigh_r": 0.058, "shin_r": 0.046, "neck_r": 0.036, "head_w": 0.052, "head_d": 0.057, "head_h": 0.071,
        "arm_out": 0.34, "upper_arm_len": 0.160, "forearm_len": 0.150, "hand_len": 0.084,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "magma_rock": {"color": "#2b2124", "accent": "#64463a", "pattern": "rock", "emission": "#ff6a12", "roughness": 0.66, "metallic": 0.08},
        "obsidian": {"color": "#17151b", "accent": "#47424f", "pattern": "obsidian", "roughness": 0.22, "metallic": 0.28},
        "magma_glow": {"color": "#ff7a1a", "accent": "#ffe27a", "pattern": "magma", "emission": "#ff8a22", "roughness": 0.30, "metallic": 0.05},
        "flame": {"color": "#ff9a2e", "accent": "#fff0a0", "pattern": "flame", "emission": "#ffb23a", "roughness": 0.35},
        "ash": {"color": "#4a4447", "accent": "#7c7578", "pattern": "rock", "roughness": 0.84},
        "trim": {"color": "#7a4326", "accent": "#dc9a52", "pattern": "metal", "roughness": 0.36, "metallic": 0.72},
        "eye": {"color": "#ffd04a", "accent": "#fff6c5", "pattern": "eye", "emission": "#ff9a1a", "roughness": 0.12},
        "socket": {"color": "#120d10", "accent": "#2e2428", "pattern": "obsidian", "roughness": 0.40, "metallic": 0.15},
        "sole": {"color": "#141114", "accent": "#322b2c", "pattern": "rock", "roughness": 0.85},
        "magma_claw": {"color": "#1a1518", "accent": "#ff8a2e", "pattern": "claws", "roughness": 0.24, "metallic": 0.32},
    },
    "look": {
        "head_type": "magma",
        "skin": "obsidian", "obsidian": "obsidian", "flame": "flame", "flame_alt": "magma_glow",
        "trim": "trim", "socket": "socket", "eye": "eye", "spike": "obsidian",
        "upper": "magma_rock", "pelvis": "obsidian", "pants": "obsidian", "thigh": "magma_rock", "shin": "magma_rock",
        "upper_arm": "magma_rock", "forearm": "magma_rock", "hand": "magma_rock", "glove": "magma_rock",
        "hand_style": "clawed", "hand_scale": 1.10, "claw": "magma_claw",
        "sleeve_style": "none", "bracer": "obsidian", "bracer_style": "armored",
        "armor": "obsidian", "pauldron_style": "rock", "pauldron": "obsidian", "pauldron_scale": 1.0,
        "collar_style": "none",
        "belt": "obsidian", "buckle": "trim", "emblem": "magma_glow", "gem": "magma_glow", "pouch": "magma_rock",
        "buckle_scale": 1.15,
        "skirt_style": "armor_tassets", "skirt": "obsidian", "skirt_alt": "magma_rock", "tasset": "obsidian",
        "thigh_armor": "plate", "leg_armor": "armored", "knee_guard": "obsidian", "knee_guard_style": "plate",
        "knee_spike": False, "foot_type": "boot", "boots": "obsidian", "sole": "sole",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
