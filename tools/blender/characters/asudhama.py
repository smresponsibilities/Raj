"""Asudhama — 2.40 m armored demon warlord with dark iron pauldrons, crimson forehead mark and greatsword."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "asudhama",
    "name": "Asudhama",
    "archetype": "biped",
    "style": "demon_armor",
    "height": 2.40,
    "seed": 1010,
    "emission_strength": 3.0,
    "tris_min": 7500,
    "tris_max": 13800,
    "extras": ["cape"],
    "extras_clips": [],
    "weapon": "greatsword",
    "body": {
        "shoulder_w": 0.174, "hip_w": 0.094, "chest_w": 0.150, "waist_w": 0.122, "hip_body_w": 0.116,
        "chest_d": 0.112, "waist_d": 0.092, "hip_d": 0.098, "arm_r": 0.066, "forearm_r": 0.058,
        "thigh_r": 0.078, "shin_r": 0.062, "neck_r": 0.055, "head_w": 0.056, "head_d": 0.064, "head_h": 0.072,
        "arm_out": 0.40, "upper_arm_len": 0.172, "forearm_len": 0.162, "hand_len": 0.092,
        "thigh_len": 0.228, "shin_len": 0.215,
    },
    "zones": {
        "skin": {"color": "#3a2b38", "accent": "#5c4554", "pattern": "rock", "roughness": 0.55, "metallic": 0.10},
        "armor": {"color": "#1c1b25", "accent": "#45455c", "pattern": "obsidian", "roughness": 0.30, "metallic": 0.65},
        "trim": {"color": "#8b6b3e", "accent": "#e8c37a", "pattern": "metal", "roughness": 0.32, "metallic": 0.86},
        "glow": {"color": "#ff2a1e", "accent": "#ffb070", "pattern": "rune", "emission": "#ff2418", "roughness": 0.28, "metallic": 0.22},
        "cloth": {"color": "#3b1118", "accent": "#70212b", "pattern": "cloth", "roughness": 0.78},
        "belt": {"color": "#1a151b", "accent": "#5c3d29", "pattern": "leather", "roughness": 0.50, "metallic": 0.12},
        "horn": {"color": "#18161f", "accent": "#564c60", "pattern": "claws", "roughness": 0.28, "metallic": 0.38},
        "eye": {"color": "#ff3a24", "accent": "#ffc09a", "pattern": "eye", "emission": "#ff2a1a", "roughness": 0.12},
        "tooth": {"color": "#dcd2b2", "accent": "#b29c76", "pattern": "teeth", "roughness": 0.30},
        "blade": {"color": "#3c3b4a", "accent": "#a8a5c2", "pattern": "metal", "roughness": 0.22, "metallic": 0.92},
        "socket": {"color": "#110d14", "accent": "#281f2b", "pattern": "generic", "roughness": 0.58},
        "sole": {"color": "#100e13", "accent": "#28242d", "pattern": "generic", "roughness": 0.84},
        "cape": {"color": "#2a1018", "accent": "#67222c", "pattern": "cloth", "roughness": 0.80, "metallic": 0.04},
        "cape_alt": {"color": "#1c1a24", "accent": "#46405a", "pattern": "cloth", "roughness": 0.78, "metallic": 0.08},
    },
    "look": {
        "head_type": "demon", "demon_variant": "warlord", "royal": "warlord",
        "face": "skin", "skin": "skin", "armor": "armor", "head_armor": "armor",
        "trim": "trim", "emblem": "glow", "horn": "horn", "tooth": "tooth", "socket": "socket", "eye": "eye",
        "upper": "skin", "pelvis": "cloth", "pants": "cloth", "thigh": "cloth", "shin": "cloth",
        "upper_arm": "skin", "forearm": "skin", "hand": "armor", "glove": "armor",
        "hand_style": "gauntlet", "hand_scale": 1.08,
        "sleeve_style": "none", "bracer": "armor", "bracer_style": "spiked", "spike": "horn",
        "pauldron_style": "huge", "pauldron": "armor", "pauldron_scale": 0.86,
        "collar_style": "none",
        "belt": "belt", "buckle": "trim", "gem": "glow", "pouch": "belt", "buckle_scale": 1.15,
        "skirt_style": "armor_tassets", "skirt": "cloth", "skirt_alt": "trim", "tasset": "armor",
        "thigh_armor": "armor", "leg_armor": "armored", "knee_guard": "trim", "knee_guard_style": "plate",
        "knee_spike": True, "foot_type": "boot", "boots": "armor", "sole": "sole",
        "weapon_blade": "blade", "weapon_metal": "trim", "weapon_glow": "glow", "weapon_grip": "belt",
        "cape_style": "tattered", "cape": "cape", "cape_alt": "cape_alt", "cape_trim": "trim",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
