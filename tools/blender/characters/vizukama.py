"""Vizukama — 2.60 m mutated apex predator boss blending beast armor and claws with a cyber-mystic harness."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "vizukama",
    "name": "Vizukama",
    "archetype": "biped",
    "style": "chimera_harness",
    "height": 2.60,
    "seed": 1212,
    "emission_strength": 4.8,
    "tris_min": 7800,
    "tris_max": 13800,
    "extras": ["tail", "arm2"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.194, "hip_w": 0.100, "chest_w": 0.168, "waist_w": 0.132, "hip_body_w": 0.126,
        "chest_d": 0.120, "waist_d": 0.096, "hip_d": 0.102, "arm_r": 0.078, "forearm_r": 0.068,
        "thigh_r": 0.086, "shin_r": 0.068, "neck_r": 0.058, "head_w": 0.060, "head_d": 0.072, "head_h": 0.076,
        "arm_out": 0.46, "upper_arm_len": 0.178, "forearm_len": 0.166, "hand_len": 0.098,
        "thigh_len": 0.226, "shin_len": 0.214,
    },
    "zones": {
        "hide": {"color": "#2f2530", "accent": "#62463a", "pattern": "rock", "roughness": 0.62, "metallic": 0.06},
        "armor": {"color": "#2a2328", "accent": "#73583f", "pattern": "rock", "roughness": 0.40, "metallic": 0.25},
        "harness": {"color": "#1b1e26", "accent": "#4a4f5e", "pattern": "leather", "roughness": 0.42, "metallic": 0.45},
        "harness_metal": {"color": "#565c6d", "accent": "#c4c9d8", "pattern": "metal", "roughness": 0.28, "metallic": 0.90},
        "trim": {"color": "#c69d52", "accent": "#fff0bb", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.85},
        "glow": {"color": "#5df2ff", "accent": "#bc9cff", "pattern": "rune", "emission": "#56e6ff", "roughness": 0.26, "metallic": 0.30},
        "eye": {"color": "#ffd24a", "accent": "#ff7a1a", "pattern": "eye", "emission": "#ffb21a", "roughness": 0.10},
        "tooth": {"color": "#e9ddc1", "accent": "#b8a47e", "pattern": "teeth", "roughness": 0.32},
        "horn": {"color": "#2a2522", "accent": "#8e775c", "pattern": "claws", "roughness": 0.28, "metallic": 0.28},
        "claw": {"color": "#221c1a", "accent": "#d8b886", "pattern": "claws", "roughness": 0.22, "metallic": 0.38},
        "socket": {"color": "#100d10", "accent": "#282024", "pattern": "generic", "roughness": 0.62},
        "sole": {"color": "#141216", "accent": "#2e282c", "pattern": "generic", "roughness": 0.85},
    },
    "look": {
        "head_type": "chimera",
        "skin": "hide", "upper": "hide", "pelvis": "hide", "pants": "hide",
        "thigh": "hide", "shin": "hide", "upper_arm": "hide", "forearm": "hide", "hand": "hide",
        "glove": "hide", "hand_style": "clawed", "hand_scale": 1.25, "claw": "claw",
        "sleeve_style": "none", "bracer": "harness_metal", "bracer_style": "armored",
        "armor": "armor", "trim": "trim", "emblem": "glow", "glow": "glow",
        "pauldron_style": "huge", "pauldron": "armor", "pauldron_scale": 0.76, "spike": "claw",
        "collar_style": "none",
        "belt": "harness", "buckle": "trim", "gem": "glow", "pouch": "harness", "buckle_scale": 1.15,
        "harness": "harness", "harness_metal": "harness_metal",
        "skirt_style": "fur_tassets", "skirt": "hide", "skirt_alt": "armor",
        "thigh_armor": "plate", "leg_armor": "armored", "knee_guard": "armor", "knee_guard_style": "plate",
        "knee_spike": False, "foot_type": "clawed", "boots": "hide", "sole": "sole",
        "tail_body": "hide", "tail_tuft": "claw", "tail_style": "blade", "arm2": "hide", "arm2_fore": "armor",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
