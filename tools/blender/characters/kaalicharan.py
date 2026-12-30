"""Kaalicharan — 2.50 m shadow-sorcerer titan with tattered cloak, bone-gold crown and glowing violet hands."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "kaalicharan",
    "name": "Kaalicharan",
    "archetype": "biped",
    "style": "lich_robed",
    "height": 2.50,
    "seed": 1111,
    "emission_strength": 2.8,
    "tris_min": 7500,
    "tris_max": 13800,
    "extras": ["cape"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.122, "hip_w": 0.070, "chest_w": 0.102, "waist_w": 0.084, "hip_body_w": 0.090,
        "chest_d": 0.086, "waist_d": 0.066, "hip_d": 0.074, "arm_r": 0.036, "forearm_r": 0.032,
        "thigh_r": 0.054, "shin_r": 0.042, "neck_r": 0.033, "head_w": 0.049, "head_d": 0.057, "head_h": 0.073,
        "arm_out": 0.30, "upper_arm_len": 0.175, "forearm_len": 0.170, "hand_len": 0.095,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "skull": {"color": "#e0c48f", "accent": "#a88252", "pattern": "skin", "roughness": 0.44, "metallic": 0.05},
        "cowl": {"color": "#14101f", "accent": "#2a2042", "pattern": "cloth", "roughness": 0.80},
        "cowl_alt": {"color": "#2b1c43", "accent": "#5c3a88", "pattern": "cloth", "roughness": 0.74},
        "robe": {"color": "#120f1e", "accent": "#2a1c42", "pattern": "cloth", "roughness": 0.80},
        "robe_alt": {"color": "#1e1532", "accent": "#4d2b74", "pattern": "cloth", "roughness": 0.75},
        "stole": {"color": "#2c1748", "accent": "#6d48aa", "pattern": "cloth", "roughness": 0.68},
        "crown": {"color": "#b79c64", "accent": "#f6e2b2", "pattern": "metal", "roughness": 0.32, "metallic": 0.72},
        "glow": {"color": "#9a5cff", "accent": "#e7ccff", "pattern": "emissive", "emission": "#8f4aff", "roughness": 0.22, "metallic": 0.20},
        "aura_hand": {"color": "#5b2fb0", "accent": "#cf8cff", "pattern": "rune", "emission": "#8a52ff", "roughness": 0.34, "metallic": 0.25},
        "eye": {"color": "#c58aff", "accent": "#ffffff", "pattern": "eye", "emission": "#a35cff", "roughness": 0.10},
        "socket": {"color": "#0a0812", "accent": "#1f1830", "pattern": "generic", "roughness": 0.65},
        "cape": {"color": "#100d1b", "accent": "#251a37", "pattern": "cloth", "roughness": 0.82},
        "cape_alt": {"color": "#1d1430", "accent": "#3e2a66", "pattern": "cloth", "roughness": 0.78},
        "cape_trim": {"color": "#6a3ec2", "accent": "#c9a8ff", "pattern": "shadow", "emission": "#7444e0", "roughness": 0.55, "metallic": 0.15},
        "belt": {"color": "#1b1428", "accent": "#5e3e86", "pattern": "leather", "roughness": 0.50, "metallic": 0.20},
        "boots": {"color": "#120f1c", "accent": "#3e2c5c", "pattern": "leather", "roughness": 0.44, "metallic": 0.22},
    },
    "look": {
        "head_type": "lich",
        "skin": "skull", "cowl": "cowl", "cowl_alt": "cowl_alt", "crown": "crown", "trim": "crown",
        "emblem": "glow", "glow": "glow", "socket": "socket", "eye": "eye",
        "upper": "robe", "robe_alt": "robe_alt", "stole": "stole", "pelvis": "robe_alt", "pants": "robe_alt",
        "thigh": "robe_alt", "shin": "robe_alt",
        "upper_arm": "robe", "forearm": "robe", "hand": "aura_hand", "glove": "aura_hand",
        "hand_style": "skin", "hand_scale": 1.22,
        "sleeve_style": "robe", "sleeve": "robe_alt",
        "bracer": "cowl_alt", "bracer_style": "rune",
        "pauldron_style": "bone", "pauldron": "cowl_alt", "pauldron_scale": 0.88, "spike": "crown", "armor": "cowl",
        "collar_style": "none",
        "belt": "belt", "buckle": "crown", "gem": "glow", "pouch": "belt", "buckle_scale": 1.0,
        "skirt_style": "robe_strips", "skirt": "robe", "skirt_alt": "robe_alt",
        "thigh_armor": "none", "leg_armor": "robe", "knee_guard_style": "none", "knee_guard": "crown",
        "foot_type": "boot", "boots": "boots", "sole": "socket",
        "cape_style": "tattered", "cape": "cape", "cape_alt": "cape_alt", "cape_trim": "cape_trim",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
