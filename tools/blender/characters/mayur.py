"""Mayur — 1.92 m peacock humanoid: teal-emerald plumage, gold eye-spot fan, blue mantle and feather crest."""

import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from character_builder import run_spec_cli

SPEC = {
    "id": "mayur",
    "name": "Mayur",
    "archetype": "biped",
    "style": "peacock_plumage",
    "height": 1.92,
    "seed": 707,
    "emission_strength": 2.6,
    "tris_min": 9000,
    "tris_max": 15500,
    "extras": ["fan", "tail"],
    "extras_clips": ["HypnoDance"],
    "weapon": "none",
    "body": {
        "shoulder_w": 0.122, "hip_w": 0.070, "chest_w": 0.108, "waist_w": 0.088, "hip_body_w": 0.094,
        "chest_d": 0.086, "waist_d": 0.068, "hip_d": 0.076, "arm_r": 0.040, "forearm_r": 0.036,
        "thigh_r": 0.060, "shin_r": 0.047, "neck_r": 0.036, "head_w": 0.052, "head_d": 0.056, "head_h": 0.070,
        "arm_out": 0.33, "upper_arm_len": 0.162, "forearm_len": 0.152, "hand_len": 0.084,
        "thigh_len": 0.232, "shin_len": 0.218,
    },
    "zones": {
        "feather_turq": {"color": "#137c6b", "accent": "#3fd0ae", "pattern": "feather", "roughness": 0.34, "metallic": 0.28},
        "feather_emerald": {"color": "#1fa36b", "accent": "#7fe6a8", "pattern": "feather", "roughness": 0.32, "metallic": 0.32},
        "feather_gold": {"color": "#f2b441", "accent": "#fff0a0", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.90},
        "peacock_eye": {"color": "#1c57c9", "accent": "#f2b441", "pattern": "eye_spot", "emission": "#f2b441", "roughness": 0.22, "metallic": 0.35},
        "trim": {"color": "#f2b441", "accent": "#fff2b0", "pattern": "ornate_metal", "roughness": 0.25, "metallic": 0.90},
        "skin": {"color": "#1b8a76", "accent": "#50d8b8", "pattern": "skin", "roughness": 0.52, "metallic": 0.10},
        "face": {"color": "#e8f0e6", "accent": "#137c6b", "pattern": "feather", "roughness": 0.44, "metallic": 0.08},
        "beak": {"color": "#e8c36a", "accent": "#8a5a18", "pattern": "claws", "roughness": 0.28, "metallic": 0.58},
        "eye": {"color": "#f2ead0", "accent": "#1c8a6e", "pattern": "eye", "roughness": 0.16},
        "pants": {"color": "#0e3a46", "accent": "#1f6272", "pattern": "fabric", "roughness": 0.52},
        "boots": {"color": "#123e4a", "accent": "#f2b441", "pattern": "leather", "roughness": 0.34, "metallic": 0.38},
        "sole": {"color": "#0e1a1e", "accent": "#24343a", "pattern": "generic", "roughness": 0.80},
        "belt": {"color": "#0e3b45", "accent": "#f2b441", "pattern": "leather", "roughness": 0.42, "metallic": 0.25},
        "socket": {"color": "#0b2d33", "accent": "#14505a", "pattern": "generic", "roughness": 0.55},
    },
    "look": {
        "head_type": "peacock", "head_feather": "feather_turq", "face": "face", "beak": "beak", "eye": "eye",
        "trim": "trim", "peacock_eye": "peacock_eye", "feather_gold": "feather_gold",
        "skin": "skin", "feather": "feather_turq", "feather_alt": "feather_emerald", "feather_sheen": "feather_emerald",
        "upper": "feather_turq", "pelvis": "pants", "pants": "pants", "thigh": "pants", "shin": "skin",
        "upper_arm": "feather_turq", "forearm": "feather_turq", "hand": "skin", "glove": "skin", "hand_style": "skin",
        "sleeve_style": "none", "bracer": "feather_emerald", "bracer_style": "armored",
        "armor": "feather_gold", "pauldron_style": "feather", "pauldron": "feather_turq", "pauldron_scale": 1.0,
        "spike": "feather_gold", "collar_style": "none",
        "belt": "belt", "buckle": "trim", "emblem": "peacock_eye", "gem": "peacock_eye", "pouch": "belt",
        "buckle_scale": 1.20,
        "skirt_style": "feather_skirt", "skirt": "feather_turq", "skirt_alt": "feather_emerald",
        "thigh_armor": "none", "leg_armor": "greave", "knee_guard": "feather_gold", "knee_guard_style": "plate",
        "knee_spike": False, "foot_type": "boot", "boots": "boots", "sole": "sole",
        "tail_body": "feather_turq", "tail_tuft": "feather_gold", "tail_style": "tuft",
        "cape_style": "none",
    },
}

if __name__ == "__main__":
    run_spec_cli(SPEC)
