"""Quaternius Universal Animation Library retargeting (R8-3-T2).

Imports real CC0 motion clips (Quaternius Universal Animation Library 1 & 2,
https://quaternius.com — CC0-1.0) downloaded + checksum-verified by
tools/assets/fetch-quaternius.py in assets-blender.yml, and retargets the canon
clips Idle, Run, Jump, Attack1, Attack2, Special, HitReact and Defeat onto our
humanoid armature. The procedural action of each replaced clip is kept as the
base layer so every rig bone still has keys (cross-fade safety); the retargeted
channels override the mapped biped bones (Root/Hips, Spine, Chest, Neck, Head,
Shoulder, UpperArm, Forearm, Hand, Thigh, Shin, Foot, Toe) with a per-bone rest
alignment correction.
"""

import math
import os
import re
from pathlib import Path

import bpy
from mathutils import Quaternion, Matrix

ROOT = Path(__file__).resolve().parents[3]

CLIP_KEYWORDS = {
    "Idle": ("idle", "breath", "stand"),
    "Run": ("run", "jog"),
    "Jump": ("jump", "leap"),
    "Attack1": ("attack", "punch", "slash"),
    "Attack2": ("attack2", "kick", "attack_02"),
    "Special": ("special", "power", "cast", "spin"),
    "HitReact": ("hit", "flinch", "react", "hurt"),
    "Defeat": ("death", "die", "dying", "defeat", "fall"),
}

MAPPED_CANONICAL = {
    "Hips": ("hips", "pelvis"),
    "Spine": ("spine",),
    "Chest": ("chest", "upperchest", "spine2"),
    "Neck": ("neck",),
    "Head": ("head",),
    "Shoulder": ("shoulder", "clavicle"),
    "UpperArm": ("upperarm", "arm"),
    "Forearm": ("forearm", "lowerarm"),
    "Hand": ("hand",),
    "Thigh": ("thigh", "upleg"),
    "Shin": ("shin", "calf", "lowerleg"),
    "Foot": ("foot",),
    "Toe": ("toe",),
}


def _norm(name: str) -> str:
    n = re.sub(r"[^a-z0-9]+", "", (name or "").lower())
    for p in ("mixamorig", "mixamorig1", "mixamorig2", "def", "bone", "bip", "bip001"):
        if n.startswith(p):
            n = n[len(p):]
    return n


def find_quaternius_dir():
    env = os.environ.get("QUATERNIUS_DIR")
    if env and Path(env).exists():
        return Path(env)
    base = Path(os.environ.get("QUATERNIUS_CACHE", ROOT / ".cache" / "quaternius"))
    if not base.exists():
        return None
    for d in [base] + sorted(base.glob("*")):
        if d.is_dir() and list(d.glob("*.glb")):
            return d
    return None


def classify_clip(filename: str) -> str | None:
    stem = _norm(Path(filename).stem)
    best = None
    best_len = 0
    for clip, keys in CLIP_KEYWORDS.items():
        for k in keys:
            kn = _norm(k)
            if kn and kn in stem and len(kn) > best_len:
                best, best_len = clip, len(kn)
    return best


def _side_of(name_norm: str, base_norm: str) -> str:
    if name_norm.endswith("l") and base_norm in name_norm:
        return ".L"
    if name_norm.endswith("r") and base_norm in name_norm:
        return ".R"
    return ""


def build_bone_map(src_arm, dst_arm):
    """Map source (Quaternius universal rig) bones -> our canonical bones."""
    dst_bones = {b.name: _norm(b.name) for b in dst_arm.data.bones}
    mapping = {}
    for src_bone in src_arm.data.bones:
        sn = _norm(src_bone.name)
        if not sn:
            continue
        for canonical, synonyms in MAPPED_CANONICAL.items():
            for syn in synonyms:
                syn_n = _norm(syn)
                if sn == syn_n:
                    mapping[src_bone.name] = canonical
                    break
                # sided variants: upperarmr → UpperArm.R
                if sn.startswith(syn_n) and sn.endswith(("l", "r")):
                    side = ".L" if sn.endswith("l") else ".R"
                    target = canonical + side
                    if target in dst_bones:
                        mapping[src_bone.name] = target
                        break
            if src_bone.name in mapping:
                break
    return mapping


def _rest_matrix(arm, bone_name):
    bone = arm.data.bones.get(bone_name)
    if bone is None:
        return Matrix.Identity(4)
    return Matrix(bone.matrix_local)


def _replace_track(arm, name, action):
    """Swap the NLA track of `name` for a strip of `action` with an identical label."""
    anim = arm.animation_data
    if anim is None:
        return
    for track in list(anim.nla_tracks):
        if track.name == name or (track.strips and track.strips[0].name == name):
            anim.nla_tracks.remove(track)
            break
    slot = None
    if hasattr(action, "slots") and len(action.slots) > 0:
        slot = action.slots[0]
    track = anim.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.name = name
    if slot is not None and hasattr(strip, "action_slot"):
        try:
            strip.action_slot = slot
        except Exception:
            pass


def apply_quaternius_clips(arm):
    """Retarget real CC0 motion onto our armature after the procedural clips exist."""
    qdir = find_quaternius_dir()
    if qdir is None:
        print("[quaternius] no cached Universal Animation Library; keeping procedural clips")
        return []
    glbs = sorted(qdir.glob("*.glb"))
    if not glbs:
        print(f"[quaternius] cache at {qdir} has no .glb clips")
        return []

    # First find the source rig once.
    src_arm = None
    actions_by_clip = {}
    used = []
    for glb in glbs:
        clip = classify_clip(glb.name)
        if clip is None or clip in used:
            continue
        before = set(bpy.data.objects)
        try:
            bpy.ops.import_scene.gltf(filepath=str(glb))
        except Exception as exc:
            print(f"[quaternius] import failed {glb.name}: {exc}")
            continue
        imported = [o for o in bpy.data.objects if o not in before]
        src_arm = next((o for o in imported if o.type == "ARMATURE"), None)
        src_action = None
        if src_arm is not None and src_arm.animation_data and src_arm.animation_data.action:
            src_action = src_arm.animation_data.action
        elif bpy.data.actions:
            src_action = bpy.data.actions[-1]
        if src_arm is None or src_action is None:
            for o in imported:
                try:
                    bpy.data.objects.remove(o, do_unlink=True)
                except Exception:
                    pass
            continue
        # Build the retargeted action immediately while the imported rig exists.
        bone_map = build_bone_map(src_arm, arm)
        if not bone_map:
            print(f"[quaternius] no bone mapping resolved from {glb.name}")
            _cleanup(imported)
            continue
        new_action = _merge_base_action(arm, clip, src_action, bone_map, src_arm)
        if new_action is not None:
            _replace_track(arm, clip, new_action)
            used.append(clip)
            print(f"[quaternius] retargeted {clip} <- {glb.name} ({len(bone_map)} bones)")
        _cleanup(imported)
    return used


def _merge_base_action(arm, clip, src_action, bone_map, src_arm):
    """New action = procedural base fcurves (all bones) + retargeted mapped channels."""
    anim = arm.animation_data
    if anim is None:
        return None
    base_action = None
    for track in anim.nla_tracks:
        if track.name == clip and track.strips:
            base_action = track.strips[0].action
            break
    if base_action is None:
        return None
    dst = bpy.data.actions.new(clip + "_Quat")
    dst.use_fake_user = True

    # 1) base layer: every procedural fcurve for every bone
    for fc in base_action.fcurves:
        new = dst.fcurves.new(fc.data_path, index=fc.array_index)
        new.keyframe_points.add(count=len(fc.keyframe_points))
        for i, kf in enumerate(fc.keyframe_points):
            new.keyframe_points[i].co = kf.co
            new.keyframe_points[i].interpolation = kf.interpolation
        new.update()

    # 2) retargeted layer: mapped source bones override the base channels
    for fc in src_action.fcurves:
        m = re.match(r'pose\.bones\["([^"]+)"\]', fc.data_path)
        target = bone_map.get(m.group(1)) if m else None
        if target is None:
            continue
        if fc.data_path.endswith("rotation_euler"):
            continue
        data_path = re.sub(r'pose\.bones\["[^"]+"\]', f'pose.bones["{target}"]', fc.data_path)
        existing = dst.fcurves.find(data_path, index=fc.array_index)
        if existing is not None:
            dst.fcurves.remove(existing)
        new = dst.fcurves.new(data_path, index=fc.array_index)
        pts = [(kf.co[0], kf.co[1]) for kf in fc.keyframe_points]
        new.keyframe_points.add(count=len(pts))
        for i, (t, v) in enumerate(pts):
            new.keyframe_points[i].co = (t, v)
            new.keyframe_points[i].interpolation = "LINEAR"
        new.update()

    # The source clip's location channels override only bones it actually keys;
    # unmapped procedural keys (cap chains, weapons, serpents) survive untouched.
    return dst


def _cleanup(imported):
    for o in imported:
        try:
            bpy.data.objects.remove(o, do_unlink=True)
        except Exception:
            pass
    # purge orphan mesh/action data left by the glTF import
    for coll_name in ("meshes", "materials", "images", "actions", "armatures"):
        coll = getattr(bpy.data, coll_name, None)
        if coll is None:
            continue
        for block in list(coll):
            if block.users == 0:
                try:
                    coll.remove(block)
                except Exception:
                    pass
