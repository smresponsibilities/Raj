"""Raj — agile Indian teenage hero (1.68 m) with spiky hair, saffron/navy tunic and the Mystical Belt."""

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
    "height": 1.68,
    "seed": 101,
    "emission_strength": 2.8,
    "tris_min": 9500,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.118, "hip_w": 0.066, "chest_w": 0.102, "waist_w": 0.080, "hip_body_w": 0.088,
        "chest_d": 0.082, "waist_d": 0.064, "hip_d": 0.072, "arm_r": 0.036, "forearm_r": 0.033,
        "thigh_r": 0.054, "shin_r": 0.042, "neck_r": 0.032, "head_w": 0.050, "head_d": 0.055, "head_h": 0.068,
        "arm_out": 0.31, "upper_arm_len": 0.158, "forearm_len": 0.146, "hand_len": 0.082,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "skin": {"color": "#9a5a36", "accent": "#c98a5d", "pattern": "skin", "roughness": 0.58},
        "hair": {"color": "#0b0a13", "accent": "#2a2440", "pattern": "generic", "roughness": 0.30, "metallic": 0.12},
        "tunic_saffron": {"color": "#f39a1a", "accent": "#ffc24a", "pattern": "fabric", "roughness": 0.72},
        "tunic_navy": {"color": "#121f4a", "accent": "#27437c", "pattern": "fabric", "roughness": 0.70},
        "trim": {"color": "#e2b03a", "accent": "#fff0a8", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.88},
        "emblem_glow": {"color": "#36f2ff", "accent": "#ffe27a", "pattern": "emissive", "emission": "#35e9ff", "roughness": 0.24, "metallic": 0.30},
        "gem": {"color": "#34f5ff", "accent": "#ffffff", "pattern": "magma", "emission": "#3afaff", "roughness": 0.14, "metallic": 0.20},
        "eye": {"color": "#f2e6d0", "accent": "#3a2215", "pattern": "eye", "roughness": 0.22},
        "socket": {"color": "#3c2417", "accent": "#24130c", "pattern": "skin", "roughness": 0.62},
        "lip": {"color": "#5b2e20", "accent": "#7e4530", "pattern": "skin", "roughness": 0.48},
        "belt": {"color": "#2b1a12", "accent": "#5b3922", "pattern": "leather", "roughness": 0.52, "metallic": 0.08},
        "pouch": {"color": "#3a2318", "accent": "#6a442a", "pattern": "leather", "roughness": 0.55},
        "sole": {"color": "#161620", "accent": "#30303c", "pattern": "generic", "roughness": 0.82},
        "pants": {"color": "#182033", "accent": "#2c3a58", "pattern": "fabric", "roughness": 0.74},
        "boots": {"color": "#22314f", "accent": "#d38b22", "pattern": "leather", "roughness": 0.46, "metallic": 0.15},
        "bracer": {"color": "#1b2a4d", "accent": "#e1a52f", "pattern": "leather", "roughness": 0.42, "metallic": 0.20},
    },
    "look": {
        "head_type": "human", "human_variant": "raj",
        "skin": "skin", "hair": "hair", "eye": "eye", "brow": "hair", "lip": "lip", "socket": "socket",
        "upper": "tunic_saffron", "tunic_alt": "tunic_navy", "pelvis": "pants", "pants": "pants",
        "thigh": "pants", "shin": "pants", "upper_arm": "skin", "forearm": "skin",
        "hand": "tunic_navy", "glove": "tunic_navy", "hand_style": "glove",
        "sleeve_style": "tunic", "sleeve": "tunic_saffron",
        "collar_style": "tunic", "collar": "tunic_saffron",
        "bracer_style": "wrap", "bracer": "bracer", "trim": "trim",
        "pauldron_style": "cloth", "pauldron": "tunic_navy", "pauldron_scale": 0.85,
        "belt": "belt", "buckle": "trim", "emblem": "emblem_glow", "gem": "gem", "pouch": "pouch",
        "buckle_scale": 1.45,
        "skirt_style": "tunic_tails", "skirt": "tunic_saffron", "skirt_alt": "tunic_navy",
        "leg_armor": "cloth", "knee_guard_style": "none", "knee_guard": "trim",
        "foot_type": "boot", "boots": "boots", "sole": "sole",
        "cape_style": "none", "tail_style": "tuft",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
