"""Mahi — massive crimson bull humanoid (2.45 m) with curved horns, tribal gauntlets, hooves and rage runes."""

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
    "height": 2.45,
    "seed": 202,
    "emission_strength": 3.0,
    "tris_min": 9500,
    "tris_max": 15500,
    "extras": ["tail"],
    "extras_clips": [],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.190, "hip_w": 0.104, "chest_w": 0.166, "waist_w": 0.146, "hip_body_w": 0.128,
        "chest_d": 0.122, "waist_d": 0.106, "hip_d": 0.110, "arm_r": 0.076, "forearm_r": 0.068,
        "thigh_r": 0.086, "shin_r": 0.068, "neck_r": 0.070, "head_w": 0.060, "head_d": 0.073, "head_h": 0.076,
        "arm_out": 0.42, "upper_arm_len": 0.175, "forearm_len": 0.165, "hand_len": 0.092,
        "thigh_len": 0.228, "shin_len": 0.215,
    },
    "zones": {
        "hide": {"color": "#a11d1c", "accent": "#d94a30", "pattern": "skin", "roughness": 0.60, "metallic": 0.03},
        "mane": {"color": "#350c0c", "accent": "#701c16", "pattern": "cloth", "roughness": 0.74},
        "horn": {"color": "#221a16", "accent": "#6e5840", "pattern": "claws", "roughness": 0.28, "metallic": 0.20},
        "trim": {"color": "#b5842c", "accent": "#f5d57f", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.88},
        "rune_glow": {"color": "#ff6a1a", "accent": "#ffd35c", "pattern": "rune", "emission": "#ff5a12", "roughness": 0.28, "metallic": 0.30},
        "belt": {"color": "#3b1d12", "accent": "#704022", "pattern": "leather", "roughness": 0.55, "metallic": 0.08},
        "gauntlet": {"color": "#3e2318", "accent": "#b5842c", "pattern": "leather", "roughness": 0.42, "metallic": 0.32},
        "pants": {"color": "#4a1411", "accent": "#7c241c", "pattern": "cloth", "roughness": 0.78},
        "hoof": {"color": "#16120f", "accent": "#3e342b", "pattern": "obsidian", "roughness": 0.22, "metallic": 0.12},
        "eye": {"color": "#ffb040", "accent": "#ffe08a", "pattern": "eye", "emission": "#ff2a12", "roughness": 0.16},
        "socket": {"color": "#2a0b09", "accent": "#4c1714", "pattern": "generic", "roughness": 0.65},
        "nose": {"color": "#2b1412", "accent": "#63342e", "pattern": "leather", "roughness": 0.30, "metallic": 0.05},
    },
    "look": {
        "head_type": "bull",
        "skin": "hide", "hair": "mane", "horn": "horn", "eye": "eye", "socket": "socket", "nose": "nose",
        "upper": "hide", "pelvis": "pants", "pants": "pants", "thigh": "hide", "shin": "hide",
        "upper_arm": "hide", "forearm": "hide", "hand": "gauntlet", "glove": "gauntlet", "hand_style": "gauntlet",
        "hand_scale": 1.15, "sleeve_style": "none",
        "bracer": "gauntlet", "bracer_style": "tribal", "trim": "trim",
        "pauldron_style": "none", "collar_style": "none",
        "belt": "belt", "buckle": "trim", "emblem": "rune_glow", "gem": "rune_glow", "pouch": "belt",
        "buckle_scale": 1.20,
        "skirt_style": "fur_tassets", "skirt": "mane", "skirt_alt": "pants",
        "leg_armor": "none", "knee_guard_style": "none", "foot_type": "hoof",
        "hoof": "hoof", "claw": "hoof", "sole": "hoof",
        "tail_body": "hide", "tail_tuft": "mane", "tail_style": "tuft",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
