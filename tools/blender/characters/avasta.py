"""Avasta — 1.95 m armored cosmic hero: navy bodysuit, silver-white plates, cyan chest core, gold trim and a swept hair tuft."""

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
    "height": 1.95,
    "seed": 808,
    "emission_strength": 2.6,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": [],
    "extras_clips": [],
    "weapon": "chakra_staff",
    "body": {
        "shoulder_w": 0.132, "hip_w": 0.072, "chest_w": 0.118, "waist_w": 0.090, "hip_body_w": 0.096,
        "chest_d": 0.090, "waist_d": 0.070, "hip_d": 0.078, "arm_r": 0.044, "forearm_r": 0.040,
        "thigh_r": 0.062, "shin_r": 0.050, "neck_r": 0.036, "head_w": 0.052, "head_d": 0.057, "head_h": 0.070,
        "arm_out": 0.34, "upper_arm_len": 0.165, "forearm_len": 0.155, "hand_len": 0.085,
        "thigh_len": 0.230, "shin_len": 0.215,
    },
    "zones": {
        "skin": {"color": "#8b5e3c", "accent": "#c98f67", "pattern": "skin", "roughness": 0.55},
        "hair": {"color": "#3a2416", "accent": "#7a4e2e", "pattern": "hair", "roughness": 0.32, "metallic": 0.10},
        "suit_plate": {"color": "#9fb6d0", "accent": "#eef4fb", "pattern": "metal", "roughness": 0.26, "metallic": 0.76},
        "suit_fabric": {"color": "#253653", "accent": "#3a5278", "pattern": "fabric", "roughness": 0.50, "metallic": 0.16},
        "gold_trim": {"color": "#e7b84f", "accent": "#fff3bc", "pattern": "ornate_metal", "roughness": 0.22, "metallic": 0.92},
        "cyan_glow": {"color": "#49e6ff", "accent": "#d2fbff", "pattern": "emissive", "emission": "#38dcff", "roughness": 0.18, "metallic": 0.22},
        "aura_emblem": {"color": "#49c8e8", "accent": "#d0f4ff", "pattern": "aura", "emission": "#49e6ff", "roughness": 0.38, "metallic": 0.12},
        "eye": {"color": "#e8f2ff", "accent": "#2a3d5c", "pattern": "eye", "roughness": 0.22},
        "socket": {"color": "#3a2015", "accent": "#20110b", "pattern": "skin", "roughness": 0.62},
        "lip": {"color": "#5a2f24", "accent": "#7d4737", "pattern": "skin", "roughness": 0.48},
        "belt": {"color": "#1c2b45", "accent": "#e7b84f", "pattern": "leather", "roughness": 0.42, "metallic": 0.25},
        "pants": {"color": "#253653", "accent": "#3a5278", "pattern": "fabric", "roughness": 0.50, "metallic": 0.16},
        "boots": {"color": "#c9d2de", "accent": "#49e6ff", "pattern": "metal", "roughness": 0.26, "metallic": 0.78},
        "cape": {"color": "#1c2b45", "accent": "#3a5278", "pattern": "cloth", "roughness": 0.70, "metallic": 0.05},
    },
    "look": {
        "head_type": "human", "human_variant": "avasta",
        "skin": "skin", "hair": "hair", "eye": "eye", "brow": "hair", "lip": "lip", "socket": "socket",
        "upper": "suit_fabric", "pelvis": "suit_plate", "pants": "pants", "thigh": "pants", "shin": "suit_plate",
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
        "cape_style": "none", "tail_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
