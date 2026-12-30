"""Zohak — 3.20 m final boss, dark-armored demon emperor with molten-gold crown and twin shoulder shadow-serpents."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "zohak",
    "name": "Zohak",
    "archetype": "biped",
    "style": "demon_armor",
    "height": 3.20,
    "seed": 1313,
    "emission_strength": 5.5,
    "tris_min": 8000,
    "tris_max": 14000,
    "extras": ["serpent"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.196, "hip_w": 0.100, "chest_w": 0.176, "waist_w": 0.140, "hip_body_w": 0.130,
        "chest_d": 0.126, "waist_d": 0.100, "hip_d": 0.108, "arm_r": 0.078, "forearm_r": 0.068,
        "thigh_r": 0.090, "shin_r": 0.072, "neck_r": 0.060, "head_w": 0.059, "head_d": 0.067, "head_h": 0.078,
        "arm_out": 0.43, "upper_arm_len": 0.180, "forearm_len": 0.170, "hand_len": 0.098,
        "thigh_len": 0.226, "shin_len": 0.214,
    },
    "zones": {
        "skin": {"color": "#2d1f27", "accent": "#5c4048", "pattern": "rock", "roughness": 0.56, "metallic": 0.12},
        "armor": {"color": "#18151e", "accent": "#3b3748", "pattern": "obsidian", "roughness": 0.28, "metallic": 0.66},
        "trim": {"color": "#c6922c", "accent": "#ffe6a0", "pattern": "ornate_metal", "roughness": 0.22, "metallic": 0.92},
        "lava_gold": {"color": "#ff9d24", "accent": "#ffe9a0", "pattern": "magma", "emission": "#ffae2a", "roughness": 0.28, "metallic": 0.20},
        "crown": {"color": "#e5a22e", "accent": "#ffe9a0", "pattern": "magma", "emission": "#ff9a1a", "roughness": 0.26, "metallic": 0.58},
        "serpent_body": {"color": "#17101f", "accent": "#3d2552", "pattern": "obsidian", "emission": "#b249ff", "roughness": 0.26, "metallic": 0.35},
        "serpent_glow": {"color": "#c06aff", "accent": "#f3dcff", "pattern": "emissive", "emission": "#b44dff", "roughness": 0.22, "metallic": 0.20},
        "eye": {"color": "#ffb030", "accent": "#fff0a0", "pattern": "eye", "emission": "#ff8a1a", "roughness": 0.10},
        "tooth": {"color": "#e6dcc0", "accent": "#b09a76", "pattern": "teeth", "roughness": 0.30},
        "cloth": {"color": "#2a0d14", "accent": "#6c1c26", "pattern": "cloth", "roughness": 0.80},
        "cloth_alt": {"color": "#1b1723", "accent": "#3c334c", "pattern": "cloth", "roughness": 0.78},
        "belt": {"color": "#17131b", "accent": "#4c2c1e", "pattern": "leather", "roughness": 0.50, "metallic": 0.22},
        "horn": {"color": "#15121a", "accent": "#4a4252", "pattern": "claws", "roughness": 0.28, "metallic": 0.35},
        "socket": {"color": "#0e0b12", "accent": "#241c26", "pattern": "generic", "roughness": 0.60},
        "sole": {"color": "#0e0b12", "accent": "#28222c", "pattern": "generic", "roughness": 0.86},
    },
    "look": {
        "head_type": "demon", "demon_variant": "emperor", "royal": "emperor",
        "face": "armor", "skin": "skin", "armor": "armor", "head_armor": "armor",
        "trim": "trim", "emblem": "lava_gold", "lava_gold": "lava_gold", "crown": "crown",
        "horn": "horn", "tooth": "tooth", "socket": "socket", "eye": "eye",
        "upper": "skin", "pelvis": "armor", "pants": "cloth_alt", "thigh": "cloth_alt", "shin": "cloth_alt",
        "upper_arm": "skin", "forearm": "skin", "hand": "armor", "glove": "armor",
        "hand_style": "gauntlet", "hand_scale": 1.15,
        "sleeve_style": "armor", "sleeve": "armor",
        "bracer": "armor", "bracer_style": "energy",
        "pauldron_style": "huge", "pauldron": "armor", "pauldron_scale": 1.0, "spike": "trim",
        "collar_style": "none",
        "belt": "belt", "buckle": "trim", "gem": "lava_gold", "pouch": "belt", "buckle_scale": 1.25,
        "skirt_style": "royal_tassets", "skirt": "armor", "skirt_alt": "cloth", "tasset": "armor",
        "thigh_armor": "plate", "leg_armor": "armored", "knee_guard": "armor", "knee_guard_style": "plate",
        "knee_spike": True, "foot_type": "boot", "boots": "armor", "sole": "sole",
        "serpent_body": "serpent_body", "serpent_glow": "serpent_glow",
        "tail_style": "blade", "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
