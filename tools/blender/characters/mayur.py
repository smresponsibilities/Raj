"""Mayur — stylized peacock-humanoid (1.95 m) with crested avian head and articulated eye-spotted tail fan."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "mayur",
    "name": "Mayur",
    "archetype": "biped",
    "style": "peacock_plumage",
    "height": 1.95,
    "seed": 707,
    "emission_strength": 2.8,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": ["fan", "tail"],
    "extras_clips": ["HypnoDance"],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.120, "hip_w": 0.068, "chest_w": 0.106, "waist_w": 0.086, "hip_body_w": 0.092,
        "chest_d": 0.084, "waist_d": 0.066, "hip_d": 0.074, "arm_r": 0.039, "forearm_r": 0.035,
        "thigh_r": 0.058, "shin_r": 0.046, "neck_r": 0.035, "head_w": 0.051, "head_d": 0.055, "head_h": 0.069,
        "arm_out": 0.32, "upper_arm_len": 0.158, "forearm_len": 0.148, "hand_len": 0.082,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "feather_turq": {"color": "#0c98a6", "accent": "#45ece2", "pattern": "feather", "roughness": 0.34, "metallic": 0.30},
        "feather_emerald": {"color": "#08785d", "accent": "#28d8a6", "pattern": "feather", "roughness": 0.32, "metallic": 0.38},
        "feather_gold": {"color": "#d2a23a", "accent": "#ffef9f", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.90},
        "peacock_eye": {"color": "#0d2a6e", "accent": "#18d6c8", "pattern": "eye_spot", "emission": "#1be2c8", "roughness": 0.22, "metallic": 0.35},
        "trim": {"color": "#d7a63d", "accent": "#fff2b0", "pattern": "ornate_metal", "roughness": 0.25, "metallic": 0.90},
        "skin": {"color": "#8b5a3c", "accent": "#ca9168", "pattern": "skin", "roughness": 0.55},
        "face": {"color": "#d9c89c", "accent": "#138a95", "pattern": "feather", "roughness": 0.44, "metallic": 0.08},
        "beak": {"color": "#e0ad3e", "accent": "#7a4d14", "pattern": "claws", "roughness": 0.28, "metallic": 0.62},
        "eye": {"color": "#f2ead0", "accent": "#1c6a8e", "pattern": "eye", "roughness": 0.16},
        "pants": {"color": "#0f3240", "accent": "#1c6f7a", "pattern": "cloth", "roughness": 0.52},
        "boots": {"color": "#143f4d", "accent": "#d8a63f", "pattern": "leather", "roughness": 0.34, "metallic": 0.38},
        "sole": {"color": "#0e1a1e", "accent": "#24343a", "pattern": "generic", "roughness": 0.80},
        "belt": {"color": "#0d3b45", "accent": "#d9a73f", "pattern": "leather", "roughness": 0.42, "metallic": 0.25},
        "socket": {"color": "#0b2d33", "accent": "#14505a", "pattern": "generic", "roughness": 0.55},
    },
    "look": {
        "head_type": "peacock", "head_feather": "feather_turq", "face": "face", "beak": "beak", "eye": "eye",
        "trim": "trim", "peacock_eye": "peacock_eye", "feather_gold": "feather_gold",
        "skin": "skin", "feather": "feather_turq", "feather_alt": "feather_emerald", "feather_sheen": "feather_emerald",
        "upper": "feather_turq", "pelvis": "pants", "pants": "pants", "thigh": "pants", "shin": "skin",
        "upper_arm": "skin", "forearm": "skin", "hand": "skin", "glove": "skin", "hand_style": "skin",
        "sleeve_style": "none", "bracer": "feather_emerald", "bracer_style": "armored",
        "armor": "feather_gold", "pauldron_style": "feather", "pauldron": "feather_turq", "pauldron_scale": 1.0,
        "spike": "feather_gold", "collar_style": "none",
        "belt": "belt", "buckle": "trim", "emblem": "peacock_eye", "gem": "peacock_eye", "pouch": "belt",
        "buckle_scale": 1.20,
        "skirt_style": "feather_skirt", "skirt": "feather_turq", "skirt_alt": "feather_emerald",
        "thigh_armor": "none", "leg_armor": "greave", "knee_guard": "feather_gold", "knee_guard_style": "plate",
        "knee_spike": False, "foot_type": "boot", "boots": "boots", "sole": "sole",
        "tail_body": "feather_turq", "tail_tuft": "feather_gold", "tail_style": "tuft",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
