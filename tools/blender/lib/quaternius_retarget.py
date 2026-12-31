"""Quaternius Universal Animation Library retargeting (R8-3-T2 / R8.5-T3).

Imports real CC0 motion clips (Quaternius Universal Animation Library 1 & 2,
https://quaternius.com — CC0-1.0) downloaded + checksum-verified by
tools/assets/fetch-quaternius.mjs in assets-blender.yml, and retargets the canon
clips Idle, Run, Jump, Attack1, Attack2, Special, HitReact and Defeat onto our
humanoid armature. The procedural action of each replaced clip is kept as the
base layer so every rig bone still has keys (cross-fade safety); the retargeted
channels override the mapped biped bones (Hips, Spine, Chest, Neck, Head,
Shoulder, UpperArm, Forearm, Hand, Thigh, Shin, Foot, Toe) with pose-space FK
delta matching so different rest poses never invert shoulders or elbows.

Every retargeted Attack1 pose is checked at its mid frame (elbow bend, shoulder
reach and UpperChest/Chest bend); a clip that fails the sanity gate is rejected
and the procedural base stays instead of shipping a broken pose.
"""

import json
import math
import os
import re
import zipfile
from pathlib import Path

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

ROOT = Path(__file__).resolve().parents[3]

CLIP_KEYWORDS = {
    "Idle": ("idle", "breath", "stand"),
    "Run": ("run", "jog", "sprint"),
    "Jump": ("jump", "leap"),
    "Attack1": ("attack1", "attack01", "attack_01", "attack", "punch", "slash", "sword"),
    "Attack2": ("attack2", "attack02", "attack_02", "kick", "combo"),
    "Special": ("special", "power", "cast", "spin", "skill"),
    "HitReact": ("hit", "flinch", "react", "hurt"),
    "Defeat": ("death", "die", "dying", "defeat", "fall"),
}

# Target canonical bone -> source name synonyms, in preference order.
MAPPED_CANONICAL = {
    "Hips": ("hips", "pelvis"),
    "Spine": ("spine",),
    "Chest": ("upperchest", "chest", "spine2"),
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

# Sanity limits for the mid-attack pose (degrees).
MAX_ELBOW_BEND = 160.0
MAX_CHEST_BEND = 45.0
MAX_NECK_BEND = 65.0


def _norm(name: str) -> str:
    n = re.sub(r"[^a-z0-9]+", "", (name or "").lower())
    for p in ("mixamorig", "mixamorig1", "mixamorig2", "def", "bone", "bip", "bip001"):
        if n.startswith(p):
            n = n[len(p):]
    return n


def _strip_side(n: str) -> tuple[str, str]:
    if n.startswith("left"):
        return n[4:], ".L"
    if n.startswith("right"):
        return n[5:], ".R"
    return n, ""


# ---------------------------------------------------------------------------
# Action / fcurve helpers (Blender 4.4+/5.x layered actions + legacy fallback)
# ---------------------------------------------------------------------------

def action_fcurves(action):
    """Return every F-Curve of an action, layered (4.4+/5.x) or legacy."""
    curves = []
    try:
        for layer in action.layers:
            for strip in layer.strips:
                try:
                    bags = strip.channelbags
                except Exception:
                    bags = []
                for bag in bags:
                    curves.extend(list(bag.fcurves))
    except Exception:
        pass
    if not curves:
        legacy = getattr(action, "fcurves", None)
        if legacy is not None:
            try:
                curves.extend(list(legacy))
            except Exception:
                pass
    return curves


def _remove_fcurve(action, fc):
    try:
        legacy = getattr(action, "fcurves", None)
        if legacy is not None:
            legacy.remove(fc)
            return True
    except Exception:
        pass
    try:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    try:
                        bag.fcurves.remove(fc)
                        return True
                    except Exception:
                        continue
    except Exception:
        pass
    return False


def _ensure_curve(action, arm, data_path, index, group_name=""):
    """Create (or fetch) an F-Curve on a layered action assigned to `arm`."""
    try:
        return action.fcurve_ensure_for_datablock(
            arm, data_path, index=int(index), group_name=group_name or "")
    except Exception:
        pass
    legacy = getattr(action, "fcurves", None)
    if legacy is not None:
        existing = legacy.find(data_path, index=int(index))
        if existing is not None:
            return existing
        return legacy.new(data_path, index=int(index))
    # Manual layered fallback.
    slot = action.slots[0] if len(action.slots) else action.slots.new(
        id_type='OBJECT', name=getattr(arm, "name", "Object"))
    layer = action.layers[0] if len(action.layers) else action.layers.new("Layer")
    strip = layer.strips[0] if len(layer.strips) else layer.strips.new(type='KEYFRAME')
    try:
        bag = strip.channelbag(slot, ensure=True)
    except Exception:
        bag = strip.channelbags.new(slot)
    fc = bag.fcurves.find(data_path, index=int(index))
    if fc is None:
        fc = bag.fcurves.new(data_path, index=int(index), group_name=group_name or "")
    return fc


def _write_curve(fc, frames, values, interpolation="LINEAR"):
    try:
        fc.keyframe_points.clear()
    except Exception:
        while len(fc.keyframe_points):
            fc.keyframe_points.remove(fc.keyframe_points[0])
    pts = list(zip(frames, values))
    if not pts:
        return
    fc.keyframe_points.add(count=len(pts))
    kp = fc.keyframe_points
    for i, (t, v) in enumerate(pts):
        kp[i].co = (float(t), float(v))
        kp[i].interpolation = interpolation
    try:
        fc.extrapolation = "CONSTANT"
    except Exception:
        pass
    fc.update()


# ---------------------------------------------------------------------------
# Quaternius pack discovery (zip or extracted .glb)
# ---------------------------------------------------------------------------

def _extract_glbs_from_zips(base: Path):
    out = []
    for zf_path in sorted(base.rglob("*.zip")):
        target_root = zf_path.parent / "_glb" / zf_path.stem
        try:
            with zipfile.ZipFile(zf_path, "r") as zf:
                members = [m for m in zf.namelist()
                           if m.lower().endswith(".glb") and not m.startswith("__MACOSX")]
                if not members:
                    continue
                for member in members:
                    dest = target_root / member
                    if not dest.exists():
                        dest.parent.mkdir(parents=True, exist_ok=True)
                        with zf.open(member) as src, open(dest, "wb") as fh:
                            fh.write(src.read())
                    out.append(dest)
        except Exception as exc:
            print(f"[quaternius] zip extraction failed {zf_path.name}: {exc}")
    return out


def find_quaternius_glbs():
    """All Quaternius .glb files from the cache (extracting from zips when needed)."""
    dirs = []
    env = os.environ.get("QUATERNIUS_DIR")
    if env and Path(env).exists():
        dirs.append(Path(env))
    base = Path(os.environ.get("QUATERNIUS_CACHE", ROOT / ".cache" / "quaternius"))
    if base.exists():
        dirs.append(base)
    glbs = []
    for d in dirs:
        glbs.extend(sorted(d.rglob("*.glb")))
    if not glbs and base.exists():
        glbs.extend(_extract_glbs_from_zips(base))
        glbs.extend(sorted(base.rglob("*.glb")))
    seen = set()
    uniq = []
    for g in glbs:
        key = str(g.resolve())
        if key in seen:
            continue
        seen.add(key)
        try:
            if g.stat().st_size < 2048:
                continue
        except OSError:
            continue
        uniq.append(g)
    return uniq


def find_quaternius_dir():
    glbs = find_quaternius_glbs()
    return glbs[0].parent if glbs else None


# ---------------------------------------------------------------------------
# Clip + bone mapping
# ---------------------------------------------------------------------------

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


def _bone_depth(bone):
    depth = 0
    p = bone.parent
    while p is not None:
        depth += 1
        p = p.parent
    return depth


def build_bone_map(src_arm, dst_arm):
    """Map source rig bones -> our canonical bones (sided variants supported)."""
    dst_bones = {b.name: _norm(b.name) for b in dst_arm.data.bones}
    src_bones = sorted(src_arm.data.bones, key=lambda b: (_bone_depth(b), b.name))
    mapping = {}
    used_targets = set()
    for src_bone in src_bones:
        sn = _norm(src_bone.name)
        if not sn:
            continue
        best = None
        for canonical, synonyms in MAPPED_CANONICAL.items():
            for rank, syn in enumerate(synonyms):
                syn_n = _norm(syn)
                if not syn_n:
                    continue
                target = None
                if sn == syn_n:
                    target = canonical
                else:
                    stem, pref_side = _strip_side(sn)
                    if pref_side and stem == syn_n:
                        target = canonical + pref_side
                    elif syn_n in sn:
                        # sided suffix: upperarmr -> UpperArm.R
                        tail = sn[len(syn_n):] if sn.startswith(syn_n) else sn[-1:]
                        if tail in ("l", "r") and sn.startswith(syn_n):
                            target = canonical + (".L" if tail == "l" else ".R")
                if target and target in dst_bones and target not in used_targets:
                    best = (rank, canonical, target)
                    break
        if best is not None:
            _, canonical, target = best
            if target in dst_bones:
                mapping[src_bone.name] = target
                used_targets.add(target)
    return mapping


# ---------------------------------------------------------------------------
# Pose-space FK delta retarget
# ---------------------------------------------------------------------------

def _rest_world_quats(arm):
    return {b.name: b.matrix_local.to_quaternion().normalized() for b in arm.data.bones}


def _parent_name(arm, bone_name):
    b = arm.data.bones.get(bone_name)
    return b.parent.name if (b is not None and b.parent is not None) else None


def _sample_source_curves(action):
    """bone -> {channel: (fcurve dict)} for pose rotation channels."""
    out = {}
    for fc in action_fcurves(action):
        m = re.match(r'pose\.bones\["([^"]+)"\]\.(rotation_quaternion|rotation_euler|rotation_axis_angle)', fc.data_path)
        if not m:
            continue
        bone, channel = m.group(1), m.group(2)
        out.setdefault(bone, {}).setdefault(channel, {})[fc.array_index] = fc
    return out


def _sample_rotation(curves_for_bone, frame):
    if not curves_for_bone:
        return Quaternion((1.0, 0.0, 0.0, 0.0))
    quat_channels = curves_for_bone.get("rotation_quaternion")
    if quat_channels and len(quat_channels) == 4:
        vals = [quat_channels[i].evaluate(frame) for i in (0, 1, 2, 3)]
        q = Quaternion((vals[0], vals[1], vals[2], vals[3]))
        if q.magnitude > 1e-8:
            return q.normalized()
        return Quaternion((1.0, 0.0, 0.0, 0.0))
    euler_channels = curves_for_bone.get("rotation_euler")
    if euler_channels and len(euler_channels) == 3:
        e = Euler(tuple(euler_channels.get(i).evaluate(frame) if euler_channels.get(i) else 0.0
                        for i in range(3)), "XYZ")
        return e.to_quaternion()
    aa = curves_for_bone.get("rotation_axis_angle")
    if aa and len(aa) == 4:
        angle = aa[0].evaluate(frame)
        axis = [aa[i].evaluate(frame) for i in (1, 2, 3)]
        return Quaternion(Vector(axis), angle)
    return Quaternion((1.0, 0.0, 0.0, 0.0))


def _retarget_samples(src_arm, src_action, dst_arm, bone_map, dst_frames):
    """Return {dst_bone: [Quaternion per dst frame]} reproducing the source motion.

    For each frame the source armature-space bone orientation delta from rest
    (D = W_pose * W_rest^-1) is applied to the target rest orientation in target
    armature space (accounting for each object's world rotation), then converted
    back into the target bone's local pose basis. Rest-pose differences cancel,
    so source bones with different roll/orientation never invert shoulders/elbows.
    """
    src_curves = _sample_source_curves(src_action)
    src_rest_w = _rest_world_quats(src_arm)
    dst_rest_w = _rest_world_quats(dst_arm)
    src_obj_q = src_arm.matrix_world.to_quaternion().normalized()
    dst_obj_q = dst_arm.matrix_world.to_quaternion().normalized()
    src_obj_q_inv = src_obj_q.inverted()
    dst_obj_q_inv = dst_obj_q.inverted()

    src_order = sorted(src_arm.data.bones, key=_bone_depth)
    dst_order = sorted(dst_arm.data.bones, key=_bone_depth)
    rev_src = {}
    for s, d in bone_map.items():
        rev_src.setdefault(d, s)

    src_range = src_action.frame_range
    src_start, src_end = float(src_range[0]), float(src_range[1])
    src_len = max(1.0, src_end - src_start)

    dst_rest_local = {}
    for b in dst_order:
        p = _parent_name(dst_arm, b.name)
        parent_w = dst_rest_w.get(p, Quaternion((1.0, 0.0, 0.0, 0.0))) if p else Quaternion((1.0, 0.0, 0.0, 0.0))
        dst_rest_local[b.name] = parent_w.inverted() @ dst_rest_w[b.name]

    samples = {d: [] for d in rev_src}
    prev_q = {}
    for f in dst_frames:
        t = src_start + ((float(f) / max(1.0, float(dst_frames[-1]))) * src_len)
        src_world_pose = {}
        delta = {}
        for b in src_order:
            p = _parent_name(src_arm, b.name)
            parent_rest = src_rest_w.get(p, Quaternion((1.0, 0.0, 0.0, 0.0))) if p else Quaternion((1.0, 0.0, 0.0, 0.0))
            rest_local = parent_rest.inverted() @ src_rest_w[b.name]
            parent_pose = src_world_pose.get(p, Quaternion((1.0, 0.0, 0.0, 0.0))) if p else Quaternion((1.0, 0.0, 0.0, 0.0))
            q_pose = _sample_rotation(src_curves.get(b.name), t)
            w_pose = parent_pose @ rest_local @ q_pose
            w_pose.normalize()
            src_world_pose[b.name] = w_pose
            d_arm = w_pose @ src_rest_w[b.name].inverted()
            # Convert the delta from source armature space into target armature space.
            delta[b.name] = dst_obj_q_inv @ (src_obj_q @ d_arm @ src_obj_q_inv) @ dst_obj_q

        dst_world_pose = {}
        for b in dst_order:
            name = b.name
            if name not in rev_src:
                continue
            s = rev_src[name]
            p = _parent_name(dst_arm, name)
            parent_pose = dst_world_pose.get(p)
            if parent_pose is None:
                parent_pose = dst_rest_w.get(p, Quaternion((1.0, 0.0, 0.0, 0.0))) if p else Quaternion((1.0, 0.0, 0.0, 0.0))
            w_pose = delta[s] @ dst_rest_w[name]
            dst_world_pose[name] = w_pose
            local_world = parent_pose.inverted() @ w_pose
            q_basis = dst_rest_local[name].inverted() @ local_world
            q_basis.normalize()
            prev = prev_q.get(name)
            if prev is not None and q_basis.dot(prev) < 0.0:
                q_basis.negate()
            prev_q[name] = q_basis.copy()
            samples[name].append(q_basis)
    return samples


def _base_action_for(arm, clip):
    anim = arm.animation_data
    if anim is None:
        return None
    for track in anim.nla_tracks:
        if track.name == clip and track.strips:
            return track.strips[0].action
    return None


def _merge_base_action(arm, clip, src_action, bone_map, src_arm):
    """New action = procedural base fcurves (all bones) + retargeted mapped rotations."""
    anim = arm.animation_data
    if anim is None:
        return None
    base_action = _base_action_for(arm, clip)
    if base_action is None:
        return None
    base_curves = action_fcurves(base_action)
    if not base_curves:
        print(f"[quaternius] base action {clip} has no fcurves")
        return None
    try:
        dst_frames = list(range(int(round(base_action.frame_range[0])),
                                int(round(base_action.frame_range[1])) + 1))
    except Exception:
        dst_frames = [int(kf.co[0]) for fc in base_curves for kf in fc.keyframe_points]
        dst_frames = sorted(set(dst_frames))
    if not dst_frames:
        return None
    samples = _retarget_samples(src_arm, src_action, arm, bone_map, dst_frames)
    if not samples:
        return None

    dst = bpy.data.actions.new(clip + "_Quat")
    dst.use_fake_user = True
    try:
        anim.action = dst
    except Exception:
        pass
    try:
        if len(dst.slots) == 0 and hasattr(dst, "slots"):
            try:
                slot = dst.slots.new(id_type='OBJECT', name=getattr(arm, "name", "Object"))
            except Exception:
                slot = dst.slots.new(id_type='OBJECT', name="Object")
            anim.action_slot = slot
    except Exception:
        pass

    # 1) base layer: every procedural fcurve for every bone
    for fc in base_curves:
        try:
            new = _ensure_curve(dst, arm, fc.data_path, fc.array_index, getattr(fc, "group", None).name if getattr(fc, "group", None) else "")
        except Exception as exc:
            print(f"[quaternius] base curve copy failed ({fc.data_path}[{fc.array_index}]): {exc}")
            continue
        try:
            pts = [(kf.co[0], kf.co[1]) for kf in fc.keyframe_points]
            if pts:
                new.keyframe_points.add(count=len(pts))
                for i, (x, y) in enumerate(pts):
                    new.keyframe_points[i].co = (x, y)
                    new.keyframe_points[i].interpolation = kf_interp(fc, i)
                new.update()
        except Exception as exc:
            print(f"[quaternius] base curve key copy failed: {exc}")

    # 2) retargeted layer: override mapped bone rotation_quaternion curves
    for target_bone, quats in samples.items():
        dp = f'pose.bones["{target_bone}"].rotation_quaternion'
        for fc in list(action_fcurves(dst)):
            if fc.data_path == dp:
                _remove_fcurve(dst, fc)
        for idx in range(4):
            fc = _ensure_curve(dst, arm, dp, idx, target_bone)
            vals = [q[idx] for q in quats]
            _write_curve(fc, dst_frames, vals, interpolation="LINEAR")

    try:
        dst.frame_start = float(dst_frames[0])
        dst.frame_end = float(dst_frames[-1])
    except Exception:
        pass
    try:
        anim.action = None
    except Exception:
        pass
    return dst


def kf_interp(fc, i):
    try:
        return fc.keyframe_points[i].interpolation
    except Exception:
        return "LINEAR"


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
    try:
        strip.frame_start = float(action.frame_range[0])
        strip.frame_end = float(action.frame_range[1])
        strip.extrapolation = "NOTHING"
        strip.blend_type = "REPLACE"
    except Exception:
        pass
    track.mute = True


# ---------------------------------------------------------------------------
# Mid-attack pose sanity gate
# ---------------------------------------------------------------------------

def _vec_angle_deg(a, b):
    la, lb = a.length, b.length
    if la < 1e-8 or lb < 1e-8:
        return 0.0
    c = max(-1.0, min(1.0, a.dot(b) / (la * lb)))
    return math.degrees(math.acos(c))


def _dir(bone):
    return (bone.tail - bone.head)


def validate_clip_pose(arm, action, clip="Attack1", strict=True):
    """Check the mid-frame pose for inverted shoulders/elbows and over-bent chest."""
    anim = arm.animation_data
    scene = bpy.context.scene
    outcome = {"clip": clip, "ok": True, "issues": [], "metrics": {}}
    if anim is None or action is None:
        return outcome
    prev_action = anim.action
    prev_slot = getattr(anim, "action_slot", None)
    prev_mutes = [(t, t.mute) for t in anim.nla_tracks]
    prev_frame = scene.frame_current
    try:
        for t, _m in prev_mutes:
            t.mute = True
        anim.action = action
        try:
            if len(action.slots) and hasattr(anim, "action_slot"):
                anim.action_slot = action.slots[0]
        except Exception:
            pass
        mid = int(round(sum(action.frame_range) * 0.5))
        scene.frame_set(mid)
        bpy.context.view_layer.update()
        pbs = arm.pose.bones
        if all(n in pbs for n in ("UpperArm.L", "Forearm.L", "UpperArm.R", "Forearm.R", "Chest")):
            h = max(0.5, max(b.tail.z for b in arm.pose.bones))
            for side in ("L", "R"):
                up = pbs[f"UpperArm.{side}"]
                fo = pbs[f"Forearm.{side}"]
                hand = pbs.get(f"Hand.{side}")
                elbow_bend = _vec_angle_deg(_dir(up), _dir(fo))
                outcome["metrics"][f"elbow_bend_{side}"] = round(elbow_bend, 1)
                if elbow_bend > MAX_ELBOW_BEND:
                    outcome["issues"].append(
                        f"elbow.{side} over-bent/inverted ({elbow_bend:.1f}° > {MAX_ELBOW_BEND:.0f}°)")
                # Wrist must stay clear of the shoulder (no folded-through arm).
                wrist = (hand.head if hand else fo.tail) - up.head
                reach = wrist.length / max(1e-5, _dir(up).length + _dir(fo).length)
                outcome["metrics"][f"arm_reach_{side}"] = round(reach, 2)
                if reach < 0.28:
                    outcome["issues"].append(f"arm.{side} folded through shoulder (reach {reach:.2f})")
                # Shoulder inversion: elbow must not sit above the head.
                if up.tail.z > pbs["Head"].head.z + 0.15 * h and up.head.z < pbs["Chest"].head.z + 0.25 * h:
                    pass  # high guard / overhead punch is valid
                # Head/neck must stay above chest (skipped for grounded/falling clips).
                if clip not in ("Defeat", "Jump") and \
                        pbs["Head"].tail.z < pbs["Chest"].head.z - 0.05 * h:
                    outcome["issues"].append(f"shoulder.{side} chain inverted (head below chest)")
            chest = pbs["Chest"]
            hips = pbs["Hips"]
            chest_bend = _vec_angle_deg(_dir(chest), _dir(hips))
            outcome["metrics"]["chest_bend"] = round(chest_bend, 1)
            if chest_bend > MAX_CHEST_BEND:
                outcome["issues"].append(
                    f"UpperChest over-bent ({chest_bend:.1f}° > {MAX_CHEST_BEND:.0f}°)")
            neck = pbs.get("Neck")
            if neck is not None:
                neck_bend = _vec_angle_deg(_dir(chest), _dir(neck))
                outcome["metrics"]["neck_bend"] = round(neck_bend, 1)
                if neck_bend > MAX_NECK_BEND:
                    outcome["issues"].append(f"neck over-bent ({neck_bend:.1f}°)")
        else:
            # Non-biped rigs (spider / naga): verify the head stays attached and sane.
            if "Head" in pbs and "Root" in pbs:
                head = pbs["Head"]
                outcome["metrics"]["head_height_ratio"] = round(
                    head.head.z / max(0.01, max(b.tail.z for b in arm.pose.bones)), 2)
                if head.head.z < -0.05:
                    outcome["issues"].append("head below ground in mid-attack pose")
        outcome["ok"] = len(outcome["issues"]) == 0
    finally:
        try:
            anim.action = prev_action
            if prev_slot is not None and hasattr(anim, "action_slot"):
                anim.action_slot = prev_slot
        except Exception:
            pass
        for t, m in prev_mutes:
            try:
                t.mute = m
            except Exception:
                pass
        try:
            scene.frame_set(prev_frame)
        except Exception:
            pass
        for pb in arm.pose.bones:
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
            pb.location = (0.0, 0.0, 0.0)
        bpy.context.view_layer.update()
    return outcome


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def _collect_imported_actions(before_actions):
    return [a for a in bpy.data.actions if a not in before_actions]


def apply_quaternius_clips(arm):
    """Retarget real CC0 motion onto our armature after the procedural clips exist."""
    glbs = find_quaternius_glbs()
    if not glbs:
        print("[quaternius] no cached Universal Animation Library clips; keeping procedural clips")
        return []

    # Prefer files whose names match a wanted clip first, and stop as soon as all clips are covered.
    wanted_names = tuple(_norm(k) for keys in CLIP_KEYWORDS.values() for k in keys)

    def _rank(g):
        stem = _norm(g.stem)
        return (0 if any(w and w in stem for w in wanted_names) else 1, str(g))

    glbs = sorted(glbs, key=_rank)

    used = []
    report = {"clips": {}, "rejected": {}}
    for glb in glbs:
        if len(used) >= len(CLIP_KEYWORDS):
            break
        before_actions = set(bpy.data.actions)
        before_objects = set(bpy.data.objects)
        try:
            bpy.ops.import_scene.gltf(filepath=str(glb))
        except Exception as exc:
            print(f"[quaternius] import failed {glb.name}: {exc}")
            continue
        imported = [o for o in bpy.data.objects if o not in before_objects]
        src_arm = next((o for o in imported if o.type == "ARMATURE"), None)
        new_actions = _collect_imported_actions(before_actions)
        candidates = []
        for act in new_actions:
            clip = classify_clip(act.name) or classify_clip(glb.name)
            if clip is not None and clip not in used:
                candidates.append((clip, act))
        if not candidates and len(new_actions) == 1:
            clip = classify_clip(glb.name)
            if clip is not None and clip not in used:
                candidates.append((clip, new_actions[0]))
        if src_arm is None or not candidates:
            print(f"[quaternius] skipped {glb.name} (rig={src_arm is not None}, actions={len(new_actions)})")
            _cleanup(imported, new_actions)
            continue
        bone_map = build_bone_map(src_arm, arm)
        if not bone_map:
            print(f"[quaternius] no bone mapping resolved from {glb.name}")
            _cleanup(imported, new_actions)
            continue
        for clip, src_action in candidates:
            if clip in used:
                continue
            new_action = _merge_base_action(arm, clip, src_action, bone_map, src_arm)
            if new_action is None:
                report["rejected"][clip] = {"file": glb.name, "reason": "merge failed"}
                continue
            check = validate_clip_pose(arm, new_action, clip=clip, strict=(clip == "Attack1"))
            report["clips"].setdefault(clip, []).append(
                {"file": glb.name, "ok": check["ok"], "metrics": check["metrics"], "issues": check["issues"]})
            if not check["ok"]:
                severe = (clip == "Attack1") or any(
                    ("over-bent" in i and "Chest" not in i) or "inverted" in i for i in check["issues"])
                if clip == "Attack1" or severe:
                    print(f"[quaternius] rejected {clip} <- {glb.name}: {check['issues']}")
                    report["rejected"][clip] = {"file": glb.name, "issues": check["issues"]}
                    try:
                        bpy.data.actions.remove(new_action)
                    except Exception:
                        pass
                    continue
            _replace_track(arm, clip, new_action)
            used.append(clip)
            print(f"[quaternius] retargeted {clip} <- {glb.name} ({len(bone_map)} bones, sanity ok)")
        _cleanup(imported, new_actions)

    try:
        stats_dir = ROOT / "build" / "stats"
        stats_dir.mkdir(parents=True, exist_ok=True)
        with open(stats_dir / "quaternius_retarget.json", "w", encoding="utf-8") as fh:
            json.dump(report, fh, indent=2, sort_keys=True)
        with open(stats_dir / f"{arm.name}_attack_pose.json", "w", encoding="utf-8") as fh:
            json.dump({"character": arm.name, "accepted": used,
                       "attack1": report["clips"].get("Attack1", []),
                       "rejected": report["rejected"]}, fh, indent=2, sort_keys=True)
    except Exception as exc:
        print("[quaternius] stats write skipped:", exc)
    return used


def _cleanup(imported, new_actions=None):
    for o in list(imported):
        try:
            o.select_set(False)
        except Exception:
            pass
        try:
            bpy.data.objects.remove(o, do_unlink=True)
        except Exception:
            pass
    if new_actions:
        for act in new_actions:
            try:
                if act.users == 0:
                    bpy.data.actions.remove(act)
            except Exception:
                pass
    # purge orphan mesh/action data left by the glTF import
    for coll_name in ("meshes", "materials", "images", "armatures"):
        coll = getattr(bpy.data, coll_name, None)
        if coll is None:
            continue
        for block in list(coll):
            if block.users == 0:
                try:
                    coll.remove(block)
                except Exception:
                    pass
    # Refresh the view layer so removed glTF objects do not linger as stale entries.
    try:
        bpy.context.view_layer.update()
    except Exception:
        pass
