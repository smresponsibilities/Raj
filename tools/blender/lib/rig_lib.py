"""Armature construction, skinning helpers and the assets/raw hybrid import hook."""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from geom_lib import V, clamp, smoothstep, catmull_rom


ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = 30
    scene.render.fps_base = 1.0
    try:
        scene.unit_settings.system = "METRIC"
        scene.unit_settings.scale_length = 1.0
    except Exception:
        pass
    return scene


def create_armature(name, bone_specs):
    arm_data = bpy.data.armatures.new(name + "_RigData")
    arm_obj = bpy.data.objects.new(name + "_Rig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    arm_obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    ebones = {}
    for spec in bone_specs:
        eb = arm_data.edit_bones.new(spec["name"])
        head = Vector(spec["head"])
        tail = Vector(spec["tail"])
        if (tail - head).length < 1e-4:
            tail = head + Vector((0.0, 0.0, 0.02))
        eb.head = head
        eb.tail = tail
        eb.use_deform = True
        eb.roll = float(spec.get("roll", 0.0))
        if spec.get("parent"):
            ebones[spec["name"]] = eb
    for spec in bone_specs:
        if spec.get("parent"):
            eb = arm_data.edit_bones.get(spec["name"])
            parent = arm_data.edit_bones.get(spec["parent"])
            if eb is not None and parent is not None:
                eb.parent = parent
                eb.use_connect = bool(spec.get("connect", False))
    bpy.ops.object.mode_set(mode="OBJECT")
    arm_obj.show_in_front = True
    arm_data.display_type = "OCTAHEDRAL"
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm_obj


def _extra_rig(spec, L):
    """Create extra appendage bones requested in spec['extras'] and record rest geometry landmarks."""
    H = L["H"]
    b = spec.get("body", {})
    sx = L["shoulder_w"]
    hx = L["hip_w"]
    back_y = L["back_y"]
    chest_z = L["chest_z"]
    chest_top = L["chest_top_z"]
    pelvis_z = L["pelvis_z"]
    extras = spec.get("extras", [])
    out_bones = []
    L["extras"] = {}

    if "cape" in extras:
        chains = []
        for suffix, offx in (("C", 0.0), ("L", sx * 0.55), ("R", -sx * 0.55)):
            p0 = V(offx * 0.75, back_y * 0.82, chest_top - 0.015 * H)
            p1 = V(offx * 1.05, back_y * 1.20 + 0.015 * H, chest_top - 0.10 * H)
            p2 = V(offx * 1.28, back_y * 1.20 + 0.050 * H, chest_top - 0.23 * H)
            p3 = V(offx * 1.42, back_y * 1.20 + 0.105 * H, max(0.10 * H, chest_top - 0.39 * H))
            pts = [p0, p1, p2, p3]
            chains.append({"suffix": suffix, "points": pts})
            parent = "Chest"
            for i in range(3):
                name = f"Cape{i + 1}.{suffix}"
                out_bones.append({"name": name, "head": pts[i], "tail": pts[i + 1], "parent": parent})
                parent = name
        L["extras"]["cape"] = chains

    if "wing" in extras:
        wings = {}
        for side, sign in (("L", 1.0), ("R", -1.0)):
            p0 = V(sign * sx * 0.55, back_y * 0.92, chest_top - 0.01 * H)
            p1 = V(p0.x + sign * sx * 0.52, p0.y + 0.028 * H, p0.z - 0.075 * H)
            p2 = V(p1.x + sign * sx * 0.22, p1.y + 0.044 * H, p1.z - 0.135 * H)
            p3 = V(p2.x - sign * sx * 0.02, p2.y + 0.035 * H, p2.z - 0.185 * H)
            pts = [p0, p1, p2, p3]
            wings[side] = pts
            out_bones.append({"name": f"Wing1.{side}", "head": pts[0], "tail": pts[1], "parent": "Chest"})
            out_bones.append({"name": f"Wing2.{side}", "head": pts[1], "tail": pts[2], "parent": f"Wing1.{side}"})
            out_bones.append({"name": f"Wing3.{side}", "head": pts[2], "tail": pts[3], "parent": f"Wing2.{side}"})
        L["extras"]["wings"] = wings

    if "fan" in extras:
        root = V(0.0, back_y * 0.92, pelvis_z + 0.025 * H)
        feathers = []
        for i in range(9):
            a = math.radians(((i - 4) / 4.0) * 58.0)
            length = (0.52 - 0.035 * abs((i - 4) / 4.0)) * H
            direction = V(math.sin(a), 0.34, -0.90).normalized()
            mid = root + direction * (length * 0.5)
            tip = root + direction * length
            name = f"Fan_{i + 1:02d}"
            feathers.append({"name": name, "root": root.copy(), "mid": mid, "tip": tip, "angle": a, "index": i})
            out_bones.append({"name": name, "head": root.copy(), "tail": tip.copy(), "parent": "Hips"})
        L["extras"]["fan"] = feathers

    if "tail" in extras:
        p0 = V(0.0, back_y * 0.88, pelvis_z + 0.005 * H)
        p1 = V(0.0, back_y * 0.88 + 0.085 * H, pelvis_z - 0.035 * H)
        p2 = V(0.0, back_y * 0.88 + 0.155 * H, pelvis_z - 0.115 * H)
        p3 = V(0.0, back_y * 0.88 + 0.205 * H, pelvis_z - 0.225 * H)
        p4 = V(0.0, back_y * 0.88 + 0.225 * H, pelvis_z - 0.34 * H)
        pts = [p0, p1, p2, p3, p4]
        L["extras"]["tail"] = pts
        parent = "Hips"
        for i in range(4):
            name = f"Tail{i + 1}"
            out_bones.append({"name": name, "head": pts[i], "tail": pts[i + 1], "parent": parent})
            parent = name

    if "serpent" in extras:
        serpents = {}
        for key, sign in (("A", 1.0), ("B", -1.0)):
            p0 = V(sign * sx * 0.68, back_y * 0.80, chest_top + 0.005 * H)
            pts = [
                p0,
                V(p0.x + sign * sx * 0.28, p0.y + 0.045 * H, p0.z + 0.075 * H),
                V(p0.x + sign * sx * 0.50, p0.y - 0.020 * H, p0.z + 0.165 * H),
                V(p0.x + sign * sx * 0.42, p0.y - 0.125 * H, p0.z + 0.245 * H),
                V(p0.x + sign * sx * 0.22, p0.y - 0.105 * H, p0.z + 0.285 * H),
                V(p0.x + sign * sx * 0.02, p0.y - 0.185 * H, p0.z + 0.300 * H),
            ]
            serpents[key] = pts
            parent = "Chest"
            for i in range(5):
                name = f"Serpent{key}{i + 1}"
                out_bones.append({"name": name, "head": pts[i], "tail": pts[i + 1], "parent": parent})
                parent = name
        L["extras"]["serpents"] = serpents

    if "arm2" in extras:
        arms = {}
        cw = L["chest_w"]
        for side, sign in (("L", 1.0), ("R", -1.0)):
            p0 = V(sign * cw * 0.62, back_y * 0.68, chest_z + 0.005 * H)
            p1 = V(p0.x + sign * cw * 0.62, p0.y + 0.045 * H, p0.z + 0.055 * H)
            p2 = V(p1.x + sign * cw * 0.22, p1.y - 0.090 * H, p1.z - 0.080 * H)
            p3 = V(p2.x + sign * cw * 0.02, p2.y - 0.085 * H, p2.z - 0.055 * H)
            arms[side] = [p0, p1, p2, p3]
            out_bones.append({"name": f"Arm2_Upper.{side}", "head": p0, "tail": p1, "parent": "Chest"})
            out_bones.append({"name": f"Arm2_Fore.{side}", "head": p1, "tail": p2, "parent": f"Arm2_Upper.{side}"})
            out_bones.append({"name": f"Arm2_Hand.{side}", "head": p2, "tail": p3, "parent": f"Arm2_Fore.{side}"})
        L["extras"]["arm2"] = arms

    return out_bones


def _face_and_finger_bones(spec, L):
    """R14-2-T2: eye look-at bones, jaw viseme bone and articulated fingers.

    Every biped (11/13 ids) gets Eye.L / Eye.R (independent look-at tracking),
    Jaw (viseme lip-sync) and 5 three-joint finger chains per hand (Thumb, Index,
    Middle, Ring, Pinky). The two non-biped archetypes (spider Makad Singh and
    serpent Naga) receive the same Eye/Jaw face bones in their own rig builders.
    """
    H = float(L["H"])
    head_w = float(L.get("head_w", 0.05 * H))
    head_d = float(L.get("head_d", 0.056 * H))
    head_h = float(L.get("head_h", 0.07 * H))
    head_base_z = float(L.get("head_base_z", L.get("neck_z", 0.86 * H)))
    head_top_z = float(L.get("head_top_z", H))
    center_z = (head_base_z + head_top_z) * 0.5 + 0.01 * H
    head_center = V(0.0, -0.005 * H, center_z)
    L["head_center"] = head_center
    L["face_ellipsoid"] = (head_w * 1.22, head_d * 1.22, max(0.06 * H, (head_top_z - head_base_z) * 0.62))

    bones = []
    eye_x = head_w * 0.42
    eye_y = -head_d * 0.78
    eye_z = center_z + head_h * 0.10
    for side, sign in (("L", 1.0), ("R", -1.0)):
        eye_head = V(sign * eye_x, eye_y, eye_z)
        eye_tail = V(sign * eye_x, eye_y - 0.018 * H, eye_z)
        L[f"eye_{side}"] = (eye_head, eye_tail)
        bones.append({"name": f"Eye.{side}", "head": eye_head, "tail": eye_tail, "parent": "Head"})
    jaw_head = V(0.0, -head_d * 0.28, center_z - head_h * 0.30)
    jaw_tip = V(0.0, -head_d * 0.95, center_z - head_h * 0.58)
    L["jaw"] = (jaw_head, jaw_tip)
    bones.append({"name": "Jaw", "head": jaw_head, "tail": jaw_tip, "parent": "Head"})

    if not spec.get("fingers", True):
        return bones
    # Articulated 3-joint fingers for both hands (Thumb, Index, Middle, Ring, Pinky).
    finger_layout = [
        ("Thumb", -0.78, 0.62, 0.42),
        ("Index", -0.40, 1.00, 0.0),
        ("Middle", -0.12, 1.06, 0.0),
        ("Ring", 0.16, 1.00, 0.0),
        ("Pinky", 0.42, 0.84, 0.0),
    ]
    for side, sign in (("L", 1.0), ("R", -1.0)):
        wrist = L[f"wrist_{side}"]
        hand_tip = L[f"hand_tip_{side}"]
        d = (hand_tip - wrist).normalized()
        span = max(0.02, (hand_tip - wrist).length)
        palm = wrist + d * span * 0.42
        spread = d.cross(V(0.0, -1.0, 0.0))
        if spread.length < 1e-4:
            spread = V(sign, 0.0, 0.0)
        spread.normalize()
        for fname, lateral, length_scale, forward_offset in finger_layout:
            if fname == "Thumb":
                base = wrist + d * span * (0.34 + forward_offset) + spread * (lateral * sign * hand_w_scale(L) * 0.42)
                dir_f = (d * 0.55 + spread * (-lateral * sign) * 0.55).normalized()
            else:
                base = palm + spread * (lateral * sign * hand_w_scale(L) * 0.42)
                dir_f = (d + spread * (lateral * sign * 0.16)).normalized()
            total = span * 0.62 * length_scale
            p1 = base + dir_f * total * 0.44
            p2 = p1 + dir_f * total * 0.32 + V(0.0, 0.015 * H, 0.022 * H * (1.0 if fname in ("Index", "Middle") else 0.5))
            p3 = p2 + dir_f * total * 0.24 + V(0.0, 0.0, 0.012 * H)
            chain = [(base, p1), (p1, p2), (p2, p3)]
            for j, (a, b) in enumerate(chain):
                parent = f"Hand.{side}" if j == 0 else f"{fname}{j}.{side}"
                bones.append({"name": f"{fname}{j + 1}.{side}", "head": a, "tail": b, "parent": parent})
    return bones


def hand_w_scale(L):
    """Palm half-width in metres derived from the character's head width."""
    return max(0.02, float(L.get("head_w", 0.055 * float(L["H"]))) * 0.55)


def make_biped_rig(spec):
    """Create the canonical 22+ joint biped armature and return (armature, landmarks)."""
    name = spec["id"]
    H = float(spec.get("rig_height", spec["height"]))
    b = spec.get("body", {})
    b = {
        "shoulder_w": b.get("shoulder_w", 0.118),
        "hip_w": b.get("hip_w", 0.068),
        "chest_w": b.get("chest_w", 0.105),
        "waist_w": b.get("waist_w", 0.086),
        "hip_body_w": b.get("hip_body_w", 0.092),
        "chest_d": b.get("chest_d", 0.085),
        "waist_d": b.get("waist_d", 0.068),
        "hip_d": b.get("hip_d", 0.075),
        "arm_r": b.get("arm_r", 0.038),
        "forearm_r": b.get("forearm_r", 0.034),
        "thigh_r": b.get("thigh_r", 0.056),
        "shin_r": b.get("shin_r", 0.044),
        "neck_r": b.get("neck_r", 0.034),
        "head_w": b.get("head_w", 0.050),
        "head_d": b.get("head_d", 0.056),
        "head_h": b.get("head_h", 0.070),
        "arm_out": b.get("arm_out", 0.30),
        "upper_arm_len": b.get("upper_arm_len", 0.155),
        "forearm_len": b.get("forearm_len", 0.145),
        "hand_len": b.get("hand_len", 0.082),
        "thigh_len": b.get("thigh_len", 0.23),
        "shin_len": b.get("shin_len", 0.215),
        "pelvis_z": b.get("pelvis_z", 0.50),
        "spine_z": b.get("spine_z", 0.585),
        "chest_z": b.get("chest_z", 0.675),
        "neck_z": b.get("neck_z", 0.825),
        "head_base_z": b.get("head_base_z", 0.865),
        "head_center_z": b.get("head_center_z", 0.925),
        "head_top_z": b.get("head_top_z", 1.0),
    }
    shoulder_x = b["shoulder_w"] * H
    hip_x = b["hip_w"] * H
    pelvis_z = b["pelvis_z"] * H
    spine_z = b["spine_z"] * H
    chest_z = b["chest_z"] * H
    chest_top_z = b["neck_z"] * H
    neck_z = b["neck_z"] * H
    head_base_z = b["head_base_z"] * H
    head_center_z = b["head_center_z"] * H
    head_top_z = b["head_top_z"] * H

    L = {
        "H": H, "name": name, "body": b,
        "shoulder_w": shoulder_x, "hip_w": hip_x, "chest_w": b["chest_w"] * H,
        "waist_w": b["waist_w"] * H, "hip_body_w": b["hip_body_w"] * H,
        "chest_d": b["chest_d"] * H, "waist_d": b["waist_d"] * H, "hip_d": b["hip_d"] * H,
        "arm_r": b["arm_r"] * H, "forearm_r": b["forearm_r"] * H,
        "thigh_r": b["thigh_r"] * H, "shin_r": b["shin_r"] * H,
        "neck_r": b["neck_r"] * H,
        "head_w": b["head_w"] * H, "head_d": b["head_d"] * H, "head_h": b["head_h"] * H,
        "head_len": b.get("head_len", b["head_h"]) * H,
        "pelvis_z": pelvis_z, "spine_z": spine_z, "chest_z": chest_z,
        "chest_top_z": chest_top_z, "neck_z": neck_z,
        "head_base_z": head_base_z, "head_center_z": head_center_z, "head_top_z": head_top_z,
        "back_y": b["chest_d"] * H,
        "waist_z": (b["spine_z"] + 0.02) * H if "waist_z" not in b else b["waist_z"] * H,
    }
    L["shoulder_L"] = V(shoulder_x, 0.0, chest_top_z - 0.005 * H)
    L["shoulder_R"] = V(-shoulder_x, 0.0, chest_top_z - 0.005 * H)

    upper_len = b["upper_arm_len"] * H
    fore_len = b["forearm_len"] * H
    hand_len = b["hand_len"] * H
    arm_out = b["arm_out"]
    for side, sign in (("L", 1.0), ("R", -1.0)):
        sh = L[f"shoulder_{side}"]
        d1 = V(sign * arm_out, 0.0, -1.0).normalized()
        elbow = sh + d1 * upper_len
        d2 = V(sign * arm_out * 0.72, -0.10, -1.0).normalized()
        wrist = elbow + d2 * fore_len
        hand_tip = wrist + d2 * hand_len
        L[f"elbow_{side}"] = elbow
        L[f"wrist_{side}"] = wrist
        L[f"hand_tip_{side}"] = hand_tip
        L[f"arm_dir_upper_{side}"] = d1
        L[f"arm_dir_fore_{side}"] = d2

    thigh_len = b["thigh_len"] * H
    shin_len = b["shin_len"] * H
    for side, sign in (("L", 1.0), ("R", -1.0)):
        hip = V(sign * hip_x, 0.0, pelvis_z)
        knee = V(sign * hip_x * 1.04, -0.012 * H, pelvis_z - thigh_len)
        ankle = V(sign * hip_x * 1.04, 0.004 * H, max(0.04 * H, pelvis_z - thigh_len - shin_len))
        ball = V(sign * hip_x * 1.04, ankle.y - 0.05 * H, max(0.018 * H, ankle.z * 0.35))
        toe = V(sign * hip_x * 1.04, ball.y - 0.06 * H, max(0.012 * H, ankle.z * 0.25))
        L[f"hip_{side}"] = hip
        L[f"knee_{side}"] = knee
        L[f"ankle_{side}"] = ankle
        L[f"ball_{side}"] = ball
        L[f"toe_{side}"] = toe
        L[f"hip_x_{side}"] = sign * hip_x * 1.04
        L[f"leg_dir_thigh_{side}"] = (knee - hip).normalized()
        L[f"leg_dir_shin_{side}"] = (ankle - knee).normalized()

    bones = [
        {"name": "Root", "head": V(0, 0, 0), "tail": V(0, 0, 0.10 * H), "parent": None},
        {"name": "Hips", "head": V(0, 0, pelvis_z), "tail": V(0, 0, spine_z), "parent": "Root"},
        {"name": "Spine", "head": V(0, 0, spine_z), "tail": V(0, 0, chest_z), "parent": "Hips"},
        {"name": "Chest", "head": V(0, 0, chest_z), "tail": V(0, 0, chest_top_z), "parent": "Spine"},
        {"name": "Neck", "head": V(0, 0, neck_z), "tail": V(0, 0, head_base_z), "parent": "Chest"},
        {"name": "Head", "head": V(0, 0, head_base_z), "tail": V(0, 0, head_top_z), "parent": "Neck"},
    ]
    for side, sign in (("L", 1.0), ("R", -1.0)):
        sh = L[f"shoulder_{side}"]
        elbow = L[f"elbow_{side}"]
        wrist = L[f"wrist_{side}"]
        hand_tip = L[f"hand_tip_{side}"]
        clav_head = V(sign * 0.022 * H, 0.0, chest_top_z - 0.015 * H)
        bones.extend([
            {"name": f"Shoulder.{side}", "head": clav_head, "tail": sh, "parent": "Chest"},
            {"name": f"UpperArm.{side}", "head": sh, "tail": elbow, "parent": f"Shoulder.{side}"},
            {"name": f"Forearm.{side}", "head": elbow, "tail": wrist, "parent": f"UpperArm.{side}"},
            {"name": f"Hand.{side}", "head": wrist, "tail": hand_tip, "parent": f"Forearm.{side}"},
            {"name": f"Thigh.{side}", "head": L[f"hip_{side}"], "tail": L[f"knee_{side}"], "parent": "Hips"},
            {"name": f"Shin.{side}", "head": L[f"knee_{side}"], "tail": L[f"ankle_{side}"], "parent": f"Thigh.{side}"},
            {"name": f"Foot.{side}", "head": L[f"ankle_{side}"], "tail": L[f"ball_{side}"], "parent": f"Shin.{side}"},
            {"name": f"Toe.{side}", "head": L[f"ball_{side}"], "tail": L[f"toe_{side}"], "parent": f"Foot.{side}"},
        ])
    extra_bones = _extra_rig(spec, L)
    bones.extend(extra_bones)
    bones.extend(_face_and_finger_bones(spec, L))
    arm = create_armature(name, bones)
    L["torso_centers"] = [
        ("Hips", (pelvis_z + spine_z) * 0.5),
        ("Spine", (spine_z + chest_z) * 0.5),
        ("Chest", (chest_z + chest_top_z) * 0.5),
        ("Neck", (neck_z + head_base_z) * 0.5),
    ]
    return arm, L


def make_spider_rig(spec):
    name = spec["id"]
    H = float(spec.get("rig_height", spec["height"]))
    s = H / 1.40
    body_c = V(0.0, -0.05 * s, 0.68 * s)
    L = {
        "H": H, "name": name, "scale": s,
        "body_center": body_c,
        "abdomen_1": V(0.0, 0.43 * s, 0.74 * s),
        "abdomen_2": V(0.0, 0.78 * s, 0.78 * s),
        "abdomen_3": V(0.0, 1.15 * s, 0.72 * s),
        "head_center": V(0.0, -0.50 * s, 0.69 * s),
        "legs": [],
        "extras": {},
        "body": spec.get("body", {}),
    }
    bones = [
        {"name": "Root", "head": V(0, 0, 0), "tail": V(0, 0, 0.15 * s), "parent": None},
        {"name": "Body", "head": body_c - V(0, 0, 0.15 * s), "tail": body_c + V(0, 0, 0.15 * s), "parent": "Root"},
        {"name": "Abdomen1", "head": V(0.0, 0.22 * s, 0.70 * s), "tail": V(0.0, 0.56 * s, 0.76 * s), "parent": "Body"},
        {"name": "Abdomen2", "head": V(0.0, 0.56 * s, 0.76 * s), "tail": V(0.0, 0.94 * s, 0.78 * s), "parent": "Abdomen1"},
        {"name": "Abdomen3", "head": V(0.0, 0.94 * s, 0.78 * s), "tail": V(0.0, 1.32 * s, 0.70 * s), "parent": "Abdomen2"},
        {"name": "Head", "head": V(0.0, -0.28 * s, 0.70 * s), "tail": V(0.0, -0.72 * s, 0.66 * s), "parent": "Body"},
        {"name": "Spinneret", "head": V(0.0, 1.30 * s, 0.66 * s), "tail": V(0.0, 1.50 * s, 0.56 * s), "parent": "Abdomen3"},
    ]
    y_roots = [-0.46, -0.18, 0.10, 0.36]
    dy_offsets = [-0.36, -0.13, 0.17, 0.40]
    z_knee = [1.33, 1.40, 1.39, 1.32]
    for side, sign in (("L", 1.0), ("R", -1.0)):
        for i in range(4):
            y0 = y_roots[i] * s
            dy = dy_offsets[i] * s
            root = V(sign * 0.30 * s, y0, 0.68 * s)
            upper = V(sign * (0.76 + 0.03 * i) * s, y0 + dy * 0.22, z_knee[i] * s)
            mid = V(sign * (1.30 + 0.04 * i) * s, y0 + dy * 0.72, 1.02 * s)
            foot = V(sign * (1.62 + 0.03 * i) * s, y0 + dy * 1.02, 0.03 * s)
            leg = {
                "index": i + 1, "side": side, "sign": sign,
                "root": root, "upper": upper, "mid": mid, "foot": foot,
                "names": (f"Leg{i + 1}_Upper.{side}", f"Leg{i + 1}_Mid.{side}", f"Leg{i + 1}_Lower.{side}"),
            }
            L["legs"].append(leg)
            bones.extend([
                {"name": leg["names"][0], "head": root, "tail": upper, "parent": "Body"},
                {"name": leg["names"][1], "head": upper, "tail": mid, "parent": leg["names"][0]},
                {"name": leg["names"][2], "head": mid, "tail": foot, "parent": leg["names"][1]},
            ])
    for side, sign in (("L", 1.0), ("R", -1.0)):
        head = V(sign * 0.15 * s, -0.66 * s, 0.63 * s)
        mid = V(sign * 0.24 * s, -0.84 * s, 0.53 * s)
        tip = V(sign * 0.10 * s, -0.99 * s, 0.43 * s)
        L[f"mandible_{side}"] = [head, mid, tip]
        bones.append({"name": f"Mandible.{side}", "head": head, "tail": tip, "parent": "Head"})
        eye_head = V(sign * 0.11 * s, -0.66 * s, 0.732 * s)
        bones.append({"name": f"Eye.{side}", "head": eye_head, "tail": eye_head + V(0.0, -0.02 * s, 0.0), "parent": "Head"})
    arm = create_armature(name, bones)
    return arm, L


def make_naga_rig(spec):
    name = spec["id"]
    target_len = float(spec.get("length", 3.2))
    controls = [
        V(0.00, 1.32, 0.07),
        V(0.26, 1.02, 0.11),
        V(0.05, 0.72, 0.12),
        V(-0.24, 0.48, 0.13),
        V(-0.08, 0.22, 0.16),
        V(0.02, 0.10, 0.42),
        V(0.05, 0.18, 0.78),
        V(-0.05, 0.18, 1.12),
        V(0.00, 0.05, 1.45),
        V(0.00, -0.02, 1.75),
    ]
    raw = catmull_rom(controls, 97)
    arc = 0.0
    for i in range(1, len(raw)):
        arc += (raw[i] - raw[i - 1]).length
    scale = target_len / max(1e-6, arc)
    dense = [p * scale for p in raw]
    # Uniformly sample 65 points along the already smooth curve.
    samples = []
    n_dense = len(dense)
    for k in range(65):
        f = k / 64.0 * (n_dense - 1)
        i = min(int(f), n_dense - 2)
        t = f - i
        samples.append(dense[i].lerp(dense[i + 1], t))
    top = samples[-1]
    head_dir = V(0.0, -0.985, -0.17).normalized()
    snout = top + head_dir * (0.24 * scale) + V(0.0, 0.0, -0.015 * scale)
    jaw_head = top + V(0.0, -0.07 * scale, -0.075 * scale)
    jaw_tip = top + V(0.0, -0.29 * scale, -0.155 * scale)
    hood_base = samples[52]
    hood_l_tip = V(0.52 * scale, top.y + 0.16 * scale, top.z - 0.16 * scale)
    hood_r_tip = V(-0.52 * scale, top.y + 0.16 * scale, top.z - 0.16 * scale)
    L = {
        "H": 1.97 * scale, "name": name, "scale": scale, "target_length": target_len,
        "naga_points": samples, "naga_top": top, "head_dir": head_dir, "snout": snout,
        "jaw_head": jaw_head, "jaw_tip": jaw_tip, "hood_base": hood_base, "top_z": top.z,
        "extras": {},
    }
    bones = [{"name": "Root", "head": V(0, 0, 0), "tail": V(0, 0, 0.15), "parent": None}]
    prev = "Root"
    for i in range(16):
        bname = f"NagaSpine{i + 1:02d}"
        head = samples[i * 4]
        tail = samples[(i + 1) * 4]
        if i == 0:
            head = samples[0]
        bones.append({"name": bname, "head": head, "tail": tail, "parent": prev})
        prev = bname
    bones.append({"name": "Head", "head": top, "tail": snout, "parent": "NagaSpine16"})
    bones.append({"name": "Jaw", "head": jaw_head, "tail": jaw_tip, "parent": "Head"})
    for side, sign in (("L", 1.0), ("R", -1.0)):
        eye_head = top + V(sign * 0.085 * scale, -0.055 * scale, 0.02 * scale)
        bones.append({"name": f"Eye.{side}", "head": eye_head, "tail": eye_head + head_dir * 0.03 * scale, "parent": "Head"})
    bones.append({"name": "Hood.L", "head": hood_base, "tail": hood_l_tip, "parent": "NagaSpine16"})
    bones.append({"name": "Hood.R", "head": hood_base, "tail": hood_r_tip, "parent": "NagaSpine16"})
    arm = create_armature(name, bones)
    return arm, L


def make_rig(spec):
    arche = spec.get("archetype", "biped")
    if arche == "spider":
        return make_spider_rig(spec)
    if arche == "naga":
        return make_naga_rig(spec)
    return make_biped_rig(spec)


# ---------------------------------------------------------------------------
# Weight helpers
# ---------------------------------------------------------------------------

def rigid_weights(bone):
    def fn(co):
        return {bone: 1.0}
    return fn


def line_weights(bone_a, bone_b, point_a, point_b):
    pa = V(point_a[0], point_a[1], point_a[2]) if not isinstance(point_a, Vector) else point_a
    pb = V(point_b[0], point_b[1], point_b[2]) if not isinstance(point_b, Vector) else point_b
    d = pb - pa
    l2 = max(1e-9, d.length_squared)

    def fn(co):
        t = smoothstep(clamp((co - pa).dot(d) / l2, 0.0, 1.0))
        if t <= 1e-4:
            return {bone_a: 1.0}
        if t >= 1.0 - 1e-4:
            return {bone_b: 1.0}
        return {bone_a: 1.0 - t, bone_b: t}
    return fn


def _piecewise_centers_weights(centers):
    centers = sorted(centers, key=lambda item: item[1])

    def fn(value):
        if value <= centers[0][1]:
            return {centers[0][0]: 1.0}
        for i in range(len(centers) - 1):
            z0 = centers[i][1]
            z1 = centers[i + 1][1]
            if value <= z1:
                t = smoothstep(clamp((value - z0) / max(1e-9, z1 - z0), 0.0, 1.0))
                if t <= 1e-4:
                    return {centers[i][0]: 1.0}
                if t >= 1.0 - 1e-4:
                    return {centers[i + 1][0]: 1.0}
                return {centers[i][0]: 1.0 - t, centers[i + 1][0]: t}
        return {centers[-1][0]: 1.0}
    return fn


def torso_weights(L):
    centers = L["torso_centers"]
    piece = _piecewise_centers_weights(centers)

    def fn(co):
        return piece(co.z)
    return fn


def z_chain_weights(L, bone_names, z_low, z_high, axis="z"):
    """Blend along a scalar coordinate between an ordered list of bones."""
    idx = {"x": 0, "y": 1, "z": 2}[axis]

    def fn(co):
        v = co[idx]
        t = clamp((v - z_low) / max(1e-6, z_high - z_low), 0.0, 1.0)
        n = len(bone_names)
        pos = t * (n - 1)
        i = min(int(pos), n - 2) if n > 1 else 0
        f = smoothstep(pos - i)
        if n == 1:
            return {bone_names[0]: 1.0}
        if f <= 1e-4:
            return {bone_names[i]: 1.0}
        if f >= 1.0 - 1e-4:
            return {bone_names[i + 1]: 1.0}
        return {bone_names[i]: 1.0 - f, bone_names[i + 1]: f}
    return fn


def path_chain_weights(path_points, bone_names):
    """Bind vertices to the nearest path fraction, blended across adjacent chain bones."""
    pts = [Vector(p) for p in path_points]
    centers = [((i + 0.5) / len(bone_names)) for i in range(len(bone_names))]
    piece = _piecewise_centers_weights(list(zip(bone_names, centers)))
    n = len(pts)

    def fn(co):
        best_i = 0
        best_d = 1e18
        for i, p in enumerate(pts):
            d = (co - p).length_squared
            if d < best_d:
                best_d = d
                best_i = i
        f = best_i / max(1, n - 1)
        return piece(f)
    return fn


def nearest_bone_name(arm, co):
    best = None
    best_d = 1e18
    for b in arm.data.bones:
        h = b.head_local
        t = b.tail_local
        ab = t - h
        s = clamp((co - h).dot(ab) / max(1e-9, ab.length_squared), 0.0, 1.0)
        p = h + ab * s
        d = (co - p).length_squared
        if d < best_d:
            best_d = d
            best = b.name
    return best or "Root"


# ---------------------------------------------------------------------------
# Hybrid raw asset hook
# ---------------------------------------------------------------------------

def raw_asset_path(character_id):
    return os.path.join(ROOT_DIR, "assets", "raw", character_id + ".glb")


def raw_asset_exists(character_id):
    return os.path.isfile(raw_asset_path(character_id))


def _clean_raw_mesh(obj, do_quad_remesh=False):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        try:
            o.select_set(False)
        except Exception:
            pass
    obj.select_set(True)
    if do_quad_remesh:
        try:
            bpy.ops.object.quadriflow_remesh(target_faces=9000, use_mesh_symmetry=True, preserve_sharp=True)
        except Exception as exc:
            print("[raw] quadriflow remesh skipped:", exc)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def _raw_triangle_count(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def _raw_budget(obj, tris_max=15500):
    """QuadriFlow quad remesh + high-to-low normal transfer for dense sculpts.

    Collapse decimation destroys the edge loops around knees, elbows and
    shoulders and pinches when the canonical rig deforms the mesh, so rigged
    characters never use COLLAPSE (that stays reserved for static city LODs).
    QuadriFlow produces clean all-quad topology at roughly tris_max / 2 faces
    (6,500-7,500 quads = 13k-15k triangles), then the sculpt's normals are
    transferred from a preserved high-poly copy. If QuadriFlow fails the source
    topology is kept intact instead of being destructively reduced.
    """
    tris = _raw_triangle_count(obj)
    if tris <= tris_max:
        print("[raw] triangle budget OK:", tris, "<=", tris_max)
        return tris

    target_quads = min(7500, int(tris_max) // 2)
    hi = obj.copy()
    hi.data = obj.data.copy()
    hi.name = obj.name + "_HighPolyBake"
    hi.hide_render = False
    bpy.context.scene.collection.objects.link(hi)

    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    remeshed = False
    try:
        result = bpy.ops.object.quadriflow_remesh(
            mode='FACES', target_faces=target_quads, use_mesh_symmetry=True, use_preserve_sharp=True
        )
        remeshed = 'FINISHED' in result
    except Exception as exc:
        print("[raw] quadriflow remesh failed, keeping source topology:", exc)

    if not remeshed:
        raise RuntimeError('QuadriFlow failed; provide a clean manifold sculpt')
    if remeshed:
        from sculpt_bake import bake_maps
        bake_maps(hi, obj)
        try:
            mod = obj.modifiers.new("RawNormalTransfer", "DATA_TRANSFER")
            mod.object = hi
            mod.use_loop_data = True
            mod.data_types_loops = {"CUSTOM_NORMAL"}
            mod.loop_mapping = "NEAREST_POLYNOR"
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as exc:
            print("[raw] high-to-low normal transfer skipped:", exc)
            try:
                for m in list(obj.modifiers):
                    if m.name == "RawNormalTransfer":
                        obj.modifiers.remove(m)
            except Exception:
                pass

    try:
        bpy.data.objects.remove(hi, do_unlink=True)
    except Exception:
        pass

    final = _raw_triangle_count(obj)
    print(f"[raw] quadriflow {'ok' if remeshed else 'failed'}: {tris} -> {final} triangles (budget {tris_max})")
    return final


def _mesh_tri_total(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def _in_gltf_helper_collection(obj):
    """Bone-shape icospheres created by the glTF importer live in a hidden helper collection."""
    for coll in obj.users_collection:
        if (coll.name or "").startswith("glTF_not_exported"):
            return True
    return False


def _import_gltf_meshes(glb_path):
    """Import a GLB and return (imported_objects, meshes sorted biggest-first).

    Blender's glTF importer with the default bone_heuristic='BLENDER' creates a
    hidden 80-triangle icosphere pose-bone shape in a 'glTF_not_exported'
    collection for every skinned file (known as gltf.bone_shape). Those helper
    meshes must never be mistaken for the character body, so we ask for the
    TEMPERANCE heuristic (no bone shapes) and still filter the helper collection
    as a fallback, then pick the actual body mesh by triangle count instead of
    relying on selection-sensitive join().
    """
    before = set(bpy.data.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=glb_path, bone_heuristic="TEMPERANCE")
    except TypeError:
        bpy.ops.import_scene.gltf(filepath=glb_path)
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH" and not _in_gltf_helper_collection(o)]
    if not meshes:
        meshes = [o for o in imported if o.type == "MESH"]
    if not meshes:
        raise RuntimeError("GLB contains no mesh objects: " + glb_path)
    meshes.sort(key=_mesh_tri_total, reverse=True)
    return imported, meshes


def _prepare_imported_mesh(raw, imported, arm, label="raw"):
    """Detach the chosen import mesh from its source rig and remove all other imported objects."""
    mw = raw.matrix_world.copy()
    raw.parent = None
    raw.matrix_world = mw
    for m in list(raw.modifiers):
        if m.type == "ARMATURE":
            raw.modifiers.remove(m)
    try:
        if len(raw.vertex_groups):
            raw.vertex_groups.clear()
    except Exception as exc:
        print(f"[{label}] vertex group clear skipped:", exc)

    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    for o in imported:
        if o is raw or o is arm:
            continue
        try:
            bpy.data.objects.remove(o, do_unlink=True)
        except Exception:
            pass
    for coll in list(bpy.data.collections):
        if (coll.name or "").startswith("glTF_not_exported") and not coll.objects:
            try:
                bpy.data.collections.remove(coll)
            except Exception:
                pass

    scene_coll = bpy.context.scene.collection
    if scene_coll.objects.get(raw.name) is None:
        for coll in list(raw.users_collection):
            if (coll.name or "").startswith("glTF_not_exported"):
                coll.objects.unlink(raw)
        scene_coll.objects.link(raw)

    bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects:
        try:
            o.select_set(False)
        except Exception:
            pass
    raw.select_set(True)
    bpy.context.view_layer.objects.active = raw
    return raw


def import_raw_and_bind(
    arm,
    glb_path,
    target_height,
    character_name,
    quad_remesh=False,
    yaw_deg=0.0,
    tris_max=15500,
):
    """Import assets/raw/<id>.glb, normalize, clean, budget, and bind automatic weights."""
    imported, meshes = _import_gltf_meshes(glb_path)
    # A dropped sculpt may arrive already skinned to its own rig; strip that rig
    # so the canonical armature below is the only source of skin weights.
    raw = _prepare_imported_mesh(meshes[0], imported, arm, label="raw")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    # Optional yaw correction for generators that export facing -Z (or sideways)
    # instead of the pipeline's +Z-forward glTF convention.
    if abs(float(yaw_deg)) > 1e-6:
        raw.rotation_mode = "XYZ"
        raw.rotation_euler[2] = math.radians(float(yaw_deg))
        bpy.context.view_layer.objects.active = raw
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # glTF import maps +Z forward to Blender -Y, which is the pipeline's facing convention.
    # Normalize height and place feet at Z=0, centered in X/Y.
    coords = [raw.matrix_world @ v.co for v in raw.data.vertices]
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    height = max(1e-5, mx.z - mn.z)
    scale = float(target_height) / height
    raw.scale = (scale, scale, scale)
    bpy.context.view_layer.objects.active = raw
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    coords = [raw.matrix_world @ v.co for v in raw.data.vertices]
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    raw.location = (-(mn.x + mx.x) * 0.5, -(mn.y + mx.y) * 0.5, -mn.z)
    bpy.context.view_layer.objects.active = raw
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    raw.name = f"{character_name}_Body"
    raw.data.name = f"{character_name}_BodyMesh"

    _clean_raw_mesh(raw)
    _raw_budget(raw, tris_max=int(tris_max))
    low = min(v.co.z for v in raw.data.vertices)
    high = max(v.co.z for v in raw.data.vertices)
    raw.data.transform(Matrix.Scale(target_height / (high - low), 4) @ Matrix.Translation((0, 0, -low)))

    # Automatic weights with a deterministic nearest-bone fallback.
    for o in bpy.context.view_layer.objects:
        try:
            o.select_set(False)
        except Exception:
            pass
    raw.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bound = False
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        bound = bool(raw.vertex_groups)
    except Exception as exc:
        print("[raw] automatic weights failed, using nearest-bone fallback:", exc)
    if not bound:
        raw.parent = arm
        mod = raw.modifiers.new("Armature", "ARMATURE")
        mod.object = arm
        groups = {}
        for v in raw.data.vertices:
            bn = nearest_bone_name(arm, v.co)
            vg = groups.get(bn)
            if vg is None:
                vg = raw.vertex_groups.get(bn) or raw.vertex_groups.new(name=bn)
                groups[bn] = vg
            vg.add([v.index], 1.0, "REPLACE")
    else:
        if raw.parent is not arm:
            raw.parent = arm
        if not any(m.type == "ARMATURE" for m in raw.modifiers):
            mod = raw.modifiers.new("Armature", "ARMATURE")
            mod.object = arm
    return raw


# ---------------------------------------------------------------------------
# CC0 species mesh rerig (R8.5-T2): real spider / cobra / crow / peacock GLBs
# ---------------------------------------------------------------------------

CC0_ANIMAL_DIR = os.path.join(ROOT_DIR, "assets", "cc0_kits", "animals")


def cc0_animal_path(character_id):
    return os.path.join(CC0_ANIMAL_DIR, character_id + ".glb")


def cc0_animal_exists(character_id):
    return os.path.isfile(cc0_animal_path(character_id))


def _apply_modifier(obj, mod, label):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        try:
            o.select_set(False)
        except Exception:
            pass
    obj.select_set(True)
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.context.view_layer.update()
        return True
    except Exception as exc:
        print(f"[cc0-animal] modifier {label} failed: {exc}")
        try:
            obj.modifiers.remove(mod)
        except Exception:
            pass
        return False


def _cc0_budget(obj, tris_min, tris_max, subsurf_below):
    """SUBSURF low-poly CC0 species meshes, then keep the triangle count in budget."""
    tris = _raw_triangle_count(obj)
    if tris < subsurf_below:
        mod = obj.modifiers.new("Cc0Subsurf", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        if _apply_modifier(obj, mod, "SUBSURF"):
            tris = _raw_triangle_count(obj)
            print(f"[cc0-animal] SUBSURF -> {tris} triangles")
    if tris > tris_max:
        ratio = min(0.98, (float(tris_max) * 0.96) / max(1, tris))
        mod = obj.modifiers.new("Cc0Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        if _apply_modifier(obj, mod, "DECIMATE"):
            tris = _raw_triangle_count(obj)
            print(f"[cc0-animal] DECIMATE -> {tris} triangles")
    if tris < tris_min:
        mod = obj.modifiers.new("Cc0Subsurf2", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        if _apply_modifier(obj, mod, "SUBSURF2"):
            tris = _raw_triangle_count(obj)
            if tris > tris_max:
                mod2 = obj.modifiers.new("Cc0Decimate2", "DECIMATE")
                mod2.decimate_type = "COLLAPSE"
                mod2.ratio = min(0.98, (float(tris_max) * 0.96) / max(1, tris))
                if _apply_modifier(obj, mod2, "DECIMATE2"):
                    tris = _raw_triangle_count(obj)
            print(f"[cc0-animal] second SUBSURF -> {tris} triangles")
    return tris


def _is_fan_face(poly, height):
    """Tail-fan heuristic for the peacock: broad surfaces facing front/back above the legs."""
    n = poly.normal
    c = poly.center
    return abs(n.y) > 0.72 and c.z > height * 0.30


def import_cc0_animal(arm, glb_path, target_height, character_name, material, atlas, zone,
                      alt_zone=None, alt_rule=None, yaw_deg=0.0, tris_min=8500,
                      tris_max=15500, subsurf_below=5200):
    """Import a CC0 species GLB, SUBSURF/budget it, map canon atlas UVs and auto-weight it.

    This is the non-humanoid path (spider, cobra, crow, peacock). The mesh arrives with
    its own material/UVs; we re-texture it with the character's shared canon PBR atlas
    (so Gate C sees 4/4 PBR maps) and bind it to the canonical armature with automatic
    weights. assets/raw/<id>.glb (TRELLIS.2) still takes precedence in build_from_spec().
    """
    import bmesh

    imported, meshes = _import_gltf_meshes(glb_path)
    raw = _prepare_imported_mesh(meshes[0], imported, arm, label="cc0-animal")
    if _raw_triangle_count(raw) < 400:
        print(f"[cc0-animal] warning: chosen mesh has only {_raw_triangle_count(raw)} triangles ({raw.name})")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    def _activate(o):
        for x in bpy.context.view_layer.objects:
            try:
                x.select_set(False)
            except Exception:
                pass
        o.select_set(True)
        bpy.context.view_layer.objects.active = o

    if abs(float(yaw_deg)) > 1e-6:
        raw.rotation_mode = "XYZ"
        raw.rotation_euler[2] = math.radians(float(yaw_deg))
        _activate(raw)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Normalize height, feet at Z=0, centred in X/Y (same convention as raw drop-ins).
    coords = [raw.matrix_world @ v.co for v in raw.data.vertices]
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    scale = float(target_height) / max(1e-5, mx.z - mn.z)
    raw.scale = (scale, scale, scale)
    _activate(raw)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    coords = [raw.matrix_world @ v.co for v in raw.data.vertices]
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    raw.location = (-(mn.x + mx.x) * 0.5, -(mn.y + mx.y) * 0.5, -mn.z)
    _activate(raw)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)
    raw.name = f"{character_name}_Body"
    raw.data.name = f"{character_name}_BodyMesh"

    _clean_raw_mesh(raw)
    tris = _cc0_budget(raw, int(tris_min), int(tris_max), int(subsurf_below))

    # Canon PBR atlas: remap the species UVs into the character's atlas zone(s).
    if zone not in atlas.zone_info:
        zone = next(iter(atlas.zone_info))
    if alt_zone is not None and alt_zone not in atlas.zone_info:
        alt_zone = None
    mesh = raw.data
    uv_layer = mesh.uv_layers.active or (mesh.uv_layers[0] if len(mesh.uv_layers) else None)
    has_source_uv = uv_layer is not None
    if uv_layer is None:
        uv_layer = mesh.uv_layers.new(name="UVMap")
    mesh.update()
    height = max(1e-5, max(v.co.z for v in mesh.vertices) - min(v.co.z for v in mesh.vertices))
    if not has_source_uv:
        # Polyfork species meshes ship vertex colours only (no UVs): box-project
        # local coordinates so the canon atlas pattern tiles across the body.
        xs = [v.co.x for v in mesh.vertices]
        ys = [v.co.y for v in mesh.vertices]
        zs = [v.co.z for v in mesh.vertices]
        mnx, mxx = min(xs), max(xs)
        mny, mxy = min(ys), max(ys)
        mnz, mxz = min(zs), max(zs)
        sx = max(1e-5, mxx - mnx)
        sy = max(1e-5, mxy - mny)
        sz = max(1e-5, mxz - mnz)
    for poly in mesh.polygons:
        pzone = zone
        if alt_zone is not None:
            if alt_rule == "fan":
                if _is_fan_face(poly, height):
                    pzone = alt_zone
            elif alt_rule == "lower":
                if poly.center.z < height * 0.45:
                    pzone = alt_zone
        if has_source_uv:
            for li in poly.loop_indices:
                uv = uv_layer.data[li].uv
                tu = (float(uv.x) * 2.0) % 1.0
                tv = (float(uv.y) * 2.0) % 1.0
                uv_layer.data[li].uv = atlas.map_uv(pzone, tu, tv)
        else:
            n = poly.normal
            ax = max(range(3), key=lambda i: abs(n[i]))
            for li in poly.loop_indices:
                co = mesh.vertices[mesh.loops[li].vertex_index].co
                if ax == 0:
                    tu = (co.y - mny) / sy
                    tv = (co.z - mnz) / sz
                elif ax == 1:
                    tu = (co.x - mnx) / sx
                    tv = (co.z - mnz) / sz
                else:
                    tu = (co.x - mnx) / sx
                    tv = (co.y - mny) / sy
                uv_layer.data[li].uv = atlas.map_uv(pzone, tu % 1.0, tv % 1.0)
        poly.use_smooth = True
        poly.material_index = 0

    # Single canon atlas material for the whole body.
    mesh.materials.clear()
    mesh.materials.append(material)
    try:
        bpy.context.view_layer.objects.active = raw
        raw.select_set(True)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    # Automatic weights with a deterministic nearest-bone fallback.
    for o in bpy.context.view_layer.objects:
        try:
            o.select_set(False)
        except Exception:
            pass
    raw.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bound = False
    try:
        bpy.ops.object.parent_set(type="ARMATURE_AUTO")
        bound = bool(raw.vertex_groups)
    except Exception as exc:
        print("[cc0-animal] automatic weights failed, nearest-bone fallback:", exc)
    if not bound:
        raw.parent = arm
        groups = {}
        for v in raw.data.vertices:
            bn = nearest_bone_name(arm, v.co)
            vg = groups.get(bn)
            if vg is None:
                vg = raw.vertex_groups.get(bn) or raw.vertex_groups.new(name=bn)
                groups[bn] = vg
            vg.add([v.index], 1.0, "REPLACE")
    else:
        if raw.parent is not arm:
            raw.parent = arm
    if not any(m.type == "ARMATURE" for m in raw.modifiers):
        mod = raw.modifiers.new("Armature", "ARMATURE")
        mod.object = arm

    # Every vertex must be influenced by a bone on the canonical armature.
    bone_names = [b.name for b in arm.data.bones]
    valid = {g.index: g.name for g in raw.vertex_groups if g.name in bone_names}
    fallback = {}
    for v in raw.data.vertices:
        has = any((g.group in valid and g.weight > 1e-6) for g in v.groups)
        if not has:
            bn = nearest_bone_name(arm, v.co)
            vg = fallback.get(bn)
            if vg is None:
                vg = raw.vertex_groups.get(bn) or raw.vertex_groups.new(name=bn)
                fallback[bn] = vg
            vg.add([v.index], 1.0, "REPLACE")
    for g in list(raw.vertex_groups):
        if g.name not in bone_names:
            try:
                raw.vertex_groups.remove(g)
            except Exception:
                pass
    print(f"[cc0-animal] {character_name}: {tris} triangles bound to {len(bone_names)} bones from {glb_path}")
    return raw
