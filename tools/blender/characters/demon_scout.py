"""Demon Scout — 1.75 m charcoal-purple horned foot soldier with red slit eyes, jagged hide armor and a curved scimitar."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "demon_scout",
    "name": "Demon Scout",
    "archetype": "biped",
    "style": "demon_armor",
    "height": 1.75,
    "seed": 909,
    "emission_strength": 2.8,
    "tris_min": 7500,
    "tris_max": 13800,
    "extras": [],
    "extras_clips": [],
    "weapon": "scimitar",
    "body": {
        "shoulder_w": 0.112, "hip_w": 0.064, "chest_w": 0.096, "waist_w": 0.076, "hip_body_w": 0.084,
        "chest_d": 0.078, "waist_d": 0.062, "hip_d": 0.070, "arm_r": 0.036, "forearm_r": 0.032,
        "thigh_r": 0.052, "shin_r": 0.040, "neck_r": 0.031, "head_w": 0.048, "head_d": 0.054, "head_h": 0.066,
        "arm_out": 0.34, "upper_arm_len": 0.160, "forearm_len": 0.150, "hand_len": 0.084,
        "thigh_len": 0.232, "shin_len": 0.216,
    },
    "zones": {
        "skin": {"color": "#3b2f4a", "accent": "#5e4c7a", "pattern": "rock", "roughness": 0.58, "metallic": 0.15},
        "armor": {"color": "#241e33", "accent": "#4a4464", "pattern": "obsidian", "roughness": 0.28, "metallic": 0.58},
        "cloth": {"color": "#4a1c24", "accent": "#7a2a34", "pattern": "cloth", "roughness": 0.76},
        "trim": {"color": "#8a7a66", "accent": "#d0b88e", "pattern": "metal", "roughness": 0.38, "metallic": 0.78},
        "glow": {"color": "#ff3b2e", "accent": "#ffa070", "pattern": "rune", "emission": "#ff2a1a", "roughness": 0.28, "metallic": 0.22},
        "eye": {"color": "#ff3b2e", "accent": "#ffccb0", "pattern": "eye", "emission": "#ff2416", "roughness": 0.12},
        "horn": {"color": "#6e5e7a", "accent": "#c8b8d4", "pattern": "claws", "roughness": 0.26, "metallic": 0.24},
        "belt": {"color": "#1f1727", "accent": "#4d2a2f", "pattern": "leather", "roughness": 0.56},
        "blade": {"color": "#6d7280", "accent": "#d4d8e6", "pattern": "metal", "roughness": 0.22, "metallic": 0.92},
        "socket": {"color": "#120d18", "accent": "#2a2033", "pattern": "generic", "roughness": 0.60},
        "sole": {"color": "#130f18", "accent": "#2c2435", "pattern": "generic", "roughness": 0.82},
        "boots": {"color": "#1b1625", "accent": "#4b3d5e", "pattern": "leather", "roughness": 0.48, "metallic": 0.20},
        "tooth": {"color": "#d8cdad", "accent": "#a8926d", "pattern": "teeth", "roughness": 0.30},
    },
    "look": {
        "head_type": "demon", "demon_variant": "scout", "royal": "scout",
        "face": "skin", "skin": "skin", "armor": "armor", "head_armor": "armor",
        "trim": "trim", "emblem": "glow", "horn": "horn", "tooth": "tooth", "socket": "socket", "eye": "eye",
        "upper": "skin", "pelvis": "cloth", "pants": "cloth", "thigh": "cloth", "shin": "cloth",
        "upper_arm": "skin", "forearm": "skin", "hand": "skin", "glove": "skin",
        "hand_style": "clawed", "hand_scale": 1.08, "claw": "horn",
        "sleeve_style": "none", "bracer": "armor", "bracer_style": "spiked", "spike": "horn",
        "pauldron_style": "spiked", "pauldron": "armor", "pauldron_scale": 0.78,
        "collar_style": "none",
        "belt": "belt", "buckle": "trim", "gem": "glow", "pouch": "belt", "buckle_scale": 0.95,
        "skirt_style": "loincloth", "skirt": "cloth", "skirt_alt": "belt",
        "thigh_armor": "none", "leg_armor": "greave", "knee_guard": "armor", "knee_guard_style": "plate",
        "knee_spike": True, "foot_type": "boot", "boots": "boots", "sole": "sole",
        "weapon_blade": "blade", "weapon_metal": "trim", "weapon_glow": "glow", "weapon_grip": "belt",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
