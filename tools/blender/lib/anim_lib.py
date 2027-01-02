"""Procedural animation authoring and NLA clip baking.

Every clip keys every rig bone so Three.js AnimationMixer / SkeletonUtils clones
can cross-fade between clips without leftover limb transforms. Clips are pushed
to individually named NLA tracks and exported with export_animation_mode='NLA_TRACKS'.
"""

import math
import bpy
from mathutils import Vector, Euler

from geom_lib import clamp, TAU

FPS = 30
STANDARD_CLIPS = [
    "Idle", "Run", "Jump", "Attack1", "Attack2", "Special", "Ultimate",
    "Transform", "HitReact", "Defeat",
]


# ---------------------------------------------------------------------------
# Pose math and NLA baking
# ---------------------------------------------------------------------------

def _q_delta(arm, bone_name, rx, ry, rz):
    R = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_matrix()
    # Strip inherited scale/shear. Apply a mirrored shoulder socket frame
    # in armature space before converting back through each bone's rest roll.
    M = arm.data.bones[bone_name].matrix_local.to_quaternion().to_matrix()
    if bone_name.startswith(("Shoulder.", "UpperArm.", "Forearm.")):
        side = 1 if bone_name.endswith(".L") else -1
        socket = arm.data.bones.get("UpperArm." + bone_name[-1])
        if socket:
            axis = (socket.tail_local - socket.head_local).normalized()
            splay = math.atan2(axis.x, -axis.z)
            splay = clamp(splay, -math.radians(38), math.radians(38))
            frame = Euler((0, -splay, side * math.radians(9)), "XYZ").to_matrix()
            R = frame @ R @ frame.transposed()
    q = (M.transposed() @ R @ M).to_quaternion()
    return q.normalized()


def _loc_delta(arm, bone_name, dx, dy, dz):
    M = arm.data.bones[bone_name].matrix_local.to_3x3()
    return M.inverted() @ Vector((dx, dy, dz))


def _add(rot, bone, rx=0.0, ry=0.0, rz=0.0):
    cur = rot.get(bone)
    if cur is None:
        rot[bone] = (rx, ry, rz)
    else:
        rot[bone] = (cur[0] + rx, cur[1] + ry, cur[2] + rz)


def _loc_add(loc, bone, dx=0.0, dy=0.0, dz=0.0):
    cur = loc.get(bone)
    if cur is None:
        loc[bone] = (dx, dy, dz)
    else:
        loc[bone] = (cur[0] + dx, cur[1] + dy, cur[2] + dz)


def bake_clip(arm, name, frames, keys):
    """Bake key poses (t in 0..1, rot dict, loc dict) to an action and NLA track."""
    frames = int(max(2, frames))
    bone_names = [b.name for b in arm.data.bones]
    bone_set = set(bone_names)
    anim = arm.animation_data or arm.animation_data_create()
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    anim.action = action

    loc_bones = {"Root", "Hips"}
    for _, _, loc in keys:
        if loc:
            loc_bones.update(k for k in loc.keys() if k in bone_set)

    dedup = {}
    for t, rot, loc in keys:
        f = int(round(clamp(float(t), 0.0, 1.0) * frames))
        dedup[f] = (rot or {}, loc or {})

    prev_q = {}
    for f in sorted(dedup.keys()):
        rot, loc = dedup[f]
        for bn in bone_names:
            pb = arm.pose.bones[bn]
            rx, ry, rz = rot.get(bn, (0.0, 0.0, 0.0))
            q = _q_delta(arm, bn, rx, ry, rz)
            prev = prev_q.get(bn)
            if prev is not None and q.dot(prev) < 0.0:
                q.negate()
            prev_q[bn] = q.copy()
            pb.rotation_mode = "QUATERNION"
            pb.rotation_quaternion = q
            pb.keyframe_insert(data_path="rotation_quaternion", frame=f, group=bn)
            if bn in loc_bones:
                vec = loc.get(bn, (0.0, 0.0, 0.0))
                pb.location = _loc_delta(arm, bn, vec[0], vec[1], vec[2])
                pb.keyframe_insert(data_path="location", frame=f, group=bn)
            elif bn == "Root" and "Root" not in bone_set:
                pass

    slot = getattr(anim, "action_slot", None) if hasattr(anim, "action_slot") else None
    if slot is None and hasattr(action, "slots") and len(action.slots) > 0:
        slot = action.slots[0]
    track = anim.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 0, action)
    strip.name = name
    if slot is not None and hasattr(strip, "action_slot"):
        try:
            strip.action_slot = slot
        except Exception as exc:
            print(f"[anim] could not assign action slot for {name}: {exc}")
    try:
        strip.action_frame_start = 0.0
        strip.action_frame_end = float(frames)
        strip.frame_start = 0.0
        strip.frame_end = float(frames)
        strip.extrapolation = "NOTHING"
        strip.blend_type = "REPLACE"
    except Exception:
        pass
    track.mute = True
    anim.action = None
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)
    return name


# ---------------------------------------------------------------------------
# Secondary motion decorator (capes, tails, serpents, fans, hoods, extra arms)
# ---------------------------------------------------------------------------

def _decorate(rot, bones, phase, flare=0.0, hood=0.0, wing=0.0, serpent=1.0, cape=1.0,
              tail=1.0, hood_fold=0.0, serpent_phase_shift=0.0):
    # Capes / cloaks
    for bn in bones:
        if bn.startswith("Cape"):
            parts = bn.split(".")
            seg = 1 if "1" in parts[0] else 2 if "2" in parts[0] else 3
            suffix = parts[1] if len(parts) > 1 else "C"
            off = {"L": 0.9, "C": 0.0, "R": -0.9}.get(suffix, 0.0)
            _add(rot, bn,
                 rx=cape * (3.0 * math.sin(phase - seg * 0.7 + off) + 1.5 * cape),
                 ry=cape * 2.2 * math.sin(phase * 1.0 - seg * 0.5 + off * 0.7),
                 rz=0.0)
    # Tails
    for i in range(1, 5):
        bn = f"Tail{i}"
        if bn in bones:
            _add(rot, bn,
                 rx=tail * 2.5 * math.sin(phase * 0.7 - i * 0.45),
                 ry=0.0,
                 rz=tail * 8.5 * math.sin(phase - i * 0.58))
    # Peacock fan (rests folded; flares up and back)
    if flare > 0.0:
        for idx in range(9):
            bn = f"Fan_{idx + 1:02d}"
            if bn in bones:
                a = (idx - 4) / 4.0
                _add(rot, bn,
                     rx=flare * (92.0 + 3.0 * math.sin(phase + idx * 0.35)),
                     ry=flare * 8.0 * a,
                     rz=flare * 4.0 * a * math.sin(phase + 0.4))
    # Cobra hood (naga passes an empty bone set to this decorator, so treat that as "hood present")
    if ("Hood.L" in bones and "Hood.R" in bones) or len(bones) == 0:
        spread = hood - hood_fold
        _add(rot, "Hood.L", rx=-3.0 * spread, ry=-9.0 * spread, rz=2.0 * spread)
        _add(rot, "Hood.R", rx=-3.0 * spread, ry=9.0 * spread, rz=-2.0 * spread)
    # Kaka wings (folded by default; wing > 0 spreads/flaps)
    if wing > 0.0:
        flap = math.sin(phase)
        lag = math.sin(phase - 0.55)
        lag2 = math.sin(phase - 1.1)
        if "Wing1.L" in bones:
            _add(rot, "Wing1.L", rx=3.0, ry=wing * (-70.0 - 22.0 * flap), rz=0.0)
            _add(rot, "Wing2.L", rx=0.0, ry=wing * (-12.0 - 20.0 * lag), rz=0.0)
            _add(rot, "Wing3.L", rx=0.0, ry=wing * (-8.0 - 16.0 * lag2), rz=0.0)
            _add(rot, "Wing1.R", rx=3.0, ry=wing * (70.0 + 22.0 * flap), rz=0.0)
            _add(rot, "Wing2.R", rx=0.0, ry=wing * (12.0 + 20.0 * lag), rz=0.0)
            _add(rot, "Wing3.R", rx=0.0, ry=wing * (8.0 + 16.0 * lag2), rz=0.0)
    # Twin shoulder serpents (Zohak)
    for key, off in (("A", 0.0), ("B", 1.9)):
        for i in range(1, 6):
            bn = f"Serpent{key}{i}"
            if bn in bones:
                _add(rot, bn,
                     rx=serpent * 2.2 * math.sin(phase * 0.8 - i * 0.4 + off + serpent_phase_shift),
                     ry=serpent * 4.0 * math.sin(phase * 0.9 - i * 0.5 + off + serpent_phase_shift),
                     rz=serpent * 6.0 * math.sin(phase - i * 0.6 + off + serpent_phase_shift))
    # Secondary beast arms (Vizukama)
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        for seg_name, k in (("Upper", 0.0), ("Fore", 0.5), ("Hand", 1.0)):
            bn = f"Arm2_{seg_name}.{side}"
            if bn in bones:
                _add(rot, bn,
                     rx=3.0 * math.sin(phase * 0.8 - k + sgn),
                     ry=sgn * 3.5 * math.sin(phase - k * 0.6),
                     rz=sgn * 5.0 * math.sin(phase - k * 0.7 + sgn * 0.5))


def _serpent_strike(rot, bones, key="A", k=1.0):
    for i in range(1, 6):
        bn = f"Serpent{key}{i}"
        if bn in bones:
            _add(rot, bn,
                 rx=k * (9.0 if i <= 3 else -6.0),
                 ry=k * (4.0 if i % 2 else -4.0),
                 rz=k * (13.0 if i % 2 else -10.0))


# ---------------------------------------------------------------------------
# Biped clips
# ---------------------------------------------------------------------------

def _neutral_pose(rot, arm_bend=15.0):
    _add(rot, "Forearm.L", rx=-arm_bend)
    _add(rot, "Forearm.R", rx=-arm_bend)


def _biped_loop(arm, bones, frames, steps, fn):
    keys = []
    for i in range(steps + 1):
        t = i / steps
        ph = TAU * t
        rot, loc = {}, {}
        fn(ph, t, rot, loc)
        keys.append((t, rot, loc))
    return keys


def _pretty_arms(rot, bend_l=-15.0, bend_r=-15.0):
    _add(rot, "Forearm.L", rx=bend_l)
    _add(rot, "Forearm.R", rx=bend_r)


def _biped_static_keys():
    """Return reusable pose dictionaries for the standard biped action clips."""
    P = {}

    r = {}
    _pretty_arms(r)
    P["neutral"] = (r, {})

    r = {}
    _add(r, "Hips", rx=0)
    r_loc = {"Hips": (0.0, 0.0, -0.07)}
    _add(r, "Spine", rx=16)
    _add(r, "Chest", rx=8)
    _add(r, "Head", rx=-8)
    _add(r, "Thigh.L", rx=-38)
    _add(r, "Thigh.R", rx=-38)
    _add(r, "Shin.L", rx=80)
    _add(r, "Shin.R", rx=80)
    _add(r, "Foot.L", rx=-30)
    _add(r, "Foot.R", rx=-30)
    _add(r, "UpperArm.L", rx=35)
    _add(r, "UpperArm.R", rx=35)
    _pretty_arms(r, -30, -30)
    P["crouch"] = (r, r_loc)

    return P


def _biped_standard_keys(arm, L, bones, clip_name):
    H = L["H"]
    nb = _biped_static_keys()
    is_big = bool(bones & {"SerpentA1", "Wing1.L", "Arm2_Upper.L"})

    if clip_name == "Idle":
        def fn(ph, t, rot, loc):
            s = math.sin(ph)
            _add(rot, "Spine", rx=1.0 * math.sin(ph + 0.3))
            _add(rot, "Chest", rx=-1.2 + 1.8 * s)
            _add(rot, "Neck", rx=-1.0 * s)
            _add(rot, "Head", rx=1.6 * math.sin(ph + 0.7), rz=3.2 * math.sin(ph + 0.4))
            _add(rot, "Shoulder.L", ry=-1.0 * s)
            _add(rot, "Shoulder.R", ry=1.0 * s)
            _add(rot, "UpperArm.L", rx=2.5 * math.sin(ph + 0.4), ry=-1.5 - 1.5 * s)
            _add(rot, "UpperArm.R", rx=2.5 * math.sin(ph + 0.4), ry=1.5 + 1.5 * s)
            _pretty_arms(rot, -16.0 - 3.0 * math.sin(ph + 0.4), -16.0 - 3.0 * math.sin(ph + 0.4))
            _add(rot, "Thigh.L", rx=-2.0, ry=1.0)
            _add(rot, "Thigh.R", rx=-2.0, ry=-1.0)
            _add(rot, "Shin.L", rx=5.0)
            _add(rot, "Shin.R", rx=5.0)
            _add(rot, "Foot.L", rx=-3.0)
            _add(rot, "Foot.R", rx=-3.0)
            _loc_add(loc, "Hips", dz=0.006 * H * s)
            _decorate(rot, bones, ph, flare=0.0, wing=0.0, serpent=0.75, cape=0.8, tail=0.8)
        return _biped_loop(arm, bones, 60, 8, fn)

    if clip_name == "Run":
        def fn(ph, t, rot, loc):
            sL = math.sin(ph)
            sR = -sL
            # Legs: forward swing, heel lift on back leg
            _add(rot, "Thigh.L", rx=6.0 - 44.0 * sL)
            _add(rot, "Thigh.R", rx=6.0 - 44.0 * sR)
            _add(rot, "Shin.L", rx=25.0 + 52.0 * max(0.0, -sL))
            _add(rot, "Shin.R", rx=25.0 + 52.0 * max(0.0, -sR))
            _add(rot, "Foot.L", rx=-10.0 * sL + 8.0)
            _add(rot, "Foot.R", rx=-10.0 * sR + 8.0)
            _add(rot, "Toe.L", rx=-5.0 * max(0.0, -sL))
            _add(rot, "Toe.R", rx=-5.0 * max(0.0, -sR))
            _add(rot, "Hips", rz=4.0 * sL, rx=3.0)
            _add(rot, "Spine", rx=8.0, rz=-3.0 * sL)
            _add(rot, "Chest", rx=6.0 + 2.0 * math.sin(2.0 * ph), rz=-7.0 * sL)
            _add(rot, "Neck", rx=-5.0)
            _add(rot, "Head", rx=-7.0, rz=5.0 * sL)
            _add(rot, "UpperArm.L", rx=42.0 * sL, ry=-7.0)
            _add(rot, "UpperArm.R", rx=-42.0 * sL, ry=7.0)
            _add(rot, "Forearm.L", rx=-68.0 - 12.0 * sL)
            _add(rot, "Forearm.R", rx=-68.0 + 12.0 * sL)
            _add(rot, "Hand.L", rx=-6.0)
            _add(rot, "Hand.R", rx=-6.0)
            _loc_add(loc, "Hips", dz=-H * (0.012 + 0.018 * abs(math.cos(ph))))
            _decorate(rot, bones, ph, flare=0.08, wing=0.0, serpent=1.0, cape=1.5, tail=1.3)
        return _biped_loop(arm, bones, 24, 8, fn)

    if clip_name == "Jump":
        keys = []
        keys.append((0.0, nb["neutral"][0], nb["neutral"][1]))
        # crouch
        r, loc = {}, {}
        _add(r, "Spine", rx=16); _add(r, "Chest", rx=8); _add(r, "Head", rx=-8)
        _add(r, "Thigh.L", rx=-38); _add(r, "Thigh.R", rx=-38)
        _add(r, "Shin.L", rx=80); _add(r, "Shin.R", rx=80)
        _add(r, "Foot.L", rx=-30); _add(r, "Foot.R", rx=-30)
        _add(r, "UpperArm.L", rx=35); _add(r, "UpperArm.R", rx=35)
        _pretty_arms(r, -30, -30)
        _loc_add(loc, "Hips", dz=-0.07 * H)
        keys.append((0.16, r, loc))
        # launch
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.05 * H)
        _add(r, "Spine", rx=-4); _add(r, "Head", rx=-8)
        _add(r, "Thigh.L", rx=-6); _add(r, "Thigh.R", rx=-6)
        _add(r, "Shin.L", rx=8); _add(r, "Shin.R", rx=8)
        _add(r, "Foot.L", rx=28); _add(r, "Foot.R", rx=28)
        _add(r, "UpperArm.L", rx=-150, ry=-15); _add(r, "UpperArm.R", rx=-150, ry=15)
        _pretty_arms(r, -25, -25)
        keys.append((0.32, r, loc))
        # apex tuck
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.38 * H)
        _add(r, "Spine", rx=12); _add(r, "Chest", rx=8); _add(r, "Head", rx=4)
        _add(r, "Thigh.L", rx=-48); _add(r, "Thigh.R", rx=-48)
        _add(r, "Shin.L", rx=92); _add(r, "Shin.R", rx=92)
        _add(r, "Foot.L", rx=10); _add(r, "Foot.R", rx=10)
        _add(r, "UpperArm.L", rx=-120, ry=-22); _add(r, "UpperArm.R", rx=-120, ry=22)
        _pretty_arms(r, -50, -50)
        keys.append((0.48, r, loc))
        # falling
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.16 * H)
        _add(r, "Spine", rx=6)
        _add(r, "Thigh.L", rx=-20); _add(r, "Thigh.R", rx=-20)
        _add(r, "Shin.L", rx=35); _add(r, "Shin.R", rx=35)
        _add(r, "Foot.L", rx=-20); _add(r, "Foot.R", rx=-20)
        _add(r, "UpperArm.L", rx=-50, ry=-25); _add(r, "UpperArm.R", rx=-50, ry=25)
        _pretty_arms(r, -35, -35)
        keys.append((0.66, r, loc))
        # land
        r, loc = {}, {}
        _add(r, "Spine", rx=22); _add(r, "Chest", rx=12); _add(r, "Head", rx=-8)
        _add(r, "Thigh.L", rx=-42); _add(r, "Thigh.R", rx=-42)
        _add(r, "Shin.L", rx=88); _add(r, "Shin.R", rx=88)
        _add(r, "Foot.L", rx=-28); _add(r, "Foot.R", rx=-28)
        _add(r, "UpperArm.L", rx=25, ry=-20); _add(r, "UpperArm.R", rx=25, ry=20)
        _pretty_arms(r, -50, -50)
        _loc_add(loc, "Hips", dz=-0.085 * H)
        keys.append((0.80, r, loc))
        # recover
        r, loc = {}, {}
        _add(r, "Thigh.L", rx=-12); _add(r, "Thigh.R", rx=-12)
        _add(r, "Shin.L", rx=25); _add(r, "Shin.R", rx=25)
        _pretty_arms(r, -20, -20)
        _loc_add(loc, "Hips", dz=-0.025 * H)
        keys.append((0.90, r, loc))
        keys.append((1.0, nb["neutral"][0], nb["neutral"][1]))
        return keys

    if clip_name == "Attack1":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        # wind-up to the right-back
        r, loc = {}, {}
        _add(r, "Spine", rz=14, rx=-4); _add(r, "Chest", rz=28, rx=-6)
        _add(r, "Head", rz=-18)
        _add(r, "UpperArm.R", rx=55, ry=30); _add(r, "Forearm.R", rx=-95)
        _add(r, "UpperArm.L", rx=-20, ry=-10); _add(r, "Forearm.L", rx=-55)
        _add(r, "Thigh.R", rx=12); _add(r, "Shin.R", rx=18)
        _add(r, "Thigh.L", rx=-18); _add(r, "Shin.L", rx=22)
        _loc_add(loc, "Hips", dz=-0.025 * H)
        _decorate(r, bones, TAU * 0.3, serpent=0.9, cape=1.2, tail=1.2)
        if is_big:
            for bn in bones:
                if bn.startswith("Fan_"):
                    _add(r, bn, rx=8)
        keys.append((0.18, r, loc))
        # swing start
        r, loc = {}, {}
        _add(r, "Spine", rz=-6); _add(r, "Chest", rz=-8, rx=8); _add(r, "Head", rz=4)
        _add(r, "UpperArm.R", rx=-34, ry=22); _add(r, "Forearm.R", rx=-70)
        _add(r, "UpperArm.L", rx=5, ry=-12); _add(r, "Forearm.L", rx=-50)
        _add(r, "Thigh.L", rx=-22); _add(r, "Shin.L", rx=26)
        _loc_add(loc, "Hips", dy=-0.015 * H, dz=-0.02 * H)
        _decorate(r, bones, TAU * 0.6, serpent=1.0, cape=1.4, tail=1.2)
        keys.append((0.36, r, loc))
        # strike
        r, loc = {}, {}
        _add(r, "Spine", rx=10, rz=-16); _add(r, "Chest", rx=16, rz=-32); _add(r, "Head", rz=16, rx=4)
        _add(r, "Shoulder.R", rz=-10); _add(r, "UpperArm.R", rx=-68, ry=14, rz=-8); _add(r, "Forearm.R", rx=-37); _add(r, "Hand.R", rx=-15)
        _add(r, "UpperArm.L", rx=-24, ry=-18); _add(r, "Forearm.L", rx=-96)
        _add(r, "Thigh.L", rx=-34); _add(r, "Shin.L", rx=38); _add(r, "Foot.L", rx=-10)
        _add(r, "Thigh.R", rx=18); _add(r, "Shin.R", rx=25); _add(r, "Foot.R", rx=10)
        _loc_add(loc, "Hips", dy=-0.045 * H, dz=-0.025 * H)
        _loc_add(loc, "Root", dy=-0.02 * H)
        _decorate(r, bones, TAU * 1.0, flare=0.22, serpent=1.4, cape=1.9, tail=1.5)
        _serpent_strike(r, bones, "A", 1.0)
        keys.append((0.50, r, loc))
        # follow-through
        r, loc = {}, {}
        _add(r, "Spine", rx=12, rz=-18); _add(r, "Chest", rx=18, rz=-42); _add(r, "Head", rz=20)
        _add(r, "UpperArm.R", rx=-82, ry=14, rz=-10); _add(r, "Forearm.R", rx=-22)
        _add(r, "UpperArm.L", rx=25, ry=-16); _add(r, "Forearm.L", rx=-40)
        _add(r, "Thigh.L", rx=-30); _add(r, "Shin.L", rx=36)
        _add(r, "Thigh.R", rx=16); _add(r, "Shin.R", rx=24)
        _loc_add(loc, "Hips", dy=-0.04 * H, dz=-0.035 * H)
        _loc_add(loc, "Root", dy=-0.018 * H)
        _decorate(r, bones, TAU * 1.4, flare=0.15, serpent=1.3, cape=1.8, tail=1.4)
        _serpent_strike(r, bones, "A", 0.7)
        keys.append((0.64, r, loc))
        # recover
        r, loc = {}, {}
        _add(r, "Chest", rz=-8); _add(r, "Head", rz=4)
        _add(r, "UpperArm.R", rx=-20); _add(r, "Forearm.R", rx=-40)
        _add(r, "UpperArm.L", rx=8); _add(r, "Forearm.L", rx=-30)
        _loc_add(loc, "Hips", dz=-0.01 * H)
        _decorate(r, bones, TAU * 1.8, serpent=0.9, cape=1.0, tail=1.0)
        keys.append((0.82, r, loc))
        keys.append((1.0, nb["neutral"][0], nb["neutral"][1]))
        return keys

    if clip_name == "Attack2":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        spin_rx = 0.0

        def spin_pose(yaw, style=1.0, frac=0.3):
            r, loc = {}, {}
            _add(r, "Root", rz=yaw)
            _add(r, "Chest", rx=10 * style, rz=-10 * style)
            _add(r, "Spine", rx=6 * style)
            _add(r, "Head", rx=-6, rz=12 * style)
            _add(r, "UpperArm.L", rx=-22, ry=-78 * style)
            _add(r, "UpperArm.R", rx=-22, ry=78 * style)
            _pretty_arms(r, -28, -28)
            _add(r, "Thigh.L", rx=-24); _add(r, "Shin.L", rx=36)
            _add(r, "Thigh.R", rx=16); _add(r, "Shin.R", rx=26)
            _loc_add(loc, "Hips", dz=-0.035 * H)
            _decorate(r, bones, TAU * frac, flare=0.25, serpent=1.3, cape=2.2, tail=1.8)
            _serpent_strike(r, bones, "B", 0.8)
            return r, loc

        r0, loc0 = {}, {}
        _add(r0, "Chest", rz=18, rx=-4); _add(r0, "Spine", rz=10); _add(r0, "Head", rz=-12)
        _add(r0, "UpperArm.L", rx=-12, ry=-40); _add(r0, "UpperArm.R", rx=-12, ry=40)
        _pretty_arms(r0, -55, -55)
        _add(r0, "Thigh.L", rx=-14); _add(r0, "Shin.L", rx=22)
        _add(r0, "Thigh.R", rx=8); _add(r0, "Shin.R", rx=16)
        _loc_add(loc0, "Hips", dz=-0.035 * H)
        _decorate(r0, bones, TAU * 0.2, cape=1.2, tail=1.2)
        keys.append((0.14, r0, loc0))
        for idx, (t, yaw) in enumerate(((0.28, 90.0), (0.42, 180.0), (0.56, 270.0), (0.70, 360.0))):
            rr, ll = spin_pose(yaw, 1.0, 0.3 + idx * 0.1)
            keys.append((t, rr, ll))
        # settle, yaw stays at 360 (= 0 visually)
        r, loc = {}, {}
        _add(r, "Root", rz=360.0)
        _add(r, "Chest", rx=4); _add(r, "UpperArm.L", rx=-8, ry=-18); _add(r, "UpperArm.R", rx=-8, ry=18)
        _pretty_arms(r, -30, -30)
        _loc_add(loc, "Hips", dz=-0.015 * H)
        _decorate(r, bones, TAU * 0.95, serpent=0.9, cape=1.0, tail=1.0)
        keys.append((0.86, r, loc))
        r, loc = {}, {}
        _add(r, "Root", rz=360.0)
        _pretty_arms(r)
        keys.append((1.0, r, loc))
        return keys

    if clip_name == "Special":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        # gather
        r, loc = {}, {}
        _add(r, "Spine", rx=12); _add(r, "Chest", rx=8); _add(r, "Head", rx=8)
        _add(r, "Thigh.L", rx=-24); _add(r, "Thigh.R", rx=-24)
        _add(r, "Shin.L", rx=44); _add(r, "Shin.R", rx=44)
        _add(r, "UpperArm.L", rx=22, ry=6); _add(r, "UpperArm.R", rx=22, ry=-6)
        _pretty_arms(r, -100, -100)
        _loc_add(loc, "Hips", dz=-0.035 * H)
        _decorate(r, bones, TAU * 0.25, flare=0.18, serpent=1.1, cape=1.4, tail=1.2)
        keys.append((0.16, r, loc))
        # deep charge
        r, loc = {}, {}
        _add(r, "Spine", rx=18); _add(r, "Chest", rx=12); _add(r, "Head", rx=12)
        _add(r, "Thigh.L", rx=-35); _add(r, "Thigh.R", rx=-35)
        _add(r, "Shin.L", rx=65); _add(r, "Shin.R", rx=65)
        _add(r, "UpperArm.L", rx=38, ry=12); _add(r, "UpperArm.R", rx=38, ry=-12)
        _pretty_arms(r, -115, -115)
        _loc_add(loc, "Hips", dz=-0.07 * H)
        _decorate(r, bones, TAU * 0.5, flare=0.35, serpent=1.2, cape=1.6, tail=1.3)
        keys.append((0.34, r, loc))
        # pre-burst
        r, loc = {}, {}
        _add(r, "Spine", rx=8); _add(r, "Chest", rx=4); _add(r, "Head", rx=2)
        _add(r, "Thigh.L", rx=-28); _add(r, "Thigh.R", rx=-28)
        _add(r, "Shin.L", rx=52); _add(r, "Shin.R", rx=52)
        _add(r, "UpperArm.L", rx=14, ry=22); _add(r, "UpperArm.R", rx=14, ry=-22)
        _pretty_arms(r, -95, -95)
        _loc_add(loc, "Hips", dz=-0.055 * H)
        _decorate(r, bones, TAU * 0.7, flare=0.5, serpent=1.3, cape=1.7, tail=1.4)
        keys.append((0.46, r, loc))
        # burst
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.08 * H)
        _add(r, "Spine", rx=-10); _add(r, "Chest", rx=-14); _add(r, "Head", rx=-16)
        _add(r, "Thigh.L", rx=-6, ry=4); _add(r, "Thigh.R", rx=-6, ry=-4)
        _add(r, "Shin.L", rx=10); _add(r, "Shin.R", rx=10)
        _add(r, "UpperArm.L", rx=-50, ry=-58); _add(r, "Chest", rz=-23); _add(r, "Shoulder.R", rz=-8)
        _add(r, "UpperArm.R", rx=-64, ry=15); _add(r, "Forearm.R", rx=-32)
        _pretty_arms(r, -18, -18)
        _add(r, "Hand.L", rx=-10); _add(r, "Hand.R", rx=-10)
        _loc_add(loc, "Hips", dz=0.02 * H)
        _decorate(r, bones, TAU * 1.0, flare=1.0, serpent=1.8, cape=2.6, tail=1.9)
        _serpent_strike(r, bones, "A", 1.2)
        _serpent_strike(r, bones, "B", 1.2)
        keys.append((0.58, r, loc))
        # hold
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.06 * H)
        _add(r, "Spine", rx=-8); _add(r, "Chest", rx=-10); _add(r, "Head", rx=-12)
        _add(r, "Thigh.L", rx=-4, ry=5); _add(r, "Thigh.R", rx=-4, ry=-5)
        _add(r, "UpperArm.L", rx=-46, ry=-62); _add(r, "UpperArm.R", rx=-46, ry=62)
        _pretty_arms(r, -22, -22)
        _decorate(r, bones, TAU * 1.25, flare=0.9, serpent=1.5, cape=2.2, tail=1.7)
        keys.append((0.70, r, loc))
        # lower
        r, loc = {}, {}
        _add(r, "Spine", rx=2); _add(r, "Head", rx=-2)
        _add(r, "UpperArm.L", rx=-16, ry=-24); _add(r, "UpperArm.R", rx=-16, ry=24)
        _pretty_arms(r, -30, -30)
        _decorate(r, bones, TAU * 1.6, flare=0.3, serpent=1.0, cape=1.3, tail=1.2)
        keys.append((0.84, r, loc))
        keys.append((1.0, nb["neutral"][0], nb["neutral"][1]))
        return keys

    if clip_name == "Ultimate":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        # gather
        r, loc = {}, {}
        _add(r, "Spine", rx=22); _add(r, "Chest", rx=14); _add(r, "Head", rx=8)
        _add(r, "Thigh.L", rx=-36); _add(r, "Thigh.R", rx=-36)
        _add(r, "Shin.L", rx=70); _add(r, "Shin.R", rx=70)
        _add(r, "Foot.L", rx=-22); _add(r, "Foot.R", rx=-22)
        _add(r, "UpperArm.L", rx=42, ry=-10); _add(r, "UpperArm.R", rx=42, ry=10)
        _pretty_arms(r, -55, -55)
        _loc_add(loc, "Hips", dz=-0.06 * H)
        _decorate(r, bones, TAU * 0.2, flare=0.2, serpent=1.2, cape=1.5, tail=1.3)
        keys.append((0.14, r, loc))
        # deep gather
        r, loc = {}, {}
        _add(r, "Spine", rx=28); _add(r, "Chest", rx=16); _add(r, "Head", rx=10)
        _add(r, "Thigh.L", rx=-45); _add(r, "Thigh.R", rx=-45)
        _add(r, "Shin.L", rx=95); _add(r, "Shin.R", rx=95)
        _add(r, "Foot.L", rx=-35); _add(r, "Foot.R", rx=-35)
        _add(r, "UpperArm.L", rx=45, ry=-8); _add(r, "UpperArm.R", rx=45, ry=8)
        _pretty_arms(r, -45, -45)
        _loc_add(loc, "Hips", dz=-0.10 * H)
        _decorate(r, bones, TAU * 0.4, flare=0.4, serpent=1.3, cape=1.7, tail=1.5)
        keys.append((0.28, r, loc))
        # leap / rise
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.42 * H)
        _add(r, "Spine", rx=-14); _add(r, "Chest", rx=-12); _add(r, "Head", rx=-14)
        _add(r, "Thigh.L", rx=-55); _add(r, "Thigh.R", rx=-55)
        _add(r, "Shin.L", rx=95); _add(r, "Shin.R", rx=95)
        _add(r, "UpperArm.L", rx=-155, ry=-15); _add(r, "UpperArm.R", rx=-155, ry=15)
        _pretty_arms(r, -25, -25)
        _decorate(r, bones, TAU * 0.55, flare=0.9, serpent=1.8, cape=2.8, tail=1.9)
        _serpent_strike(r, bones, "A", 1.4)
        _serpent_strike(r, bones, "B", 1.4)
        keys.append((0.46, r, loc))
        # apex/aim
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.48 * H)
        _add(r, "Spine", rx=-8); _add(r, "Chest", rx=-4); _add(r, "Head", rx=-6)
        _add(r, "Thigh.L", rx=-62); _add(r, "Thigh.R", rx=-62)
        _add(r, "Shin.L", rx=100); _add(r, "Shin.R", rx=100)
        _add(r, "UpperArm.L", rx=-160, ry=-10); _add(r, "UpperArm.R", rx=-160, ry=10)
        _pretty_arms(r, -15, -15)
        _decorate(r, bones, TAU * 0.7, flare=1.1, serpent=1.9, cape=3.0, tail=2.0)
        keys.append((0.56, r, loc))
        # slam
        r, loc = {}, {}
        _add(r, "Spine", rx=30); _add(r, "Chest", rx=20); _add(r, "Head", rx=-12)
        _add(r, "Thigh.L", rx=-48); _add(r, "Thigh.R", rx=-48)
        _add(r, "Shin.L", rx=92); _add(r, "Shin.R", rx=92)
        _add(r, "Foot.L", rx=-25); _add(r, "Foot.R", rx=-25)
        _add(r, "UpperArm.L", rx=-55, ry=-25); _add(r, "UpperArm.R", rx=-55, ry=25)
        _pretty_arms(r, -18, -18)
        _loc_add(loc, "Hips", dz=-0.10 * H)
        _decorate(r, bones, TAU * 1.0, flare=1.0, serpent=1.8, cape=3.2, tail=1.7)
        _serpent_strike(r, bones, "A", 1.0)
        _serpent_strike(r, bones, "B", 1.0)
        keys.append((0.66, r, loc))
        # settle impact
        r, loc = {}, {}
        _add(r, "Spine", rx=24); _add(r, "Chest", rx=14); _add(r, "Head", rx=-8)
        _add(r, "Thigh.L", rx=-42); _add(r, "Thigh.R", rx=-42)
        _add(r, "Shin.L", rx=84); _add(r, "Shin.R", rx=84)
        _add(r, "UpperArm.L", rx=-40, ry=-22); _add(r, "UpperArm.R", rx=-40, ry=22)
        _pretty_arms(r, -25, -25)
        _loc_add(loc, "Hips", dz=-0.075 * H)
        _decorate(r, bones, TAU * 1.25, flare=0.65, serpent=1.3, cape=2.0, tail=1.4)
        keys.append((0.80, r, loc))
        # rise
        r, loc = {}, {}
        _add(r, "Spine", rx=8); _add(r, "Chest", rx=4)
        _add(r, "Thigh.L", rx=-14); _add(r, "Thigh.R", rx=-14)
        _add(r, "Shin.L", rx=26); _add(r, "Shin.R", rx=26)
        _pretty_arms(r, -25, -25)
        _loc_add(loc, "Hips", dz=-0.02 * H)
        _decorate(r, bones, TAU * 1.6, flare=0.2, serpent=1.0, cape=1.3, tail=1.1)
        keys.append((0.90, r, loc))
        keys.append((1.0, nb["neutral"][0], nb["neutral"][1]))
        return keys

    if clip_name == "Transform":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        r, loc = {}, {}
        _add(r, "Spine", rx=12); _add(r, "Chest", rx=6); _add(r, "Head", rx=8)
        _add(r, "UpperArm.L", rx=25, ry=12); _add(r, "UpperArm.R", rx=25, ry=-12)
        _pretty_arms(r, -105, -105)
        _add(r, "Thigh.L", rx=-16); _add(r, "Thigh.R", rx=-16)
        _add(r, "Shin.L", rx=30); _add(r, "Shin.R", rx=30)
        _loc_add(loc, "Hips", dz=-0.05 * H)
        _decorate(r, bones, TAU * 0.3, flare=0.2, serpent=1.0, cape=1.2, tail=1.2)
        keys.append((0.20, r, loc))
        r, loc = {}, {}
        _add(r, "Spine", rx=-6); _add(r, "Chest", rx=-6); _add(r, "Head", rx=-8)
        _add(r, "UpperArm.L", rx=-20, ry=-48); _add(r, "UpperArm.R", rx=-20, ry=48)
        _pretty_arms(r, -90, -90)
        _add(r, "Thigh.L", rx=-4, ry=-6); _add(r, "Thigh.R", rx=-4, ry=6)
        _add(r, "Shin.L", rx=12); _add(r, "Shin.R", rx=12)
        _decorate(r, bones, TAU * 0.6, flare=0.65, serpent=1.3, cape=1.8, tail=1.4)
        keys.append((0.38, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.10 * H)
        _add(r, "Spine", rx=-12); _add(r, "Chest", rx=-10); _add(r, "Head", rx=-12)
        _add(r, "UpperArm.L", rx=-30, ry=-72); _add(r, "UpperArm.R", rx=-30, ry=72)
        _pretty_arms(r, -105, -105)
        _add(r, "Thigh.L", ry=-12); _add(r, "Thigh.R", ry=12)
        _add(r, "Shin.L", rx=12); _add(r, "Shin.R", rx=12)
        _loc_add(loc, "Hips", dz=0.02 * H)
        _decorate(r, bones, TAU * 1.0, flare=0.95, serpent=1.7, cape=2.6, tail=1.8)
        _serpent_strike(r, bones, "A", 0.8)
        _serpent_strike(r, bones, "B", 0.8)
        keys.append((0.55, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.11 * H)
        _add(r, "Spine", rx=-13); _add(r, "Chest", rx=-9, rz=3); _add(r, "Head", rx=-13, rz=-3)
        _add(r, "UpperArm.L", rx=-32, ry=-76); _add(r, "UpperArm.R", rx=-32, ry=76)
        _pretty_arms(r, -108, -108)
        _add(r, "Thigh.L", ry=-13); _add(r, "Thigh.R", ry=13)
        _loc_add(loc, "Hips", dz=0.025 * H)
        _decorate(r, bones, TAU * 1.25, flare=1.0, serpent=1.8, cape=2.8, tail=1.9)
        keys.append((0.70, r, loc))
        r, loc = {}, {}
        _add(r, "Spine", rx=2); _add(r, "Head", rx=-2)
        _add(r, "UpperArm.L", rx=-12, ry=-24); _add(r, "UpperArm.R", rx=-12, ry=24)
        _pretty_arms(r, -35, -35)
        _decorate(r, bones, TAU * 1.6, flare=0.3, serpent=1.0, cape=1.3, tail=1.2)
        keys.append((0.85, r, loc))
        keys.append((1.0, nb["neutral"][0], nb["neutral"][1]))
        return keys

    if clip_name == "HitReact":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        r, loc = {}, {}
        _add(r, "Spine", rx=-16); _add(r, "Chest", rx=-12); _add(r, "Head", rx=-20, rz=10)
        _add(r, "Hips", rx=-6)
        _add(r, "UpperArm.L", rx=25, ry=-35); _add(r, "UpperArm.R", rx=25, ry=35)
        _pretty_arms(r, -60, -60)
        _add(r, "Thigh.L", rx=-15); _add(r, "Thigh.R", rx=-15)
        _add(r, "Shin.L", rx=30); _add(r, "Shin.R", rx=30)
        _loc_add(loc, "Hips", dy=0.055 * H, dz=-0.02 * H)
        _decorate(r, bones, TAU * 0.5, serpent=1.2, cape=2.0, tail=1.6)
        keys.append((0.25, r, loc))
        r, loc = {}, {}
        _add(r, "Spine", rx=-10); _add(r, "Chest", rx=-6); _add(r, "Head", rx=-10, rz=5)
        _add(r, "UpperArm.L", rx=15, ry=-25); _add(r, "UpperArm.R", rx=15, ry=25)
        _pretty_arms(r, -45, -45)
        _add(r, "Thigh.L", rx=-10); _add(r, "Thigh.R", rx=-10)
        _add(r, "Shin.L", rx=20); _add(r, "Shin.R", rx=20)
        _loc_add(loc, "Hips", dy=0.035 * H, dz=-0.015 * H)
        _decorate(r, bones, TAU * 1.0, serpent=1.0, cape=1.4, tail=1.2)
        keys.append((0.55, r, loc))
        r, loc = {}, {}
        _pretty_arms(r, -22, -22)
        _add(r, "Spine", rx=3)
        _decorate(r, bones, TAU * 1.5, serpent=0.8, cape=0.9, tail=0.9)
        keys.append((0.80, r, loc))
        keys.append((1.0, nb["neutral"][0], nb["neutral"][1]))
        return keys

    if clip_name == "Defeat":
        keys = [(0.0, nb["neutral"][0], nb["neutral"][1])]
        r, loc = {}, {}
        _add(r, "Spine", rx=-14); _add(r, "Chest", rx=-10); _add(r, "Head", rx=-16)
        _add(r, "UpperArm.L", rx=20, ry=-30); _add(r, "UpperArm.R", rx=20, ry=30)
        _pretty_arms(r, -45, -45)
        _add(r, "Thigh.L", rx=-12); _add(r, "Thigh.R", rx=-12)
        _add(r, "Shin.L", rx=24); _add(r, "Shin.R", rx=24)
        _loc_add(loc, "Hips", dy=0.04 * H, dz=-0.03 * H)
        _decorate(r, bones, TAU * 0.3, serpent=0.9, cape=1.3, tail=1.1)
        keys.append((0.20, r, loc))
        # knees buckle
        r, loc = {}, {}
        _add(r, "Spine", rx=24); _add(r, "Chest", rx=12); _add(r, "Head", rx=-6)
        _add(r, "Thigh.L", rx=-52); _add(r, "Thigh.R", rx=-52)
        _add(r, "Shin.L", rx=102); _add(r, "Shin.R", rx=102)
        _add(r, "UpperArm.L", rx=-20, ry=-18); _add(r, "UpperArm.R", rx=-20, ry=18)
        _pretty_arms(r, -50, -50)
        _loc_add(loc, "Hips", dz=-0.22 * H)
        _decorate(r, bones, TAU * 0.7, serpent=0.8, cape=1.0, tail=1.0)
        keys.append((0.42, r, loc))
        # collapse forward
        r, loc = {}, {}
        _add(r, "Hips", rx=72)
        _add(r, "Spine", rx=8); _add(r, "Chest", rx=6)
        _add(r, "Head", rx=-18)
        _add(r, "UpperArm.L", rx=-20, ry=-48); _add(r, "UpperArm.R", rx=-20, ry=48)
        _pretty_arms(r, -20, -20)
        _add(r, "Thigh.L", rx=-10); _add(r, "Thigh.R", rx=-10)
        _add(r, "Shin.L", rx=24); _add(r, "Shin.R", rx=24)
        _loc_add(loc, "Hips", dz=-0.34 * H)
        _decorate(r, bones, TAU * 1.1, serpent=0.5, cape=0.7, tail=1.0)
        keys.append((0.62, r, loc))
        # settle on ground
        r, loc = {}, {}
        _add(r, "Hips", rx=86)
        _add(r, "Spine", rx=4); _add(r, "Head", rx=-8, rz=8)
        _add(r, "UpperArm.L", rx=-10, ry=-55); _add(r, "UpperArm.R", rx=-10, ry=55)
        _pretty_arms(r, -15, -15)
        _add(r, "Thigh.L", rx=-4); _add(r, "Thigh.R", rx=-4)
        _add(r, "Shin.L", rx=12); _add(r, "Shin.R", rx=12)
        _loc_add(loc, "Hips", dz=-0.39 * H)
        _decorate(r, bones, TAU * 1.5, serpent=0.3, cape=0.4, tail=0.8)
        keys.append((0.80, r, loc))
        keys.append((1.0, r, loc))
        return keys

    return None


def _biped_extra_clips(arm, L, bones, extras):
    H = L["H"]
    out = []

    if "Fly" in extras:
        frames = 32

        def fly_fn(ph, t, rot, loc):
            flap = math.sin(ph)
            lag = math.sin(ph - 0.55)
            lag2 = math.sin(ph - 1.1)
            _add(rot, "Hips", rx=52.0)
            _loc_add(loc, "Hips", dz=0.10 * H + 0.012 * H * math.sin(2.0 * ph))
            _add(rot, "Spine", rx=-8.0)
            _add(rot, "Chest", rx=-6.0)
            _add(rot, "Neck", rx=-16.0)
            _add(rot, "Head", rx=-28.0, rz=2.0 * math.sin(ph))
            _add(rot, "Thigh.L", rx=-24.0); _add(rot, "Thigh.R", rx=-24.0)
            _add(rot, "Shin.L", rx=22.0); _add(rot, "Shin.R", rx=22.0)
            _add(rot, "Foot.L", rx=35.0); _add(rot, "Foot.R", rx=35.0)
            _add(rot, "UpperArm.L", rx=42.0, ry=-12.0 - 6.0 * flap)
            _add(rot, "UpperArm.R", rx=42.0, ry=12.0 + 6.0 * flap)
            _pretty_arms(rot, -28, -28)
            if "Wing1.L" in bones:
                _add(rot, "Wing1.L", rx=8.0, ry=-64.0 - 28.0 * flap, rz=-4.0)
                _add(rot, "Wing2.L", ry=-6.0 - 22.0 * lag)
                _add(rot, "Wing3.L", ry=-4.0 - 18.0 * lag2)
                _add(rot, "Wing1.R", rx=8.0, ry=64.0 + 28.0 * flap, rz=4.0)
                _add(rot, "Wing2.R", ry=6.0 + 22.0 * lag)
                _add(rot, "Wing3.R", ry=4.0 + 18.0 * lag2)
            _decorate(rot, bones, ph, cape=1.0, tail=1.2)
        out.append(("Fly", frames, _biped_loop(arm, bones, frames, 8, fly_fn)))

    if "DiveBomb" in extras:
        keys = []
        # spread wings (hover start)
        r, loc = {}, {}
        _add(r, "Hips", rx=40); _add(r, "Head", rx=-24); _add(r, "Spine", rx=-8)
        _add(r, "Thigh.L", rx=-20); _add(r, "Thigh.R", rx=-20); _add(r, "Shin.L", rx=25); _add(r, "Shin.R", rx=25)
        _add(r, "UpperArm.L", rx=35, ry=-18); _add(r, "UpperArm.R", rx=35, ry=18)
        _pretty_arms(r, -30, -30)
        _loc_add(loc, "Hips", dz=0.12 * H)
        _decorate(r, bones, TAU * 0.0, wing=1.0, cape=1.0, tail=1.0)
        keys.append((0.0, r, loc))
        # tuck wings
        r, loc = {}, {}
        _add(r, "Hips", rx=74); _add(r, "Head", rx=-40); _add(r, "Spine", rx=-10)
        _add(r, "Thigh.L", rx=-8); _add(r, "Thigh.R", rx=-8); _add(r, "Shin.L", rx=10); _add(r, "Shin.R", rx=10)
        _add(r, "Foot.L", rx=35); _add(r, "Foot.R", rx=35)
        _add(r, "UpperArm.L", rx=58, ry=-6); _add(r, "UpperArm.R", rx=58, ry=6)
        _pretty_arms(r, -18, -18)
        if "Wing1.L" in bones:
            _add(r, "Wing1.L", ry=-34, rz=-16); _add(r, "Wing1.R", ry=34, rz=16)
            _add(r, "Wing2.L", ry=-20); _add(r, "Wing2.R", ry=20)
            _add(r, "Wing3.L", ry=-12); _add(r, "Wing3.R", ry=12)
        _loc_add(loc, "Hips", dz=0.20 * H)
        keys.append((0.30, r, loc))
        # dive
        r, loc = {}, {}
        _add(r, "Hips", rx=92); _add(r, "Head", rx=-48); _add(r, "Spine", rx=-12)
        _add(r, "Thigh.L", rx=-4); _add(r, "Thigh.R", rx=-4)
        _add(r, "UpperArm.L", rx=68, ry=-4); _add(r, "UpperArm.R", rx=68, ry=4)
        _pretty_arms(r, -10, -10)
        if "Wing1.L" in bones:
            _add(r, "Wing1.L", ry=-24, rz=-18); _add(r, "Wing1.R", ry=24, rz=18)
            _add(r, "Wing2.L", ry=-14); _add(r, "Wing2.R", ry=14)
        _loc_add(loc, "Hips", dz=0.30 * H)
        _loc_add(loc, "Root", dz=0.12 * H)
        keys.append((0.50, r, loc))
        # strike / impact
        r, loc = {}, {}
        _add(r, "Hips", rx=34); _add(r, "Head", rx=-22); _add(r, "Spine", rx=16); _add(r, "Chest", rx=10)
        _add(r, "Thigh.L", rx=-38); _add(r, "Thigh.R", rx=-38); _add(r, "Shin.L", rx=74); _add(r, "Shin.R", rx=74)
        _add(r, "UpperArm.L", rx=-60, ry=-35); _add(r, "UpperArm.R", rx=-60, ry=35)
        _pretty_arms(r, -20, -20)
        _decorate(r, bones, TAU * 0.5, wing=0.65, cape=2.0, tail=1.5)
        _loc_add(loc, "Hips", dz=-0.05 * H)
        keys.append((0.70, r, loc))
        # recover
        r, loc = {}, {}
        _add(r, "Hips", rx=10); _add(r, "Spine", rx=8)
        _add(r, "Thigh.L", rx=-18); _add(r, "Thigh.R", rx=-18); _add(r, "Shin.L", rx=36); _add(r, "Shin.R", rx=36)
        _pretty_arms(r, -25, -25)
        _decorate(r, bones, TAU * 0.9, wing=0.35, cape=1.2, tail=1.1)
        keys.append((0.86, r, loc))
        keys.append((1.0, {}, {}))
        out.append(("DiveBomb", 34, keys))

    if "HypnoDance" in extras:
        frames = 64

        def dance_fn(ph, t, rot, loc):
            _add(rot, "Hips", rx=4.0 * math.sin(2 * ph), ry=6.0 * math.sin(ph), rz=18.0 * math.sin(ph))
            _loc_add(loc, "Hips", dz=-0.02 * H + 0.016 * H * math.cos(2.0 * ph))
            _add(rot, "Spine", ry=8.0 * math.sin(ph + 0.5), rz=6.0 * math.sin(ph + 0.3))
            _add(rot, "Chest", rx=4.0 * math.sin(2 * ph + 0.4), ry=5.0 * math.sin(ph + 0.6), rz=12.0 * math.sin(ph + 0.6))
            _add(rot, "Neck", ry=-5.0 * math.sin(ph + 0.8))
            _add(rot, "Head", rx=5.0 * math.sin(2 * ph + 0.2), ry=10.0 * math.sin(ph + 0.4), rz=22.0 * math.sin(ph + 1.0))
            _add(rot, "UpperArm.L", rx=-55.0 + 35.0 * math.sin(ph), ry=-45.0 - 25.0 * math.sin(ph + 0.4))
            _add(rot, "UpperArm.R", rx=-55.0 - 35.0 * math.sin(ph), ry=45.0 + 25.0 * math.sin(ph + 0.4))
            _add(rot, "Forearm.L", rx=-95.0 + 25.0 * math.cos(ph))
            _add(rot, "Forearm.R", rx=-95.0 - 25.0 * math.cos(ph))
            _add(rot, "Hand.L", rz=20.0 * math.sin(ph + 0.5))
            _add(rot, "Hand.R", rz=20.0 * math.sin(ph + 0.5))
            _add(rot, "Thigh.L", rx=-10.0 + 12.0 * math.sin(ph))
            _add(rot, "Thigh.R", rx=-10.0 - 12.0 * math.sin(ph))
            _add(rot, "Shin.L", rx=18.0 + 12.0 * math.sin(ph + 0.4))
            _add(rot, "Shin.R", rx=18.0 - 12.0 * math.sin(ph + 0.4))
            _add(rot, "Foot.L", rx=-6.0); _add(rot, "Foot.R", rx=-6.0)
            flare = 0.78 + 0.22 * math.sin(2.0 * ph + 0.5)
            _decorate(rot, bones, ph, flare=flare, cape=1.6, tail=1.4, serpent=1.0)
        out.append(("HypnoDance", frames, _biped_loop(arm, bones, frames, 16, dance_fn)))

    return out


def build_biped_clips(arm, spec, L):
    bones = set(b.name for b in arm.data.bones)
    extras = list(spec.get("extras_clips", []))
    clips = []
    for cname in STANDARD_CLIPS:
        keys = _biped_standard_keys(arm, L, bones, cname)
        if keys is None:
            keys = [(0.0, {}, {}), (1.0, {}, {})]
        frames = _frames_for(cname)
        clips.append((cname, frames, keys))
    clips.extend(_biped_extra_clips(arm, L, bones, extras))
    return clips


def _frames_for(clip_name):
    table = {
        "Idle": 60, "Run": 24, "Jump": 32, "Attack1": 26, "Attack2": 28,
        "Special": 44, "Ultimate": 64, "Transform": 54, "HitReact": 16, "Defeat": 44,
    }
    return table.get(clip_name, 32)


# ---------------------------------------------------------------------------
# Spider clips
# ---------------------------------------------------------------------------

def _spider_gait(rot, L, ph, swing_amp, lift_amp, body_bob):
    s = L.get("scale", 1.0)
    for leg in L["legs"]:
        i = leg["index"]
        side = leg["side"]
        sgn = leg["sign"]
        phase_off = 0.0 if ((i % 2 == 1) == (side == "L")) else math.pi
        phase_off += (i - 1) * 0.10
        lp = ph + phase_off
        swing = swing_amp * math.cos(lp)
        lift = lift_amp * max(0.0, math.sin(lp))
        up, mid, low = leg["names"]
        _add(rot, up, ry=-sgn * lift * 0.85, rz=-sgn * swing)
        _add(rot, mid, ry=-sgn * lift * 0.35, rz=-sgn * swing * 0.35)
        _add(rot, low, ry=sgn * lift * 0.55, rz=sgn * swing * 0.25)
    _add(rot, "Body", rx=1.8 * math.sin(ph * 2.0), rz=2.5 * math.sin(ph))
    _add(rot, "Abdomen1", rx=2.5 * math.sin(ph * 2.0 + 0.5), rz=-3.0 * math.sin(ph))
    _add(rot, "Abdomen2", rx=2.0 * math.sin(ph * 2.0 + 0.9), rz=-2.5 * math.sin(ph - 0.4))
    _add(rot, "Head", rz=-2.0 * math.sin(ph))
    _open = 4.0 + 4.0 * math.sin(ph * 2.0)
    _add(rot, "Mandible.L", rz=_open)
    _add(rot, "Mandible.R", rz=-_open)
    if body_bob != 0.0:
        _loc_add({}, "Body")


def _spider_clip_frames(name):
    return {
        "Idle": 60, "Run": 20, "Jump": 32, "Attack1": 26, "Attack2": 28,
        "Special": 42, "Ultimate": 58, "Transform": 46, "HitReact": 16, "Defeat": 42,
        "Crawl": 32, "WebShot": 32,
    }.get(name, 32)


def _spider_leg_tuck(rot, L, amount, sgn_lift=1.0):
    for leg in L["legs"]:
        sgn = leg["sign"]
        up, mid, low = leg["names"]
        _add(rot, up, ry=-sgn * amount * sgn_lift * 0.9)
        _add(rot, mid, ry=-sgn * amount * sgn_lift * 0.45)
        _add(rot, low, ry=sgn * amount * sgn_lift * 0.15)


def _spider_keys(arm, L, name):
    s = L.get("scale", 1.0)
    H = L["H"]
    keys = []
    if name == "Idle":
        def fn(ph, t, rot, loc):
            for idx, leg in enumerate(L["legs"]):
                sgn = leg["sign"]
                up, mid, low = leg["names"]
                v = 2.2 * math.sin(ph + idx * 0.7)
                _add(rot, up, ry=-sgn * max(0.0, v))
                _add(rot, low, ry=sgn * 1.2 * math.sin(ph + idx * 0.7))
            _add(rot, "Body", rx=1.6 * math.sin(ph), rz=1.2 * math.sin(ph + 0.5))
            _loc_add(loc, "Body", dz=0.045 * s * math.sin(ph))
            _add(rot, "Abdomen1", rx=2.5 * math.sin(ph + 0.4), rz=2.5 * math.sin(ph + 0.3))
            _add(rot, "Abdomen2", rx=2.0 * math.sin(ph + 0.8), rz=2.0 * math.sin(ph - 0.2))
            _add(rot, "Head", rz=4.0 * math.sin(ph + 0.2), rx=2.0 * math.sin(ph))
            op = 5.0 + 5.0 * max(0.0, math.sin(ph * 2.0))
            _add(rot, "Mandible.L", rz=op)
            _add(rot, "Mandible.R", rz=-op)
            _add(rot, "Spinneret", rx=4.0 * math.sin(ph + 1.0))
        for i in range(9):
            t = i / 8.0
            rot, loc = {}, {}
            fn(TAU * t, t, rot, loc)
            keys.append((t, rot, loc))
        return keys

    if name in ("Crawl", "Run"):
        frames = _spider_clip_frames(name)
        is_run = name == "Run"
        steps = 12 if is_run else 10

        def fn(ph, t, rot, loc):
            if is_run:
                _spider_gait(rot, L, ph, 26.0, 22.0, 0.0)
                _loc_add(loc, "Body", dz=0.045 * s * (math.cos(2.0 * ph) - 0.2))
                _add(rot, "Body", rx=3.0 * math.sin(2.0 * ph))
            else:
                _spider_gait(rot, L, ph, 16.0, 14.0, 0.0)
                _loc_add(loc, "Body", dz=0.03 * s * (math.cos(2.0 * ph) - 0.4))
        for i in range(steps + 1):
            t = i / steps
            rot, loc = {}, {}
            fn(TAU * t, t, rot, loc)
            keys.append((t, rot, loc))
        return keys

    if name == "Jump":
        keys.append((0.0, {}, {}))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.22 * s)
        _spider_leg_tuck(r, L, 28.0)
        _add(r, "Body", rx=-4.0)
        keys.append((0.18, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.10 * s)
        _spider_leg_tuck(r, L, -10.0)
        keys.append((0.32, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.62 * s)
        _spider_leg_tuck(r, L, 34.0)
        _add(r, "Body", rx=-12.0)
        _add(r, "Abdomen1", rx=8.0); _add(r, "Abdomen2", rx=6.0)
        _add(r, "Mandible.L", rz=10.0); _add(r, "Mandible.R", rz=-10.0)
        keys.append((0.48, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.22 * s)
        _spider_leg_tuck(r, L, 8.0)
        keys.append((0.68, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.20 * s)
        _spider_leg_tuck(r, L, 24.0)
        _add(r, "Body", rx=5.0)
        keys.append((0.82, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Attack1":
        keys.append((0.0, {}, {}))
        # rear-up wind
        r, loc = {}, {}
        _add(r, "Body", rx=-23.0)
        _loc_add(loc, "Body", dz=0.10 * s, dy=0.06 * s)
        _add(r, "Head", rx=-10.0)
        _add(r, "Mandible.L", rz=20.0); _add(r, "Mandible.R", rz=-20.0)
        for leg in L["legs"]:
            sgn = leg["sign"]
            up, mid, low = leg["names"]
            if leg["index"] == 1:
                _add(r, up, ry=-sgn * 44.0, rz=-sgn * 22.0)
                _add(r, mid, ry=-sgn * 18.0)
                _add(r, low, ry=sgn * 26.0)
            else:
                _add(r, up, ry=sgn * 5.0)
        keys.append((0.22, r, loc))
        # strike forward
        r, loc = {}, {}
        _add(r, "Body", rx=-12.0)
        _loc_add(loc, "Body", dy=-0.18 * s, dz=0.04 * s)
        _add(r, "Head", rx=8.0)
        _add(r, "Mandible.L", rz=28.0); _add(r, "Mandible.R", rz=-28.0)
        for leg in L["legs"]:
            sgn = leg["sign"]
            up, mid, low = leg["names"]
            if leg["index"] == 1:
                _add(r, up, ry=-sgn * 30.0, rz=-sgn * 52.0)
                _add(r, mid, ry=-sgn * 8.0, rz=-sgn * 20.0)
                _add(r, low, ry=sgn * 32.0, rz=sgn * 18.0)
            else:
                _add(r, up, ry=sgn * 4.0)
        keys.append((0.46, r, loc))
        r, loc = {}, {}
        _add(r, "Body", rx=-8.0)
        _loc_add(loc, "Body", dy=-0.12 * s, dz=0.02 * s)
        _add(r, "Mandible.L", rz=16.0); _add(r, "Mandible.R", rz=-16.0)
        for leg in L["legs"]:
            sgn = leg["sign"]
            up, mid, low = leg["names"]
            if leg["index"] == 1:
                _add(r, up, ry=-sgn * 18.0, rz=-sgn * 30.0)
                _add(r, low, ry=sgn * 18.0)
        keys.append((0.64, r, loc))
        keys.append((0.84, {}, {"Body": (0.0, -0.04 * s, 0.0)}))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Attack2":
        keys.append((0.0, {}, {}))
        r, loc = {}, {}
        _add(r, "Root", rz=20.0)
        _loc_add(loc, "Body", dz=-0.06 * s)
        _add(r, "Mandible.L", rz=18.0); _add(r, "Mandible.R", rz=-18.0)
        keys.append((0.15, r, loc))
        for t, yaw in ((0.30, 110.0), (0.45, 200.0), (0.60, 290.0), (0.75, 360.0)):
            r, loc = {}, {}
            _add(r, "Root", rz=yaw)
            _loc_add(loc, "Body", dz=-0.04 * s)
            _add(r, "Mandible.L", rz=24.0); _add(r, "Mandible.R", rz=-24.0)
            _add(r, "Abdomen1", rz=-18.0); _add(r, "Abdomen2", rz=-18.0); _add(r, "Abdomen3", rz=-12.0)
            for leg in L["legs"]:
                sgn = leg["sign"]; up, mid, low = leg["names"]
                _add(r, up, ry=-sgn * (8.0 if leg["index"] in (1, 2) else 0.0), rz=sgn * 6.0)
            keys.append((t, r, loc))
        r, loc = {}, {}
        _add(r, "Root", rz=360.0)
        _loc_add(loc, "Body", dz=-0.02 * s)
        keys.append((0.88, r, loc))
        r, loc = {}, {}
        _add(r, "Root", rz=360.0)
        keys.append((1.0, r, loc))
        return keys

    if name == "Special":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.15 * s, dy=0.06 * s)
        _spider_leg_tuck(r, L, 15.0)
        _add(r, "Abdomen1", rx=-8.0); _add(r, "Abdomen2", rx=-8.0)
        _add(r, "Mandible.L", rz=22.0); _add(r, "Mandible.R", rz=-22.0)
        keys.append((0.22, r, loc))
        r, loc = {}, {}
        _add(r, "Body", rx=-22.0)
        _loc_add(loc, "Body", dz=0.13 * s, dy=0.10 * s)
        _add(r, "Abdomen1", rx=26.0); _add(r, "Abdomen2", rx=22.0); _add(r, "Abdomen3", rx=16.0)
        _add(r, "Spinneret", rx=-20.0)
        for leg in L["legs"]:
            sgn = leg["sign"]; up, mid, low = leg["names"]
            if leg["index"] in (1, 2):
                _add(r, up, ry=-sgn * 42.0, rz=-sgn * 12.0)
                _add(r, low, ry=sgn * 24.0)
        _add(r, "Head", rx=-12.0)
        _add(r, "Mandible.L", rz=30.0); _add(r, "Mandible.R", rz=-30.0)
        keys.append((0.46, r, loc))
        r, loc = {}, {}
        _add(r, "Body", rx=-7.0)
        _loc_add(loc, "Body", dz=0.06 * s, dy=0.02 * s)
        _add(r, "Abdomen1", rx=8.0); _add(r, "Abdomen2", rx=12.0); _add(r, "Abdomen3", rx=8.0)
        _add(r, "Spinneret", rx=16.0)
        _add(r, "Mandible.L", rz=22.0); _add(r, "Mandible.R", rz=-22.0)
        keys.append((0.62, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.04 * s)
        _spider_leg_tuck(r, L, 6.0)
        keys.append((0.82, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Ultimate":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.25 * s)
        _spider_leg_tuck(r, L, 30.0)
        _add(r, "Abdomen1", rx=-6.0); _add(r, "Abdomen2", rx=-6.0)
        keys.append((0.16, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.12 * s)
        _spider_leg_tuck(r, L, -8.0)
        keys.append((0.30, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.85 * s)
        _spider_leg_tuck(r, L, 40.0)
        _add(r, "Body", rx=-16.0); _add(r, "Abdomen1", rx=12.0); _add(r, "Abdomen2", rx=10.0)
        _add(r, "Mandible.L", rz=26.0); _add(r, "Mandible.R", rz=-26.0)
        keys.append((0.48, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.32 * s)
        _spider_leg_tuck(r, L, 10.0)
        keys.append((0.62, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.24 * s)
        _spider_leg_tuck(r, L, 8.0, sgn_lift=-1.0)
        _add(r, "Body", rx=7.0)
        _add(r, "Abdomen1", rx=8.0); _add(r, "Abdomen2", rx=8.0)
        _add(r, "Mandible.L", rz=32.0); _add(r, "Mandible.R", rz=-32.0)
        keys.append((0.74, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.10 * s)
        keys.append((0.88, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Transform":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.16 * s)
        _spider_leg_tuck(r, L, 18.0)
        _add(r, "Abdomen1", rx=-8.0); _add(r, "Abdomen2", rx=-8.0)
        keys.append((0.20, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.16 * s)
        _loc_add(loc, "Body", dz=0.06 * s)
        _spider_leg_tuck(r, L, -6.0)
        _add(r, "Body", rx=-10.0)
        _add(r, "Abdomen1", rx=15.0); _add(r, "Abdomen2", rx=12.0)
        _add(r, "Mandible.L", rz=28.0); _add(r, "Mandible.R", rz=-28.0)
        _add(r, "Head", rx=-10.0)
        keys.append((0.45, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.18 * s)
        _spider_leg_tuck(r, L, -8.0)
        _add(r, "Body", rx=-12.0)
        _add(r, "Abdomen1", rx=18.0); _add(r, "Abdomen2", rx=14.0)
        _add(r, "Mandible.L", rz=34.0); _add(r, "Mandible.R", rz=-34.0)
        _add(r, "Head", rz=8.0)
        keys.append((0.68, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.04 * s)
        keys.append((0.86, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "HitReact":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=0.12 * s)
        _add(r, "Body", rx=9.0)
        _add(r, "Abdomen1", rx=-8.0); _add(r, "Abdomen2", rx=-8.0)
        _add(r, "Head", rx=-8.0)
        _add(r, "Mandible.L", rz=24.0); _add(r, "Mandible.R", rz=-24.0)
        _spider_leg_tuck(r, L, 8.0)
        keys.append((0.25, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=0.06 * s)
        _add(r, "Body", rx=-4.0)
        _spider_leg_tuck(r, L, -3.0)
        keys.append((0.55, r, loc))
        keys.append((0.8, {}, {"Root": (0.0, 0.015 * s, 0.0)}))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Defeat":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.10 * s)
        _add(r, "Body", rx=5.0)
        _spider_leg_tuck(r, L, 10.0)
        keys.append((0.22, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.34 * s)
        _spider_leg_tuck(r, L, 34.0)
        _add(r, "Body", rx=10.0)
        _add(r, "Abdomen1", rx=-10.0); _add(r, "Abdomen2", rx=-12.0)
        _add(r, "Head", rx=12.0)
        keys.append((0.50, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=-0.52 * s, dy=0.04 * s)
        _spider_leg_tuck(r, L, 50.0)
        _add(r, "Body", rx=14.0)
        _add(r, "Abdomen1", rx=-14.0); _add(r, "Abdomen2", rx=-16.0)
        _add(r, "Head", rx=16.0)
        _add(r, "Mandible.L", rz=-4.0); _add(r, "Mandible.R", rz=4.0)
        keys.append((0.78, r, loc))
        keys.append((1.0, r, loc))
        return keys

    if name == "WebShot":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _spider_leg_tuck(r, L, 12.0)
        _loc_add(loc, "Body", dz=-0.05 * s, dy=0.05 * s)
        keys.append((0.18, r, loc))
        r, loc = {}, {}
        _add(r, "Body", rx=-16.0)
        _loc_add(loc, "Body", dz=0.05 * s, dy=0.06 * s)
        _add(r, "Abdomen1", rx=22.0); _add(r, "Abdomen2", rx=20.0); _add(r, "Abdomen3", rx=14.0)
        _add(r, "Spinneret", rx=-18.0)
        for leg in L["legs"]:
            sgn = leg["sign"]; up, mid, low = leg["names"]
            if leg["index"] == 1:
                _add(r, up, ry=-sgn * 46.0, rz=-sgn * 14.0)
                _add(r, mid, ry=-sgn * 14.0)
            elif leg["index"] == 2:
                _add(r, up, ry=-sgn * 14.0, rz=-sgn * 10.0)
        _add(r, "Head", rx=-10.0)
        _add(r, "Mandible.L", rz=16.0); _add(r, "Mandible.R", rz=-16.0)
        keys.append((0.42, r, loc))
        r, loc = {}, {}
        _add(r, "Body", rx=-10.0)
        _loc_add(loc, "Body", dy=-0.04 * s, dz=0.02 * s)
        _add(r, "Abdomen1", rx=4.0); _add(r, "Abdomen2", rx=12.0); _add(r, "Abdomen3", rx=14.0)
        _add(r, "Spinneret", rx=24.0)
        _add(r, "Head", rx=4.0)
        keys.append((0.58, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Body", dz=0.01 * s, dy=0.01 * s)
        _add(r, "Abdomen1", rx=-4.0); _add(r, "Abdomen2", rx=2.0)
        _add(r, "Spinneret", rx=-4.0)
        keys.append((0.76, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    return keys


def build_spider_clips(arm, spec, L):
    clips = []
    names = STANDARD_CLIPS + list(spec.get("extras_clips", []))
    for cname in names:
        keys = _spider_keys(arm, L, cname)
        clips.append((cname, _spider_clip_frames(cname), keys))
    return clips


# ---------------------------------------------------------------------------
# Naga clips
# ---------------------------------------------------------------------------

def _naga_spine_wave(rot, ph, yaw_amp, pitch_amp, upper_only_pitch=True, phase_step=0.58, upper_bias=0.0):
    for i in range(1, 17):
        w = 1.0
        if upper_only_pitch and i < 8:
            pitch_w = 0.15
        else:
            pitch_w = 1.0
        if upper_bias > 0.0 and i < 7:
            w = 0.45
        _add(rot, f"NagaSpine{i:02d}",
             rx=pitch_amp * pitch_w * math.sin(ph * 0.75 - i * 0.42),
             ry=0.0,
             rz=yaw_amp * w * math.sin(ph - i * phase_step))


def _naga_upper(rot, rx=0.0, ry=0.0, rz=0.0, start=12):
    for i in range(start, 17):
        k = (i - start + 1) / (17 - start)
        _add(rot, f"NagaSpine{i:02d}", rx=rx * k, ry=ry * k, rz=rz * k)


def _naga_head(rot, rx=0.0, ry=0.0, rz=0.0, jaw=0.0):
    _add(rot, "Head", rx=rx, ry=ry, rz=rz)
    _add(rot, "Jaw", rx=jaw)


def _naga_frames(name):
    return {
        "Idle": 72, "Run": 30, "Jump": 32, "Attack1": 28, "Attack2": 30,
        "Special": 46, "Ultimate": 64, "Transform": 56, "HitReact": 16, "Defeat": 46,
        "Slither": 34, "CoilCrush": 56,
    }.get(name, 32)


def _naga_keys(arm, L, name):
    keys = []
    if name == "Idle":
        def fn(ph, t, rot, loc):
            _naga_spine_wave(rot, ph, 3.2, 2.4, upper_only_pitch=True, upper_bias=1.0)
            _naga_head(rot, rx=2.5 * math.sin(ph + 0.4), rz=-4.0 * math.sin(ph - 0.3), jaw=2.0 + 2.0 * math.sin(ph * 2))
            _decorate(rot, set(), ph, hood=0.25 + 0.10 * math.sin(ph * 2))
            _add(rot, "Hood.L", ry=-1.5 * math.sin(ph * 2))
            _add(rot, "Hood.R", ry=1.5 * math.sin(ph * 2))
            _loc_add(loc, "Root", dz=0.008 * math.sin(ph * 2) * L.get("scale", 1.0))
        steps = 10
        for i in range(steps + 1):
            t = i / steps
            rot, loc = {}, {}
            fn(TAU * t, t, rot, loc)
            keys.append((t, rot, loc))
        return keys

    if name == "Run":
        def fn(ph, t, rot, loc):
            _naga_spine_wave(rot, ph, 11.0, 5.0, upper_only_pitch=True, upper_bias=0.9)
            _naga_upper(rot, rx=4.0, rz=-6.0 * math.sin(ph - 0.4))
            _naga_head(rot, rx=-3.0, rz=8.0 * math.sin(ph - 0.2), jaw=4.0 + 2.0 * math.sin(ph * 2))
            _decorate(rot, set(), ph, hood=0.15)
            _loc_add(loc, "Root", dz=0.02 * L.get("scale", 1.0) * math.sin(ph * 2))
        steps = 10
        for i in range(steps + 1):
            t = i / steps
            rot, loc = {}, {}
            fn(TAU * t, t, rot, loc)
            keys.append((t, rot, loc))
        return keys

    if name == "Jump":
        keys.append((0.0, {}, {}))
        r, loc = {}, {}
        _naga_upper(r, rx=11.0, start=9)
        _naga_head(r, rx=8.0, jaw=6.0)
        _naga_spine_wave(r, 0.6, 4.0, 3.0)
        keys.append((0.18, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.22)
        _naga_upper(r, rx=-12.0, start=9)
        _naga_head(r, rx=-10.0, jaw=14.0)
        keys.append((0.34, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.62)
        _naga_upper(r, rx=-5.0, rz=8.0, start=8)
        _naga_spine_wave(r, 2.0, 7.0, 4.0)
        _naga_head(r, rx=-8.0, jaw=18.0)
        _decorate(r, set(), TAU * 0.5, hood=0.5)
        keys.append((0.50, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.20)
        _naga_upper(r, rx=10.0, start=9)
        _naga_head(r, rx=6.0, jaw=8.0)
        keys.append((0.68, r, loc))
        r, loc = {}, {}
        _naga_upper(r, rx=16.0, start=8)
        _naga_head(r, rx=10.0, jaw=4.0)
        _naga_spine_wave(r, 3.4, 5.0, 3.0)
        keys.append((0.82, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Attack1":
        keys.append((0.0, {}, {}))
        r, loc = {}, {}
        _naga_upper(r, rx=-8.0, rz=10.0, start=10)
        _naga_spine_wave(r, 1.4, 5.0, 3.0)
        _naga_head(r, rx=-14.0, rz=8.0, jaw=8.0)
        _decorate(r, set(), TAU * 0.25, hood=0.5)
        keys.append((0.22, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=-0.10)
        _naga_upper(r, rx=9.0, rz=-8.0, start=10)
        _naga_spine_wave(r, 2.6, 6.0, 2.0)
        _naga_head(r, rx=-6.0, rz=-6.0, jaw=10.0)
        _decorate(r, set(), TAU * 0.6, hood=0.9)
        keys.append((0.42, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=-0.20)
        _naga_upper(r, rx=20.0, rz=-12.0, start=9)
        _naga_head(r, rx=14.0, rz=-8.0, jaw=34.0)
        _decorate(r, set(), TAU * 0.95, hood=1.1)
        keys.append((0.58, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=-0.13)
        _naga_upper(r, rx=14.0, rz=-5.0, start=10)
        _naga_head(r, rx=10.0, rz=-2.0, jaw=12.0)
        _decorate(r, set(), TAU * 1.3, hood=0.8)
        keys.append((0.72, r, loc))
        keys.append((0.88, {}, {"Root": (0.0, -0.03, 0.0)}))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Attack2":
        keys.append((0.0, {}, {}))
        for t, yaw in ((0.15, 35.0), (0.32, 120.0), (0.48, 210.0), (0.64, 300.0), (0.78, 360.0)):
            r, loc = {}, {}
            _add(r, "Root", rz=yaw)
            _naga_spine_wave(r, yaw * 0.035, 12.0, 4.0, upper_only_pitch=True)
            _naga_upper(r, rx=-4.0, start=12)
            _naga_head(r, rz=8.0 * math.sin(yaw * 0.04), jaw=10.0)
            _decorate(r, set(), yaw * 0.035, hood=0.45)
            keys.append((t, r, loc))
        r, loc = {}, {}
        _add(r, "Root", rz=360.0)
        _naga_spine_wave(r, 1.2, 4.0, 2.0)
        keys.append((0.9, r, loc))
        r, loc = {}, {}
        _add(r, "Root", rz=360.0)
        keys.append((1.0, r, loc))
        return keys

    if name == "Special":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _naga_upper(r, rx=-10.0, rz=8.0, start=9)
        _naga_head(r, rx=-16.0, rz=6.0, jaw=12.0)
        _decorate(r, set(), TAU * 0.25, hood=0.7)
        keys.append((0.20, r, loc))
        r, loc = {}, {}
        _naga_upper(r, rx=-16.0, rz=14.0, start=8)
        _naga_head(r, rx=-22.0, rz=10.0, jaw=26.0)
        _naga_spine_wave(r, 2.0, 5.0, 3.0)
        _decorate(r, set(), TAU * 0.5, hood=1.2)
        keys.append((0.38, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=-0.12)
        _naga_upper(r, rx=8.0, rz=-10.0, start=9)
        _naga_head(r, rx=-4.0, rz=-6.0, jaw=38.0)
        _decorate(r, set(), TAU * 0.72, hood=1.25)
        keys.append((0.52, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=-0.26)
        _naga_upper(r, rx=23.0, rz=-12.0, start=8)
        _naga_head(r, rx=16.0, rz=-6.0, jaw=40.0)
        _decorate(r, set(), TAU * 1.0, hood=1.1)
        keys.append((0.66, r, loc))
        r, loc = {}, {}
        _naga_upper(r, rx=8.0, rz=-4.0, start=10)
        _naga_head(r, rx=4.0, jaw=14.0)
        _decorate(r, set(), TAU * 1.3, hood=0.6)
        keys.append((0.84, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Ultimate":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _naga_spine_wave(r, 0.8, 7.0, 5.0)
        _naga_upper(r, rx=9.0, start=8)
        _naga_head(r, rx=8.0, jaw=10.0)
        keys.append((0.18, r, loc))
        r, loc = {}, {}
        _naga_spine_wave(r, 1.6, 9.0, 6.0)
        _naga_upper(r, rx=-14.0, rz=10.0, start=8)
        _naga_head(r, rx=-22.0, jaw=28.0)
        _decorate(r, set(), TAU * 0.5, hood=1.2)
        keys.append((0.32, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.30)
        _naga_spine_wave(r, 2.4, 8.0, 5.0)
        _naga_upper(r, rx=-18.0, rz=16.0, start=8)
        _naga_head(r, rx=-24.0, rz=10.0, jaw=38.0)
        _decorate(r, set(), TAU * 0.75, hood=1.3)
        keys.append((0.46, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.52)
        _naga_spine_wave(r, 3.2, 10.0, 5.0)
        _naga_upper(r, rx=-10.0, rz=10.0, start=8)
        _naga_head(r, rx=-18.0, rz=6.0, jaw=42.0)
        _decorate(r, set(), TAU * 1.0, hood=1.35)
        keys.append((0.56, r, loc))
        r, loc = {}, {}
        _naga_spine_wave(r, 4.0, 14.0, 8.0)
        _naga_upper(r, rx=24.0, rz=-8.0, start=8)
        _naga_head(r, rx=18.0, jaw=36.0)
        _decorate(r, set(), TAU * 1.25, hood=1.2)
        keys.append((0.68, r, loc))
        r, loc = {}, {}
        _naga_spine_wave(r, 4.8, 8.0, 4.0)
        _naga_upper(r, rx=14.0, start=9)
        _naga_head(r, rx=10.0, jaw=12.0)
        _decorate(r, set(), TAU * 1.5, hood=0.9)
        keys.append((0.82, r, loc))
        r, loc = {}, {}
        _naga_spine_wave(r, 5.6, 4.0, 2.0)
        keys.append((0.92, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Transform":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _naga_spine_wave(r, 0.7, 8.0, 5.0)
        _naga_upper(r, rx=10.0, start=8)
        _naga_head(r, rx=8.0, jaw=8.0)
        keys.append((0.18, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.08)
        _naga_spine_wave(r, 1.8, 9.0, 5.0)
        _naga_upper(r, rx=-14.0, start=8)
        _naga_head(r, rx=-18.0, jaw=24.0)
        _decorate(r, set(), TAU * 0.55, hood=1.15)
        keys.append((0.38, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.16)
        _naga_spine_wave(r, 3.0, 11.0, 6.0)
        _naga_upper(r, rx=-18.0, rz=8.0, start=8)
        _naga_head(r, rx=-20.0, jaw=30.0)
        _decorate(r, set(), TAU * 0.95, hood=1.3)
        keys.append((0.60, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dz=0.12)
        _naga_spine_wave(r, 4.2, 9.0, 4.0)
        _naga_upper(r, rx=-14.0, start=9)
        _naga_head(r, rx=-14.0, jaw=18.0)
        _decorate(r, set(), TAU * 1.3, hood=1.1)
        keys.append((0.76, r, loc))
        r, loc = {}, {}
        _decorate(r, set(), TAU * 1.6, hood=0.5)
        keys.append((0.88, r, loc))
        keys.append((1.0, {}, {}))
        return keys

    if name == "HitReact":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=0.07)
        _naga_upper(r, rx=-13.0, rz=8.0, start=10)
        _naga_head(r, rx=-18.0, rz=10.0, jaw=22.0)
        _naga_spine_wave(r, 0.8, 5.0, 3.0)
        _decorate(r, set(), TAU * 0.5, hood=0.7)
        keys.append((0.25, r, loc))
        r, loc = {}, {}
        _loc_add(loc, "Root", dy=0.035)
        _naga_upper(r, rx=-6.0, rz=4.0, start=11)
        _naga_head(r, rx=-8.0, jaw=10.0)
        _decorate(r, set(), TAU * 1.0, hood=0.5)
        keys.append((0.55, r, loc))
        keys.append((0.8, {}, {"Root": (0.0, 0.01, 0.0)}))
        keys.append((1.0, {}, {}))
        return keys

    if name == "Defeat":
        keys = [(0.0, {}, {})]
        r, loc = {}, {}
        _naga_upper(r, rx=-6.0, start=11)
        _naga_head(r, rx=-12.0, jaw=18.0)
        keys.append((0.18, r, loc))
        r, loc = {}, {}
        _naga_spine_wave(r, 0.9, 5.0, 4.0)
        _naga_upper(r, rx=8.0, start=8)
        _naga_head(r, rx=20.0, jaw=12.0)
        _decorate(r, set(), TAU * 0.5, hood=0.35)
        keys.append((0.4, r, loc))
        r, loc = {}, {}
        _naga_spine_wave(r, 1.6, 2.5, 2.0)
        _naga_upper(r, rx=15.0, start=6)
        _naga_head(r, rx=20.0, jaw=6.0)
        _decorate(r, set(), TAU * 0.7, hood=0.0)
        keys.append((0.65, r, loc))
        r, loc = {}, {}
        _naga_upper(r, rx=18.0, start=5)
        _naga_head(r, rx=16.0, rz=8.0, jaw=3.0)
        _decorate(r, set(), TAU * 0.9, hood=0.0)
        keys.append((0.86, r, loc))
        keys.append((1.0, r, loc))
        return keys

    if name == "Slither":
        def fn(ph, t, rot, loc):
            _naga_spine_wave(rot, ph, 16.0, 4.0, upper_only_pitch=True, phase_step=0.62)
            _naga_upper(rot, rz=-8.0 * math.sin(ph - 0.2), start=12)
            _naga_head(rot, rx=-2.0 + 3.0 * math.sin(ph * 2), rz=12.0 * math.sin(ph - 0.1), jaw=8.0 + 4.0 * math.sin(ph * 2))
            _decorate(rot, set(), ph, hood=0.15)
            _loc_add(loc, "Root", dz=0.018 * L.get("scale", 1.0) * math.sin(ph * 2))
        steps = 12
        for i in range(steps + 1):
            t = i / steps
            rot, loc = {}, {}
            fn(TAU * t, t, rot, loc)
            keys.append((t, rot, loc))
        return keys

    if name == "CoilCrush":
        steps = 14
        for i in range(steps + 1):
            t = i / steps
            squeeze = 0.55 + 0.55 * math.sin(math.pi * clamp((t - 0.12) / 0.7, 0.0, 1.0))
            lift = math.sin(math.pi * t) ** 1.2
            rot, loc = {}, {}
            for j in range(1, 17):
                amp = 9.5 * squeeze * (0.45 + 0.55 * (j / 16.0))
                _add(rot, f"NagaSpine{j:02d}",
                     rx=3.5 * squeeze * math.sin(j * 0.55 + t * TAU * 1.5),
                     ry=0.0,
                     rz=amp * math.sin(j * 0.78 + 0.6) + 2.5 * math.sin(TAU * t + j * 0.5))
            _naga_upper(rot, rx=-6.0 * lift - 4.0 * squeeze, start=10)
            _naga_head(rot, rx=-10.0 * lift, rz=10.0 * math.sin(t * TAU * 2.0), jaw=10.0 + 28.0 * squeeze)
            _decorate(rot, set(), t * TAU * 1.5, hood=0.35 + 0.65 * squeeze)
            _loc_add(loc, "Root", dz=0.06 * lift * L.get("scale", 1.0), dy=0.03 * lift)
            keys.append((t, rot, loc))
        return keys

    return [(0.0, {}, {}), (1.0, {}, {})]


def build_naga_clips(arm, spec, L):
    names = STANDARD_CLIPS + list(spec.get("extras_clips", []))
    clips = []
    for cname in names:
        keys = _naga_keys(arm, L, cname)
        clips.append((cname, _naga_frames(cname), keys))
    return clips


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------

def attach_animations(arm, spec, L):
    arche = spec.get("archetype", "biped")
    if arche == "spider":
        clips = build_spider_clips(arm, spec, L)
    elif arche == "naga":
        clips = build_naga_clips(arm, spec, L)
    else:
        clips = build_biped_clips(arm, spec, L)
    anim = arm.animation_data or arm.animation_data_create()
    if anim.action is not None:
        anim.action = None
    for track in list(anim.nla_tracks):
        anim.nla_tracks.remove(track)
    names = []
    for cname, frames, keys in clips:
        names.append(bake_clip(arm, cname, frames, keys))
    anim = arm.animation_data
    if anim is not None:
        anim.action = None
        anim.use_nla = True
        for track in anim.nla_tracks:
            track.mute = False
    missing = [c for c in STANDARD_CLIPS if c not in names]
    for extra in spec.get("extras_clips", []):
        if extra not in names:
            missing.append(extra)
    if missing:
        raise RuntimeError("Missing clips: " + ", ".join(missing))
    print(f"[anim] {spec['id']} clips: {', '.join(names)}")
    return names
