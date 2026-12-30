"""Kaka — 2.35 m crow warrior with reflective sunglasses, feathered wings and talon boots."""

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
    "height": 2.35,
    "seed": 404,
    "emission_strength": 2.6,
    "tris_min": 9500,
    "tris_max": 15500,
    "extras": ["wing", "tail"],
    "extras_clips": ["Fly", "DiveBomb"],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.166, "hip_w": 0.084, "chest_w": 0.146, "waist_w": 0.112, "hip_body_w": 0.112,
        "chest_d": 0.112, "waist_d": 0.086, "hip_d": 0.096, "arm_r": 0.066, "forearm_r": 0.058,
        "thigh_r": 0.072, "shin_r": 0.056, "neck_r": 0.050, "head_w": 0.055, "head_d": 0.062, "head_h": 0.076,
        "arm_out": 0.40, "upper_arm_len": 0.170, "forearm_len": 0.158, "hand_len": 0.090,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "feather_black": {"color": "#0e0f15", "accent": "#2a2e3b", "pattern": "feather", "roughness": 0.42, "metallic": 0.10},
        "feather_sheen": {"color": "#171c2c", "accent": "#3a4d75", "pattern": "feather", "roughness": 0.26, "metallic": 0.28},
        "beak": {"color": "#2a2521", "accent": "#b59459", "pattern": "claws", "roughness": 0.30, "metallic": 0.25},
        "lens": {"color": "#05080e", "accent": "#7fd8ff", "pattern": "lens", "roughness": 0.18, "metallic": 0.42},
        "trim": {"color": "#d2a23a", "accent": "#fff0a8", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.90},
        "belt": {"color": "#241812", "accent": "#5e3c22", "pattern": "leather", "roughness": 0.50, "metallic": 0.10},
        "pants": {"color": "#1a1d2a", "accent": "#353b52", "pattern": "leather", "roughness": 0.58, "metallic": 0.05},
        "talon": {"color": "#25262d", "accent": "#b7965a", "pattern": "scales", "roughness": 0.36, "metallic": 0.22},
        "claw": {"color": "#36302a", "accent": "#e0bd72", "pattern": "claws", "roughness": 0.24, "metallic": 0.35},
    },
    "look": {
        "head_type": "crow",
        "skin": "feather_black", "feather": "feather_black", "feather_alt": "feather_sheen",
        "feather_sheen": "feather_sheen", "feather_shaft": "feather_sheen", "beak": "beak", "lens": "lens",
        "trim": "trim", "socket": "feather_black",
        "upper": "feather_black", "pelvis": "pants", "pants": "pants", "thigh": "pants", "shin": "talon",
        "upper_arm": "feather_black", "forearm": "feather_black", "hand": "feather_black", "glove": "feather_black",
        "hand_style": "clawed", "hand_scale": 1.10, "claw": "claw",
        "sleeve_style": "none", "bracer": "belt", "bracer_style": "armored",
        "pauldron_style": "feather", "pauldron": "feather_sheen", "pauldron_scale": 1.0,
        "collar_style": "none",
        "belt": "belt", "buckle": "trim", "emblem": "trim", "gem": "trim", "pouch": "belt", "buckle_scale": 1.15,
        "skirt_style": "loincloth", "skirt": "pants", "skirt_alt": "belt",
        "leg_armor": "none", "knee_guard_style": "none", "foot_type": "talon",
        "boots": "talon", "sole": "talon",
        "tail_body": "feather_black", "tail_tuft": "feather_sheen", "tail_style": "tuft",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
