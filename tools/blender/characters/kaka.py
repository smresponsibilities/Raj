"""Kaka — 2.15 m broad-shouldered crow warrior: slate feathers, layered wings, dark sunglasses, white dhoti, gold chain and talons."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "kaka",
    "name": "Kaka",
    "archetype": "biped",
    "style": "crow_warrior",
    "height": 2.15,
    "seed": 404,
    "emission_strength": 2.4,
    "tris_min": 9500,
    "tris_max": 15500,
    "extras": ["wing", "tail"],
    "extras_clips": ["Fly", "DiveBomb"],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.180, "hip_w": 0.088, "chest_w": 0.158, "waist_w": 0.120, "hip_body_w": 0.118,
        "chest_d": 0.118, "waist_d": 0.090, "hip_d": 0.100, "arm_r": 0.070, "forearm_r": 0.062,
        "thigh_r": 0.076, "shin_r": 0.058, "neck_r": 0.052, "head_w": 0.058, "head_d": 0.066, "head_h": 0.080,
        "arm_out": 0.42, "upper_arm_len": 0.174, "forearm_len": 0.162, "hand_len": 0.092,
        "thigh_len": 0.234, "shin_len": 0.218,
    },
    "zones": {
        "feather_black": {"color": "#1f2a3a", "accent": "#33465e", "pattern": "feather", "roughness": 0.44, "metallic": 0.10},
        "feather_sheen": {"color": "#33465e", "accent": "#6b7484", "pattern": "feather", "roughness": 0.28, "metallic": 0.26},
        "beak": {"color": "#101318", "accent": "#3c4048", "pattern": "claws", "roughness": 0.30, "metallic": 0.20},
        "lens": {"color": "#0b0d12", "accent": "#7fd8ff", "pattern": "lens", "roughness": 0.18, "metallic": 0.42},
        "trim": {"color": "#e7b546", "accent": "#fff2b6", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.90},
        "belt": {"color": "#241812", "accent": "#5e3c22", "pattern": "leather", "roughness": 0.50, "metallic": 0.10},
        "dhoti": {"color": "#e6e1d4", "accent": "#fffaf0", "pattern": "fabric", "roughness": 0.76},
        "pants": {"color": "#e6e1d4", "accent": "#fffaf0", "pattern": "fabric", "roughness": 0.76},
        "talon": {"color": "#3a3a3e", "accent": "#77777e", "pattern": "scales", "roughness": 0.36, "metallic": 0.18},
        "claw": {"color": "#3a3a3e", "accent": "#a8a49a", "pattern": "claws", "roughness": 0.24, "metallic": 0.30},
    },
    "look": {
        "head_type": "crow",
        "skin": "feather_black", "feather": "feather_black", "feather_alt": "feather_sheen",
        "feather_sheen": "feather_sheen", "feather_shaft": "feather_sheen", "beak": "beak", "lens": "lens",
        "trim": "trim", "socket": "feather_black",
        "upper": "feather_black", "pelvis": "dhoti", "pants": "dhoti", "thigh": "feather_black", "shin": "talon",
        "upper_arm": "feather_black", "forearm": "feather_black", "hand": "feather_black", "glove": "feather_black",
        "hand_style": "clawed", "hand_scale": 1.10, "claw": "claw",
        "sleeve_style": "none", "bracer": "trim", "bracer_style": "armored",
        "pauldron_style": "feather", "pauldron": "feather_sheen", "pauldron_scale": 1.0,
        "collar_style": "none",
        "belt": "belt", "buckle": "trim", "emblem": "trim", "gem": "trim", "pouch": "belt", "buckle_scale": 1.20,
        "skirt_style": "loincloth", "skirt": "dhoti", "skirt_alt": "trim",
        "leg_armor": "none", "knee_guard_style": "none", "foot_type": "talon",
        "boots": "talon", "sole": "talon",
        "tail_body": "feather_black", "tail_tuft": "feather_sheen", "tail_style": "tuft",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
