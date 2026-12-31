"""Raj — agile teenage hero (1.78 m): swept-up brown quiff, blue/white raglan tee, khaki cargos, blue sneakers and the round glowing Mystical Belt."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "raj",
    "name": "Raj",
    "archetype": "biped",
    "style": "raj_tunic",
    "height": 1.78,
    "seed": 101,
    "emission_strength": 2.8,
    "tris_min": 9500,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.122, "hip_w": 0.068, "chest_w": 0.106, "waist_w": 0.082, "hip_body_w": 0.090,
        "chest_d": 0.084, "waist_d": 0.066, "hip_d": 0.074, "arm_r": 0.037, "forearm_r": 0.034,
        "thigh_r": 0.056, "shin_r": 0.044, "neck_r": 0.033, "head_w": 0.052, "head_d": 0.057, "head_h": 0.071,
        "arm_out": 0.32, "upper_arm_len": 0.162, "forearm_len": 0.150, "hand_len": 0.084,
        "thigh_len": 0.236, "shin_len": 0.220,
    },
    "zones": {
        "skin": {"color": "#8b522e", "accent": "#c98a5d", "pattern": "skin", "roughness": 0.56},
        "hair": {"color": "#2a160c", "accent": "#6b3a1f", "pattern": "hair", "roughness": 0.34, "metallic": 0.10},
        "tee_blue": {"color": "#2450b8", "accent": "#3f72e6", "pattern": "fabric", "roughness": 0.72},
        "sleeve_white": {"color": "#edeff4", "accent": "#ffffff", "pattern": "fabric", "roughness": 0.74},
        "trim": {"color": "#f2c14a", "accent": "#fff0b0", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.86},
        "emblem_glow": {"color": "#ffd45c", "accent": "#fff4c2", "pattern": "emissive", "emission": "#ffb93a", "roughness": 0.24, "metallic": 0.30},
        "gem": {"color": "#ffd766", "accent": "#fff9d8", "pattern": "emissive", "emission": "#ffc24a", "roughness": 0.18, "metallic": 0.20},
        "eye": {"color": "#f5e9d6", "accent": "#3a2215", "pattern": "eye", "roughness": 0.22},
        "socket": {"color": "#5b3320", "accent": "#3a1f12", "pattern": "skin", "roughness": 0.62},
        "lip": {"color": "#6b3525", "accent": "#935038", "pattern": "skin", "roughness": 0.48},
        "belt": {"color": "#c79a3a", "accent": "#ffe08a", "pattern": "ornate_metal", "roughness": 0.34, "metallic": 0.72},
        "pouch": {"color": "#7a5a28", "accent": "#b58a3e", "pattern": "leather", "roughness": 0.55},
        "sole": {"color": "#f2f2f2", "accent": "#c9c9c9", "pattern": "generic", "roughness": 0.80},
        "pants_khaki": {"color": "#c6a46a", "accent": "#a17e4c", "pattern": "fabric", "roughness": 0.78},
        "shoes_blue": {"color": "#2b57c7", "accent": "#edeff4", "pattern": "leather", "roughness": 0.42, "metallic": 0.10},
    },
    "look": {
        "head_type": "human", "human_variant": "raj",
        "skin": "skin", "hair": "hair", "eye": "eye", "brow": "hair", "lip": "lip", "socket": "socket",
        "upper": "tee_blue", "tunic_alt": "tee_blue", "pelvis": "pants_khaki", "pants": "pants_khaki",
        "thigh": "pants_khaki", "shin": "pants_khaki", "upper_arm": "skin", "forearm": "skin",
        "hand": "skin", "glove": "skin", "hand_style": "skin",
        "sleeve_style": "short", "sleeve": "sleeve_white",
        "collar_style": "tunic", "collar": "sleeve_white",
        "bracer_style": "none", "bracer": "trim", "trim": "trim",
        "pauldron_style": "none", "pauldron": "tee_blue", "pauldron_scale": 0.80,
        "belt": "belt", "buckle": "trim", "emblem": "emblem_glow", "gem": "gem", "pouch": "pouch",
        "buckle_scale": 1.55,
        "skirt_style": "none", "skirt": "pants_khaki", "skirt_alt": "tee_blue",
        "leg_armor": "none", "knee_guard_style": "none", "knee_guard": "trim",
        "foot_type": "boot", "boots": "shoes_blue", "sole": "sole",
        "cape_style": "none", "tail_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
