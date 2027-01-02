"""Zohak — 2.95 m serpent king: obsidian scales, crimson-and-gold plate, spiked crown and twin ember shoulder serpents."""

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
    "height": 2.95,
    "seed": 1313,
    "emission_strength": 3.0,
    "tris_min": 8000,
    "tris_max": 14000,
    "extras": ["serpent"],
    "extras_clips": [],
    "weapon": "crystal_spear",
    "body": {
        "shoulder_w": 0.188, "hip_w": 0.096, "chest_w": 0.168, "waist_w": 0.134, "hip_body_w": 0.124,
        "chest_d": 0.120, "waist_d": 0.096, "hip_d": 0.104, "arm_r": 0.074, "forearm_r": 0.064,
        "thigh_r": 0.086, "shin_r": 0.068, "neck_r": 0.058, "head_w": 0.057, "head_d": 0.065, "head_h": 0.075,
        "arm_out": 0.42, "upper_arm_len": 0.178, "forearm_len": 0.168, "hand_len": 0.098,
        "thigh_len": 0.226, "shin_len": 0.214,
    },
    "zones": {
        "skin": {"color": "#1e2328", "accent": "#3a4248", "pattern": "scales", "roughness": 0.46, "metallic": 0.18},
        "armor": {"color": "#23262c", "accent": "#565e6a", "pattern": "obsidian", "roughness": 0.28, "metallic": 0.66},
        "trim": {"color": "#d9a63e", "accent": "#ffe9a8", "pattern": "ornate_metal", "roughness": 0.22, "metallic": 0.92},
        "lava_gold": {"color": "#ff3b2e", "accent": "#ffd0a0", "pattern": "magma", "emission": "#ff3b2e", "roughness": 0.28, "metallic": 0.20},
        "crown": {"color": "#d9a63e", "accent": "#ffe9a8", "pattern": "ornate_metal", "emission": "#ff7a2e", "roughness": 0.26, "metallic": 0.72},
        "serpent_body": {"color": "#1e2328", "accent": "#3a4248", "pattern": "scales", "emission": "#ff3b2e", "roughness": 0.26, "metallic": 0.30},
        "serpent_glow": {"color": "#ff3b2e", "accent": "#ffd0a0", "pattern": "emissive", "emission": "#ff3b2e", "roughness": 0.22, "metallic": 0.20},
        "eye": {"color": "#ff3b2e", "accent": "#ffd8b0", "pattern": "eye", "emission": "#ff2a1a", "roughness": 0.10},
        "tooth": {"color": "#e6dcc0", "accent": "#b09a76", "pattern": "teeth", "roughness": 0.30},
        "cloth": {"color": "#7a1c24", "accent": "#a8323c", "pattern": "cloth", "roughness": 0.80},
        "cloth_alt": {"color": "#2a222c", "accent": "#4a3a4c", "pattern": "cloth", "roughness": 0.78},
        "belt": {"color": "#17131b", "accent": "#4c2c1e", "pattern": "leather", "roughness": 0.50, "metallic": 0.22},
        "horn": {"color": "#22262e", "accent": "#6a727e", "pattern": "claws", "roughness": 0.28, "metallic": 0.35},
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
        "pauldron_style": "huge", "pauldron": "armor", "pauldron_scale": 0.95, "spike": "trim",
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
