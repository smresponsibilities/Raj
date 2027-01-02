"""Vizukama — 3.05 m horned demon sorcerer: violet-indigo hide, gold crown/pauldrons, four arms, serpent tail and magenta soul glow."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "vizukama",
    "name": "Vizukama",
    "archetype": "biped",
    "style": "chimera_harness",
    "height": 3.05,
    "seed": 1212,
    "emission_strength": 3.0,
    "tris_min": 7800,
    "tris_max": 13800,
    "extras": ["tail", "arm2"],
    "extras_clips": [],
    "weapon": "broadsword",
    "body": {
        "shoulder_w": 0.226, "hip_w": 0.116, "chest_w": 0.196, "waist_w": 0.154, "hip_body_w": 0.146,
        "chest_d": 0.140, "waist_d": 0.112, "hip_d": 0.118, "arm_r": 0.090, "forearm_r": 0.078,
        "thigh_r": 0.100, "shin_r": 0.078, "neck_r": 0.066, "head_w": 0.070, "head_d": 0.084, "head_h": 0.088,
        "arm_out": 0.52, "upper_arm_len": 0.206, "forearm_len": 0.192, "hand_len": 0.112,
        "thigh_len": 0.242, "shin_len": 0.224,
    },
    "zones": {
        "hide": {"color": "#3b2b5c", "accent": "#6a4e9a", "pattern": "rock", "roughness": 0.60, "metallic": 0.08},
        "armor": {"color": "#1f1b33", "accent": "#4b3e72", "pattern": "obsidian", "roughness": 0.36, "metallic": 0.32},
        "harness": {"color": "#1b1e26", "accent": "#4a4f5e", "pattern": "leather", "roughness": 0.42, "metallic": 0.45},
        "harness_metal": {"color": "#d6a63c", "accent": "#fff0b8", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.90},
        "trim": {"color": "#d6a63c", "accent": "#fff0bb", "pattern": "ornate_metal", "roughness": 0.28, "metallic": 0.85},
        "glow": {"color": "#c24bff", "accent": "#f0b0ff", "pattern": "rune", "emission": "#b03cff", "roughness": 0.26, "metallic": 0.30},
        "eye": {"color": "#f0a93a", "accent": "#ffe0a0", "pattern": "eye", "emission": "#ff9a1a", "roughness": 0.10},
        "tooth": {"color": "#e9ddc1", "accent": "#b8a47e", "pattern": "teeth", "roughness": 0.32},
        "horn": {"color": "#4b3e72", "accent": "#d6a63c", "pattern": "claws", "roughness": 0.28, "metallic": 0.24},
        "claw": {"color": "#221c2e", "accent": "#d6a63c", "pattern": "claws", "roughness": 0.22, "metallic": 0.38},
        "socket": {"color": "#100d10", "accent": "#282024", "pattern": "generic", "roughness": 0.62},
        "sole": {"color": "#141216", "accent": "#2e282c", "pattern": "generic", "roughness": 0.85},
    },
    "look": {
        "head_type": "chimera",
        "skin": "hide", "upper": "hide", "pelvis": "hide", "pants": "hide",
        "thigh": "hide", "shin": "hide", "upper_arm": "hide", "forearm": "hide", "hand": "hide",
        "glove": "hide", "hand_style": "clawed", "hand_scale": 1.25, "claw": "claw",
        "sleeve_style": "none", "bracer": "harness_metal", "bracer_style": "armored",
        "armor": "armor", "trim": "trim", "emblem": "glow", "glow": "glow",
        "pauldron_style": "huge", "pauldron": "armor", "pauldron_scale": 0.80, "spike": "horn",
        "collar_style": "none",
        "belt": "harness", "buckle": "trim", "gem": "glow", "pouch": "harness", "buckle_scale": 1.15,
        "harness": "harness", "harness_metal": "harness_metal",
        "skirt_style": "fur_tassets", "skirt": "hide", "skirt_alt": "armor",
        "thigh_armor": "plate", "leg_armor": "armored", "knee_guard": "armor", "knee_guard_style": "plate",
        "knee_spike": False, "foot_type": "clawed", "boots": "hide", "sole": "sole",
        "tail_body": "armor", "tail_tuft": "trim", "tail_style": "blade", "arm2": "hide", "arm2_fore": "armor",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
