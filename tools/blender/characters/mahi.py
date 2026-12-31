"""Mahi — 2.20 m red bull humanoid: cream curved horns, gold wrist bands and belt, maroon trousers, hooves."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "mahi",
    "name": "Mahi",
    "archetype": "biped",
    "style": "bull_tribal",
    "height": 2.20,
    "seed": 202,
    "emission_strength": 2.6,
    "tris_min": 9500,
    "tris_max": 15500,
    "extras": ["tail"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.208, "hip_w": 0.106, "chest_w": 0.178, "waist_w": 0.150, "hip_body_w": 0.132,
        "chest_d": 0.128, "waist_d": 0.108, "hip_d": 0.112, "arm_r": 0.080, "forearm_r": 0.070,
        "thigh_r": 0.088, "shin_r": 0.070, "neck_r": 0.072, "head_w": 0.062, "head_d": 0.075, "head_h": 0.078,
        "arm_out": 0.44, "upper_arm_len": 0.180, "forearm_len": 0.170, "hand_len": 0.094,
        "thigh_len": 0.230, "shin_len": 0.218,
    },
    "zones": {
        "hide": {"color": "#c8231f", "accent": "#e6503a", "pattern": "skin", "roughness": 0.58, "metallic": 0.03},
        "mane": {"color": "#5c1430", "accent": "#8a2650", "pattern": "cloth", "roughness": 0.74},
        "horn": {"color": "#b9a67c", "accent": "#f0e2b8", "pattern": "claws", "roughness": 0.30, "metallic": 0.12},
        "trim": {"color": "#f0b93e", "accent": "#fff0b0", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.88},
        "rune_glow": {"color": "#ffc24a", "accent": "#fff0a0", "pattern": "emissive", "emission": "#ffb03a", "roughness": 0.26, "metallic": 0.25},
        "belt": {"color": "#3b1d12", "accent": "#704022", "pattern": "leather", "roughness": 0.55, "metallic": 0.08},
        "gauntlet": {"color": "#3e2318", "accent": "#f0b93e", "pattern": "leather", "roughness": 0.42, "metallic": 0.32},
        "pants": {"color": "#5c1430", "accent": "#8a2650", "pattern": "fabric", "roughness": 0.78},
        "hoof": {"color": "#4a3223", "accent": "#6e4f36", "pattern": "claws", "roughness": 0.34, "metallic": 0.08},
        "eye": {"color": "#ffd45a", "accent": "#fff2b0", "pattern": "eye", "emission": "#ffb03a", "roughness": 0.16},
        "socket": {"color": "#2a0b09", "accent": "#4c1714", "pattern": "generic", "roughness": 0.65},
        "nose": {"color": "#2b1412", "accent": "#63342e", "pattern": "leather", "roughness": 0.30, "metallic": 0.05},
    },
    "look": {
        "head_type": "bull",
        "skin": "hide", "hair": "mane", "horn": "horn", "eye": "eye", "socket": "socket", "nose": "nose",
        "upper": "hide", "pelvis": "pants", "pants": "pants", "thigh": "pants", "shin": "hide",
        "upper_arm": "hide", "forearm": "hide", "hand": "gauntlet", "glove": "gauntlet", "hand_style": "gauntlet",
        "hand_scale": 1.15, "sleeve_style": "none",
        "bracer": "gauntlet", "bracer_style": "tribal", "trim": "trim",
        "pauldron_style": "none", "collar_style": "none",
        "belt": "belt", "buckle": "trim", "emblem": "rune_glow", "gem": "rune_glow", "pouch": "belt",
        "buckle_scale": 1.25,
        "skirt_style": "none", "skirt": "pants", "skirt_alt": "pants",
        "leg_armor": "none", "knee_guard_style": "none", "foot_type": "hoof",
        "hoof": "hoof", "claw": "hoof", "sole": "hoof",
        "tail_body": "hide", "tail_tuft": "mane", "tail_style": "tuft",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
