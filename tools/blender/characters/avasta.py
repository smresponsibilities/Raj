"""Avasta — helmetless celestial gold-and-indigo power-suit warrior (2.05 m), Raj's peak form."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "avasta",
    "name": "Avasta",
    "archetype": "biped",
    "style": "avasta_suit",
    "height": 2.05,
    "seed": 808,
    "emission_strength": 2.6,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": ["cape"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.132, "hip_w": 0.072, "chest_w": 0.118, "waist_w": 0.090, "hip_body_w": 0.096,
        "chest_d": 0.090, "waist_d": 0.070, "hip_d": 0.078, "arm_r": 0.044, "forearm_r": 0.040,
        "thigh_r": 0.062, "shin_r": 0.050, "neck_r": 0.036, "head_w": 0.052, "head_d": 0.057, "head_h": 0.070,
        "arm_out": 0.34, "upper_arm_len": 0.165, "forearm_len": 0.155, "hand_len": 0.085,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "skin": {"color": "#8f5a3a", "accent": "#c98f67", "pattern": "skin", "roughness": 0.55},
        "hair": {"color": "#0a0b14", "accent": "#2c2f4c", "pattern": "generic", "roughness": 0.28, "metallic": 0.15},
        "suit_plate": {"color": "#162050", "accent": "#3858c0", "pattern": "metal", "roughness": 0.28, "metallic": 0.72},
        "suit_fabric": {"color": "#0e1438", "accent": "#1e2c70", "pattern": "fabric", "roughness": 0.50, "metallic": 0.20},
        "gold_trim": {"color": "#e4b34a", "accent": "#fff3bc", "pattern": "ornate_metal", "roughness": 0.22, "metallic": 0.92},
        "cyan_glow": {"color": "#38f6ff", "accent": "#c2feff", "pattern": "emissive", "emission": "#30edff", "roughness": 0.18, "metallic": 0.22},
        "aura_emblem": {"color": "#5548d8", "accent": "#9fdcff", "pattern": "aura", "emission": "#6a5cff", "roughness": 0.38, "metallic": 0.12},
        "eye": {"color": "#f0e6d2", "accent": "#33251a", "pattern": "eye", "roughness": 0.22},
        "socket": {"color": "#3a2015", "accent": "#20110b", "pattern": "skin", "roughness": 0.62},
        "lip": {"color": "#5a2f24", "accent": "#7d4737", "pattern": "skin", "roughness": 0.48},
        "belt": {"color": "#161c44", "accent": "#e3b34c", "pattern": "leather", "roughness": 0.42, "metallic": 0.25},
        "pants": {"color": "#0f1538", "accent": "#22307a", "pattern": "fabric", "roughness": 0.50, "metallic": 0.18},
        "boots": {"color": "#1c265c", "accent": "#e4b34a", "pattern": "metal", "roughness": 0.28, "metallic": 0.75},
        "cape": {"color": "#10194c", "accent": "#2a3e94", "pattern": "cloth", "roughness": 0.70, "metallic": 0.05},
    },
    "look": {
        "head_type": "human", "human_variant": "avasta",
        "skin": "skin", "hair": "hair", "eye": "eye", "brow": "hair", "lip": "lip", "socket": "socket",
        "upper": "suit_fabric", "pelvis": "suit_plate", "pants": "pants", "thigh": "pants", "shin": "pants",
        "upper_arm": "suit_fabric", "forearm": "suit_fabric", "hand": "suit_plate", "glove": "suit_plate",
        "hand_style": "gauntlet", "hand_scale": 1.05,
        "sleeve_style": "none", "collar_style": "armored", "collar": "suit_plate",
        "bracer": "suit_plate", "bracer_style": "energy", "trim": "gold_trim",
        "armor": "suit_plate", "emblem": "cyan_glow", "glow": "cyan_glow", "gem": "cyan_glow",
        "aura_emblem": "aura_emblem",
        "pauldron_style": "layered", "pauldron": "suit_plate", "pauldron_scale": 0.92, "spike": "gold_trim",
        "belt": "belt", "buckle": "gold_trim", "pouch": "belt", "buckle_scale": 1.15,
        "skirt_style": "armor_tassets", "skirt": "suit_plate", "skirt_alt": "gold_trim", "tasset": "suit_plate",
        "thigh_armor": "energy", "leg_armor": "energy", "knee_guard": "gold_trim", "knee_guard_style": "plate",
        "knee_spike": True, "foot_type": "boot", "boots": "boots", "sole": "suit_plate",
        "cape_style": "hero", "cape": "cape", "cape_trim": "gold_trim", "cape_alt": "suit_plate",
        "tail_style": "tuft",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
