"""Asudhama — 2.85 m horned demon warlord: oxblood hide, blackened iron plate, ivory horns, crimson cape and ember greatsword."""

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
    "height": 2.85,
    "seed": 1010,
    "emission_strength": 3.0,
    "tris_min": 7500,
    "tris_max": 13800,
    "extras": ["cape"],
    "extras_clips": [],
    "weapon": "greatsword",
    "body": {
        "shoulder_w": 0.205, "hip_w": 0.112, "chest_w": 0.180, "waist_w": 0.142, "hip_body_w": 0.138,
        "chest_d": 0.132, "waist_d": 0.108, "hip_d": 0.114, "arm_r": 0.078, "forearm_r": 0.068,
        "thigh_r": 0.090, "shin_r": 0.072, "neck_r": 0.062, "head_w": 0.064, "head_d": 0.074, "head_h": 0.084,
        "arm_out": 0.46, "upper_arm_len": 0.190, "forearm_len": 0.178, "hand_len": 0.100,
        "thigh_len": 0.232, "shin_len": 0.218,
    },
    "zones": {
        "skin": {"color": "#6e2420", "accent": "#a03a2c", "pattern": "skin", "roughness": 0.55, "metallic": 0.06},
        "armor": {"color": "#1d1b24", "accent": "#4a4658", "pattern": "obsidian", "roughness": 0.30, "metallic": 0.65},
        "trim": {"color": "#b98a3f", "accent": "#f1d28a", "pattern": "ornate_metal", "roughness": 0.30, "metallic": 0.88},
        "glow": {"color": "#ff4a22", "accent": "#ffd0a0", "pattern": "rune", "emission": "#ff3a18", "roughness": 0.28, "metallic": 0.22},
        "cloth": {"color": "#3a1016", "accent": "#70202a", "pattern": "cloth", "roughness": 0.78},
        "belt": {"color": "#1a151b", "accent": "#5c3d29", "pattern": "leather", "roughness": 0.50, "metallic": 0.12},
        "horn": {"color": "#7a6a52", "accent": "#e8dcc0", "pattern": "claws", "roughness": 0.28, "metallic": 0.16},
        "eye": {"color": "#ff5a2a", "accent": "#ffd8a0", "pattern": "eye", "emission": "#ff3a18", "roughness": 0.12},
        "tooth": {"color": "#e4dcc2", "accent": "#b29c76", "pattern": "teeth", "roughness": 0.30},
        "blade": {"color": "#4a4f60", "accent": "#c3c9dc", "pattern": "metal", "roughness": 0.22, "metallic": 0.92},
        "socket": {"color": "#110d14", "accent": "#2a1f2b", "pattern": "generic", "roughness": 0.58},
        "sole": {"color": "#100e13", "accent": "#28242d", "pattern": "generic", "roughness": 0.84},
        "cape": {"color": "#5a141c", "accent": "#8e2530", "pattern": "cloth", "roughness": 0.80, "metallic": 0.04},
        "cape_alt": {"color": "#2b1016", "accent": "#5a1c26", "pattern": "cloth", "roughness": 0.78, "metallic": 0.08},
    },
    "look": {
        "head_type": "demon", "demon_variant": "warlord", "royal": "warlord",
        "face": "skin", "skin": "skin", "armor": "armor", "head_armor": "armor",
        "trim": "trim", "emblem": "glow", "horn": "horn", "tooth": "tooth", "socket": "socket", "eye": "eye",
        "upper": "skin", "pelvis": "cloth", "pants": "cloth", "thigh": "cloth", "shin": "cloth",
        "upper_arm": "skin", "forearm": "skin", "hand": "armor", "glove": "armor",
        "hand_style": "gauntlet", "hand_scale": 1.08,
        "sleeve_style": "none", "bracer": "armor", "bracer_style": "spiked", "spike": "horn",
        "pauldron_style": "huge", "pauldron": "armor", "pauldron_scale": 0.90,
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
