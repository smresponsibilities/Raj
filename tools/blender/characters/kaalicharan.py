"""Kaalicharan — 2.70 m lich demon king: ash-white skull, black cowl, gold crown, charcoal-purple robes and ember-red soul fire."""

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
    "height": 2.70,
    "seed": 1111,
    "emission_strength": 2.8,
    "tris_min": 7500,
    "tris_max": 13800,
    "extras": ["cape"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.140, "hip_w": 0.076, "chest_w": 0.114, "waist_w": 0.092, "hip_body_w": 0.098,
        "chest_d": 0.092, "waist_d": 0.072, "hip_d": 0.080, "arm_r": 0.040, "forearm_r": 0.036,
        "thigh_r": 0.058, "shin_r": 0.045, "neck_r": 0.036, "head_w": 0.053, "head_d": 0.061, "head_h": 0.078,
        "arm_out": 0.33, "upper_arm_len": 0.184, "forearm_len": 0.176, "hand_len": 0.098,
        "thigh_len": 0.230, "shin_len": 0.216,
    },
    "zones": {
        "skull": {"color": "#cfc7b4", "accent": "#9c927c", "pattern": "skin", "roughness": 0.44, "metallic": 0.05},
        "cowl": {"color": "#14101f", "accent": "#2a2042", "pattern": "cloth", "roughness": 0.80},
        "cowl_alt": {"color": "#2b1c43", "accent": "#5c3a88", "pattern": "cloth", "roughness": 0.74},
        "robe": {"color": "#1a1526", "accent": "#3b2e55", "pattern": "cloth", "roughness": 0.80},
        "robe_alt": {"color": "#241b35", "accent": "#4a3a6a", "pattern": "cloth", "roughness": 0.75},
        "stole": {"color": "#2e2240", "accent": "#5a3e7a", "pattern": "cloth", "roughness": 0.68},
        "crown": {"color": "#e0b24b", "accent": "#fff0b8", "pattern": "ornate_metal", "roughness": 0.30, "metallic": 0.80},
        "glow": {"color": "#ff3a2c", "accent": "#ffd0a0", "pattern": "emissive", "emission": "#ff2a1a", "roughness": 0.22, "metallic": 0.20},
        "aura_hand": {"color": "#b03024", "accent": "#ffb090", "pattern": "rune", "emission": "#ff3a22", "roughness": 0.34, "metallic": 0.25},
        "eye": {"color": "#ff5a3c", "accent": "#ffe0c0", "pattern": "eye", "emission": "#ff3a22", "roughness": 0.10},
        "socket": {"color": "#0a0812", "accent": "#1f1830", "pattern": "generic", "roughness": 0.65},
        "cape": {"color": "#171222", "accent": "#2c2040", "pattern": "cloth", "roughness": 0.82},
        "cape_alt": {"color": "#231836", "accent": "#44305e", "pattern": "cloth", "roughness": 0.78},
        "cape_trim": {"color": "#a83028", "accent": "#ffb090", "pattern": "shadow", "emission": "#ff3a22", "roughness": 0.55, "metallic": 0.15},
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
