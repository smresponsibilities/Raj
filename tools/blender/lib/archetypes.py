"""Procedural archetype geometry for all 13 canon characters.

Every character is assembled from authored lofted, tapered and beveled parts:
sculpted torsos, layered armor plates, hands with fingers, facial features,
horn/hair/flame/feather silhouettes, weapons and signature accessories. There
are no raw BoxGeometry / SphereGeometry / CylinderGeometry stand-ins.
"""

import math
import random
from mathutils import Vector, Euler

from geom_lib import (
    V, TAU, clamp, lerp, smoothstep,
    loft_z, loft_path, ellipsoid, tube, flat_ribbon, catmull_rom, prism, plate, unit_plate, rect_outline,
    shield_outline, spike_geom, torus, combine_geoms, rotate_geom, translate_geom,
    scale_geom, mirror_x_geom, half_arch_points, bounds_of_geoms,
)
from rig_lib import (
    torso_weights, line_weights, path_chain_weights, z_chain_weights, rigid_weights,
)


# ---------------------------------------------------------------------------
# Zone / look helpers
# ---------------------------------------------------------------------------

def _z(b, lk, key, fallback=None):
    z = lk.get(key)
    if z in b.zones:
        return z
    if fallback in b.zones:
        return fallback
    for k in ("skin", "armor", "trim", "upper"):
        if k in b.zones:
            return k
    return next(iter(b.zones))


def _s(spec, key, default=0.0):
    return float(spec.get("shape", {}).get(key, default))


def _lk(spec, key, default=1.0):
    return float(spec.get("look", {}).get(key + "_scale", default))


def _hlp(L, name):
    obj = L.get(name)
    return obj.copy() if obj is not None else None


# ---------------------------------------------------------------------------
# Torso / pelvis / belt / skirt core
# ---------------------------------------------------------------------------

def build_torso(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    wt = torso_weights(L)
    pz, sz, cz, cz_top = L["pelvis_z"], L["spine_z"], L["chest_z"], L["chest_top_z"]
    bz = sz + 0.004 * H
    hw, hd = L["hip_body_w"], L["hip_d"]
    ww, wd = L["waist_w"], L["waist_d"]
    cw, cd = L["chest_w"], L["chest_d"]

    pelvis_secs = [
        {"z": pz - 0.075 * H, "rx": hw * 0.76, "ry": hd * 0.82},
        {"z": pz - 0.035 * H, "rx": hw * 0.96, "ry": hd * 1.00},
        {"z": pz + 0.025 * H, "rx": hw * 1.00, "ry": hd * 0.98},
        {"z": sz, "rx": ww * 0.92, "ry": wd * 0.92},
    ]
    b.add("Pelvis", loft_z(pelvis_secs, sides=14), _z(b, lk, "pelvis", "pants"),
          weights_fn=wt, smooth=True)

    torso_secs = [
        {"z": sz - 0.015 * H, "rx": ww * 0.94, "ry": wd * 0.92},
        {"z": sz + 0.025 * H, "rx": ww * 1.02, "ry": wd * 1.00},
        {"z": sz + 0.065 * H, "rx": ww * 1.06, "ry": wd * 1.05, "cy": -0.003 * H},
        {"z": cz - 0.025 * H, "rx": cw * 0.86, "ry": cd * 0.92, "cy": -0.005 * H},
        {"z": cz + 0.040 * H, "rx": cw, "ry": cd * 1.02, "cy": -0.007 * H, "exp": 2.25},
        {"z": cz + 0.105 * H, "rx": cw * 0.97, "ry": cd * 0.94, "cy": -0.002 * H, "exp": 2.1},
        {"z": cz_top - 0.045 * H, "rx": cw * 0.82, "ry": cd * 0.78},
        {"z": cz_top - 0.012 * H, "rx": max(L["neck_r"] * 1.55, cw * 0.42), "ry": max(L["neck_r"] * 1.5, cd * 0.5)},
        {"z": cz_top + 0.008 * H, "rx": L["neck_r"] * 1.15, "ry": L["neck_r"] * 1.15},
    ]
    b.add("Torso", loft_z(torso_secs, sides=14), _z(b, lk, "upper", "skin"),
          weights_fn=wt, smooth=True, mods=[("SUBSURF", 1)])

    neck_secs = [
        {"z": cz_top - 0.010 * H, "rx": L["neck_r"] * 1.18, "ry": L["neck_r"] * 1.12, "cy": 0.004 * H},
        {"z": L["neck_z"] + 0.010 * H, "rx": L["neck_r"] * 1.00, "ry": L["neck_r"] * 1.00},
        {"z": L["head_base_z"] + 0.015 * H, "rx": L["neck_r"] * 0.94, "ry": L["neck_r"] * 0.96, "cy": -0.004 * H},
    ]
    b.add("Neck", loft_z(neck_secs, sides=10), _z(b, lk, "neck", _z(b, lk, "skin")),
          weights_fn=lambda co: {"Neck": 1.0} if co.z < L["head_base_z"] else {"Head": 0.6, "Neck": 0.4},
          smooth=True)

    # Cloth / tunic collar around the neck base.
    collar_style = lk.get("collar_style")
    if collar_style in ("tunic", "high", "armored", "robe"):
        col_h = 0.028 * H if collar_style == "tunic" else 0.045 * H
        crx = L["neck_r"] * (1.42 if collar_style == "tunic" else 1.7)
        csecs = [
            {"z": cz_top - 0.020 * H, "rx": crx, "ry": crx * 0.95, "cy": 0.006 * H},
            {"z": cz_top + col_h * 0.45, "rx": crx * 1.05, "ry": crx * 0.98, "cy": 0.012 * H},
            {"z": cz_top + col_h, "rx": crx * 1.18, "ry": crx * 1.08, "cy": 0.022 * H},
        ]
        b.add("Collar", loft_z(csecs, sides=12), _z(b, lk, "collar", _z(b, lk, "trim")),
              weights_fn=lambda co: {"Chest": 0.65, "Neck": 0.35}, smooth=True, recalc=True)
        if collar_style in ("high", "armored", "robe"):
            band_pts = []
            for i in range(13):
                a = TAU * i / 12.0
                band_pts.append(V(math.cos(a) * crx * 1.08, math.sin(a) * crx * 1.02 + 0.016 * H, cz_top + col_h * 0.86))
            b.add("CollarRim", tube(band_pts[:-1], 0.012 * H, sides=6, samples=24, ref=(0, 0, 1)),
                  _z(b, lk, "trim", "trim"), weights_fn=lambda co: {"Chest": 0.6, "Neck": 0.4}, smooth=True)


def build_belt(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    wt = torso_weights(L)
    bz = L["spine_z"] + 0.006 * H
    rx = L["waist_w"] * 1.08
    ry = L["waist_d"] * 1.12
    band = [
        {"z": bz - 0.030 * H, "rx": rx * 0.97, "ry": ry * 0.97},
        {"z": bz - 0.024 * H, "rx": rx * 1.03, "ry": ry * 1.04},
        {"z": bz + 0.022 * H, "rx": rx * 1.04, "ry": ry * 1.05},
        {"z": bz + 0.028 * H, "rx": rx * 0.98, "ry": ry * 0.98},
    ]
    b.add("BeltBand", loft_z(band, sides=14), _z(b, lk, "belt", "trim"), weights_fn=wt, smooth=True)
    # trim piping along top and bottom of belt
    for k, zz in enumerate((bz - 0.024 * H, bz + 0.022 * H)):
        pts = []
        for i in range(16):
            a = TAU * i / 15.0
            pts.append(V(math.cos(a) * rx * 1.035, math.sin(a) * ry * 1.045, zz))
        b.add(f"BeltPiping{k}", tube(pts[:-1], 0.010 * H, sides=6, samples=30, ref=(0, 0, 1)),
              _z(b, lk, "trim", "trim"), weights_fn=wt, smooth=True)

    scale = _lk(b.spec, "buckle", 1.0)
    bw = 0.090 * H * scale
    bh = 0.095 * H * scale
    front_y = -(ry + 0.012 * H)
    center = V(0.0, front_y, bz + 0.002 * H)
    # outer ornate buckle frame
    outer = shield_outline(bw * 1.22, bh * 1.22)
    b.add("BuckleFrame", plate(center, bw, bh, 0.030 * H, outline=outer, plane="XZ", front_scale=0.90),
          _z(b, lk, "buckle", "trim"), weights_fn=wt, smooth=False,
          mods=[("BEVEL", 0.008 * H, 2)])
    # inner emblem plate, slightly proud of the frame
    inner = shield_outline(bw * 0.80, bh * 0.80)
    inner_c = center + V(0.0, -0.012 * H, 0.0)
    b.add("BuckleEmblem", plate(inner_c, bw * 0.8, bh * 0.8, 0.024 * H, outline=inner, plane="XZ", front_scale=0.82),
          _z(b, lk, "emblem", "trim"), weights_fn=wt, smooth=False,
          mods=[("BEVEL", 0.005 * H, 2)])
    # centre gem
    gem_c = inner_c + V(0.0, -0.014 * H, 0.0)
    b.add("BuckleGem", ellipsoid(gem_c, (bw * 0.25, 0.022 * H * scale, bh * 0.30), sides=10, rings=6, exp=1.4),
          _z(b, lk, "gem", _z(b, lk, "emblem", "emblem")), weights_fn=wt, smooth=True)
    # gold ring around gem
    b.add("BuckleRing", torus(gem_c + V(0.0, 0.012 * H, 0.0), bw * 0.31, 0.013 * H * scale, 18, 6, "Y"),
          _z(b, lk, "trim", "trim"), weights_fn=wt, smooth=True)
    # rune studs left and right of buckle
    for sx in (-1, 1):
        sc = V(sx * bw * 1.05, front_y + 0.012 * H, bz + 0.002 * H)
        b.add(f"BuckleWing{'L' if sx > 0 else 'R'}",
              unit_plate(sc, bw * 0.85, bh * 0.62, 0.022 * H,
                    outline=[(-0.5, 0.0), (-0.15, 0.5), (0.5, 0.30), (0.42, -0.5), (-0.25, -0.42)], plane="XZ"),
              _z(b, lk, "trim", "trim"), weights_fn=wt, smooth=False, mods=[("BEVEL", 0.005 * H, 2)])
    # side pouches / canisters
    for sx, nm in ((1, "L"), (-1, "R")):
        pc = V(sx * rx * 0.98, -ry * 0.10, bz - 0.035 * H)
        b.add(f"BeltPouch.{nm}", ellipsoid(pc, (0.034 * H * scale, 0.028 * H, 0.045 * H), sides=9, rings=5,
                                          exp=2.6, rot=(0.0, 0.0, sx * 0.25)),
              _z(b, lk, "pouch", _z(b, lk, "belt", "belt")), weights_fn=wt, smooth=True)
        b.add(f"BeltPouchFlap.{nm}", plate(pc + V(sx * 0.012 * H, -0.024 * H, 0.012 * H),
                                          0.055 * H * scale, 0.034 * H, 0.014 * H,
                                          outline=rect_outline(0.055 * H * scale, 0.034 * H, 0.008 * H),
                                          plane="XZ"),
              _z(b, lk, "trim", "trim"), weights_fn=wt, smooth=False, mods=[("BEVEL", 0.004 * H, 2)])


def _cloth_ribbon(b, name, controls, half_widths, thickness, zone, weights_fn, normal_hint=(0.0, 1.0, 0.0),
                  mods=None, samples=10, sides=6, exp=2.0):
    g = flat_ribbon(controls, half_widths, thickness, normal_hint=normal_hint, sides=sides, samples=samples, exp=exp)
    return b.add(name, g, zone, weights_fn=weights_fn, smooth=True, mods=mods)


def build_skirt(b):
    L, lk, H, style = b.L, b.spec["look"], b.L["H"], b.spec.get("style", "hero")
    wt = torso_weights(L)
    bz = L["spine_z"] + 0.006 * H
    ww, wd = L["waist_w"], L["waist_d"]
    hw, hd = L["hip_body_w"], L["hip_d"]
    skirt_style = lk.get("skirt_style", "tunic_tails")
    main = _z(b, lk, "skirt", _z(b, lk, "tunic", "upper"))
    alt = _z(b, lk, "skirt_alt", _z(b, lk, "trim", "trim"))
    trim = _z(b, lk, "trim", "trim")

    def hip_weight(cx, side_bone=None, thigh_frac=0.35):
        def fn(co):
            base = wt(co)
            if side_bone is None:
                return base
            t = smoothstep(clamp((bz - 0.01 * H - co.z) / (0.20 * H), 0.0, 1.0)) * thigh_frac
            out = {k: v * (1.0 - t) for k, v in base.items()}
            out[side_bone] = out.get(side_bone, 0.0) + t
            return out
        return fn

    if skirt_style in ("tunic_tails", "coat_tails"):
        # front split tails
        for sx, side in ((1, "L"), (-1, "R")):
            cx = sx * hw * 0.52
            cyf = -hd * 0.92
            controls = [
                V(cx, cyf + 0.005 * H, bz - 0.010 * H),
                V(cx * 1.10, cyf - 0.010 * H, bz - 0.11 * H),
                V(cx * 1.22, cyf - 0.004 * H, bz - 0.22 * H),
                V(cx * 1.28, cyf + 0.015 * H, bz - 0.31 * H),
            ]
            _cloth_ribbon(b, f"TunicTailFront.{side}", controls, [0.050 * H, 0.066 * H, 0.072 * H, 0.052 * H],
                          0.014 * H, main, hip_weight(cx, f"Thigh.{side}", 0.42),
                          normal_hint=(0, 1, 0), samples=10)
            # gold hem ribbon
            hem = [c.copy() for c in controls]
            hem = [V(c[0], c[1] - 0.010 * H, c[2]) for c in hem]
            _cloth_ribbon(b, f"TunicTailFrontTrim.{side}", controls[:1] + controls[1:],
                          [0.055 * H, 0.072 * H, 0.078 * H, 0.058 * H], 0.010 * H,
                          alt, hip_weight(cx, f"Thigh.{side}", 0.42), normal_hint=(0, 1, 0), samples=10)
        # centre back coat tail
        cx = 0.0
        cyb = hd * 1.00
        controls = [
            V(cx, cyb, bz - 0.010 * H),
            V(cx, cyb + 0.035 * H, bz - 0.12 * H),
            V(cx, cyb + 0.058 * H, bz - 0.25 * H),
            V(cx, cyb + 0.062 * H, bz - 0.37 * H),
        ]
        _cloth_ribbon(b, "TunicTailBack", controls, [0.105 * H, 0.125 * H, 0.130 * H, 0.095 * H],
                      0.014 * H, main, hip_weight(cx, None, 0.0), normal_hint=(0, 1, 0), samples=10)
        _cloth_ribbon(b, "TunicTailBackTrim", controls, [0.110 * H, 0.130 * H, 0.135 * H, 0.100 * H],
                      0.010 * H, alt, hip_weight(cx, None, 0.0), normal_hint=(0, 1, 0), samples=10)
        # small front tabard
        cyf = -hd * 1.04
        b.add("TabardFront", plate(V(0.0, cyf - 0.004 * H, bz - 0.085 * H), 0.095 * H, 0.16 * H, 0.016 * H,
                                   outline=shield_outline(0.095 * H, 0.16 * H, 0.3), plane="XZ"),
              alt, weights_fn=hip_weight(0.0, None), smooth=False, mods=[("BEVEL", 0.005 * H, 2)])

    elif skirt_style in ("armor_tassets", "royal_tassets"):
        count = 8 if skirt_style == "royal_tassets" else 6
        for i in range(count):
            a = -math.pi * 0.5 + (i / count) * TAU  # start front
            if i == count - 1:
                pass
            # skip back centre? keep full ring, symmetrical coverage.
            dirx, diry = math.sin(a + math.pi * 0.0) * 0.0, 0.0
            pass
        # explicit symmetric tasset layout
        layouts = [
            ("Front", 0.0, -1.0, 0.14 * H, 0.23 * H, 0.085 * H, None),
            ("FrontL", 1.0, -0.55, 0.22 * H, 0.25 * H, 0.065 * H, "Thigh.L"),
            ("FrontR", -1.0, -0.55, 0.22 * H, 0.25 * H, 0.065 * H, "Thigh.R"),
            ("SideL", 1.0, 0.20, 0.29 * H, 0.27 * H, 0.060 * H, "Thigh.L"),
            ("SideR", -1.0, 0.20, 0.29 * H, 0.27 * H, 0.060 * H, "Thigh.R"),
            ("Back", 0.0, 1.0, 0.16 * H, 0.25 * H, 0.090 * H, None),
            ("BackL", 0.9, 0.78, 0.24 * H, 0.24 * H, 0.062 * H, "Thigh.L"),
            ("BackR", -0.9, 0.78, 0.24 * H, 0.24 * H, 0.062 * H, "Thigh.R"),
        ]
        use_layouts = layouts[:count] if count == 6 else layouts
        # For 6, prefer front, sides and back (skip FrontL/R); remap:
        if count == 6:
            use_layouts = [layouts[0], layouts[1], layouts[2], layouts[3], layouts[4], layouts[5]]
        for nm, dx, dy, drop, width, height, side_bone in use_layouts:
            px = dx * (hw * 0.98 if abs(dx) > 0.1 else 0.0)
            py = dy * (hd * 1.04) if abs(dy) > 0.65 else (0.0 if abs(dx) > 0.5 else dy * hd * 1.02)
            if nm == "Front":
                px, py = 0.0, -hd * 1.08
            if nm == "Back":
                px, py = 0.0, hd * 1.12
            zc = bz - drop
            outlined = shield_outline(width, height, 0.18 + (0.2 if skirt_style == "royal_tassets" else 0.0))
            side_rot = dx * 0.28
            inner_c = V(px, py, zc)
            b.add(f"Tasset.{nm}", plate(inner_c, width, height, 0.030 * H, outline=outlined, plane="XZ",
                                        rot=(0.0, side_rot, 0.0)),
                  _z(b, lk, "tasset", _z(b, lk, "armor", "armor")), weights_fn=hip_weight(px, side_bone, 0.42),
                  smooth=True, mods=[("BEVEL", 0.010 * H, 2)])
            b.add(f"TassetTrim.{nm}", plate(V(px, py - 0.022 * H, zc + height * 0.36), width * 0.68, height * 0.20,
                                            0.020 * H, outline=shield_outline(width * 0.68, height * 0.20, 0.2),
                                            plane="XZ", rot=(0.0, side_rot, 0.0)),
                  _z(b, lk, "trim", "trim"), weights_fn=hip_weight(px, side_bone, 0.42),
                  smooth=True, mods=[("BEVEL", 0.006 * H, 2)])
            # gold stud at tasset tip
            b.add(f"TassetStud.{nm}", ellipsoid(V(px + dx * 0.02 * H, py - 0.026 * H, zc - height * 0.28),
                                               (0.020 * H, 0.015 * H, 0.024 * H), sides=8, rings=4),
                  _z(b, lk, "trim", "trim"), weights_fn=hip_weight(px, side_bone, 0.42), smooth=True)

    elif skirt_style in ("loincloth", "tattered"):
        strips = [
            ("Front", 0.0, -1.04, 0.30 * H, 0.150 * H, None),
            ("FrontL", 0.35, -0.95, 0.34 * H, 0.085 * H, "Thigh.L"),
            ("FrontR", -0.35, -0.95, 0.31 * H, 0.085 * H, "Thigh.R"),
            ("Back", 0.0, 1.08, 0.40 * H, 0.160 * H, None),
            ("BackL", 0.48, 0.92, 0.36 * H, 0.075 * H, "Thigh.L"),
            ("BackR", -0.48, 0.92, 0.38 * H, 0.075 * H, "Thigh.R"),
        ]
        if skirt_style == "tattered":
            strips += [
                ("MidL", 1.02, -0.22, 0.33 * H, 0.065 * H, "Thigh.L"),
                ("MidR", -1.02, -0.22, 0.35 * H, 0.065 * H, "Thigh.R"),
            ]
        for nm, dx, dy, drop, width, side_bone in strips:
            px = dx * hw * 0.85
            py = dy * hd * 1.04
            controls = [
                V(px, py, bz - 0.010 * H),
                V(px * 1.05, py * 1.10, bz - drop * 0.40),
                V(px * 1.12, py * 1.16, bz - drop * 0.78),
                V(px * 1.16, py * 1.18, bz - drop - 0.03 * H),
            ]
            _cloth_ribbon(b, f"Loincloth.{nm}", controls, [width * 0.50, width * 0.56, width * 0.42, 0.010 * H],
                          0.016 * H, main, hip_weight(px, side_bone, 0.38), normal_hint=(0, 1, 0), samples=10)
        # decorative jawbone/metal belt plates hanging over the loincloth
        for sx, nm in ((1, "L"), (-1, "R")):
            c = V(sx * hw * 0.58, -hd * 1.04, bz - 0.07 * H)
            b.add(f"LoinPlate.{nm}", plate(c, 0.085 * H, 0.095 * H, 0.024 * H,
                                           outline=shield_outline(0.085 * H, 0.095 * H), plane="XZ",
                                           rot=(0.0, 0.0, -sx * 0.15)),
                  _z(b, lk, "trim", "trim"), weights_fn=hip_weight(c.x, f"Thigh.{nm}", 0.25),
                  smooth=False, mods=[("BEVEL", 0.008 * H, 2)])

    elif skirt_style == "robe_strips":
        count = 10
        for i in range(count):
            a = (i / count) * TAU + 0.31
            dx, dy = math.sin(a), -math.cos(a)
            length = (0.50 + 0.06 * math.sin(i * 1.7)) * H
            if i in (1, 4, 7, 9):
                length += 0.10 * H
            px = dx * hw * 0.86
            py = dy * hd * 1.05
            width = (0.085 + 0.02 * math.cos(i * 2.1)) * H
            controls = [
                V(px, py, bz - 0.010 * H),
                V(px * 1.12, py * 1.14, bz - length * 0.34),
                V(px * 1.22, py * 1.24, bz - length * 0.68),
                V(px * 1.26, py * 1.30 + 0.02 * H, bz - length),
            ]
            side_bone = "Thigh.L" if dx > 0.45 else "Thigh.R" if dx < -0.45 else None
            zz = main if i % 2 == 0 else _z(b, lk, "robe_alt", alt)
            _cloth_ribbon(b, f"RobeSkirt.{i:02d}", controls, [width * 0.46, width * 0.55, width * 0.42, 0.011 * H],
                          0.014 * H, zz, hip_weight(px, side_bone, 0.30), normal_hint=(dx, dy, 0.0) if abs(dx) > 0.7 or abs(dy) > 0.7 else (0, 1, 0),
                          samples=10, sides=6)

    elif skirt_style == "feather_skirt":
        # short layered show-feathers around the hips for Mayur
        for i in range(10):
            a = (i / 10.0) * TAU
            dx, dy = math.sin(a), -math.cos(a)
            px, py = dx * hw * 0.85, dy * hd * 1.05
            drop = (0.23 + 0.04 * (i % 3)) * H
            controls = [
                V(px, py, bz - 0.01 * H),
                V(px * 1.12, py * 1.12, bz - drop * 0.55),
                V(px * 1.20, py * 1.18, bz - drop),
            ]
            _cloth_ribbon(b, f"HipFeather.{i:02d}", controls, [0.032 * H, 0.045 * H, 0.006 * H], 0.012 * H,
                          main if i % 2 == 0 else alt, hip_weight(px, None, 0.0),
                          normal_hint=(dx, dy, 0.0), samples=8, sides=6)
            eye_c = V(px * 1.17, py * 1.15, bz - drop * 0.72)
            eye = ellipsoid(eye_c, (0.026 * H, 0.012 * H, 0.034 * H), sides=8, rings=5)
            eye = rotate_geom(eye, eye_c, (0.0, -math.degrees(a), 0.0))
            b.add(f"HipFeatherEye.{i:02d}", eye, _z(b, lk, "peacock_eye", "trim"),
                  weights_fn=hip_weight(px, None, 0.0), smooth=True)

    elif skirt_style == "fur_tassets":
        # heavy fur/magma shards around the hips
        for i in range(8):
            a = (i / 8.0) * TAU + 0.2
            dx, dy = math.sin(a), -math.cos(a)
            px, py = dx * hw * 0.92, dy * hd * 1.06
            drop = (0.24 + 0.05 * (i % 2)) * H
            controls = [
                V(px, py, bz - 0.01 * H),
                V(px * 1.12, py * 1.14, bz - drop * 0.5),
                V(px * 1.16, py * 1.2, bz - drop),
            ]
            side_bone = "Thigh.L" if dx > 0.45 else "Thigh.R" if dx < -0.45 else None
            _cloth_ribbon(b, f"FurTasset.{i:02d}", controls, [0.07 * H, 0.085 * H, 0.045 * H], 0.030 * H,
                          main if i % 2 else alt, hip_weight(px, side_bone, 0.22),
                          normal_hint=(dx, dy, 0.0), samples=8, sides=6)


# ---------------------------------------------------------------------------
# Hair
# ---------------------------------------------------------------------------

def add_spiky_hair(b, hc, hw, hd, hh, zone, length_scale=1.0, count_scale=1.0):
    H = b.L["H"]
    # base slicked-back hair cap
    cap_secs = [
        {"z": hc.z + hh * 0.22, "rx": hw * 0.99, "ry": hd * 1.00, "cy": hc.y + 0.03 * hh},
        {"z": hc.z + hh * 0.58, "rx": hw * 1.03, "ry": hd * 1.04, "cy": hc.y + 0.05 * hh},
        {"z": hc.z + hh * 0.88, "rx": hw * 0.88, "ry": hd * 0.94, "cy": hc.y + 0.07 * hh},
        {"z": hc.z + hh * 1.06, "rx": hw * 0.56, "ry": hd * 0.66, "cy": hc.y + 0.06 * hh},
    ]
    b.add("HairCap", loft_z(cap_secs, sides=12), zone, bone="Head", smooth=True)
    # back/nape volume
    b.add("HairNape", ellipsoid(V(0.0, hc.y + hd * 0.55, hc.z + hh * 0.20),
                               (hw * 0.88, hd * 0.48, hh * 0.56), sides=10, rings=5),
          zone, bone="Head", smooth=True)

    def lock(name, base, direction, length, base_r, curve, sides=6):
        d = Vector(direction).normalized()
        cv = Vector(curve)
        controls = [base, base + d * length * 0.45 + cv * 0.35, base + d * length * 0.82 + cv * 0.85, base + d * length + cv * 1.25]
        radii = [base_r, base_r * 0.86, base_r * 0.54, 0.0025 * H]
        g = tube(controls, radii, sides=sides, samples=7, ref=(0, 1, 0))
        b.add(name, g, zone, bone="Head", smooth=True)

    # crown upswept spikes
    for i, xf in enumerate((-0.62, -0.30, 0.0, 0.30, 0.62)):
        base = V(xf * hw, hc.y - hd * 0.10, hc.z + hh * 0.84)
        d = Vector((xf * 0.62, -0.20 + 0.18 * (i % 2), 1.0))
        lock(f"HairCrown{i}", base, d, (0.105 - abs(xf) * 0.03) * H * length_scale, 0.026 * H, (xf * 0.03 * H, 0.060 * H, -0.02 * H))
    # front swept bangs
    for i, xf in enumerate((-0.66, -0.24, 0.22, 0.64)):
        base = V(xf * hw, hc.y - hd * 0.74, hc.z + hh * 0.66)
        d = Vector((xf * 0.55, -0.68, 0.52))
        lock(f"HairBang{i}", base, d, (0.070 - abs(xf) * 0.012) * H * length_scale, 0.024 * H, (xf * 0.035 * H, -0.022 * H, 0.040 * H))
    # sideburn / temple locks
    for sx, nm in ((1, "L"), (-1, "R")):
        base = V(sx * hw * 0.92, hc.y - hd * 0.18, hc.z + hh * 0.48)
        lock(f"HairSide.{nm}", base, (sx * 1.0, 0.18, -0.28), 0.060 * H * length_scale, 0.024 * H, (sx * 0.015 * H, -0.01 * H, -0.025 * H))
        base2 = V(sx * hw * 0.86, hc.y + hd * 0.20, hc.z + hh * 0.72)
        lock(f"HairTemple.{nm}", base2, (sx * 0.9, 0.36, 0.42), 0.068 * H * length_scale, 0.023 * H, (sx * 0.03 * H, 0.02 * H, -0.01 * H))
    # back spikes
    for i, xf in enumerate((-0.58, -0.20, 0.20, 0.58)):
        base = V(xf * hw, hc.y + hd * 0.66, hc.z + hh * 0.50)
        d = Vector((xf * 0.45, 0.92, 0.34))
        lock(f"HairBack{i}", base, d, (0.095 - abs(xf) * 0.018) * H * length_scale, 0.026 * H, (xf * 0.02 * H, 0.03 * H, -0.045 * H))


# ---------------------------------------------------------------------------
# Heads
# ---------------------------------------------------------------------------

def _add_eye_pair(b, hc, hw, hd, hh, zone_eye, dx=0.42, zf=0.12, rx=0.20, ry=0.08, rz=0.105, tilt=14.0, y_frac=0.88):
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * dx, hc.y - hd * y_frac, hc.z + hh * zf)
        g = ellipsoid(c, (hw * rx, hd * ry, hh * rz), sides=10, rings=5)
        g = rotate_geom(g, c, (0.0, -sx * tilt, 0.0))
        b.add(f"Eye.{nm}", g, zone_eye, bone="Head", smooth=True)
        # dark socket rim behind eye
        rim_c = c + V(0.0, hd * 0.035, 0.0)
        b.add(f"EyeSocket.{nm}", ellipsoid(rim_c, (hw * rx * 1.28, hd * ry * 1.2, hh * rz * 1.34), sides=10, rings=5),
              _z(b, b.spec["look"], "socket", _z(b, b.spec["look"], "skin", "skin")), bone="Head", smooth=True)


def _add_brow_pair(b, hc, hw, hd, hh, zone, dx=0.44, zf=0.32, width=0.42, height=0.085, tilt=16.0, thick=0.07, y_frac=0.93):
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * dx, hc.y - hd * y_frac, hc.z + hh * zf)
        g = plate(c, hw * width, hh * height, hd * thick, outline=rect_outline(hw * width, hh * height, hh * 0.03),
                  plane="XZ", rot=(0.0, -sx * tilt, 0.0), front_scale=0.8)
        b.add(f"Brow.{nm}", g, zone, bone="Head", smooth=False, mods=[("BEVEL", 0.004 * b.L["H"], 2)])


def _add_ears(b, hc, hw, hd, hh, zone, scale=1.0, y_off=0.06, zf=-0.04):
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * 1.0, hc.y + hd * y_off, hc.z + hh * zf)
        g = ellipsoid(c, (hw * 0.19 * scale, hd * 0.25 * scale, hh * 0.31 * scale), sides=8, rings=5)
        g = rotate_geom(g, c, (0.0, sx * 8.0, sx * 15.0))
        b.add(f"Ear.{nm}", g, zone, bone="Head", smooth=True)
        b.add(f"EarInner.{nm}", ellipsoid(c + V(sx * hw * 0.02, -hd * 0.10, 0.0),
                                         (hw * 0.09 * scale, hd * 0.10 * scale, hh * 0.17 * scale), sides=7, rings=4),
              _z(b, b.spec["look"], "socket", _z(b, b.spec["look"], "skin", "skin")), bone="Head", smooth=True)


def build_human_head(b, variant="default"):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"], L["head_d"], L["head_h"]
    hc = V(0.0, -0.004 * H, L["head_center_z"])
    skin = _z(b, lk, "skin", "skin")
    hair = _z(b, lk, "hair", "hair")
    eye = _z(b, lk, "eye", "eye")
    brow = _z(b, lk, "brow", hair)
    sock = _z(b, lk, "socket", skin)

    head_secs = [
        {"z": hc.z - hh * 0.98, "rx": hw * 0.56, "ry": hd * 0.62, "cy": hc.y - hd * 0.26},
        {"z": hc.z - hh * 0.82, "rx": hw * 0.74, "ry": hd * 0.78, "cy": hc.y - hd * 0.18},
        {"z": hc.z - hh * 0.46, "rx": hw * 0.88, "ry": hd * 0.88, "cy": hc.y - hd * 0.08},
        {"z": hc.z - hh * 0.05, "rx": hw * 0.97, "ry": hd * 0.97, "cy": hc.y - hd * 0.02},
        {"z": hc.z + hh * 0.40, "rx": hw * 1.00, "ry": hd * 1.01, "cy": hc.y},
        {"z": hc.z + hh * 0.76, "rx": hw * 0.87, "ry": hd * 0.92, "cy": hc.y + hd * 0.03},
        {"z": hc.z + hh * 0.97, "rx": hw * 0.54, "ry": hd * 0.62, "cy": hc.y + hd * 0.04},
    ]
    b.add("HeadSkull", loft_z(head_secs, sides=14), skin, bone="Head", smooth=True)

    # cheek and chin planes for a sculpted face
    b.add("Chin", ellipsoid(V(0.0, hc.y - hd * 0.80, hc.z - hh * 0.78),
                           (hw * 0.34, hd * 0.24, hh * 0.19), sides=10, rings=5), skin, bone="Head", smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(f"Cheek.{nm}", ellipsoid(V(sx * hw * 0.60, hc.y - hd * 0.72, hc.z - hh * 0.20),
                                       (hw * 0.28, hd * 0.22, hh * 0.26), sides=9, rings=5),
              skin, bone="Head", smooth=True)
    # nose bridge + tip
    nose_ctrl = [
        V(0.0, hc.y - hd * 0.92, hc.z + hh * 0.22),
        V(0.0, hc.y - hd * 1.04, hc.z + hh * 0.02),
        V(0.0, hc.y - hd * 1.16, hc.z - hh * 0.12),
        V(0.0, hc.y - hd * 1.05, hc.z - hh * 0.22),
    ]
    b.add("Nose", tube(nose_ctrl, [hw * 0.15, hw * 0.17, hw * 0.22, hw * 0.26], sides=8, samples=9),
          skin, bone="Head", smooth=True)
    _add_ears(b, hc, hw, hd, hh, skin)
    _add_eye_pair(b, hc, hw, hd, hh, eye, dx=0.42, zf=0.10, rx=0.20, ry=0.085, rz=0.100, tilt=15.0)
    _add_brow_pair(b, hc, hw, hd, hh, brow, dx=0.43, zf=0.34, width=0.44, height=0.085, tilt=15.0)
    # mouth
    lip_c = V(0.0, hc.y - hd * 0.86, hc.z - hh * 0.50)
    b.add("Mouth", plate(lip_c, hw * 0.60, hh * 0.065, hd * 0.10, outline=rect_outline(hw * 0.60, hh * 0.065, hh * 0.025),
                         plane="XZ"), _z(b, lk, "lip", sock), bone="Head", smooth=True)
    # lower lip
    b.add("LowerLip", ellipsoid(lip_c + V(0.0, -0.002 * H, -hh * 0.07), (hw * 0.26, hd * 0.08, hh * 0.045), sides=8, rings=4),
          skin, bone="Head", smooth=True)

    if variant == "raj":
        add_spiky_hair(b, hc, hw, hd, hh, hair, length_scale=1.0)
        # saffron headband accent with navy knot and trailing tails
        band_c = hc.z + hh * 0.56
        for i in range(13):
            a = TAU * i / 12.0
            if math.sin(a) < -0.35:
                continue
        pts = []
        for i in range(15):
            a = math.pi * 0.10 + math.pi * 0.80 * (i / 14.0)
            # forehead arc from left temple to right temple across the front
            x = math.cos(a) * hw * 1.01
            z = band_c - 0.02 * hh
            y = hc.y - math.sin(a) * hd * 0.93
            pts.append(V(x, y, z))
        if len(pts) >= 2:
            b.add("Headband", tube(pts, hh * 0.085, sides=6, samples=18), _z(b, lk, "trim", "trim"),
                  bone="Head", smooth=True)
            # navy tails trailing behind the left temple
            for k in range(2):
                tail_ctrl = [
                    pts[0] + V(0, 0.02 * hd, 0),
                    pts[0] + V(-hw * 0.28, hd * (0.55 + 0.2 * k), -hh * 0.20),
                    pts[0] + V(-hw * 0.44, hd * (0.95 + 0.25 * k), -hh * (0.48 + 0.12 * k)),
                ]
                g = flat_ribbon(tail_ctrl, [0.035 * hw, 0.040 * hw, 0.012 * hw], hd * 0.10, normal_hint=(0, 1, 0), sides=6, samples=8)
                b.add(f"HeadbandTail{k}", g, _z(b, lk, "band_tail", "trim"), bone="Head", smooth=True)
    elif variant == "avasta":
        add_spiky_hair(b, hc, hw, hd, hh, hair, length_scale=1.08)
        # celestial circlet across the forehead
        pts = []
        for i in range(15):
            a = math.pi * 0.12 + math.pi * 0.76 * (i / 14.0)
            pts.append(V(math.cos(a) * hw * 1.015, hc.y - math.sin(a) * hd * 0.95, hc.z + hh * 0.50))
        b.add("Circlet", tube(pts, hh * 0.065, sides=6, samples=18), _z(b, lk, "trim", "trim"), bone="Head", smooth=True)
        b.add("CircletGem", plate(V(0.0, hc.y - hd * 1.01, hc.z + hh * 0.50), hw * 0.34, hh * 0.26, hd * 0.12,
                                  outline=shield_outline(hw * 0.34, hh * 0.26, 0.2), plane="XZ"),
              _z(b, lk, "emblem", "trim"), bone="Head", smooth=False, mods=[("BEVEL", 0.004 * H, 2)])


def build_bull_head(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"] * 1.18, L["head_d"] * 1.10, L["head_h"] * 1.02
    hc = V(0.0, -0.035 * H, L["head_center_z"] - 0.004 * H)
    hide = _z(b, lk, "skin", "skin")
    horn = _z(b, lk, "horn", "trim")
    eye = _z(b, lk, "eye", "eye")
    trim = _z(b, lk, "trim", "trim")

    skull_secs = [
        {"z": hc.z - hh * 0.92, "rx": hw * 0.76, "ry": hd * 0.80, "cy": hc.y - hd * 0.18},
        {"z": hc.z - hh * 0.50, "rx": hw * 0.94, "ry": hd * 0.96, "cy": hc.y - hd * 0.08},
        {"z": hc.z, "rx": hw * 1.02, "ry": hd * 1.02, "cy": hc.y},
        {"z": hc.z + hh * 0.48, "rx": hw * 0.98, "ry": hd * 0.94, "cy": hc.y + hd * 0.04},
        {"z": hc.z + hh * 0.88, "rx": hw * 0.72, "ry": hd * 0.72, "cy": hc.y + hd * 0.08},
    ]
    b.add("BullSkull", loft_z(skull_secs, sides=14), hide, bone="Head", smooth=True)
    # heavy brow
    brow_c = V(0.0, hc.y - hd * 0.86, hc.z + hh * 0.34)
    b.add("BrowPlate", unit_plate(brow_c, hw * 2.05, hh * 0.32, hd * 0.30,
                             outline=[(-0.5, -0.18), (-0.36, 0.5), (0.0, 0.62), (0.36, 0.5), (0.5, -0.18), (0.30, -0.5), (0.0, -0.38), (-0.30, -0.5)],
                             plane="XZ"), hide, bone="Head", smooth=True)
    # muzzle
    muzzle_ctrl = [
        V(0.0, hc.y - hd * 0.50, hc.z - hh * 0.14),
        V(0.0, hc.y - hd * 1.04, hc.z - hh * 0.24),
        V(0.0, hc.y - hd * 1.58, hc.z - hh * 0.30),
        V(0.0, hc.y - hd * 1.98, hc.z - hh * 0.34),
    ]
    b.add("BullMuzzle", tube(muzzle_ctrl, [(hw * 0.76, hd * 0.64), (hw * 0.68, hd * 0.58), (hw * 0.62, hd * 0.50), (hw * 0.56, hd * 0.42)],
                             sides=12, samples=12), hide, bone="Head", smooth=True)
    # nose pad and nostrils
    nose_c = V(0.0, hc.y - hd * 2.02, hc.z - hh * 0.34)
    b.add("BullNose", ellipsoid(nose_c, (hw * 0.58, hd * 0.26, hh * 0.36), sides=12, rings=6, exp=2.6),
          _z(b, lk, "nose", "horn"), bone="Head", smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(f"Nostril.{nm}", ellipsoid(nose_c + V(sx * hw * 0.28, -hd * 0.20, hh * 0.02),
                                         (hw * 0.10, hd * 0.08, hh * 0.12), sides=8, rings=4),
              _z(b, lk, "socket", "horn"), bone="Head", smooth=True)
    # lower jaw
    jaw_c = V(0.0, hc.y - hd * 1.32, hc.z - hh * 0.68)
    b.add("BullJaw", ellipsoid(jaw_c, (hw * 0.52, hd * 0.66, hh * 0.26), sides=12, rings=5, exp=2.4),
          hide, bone="Head", smooth=True)
    # nose ring
    ring_c = V(0.0, nose_c.y - hd * 0.22, nose_c.z - hh * 0.52)
    b.add("NoseRing", torus(ring_c, hw * 0.44, hw * 0.075, 18, 7, "Y"), trim, bone="Head", smooth=True)
    # ears
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * 1.34, hc.y + hd * 0.06, hc.z + hh * 0.10)
        g = ellipsoid(c, (hw * 0.42, hd * 0.16, hh * 0.22), sides=9, rings=5)
        g = rotate_geom(g, c, (0.0, sx * 28.0, sx * 20.0))
        b.add(f"BullEar.{nm}", g, hide, bone="Head", smooth=True)
        b.add(f"BullEarInner.{nm}", ellipsoid(c + V(sx * hw * 0.04, -hd * 0.10, 0.0),
                                              (hw * 0.22, hd * 0.07, hh * 0.12), sides=8, rings=4),
              _z(b, lk, "socket", "horn"), bone="Head", smooth=True)
    # eyes (angry small glow)
    _add_eye_pair(b, V(0.0, hc.y - hd * 0.06, hc.z), hw, hd, hh, eye, dx=0.66, zf=0.17, rx=0.14, ry=0.09, rz=0.085, tilt=22.0, y_frac=1.02)
    # huge curved horns
    for sx, nm in ((1, "L"), (-1, "R")):
        base = V(sx * hw * 0.66, hc.y + hd * 0.22, hc.z + hh * 0.72)
        ctrl = [
            base,
            V(sx * hw * 1.55, hc.y + hd * 0.22, hc.z + hh * 0.86),
            V(sx * hw * 2.25, hc.y + hd * 0.12, hc.z + hh * 1.55),
            V(sx * hw * 2.02, hc.y - hd * 0.34, hc.z + hh * 2.16),
            V(sx * hw * 1.20, hc.y - hd * 0.70, hc.z + hh * 2.34),
        ]
        radii = [hw * 0.78, hw * 0.70, hw * 0.54, hw * 0.32, hh * 0.05]
        g = tube(ctrl, radii, sides=11, samples=22, ref=(0, 1, 0))
        b.add(f"BullHorn.{nm}", g, horn, bone="Head", smooth=True)
        # gold horn cuff / rings at the base and first curve
        cuff_ctrl = [base - (ctrl[1] - base).normalized() * hw * 0.08, base + (ctrl[1] - base).normalized() * hw * 0.24]
        b.add(f"BullHornCuff.{nm}", tube(cuff_ctrl, [hw * 0.88, hw * 0.80], sides=11, samples=4), trim, bone="Head", smooth=True)
        midp = ctrl[1].lerp(ctrl[2], 0.55)
        tang = (ctrl[2] - ctrl[1]).normalized()
        b.add(f"BullHornBand.{nm}", tube([midp - tang * hw * 0.10, midp + tang * hw * 0.10], [hw * 0.60, hw * 0.56], sides=10, samples=3),
              trim, bone="Head", smooth=True)
    # mane / tuft between horns and down the nape
    mane = _z(b, lk, "hair", "horn")
    for i, xf in enumerate((-0.5, -0.18, 0.16, 0.5)):
        base = V(xf * hw, hc.y + hd * 0.34, hc.z + hh * 0.86)
        d = V(xf * 0.5, 0.55, 0.85).normalized()
        b.add(f"ManeTuft{i}", spike_geom(base, d, hh * (0.72 - abs(xf) * 0.16), hw * 0.20, curve=(xf * hw * 0.15, 0.35 * hh, -0.25 * hh), sides=7, segments=3),
              mane, bone="Head", smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        for k in range(3):
            base = V(sx * hw * (0.55 + 0.12 * k), hc.y + hd * 0.85, hc.z - hh * (0.20 + 0.28 * k))
            b.add(f"ManeNape.{nm}{k}", spike_geom(base, (sx * 0.35, 0.55, -0.75), hh * 0.62, hw * 0.16,
                                                   curve=(sx * 0.1, 0.2 * hh, -0.2 * hh), sides=7, segments=3),
                  mane, bone="Head", smooth=True)


def build_magma_head(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"], L["head_d"], L["head_h"]
    hc = V(0.0, -0.010 * H, L["head_center_z"])
    rock = _z(b, lk, "skin", "armor")
    glow = _z(b, lk, "emblem", "glow")
    flame = _z(b, lk, "flame", "glow")
    obsidian = _z(b, lk, "obsidian", rock)

    skull_secs = [
        {"z": hc.z - hh * 0.95, "rx": hw * 0.52, "ry": hd * 0.62, "cy": hc.y - hd * 0.20, "exp": 1.5},
        {"z": hc.z - hh * 0.62, "rx": hw * 0.76, "ry": hd * 0.82, "cy": hc.y - hd * 0.10, "exp": 1.4},
        {"z": hc.z - hh * 0.15, "rx": hw * 0.95, "ry": hd * 0.94, "cy": hc.y - hd * 0.02, "exp": 1.5},
        {"z": hc.z + hh * 0.40, "rx": hw * 1.00, "ry": hd * 1.00, "cy": hc.y, "exp": 1.6},
        {"z": hc.z + hh * 0.82, "rx": hw * 0.76, "ry": hd * 0.84, "cy": hc.y + hd * 0.04, "exp": 1.5},
        {"z": hc.z + hh * 0.98, "rx": hw * 0.40, "ry": hd * 0.48, "cy": hc.y + hd * 0.05, "exp": 1.4},
    ]
    b.add("MagmaSkull", loft_z(skull_secs, sides=11), rock, bone="Head", smooth=True)
    # jaw slab and cheek plates
    b.add("MagmaJaw", loft_z([
        {"z": hc.z - hh * 0.98, "rx": hw * 0.50, "ry": hd * 0.56, "cy": hc.y - hd * 0.26, "exp": 1.5},
        {"z": hc.z - hh * 0.72, "rx": hw * 0.62, "ry": hd * 0.66, "cy": hc.y - hd * 0.20, "exp": 1.4},
        {"z": hc.z - hh * 0.55, "rx": hw * 0.54, "ry": hd * 0.56, "cy": hc.y - hd * 0.16, "exp": 1.5},
    ], sides=9), rock, bone="Head", smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        cc = V(sx * hw * 0.72, hc.y - hd * 0.55, hc.z - hh * 0.16)
        g = unit_plate(cc, hw * 0.48, hh * 0.62, hd * 0.40, outline=[(-0.5, -0.4), (0.1, -0.5), (0.5, 0.2), (0.2, 0.5), (-0.4, 0.36)],
                  plane="XZ", rot=(0.0, sx * 18.0, 0.0), front_scale=0.75)
        b.add(f"MagmaCheek.{nm}", g, obsidian, bone="Head", smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
        # brow shards
        bc = V(sx * hw * 0.48, hc.y - hd * 0.90, hc.z + hh * 0.36)
        g = unit_plate(bc, hw * 0.72, hh * 0.18, hd * 0.20, outline=[(-0.5, 0.0), (-0.1, 0.5), (0.5, 0.36), (0.35, -0.28), (-0.25, -0.4)],
                  plane="XZ", rot=(0.0, -sx * 20.0, 0.0), front_scale=0.8)
        b.add(f"MagmaBrow.{nm}", g, obsidian, bone="Head", smooth=False, mods=[("BEVEL", 0.006 * H, 2)])
    # glowing eyes
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * 0.44, hc.y - hd * 0.89, hc.z + hh * 0.14)
        g = ellipsoid(c, (hw * 0.24, hd * 0.10, hh * 0.12), sides=9, rings=5)
        g = rotate_geom(g, c, (0.0, -sx * 20.0, 0.0))
        b.add(f"MagmaEye.{nm}", g, glow, bone="Head", smooth=True)
    # molten mouth crack
    mouth_ctrl = [
        V(-hw * 0.44, hc.y - hd * 0.73, hc.z - hh * 0.50),
        V(-hw * 0.16, hc.y - hd * 0.82, hc.z - hh * 0.42),
        V(hw * 0.12, hc.y - hd * 0.82, hc.z - hh * 0.54),
        V(hw * 0.42, hc.y - hd * 0.74, hc.z - hh * 0.46),
    ]
    b.add("MagmaMouthCrack", tube(mouth_ctrl, [hw * 0.10, hw * 0.13, hw * 0.11, hw * 0.08], sides=7, samples=10, ref=(0, 1, 0)),
          glow, bone="Head", smooth=True)
    # forehead core crack
    b.add("MagmaForeheadCrack", unit_plate(V(0.0, hc.y - hd * 0.97, hc.z + hh * 0.50), hw * 0.22, hh * 0.34, hd * 0.08,
                                      outline=[(0.0, -0.5), (0.5, 0.0), (0.2, 0.5), (-0.35, 0.2), (-0.4, -0.2)], plane="XZ"),
          glow, bone="Head", smooth=False)
    # flame crown: ring of rising curved magma flames
    crown_count = 9
    for i in range(crown_count):
        a = -math.pi * 0.5 + (i - (crown_count - 1) / 2.0) * (math.pi * 0.82 / ((crown_count - 1) / 2.0)) * 0.75
        # distribute around front/top arc: from left side across back to right side
        ang = math.pi * (0.05 + 0.90 * i / (crown_count - 1))
        bx = math.cos(ang) * hw * 0.80
        by = hc.y + math.sin(ang) * hd * 0.50 + hd * 0.02
        bz = hc.z + hh * (0.70 + 0.20 * math.sin(ang))
        base = V(bx, by, bz)
        height = hh * (1.55 + 0.75 * math.sin(ang) + 0.20 * math.sin(i * 2.3))
        d = V(bx * 0.35 / max(hw, 1e-5), -0.10 + 0.5 * math.sin(ang), 1.0).normalized()
        cv = V(bx * 0.22 / max(hw, 1e-5), 0.45 * hh, -0.15 * hh)
        g = tube([base, base + d * height * 0.45 + cv * 0.25, base + d * height * 0.85 + cv * 0.85, base + d * height + cv * 1.65],
                 [hw * 0.32, hw * 0.25, hw * 0.13, 0.002], sides=8, samples=9, ref=(0, 1, 0))
        b.add(f"FlameCrown{i}", g, flame if i % 2 == 0 else _z(b, lk, "flame_alt", glow), bone="Head", smooth=True)
    # two front horn-like obsidian shards
    for sx, nm in ((1, "L"), (-1, "R")):
        base = V(sx * hw * 0.62, hc.y - hd * 0.10, hc.z + hh * 0.80)
        g = tube([base, base + V(sx * hw * 0.62, -hd * 0.1, hh * 0.55), base + V(sx * hw * 0.90, -hd * 0.25, hh * 1.08)],
                 [hw * 0.32, hw * 0.22, 0.002], sides=8, samples=9)
        b.add(f"MagmaHorn.{nm}", g, obsidian, bone="Head", smooth=False)


def build_crow_head(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"], L["head_d"], L["head_h"]
    hc = V(0.0, -0.030 * H, L["head_center_z"] + 0.004 * H)
    feather = _z(b, lk, "skin", "feather")
    sheen = _z(b, lk, "feather_sheen", feather)
    beak = _z(b, lk, "beak", _z(b, lk, "horn", "trim"))
    lens = _z(b, lk, "lens", _z(b, lk, "emblem", "trim"))
    frame = _z(b, lk, "trim", "trim")
    trim = _z(b, lk, "trim", "trim")

    skull_secs = [
        {"z": hc.z - hh * 0.90, "rx": hw * 0.52, "ry": hd * 0.64, "cy": hc.y - hd * 0.22},
        {"z": hc.z - hh * 0.45, "rx": hw * 0.80, "ry": hd * 0.86, "cy": hc.y - hd * 0.10},
        {"z": hc.z + hh * 0.05, "rx": hw * 0.98, "ry": hd * 0.98, "cy": hc.y},
        {"z": hc.z + hh * 0.52, "rx": hw * 1.00, "ry": hd * 1.02, "cy": hc.y + hd * 0.03},
        {"z": hc.z + hh * 0.86, "rx": hw * 0.76, "ry": hd * 0.82, "cy": hc.y + hd * 0.05},
        {"z": hc.z + hh * 0.98, "rx": hw * 0.40, "ry": hd * 0.50, "cy": hc.y + hd * 0.05},
    ]
    b.add("CrowSkull", loft_z(skull_secs, sides=12), feather, bone="Head", smooth=True)
    # upper curved beak
    beak_ctrl = [
        V(0.0, hc.y - hd * 0.76, hc.z + hh * 0.10),
        V(0.0, hc.y - hd * 1.26, hc.z + hh * 0.07),
        V(0.0, hc.y - hd * 1.68, hc.z - hh * 0.12),
        V(0.0, hc.y - hd * 1.92, hc.z - hh * 0.52),
    ]
    b.add("CrowBeakUpper", tube(beak_ctrl, [hw * 0.46, hw * 0.40, hw * 0.26, 0.010 * H], sides=9, samples=14, ref=(1, 0, 0)),
          beak, bone="Head", smooth=True)
    lower_ctrl = [
        V(0.0, hc.y - hd * 0.74, hc.z - hh * 0.14),
        V(0.0, hc.y - hd * 1.18, hc.z - hh * 0.20),
        V(0.0, hc.y - hd * 1.48, hc.z - hh * 0.32),
    ]
    b.add("CrowBeakLower", tube(lower_ctrl, [hw * 0.34, hw * 0.26, 0.010 * H], sides=8, samples=10, ref=(1, 0, 0)),
          beak, bone="Head", smooth=True)
    # reflective sunglasses: backing frame plates, lenses, bridge, temple arms
    eye_z = hc.z + hh * 0.18
    front_y = hc.y - hd * 0.98
    for sx, nm in ((1, "L"), (-1, "R")):
        lc = V(sx * hw * 0.42, front_y - 0.010 * H, eye_z)
        lw, lh = hw * 0.86, hh * 0.40
        # wrap/lens frames
        frame_g = plate(lc + V(0.0, 0.007 * H, 0.0), lw * 1.16, lh * 1.20, 0.022 * H,
                        outline=rect_outline(lw * 1.16, lh * 1.20, lw * 0.18), plane="XZ",
                        rot=(0.0, -sx * 6.0, sx * 12.0), front_scale=0.92)
        b.add(f"SunglassesFrame.{nm}", frame_g, frame, bone="Head", smooth=False, mods=[("BEVEL", 0.005 * H, 2)])
        lens_g = plate(lc, lw, lh, 0.018 * H,
                       outline=rect_outline(lw, lh, lw * 0.20), plane="XZ",
                       rot=(0.0, -sx * 6.0, sx * 12.0), front_scale=0.85)
        b.add(f"SunglassesLens.{nm}", lens_g, lens, bone="Head", smooth=True, mods=[("BEVEL", 0.004 * H, 2)])
        # temple arm
        a0 = V(sx * hw * 0.88, front_y + 0.005 * H, eye_z + hh * 0.02)
        a1 = V(sx * hw * 1.04, hc.y - hd * 0.10, eye_z + hh * 0.06)
        a2 = V(sx * hw * 1.02, hc.y + hd * 0.30, eye_z + hh * 0.04)
        b.add(f"SunglassesArm.{nm}", tube([a0, a1, a2], [0.011 * H, 0.012 * H, 0.008 * H], sides=7, samples=8),
              frame, bone="Head", smooth=True)
    bridge_c = V(0.0, front_y - 0.004 * H, eye_z + hh * 0.02)
    b.add("SunglassesBridge", plate(bridge_c, hw * 0.30, hh * 0.12, 0.020 * H,
                                    outline=rect_outline(hw * 0.30, hh * 0.12, hh * 0.04), plane="XZ"),
          frame, bone="Head", smooth=False, mods=[("BEVEL", 0.004 * H, 2)])
    # gold accent bar across top of frames
    b.add("SunglassesGoldBar", plate(V(0.0, front_y - 0.016 * H, eye_z + hh * 0.26), hw * 1.62, hh * 0.075, 0.018 * H,
                                     outline=rect_outline(hw * 1.62, hh * 0.075, hh * 0.03), plane="XZ"),
          trim, bone="Head", smooth=True, mods=[("BEVEL", 0.004 * H, 2)])
    # crown / nape feather crest
    for i, xf in enumerate((-0.72, -0.36, 0.0, 0.36, 0.72)):
        base = V(xf * hw * 0.86, hc.y + hd * 0.34, hc.z + hh * 0.80)
        ctrl = [
            base,
            base + V(xf * hw * 0.30, hd * 0.28, hh * 0.46),
            base + V(xf * hw * 0.44, hd * 0.66, hh * 0.28 + 0.1 * hh),
        ]
        g = flat_ribbon(ctrl, [0.020 * H, 0.034 * H, 0.004 * H], 0.022 * H, normal_hint=(0, 0, 1), sides=6, samples=8)
        b.add(f"CrowCrest{i}", g, sheen if i % 2 else feather, bone="Head", smooth=True)
    # cheek ruff feathers
    for sx, nm in ((1, "L"), (-1, "R")):
        for k in range(3):
            base = V(sx * hw * 0.82, hc.y + hd * 0.10 + 0.10 * hd * k, hc.z - hh * 0.12 - 0.14 * hh * k)
            ctrl = [base, base + V(sx * hw * 0.30, hd * 0.22, -hh * 0.16), base + V(sx * hw * 0.44, hd * 0.44, -hh * 0.34)]
            g = flat_ribbon(ctrl, [0.018 * H, 0.030 * H, 0.004 * H], 0.020 * H, normal_hint=(0, 0, 1), sides=6, samples=8)
            b.add(f"CrowRuff.{nm}{k}", g, feather if k % 2 else sheen, bone="Head", smooth=True)


def build_peacock_head(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"], L["head_d"], L["head_h"]
    hc = V(0.0, -0.010 * H, L["head_center_z"] + 0.006 * H)
    feather = _z(b, lk, "head_feather", _z(b, lk, "feather", _z(b, lk, "skin", "feather")))
    face = _z(b, lk, "face", _z(b, lk, "skin", "feather"))
    beak = _z(b, lk, "beak", _z(b, lk, "trim", "trim"))
    eye = _z(b, lk, "eye", "trim")
    trim = _z(b, lk, "trim", "trim")
    eye_spot = _z(b, lk, "peacock_eye", "trim")

    skull_secs = [
        {"z": hc.z - hh * 0.88, "rx": hw * 0.50, "ry": hd * 0.60, "cy": hc.y - hd * 0.18},
        {"z": hc.z - hh * 0.42, "rx": hw * 0.78, "ry": hd * 0.84, "cy": hc.y - hd * 0.08},
        {"z": hc.z + hh * 0.08, "rx": hw * 0.96, "ry": hd * 0.98, "cy": hc.y},
        {"z": hc.z + hh * 0.54, "rx": hw * 1.00, "ry": hd * 1.02, "cy": hc.y + hd * 0.04},
        {"z": hc.z + hh * 0.88, "rx": hw * 0.72, "ry": hd * 0.80, "cy": hc.y + hd * 0.06},
        {"z": hc.z + hh * 0.98, "rx": hw * 0.36, "ry": hd * 0.46, "cy": hc.y + hd * 0.06},
    ]
    b.add("PeacockSkull", loft_z(skull_secs, sides=12), feather, bone="Head", smooth=True)
    # pale face mask patches around the eyes
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * 0.42, hc.y - hd * 0.80, hc.z + hh * 0.06)
        g = ellipsoid(c, (hw * 0.38, hd * 0.30, hh * 0.42), sides=10, rings=5)
        b.add(f"PeacockFacePatch.{nm}", g, face, bone="Head", smooth=True)
        ec = V(sx * hw * 0.46, hc.y - hd * 0.94, hc.z + hh * 0.14)
        eg = ellipsoid(ec, (hw * 0.20, hd * 0.11, hh * 0.17), sides=10, rings=5)
        eg = rotate_geom(eg, ec, (0.0, -sx * 12.0, 0.0))
        b.add(f"PeacockEye.{nm}", eg, eye, bone="Head", smooth=True)
        # upper eyelid feather slash
        bc = V(sx * hw * 0.45, hc.y - hd * 0.95, hc.z + hh * 0.32)
        bg = plate(bc, hw * 0.48, hh * 0.12, hd * 0.12, outline=rect_outline(hw * 0.48, hh * 0.12, hh * 0.04),
                   plane="XZ", rot=(0.0, -sx * 18.0, 0.0), front_scale=0.8)
        b.add(f"PeacockLid.{nm}", bg, trim, bone="Head", smooth=False, mods=[("BEVEL", 0.003 * H, 2)])
    # golden beak
    beak_ctrl = [
        V(0.0, hc.y - hd * 0.78, hc.z + hh * 0.04),
        V(0.0, hc.y - hd * 1.20, hc.z - hh * 0.06),
        V(0.0, hc.y - hd * 1.54, hc.z - hh * 0.30),
    ]
    b.add("PeacockBeak", tube(beak_ctrl, [hw * 0.36, hw * 0.28, 0.008 * H], sides=8, samples=10, ref=(1, 0, 0)),
          beak, bone="Head", smooth=True)
    lower_ctrl = [
        V(0.0, hc.y - hd * 0.76, hc.z - hh * 0.18),
        V(0.0, hc.y - hd * 1.08, hc.z - hh * 0.22),
        V(0.0, hc.y - hd * 1.30, hc.z - hh * 0.30),
    ]
    b.add("PeacockBeakLower", tube(lower_ctrl, [hw * 0.26, hw * 0.20, 0.008 * H], sides=8, samples=8, ref=(1, 0, 0)),
          beak, bone="Head", smooth=True)
    # tall peacock crest: 7 feather stalks with eye-spot tips
    for i in range(7):
        xf = (i - 3) / 3.0
        base = V(xf * hw * 0.46, hc.y - hd * 0.10 + 0.08 * hd * abs(xf), hc.z + hh * 0.86)
        hgt = hh * (1.35 + 0.34 * (1.0 - abs(xf)) + 0.08 * (i % 2))
        spread = xf * hw * 0.95
        ctrl = [
            base,
            base + V(spread * 0.35, 0.06 * hd, hgt * 0.40),
            base + V(spread * 0.82, 0.16 * hd, hgt * 0.78),
            base + V(spread, 0.22 * hd, hgt),
        ]
        b.add(f"PeacockCrestStalk{i}", tube(ctrl, [0.016 * H, 0.013 * H, 0.010 * H, 0.004 * H], sides=6, samples=9, ref=(0, 1, 0)),
              trim, bone="Head", smooth=True)
        # eye-spot plume at tip
        tip = ctrl[-1]
        for k in range(3):
            ang = (k - 1) * 0.5
            fctrl = [tip, tip + V(spread * 0.12 + math.sin(ang) * hw * 0.22, 0.05 * hd, hh * 0.18 + math.cos(ang) * hh * 0.16),
                     tip + V(spread * 0.18 + math.sin(ang) * hw * 0.42, 0.09 * hd, hh * 0.28 + math.cos(ang) * hh * 0.28)]
            fg = flat_ribbon(fctrl, [0.018 * H, 0.040 * H, 0.006 * H], 0.018 * H, normal_hint=(0, 1, 0), sides=6, samples=7)
            b.add(f"PeacockCrestPlume{i}_{k}", fg, feather if k != 1 else trim, bone="Head", smooth=True)
        spot_c = tip + V(spread * 0.10, 0.02 * hd, hh * 0.27)
        spot = ellipsoid(spot_c, (0.024 * H, 0.016 * H, 0.032 * H), sides=9, rings=5)
        spot = rotate_geom(spot, spot_c, (0.0, -xf * 12.0, 0.0))
        b.add(f"PeacockCrestEye{i}", spot, eye_spot, bone="Head", smooth=True)
    # neck feather ruff
    for sx, nm in ((1, "L"), (-1, "R")):
        for k in range(3):
            base = V(sx * hw * 0.70, hc.y + hd * 0.18 * k, hc.z - hh * 0.28 - hh * 0.20 * k)
            ctrl = [base, base + V(sx * hw * 0.36, hd * 0.26, -hh * 0.22), base + V(sx * hw * 0.52, hd * 0.42, -hh * 0.52)]
            fg = flat_ribbon(ctrl, [0.024 * H, 0.040 * H, 0.006 * H], 0.022 * H, normal_hint=(0, 1, 0), sides=6, samples=8)
            b.add(f"PeacockRuff.{nm}{k}", fg, trim if k == 0 else feather, bone="Head", smooth=True)


def build_demon_head(b, variant="scout"):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"], L["head_d"], L["head_h"]
    hc = V(0.0, -0.008 * H, L["head_center_z"])
    face = _z(b, lk, "face", _z(b, lk, "skin", "armor"))
    armor = _z(b, lk, "head_armor", _z(b, lk, "armor", face))
    trim = _z(b, lk, "trim", "trim")
    glow = _z(b, lk, "emblem", "glow")
    horn = _z(b, lk, "horn", "trim")
    crown_zone = _z(b, lk, "crown", "trim")

    big = variant == "emperor"
    hscale = 1.05 if big else 1.0
    skull_secs = [
        {"z": hc.z - hh * 0.96, "rx": hw * 0.55 * hscale, "ry": hd * 0.62 * hscale, "cy": hc.y - hd * 0.20, "exp": 1.7},
        {"z": hc.z - hh * 0.62, "rx": hw * 0.76 * hscale, "ry": hd * 0.82 * hscale, "cy": hc.y - hd * 0.10, "exp": 1.6},
        {"z": hc.z - hh * 0.12, "rx": hw * 0.96 * hscale, "ry": hd * 0.96 * hscale, "cy": hc.y - hd * 0.02, "exp": 1.85},
        {"z": hc.z + hh * 0.40, "rx": hw * 1.00 * hscale, "ry": hd * 1.02 * hscale, "cy": hc.y, "exp": 1.9},
        {"z": hc.z + hh * 0.82, "rx": hw * 0.82 * hscale, "ry": hd * 0.88 * hscale, "cy": hc.y + hd * 0.04, "exp": 1.7},
        {"z": hc.z + hh * 0.98, "rx": hw * 0.44 * hscale, "ry": hd * 0.52 * hscale, "cy": hc.y + hd * 0.05, "exp": 1.5},
    ]
    b.add("DemonSkull", loft_z(skull_secs, sides=12), face, bone="Head", smooth=True)
    # angular face plate / muzzle
    b.add("DemonFacePlate", unit_plate(V(0.0, hc.y - hd * 0.82, hc.z - hh * 0.12), hw * 1.30, hh * 0.95, hd * 0.28,
                                  outline=[(-0.45, 0.5), (0.0, 0.62), (0.45, 0.5), (0.5, -0.06), (0.22, -0.5), (0.0, -0.34), (-0.22, -0.5), (-0.5, -0.06)],
                                  plane="XZ", front_scale=0.86), armor, bone="Head", smooth=False,
          mods=[("BEVEL", 0.010 * H, 2)])
    # jaw / chin guard
    b.add("DemonJaw", loft_z([
        {"z": hc.z - hh * 1.02, "rx": hw * 0.46, "ry": hd * 0.54, "cy": hc.y - hd * 0.24, "exp": 1.7},
        {"z": hc.z - hh * 0.74, "rx": hw * 0.64, "ry": hd * 0.68, "cy": hc.y - hd * 0.16, "exp": 1.7},
        {"z": hc.z - hh * 0.54, "rx": hw * 0.56, "ry": hd * 0.58, "cy": hc.y - hd * 0.12, "exp": 1.6},
    ], sides=10), face, bone="Head", smooth=True)
    # glowing eyes
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * 0.42, hc.y - hd * 0.96, hc.z + hh * 0.12)
        g = ellipsoid(c, (hw * 0.22, hd * 0.09, hh * 0.11), sides=9, rings=5)
        g = rotate_geom(g, c, (0.0, -sx * 22.0, 0.0))
        b.add(f"DemonEye.{nm}", g, glow, bone="Head", smooth=True)
        bc = V(sx * hw * 0.45, hc.y - hd * 0.97, hc.z + hh * 0.34)
        bg = unit_plate(bc, hw * 0.62, hh * 0.16, hd * 0.20, outline=[(-0.5, 0.1), (-0.1, 0.5), (0.5, 0.32), (0.3, -0.35), (-0.28, -0.45)],
                   plane="XZ", rot=(0.0, -sx * 25.0, 0.0), front_scale=0.8)
        b.add(f"DemonBrow.{nm}", bg, trim if variant != "scout" else armor, bone="Head", smooth=False,
              mods=[("BEVEL", 0.006 * H, 2)])
    # fanged mouth grille
    mouth_c = V(0.0, hc.y - hd * 0.93, hc.z - hh * 0.46)
    b.add("DemonMouth", plate(mouth_c, hw * 0.78, hh * 0.16, hd * 0.14, outline=rect_outline(hw * 0.78, hh * 0.16, hh * 0.04),
                              plane="XZ"), _z(b, lk, "socket", "trim"), bone="Head", smooth=False)
    for sx, nm in ((1, "L"), (-1, "R")):
        for k in range(2):
            tc = mouth_c + V(sx * hw * (0.20 + 0.18 * k), -hd * 0.09, -hh * 0.01)
            b.add(f"DemonFang.{nm}{k}", spike_geom(tc, (0, -0.15, -1 if k == 0 else 1), hh * (0.20 if k == 0 else 0.14), hw * 0.075, sides=6, segments=2),
                  _z(b, lk, "tooth", "trim"), bone="Head", smooth=True)

    # horns
    if variant == "scout":
        for sx, nm in ((1, "L"), (-1, "R")):
            base = V(sx * hw * 0.72, hc.y + hd * 0.05, hc.z + hh * 0.76)
            ctrl = [base, base + V(sx * hw * 0.70, hd * 0.25, hh * 0.65), base + V(sx * hw * 0.98, hd * 0.64, hh * 1.12),
                    base + V(sx * hw * 0.72, hd * 1.05, hh * 1.38)]
            b.add(f"DemonHorn.{nm}", tube(ctrl, [hw * 0.34, hw * 0.28, hw * 0.17, 0.003], sides=8, samples=14), horn, bone="Head", smooth=True)
            # jagged secondary spike
            b.add(f"DemonHornSpike.{nm}", spike_geom(base + V(sx * hw * 0.45, 0, hh * 0.35), (sx * 0.6, 0.3, 0.9), hh * 0.70, hw * 0.16, sides=7, segments=3),
                  horn, bone="Head", smooth=True)
    elif variant == "warlord":
        # iron crown-horns: two big upward tusks + four smaller jagged spikes
        for sx, nm in ((1, "L"), (-1, "R")):
            base = V(sx * hw * 0.78, hc.y + hd * 0.05, hc.z + hh * 0.64)
            ctrl = [base, base + V(sx * hw * 0.95, hd * 0.08, hh * 0.40), base + V(sx * hw * 1.26, hd * 0.02, hh * 0.98),
                    base + V(sx * hw * 0.98, -hd * 0.14, hh * 1.42)]
            b.add(f"WarlordHorn.{nm}", tube(ctrl, [hw * 0.42, hw * 0.36, hw * 0.24, 0.004], sides=9, samples=16), horn, bone="Head", smooth=True)
            # horn armor bands
            for k, t in enumerate((0.20, 0.46, 0.72)):
                p = (ctrl[1].lerp(ctrl[2], (t - 0.25) / 0.55) if t > 0.25 else ctrl[0].lerp(ctrl[1], t / 0.25))
                tang = ((ctrl[2] - ctrl[1]) if t > 0.25 else (ctrl[1] - ctrl[0])).normalized()
                b.add(f"WarlordHornBand.{nm}{k}", tube([p - tang * hw * 0.12, p + tang * hw * 0.12], [hw * 0.34, hw * 0.30], sides=8, samples=3),
                      trim, bone="Head", smooth=True)
            # crown points
            for k in range(3):
                xf = sx * (0.20 + 0.28 * k)
                base2 = V(xf * hw, hc.y - hd * 0.40 + 0.25 * hd * k, hc.z + hh * 0.92)
                b.add(f"WarlordCrownPoint.{nm}{k}", spike_geom(base2, (xf * 0.5, 0.05, 1.0), hh * (0.42 + 0.10 * (2 - k)), hw * 0.17, sides=7, segments=3),
                      trim, bone="Head", smooth=True)
        # crimson forehead mark
        mark_c = V(0.0, hc.y - hd * 1.02, hc.z + hh * 0.34)
        b.add("WarlordForeheadMark", unit_plate(mark_c, hw * 0.46, hh * 0.44, hd * 0.12,
                                           outline=[(0.0, -0.5), (0.42, 0.0), (0.16, 0.5), (-0.16, 0.5), (-0.42, 0.0)], plane="XZ"),
              glow, bone="Head", smooth=False, mods=[("BEVEL", 0.004 * H, 2)])
        # add jagged side cheek tusks
        for sx, nm in ((1, "L"), (-1, "R")):
            b.add(f"WarlordCheekTusk.{nm}", spike_geom(V(sx * hw * 0.70, hc.y - hd * 0.25, hc.z - hh * 0.30), (sx * 0.75, -0.2, 0.65), hh * 0.62, hw * 0.16, sides=7, segments=3),
                  horn, bone="Head", smooth=True)
    elif variant == "emperor":
        # molten-gold crown ring around the brow
        crown_c = V(0.0, hc.y + hd * 0.02, hc.z + hh * 0.70)
        crown_R = hw * 1.06
        b.add("EmperorCrownBand", torus(crown_c, crown_R, hh * 0.20, 22, 8, "Z"), crown_zone, bone="Head", smooth=True)
        b.add("EmperorCrownBandLower", torus(V(0.0, hc.y + hd * 0.02, hc.z + hh * 0.52), crown_R * 1.02, hh * 0.075, 22, 6, "Z"),
              trim, bone="Head", smooth=True)
        # tall crown points around the ring
        n_pts = 9
        for i in range(n_pts):
            a = -math.pi * 0.5 + (i / n_pts) * TAU
            frontness = max(0.0, -math.sin(a))  # front is -Y => a=-pi/2
            h_pt = hh * (0.62 + 0.62 * frontness + 0.16 * (i % 2))
            base = V(math.cos(a) * crown_R, hc.y + hd * 0.02 + math.sin(a) * crown_R, hc.z + hh * 0.86)
            tip = base + V(math.cos(a) * hw * 0.22, math.sin(a) * hd * 0.22 - 0.05 * hd, h_pt)
            g = tube([base, base + V(math.cos(a) * hw * 0.10, math.sin(a) * hd * 0.10, h_pt * 0.55), tip],
                     [hw * 0.24, hw * 0.14, 0.003], sides=7, samples=8)
            b.add(f"EmperorCrownPoint{i}", g, crown_zone, bone="Head", smooth=True)
        # central front gem / jewel
        gem_c = V(0.0, hc.y + hd * 0.02 - crown_R - hh * 0.02, hc.z + hh * 0.72)
        b.add("EmperorCrownGem", ellipsoid(gem_c, (hw * 0.30, hd * 0.22, hh * 0.34), sides=10, rings=6, exp=1.5),
              _z(b, lk, "gem", glow), bone="Head", smooth=True)
        b.add("EmperorCrownGemRing", torus(gem_c + V(0.0, 0.02 * H, 0.0), hw * 0.36, hh * 0.07, 16, 6, "Y"),
              crown_zone, bone="Head", smooth=True)
        # massive curved horns sweeping up and out
        for sx, nm in ((1, "L"), (-1, "R")):
            base = V(sx * hw * 0.90, hc.y + hd * 0.22, hc.z + hh * 0.44)
            ctrl = [base, base + V(sx * hw * 1.05, hd * 0.22, hh * 0.26), base + V(sx * hw * 1.72, hd * 0.10, hh * 0.92),
                    base + V(sx * hw * 1.46, -hd * 0.20, hh * 1.58), base + V(sx * hw * 0.88, -hd * 0.42, hh * 1.86)]
            b.add(f"EmperorHorn.{nm}", tube(ctrl, [hw * 0.50, hw * 0.42, hw * 0.30, hw * 0.19, 0.004], sides=10, samples=18),
                  _z(b, lk, "horn", "trim"), bone="Head", smooth=True)
            # molten cracks / bands on horn
            for k, t in enumerate((0.26, 0.52, 0.76)):
                idx = int(t * 3)
                frac = t * 3 - idx
                p = ctrl[idx].lerp(ctrl[idx + 1], frac)
                tang = (ctrl[idx + 1] - ctrl[idx]).normalized()
                b.add(f"EmperorHornBand.{nm}{k}", tube([p - tang * hw * 0.13, p + tang * hw * 0.13], [hw * 0.37 - k * hw * 0.06, hw * 0.34 - k * hw * 0.06],
                                                       sides=9, samples=3), crown_zone, bone="Head", smooth=True)
        # full-face dark visor mask with molten eye slits
        mask_c = V(0.0, hc.y - hd * 0.88, hc.z - hh * 0.08)
        b.add("EmperorMask", unit_plate(mask_c, hw * 1.42, hh * 1.02, hd * 0.36,
                                   outline=[(-0.46, 0.48), (0.0, 0.58), (0.46, 0.48), (0.5, -0.02), (0.20, -0.5), (0.0, -0.30), (-0.20, -0.5), (-0.5, -0.02)],
                                   plane="XZ", front_scale=0.84), armor, bone="Head", smooth=False,
              mods=[("BEVEL", 0.012 * H, 2)])
        for sx, nm in ((1, "L"), (-1, "R")):
            c = V(sx * hw * 0.42, hc.y - hd * 1.09, hc.z + hh * 0.10)
            g = ellipsoid(c, (hw * 0.22, hd * 0.09, hh * 0.075), sides=9, rings=5)
            g = rotate_geom(g, c, (0.0, -sx * 20.0, 0.0))
            b.add(f"EmperorEyeSlit.{nm}", g, glow, bone="Head", smooth=True)
            # cheek fang guards
            b.add(f"EmperorCheekFang.{nm}", spike_geom(V(sx * hw * 0.52, hc.y - hd * 0.74, hc.z - hh * 0.48), (sx * 0.25, -0.25, -1.0),
                                                        hh * 0.42, hw * 0.11, sides=7, segments=3),
                  _z(b, lk, "horn", "trim"), bone="Head", smooth=True)


def build_lich_head(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"], L["head_d"], L["head_h"] * 1.08
    hc = V(0.0, -0.015 * H, L["head_center_z"] + 0.004 * H)
    bone_z = _z(b, lk, "skin", "skull")
    cowl = _z(b, lk, "cowl", _z(b, lk, "cape", "cloth"))
    cowl_alt = _z(b, lk, "cowl_alt", _z(b, lk, "trim", "trim"))
    glow = _z(b, lk, "emblem", "glow")
    crown_zone = _z(b, lk, "crown", "trim")
    trim = _z(b, lk, "trim", "trim")

    # cowl hood sits behind and around the back of the skull, leaving the face open
    cowl_secs = [
        {"z": hc.z - hh * 1.14, "rx": hw * 1.34, "ry": hd * 1.00, "cy": hc.y + hd * 0.86},
        {"z": hc.z - hh * 0.56, "rx": hw * 1.28, "ry": hd * 0.96, "cy": hc.y + hd * 0.84},
        {"z": hc.z + hh * 0.14, "rx": hw * 1.18, "ry": hd * 0.90, "cy": hc.y + hd * 0.78},
        {"z": hc.z + hh * 0.82, "rx": hw * 0.98, "ry": hd * 0.78, "cy": hc.y + hd * 0.60},
        {"z": hc.z + hh * 1.24, "rx": hw * 0.48, "ry": hd * 0.44, "cy": hc.y + hd * 0.44},
    ]
    b.add("LichCowl", loft_z(cowl_secs, sides=12), cowl, bone="Head", smooth=True, mods=[("SUBSURF", 1)])
    # cowl rim framing the open face
    for sx, nm in ((1, "L"), (-1, "R")):
        ctrl = [
            V(sx * hw * 1.02, hc.y + hd * 0.28, hc.z - hh * 0.98),
            V(sx * hw * 1.20, hc.y - hd * 0.10, hc.z - hh * 0.30),
            V(sx * hw * 1.16, hc.y - hd * 0.20, hc.z + hh * 0.42),
            V(sx * hw * 0.70, hc.y - hd * 0.02, hc.z + hh * 1.08),
        ]
        b.add(f"LichCowlRim.{nm}", tube(ctrl, [0.050 * H, 0.060 * H, 0.056 * H, 0.034 * H], sides=8, samples=12, ref=(0, -1, 0)),
              cowl_alt if nm == "L" else cowl, bone="Head", smooth=True)

    # gaunt skull face
    skull_secs = [
        {"z": hc.z - hh * 1.02, "rx": hw * 0.48, "ry": hd * 0.56, "cy": hc.y - hd * 0.24, "exp": 1.6},
        {"z": hc.z - hh * 0.72, "rx": hw * 0.70, "ry": hd * 0.76, "cy": hc.y - hd * 0.14, "exp": 1.5},
        {"z": hc.z - hh * 0.30, "rx": hw * 0.92, "ry": hd * 0.90, "cy": hc.y - hd * 0.04, "exp": 1.6},
        {"z": hc.z + hh * 0.22, "rx": hw * 0.98, "ry": hd * 0.96, "cy": hc.y, "exp": 1.7},
        {"z": hc.z + hh * 0.68, "rx": hw * 0.82, "ry": hd * 0.86, "cy": hc.y + hd * 0.02, "exp": 1.6},
        {"z": hc.z + hh * 0.92, "rx": hw * 0.50, "ry": hd * 0.56, "cy": hc.y + hd * 0.04, "exp": 1.5},
    ]
    b.add("LichSkull", loft_z(skull_secs, sides=12), bone_z, bone="Head", smooth=True)
    # cheekbones
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(f"LichCheek.{nm}", ellipsoid(V(sx * hw * 0.64, hc.y - hd * 0.88, hc.z - hh * 0.18),
                                         (hw * 0.34, hd * 0.24, hh * 0.24), sides=9, rings=5), bone_z, bone="Head", smooth=True)
        # dark hollow eye socket
        sc = V(sx * hw * 0.40, hc.y - hd * 0.98, hc.z + hh * 0.12)
        b.add(f"LichSocket.{nm}", ellipsoid(sc, (hw * 0.36, hd * 0.22, hh * 0.36), sides=9, rings=5),
              _z(b, lk, "socket", cowl), bone="Head", smooth=True)
        ec = V(sx * hw * 0.40, hc.y - hd * 1.15, hc.z + hh * 0.12)
        eg = ellipsoid(ec, (hw * 0.20, hd * 0.10, hh * 0.20), sides=9, rings=5)
        eg = rotate_geom(eg, ec, (0.0, -sx * 14.0, 0.0))
        b.add(f"LichEye.{nm}", eg, glow, bone="Head", smooth=True)
        # heavy brow ridge over the socket
        brc = V(sx * hw * 0.42, hc.y - hd * 0.98, hc.z + hh * 0.38)
        brg = ellipsoid(brc, (hw * 0.38, hd * 0.13, hh * 0.11), sides=9, rings=4)
        brg = rotate_geom(brg, brc, (0.0, -sx * 18.0, 0.0))
        b.add(f"LichBrow.{nm}", brg, bone_z, bone="Head", smooth=True)
    # nasal cavity
    b.add("LichNoseCavity", unit_plate(V(0.0, hc.y - hd * 1.04, hc.z - hh * 0.16), hw * 0.26, hh * 0.32, hd * 0.10,
                                  outline=[(0.0, -0.5), (0.5, -0.15), (0.32, 0.5), (-0.32, 0.5), (-0.5, -0.15)], plane="XZ"),
          _z(b, lk, "socket", cowl), bone="Head", smooth=False)
    # teeth / jawless grin
    mouth_c = V(0.0, hc.y - hd * 1.00, hc.z - hh * 0.56)
    b.add("LichMouth", plate(mouth_c, hw * 0.72, hh * 0.16, hd * 0.12, outline=rect_outline(hw * 0.72, hh * 0.16, hh * 0.03), plane="XZ"),
          _z(b, lk, "socket", cowl), bone="Head", smooth=False)
    for i in range(6):
        xf = (i - 2.5) / 2.5
        tc = mouth_c + V(xf * hw * 0.56, -hd * 0.14, 0.0)
        b.add(f"LichTooth{i}", spike_geom(tc, (0, -0.15, -1), hh * 0.19, hw * 0.065, sides=6, segments=2),
              bone_z, bone="Head", smooth=True)
    # bone-gold crown: band seated on the skull with tall irregular jagged points
    crown_c = V(0.0, hc.y + hd * 0.05, hc.z + hh * 0.62)
    crown_R = hw * 0.84
    b.add("LichCrownBand", torus(crown_c, crown_R, hh * 0.14, 20, 7, "Z"), crown_zone, bone="Head", smooth=True)
    n_pts = 8
    for i in range(n_pts):
        a = -math.pi * 0.5 + (i / n_pts) * TAU
        frontness = max(0.0, -math.sin(a))
        h_pt = hh * (0.50 + 0.62 * frontness + 0.18 * (i % 2) + 0.08 * math.sin(i * 2.1))
        base = V(math.cos(a) * crown_R, hc.y + hd * 0.05 + math.sin(a) * crown_R, hc.z + hh * 0.70)
        tip = base + V(math.cos(a) * hw * 0.10, math.sin(a) * hd * 0.10, h_pt)
        ctrl = [base, base + V(math.cos(a) * hw * 0.05, math.sin(a) * hd * 0.05, h_pt * 0.48),
                tip + V(-math.cos(a) * hw * 0.07 * (i % 2), 0, 0)]
        b.add(f"LichCrownPoint{i}", tube(ctrl, [hw * 0.20, hw * 0.14, 0.003], sides=7, samples=8),
              crown_zone if i % 2 == 0 else trim, bone="Head", smooth=True)
    # forehead gem
    gem_c = V(0.0, hc.y + hd * 0.05 - crown_R - hh * 0.02, hc.z + hh * 0.68)
    b.add("LichCrownGem", ellipsoid(gem_c, (hw * 0.22, hd * 0.16, hh * 0.24), sides=9, rings=5, exp=1.4),
          glow, bone="Head", smooth=True)


def build_chimera_head(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    hw, hd, hh = L["head_w"] * 1.08, L["head_d"] * 1.10, L["head_h"] * 1.05
    hc = V(0.0, -0.045 * H, L["head_center_z"] - 0.004 * H)
    hide = _z(b, lk, "skin", "armor")
    armor = _z(b, lk, "armor", "trim")
    trim = _z(b, lk, "trim", "trim")
    glow = _z(b, lk, "emblem", "glow")
    horn = _z(b, lk, "horn", "trim")
    tooth = _z(b, lk, "tooth", "trim")

    # elongated predator skull
    skull_secs = [
        {"z": hc.z - hh * 0.95, "rx": hw * 0.60, "ry": hd * 0.72, "cy": hc.y - hd * 0.24, "exp": 1.8},
        {"z": hc.z - hh * 0.48, "rx": hw * 0.86, "ry": hd * 0.90, "cy": hc.y - hd * 0.12, "exp": 1.9},
        {"z": hc.z, "rx": hw * 1.00, "ry": hd * 1.00, "cy": hc.y, "exp": 2.0},
        {"z": hc.z + hh * 0.50, "rx": hw * 1.02, "ry": hd * 0.98, "cy": hc.y + hd * 0.02, "exp": 1.8},
        {"z": hc.z + hh * 0.86, "rx": hw * 0.80, "ry": hd * 0.80, "cy": hc.y + hd * 0.06, "exp": 1.6},
        {"z": hc.z + hh * 0.98, "rx": hw * 0.46, "ry": hd * 0.52, "cy": hc.y + hd * 0.06, "exp": 1.5},
    ]
    b.add("ChimeraSkull", loft_z(skull_secs, sides=12), hide, bone="Head", smooth=True)
    # muzzle upper
    muzzle_ctrl = [
        V(0.0, hc.y - hd * 0.50, hc.z - hh * 0.10),
        V(0.0, hc.y - hd * 1.02, hc.z - hh * 0.18),
        V(0.0, hc.y - hd * 1.56, hc.z - hh * 0.24),
        V(0.0, hc.y - hd * 1.90, hc.z - hh * 0.30),
    ]
    b.add("ChimeraMuzzle", tube(muzzle_ctrl, [(hw * 0.74, hd * 0.68), (hw * 0.68, hd * 0.60), (hw * 0.58, hd * 0.48), (hw * 0.46, hd * 0.36)],
                                sides=12, samples=12), hide, bone="Head", smooth=True)
    nose_c = V(0.0, hc.y - hd * 1.94, hc.z - hh * 0.28)
    b.add("ChimeraNose", ellipsoid(nose_c, (hw * 0.46, hd * 0.24, hh * 0.26), sides=10, rings=5, exp=2.4),
          _z(b, lk, "socket", armor), bone="Head", smooth=True)
    # lower jaw (open, snarling)
    jaw_c = V(0.0, hc.y - hd * 1.26, hc.z - hh * 0.78)
    b.add("ChimeraJaw", ellipsoid(jaw_c, (hw * 0.58, hd * 0.70, hh * 0.28), sides=12, rings=5, exp=2.3),
          _z(b, lk, "jaw", hide), bone="Head", smooth=True)
    # interlocking fangs and teeth
    for sx, nm in ((1, "L"), (-1, "R")):
        # upper sabre fangs
        b.add(f"ChimeraSabre.{nm}", spike_geom(V(sx * hw * 0.36, hc.y - hd * 1.66, hc.z - hh * 0.30), (sx * 0.06, -0.22, -1),
                                                hh * 0.62, hw * 0.14, curve=(0, 0.05 * hd, -0.06 * hh), sides=8, segments=4),
              tooth, bone="Head", smooth=True)
        for k in range(3):
            tx = sx * hw * (0.26 - 0.10 * k)
            ty = hc.y - hd * (1.44 - 0.16 * k)
            b.add(f"ChimeraLowerTooth.{nm}{k}", spike_geom(V(tx, ty, hc.z - hh * 0.56), (0, -0.15, 1), hh * (0.20 + 0.03 * k), hw * 0.065, sides=6, segments=2),
                  tooth, bone="Head", smooth=True)
            b.add(f"ChimeraUpperTooth.{nm}{k}", spike_geom(V(tx * 0.9, ty + 0.06 * hd, hc.z - hh * 0.30), (0, -0.10, -1), hh * 0.16, hw * 0.055, sides=6, segments=2),
                  armor, bone="Head", smooth=True)
    # four glowing eyes (apex predator mutation)
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * hw * 0.46, hc.y - hd * 0.94, hc.z + hh * 0.18)
        g = ellipsoid(c, (hw * 0.22, hd * 0.10, hh * 0.11), sides=9, rings=5)
        g = rotate_geom(g, c, (0.0, -sx * 24.0, 0.0))
        b.add(f"ChimeraEye.{nm}", g, glow, bone="Head", smooth=True)
        c2 = V(sx * hw * 0.30, hc.y - hd * 0.98, hc.z + hh * 0.42)
        g2 = ellipsoid(c2, (hw * 0.10, hd * 0.07, hh * 0.075), sides=8, rings=4)
        b.add(f"ChimeraEyeSmall.{nm}", g2, glow, bone="Head", smooth=True)
        # bone brow armor
        bc = V(sx * hw * 0.48, hc.y - hd * 0.96, hc.z + hh * 0.42)
        bg = unit_plate(bc, hw * 0.66, hh * 0.18, hd * 0.22, outline=[(-0.5, 0.0), (-0.1, 0.5), (0.5, 0.34), (0.3, -0.36), (-0.28, -0.42)],
                   plane="XZ", rot=(0.0, -sx * 24.0, 0.0), front_scale=0.8)
        b.add(f"ChimeraBrowArmor.{nm}", bg, armor, bone="Head", smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
    # heavy brow crash plate
    b.add("ChimeraForeheadPlate", unit_plate(V(0.0, hc.y - hd * 0.90, hc.z + hh * 0.56), hw * 0.78, hh * 0.34, hd * 0.26,
                                        outline=[(-0.45, -0.2), (-0.25, 0.5), (0.25, 0.5), (0.45, -0.2), (0.0, -0.5)], plane="XZ"),
          armor, bone="Head", smooth=False, mods=[("BEVEL", 0.010 * H, 2)])
    # cyber-mystic optic band and antenna
    band_pts = []
    for i in range(13):
        a = math.pi * (0.05 + 0.90 * i / 12.0)
        band_pts.append(V(math.cos(a) * hw * 1.03, hc.y + hd * 0.02, hc.z + hh * 0.56 + 0.06 * hh * math.sin(a)))
    b.add("ChimeraOpticBand", tube(band_pts, hh * 0.085, sides=7, samples=18, ref=(0, 0, 1)), trim, bone="Head", smooth=True)
    optic_c = V(hw * 0.56, hc.y - hd * 0.34, hc.z + hh * 0.66)
    b.add("ChimeraOpticSensor", ellipsoid(optic_c, (hw * 0.22, hd * 0.20, hh * 0.16), sides=9, rings=5), glow, bone="Head", smooth=True)
    b.add("ChimeraOpticAntenna", tube([optic_c, optic_c + V(hw * 0.18, 0.04 * H, hh * 0.60), optic_c + V(hw * 0.26, 0.05 * H, hh * 0.92)],
                                      [hh * 0.055, hh * 0.035, 0.002], sides=6, samples=8), trim, bone="Head", smooth=True)
    # asymmetric horns: two massive curved back horns, two smaller front horns
    for sx, nm in ((1, "L"), (-1, "R")):
        base = V(sx * hw * 0.68, hc.y + hd * 0.16, hc.z + hh * 0.74)
        ctrl = [base, base + V(sx * hw * 1.00, hd * 0.22, hh * 0.36), base + V(sx * hw * 1.62, hd * 0.20, hh * 1.02),
                base + V(sx * hw * 1.26, -hd * 0.10, hh * 1.64), base + V(sx * hw * 0.74, -hd * 0.34, hh * 1.82)]
        b.add(f"ChimeraHorn.{nm}", tube(ctrl, [hw * 0.42, hw * 0.34, hw * 0.23, hw * 0.14, 0.004], sides=9, samples=16),
              horn, bone="Head", smooth=True)
        # forward jutting tusk-horn
        base2 = V(sx * hw * 0.58, hc.y - hd * 0.26, hc.z + hh * 0.60)
        b.add(f"ChimeraHornFront.{nm}", tube([base2, base2 + V(sx * hw * 0.36, -hd * 0.42, hh * 0.40), base2 + V(sx * hw * 0.44, -hd * 0.86, hh * 0.88)],
                                             [hw * 0.24, hw * 0.16, 0.003], sides=8, samples=10), horn, bone="Head", smooth=True)
        # asymmetrical extra cluster on right side for a mutated silhouette
        if sx < 0:
            b.add("ChimeraHornSmall.L", tube([base + V(-hw * 0.42, hd * 0.10, hh * 0.30), base + V(-hw * 0.88, hd * 0.22, hh * 0.56),
                                              base + V(-hw * 0.98, hd * 0.36, hh * 0.96)], [hw * 0.20, hw * 0.13, 0.002], sides=7, samples=9),
                  horn, bone="Head", smooth=True)
    # earpiece / cyber clamp on the side
    clamp_c = V(-hw * 1.0, hc.y + hd * 0.16, hc.z + hh * 0.04)
    b.add("ChimeraEarClamp", ellipsoid(clamp_c, (hw * 0.18, hd * 0.34, hh * 0.36), sides=9, rings=5, exp=2.6), armor, bone="Head", smooth=True)
    b.add("ChimeraEarNode", ellipsoid(clamp_c + V(-hw * 0.14, -hd * 0.06, 0.0), (hw * 0.10, hd * 0.14, hh * 0.13), sides=8, rings=4),
          glow, bone="Head", smooth=True)
    # neck crest spines
    for i in range(4):
        base = V((i - 1.5) * hw * 0.24, hc.y + hd * 0.80, hc.z + hh * (0.30 - 0.24 * i))
        b.add(f"ChimeraNeckSpine{i}", spike_geom(base, ((i - 1.5) * 0.2, 0.75, 0.65), hh * (0.62 - 0.05 * i), hw * 0.16, sides=7, segments=3),
              armor, bone="Head", smooth=True)


# ---------------------------------------------------------------------------
# Arms / pauldrons
# ---------------------------------------------------------------------------

def _dir_perp(tangent, hint):
    t = tangent.normalized()
    h = Vector(hint)
    p = h - t * t.dot(h)
    if p.length < 1e-5:
        p = Vector((1.0, 0.0, 0.0)) - t * t.x
    return p.normalized()


def build_pauldron(b, side):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    style = lk.get("pauldron_style", "small")
    if style == "none":
        return
    sgn = 1.0 if side == "L" else -1.0
    sh = L[f"shoulder_{side}"]
    ar = L["arm_r"]
    bone = f"Shoulder.{side}"
    armor = _z(b, lk, "pauldron", _z(b, lk, "armor", "trim"))
    trim = _z(b, lk, "trim", "trim")

    table = {
        "small": (0.86, 0.16, 1.30),
        "cloth": (0.78, 0.10, 1.18),
        "layered": (1.02, 0.34, 1.45),
        "spiked": (1.08, 0.36, 1.50),
        "huge": (1.22, 0.52, 1.62),
        "rock": (1.08, 0.38, 1.45),
        "feather": (0.86, 0.20, 1.33),
        "bone": (1.00, 0.38, 1.45),
        "none": (0, 0, 0),
    }
    scale_r, ext, _ = table.get(style, table["small"])
    pauldron_mul = float(lk.get("pauldron_scale", 1.0))
    scale_r *= pauldron_mul
    ext *= (0.7 + 0.3 * pauldron_mul)
    s = L["H"] / 1.68
    cx = sgn * (sh.x + ar * 0.22 * scale_r)
    z0 = sh.z - ar * 0.16
    z1 = sh.z + ar * (0.62 + ext)
    lift = s * 0.25
    rx0 = ar * 1.25 * scale_r
    ry0 = ar * 1.02 * scale_r
    prof = [(0.00, 1.00), (0.24, 1.06), (0.52, 1.00), (0.78, 0.80), (1.00, 0.40)]
    secs = []
    for f, p in prof:
        secs.append({
            "z": z0 + (z1 - z0) * f,
            "rx": rx0 * p,
            "ry": ry0 * p,
            "cx": cx + sgn * ar * 0.14 * (f ** 1.4) * scale_r,
            "cy": 0.0,
            "exp": 2.15,
        })
    if style == "rock":
        g = ellipsoid(V(cx + sgn * ar * 0.18, 0.0, sh.z + ar * 0.36),
                      (rx0 * 1.02, ry0 * 1.04, (z1 - z0) * 0.62 + ar * 0.10), sides=9, rings=6, exp=2.4,
                      deform=lambda p, u, v: Vector((
                          p.x + math.sin(u * 21.0) * rx0 * 0.07,
                          p.y + math.cos(u * 17.0 + v * 9.0) * ry0 * 0.06,
                          p.z + math.sin(u * 13.0 + v * 11.0) * (z1 - z0) * 0.035,
                      )))
        b.add(f"Pauldron.{side}", g, armor, bone=bone, smooth=False)
    else:
        b.add(f"Pauldron.{side}", loft_z(secs, sides=12), armor, bone=bone, smooth=True)

    # flared lower rim, trim
    rim_secs = [
        {"z": z0 - ar * 0.16, "rx": rx0 * 1.02, "ry": ry0 * 1.00, "cx": cx, "exp": 2.1},
        {"z": z0 - ar * 0.05, "rx": rx0 * 1.10, "ry": ry0 * 1.07, "cx": cx, "exp": 2.1},
        {"z": z0 + ar * 0.08, "rx": rx0 * 1.02, "ry": ry0 * 1.00, "cx": cx, "exp": 2.1},
    ]
    b.add(f"PauldronRim.{side}", loft_z(rim_secs, sides=12), trim, bone=bone, smooth=True)

    if style in ("layered", "huge", "bone"):
        cx2 = cx + sgn * ar * 0.22 * scale_r
        z02 = z0 + ar * 0.52
        z12 = z1 + ar * 0.24
        secs2 = []
        for f, p in ((0.0, 1.0), (0.35, 1.02), (0.7, 0.78), (1.0, 0.32)):
            secs2.append({"z": z02 + (z12 - z02) * f, "rx": rx0 * 0.74 * p, "ry": ry0 * 0.76 * p,
                          "cx": cx2 + sgn * ar * 0.10 * f, "exp": 2.1})
        b.add(f"PauldronUpper.{side}", loft_z(secs2, sides=12), trim if style == "huge" else armor, bone=bone, smooth=True)

    if style in ("spiked", "huge", "bone"):
        spike_zone = _z(b, lk, "spike", _z(b, lk, "horn", trim))
        bone_mul = 0.72 if style == "bone" else 1.0
        base = V(cx + sgn * rx0 * (0.40 if style == "bone" else 0.48), 0.0,
                 sh.z + ar * ((0.68 if style == "bone" else 0.64) + ext * 0.86))
        b.add(f"PauldronSpike.{side}",
              spike_geom(base, (sgn * (0.55 if style == "bone" else 0.74), 0.0, 0.84 if style == "bone" else 0.68),
                         ar * (1.55 + ext * 1.1) * bone_mul, ar * 0.36,
                         curve=(sgn * ar * 0.35 * bone_mul, 0.0, ar * 0.15), sides=9, segments=4),
              spike_zone, bone=bone, smooth=True)
        base2 = V(cx + sgn * rx0 * 0.30, ry0 * 0.42, sh.z + ar * (0.48 + ext * 0.62))
        b.add(f"PauldronSpikeBack.{side}",
              spike_geom(base2, (sgn * 0.52, 0.48, 0.70), ar * (1.25 + ext * 0.7) * bone_mul, ar * 0.28,
                         curve=(sgn * ar * 0.18, ar * 0.20, 0.0), sides=8, segments=3),
              spike_zone, bone=bone, smooth=True)
        base3 = V(cx + sgn * rx0 * 0.26, -ry0 * 0.46, sh.z + ar * (0.42 + ext * 0.56))
        b.add(f"PauldronSpikeFront.{side}",
              spike_geom(base3, (sgn * 0.46, -0.46, 0.76), ar * (1.05 + ext * 0.55) * bone_mul, ar * 0.24,
                         curve=(sgn * ar * 0.14, -ar * 0.14, 0.0), sides=8, segments=3),
              spike_zone, bone=bone, smooth=True)

    if style == "rock":
        # obsidian shards erupting from the rock shoulder
        obs = _z(b, lk, "obsidian", armor)
        for k in range(3):
            base = V(cx + sgn * rx0 * (0.2 + 0.26 * k), (k - 1) * ry0 * 0.36, sh.z + ar * (0.70 + 0.12 * k))
            b.add(f"PauldronShard.{side}{k}",
                  spike_geom(base, (sgn * (0.45 + 0.16 * k), 0.18 * (k - 1), 0.86), ar * (1.25 + 0.16 * k), ar * 0.26,
                             curve=(sgn * ar * 0.12, 0.0, 0.0), sides=7, segments=3),
                  obs, bone=bone, smooth=False)

    if style == "feather":
        f_zone = _z(b, lk, "feather", armor)
        f_alt = _z(b, lk, "feather_alt", trim)
        for k in range(5):
            ang = -0.5 + k * 0.28
            base = V(cx + sgn * rx0 * 0.38, (k - 2) * ry0 * 0.24, sh.z + ar * (0.50 + 0.06 * k))
            d = Vector((sgn * (0.80 + 0.10 * k), 0.22 * math.sin(ang), 0.48 - 0.10 * abs(k - 2))).normalized()
            Lf = ar * (2.4 + 0.35 * (2 - abs(k - 2)))
            ctrl = [base, base + d * Lf * 0.5 + V(0, 0, ar * 0.18), base + d * Lf + V(sgn * ar * 0.20, 0.15 * ar, -ar * 0.36)]
            g = flat_ribbon(ctrl, [ar * 0.25, ar * 0.46, ar * 0.06], ar * 0.16, normal_hint=(0, 1, 0), sides=6, samples=9)
            b.add(f"PauldronFeather.{side}{k}", g, f_alt if k % 2 else f_zone, bone=bone, smooth=True)

    if style in ("layered", "spiked", "huge", "bone"):
        # rivets along the front rim
        stud_zone = _z(b, lk, "stud", trim)
        for k in range(3):
            ang = -0.55 + 0.55 * k
            c = V(cx + sgn * rx0 * 0.72, -ry0 * 0.76 + 0.14 * ry0 * k, z0 + ar * 0.14 + 0.12 * ar * abs(math.sin(ang)))
            b.add(f"PauldronStud.{side}{k}", ellipsoid(c, (ar * 0.14, ar * 0.12, ar * 0.14), sides=7, rings=4),
                  stud_zone, bone=bone, smooth=True)


def build_arm(b, side):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    sgn = 1.0 if side == "L" else -1.0
    sh, el, wr, tip = L[f"shoulder_{side}"], L[f"elbow_{side}"], L[f"wrist_{side}"], L[f"hand_tip_{side}"]
    du, df = L[f"arm_dir_upper_{side}"], L[f"arm_dir_fore_{side}"]
    ar, fr = L["arm_r"], L["forearm_r"]
    hl = L["body"]["hand_len"] * H * _lk(b.spec, "hand", 1.0)
    upper_bone, fore_bone, hand_bone, sh_bone = f"UpperArm.{side}", f"Forearm.{side}", f"Hand.{side}", f"Shoulder.{side}"
    z_upper = _z(b, lk, "upper_arm", _z(b, lk, "skin", "skin"))
    z_fore = _z(b, lk, "forearm", z_upper)
    z_hand = _z(b, lk, "hand", _z(b, lk, "glove", _z(b, lk, "skin", "skin")))
    z_bracer = _z(b, lk, "bracer", _z(b, lk, "armor", _z(b, lk, "trim", "trim")))
    z_trim = _z(b, lk, "trim", "trim")
    z_glow = _z(b, lk, "emblem", _z(b, lk, "glow", "trim"))

    # sculpted deltoid
    b.add(f"Deltoid.{side}", ellipsoid(sh + du * (ar * 0.18), (ar * 1.34, ar * 1.32, ar * 1.38), sides=10, rings=6),
          z_upper, weights={sh_bone: 0.35, upper_bone: 0.65}, smooth=True)
    # upper arm
    ctrl = [sh + du * (ar * 0.10), sh.lerp(el, 0.36), sh.lerp(el, 0.72), el]
    radii = [(ar * 1.06, ar * 1.08), (ar * 1.13, ar * 1.16), (ar * 0.95, ar * 0.98), (ar * 0.80, ar * 0.84)]
    b.add(f"UpperArm.{side}", tube(ctrl, radii, sides=10, samples=8), z_upper, bone=upper_bone, smooth=True)

    sleeve = lk.get("sleeve_style", "none")
    z_sleeve = _z(b, lk, "sleeve", z_trim)
    if sleeve in ("tunic", "robe", "armor"):
        sctrl = [sh.lerp(el, 0.06), sh.lerp(el, 0.30), sh.lerp(el, 0.58), sh.lerp(el, 0.68)]
        srad = [(ar * 1.22, ar * 1.24), (ar * 1.28, ar * 1.30), (ar * 1.24, ar * 1.26), (ar * 1.16, ar * 1.18)]
        b.add(f"Sleeve.{side}", tube(sctrl, srad, sides=10, samples=8), z_sleeve, bone=upper_bone, smooth=True)
        c = sh.lerp(el, 0.64)
        tang = (el - sh).normalized()
        b.add(f"SleeveCuff.{side}", tube([c - tang * ar * 0.18, c + tang * ar * 0.18], [ar * 1.26, ar * 1.30], sides=10, samples=3),
              z_trim, bone=upper_bone, smooth=True)
    elif sleeve == "armor":
        pass

    # elbow joint
    b.add(f"Elbow.{side}", ellipsoid(el, (ar * 0.84, ar * 0.86, ar * 0.90), sides=10, rings=5),
          z_fore, bone=fore_bone, smooth=True)

    # forearm
    ctrl = [el, el.lerp(wr, 0.30), el.lerp(wr, 0.68), wr]
    radii = [fr * 0.90, fr * 1.06, fr * 0.95, fr * 0.64]
    b.add(f"Forearm.{side}", tube(ctrl, radii, sides=10, samples=8), z_fore, bone=fore_bone, smooth=True)

    bstyle = lk.get("bracer_style", "armored")
    if bstyle != "none":
        gctrl = [el.lerp(wr, 0.24), el.lerp(wr, 0.50), el.lerp(wr, 0.82), wr + df * fr * 0.06]
        gradii = [(fr * 1.10, fr * 1.12), (fr * 1.25, fr * 1.23), (fr * 1.06, fr * 1.03), (fr * 0.82, fr * 0.82)]
        b.add(f"Bracer.{side}", tube(gctrl, gradii, sides=10, samples=8), z_bracer, bone=fore_bone, smooth=True)
        for k, t in enumerate((0.25, 0.88)):
            c = el.lerp(wr, t)
            tang = (wr - el).normalized()
            rad = fr * (1.20 if k == 0 else 0.98)
            b.add(f"BracerTrim.{side}{k}", tube([c - tang * fr * 0.16, c + tang * fr * 0.16], [rad, rad], sides=10, samples=3),
                  z_trim, bone=fore_bone, smooth=True)
        outw = _dir_perp(df, (sgn, 0.0, 0.0))
        front = _dir_perp(df, (0.0, -1.0, 0.0))
        gcenter = el.lerp(wr, 0.52) + front * (fr * 0.98)
        outshape = shield_outline(fr * 1.55, (wr - el).length * 0.50, 0.18) if bstyle in ("tribal", "spiked", "energy") else rect_outline(fr * 1.55, (wr - el).length * 0.46, fr * 0.28)
        b.add(f"BracerPlate.{side}", plate(gcenter, fr * 1.55, (wr - el).length * 0.48, 0.018 * H, outline=outshape,
                                           plane="XZ", front_scale=0.86), z_bracer if bstyle not in ("energy",) else _z(b, lk, "armor", z_trim),
              bone=fore_bone, smooth=False, mods=[("BEVEL", 0.006 * H, 2)])
        if bstyle in ("spiked", "tribal"):
            sp_zone = _z(b, lk, "spike", _z(b, lk, "horn", z_trim))
            for k in range(2):
                base = el.lerp(wr, 0.42 + 0.24 * k) + outw * (fr * 0.86)
                b.add(f"BracerSpike.{side}{k}",
                      spike_geom(base, (outw * 0.72 + Vector((0.0, 0.0, 0.58)) + df * 0.2), fr * (1.30 + 0.32 * k), fr * 0.32,
                                 curve=(outw * fr * 0.20, 0.0, 0.0), sides=8, segments=3),
                      sp_zone, bone=fore_bone, smooth=True)
        if bstyle in ("energy", "rune"):
            for k, t in enumerate((0.36, 0.52, 0.68)):
                c = el.lerp(wr, t) + front * (fr * 1.24)
                w = fr * (0.85 if k == 1 else 0.62)
                b.add(f"BracerVent.{side}{k}", plate(c, w, (wr - el).length * 0.10, 0.012 * H,
                                                     outline=rect_outline(w, (wr - el).length * 0.10, 0.012 * H),
                                                     plane="XZ"), z_glow, bone=fore_bone, smooth=False)
        if bstyle == "tribal":
            # hanging tribal wraps / beads
            for k in range(3):
                c = el.lerp(wr, 0.28) + Vector((sgn * fr * (0.8 + 0.1 * k), 0.25 * fr * (k - 1), -fr * (0.7 + 0.1 * k)))
                b.add(f"BracerCharm.{side}{k}", ellipsoid(c, (fr * 0.22, fr * 0.22, fr * 0.32), sides=7, rings=4),
                      z_trim if k % 2 else z_glow, bone=fore_bone, smooth=True)

    # palm
    hand_ctrl = [wr, wr + df * (hl * 0.34), wr + df * (hl * 0.74)]
    hand_r = [(hl * 0.46, hl * 0.24), (hl * 0.56, hl * 0.25), (hl * 0.50, hl * 0.19)]
    b.add(f"Hand.{side}", tube(hand_ctrl, hand_r, sides=10, samples=7), z_hand, bone=hand_bone, smooth=True)
    if bstyle in ("gauntlet", "armored", "energy") or lk.get("hand_style") == "gauntlet":
        kc = wr + df * (hl * 0.62) + _dir_perp(df, (0.0, -1.0, 0.0)) * hl * 0.20
        b.add(f"KnuckleGuard.{side}", plate(kc, hl * 0.62, hl * 0.32, 0.016 * H,
                                            outline=rect_outline(hl * 0.62, hl * 0.32, hl * 0.10), plane="XZ"),
              z_bracer, bone=hand_bone, smooth=False, mods=[("BEVEL", 0.005 * H, 2)])

    # fingers
    hand_style = lk.get("hand_style", "glove" if z_hand == _z(b, lk, "glove", z_hand) and "glove" in lk else "skin")
    z_finger = z_hand
    if hand_style == "gauntlet":
        z_finger = _z(b, lk, "glove", z_bracer)
        finger_rad_scale = 1.22
    elif hand_style in ("clawed", "claw"):
        finger_rad_scale = 1.05
    else:
        finger_rad_scale = 1.0
    lat = _dir_perp(df, (0.0, 1.0, 0.0))
    curl_dir = -lat if sgn > 0 else lat  # curl toward the body/palm side
    # palm should curl toward the character (inward = -sgn in X): use explicit inward vector instead
    curl_in = _dir_perp(df, (-sgn, 0.0, 0.0))
    z_claw = _z(b, lk, "claw", _z(b, lk, "horn", z_trim))
    for k in range(4):
        off = (k - 1.5) / 1.5 * hl * 0.26
        root = wr + df * (hl * 0.70) + lat * off
        flen = hl * (0.50 if k in (1, 2) else 0.42)
        if hand_style in ("clawed", "claw"):
            flen *= 1.22
        fdir = (df + lat * (off / max(hl, 1e-5)) * 0.6).normalized()
        fc = curl_in * (0.26 if hand_style in ("clawed", "claw") else 0.16)
        fctrl = [
            root,
            root + fdir * flen * 0.42 + fc * flen * 0.30,
            root + fdir * flen * 0.78 + fc * flen * 0.82,
            root + fdir * flen * 1.00 + fc * flen * 1.20,
        ]
        frad = [hl * 0.105 * finger_rad_scale, hl * 0.095 * finger_rad_scale, hl * 0.074 * finger_rad_scale, 0.003 * H]
        b.add(f"Finger.{side}{k}", tube(fctrl, frad, sides=6, samples=6), z_finger, bone=hand_bone, smooth=True)
        if hand_style in ("clawed", "claw"):
            tip_base = fctrl[-1] - fdir * flen * 0.04
            cdir = (fdir + fc * 0.65).normalized()
            b.add(f"FingerClaw.{side}{k}", spike_geom(tip_base, cdir, flen * 0.60, hl * 0.070, curve=(fc * flen * 0.18), sides=6, segments=3),
                  z_claw, bone=hand_bone, smooth=True)
    # thumb
    troot = wr + df * (hl * 0.32) + curl_in * (hl * 0.26)
    tdir = (df * 0.62 + curl_in * 0.64 + lat * 0.22).normalized()
    tctrl = [troot, troot + tdir * hl * 0.24, troot + tdir * hl * 0.48 + curl_in * hl * 0.10]
    b.add(f"Thumb.{side}", tube(tctrl, [hl * 0.15 * finger_rad_scale, hl * 0.125 * finger_rad_scale, 0.003 * H], sides=6, samples=5),
          z_finger, bone=hand_bone, smooth=True)
    if hand_style in ("clawed", "claw"):
        b.add(f"ThumbClaw.{side}", spike_geom(tctrl[-1] - tdir * hl * 0.03, (tdir + curl_in * 0.5).normalized(), hl * 0.30, hl * 0.065,
                                              sides=6, segments=3), z_claw, bone=hand_bone, smooth=True)

    build_pauldron(b, side)


# ---------------------------------------------------------------------------
# Legs / feet
# ---------------------------------------------------------------------------

def _build_foot(b, side, foot_type):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    sgn = 1.0 if side == "L" else -1.0
    an, ball, toe = L[f"ankle_{side}"], L[f"ball_{side}"], L[f"toe_{side}"]
    sr = L["shin_r"]
    z_boot = _z(b, lk, "boots", _z(b, lk, "armor", "trim"))
    z_sole = _z(b, lk, "sole", _z(b, lk, "trim", "trim"))
    z_trim = _z(b, lk, "trim", "trim")
    z_claw = _z(b, lk, "claw", _z(b, lk, "horn", _z(b, lk, "trim", "trim")))
    foot_bone, toe_bone = f"Foot.{side}", f"Toe.{side}"
    w_foot_toe = line_weights(foot_bone, toe_bone, ball, toe)

    if foot_type == "hoof":
        z_hoof = _z(b, lk, "hoof", z_claw)
        # fetlock fur / metal cuff
        b.add(f"HoofCuff.{side}", loft_z([
            {"z": an.z + sr * 0.22, "rx": sr * 0.86, "ry": sr * 0.80, "cx": an.x, "cy": an.y},
            {"z": an.z - sr * 0.10, "rx": sr * 0.98, "ry": sr * 0.90, "cx": an.x, "cy": an.y},
            {"z": an.z - sr * 0.36, "rx": sr * 0.88, "ry": sr * 0.84, "cx": an.x, "cy": an.y + 0.004 * H},
        ], sides=10), z_trim, bone=foot_bone, smooth=True)
        for hx, nm in ((-1, "Inner"), (1, "Outer")):
            c = V(an.x + sgn * hx * sr * 0.28 * 0.0 + hx * sr * 0.30, ball.y + 0.012 * H, max(0.05 * H, an.z * 0.52))
            # cloven hoof wedge, rotated slightly outward
            gh = ellipsoid(V(0.0, 0.0, 0.0), (sr * 0.36, sr * 0.68, max(0.05 * H, an.z * 0.46)), sides=9, rings=5, exp=2.7)
            gh = scale_geom(gh, V(0, 0, 0), (0.86, 1.0, 1.0))
            gh = rotate_geom(gh, V(0, 0, 0), (0.10, 0.0, hx * 8.0))
            gh = translate_geom(gh, c + V(hx * sr * 0.06, 0.0, 0.0))
            b.add(f"Hoof.{side}.{nm}", gh, z_hoof, bone=foot_bone, smooth=True)
            b.add(f"HoofBand.{side}.{nm}", ellipsoid(c + V(hx * sr * 0.05, 0.0, max(0.05 * H, an.z * 0.98) * 0.52),
                                                     (sr * 0.39, sr * 0.20, sr * 0.10), sides=9, rings=4),
                  z_trim, bone=foot_bone, smooth=True)
        return

    if foot_type == "talon":
        z_talon = z_boot
        # ankle / metatarsus
        b.add(f"TalonFoot.{side}", tube([an + V(0, 0.010 * H, 0.01 * H), an.lerp(ball, 0.55) + V(0, 0, 0.012 * H), ball + V(0, 0, 0.014 * H)],
                                        [(sr * 0.68, sr * 0.60), (sr * 0.74, sr * 0.62), (sr * 0.62, sr * 0.66)], sides=9, samples=7),
              z_talon, weights_fn=w_foot_toe, smooth=True)
        # three forward toes with sharp talons
        for k, ang in enumerate((-0.42, 0.0, 0.42)):
            d = Vector((math.sin(ang) * 0.9, -math.cos(ang) * 1.0, -0.16)).normalized()
            root = ball + V(math.sin(ang) * sr * 0.24, 0.0, 0.010 * H)
            tlen = sr * (1.30 + (0.16 if k == 1 else 0.0))
            ctrl = [root, root + d * tlen * 0.45 + V(0, 0, sr * 0.16), root + d * tlen * 0.82 + V(0, 0, -sr * 0.10),
                    root + d * tlen + V(0, 0, -sr * 0.30)]
            b.add(f"TalonToe.{side}{k}", tube(ctrl, [sr * 0.30, sr * 0.27, sr * 0.20, sr * 0.04], sides=8, samples=7),
                  z_talon, weights_fn=w_foot_toe, smooth=True)
            claw_root = root + d * tlen * 0.92 + V(0, 0, -sr * 0.20)
            b.add(f"TalonClaw.{side}{k}", spike_geom(claw_root, d + V(0, 0, -0.30), sr * 0.62, sr * 0.16,
                                                    curve=(0, 0, -sr * 0.10), sides=7, segments=3),
                  z_claw, bone=toe_bone, smooth=True)
            b.add(f"TalonKnuckle.{side}{k}", ellipsoid(root + d * tlen * 0.42 + V(0, 0, sr * 0.16), (sr * 0.34, sr * 0.34, sr * 0.30),
                                                       sides=8, rings=4), z_trim, weights_fn=w_foot_toe, smooth=True)
        # rear talon
        rd = Vector((0.0, 0.95, -0.22)).normalized()
        rroot = an + V(0.0, 0.03 * H, -sr * 0.52)
        b.add(f"TalonRear.{side}", tube([rroot, rroot + rd * sr * 0.45, rroot + rd * sr * 0.82], [sr * 0.24, sr * 0.18, sr * 0.04],
                                        sides=7, samples=6), z_talon, bone=foot_bone, smooth=True)
        return

    # standard boot / armored boot / clawed boot
    ctrl = [
        an + V(0.0, 0.020 * H, 0.016 * H),
        an + V(0.0, -0.022 * H, -0.004 * H),
        ball + V(0.0, 0.014 * H, 0.020 * H),
        toe + V(0.0, -0.004 * H, 0.018 * H),
    ]
    radii = [(sr * 0.62, sr * 0.60), (sr * 0.74, sr * 0.78), (sr * 0.62, sr * 0.88), (sr * 0.40, sr * 0.58)]
    b.add(f"Boot.{side}", tube(ctrl, radii, sides=10, samples=10), z_boot, weights_fn=w_foot_toe, smooth=True)
    # heel counter and rounded toe box give the boot a readable silhouette
    b.add(f"BootHeel.{side}", ellipsoid(an + V(0.0, 0.020 * H, -sr * 0.26), (sr * 0.68, sr * 0.56, sr * 0.68),
                                       sides=9, rings=5, exp=2.3), z_boot, bone=foot_bone, smooth=True)
    b.add(f"BootToe.{side}", ellipsoid(ball.lerp(toe, 0.56) + V(0.0, 0.004 * H, sr * 0.48),
                                       (sr * 0.64, abs(toe.y - ball.y) * 0.80 + 0.018 * H, sr * 0.42),
                                       sides=9, rings=5, exp=2.5), z_boot, bone=toe_bone, smooth=True)
    # sole slab
    sole_c = V((ball.x + toe.x) * 0.5, (an.y + toe.y) * 0.5 - 0.020 * H, 0.011 * H)
    sole_w = sr * 1.92
    sole_len = abs(an.y - toe.y) * 1.00 + 0.060 * H
    b.add(f"Sole.{side}", plate(sole_c, sole_w, sole_len, 0.022 * H,
                                outline=rect_outline(sole_w, sole_len, sole_w * 0.28), plane="XY", front_scale=0.92),
          z_sole, weights_fn=w_foot_toe, smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
    # ankle cuff / trim
    b.add(f"AnkleCuff.{side}", tube([an + V(0, 0.015 * H, 0.024 * H), an + V(0, 0.004 * H, 0.062 * H)],
                                    [(sr * 0.88, sr * 0.82), (sr * 0.82, sr * 0.76)], sides=10, samples=4),
          z_trim, bone=foot_bone, smooth=True)
    if lk.get("leg_armor", "greave") in ("greave", "armored", "energy"):
        # armored toe cap + band
        tc = ball.lerp(toe, 0.58) + V(0.0, 0.002 * H, sr * 0.50)
        b.add(f"ToeCap.{side}", ellipsoid(tc, (sr * 0.68, abs(toe.y - ball.y) * 0.82 + 0.022 * H, sr * 0.44), sides=9, rings=5, exp=2.5),
              _z(b, lk, "armor", z_trim), bone=toe_bone, smooth=True)
        b.add(f"ToeBand.{side}", ellipsoid(tc + V(0, 0.040 * H, -sr * 0.06), (sr * 0.70, sr * 0.18, sr * 0.16), sides=9, rings=4),
              z_trim, bone=toe_bone, smooth=True)
    if foot_type == "clawed":
        for k, ang in enumerate((-0.42, 0.0, 0.42)):
            d = Vector((math.sin(ang), -math.cos(ang), -0.12)).normalized()
            root = toe + V(math.sin(ang) * sr * 0.36, 0.010 * H, 0.004 * H)
            b.add(f"BootClaw.{side}{k}", spike_geom(root, d, sr * 0.82, sr * 0.17, curve=(0, 0, -sr * 0.08), sides=7, segments=3),
                  z_claw, bone=toe_bone, smooth=True)


def build_leg(b, side):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    sgn = 1.0 if side == "L" else -1.0
    hp, kn, an = L[f"hip_{side}"], L[f"knee_{side}"], L[f"ankle_{side}"]
    tr, sr = L["thigh_r"], L["shin_r"]
    z_thigh = _z(b, lk, "thigh", _z(b, lk, "pants", _z(b, lk, "skin", "skin")))
    z_shin = _z(b, lk, "shin", z_thigh)
    z_armor = _z(b, lk, "armor", _z(b, lk, "trim", "trim"))
    z_knee = _z(b, lk, "knee_guard", z_armor)
    z_trim = _z(b, lk, "trim", "trim")
    z_glow = _z(b, lk, "emblem", _z(b, lk, "glow", "trim"))
    thigh_bone, shin_bone, foot_bone = f"Thigh.{side}", f"Shin.{side}", f"Foot.{side}"

    ctrl = [hp + (kn - hp) * 0.02, hp.lerp(kn, 0.36), hp.lerp(kn, 0.72), kn]
    radii = [(tr * 1.12, tr * 1.16), (tr * 1.15, tr * 1.19), (tr * 0.92, tr * 0.96), (tr * 0.76, tr * 0.80)]
    b.add(f"Thigh.{side}", tube(ctrl, radii, sides=10, samples=8), z_thigh, bone=thigh_bone, smooth=True)

    if lk.get("thigh_armor", "none") in ("plate", "armor", "energy"):
        tctrl = [hp.lerp(kn, 0.20), hp.lerp(kn, 0.44), hp.lerp(kn, 0.68)]
        trad = [(tr * 1.19, tr * 1.22), (tr * 1.22, tr * 1.24), (tr * 1.04, tr * 1.06)]
        b.add(f"ThighArmor.{side}", tube(tctrl, trad, sides=10, samples=7), z_armor, bone=thigh_bone, smooth=True)
        c = hp.lerp(kn, 0.36)
        tang = (kn - hp).normalized()
        b.add(f"ThighArmorBand.{side}", tube([c - tang * tr * 0.16, c + tang * tr * 0.16], [tr * 1.23, tr * 1.25], sides=10, samples=3),
              z_trim, bone=thigh_bone, smooth=True)
        if lk.get("thigh_armor") == "energy":
            fc = hp.lerp(kn, 0.48) + V(0.0, -tr * 1.20, 0.0)
            b.add(f"ThighVent.{side}", plate(fc, tr * 0.52, (kn - hp).length * 0.28, 0.012 * H,
                                             outline=rect_outline(tr * 0.52, (kn - hp).length * 0.28, tr * 0.10), plane="XZ"),
                  z_glow, bone=thigh_bone, smooth=False)

    # knee joint
    b.add(f"Knee.{side}", ellipsoid(kn, (tr * 0.72, tr * 0.76, tr * 0.80), sides=10, rings=5),
          z_shin, bone=shin_bone, smooth=True)
    # shin
    ctrl = [kn, kn.lerp(an, 0.28), kn.lerp(an, 0.68), an]
    radii = [sr * 0.95, sr * 1.05, sr * 0.82, sr * 0.58]
    b.add(f"Shin.{side}", tube(ctrl, radii, sides=10, samples=8), z_shin, bone=shin_bone, smooth=True)

    leg_armor = lk.get("leg_armor", "greave")
    if leg_armor in ("greave", "armored", "energy"):
        gctrl = [kn.lerp(an, 0.30), kn.lerp(an, 0.62), kn.lerp(an, 0.92), an + (an - kn).normalized() * sr * 0.10]
        grad = [(sr * 1.16, sr * 1.16), (sr * 1.20, sr * 1.16), (sr * 0.96, sr * 0.92), (sr * 0.76, sr * 0.72)]
        b.add(f"Greave.{side}", tube(gctrl, grad, sides=10, samples=8), z_armor, bone=shin_bone, smooth=True)
        for k, t in enumerate((0.34, 0.86)):
            c = kn.lerp(an, t)
            tang = (an - kn).normalized()
            rad = sr * (1.19 if k == 0 else 0.98)
            b.add(f"GreaveTrim.{side}{k}", tube([c - tang * sr * 0.14, c + tang * sr * 0.14], [rad, rad], sides=10, samples=3),
                  z_trim, bone=shin_bone, smooth=True)
        # sculpted front shin plate
        pc = kn.lerp(an, 0.56) + V(0.0, -sr * 1.02, 0.0)
        b.add(f"ShinPlate.{side}", plate(pc, sr * 1.38, (an - kn).length * 0.50, 0.022 * H,
                                         outline=shield_outline(sr * 1.38, (an - kn).length * 0.50, 0.20), plane="XZ", front_scale=0.82),
              z_armor, bone=shin_bone, smooth=True, mods=[("BEVEL", 0.008 * H, 2)])
        b.add(f"ShinPlateTrim.{side}", plate(pc + V(0.0, -0.018 * H, (an - kn).length * 0.16), sr * 0.72, (an - kn).length * 0.16, 0.018 * H,
                                             outline=rect_outline(sr * 0.72, (an - kn).length * 0.16, sr * 0.14), plane="XZ"),
              z_trim, bone=shin_bone, smooth=False, mods=[("BEVEL", 0.006 * H, 2)])
        if leg_armor == "energy":
            for k in range(2):
                vc = kn.lerp(an, 0.46 + 0.18 * k) + V(0.0, -sr * 1.17, 0.0)
                b.add(f"ShinVent.{side}{k}", plate(vc, sr * 0.46, (an - kn).length * 0.06, 0.014 * H,
                                                   outline=rect_outline(sr * 0.46, (an - kn).length * 0.06, sr * 0.08), plane="XZ"),
                      z_glow, bone=shin_bone, smooth=False)
        if lk.get("knee_spike") or leg_armor == "energy":
            kc = kn + V(0.0, -tr * 0.98, 0.012 * H)
            b.add(f"KneeSpike.{side}", spike_geom(kc, (0.0, -0.80, 0.60), tr * 1.15, tr * 0.32, curve=(0, -tr * 0.14, 0.0), sides=8, segments=3),
                  z_trim if leg_armor != "energy" else z_glow, bone=shin_bone, smooth=True)

    # knee guard
    if lk.get("knee_guard_style", "plate") != "none":
        kc = V(kn.x, kn.y - tr * 0.76, kn.z + 0.008 * H)
        b.add(f"KneeGuard.{side}", plate(kc, tr * 1.30, tr * 1.34, 0.022 * H,
                                         outline=shield_outline(tr * 1.30, tr * 1.34, 0.20), plane="XZ", front_scale=0.82),
              z_knee, bone=shin_bone, smooth=True, mods=[("BEVEL", 0.008 * H, 2)])
        b.add(f"KneeGuardStud.{side}", ellipsoid(kc + V(0, -0.020 * H, 0.0), (tr * 0.24, tr * 0.16, tr * 0.24), sides=8, rings=4),
              z_trim, bone=shin_bone, smooth=True)

    _build_foot(b, side, lk.get("foot_type", "boot"))


# ---------------------------------------------------------------------------
# Weapons
# ---------------------------------------------------------------------------

def build_weapon(b):
    weapon = b.spec.get("weapon", "none")
    if not weapon or weapon == "none":
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    wrist = L["wrist_R"]
    tip_hand = L["hand_tip_R"]
    df = L["arm_dir_fore_R"]
    hand_c = wrist.lerp(tip_hand, 0.50)
    z_blade = _z(b, lk, "weapon_blade", _z(b, lk, "armor", "trim"))
    z_metal = _z(b, lk, "weapon_metal", _z(b, lk, "trim", "trim"))
    z_grip = _z(b, lk, "weapon_grip", _z(b, lk, "belt", _z(b, lk, "trim", "trim")))
    z_glow = _z(b, lk, "weapon_glow", _z(b, lk, "emblem", _z(b, lk, "glow", "trim")))
    z_claw = _z(b, lk, "claw", z_metal)
    bone = "Hand.R"

    if weapon == "scimitar":
        D = V(-0.28, -0.16, 0.95).normalized()
        Lb = 0.66 * H
        base = hand_c + D * (0.055 * H)
        W = D.cross(Vector((0.0, 1.0, 0.0))).normalized()
        # curved crescent blade: sweeps out, then hooks back toward the wielder
        ctrl = [
            base,
            base + D * Lb * 0.26 + W * (0.015 * H),
            base + D * Lb * 0.52 + W * (0.075 * H),
            base + D * Lb * 0.74 + W * (0.160 * H),
            base + D * Lb * 0.80 + W * (0.245 * H) - V(0, 0, 0.035 * H),
        ]
        hw_b = [0.020 * H, 0.034 * H, 0.044 * H, 0.034 * H, 0.003 * H]
        blade = flat_ribbon(ctrl, hw_b, 0.014 * H, normal_hint=(0, 1, 0), sides=6, samples=14, exp=2.0)
        b.add("ScimitarBlade", blade, z_blade, bone=bone, smooth=True)
        # spine and cutting edge trim ribbons
        b.add("ScimitarSpine", flat_ribbon([c + W * (-w * 0.62) for c, w in zip(ctrl, hw_b)],
                                          [0.007 * H, 0.010 * H, 0.010 * H, 0.008 * H, 0.002 * H], 0.020 * H,
                                          normal_hint=(0, 1, 0), sides=6, samples=14), z_metal, bone=bone, smooth=True)
        # glowing cut runes
        b.add("ScimitarRune", flat_ribbon([ctrl[0] + D * Lb * 0.10, ctrl[1] + W * 0.014 * H, ctrl[2] + W * 0.022 * H, ctrl[3] + W * 0.012 * H],
                                          [0.006 * H, 0.010 * H, 0.011 * H, 0.003 * H], 0.020 * H,
                                          normal_hint=(0, 1, 0), sides=6, samples=10), z_glow, bone=bone, smooth=True)
        # guard, grip, pommel
        guard_dir = W if W.length > 0.5 else Vector((1, 0, 0))
        gcenter = hand_c + D * (0.055 * H)
        # guard as a short curved tube (two quillons)
        for k, sgn2 in enumerate((-1, 1)):
            gc = [gcenter, gcenter + guard_dir * sgn2 * (0.065 * H) + D * (0.012 * H), gcenter + guard_dir * sgn2 * (0.115 * H) - D * (0.020 * H)]
            b.add(f"ScimitarGuard{k}", tube(gc, [0.022 * H, 0.020 * H, 0.010 * H], sides=8, samples=7), z_metal, bone=bone, smooth=True)
        b.add("ScimitarGrip", tube([hand_c - D * (0.060 * H), hand_c, hand_c + D * (0.040 * H)], [0.023 * H, 0.024 * H, 0.024 * H],
                                   sides=8, samples=6), z_grip, bone=bone, smooth=True)
        for k in range(3):
            c = hand_c - D * (0.035 * H - 0.028 * H * k)
            b.add(f"ScimitarGripWrap{k}", tube([c - D * 0.008 * H, c + D * 0.008 * H], [0.027 * H, 0.027 * H], sides=8, samples=3),
                  z_metal, bone=bone, smooth=True)
        b.add("ScimitarPommel", ellipsoid(hand_c - D * (0.075 * H), (0.030 * H, 0.030 * H, 0.042 * H), sides=9, rings=5, exp=1.8),
              z_metal, bone=bone, smooth=True)
        b.add("ScimitarPommelGem", ellipsoid(hand_c - D * (0.105 * H), (0.018 * H, 0.018 * H, 0.022 * H), sides=8, rings=4),
              z_glow, bone=bone, smooth=True)
        return

    if weapon == "greatsword":
        D = V(-0.16, -0.20, 0.97).normalized()
        Lb = 0.80 * H
        base = hand_c + D * (0.075 * H)
        W = D.cross(Vector((0.0, 1.0, 0.0))).normalized()
        ctrl = [
            base,
            base + D * Lb * 0.22,
            base + D * Lb * 0.48,
            base + D * Lb * 0.72,
            base + D * Lb * 0.90,
            base + D * Lb + W * (0.02 * H),
        ]
        hw_b = [0.040 * H, 0.052 * H, 0.054 * H, 0.046 * H, 0.032 * H, 0.003 * H]
        blade = flat_ribbon(ctrl, hw_b, 0.020 * H, normal_hint=(0, 1, 0), sides=6, samples=16, exp=2.3)
        b.add("GreatswordBlade", blade, z_blade, bone=bone, smooth=True)
        # dark fuller with glowing rune inlay
        fuller_ctrl = [base + D * Lb * 0.10, base + D * Lb * 0.34, base + D * Lb * 0.58, base + D * Lb * 0.82]
        b.add("GreatswordFuller", flat_ribbon(fuller_ctrl, [0.016 * H, 0.020 * H, 0.018 * H, 0.006 * H], 0.026 * H,
                                              normal_hint=(0, 1, 0), sides=6, samples=10), z_metal, bone=bone, smooth=True)
        b.add("GreatswordRune", flat_ribbon([base + D * Lb * 0.18, base + D * Lb * 0.40, base + D * Lb * 0.64, base + D * Lb * 0.84],
                                            [0.007 * H, 0.011 * H, 0.009 * H, 0.003 * H], 0.030 * H,
                                            normal_hint=(0, 1, 0), sides=6, samples=10), z_glow, bone=bone, smooth=True)
        # edge rune nodes
        for k, t in enumerate((0.32, 0.50, 0.68, 0.84)):
            c = base + D * Lb * t
            b.add(f"GreatswordRuneNode{k}", ellipsoid(c + W * (0.018 * H * (1 if k % 2 else -1)), (0.022 * H, 0.026 * H, 0.030 * H),
                                                      sides=8, rings=4, exp=1.5), z_glow, bone=bone, smooth=True)
        # serrated back edge blades
        for k, t in enumerate((0.26, 0.42, 0.58, 0.74)):
            c = base + D * Lb * t + W * (hw_b[min(k + 1, 5)] * 0.82)
            b.add(f"GreatswordSerration{k}", spike_geom(c, W + D * 0.55, 0.080 * H, 0.028 * H, sides=7, segments=3),
                  z_metal, bone=bone, smooth=True)
        # heavy crossguard
        gcenter = hand_c + D * (0.072 * H)
        for k, sgn2 in enumerate((-1, 1)):
            gctrl = [gcenter, gcenter + W * sgn2 * (0.095 * H) + D * (0.018 * H), gcenter + W * sgn2 * (0.170 * H) - D * (0.035 * H)]
            b.add(f"GreatswordGuard.{k}", tube(gctrl, [0.042 * H, 0.044 * H, 0.024 * H], sides=9, samples=8, ref=(0, 1, 0)),
                  z_metal, bone=bone, smooth=True)
            b.add(f"GreatswordGuardGem.{k}", ellipsoid(gcenter + W * sgn2 * (0.095 * H) + D * (0.018 * H),
                                                      (0.030 * H, 0.036 * H, 0.040 * H), sides=8, rings=4), z_glow, bone=bone, smooth=True)
            b.add(f"GreatswordGuardSpike.{k}", spike_geom(gcenter + W * sgn2 * (0.155 * H) - D * (0.028 * H),
                                                         W * sgn2 - D * 0.35, 0.090 * H, 0.026 * H, sides=7, segments=3),
                  z_claw, bone=bone, smooth=True)
        b.add("GreatswordGuardCore", ellipsoid(gcenter, (0.058 * H, 0.050 * H, 0.058 * H), sides=10, rings=5, exp=2.0),
              z_metal, bone=bone, smooth=True)
        b.add("GreatswordGrip", tube([hand_c - D * (0.075 * H), hand_c, hand_c + D * (0.050 * H)],
                                     [0.030 * H, 0.032 * H, 0.032 * H], sides=9, samples=6), z_grip, bone=bone, smooth=True)
        for k in range(4):
            c = hand_c - D * (0.050 * H - 0.030 * H * k)
            b.add(f"GreatswordWrap{k}", tube([c - D * 0.009 * H, c + D * 0.009 * H], [0.035 * H, 0.035 * H], sides=9, samples=3),
                  z_glow if k % 2 else z_metal, bone=bone, smooth=True)
        b.add("GreatswordPommel", ellipsoid(hand_c - D * (0.095 * H), (0.045 * H, 0.045 * H, 0.055 * H), sides=9, rings=5, exp=1.7),
              z_metal, bone=bone, smooth=True)
        b.add("GreatswordPommelSpike", spike_geom(hand_c - D * (0.125 * H), -D, 0.085 * H, 0.030 * H, sides=7, segments=3),
              z_metal, bone=bone, smooth=True)
        return


# ---------------------------------------------------------------------------
# Capes, tails, wings, peacock fan, shoulder serpents, second arms
# ---------------------------------------------------------------------------

def build_capes(b):
    extras = b.spec.get("extras", [])
    if "cape" not in extras:
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    chains = L.get("extras", {}).get("cape", [])
    style = lk.get("cape_style", "hero")
    z_cape = _z(b, lk, "cape", _z(b, lk, "upper", "skin"))
    z_alt = _z(b, lk, "cape_alt", _z(b, lk, "trim", "trim"))
    z_trim = _z(b, lk, "cape_trim", _z(b, lk, "trim", "trim"))

    for chain in chains:
        suffix = chain["suffix"]
        pts = chain["points"]
        bone_names = [f"Cape1.{suffix}", f"Cape2.{suffix}", f"Cape3.{suffix}"]
        if style == "hero":
            p_end = pts[-1] + V(0.0, 0.045 * H, -0.17 * H)
            full = [pts[0], pts[1], pts[2], pts[3], p_end]
            wfn = path_chain_weights(full, bone_names)
            if suffix == "C":
                widths = [0.16 * H, 0.21 * H, 0.25 * H, 0.27 * H, 0.22 * H]
                _cloth_ribbon(b, "CapeMain", full, widths, 0.018 * H, z_cape, wfn, normal_hint=(0, 1, 0), samples=12, sides=6)
                # gold border piping along outer edges
                for sx, nm in ((1, "L"), (-1, "R")):
                    edge = [V(c.x + sx * w * 0.88, c.y - 0.010 * H, c.z - 0.008 * H) for c, w in zip(full, widths)]
                    _cloth_ribbon(b, f"CapeTrim.{nm}", edge, [0.020 * H, 0.024 * H, 0.026 * H, 0.026 * H, 0.016 * H],
                                  0.016 * H, z_trim, wfn, normal_hint=(0, 1, 0), samples=12, sides=6)
                # high collar mantle linking shoulders to cape
                mc = V(0.0, L["back_y"] * 0.95, L["chest_top_z"] - 0.015 * H)
                b.add("CapeMantle", loft_z([
                    {"z": mc.z - 0.045 * H, "rx": L["shoulder_w"] * 0.92, "ry": L["back_y"] * 0.50, "cy": mc.y * 0.55},
                    {"z": mc.z + 0.018 * H, "rx": L["shoulder_w"] * 0.86, "ry": L["back_y"] * 0.42, "cy": mc.y * 0.45},
                    {"z": mc.z + 0.052 * H, "rx": L["shoulder_w"] * 0.66, "ry": L["back_y"] * 0.28, "cy": mc.y * 0.35},
                ], sides=14, cap=True), z_trim, weights_fn=lambda co: {"Chest": 0.8, "Neck": 0.2}, smooth=True)
            else:
                sgn = 1.0 if suffix == "L" else -1.0
                shifted = [V(c.x + sgn * 0.028 * H, c.y + 0.010 * H, c.z) for c in full]
                widths = [0.030 * H, 0.060 * H, 0.078 * H, 0.086 * H, 0.030 * H]
                _cloth_ribbon(b, f"CapeSide.{suffix}", shifted, widths, 0.014 * H, z_alt, wfn, normal_hint=(0, 1, 0), samples=12, sides=6)
                edge = [V(c.x + sgn * w * 0.84, c.y - 0.008 * H, c.z) for c, w in zip(shifted, widths)]
                _cloth_ribbon(b, f"CapeSideTrim.{suffix}", edge, [0.012 * H, 0.018 * H, 0.020 * H, 0.020 * H, 0.010 * H],
                              0.014 * H, z_trim, wfn, normal_hint=(0, 1, 0), samples=12, sides=6)
        else:  # tattered cloak strips
            wfn = path_chain_weights(pts, bone_names)
            for j, off in enumerate((-0.72, 0.0, 0.72)):
                length_scale = (0.88, 1.0, 0.80)[j]
                p_end = pts[-1] + V(off * 0.09 * H, 0.025 * H, -0.20 * H * length_scale)
                full = [
                    pts[0] + V(off * 0.05 * H, 0.0, 0.0),
                    pts[1] + V(off * 0.07 * H, 0.0, 0.0),
                    pts[2] + V(off * 0.09 * H, 0.0, 0.0),
                    pts[3] + V(off * 0.10 * H, 0.0, 0.0),
                    p_end,
                ]
                widths = [0.055 * H, 0.082 * H, 0.078 * H, 0.060 * H, 0.008 * H]
                if suffix == "C" and j != 1:
                    widths = [w * 0.72 for w in widths]
                zz = z_cape if (j + (0 if suffix == "C" else 1)) % 2 == 0 else z_alt
                _cloth_ribbon(b, f"CapeTatter.{suffix}{j}", full, widths, 0.014 * H, zz, wfn,
                              normal_hint=(0, 1, 0), samples=12, sides=6)
                if j == 1 and suffix == "C":
                    # inner glowing trim edge
                    edge = [V(c.x, c.y - 0.009 * H, c.z) for c in full]
                    _cloth_ribbon(b, "CapeTatterTrim", edge, [0.016 * H, 0.020 * H, 0.018 * H, 0.014 * H, 0.004 * H],
                                  0.016 * H, z_trim, wfn, normal_hint=(0, 1, 0), samples=12, sides=6)


def build_tail(b):
    extras = b.spec.get("extras", [])
    if "tail" not in extras:
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    pts = L["extras"].get("tail")
    if not pts:
        return
    z_tail = _z(b, lk, "tail_body", _z(b, lk, "skin", _z(b, lk, "pants", "skin")))
    z_tuft = _z(b, lk, "tail_tuft", _z(b, lk, "hair", z_tail))
    z_trim = _z(b, lk, "trim", "trim")
    bone_names = ["Tail1", "Tail2", "Tail3", "Tail4"]
    wfn = path_chain_weights(pts, bone_names)
    root_scale = 0.050 * H if "scale" not in lk else 0.05 * H
    radii = [0.055 * H, 0.047 * H, 0.037 * H, 0.026 * H, 0.014 * H]
    b.add("Tail", tube(pts, radii, sides=9, samples=22), z_tail, weights_fn=wfn, smooth=True)
    end = pts[-1]
    d = (pts[-1] - pts[-2]).normalized()
    style = lk.get("tail_style", "tuft")
    if style == "tuft":
        for i in range(7):
            a = (i / 7.0) * TAU
            off = Vector((math.cos(a), math.sin(a), 0.0)) * (0.022 * H)
            ctrl = [end - d * 0.02 * H, end + d * (0.07 * H) + off * 0.6, end + d * (0.16 * H) + off * 1.3 - V(0, 0, 0.01 * H)]
            b.add(f"TailTuft{i}", tube(ctrl, [0.026 * H, 0.032 * H, 0.003], sides=6, samples=7, ref=(0, 1, 0)),
                  z_tuft, bone="Tail4", smooth=True)
    elif style == "blade":
        for i in range(3):
            a = (i - 1) * 0.55
            dv = (d + Vector((math.sin(a) * 0.6, 0.0, 0.22))).normalized()
            b.add(f"TailBlade{i}", spike_geom(end - d * 0.02 * H, dv, 0.12 * H, 0.032 * H, curve=(0, 0, 0.025 * H), sides=8, segments=4),
                  _z(b, lk, "claw", z_trim), bone="Tail4", smooth=True)
        b.add("TailArmorBand", ellipsoid(pts[-2] + d * 0.10 * H, (0.038 * H, 0.038 * H, 0.045 * H), sides=9, rings=5, exp=2.0),
              z_trim, bone="Tail4", smooth=True)
    else:
        b.add("TailSpade", ellipsoid(end + d * 0.035 * H, (0.040 * H, 0.060 * H, 0.032 * H), sides=8, rings=5, exp=1.7),
              z_trim, bone="Tail4", smooth=True)


def build_wings(b):
    extras = b.spec.get("extras", [])
    if "wing" not in extras:
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    wings = L["extras"].get("wings", {})
    feather = _z(b, lk, "feather", _z(b, lk, "skin", "feather"))
    sheen = _z(b, lk, "feather_sheen", feather)
    trim = _z(b, lk, "trim", "trim")
    ar = L["arm_r"]
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        pts = wings.get(side)
        if not pts:
            continue
        # leading-edge feathered wing arm, three lofted sections on Wing1/2/3
        radius_scale = [1.20, 0.95, 0.66, 0.26]
        for k in range(3):
            a, bb = pts[k], pts[k + 1]
            ctrl = [a, a.lerp(bb, 0.5), bb]
            rr = [ar * radius_scale[k] * 0.95, ar * (radius_scale[k] + radius_scale[k + 1]) * 0.5, ar * radius_scale[k + 1]]
            b.add(f"WingArm.{side}{k}", tube(ctrl, rr, sides=10, samples=7), feather, bone=f"Wing{k + 1}.{side}", smooth=True)
            # joint covert bulb
            b.add(f"WingJoint.{side}{k}", ellipsoid(a, (ar * radius_scale[k] * 1.02, ar * radius_scale[k] * 1.0, ar * radius_scale[k] * 1.02),
                                                    sides=9, rings=5), sheen if k % 2 == 0 else feather, bone=f"Wing{k + 1}.{side}", smooth=True)
        # long primary and secondary feathers hanging/fanning from each wing section
        for k in range(3):
            seg_a, seg_b = pts[k], pts[k + 1]
            seg = seg_b - seg_a
            for j in range(4):
                t = 0.16 + 0.25 * j
                root = seg_a + seg * t
                phase = k * 4 + j
                len_f = (0.145 + 0.050 * k + 0.018 * j + 0.012 * math.sin(phase * 1.7)) * H
                d = Vector((sgn * (0.10 + 0.10 * k + 0.028 * j), 0.30 + 0.030 * j, -1.0)).normalized()
                ctrl = [
                    root,
                    root + d * len_f * 0.45 + V(sgn * 0.018 * H, 0.016 * H, 0.0),
                    root + d * len_f * 0.82 + V(sgn * 0.040 * H, 0.035 * H, 0.01 * H),
                    root + d * len_f + V(sgn * 0.060 * H, 0.052 * H, 0.024 * H),
                ]
                hws = [0.016 * H, 0.038 * H, 0.034 * H, 0.004 * H]
                g = flat_ribbon(ctrl, hws, 0.015 * H, normal_hint=(0, 1, 0), sides=6, samples=9)
                zz = feather if (phase % 2 == 0) else sheen
                b.add(f"WingFeather.{side}{phase:02d}", g, zz, bone=f"Wing{k + 1}.{side}", smooth=True)
                # rachis shaft accent
                shaft = [root + (c - root) * 0.95 for c in ctrl]
                b.add(f"WingFeatherShaft.{side}{phase:02d}", tube(shaft, [0.010 * H, 0.008 * H, 0.006 * H, 0.002 * H], sides=5, samples=8, ref=(0, 1, 0)),
                      _z(b, lk, "feather_shaft", sheen), bone=f"Wing{k + 1}.{side}", smooth=True)
        # shoulder covert tufts
        for j in range(3):
            root = pts[0] + (pts[1] - pts[0]) * (0.20 + 0.25 * j) + V(0.0, 0.02 * H, 0.0)
            d = Vector((sgn * (0.38 + 0.1 * j), 0.45, -0.80)).normalized()
            lf = (0.11 + 0.02 * j) * H
            g = flat_ribbon([root, root + d * lf * 0.5, root + d * lf + V(sgn * 0.02 * H, 0.02 * H, 0.01 * H)],
                            [0.022 * H, 0.036 * H, 0.004 * H], 0.018 * H, normal_hint=(0, 1, 0), sides=6, samples=7)
            b.add(f"WingCovert.{side}{j}", g, sheen, bone=f"Wing1.{side}", smooth=True)
        # gold wing shoulder ring
        b.add(f"WingCollar.{side}", torus(pts[0], ar * 0.82, ar * 0.17, 16, 6, "X"), trim, bone=f"Wing1.{side}", smooth=True)


def build_fan(b):
    extras = b.spec.get("extras", [])
    if "fan" not in extras:
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    feathers = L["extras"].get("fan", [])
    z_feather = _z(b, lk, "feather", _z(b, lk, "skin", "trim"))
    z_alt = _z(b, lk, "feather_alt", z_feather)
    z_trim = _z(b, lk, "trim", "trim")
    z_eye = _z(b, lk, "peacock_eye", z_trim)
    z_gold = _z(b, lk, "feather_gold", z_trim)
    for f in feathers:
        root, mid, tip = f["root"], f["mid"], f["tip"]
        name = f["name"]
        d = (tip - root).normalized()
        ctrl = [root, root.lerp(tip, 0.30), root.lerp(tip, 0.58) + V(0, 0.012 * H, 0), root.lerp(tip, 0.84) + V(0, 0.022 * H, 0), tip]
        widths = [0.014 * H, 0.028 * H, 0.045 * H, 0.050 * H, 0.006 * H]
        g = flat_ribbon(ctrl, widths, 0.015 * H, normal_hint=(0, 1, 0), sides=6, samples=11)
        # alternate zone per feather group for layered color
        zz = z_feather if f["index"] % 2 == 0 else z_alt
        b.add(f"TailFeather.{name}", g, zz, bone=name, smooth=True)
        # golden central rachis
        b.add(f"TailFeatherRachis.{name}", tube([root, root.lerp(tip, 0.4), root.lerp(tip, 0.8), tip],
                                                [0.012 * H, 0.010 * H, 0.007 * H, 0.002 * H], sides=6, samples=12, ref=(0, 1, 0)),
              z_gold, bone=name, smooth=True)
        # large eye-spot near the tip, facing camera/front
        spot_t = 0.74
        spot_c = root.lerp(tip, spot_t) + V(0.0, -0.012 * H, 0.0)
        outer_c = root.lerp(tip, spot_t - 0.045)
        outer = ellipsoid(outer_c + V(0, -0.010 * H, 0), (0.052 * H, 0.014 * H, 0.076 * H), sides=10, rings=6)
        outer = rotate_geom(outer, outer_c, (0.0, -math.degrees(f["angle"]), 0.0))
        b.add(f"TailEyeOuter.{name}", outer, z_gold, bone=name, smooth=True)
        spot = ellipsoid(spot_c, (0.043 * H, 0.016 * H, 0.063 * H), sides=10, rings=6)
        spot = rotate_geom(spot, spot_c, (0.0, -math.degrees(f["angle"]), 0.0))
        b.add(f"TailEye.{name}", spot, z_eye, bone=name, smooth=True)
        # side barbs / feather wisps
        for sgn2, k in ((1, 0), (-1, 1)):
            side_ctrl = [root.lerp(tip, 0.46), root.lerp(tip, 0.62) + V(sgn2 * 0.047 * H, 0.006 * H, 0.0),
                         root.lerp(tip, 0.76) + V(sgn2 * 0.062 * H, 0.012 * H, 0.010 * H)]
            sg = flat_ribbon(side_ctrl, [0.020 * H, 0.030 * H, 0.004 * H], 0.012 * H, normal_hint=(0, 1, 0), sides=5, samples=6)
            b.add(f"TailBarb.{name}{k}", sg, z_alt if k == 0 else z_gold, bone=name, smooth=True)


def build_serpents(b):
    extras = b.spec.get("extras", [])
    if "serpent" not in extras:
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    serpents = L["extras"].get("serpents", {})
    z_body = _z(b, lk, "serpent_body", _z(b, lk, "armor", "trim"))
    z_glow = _z(b, lk, "serpent_glow", _z(b, lk, "emblem", "glow"))
    z_tooth = _z(b, lk, "tooth", _z(b, lk, "trim", "trim"))
    for key, pts in serpents.items():
        names = [f"Serpent{key}{i}" for i in range(1, 6)]
        wfn = path_chain_weights(pts, names)
        radii = [0.055 * H, 0.052 * H, 0.047 * H, 0.040 * H, 0.032 * H, 0.026 * H]
        b.add(f"SerpentBody.{key}", tube(pts, radii, sides=10, samples=22, ref=(0, 1, 0)), z_body,
              weights_fn=wfn, smooth=True)
        # neck hood flare fins along the upper serpent
        d_end = (pts[-1] - pts[-2]).normalized()
        for k, t in enumerate((0.38, 0.52, 0.66, 0.80)):
            p = catmull_rom(pts, 13)[int(round(t * 12))]
            tang = (catmull_rom(pts, 13)[min(12, int(round(t * 12)) + 1)] - catmull_rom(pts, 13)[max(0, int(round(t * 12)) - 1)]).normalized()
            side_v = Vector((1.0 if key == "A" else -1.0, 0.0, 0.0))
            for sgn2 in (-1.0, 1.0):
                base = p + side_v * 0.0 + Vector((0, 0, 0.0)) + side_v * sgn2 * 0.018 * H
                spike_dir = (side_v * sgn2 * 0.85 + Vector((0.0, 0.45, 0.35)) + tang * 0.15).normalized()
                b.add(f"SerpentFin.{key}{k}{'a' if sgn2 < 0 else 'b'}",
                      spike_geom(base, spike_dir, 0.058 * H, 0.018 * H, curve=(0.0, 0.012 * H, 0.015 * H), sides=7, segments=3),
                      z_glow if k % 2 else z_body, weights_fn=wfn, smooth=True)
        # dorsal glowing spines
        for k, t in enumerate((0.22, 0.36, 0.50, 0.64, 0.78, 0.90)):
            idx = int(round(t * 12))
            p = catmull_rom(pts, 13)[idx]
            tang = (catmull_rom(pts, 13)[min(12, idx + 1)] - catmull_rom(pts, 13)[max(0, idx - 1)]).normalized()
            up = Vector((0.0, 0.0, 1.0))
            up = (up - tang * tang.dot(up)).normalized()
            b.add(f"SerpentSpine.{key}{k}", spike_geom(p + up * 0.018 * H, (up * 0.85 + tang * 0.35).normalized(), 0.06 * H, 0.018 * H,
                                                      curve=(tang * 0.02 * H), sides=7, segments=3),
                  z_glow, weights_fn=wfn, smooth=True)
        # head at the end of the chain
        head_c = pts[-1] + d_end * (0.035 * H)
        last_bone = names[-1]
        # eye glows and jaws
        side_v = Vector((-d_end.y, d_end.x, 0.0))
        if side_v.length < 1e-4:
            side_v = Vector((1.0, 0.0, 0.0))
        side_v.normalize()
        # bulbous serpent head, oriented along d_end via ellipsoid around head center
        head_g = ellipsoid(head_c, (0.050 * H, 0.072 * H, 0.042 * H), sides=11, rings=6, exp=1.8)
        # rotate local Y to d_end in XY plane
        yaw = math.atan2(d_end.x, -d_end.y)
        head_g = rotate_geom(head_g, head_c, (0.0, 0.0, -math.degrees(yaw)))
        b.add(f"SerpentHead.{key}", head_g, z_body, bone=last_bone, smooth=True)
        snout_c = head_c + d_end * (0.068 * H)
        snout_g = ellipsoid(snout_c, (0.038 * H, 0.060 * H, 0.030 * H), sides=10, rings=5, exp=1.9)
        snout_g = rotate_geom(snout_g, snout_c, (0.0, 0.0, -math.degrees(yaw)))
        b.add(f"SerpentSnout.{key}", snout_g, z_body, bone=last_bone, smooth=True)
        for sgn2, nm in ((1.0, "a"), (-1.0, "b")):
            ec = head_c + d_end * (0.028 * H) + side_v * sgn2 * 0.036 * H + V(0, 0, 0.022 * H)
            b.add(f"SerpentEye.{key}{nm}", ellipsoid(ec, (0.017 * H, 0.020 * H, 0.016 * H), sides=8, rings=4),
                  z_glow, bone=last_bone, smooth=True)
            fang_root = snout_c + d_end * (0.030 * H) + side_v * sgn2 * 0.022 * H - V(0, 0, 0.014 * H)
            b.add(f"SerpentFang.{key}{nm}", spike_geom(fang_root, d_end * 0.20 + V(0, 0, -1.0), 0.045 * H, 0.011 * H, sides=6, segments=2),
                  z_tooth, bone=last_bone, smooth=True)
        # flared hood plate behind head
        hood_c = head_c - d_end * (0.015 * H) + V(0, 0, 0.020 * H)
        hg = flat_ribbon([hood_c - d_end * 0.055 * H, hood_c, hood_c + d_end * 0.040 * H],
                         [0.040 * H, 0.075 * H, 0.030 * H], 0.014 * H, normal_hint=(0, 0, 1), sides=6, samples=6)
        b.add(f"SerpentHood.{key}", hg, z_glow, bone=last_bone, smooth=True)


def build_arm2(b):
    extras = b.spec.get("extras", [])
    if "arm2" not in extras:
        return
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    arms = L["extras"].get("arm2", {})
    z_upper = _z(b, lk, "arm2", _z(b, lk, "upper_arm", _z(b, lk, "skin", "skin")))
    z_fore = _z(b, lk, "arm2_fore", z_upper)
    z_claw = _z(b, lk, "claw", _z(b, lk, "horn", "trim"))
    z_trim = _z(b, lk, "trim", "trim")
    z_glow = _z(b, lk, "emblem", _z(b, lk, "glow", "trim"))
    ar = L["arm_r"] * 0.82
    for side, pts in arms.items():
        p0, p1, p2, p3 = pts
        names = (f"Arm2_Upper.{side}", f"Arm2_Fore.{side}", f"Arm2_Hand.{side}")
        b.add(f"Arm2Shoulder.{side}", ellipsoid(p0, (ar * 1.45, ar * 1.5, ar * 1.45), sides=10, rings=6), z_upper, bone=names[0], smooth=True)
        b.add(f"Arm2Upper.{side}", tube([p0, p0.lerp(p1, 0.45), p1], [ar * 1.25, ar * 1.15, ar * 0.86], sides=9, samples=7),
              z_upper, bone=names[0], smooth=True)
        # harness band on upper arm
        c = p0.lerp(p1, 0.62)
        tang = (p1 - p0).normalized()
        b.add(f"Arm2Band.{side}", tube([c - tang * ar * 0.18, c + tang * ar * 0.18], [ar * 1.12, ar * 1.10], sides=9, samples=3),
              z_trim, bone=names[0], smooth=True)
        b.add(f"Arm2Node.{side}", ellipsoid(c + _dir_perp(tang, (0.0, -1.0, 0.0)) * ar * 0.95, (ar * 0.25, ar * 0.20, ar * 0.25),
                                            sides=8, rings=4), z_glow, bone=names[0], smooth=True)
        b.add(f"Arm2Elbow.{side}", ellipsoid(p1, (ar * 0.86, ar * 0.88, ar * 0.86), sides=9, rings=5, exp=2.2), z_trim, bone=names[1], smooth=True)
        b.add(f"Arm2Fore.{side}", tube([p1, p1.lerp(p2, 0.5), p2], [ar * 0.92, ar * 0.86, ar * 0.68], sides=9, samples=7),
              z_fore, bone=names[1], smooth=True)
        b.add(f"Arm2Hand.{side}", ellipsoid(p2.lerp(p3, 0.45), (ar * 0.80, ar * 0.86, ar * 0.70), sides=9, rings=5), z_fore, bone=names[2], smooth=True)
        for k in range(4):
            offv = Vector(((k - 1.5) * ar * 0.32, 0.0, 0.05 * ar * (1 - abs(k - 1.5))))
            root = p2.lerp(p3, 0.70) + offv
            d = (p3 - p2).normalized() + offv.normalized() * 0.35
            b.add(f"Arm2Claw.{side}{k}", spike_geom(root, d, ar * 1.55, ar * 0.20, curve=(Vector((0, -0.20 * ar * 1.55, -0.22 * ar))), sides=7, segments=4),
                  z_claw, bone=names[2], smooth=True)


# ---------------------------------------------------------------------------
# Style-specific torso overlays (identity details)
# ---------------------------------------------------------------------------

def _front_ribbon(b, name, pts, widths, thickness, zone, wfn, samples=10, sides=6, normal_hint=(0, -1, 0)):
    controls = [V(p[0], p[1], p[2]) for p in pts]
    _cloth_ribbon(b, name, controls, widths, thickness, zone, wfn, normal_hint=normal_hint, samples=samples, sides=sides)


def _plate_stack(b, prefix, center, width, height, outline, zone_outer, zone_inner, wfn,
                 thick=0.034, bevel=0.008, rot=(0.0, 0.0, 0.0), inner_scale=0.80):
    H = b.L["H"]
    c = V(center[0], center[1], center[2])
    b.add(prefix + "Frame", plate(c, width, height, thick * H, outline=outline, plane="XZ", rot=rot,
                                  front_scale=0.88), zone_outer, weights_fn=wfn, smooth=False,
          mods=[("BEVEL", bevel * H, 2)])
    c2 = c + V(0.0, -thick * H * 0.36, 0.0)
    b.add(prefix + "Core", plate(c2, width * inner_scale, height * inner_scale, thick * H * 0.75, outline=outline, plane="XZ",
                                 rot=rot, front_scale=0.84), zone_inner, weights_fn=wfn, smooth=False,
          mods=[("BEVEL", bevel * H * 0.8, 2)])


def build_style_torso(b):
    L, lk, H, style = b.L, b.spec["look"], b.L["H"], b.spec.get("style", "hero")
    wt = torso_weights(L)
    pz, sz, cz, top = L["pelvis_z"], L["spine_z"], L["chest_z"], L["chest_top_z"]
    cw, cd = L["chest_w"], L["chest_d"]
    ww, wd = L["waist_w"], L["waist_d"]
    hw, hd = L["hip_body_w"], L["hip_d"]
    trim = _z(b, lk, "trim", "trim")
    armor = _z(b, lk, "armor", "armor")
    glow = _z(b, lk, "emblem", _z(b, lk, "glow", "glow"))
    skin = _z(b, lk, "upper", "skin")

    if style == "raj_tunic":
        navy = _z(b, lk, "tunic_alt", _z(b, lk, "skirt_alt", "trim"))
        # front placket ribbon
        pts = [
            (0.0, -cd * 0.92, top - 0.028 * H),
            (0.0, -cd * 0.99, cz + 0.052 * H),
            (0.0, -cd * 1.01, cz - 0.010 * H),
            (0.0, -wd * 1.02, sz + 0.040 * H),
            (0.0, -wd * 0.99, sz + 0.012 * H),
        ]
        _front_ribbon(b, "TunicPlacket", pts, [0.034 * H, 0.044 * H, 0.042 * H, 0.036 * H, 0.030 * H],
                      0.016 * H, navy, wt, samples=11)
        for sx, nm in ((1, "L"), (-1, "R")):
            edge = [(p[0] + sx * 0.038 * H, p[1] - 0.010 * H, p[2]) for p in pts]
            _front_ribbon(b, f"TunicPlacketTrim.{nm}", edge,
                          [0.010 * H, 0.013 * H, 0.012 * H, 0.010 * H, 0.008 * H], 0.012 * H, trim, wt, samples=11, sides=5)
        # lapel / chest panels (navy with saffron/gold trim)
        for sx, nm in ((1, "L"), (-1, "R")):
            c = (sx * cw * 0.52, -cd * 0.96, cz + 0.070 * H)
            out = shield_outline(cw * 0.56, 0.115 * H, 0.25)
            _plate_stack(b, f"TunicLapel.{nm}", c, cw * 0.56, 0.115 * H, out, trim, navy, wt,
                         thick=0.020, bevel=0.006, rot=(0.0, -sx * 12.0, sx * 8.0), inner_scale=0.82)
        # diagonal satchel strap with gold hardware
        spts = [
            (cw * 0.60, -cd * 0.78, top - 0.060 * H),
            (cw * 0.34, -cd * 0.99, cz + 0.040 * H),
            (0.02 * H, -cd * 1.01, cz - 0.010 * H),
            (-cw * 0.42, -wd * 1.03, sz + 0.070 * H),
            (-cw * 0.62, -wd * 0.88, sz + 0.040 * H),
        ]
        _front_ribbon(b, "SatchelStrap", spts, [0.030 * H, 0.032 * H, 0.032 * H, 0.030 * H, 0.026 * H],
                      0.020 * H, _z(b, lk, "belt", "belt"), wt, samples=11)
        for k, t in enumerate((0.22, 0.45, 0.68)):
            idx = int(t * (len(spts) - 1))
            f = t * (len(spts) - 1) - idx
            p = V(*spts[idx]).lerp(V(*spts[idx + 1]), f)
            b.add(f"SatchelStrapStud{k}", plate(p + V(0, -0.015 * H, 0), 0.030 * H, 0.030 * H, 0.014 * H,
                                                outline=rect_outline(0.030 * H, 0.030 * H, 0.007 * H), plane="XZ",
                                                rot=(0, 0, 0.785)), trim, weights_fn=wt, smooth=False)
        # chest emblem brooch
        bc = V(cw * 0.34, -cd * 1.03, cz + 0.095 * H)
        b.add("TunicBrooch", torus(bc, 0.026 * H, 0.009 * H, 14, 6, "Y"), trim, weights_fn=wt, smooth=True)
        b.add("TunicBroochGem", ellipsoid(bc + V(0, -0.004 * H, 0), (0.020 * H, 0.016 * H, 0.020 * H), sides=8, rings=4),
              glow, weights_fn=wt, smooth=True)

    elif style == "avasta_suit":
        gold = _z(b, lk, "trim", "trim")
        suit = _z(b, lk, "armor", "armor")
        for sx, nm in ((1, "L"), (-1, "R")):
            c = (sx * cw * 0.46, -cd * 0.95, cz + 0.050 * H)
            out = shield_outline(cw * 0.88, 0.125 * H, 0.20)
            _plate_stack(b, f"CelestialPec.{nm}", c, cw * 0.88, 0.125 * H, out, gold, suit, wt,
                         thick=0.038, bevel=0.009, rot=(0.0, -sx * 9.0, 0.0), inner_scale=0.83)
            # glowing energy vent chevrons on the chest plates
            for k in range(2):
                vc = V(sx * cw * 0.50, -cd * 0.95 - 0.036 * H, cz + 0.080 * H - 0.030 * H * k)
                b.add(f"CelestialPecVent.{nm}{k}", plate(vc, cw * 0.44, 0.020 * H, 0.016 * H,
                                                         outline=rect_outline(cw * 0.44, 0.020 * H, 0.008 * H), plane="XZ",
                                                         rot=(0.0, -sx * 9.0, sx * 9.0)), glow, weights_fn=wt, smooth=False)
        # sternum core
        core_c = V(0.0, -cd * 1.035, cz + 0.065 * H)
        b.add("CelestialCoreRing", torus(core_c + V(0, 0.012 * H, 0), cw * 0.22, 0.018 * H, 20, 7, "Y"), gold, weights_fn=wt, smooth=True)
        b.add("CelestialCore", ellipsoid(core_c, (cw * 0.20, 0.026 * H, cw * 0.20), sides=10, rings=5, exp=1.7), glow, weights_fn=wt, smooth=True)
        for k in range(3):
            ang = math.pi * (0.2 + 0.3 * k)
        # abdominal segmented armor
        for row in range(3):
            zf = sz + 0.045 * H + row * 0.045 * H
            base_rx = lerp(ww * 1.03, cw * 0.88, row / 2.0)
            base_ry = lerp(wd * 1.01, cd * 0.93, row / 2.0)
            for sx, nm in ((1, "L"), (-1, "R")):
                c = (sx * base_rx * 0.46, -base_ry * 1.02, zf)
                out = rect_outline(base_rx * 0.86, 0.040 * H, 0.012 * H)
                b.add(f"CelestialAb.{row}.{nm}", plate(c, base_rx * 0.86, 0.040 * H, 0.026 * H, outline=out, plane="XZ"),
                      gold, weights_fn=wt, smooth=False, mods=[("BEVEL", 0.006 * H, 2)])
                b.add(f"CelestialAbCore.{row}.{nm}", plate(V(c[0], c[1] - 0.016 * H, c[2]), base_rx * 0.68, 0.026 * H, 0.020 * H,
                                                          outline=rect_outline(base_rx * 0.68, 0.026 * H, 0.008 * H), plane="XZ"),
                      suit, weights_fn=wt, smooth=False)
                if row != 1:
                    b.add(f"CelestialAbVent.{row}.{nm}", plate(V(c[0] + sx * base_rx * 0.10, c[1] - 0.026 * H, c[2]),
                                                               base_rx * 0.20, 0.012 * H, 0.014 * H, plane="XZ"),
                          glow, weights_fn=wt, smooth=False)
        # centre line vent
        _front_ribbon(b, "CelestialSternumLine", [(0, -wd * 1.02, sz + 0.03 * H), (0, -cd * 0.98, cz - 0.02 * H), (0, -cd * 1.0, cz + 0.01 * H)],
                      [0.014 * H, 0.018 * H, 0.012 * H], 0.014 * H, glow, wt, samples=8, sides=5)
        # back spine armor and vents
        bp = V(0.0, cd * 1.02, cz + 0.035 * H)
        b.add("CelestialBackPlate", plate(bp, cw * 0.72, 0.17 * H, 0.034 * H, outline=shield_outline(cw * 0.72, 0.17 * H, 0.22),
                                          plane="XZ"), suit, weights_fn=wt, smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
        for k in range(3):
            b.add(f"CelestialBackVent{k}", plate(V(0.0, bp.y + 0.022 * H, bp.z + 0.045 * H - 0.042 * H * k),
                                                 cw * 0.46, 0.020 * H, 0.018 * H,
                                                 outline=rect_outline(cw * 0.46, 0.020 * H, 0.008 * H), plane="XZ"),
                  glow, weights_fn=wt, smooth=False)
        # celestial aura fins rising behind the shoulders
        aura = _z(b, lk, "aura_emblem", glow)
        for sx, nm in ((1, "L"), (-1, "R")):
            base = V(sx * L["shoulder_w"] * 0.72, cd * 0.92, top - 0.015 * H)
            ctrl = [base, base + V(sx * 0.075 * H, 0.035 * H, 0.105 * H), base + V(sx * 0.155 * H, 0.060 * H, 0.225 * H)]
            g = flat_ribbon(ctrl, [0.028 * H, 0.044 * H, 0.006 * H], 0.016 * H, normal_hint=(0, 1, 0), sides=6, samples=8)
            b.add(f"CelestialAuraFin.{nm}", g, aura, weights_fn=lambda co: {"Chest": 0.7, "Neck": 0.3}, smooth=True)
            base2 = V(sx * L["shoulder_w"] * 0.55, cd * 0.98, top - 0.035 * H)
            ctrl2 = [base2, base2 + V(sx * 0.050 * H, 0.045 * H, 0.070 * H), base2 + V(sx * 0.105 * H, 0.080 * H, 0.150 * H)]
            g2 = flat_ribbon(ctrl2, [0.020 * H, 0.030 * H, 0.004 * H], 0.014 * H, normal_hint=(0, 1, 0), sides=6, samples=7)
            b.add(f"CelestialAuraFinInner.{nm}", g2, glow, weights_fn=lambda co: {"Chest": 0.7, "Neck": 0.3}, smooth=True)

    elif style == "bull_tribal":
        fur = _z(b, lk, "upper", "skin")
        # massive pectoral and abdominal muscle masses
        for sx, nm in ((1, "L"), (-1, "R")):
            b.add(f"BullPec.{nm}", ellipsoid(V(sx * cw * 0.47, -cd * 0.78, cz + 0.052 * H),
                                            (cw * 0.56, cd * 0.42, 0.080 * H), sides=11, rings=6), fur, weights_fn=wt, smooth=True)
            for row in range(2):
                b.add(f"BullAbs.{nm}{row}", ellipsoid(V(sx * ww * 0.42, -wd * 0.94, sz + 0.085 * H + row * 0.060 * H),
                                                     (ww * 0.44, wd * 0.28, 0.040 * H), sides=9, rings=5), fur, weights_fn=wt, smooth=True)
        # heavy shoulder/neck fur mantle
        b.add("BullMantle", loft_z([
            {"z": top - 0.070 * H, "rx": L["shoulder_w"] * 1.02, "ry": cd * 1.05, "cy": 0.01 * H, "exp": 2.2},
            {"z": top - 0.025 * H, "rx": L["shoulder_w"] * 0.94, "ry": cd * 0.98, "cy": 0.012 * H, "exp": 2.1},
            {"z": top + 0.018 * H, "rx": L["neck_r"] * 2.15, "ry": cd * 0.76, "cy": 0.016 * H},
        ], sides=14), _z(b, lk, "mane", _z(b, lk, "hair", fur)), weights_fn=lambda co: {"Chest": 0.8, "Neck": 0.2}, smooth=True)
        # crossed leather chest harness
        belt = _z(b, lk, "belt", "trim")
        for sx, nm in ((1, "L"), (-1, "R")):
            pts = [
                (sx * cw * 0.78, -cd * 0.58, top - 0.055 * H),
                (sx * cw * 0.36, -cd * 0.98, cz + 0.050 * H),
                (-sx * cw * 0.10, -cd * 1.04, cz - 0.015 * H),
                (-sx * cw * 0.50, -wd * 1.03, sz + 0.060 * H),
                (-sx * cw * 0.82, -wd * 0.70, sz + 0.035 * H),
            ]
            _front_ribbon(b, f"BullHarness.{nm}", pts, [0.042 * H, 0.045 * H, 0.045 * H, 0.042 * H, 0.036 * H],
                          0.026 * H, belt, wt, samples=11)
        # gold harness ring and rune stone at the crossing
        cross_c = V(0.0, -cd * 1.055, cz + 0.002 * H)
        b.add("BullHarnessRing", torus(cross_c, cw * 0.24, 0.030 * H, 20, 8, "Y"), _z(b, lk, "trim", "trim"), weights_fn=wt, smooth=True)
        b.add("BullHarnessRune", ellipsoid(cross_c + V(0, 0.004 * H, 0), (cw * 0.22, 0.024 * H, cw * 0.25), sides=10, rings=5, exp=1.5),
              _z(b, lk, "rune_glow", glow), weights_fn=wt, smooth=True)
        # glowing rage runes across chest and abs
        rune = _z(b, lk, "rune_glow", glow)
        for k, (x, z, ang) in enumerate(((-0.42, 0.10, 28), (-0.16, 0.035, 12), (0.24, 0.085, -20), (0.50, 0.02, -32))):
            c = V(x * cw, -cd * 1.035 if z > 0.06 else -wd * 1.04, cz + z * H)
            b.add(f"BullChestRune{k}", unit_plate(c, cw * 0.16, 0.055 * H, 0.016 * H,
                                             outline=[(0.0, -0.5), (0.45, -0.1), (0.25, 0.5), (-0.32, 0.25), (-0.42, -0.25)], plane="XZ",
                                             rot=(0.0, 0.0, math.radians(ang))), rune, weights_fn=wt, smooth=False)
        # heavy bronze torc around the neck
        b.add("BullTorc", torus(V(0.0, 0.012 * H, top + 0.006 * H), L["neck_r"] * 2.25, 0.036 * H, 22, 8, "Z"),
              _z(b, lk, "trim", "trim"), weights_fn=lambda co: {"Chest": 0.6, "Neck": 0.4}, smooth=True)
        # back spine studs
        for k in range(3):
            b.add(f"BullSpineStud{k}", spike_geom(V(0.0, cd * 1.0, cz + 0.09 * H - 0.085 * H * k), (0.0, 0.85, 0.52),
                                                  0.085 * H, 0.032 * H, sides=8, segments=3),
                  _z(b, lk, "horn", trim), weights_fn=wt, smooth=True)

    elif style == "bhasma_magma":
        rock = _z(b, lk, "obsidian", armor)
        magma = _z(b, lk, "magma_glow", glow)
        # molten core vents glowing between obsidian plates
        _front_ribbon(b, "CoreSternum", [(0.0, -cd * 1.02, cz + 0.105 * H), (0.0, -cd * 1.045, cz + 0.030 * H),
                                         (0.0, -wd * 1.04, sz + 0.065 * H), (0.0, -wd * 0.98, sz + 0.030 * H)],
                      [0.025 * H, 0.038 * H, 0.030 * H, 0.018 * H], 0.022 * H, magma, wt, samples=10)
        for k, row_z in enumerate((0.045, -0.010)):
            z = cz + row_z * H
            for sx, nm in ((1, "L"), (-1, "R")):
                # rib cracks glow
                ctrl = [V(sx * cw * 0.20, -cd * 1.035, z + 0.025 * H), V(sx * cw * 0.58, -cd * 0.98, z + 0.010 * H),
                        V(sx * cw * 0.88, -cd * 0.75, z - 0.025 * H)]
                b.add(f"RibCrack.{k}.{nm}", tube(ctrl, [0.016 * H, 0.020 * H, 0.008 * H], sides=6, samples=8, ref=(0, 1, 0)),
                      magma, weights_fn=wt, smooth=True)
        # asymmetric obsidian chest slabs
        slabs = [
            ("ChestA", (cw * 0.44, -cd * 1.00, cz + 0.060 * H), cw * 0.86, 0.13 * H, [(-0.5, -0.35), (-0.3, 0.42), (0.2, 0.5), (0.5, 0.12), (0.36, -0.46), (-0.1, -0.5)], (0.0, -8.0, 0.0)),
            ("ChestB", (-cw * 0.42, -cd * 1.00, cz + 0.075 * H), cw * 0.80, 0.125 * H, [(-0.5, 0.15), (-0.15, 0.5), (0.46, 0.30), (0.4, -0.40), (-0.22, -0.5)], (0.0, 9.0, 0.0)),
            ("AbA", (cw * 0.18, -wd * 1.045, sz + 0.080 * H), cw * 0.46, 0.085 * H, [(-0.4, -0.5), (0.44, -0.32), (0.5, 0.34), (-0.12, 0.5), (-0.5, 0.12)], (0.0, 3.0, 8.0)),
            ("AbB", (-cw * 0.22, -wd * 1.045, sz + 0.050 * H), cw * 0.50, 0.085 * H, [(-0.5, -0.25), (-0.2, 0.46), (0.44, 0.42), (0.5, -0.16), (0.05, -0.5)], (0.0, -4.0, -9.0)),
        ]
        for nm, c, w, hgt, outline, rot in slabs:
            b.add(f"MagmaChestPlate{nm}", unit_plate(c, w, hgt, 0.038 * H, outline=outline, plane="XZ", rot=rot, front_scale=0.84),
                  rock, weights_fn=wt, smooth=True, mods=[("BEVEL", 0.010 * H, 2)])
        # shoulder-to-chest obsidian clavicle shards
        for sx, nm in ((1, "L"), (-1, "R")):
            c = (sx * cw * 0.68, -cd * 0.72, top - 0.040 * H)
            b.add(f"MagmaClavicle.{nm}", unit_plate(c, cw * 0.60, 0.055 * H, 0.036 * H,
                                               outline=[(-0.5, -0.2), (-0.2, 0.42), (0.45, 0.5), (0.5, -0.06), (0.1, -0.46)], plane="XZ",
                                               rot=(0.0, -sx * 20.0, -sx * 14.0)), rock, weights_fn=wt, smooth=True,
                  mods=[("BEVEL", 0.010 * H, 2)])
        # back spine obsidian ridge
        for k in range(4):
            base = V((k - 1.5) * cw * 0.18, cd * 1.04, cz + 0.10 * H - 0.075 * H * k)
            b.add(f"MagmaBackShard{k}", spike_geom(base, ((k - 1.5) * 0.18, 0.80, 0.55), 0.115 * H, 0.040 * H,
                                                   curve=(0.0, 0.025 * H, 0.02 * H), sides=7, segments=3),
                  rock, weights_fn=wt, smooth=False)
        # glowing molten cracks across the back
        _front_ribbon(b, "BackCrack", [(0.0, cd * 1.03, top - 0.05 * H), (cw * 0.12, cd * 1.045, cz + 0.04 * H),
                                       (-cw * 0.10, cd * 1.035, sz + 0.07 * H)],
                      [0.018 * H, 0.030 * H, 0.020 * H], 0.018 * H, magma, wt, samples=9, normal_hint=(0, 1, 0))

    elif style == "crow_warrior":
        fth = _z(b, lk, "feather", skin)
        sheen = _z(b, lk, "feather_sheen", fth)
        leather = _z(b, lk, "belt", trim)
        trimz = _z(b, lk, "trim", trim)
        # sculpted feathered pectorals and abs
        for sx, nm in ((1, "L"), (-1, "R")):
            b.add(f"CrowPec.{nm}", ellipsoid(V(sx * cw * 0.46, -cd * 0.80, cz + 0.050 * H),
                                            (cw * 0.54, cd * 0.40, 0.080 * H), sides=11, rings=6), fth, weights_fn=wt, smooth=True)
            for row in range(2):
                b.add(f"CrowAbs.{nm}{row}", ellipsoid(V(sx * ww * 0.42, -wd * 0.94, sz + 0.082 * H + row * 0.056 * H),
                                                      (ww * 0.42, wd * 0.28, 0.040 * H), sides=9, rings=5), sheen, weights_fn=wt, smooth=True)
        # leather X harness with gold boss
        for sx, nm in ((1, "L"), (-1, "R")):
            pts = [
                (sx * cw * 0.75, -cd * 0.60, top - 0.05 * H),
                (sx * cw * 0.34, -cd * 0.99, cz + 0.05 * H),
                (-sx * cw * 0.12, -cd * 1.03, cz - 0.01 * H),
                (-sx * cw * 0.52, -wd * 1.02, sz + 0.055 * H),
            ]
            _front_ribbon(b, f"CrowHarness.{nm}", pts, [0.036 * H, 0.040 * H, 0.039 * H, 0.034 * H], 0.024 * H, leather, wt, samples=11)
        bc = V(0.0, -cd * 1.055, cz + 0.004 * H)
        b.add("CrowHarnessBoss", torus(bc, cw * 0.22, 0.028 * H, 18, 7, "Y"), trimz, weights_fn=wt, smooth=True)
        b.add("CrowHarnessGem", ellipsoid(bc, (cw * 0.16, 0.024 * H, cw * 0.16), sides=9, rings=5, exp=1.6), glow, weights_fn=wt, smooth=True)
        # heavy gold chain necklace
        for k in range(9):
            a = -math.pi * 0.12 + (k / 8.0) * math.pi * 1.24
            x = math.cos(a) * L["neck_r"] * 1.85
            y = -math.sin(a) * cd * 0.62 - 0.010 * H
            z = top - 0.048 * H - 0.032 * H * math.sin(a)
            b.add(f"CrowChain{k}", ellipsoid(V(x, y, z), (0.018 * H, 0.018 * H, 0.024 * H), sides=7, rings=4), trimz, weights_fn=wt, smooth=True)
        b.add("CrowChainPendant", plate(V(0.0, -cd * 0.95, top - 0.105 * H), 0.055 * H, 0.065 * H, 0.022 * H,
                                        outline=shield_outline(0.055 * H, 0.065 * H), plane="XZ"), trimz, weights_fn=wt, smooth=False,
              mods=[("BEVEL", 0.006 * H, 2)])
        # layered feather mantle across shoulders and upper chest
        for sx, nm in ((1, "L"), (-1, "R")):
            for k in range(4):
                x = sx * (0.20 + 0.22 * k) * cw
                y = -cd * (0.94 - 0.08 * k) + 0.02 * H * k
                z = top - 0.035 * H - 0.015 * H * k
                ctrl = [V(x, y, z), V(x * 1.12, y - 0.02 * H, z - 0.055 * H), V(x * 1.20 + sx * 0.015 * H, y - 0.015 * H, z - 0.115 * H)]
                g = flat_ribbon(ctrl, [0.028 * H, 0.042 * H, 0.005 * H], 0.018 * H, normal_hint=(0, -1, 0), sides=6, samples=7)
                b.add(f"CrowMantle.{nm}{k}", g, sheen if k % 2 else fth, weights_fn=wt, smooth=True)
        # back feather crest
        for k in range(5):
            base = V((k - 2) * cw * 0.28, cd * 0.95, top - 0.030 * H)
            ctrl = [base, base + V((k - 2) * 0.02 * H, 0.045 * H, -0.055 * H), base + V((k - 2) * 0.035 * H, 0.075 * H, -0.130 * H)]
            g = flat_ribbon(ctrl, [0.030 * H, 0.048 * H, 0.006 * H], 0.018 * H, normal_hint=(0, 1, 0), sides=6, samples=7)
            b.add(f"CrowBackFeather{k}", g, sheen, weights_fn=wt, smooth=True)

    elif style == "peacock_plumage":
        ft = _z(b, lk, "feather", skin)
        fe = _z(b, lk, "feather_emerald", ft)
        fg = _z(b, lk, "feather_gold", trim)
        trimz = trim
        # ornate chest plumage panels with gold filigree frames
        for sx, nm in ((1, "L"), (-1, "R")):
            c = (sx * cw * 0.44, -cd * 0.96, cz + 0.055 * H)
            out = shield_outline(cw * 0.82, 0.12 * H, 0.22)
            _plate_stack(b, f"PlumePec.{nm}", c, cw * 0.82, 0.12 * H, out, fg, ft, wt,
                         thick=0.034, bevel=0.008, rot=(0.0, -sx * 10.0, 0.0), inner_scale=0.78)
            # feather layering on top of pecs
            for k in range(3):
                cc = V(sx * cw * (0.34 + 0.16 * k), -cd * 0.985 - 0.018 * H, cz + 0.070 * H - 0.028 * H * k)
                ctrl = [cc + V(0, 0, 0.030 * H), cc, cc + V(sx * 0.012 * H, 0.004 * H, -0.050 * H)]
                g = flat_ribbon(ctrl, [0.018 * H, 0.036 * H, 0.004 * H], 0.014 * H, normal_hint=(0, -1, 0), sides=6, samples=6)
                b.add(f"PlumePecFeather.{nm}{k}", g, fe if k % 2 else fg, weights_fn=wt, smooth=True)
            # eye spot on the chest
            ec = V(sx * cw * 0.44, -cd * 0.96 - 0.040 * H, cz + 0.060 * H)
            eye = ellipsoid(ec, (0.030 * H, 0.014 * H, 0.042 * H), sides=9, rings=5)
            eye = rotate_geom(eye, ec, (0.0, -sx * 10.0, 0.0))
            b.add(f"PlumePecEye.{nm}", eye, _z(b, lk, "peacock_eye", fg), weights_fn=wt, smooth=True)
        # layered feather point abdominal armor (gold and turquoise chevrons)
        for row in range(3):
            zbase = sz + 0.085 * H + row * 0.046 * H
            rxf = lerp(ww * 1.0, cw * 0.84, row / 2.0)
            ryf = lerp(wd * 1.0, cd * 0.92, row / 2.0)
            for sx, nm in ((1, "L"), (-1, "R")):
                c = (sx * rxf * 0.34, -ryf * 1.02, zbase)
                out = [(-0.44, 0.4), (0.0, 0.5), (0.44, 0.4), (0.34, -0.14), (0.0, -0.5), (-0.34, -0.14)]
                b.add(f"PlumeAb.{row}.{nm}", unit_plate(c, rxf * 0.62, 0.050 * H, 0.024 * H, outline=out, plane="XZ",
                                                  rot=(0.0, 0.0, sx * 10.0)), fg if row == 1 else fe, weights_fn=wt, smooth=True,
                      mods=[("BEVEL", 0.006 * H, 2)])
                b.add(f"PlumeAbTrim.{row}.{nm}", ellipsoid(V(c[0], c[1] - 0.018 * H, c[2] - 0.010 * H),
                                                          (rxf * 0.15, 0.012 * H, 0.024 * H), sides=7, rings=4), trimz, weights_fn=wt, smooth=True)
        # chest centre peacock brooch
        bc = V(0.0, -cd * 1.03, cz + 0.075 * H)
        b.add("PlumeBroochRing", torus(bc + V(0, 0.015 * H, 0), cw * 0.26, 0.024 * H, 20, 7, "Y"), fg, weights_fn=wt, smooth=True)
        brooch = ellipsoid(bc, (cw * 0.23, 0.026 * H, cw * 0.28), sides=10, rings=6)
        b.add("PlumeBrooch", brooch, _z(b, lk, "peacock_eye", fg), weights_fn=wt, smooth=True)
        # fanned feather collar rising from the shoulders behind the neck
        for i in range(9):
            ang = math.radians(-64 + i * 16)
            base = V(math.sin(ang) * L["shoulder_w"] * 0.88, cd * 0.62, top - 0.020 * H)
            Lf = (0.26 - 0.06 * abs(i - 4) / 4.0) * H
            d = V(math.sin(ang) * 0.86, 0.48, 0.82 - 0.25 * abs(math.sin(ang))).normalized()
            ctrl = [base, base + d * Lf * 0.5 + V(0, 0, 0.02 * H), base + d * Lf + V(0, 0.02 * H, -0.05 * H)]
            g = flat_ribbon(ctrl, [0.024 * H, 0.050 * H, 0.005 * H], 0.018 * H, normal_hint=(0, 1, 0), sides=6, samples=8)
            b.add(f"PlumeCollar{i}", g, fg if i in (1, 4, 7) else (fe if i % 2 else ft),
                  weights_fn=lambda co: {"Chest": 0.7, "Neck": 0.3}, smooth=True)
            if i in (2, 4, 6):
                ec = base + d * Lf * 0.78 + V(0, -0.010 * H, 0.02 * H)
                spot = ellipsoid(ec, (0.030 * H, 0.014 * H, 0.042 * H), sides=8, rings=5)
                spot = rotate_geom(spot, ec, (0.0, -math.degrees(ang), 0.0))
                b.add(f"PlumeCollarEye{i}", spot, _z(b, lk, "peacock_eye", fg),
                      weights_fn=lambda co: {"Chest": 0.7, "Neck": 0.3}, smooth=True)
        # gold collar/necklace
        b.add("PlumeCollarBand", torus(V(0.0, 0.0, top + 0.006 * H), L["neck_r"] * 1.75, 0.024 * H, 20, 7, "Z"), fg,
              weights_fn=lambda co: {"Chest": 0.5, "Neck": 0.5}, smooth=True)

    elif style == "demon_armor":
        royal = lk.get("royal", "scout")
        rav = _z(b, lk, "armor", "armor")
        trimz = trim
        crimson = _z(b, lk, "emblem", glow)
        if royal == "scout":
            # lean jagged breastplate over the torso with a single chest rune
            out = shield_outline(cw * 1.42, 0.20 * H, 0.25)
            _plate_stack(b, "ScoutBreastplate", (0.0, -cd * 0.98, cz + 0.050 * H), cw * 1.42, 0.20 * H, out, trimz, rav, wt,
                         thick=0.036, bevel=0.008, inner_scale=0.82)
            for sx, nm in ((1, "L"), (-1, "R")):
                out2 = shield_outline(cw * 0.62, 0.115 * H, 0.18)
                b.add(f"ScoutChestPlate.{nm}", plate((sx * cw * 0.62, -cd * 0.82, cz + 0.030 * H), cw * 0.62, 0.115 * H, 0.030 * H,
                                                     outline=out2, plane="XZ", rot=(0.0, -sx * 16.0, sx * 6.0)), rav, weights_fn=wt,
                      smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
            b.add("ScoutChestRune", unit_plate(V(0.0, -cd * 1.035, cz + 0.052 * H), cw * 0.34, 0.085 * H, 0.024 * H,
                                          outline=[(0.0, -0.5), (0.44, -0.05), (0.24, 0.5), (-0.30, 0.3), (-0.44, -0.2)], plane="XZ"),
                  crimson, weights_fn=wt, smooth=False)
            for row in range(2):
                b.add(f"ScoutAbBand{row}", plate((0.0, -wd * 1.02, sz + 0.075 * H + row * 0.055 * H), ww * 1.86, 0.047 * H, 0.028 * H,
                                                 outline=rect_outline(ww * 1.86, 0.047 * H, ww * 0.22), plane="XZ"), rav, weights_fn=wt,
                      smooth=True, mods=[("BEVEL", 0.006 * H, 2)])
            for k in range(3):
                b.add(f"ScoutBackSpike{k}", spike_geom(V(0.0, cd * 1.0, cz + 0.08 * H - 0.075 * H * k), (0.0, 0.8, 0.56), 0.085 * H, 0.030 * H,
                                                       sides=7, segments=3), trimz, weights_fn=wt, smooth=True)
        else:
            big_scale = 1.12 if royal == "emperor" else 1.0
            # central heroic breastplate with layered core
            out = shield_outline(cw * 1.72 * big_scale, 0.235 * H * big_scale, 0.22)
            _plate_stack(b, "RoyalBreastplate", (0.0, -cd * 0.99, cz + 0.050 * H), cw * 1.72 * big_scale, 0.235 * H * big_scale,
                         out, trimz, rav, wt, thick=0.044, bevel=0.010, inner_scale=0.84)
            # pectoral wings
            for sx, nm in ((1, "L"), (-1, "R")):
                out2 = shield_outline(cw * 0.72, 0.135 * H, 0.20)
                _plate_stack(b, f"RoyalPec.{nm}", (sx * cw * 0.72, -cd * 0.86, cz + 0.070 * H), cw * 0.72, 0.135 * H, out2,
                             trimz, rav, wt, thick=0.036, bevel=0.008, rot=(0.0, -sx * 18.0, sx * 7.0), inner_scale=0.80)
                # rib plates
                for k in range(3):
                    b.add(f"RoyalRib.{nm}{k}", plate((sx * cw * 0.82, -cd * 0.70 + 0.018 * H * k, cz - 0.020 * H - 0.058 * H * k),
                                                      cw * 0.56, 0.046 * H, 0.030 * H, outline=shield_outline(cw * 0.56, 0.046 * H, 0.15),
                                                      plane="XZ", rot=(0.0, -sx * 22.0, sx * 8.0)), rav, weights_fn=wt, smooth=True,
                          mods=[("BEVEL", 0.006 * H, 2)])
            # abdominal lames
            for row in range(3):
                zf = sz + 0.058 * H + row * 0.048 * H
                rxf = lerp(ww * 1.02, cw * 0.90, row / 2.0)
                ryf = lerp(wd * 1.02, cd * 0.94, row / 2.0)
                out3 = rect_outline(rxf * 1.66, 0.043 * H, rxf * 0.24)
                b.add(f"RoyalAbLame{row}", plate((0.0, -ryf * 1.015, zf), rxf * 1.66, 0.043 * H, 0.032 * H, outline=out3, plane="XZ"),
                      rav, weights_fn=wt, smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
                b.add(f"RoyalAbTrim{row}", plate((0.0, -ryf * 1.015 - 0.016 * H, zf), rxf * 1.02, 0.016 * H, 0.026 * H,
                                                 outline=rect_outline(rxf * 1.02, 0.016 * H, rxf * 0.08), plane="XZ"), trimz, weights_fn=wt,
                      smooth=False)
            # central sigil / molten core
            sig_c = V(0.0, -cd * 1.045, cz + 0.060 * H)
            b.add("RoyalSigilRing", torus(sig_c + V(0, 0.012 * H, 0), cw * 0.27, 0.028 * H, 22, 8, "Y"), trimz, weights_fn=wt, smooth=True)
            b.add("RoyalSigil", unit_plate(sig_c, cw * 0.40, 0.105 * H, 0.028 * H,
                                      outline=[(0.0, -0.5), (0.48, -0.12), (0.30, 0.42), (0.0, 0.5), (-0.30, 0.42), (-0.48, -0.12)], plane="XZ"),
                  crimson, weights_fn=wt, smooth=False, mods=[("BEVEL", 0.006 * H, 2)])
            # heavy gorget collar
            b.add("RoyalGorget", torus(V(0.0, 0.005 * H, top + 0.008 * H), L["neck_r"] * 2.15, 0.045 * H, 24, 8, "Z"), trimz,
                  weights_fn=lambda co: {"Chest": 0.65, "Neck": 0.35}, smooth=True)
            b.add("RoyalGorgetPlate", plate(V(0.0, -cd * 0.84, top - 0.026 * H), cw * 0.74, 0.070 * H, 0.036 * H,
                                            outline=shield_outline(cw * 0.74, 0.070 * H, 0.2), plane="XZ", front_scale=0.86),
                  rav, weights_fn=lambda co: {"Chest": 0.65, "Neck": 0.35}, smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
            # back plate + jagged spine blades
            b.add("RoyalBackPlate", plate(V(0.0, cd * 1.03, cz + 0.045 * H), cw * 1.12, 0.19 * H, 0.040 * H,
                                          outline=shield_outline(cw * 1.12, 0.19 * H, 0.2), plane="XZ"), rav, weights_fn=wt, smooth=False,
                  mods=[("BEVEL", 0.010 * H, 2)])
            for k in range(4):
                base = V((k - 1.5) * cw * 0.22, cd * 1.02, cz + 0.12 * H - 0.070 * H * k)
                b.add(f"RoyalBackBlade{k}", spike_geom(base, ((k - 1.5) * 0.22, 0.78, 0.58), (0.13 - 0.015 * abs(k - 1.5) * 2) * H, 0.044 * H,
                                                       curve=(0.0, 0.030 * H, 0.02 * H), sides=8, segments=3),
                      _z(b, lk, "spike", _z(b, lk, "horn", trimz)), weights_fn=wt, smooth=True)
            if royal == "emperor":
                lava = _z(b, lk, "lava_gold", crimson)
                # molten cracks running across the breastplate and abs
                _front_ribbon(b, "EmperorChestCrackL", [(cw * 0.30, -cd * 1.01, cz + 0.115 * H), (cw * 0.50, -cd * 1.005, cz + 0.060 * H),
                                                         (cw * 0.70, -cd * 0.95, cz + 0.010 * H), (cw * 0.86, -cd * 0.82, cz - 0.040 * H)],
                              [0.010 * H, 0.014 * H, 0.012 * H, 0.006 * H], 0.036 * H, lava, wt, samples=10)
                _front_ribbon(b, "EmperorChestCrackR", [(-cw * 0.32, -cd * 1.01, cz + 0.100 * H), (-cw * 0.52, -cd * 1.005, cz + 0.045 * H),
                                                         (-cw * 0.68, -cd * 0.95, cz - 0.010 * H), (-cw * 0.84, -cd * 0.82, cz - 0.055 * H)],
                              [0.010 * H, 0.013 * H, 0.011 * H, 0.006 * H], 0.036 * H, lava, wt, samples=10)
                for row in range(3):
                    zf = sz + 0.058 * H + row * 0.048 * H
                    b.add(f"EmperorAbGlow{row}", plate(V(cw * (0.18 if row % 2 else -0.16), -wd * 1.03 - 0.010 * H, zf),
                                                       cw * 0.20, 0.018 * H, 0.024 * H, plane="XZ"), lava, weights_fn=wt, smooth=False)
                # high ornate shoulder-to-chest gold chains
                for sx, nm in ((1, "L"), (-1, "R")):
                    pts = [(sx * cw * 0.98, -cd * 0.50, top - 0.045 * H), (sx * cw * 0.62, -cd * 0.90, cz + 0.090 * H),
                           (sx * cw * 0.20, -cd * 1.02, cz + 0.085 * H)]
                    _front_ribbon(b, f"EmperorChain.{nm}", pts, [0.020 * H, 0.024 * H, 0.018 * H], 0.022 * H, trimz, wt, samples=9, sides=6)

    elif style == "lich_robed":
        robe = _z(b, lk, "upper", "robe")
        robe_alt = _z(b, lk, "robe_alt", _z(b, lk, "skirt_alt", trim))
        bone_gold = _z(b, lk, "crown", _z(b, lk, "trim", trim))
        violet = _z(b, lk, "emblem", glow)
        # layered cowl / shoulder mantle
        b.add("LichMantle", loft_z([
            {"z": top - 0.075 * H, "rx": L["shoulder_w"] * 1.05, "ry": cd * 1.06, "cy": 0.010 * H, "exp": 2.2},
            {"z": top - 0.025 * H, "rx": L["shoulder_w"] * 0.92, "ry": cd * 0.94, "cy": 0.014 * H, "exp": 2.1},
            {"z": top + 0.032 * H, "rx": L["neck_r"] * 1.78, "ry": cd * 0.74, "cy": 0.020 * H},
        ], sides=14), robe_alt if robe_alt != robe else robe, weights_fn=lambda co: {"Chest": 0.75, "Neck": 0.25}, smooth=True)
        # long central stole with rune trim
        _front_ribbon(b, "LichStole", [(0.0, -cd * 0.94, top - 0.022 * H), (0.0, -cd * 1.01, cz + 0.050 * H),
                                       (0.0, -wd * 1.05, sz + 0.060 * H), (0.0, -wd * 1.02, sz + 0.005 * H)],
                      [0.050 * H, 0.062 * H, 0.055 * H, 0.040 * H], 0.022 * H, _z(b, lk, "stole", trim), wt, samples=10)
        for sx, nm in ((1, "L"), (-1, "R")):
            _front_ribbon(b, f"LichStoleEdge.{nm}", [(sx * 0.056 * H, -cd * 0.95, top - 0.022 * H), (sx * 0.036 * H, -cd * 1.03, cz + 0.050 * H),
                                                     (sx * 0.058 * H, -wd * 1.07, sz + 0.060 * H), (sx * 0.042 * H, -wd * 1.04, sz + 0.005 * H)],
                          [0.010 * H, 0.012 * H, 0.010 * H, 0.008 * H], 0.020 * H, bone_gold, wt, samples=10, sides=5)
        # skeletal bone-gold rib ornaments around the torso
        for sx, nm in ((1, "L"), (-1, "R")):
            for k in range(3):
                ctrl = [V(0.0, -cd * 0.99 - 0.018 * H, cz + 0.08 * H - 0.045 * H * k),
                        V(sx * cw * 0.48, -cd * 0.90, cz + 0.065 * H - 0.045 * H * k),
                        V(sx * cw * 0.86, -cd * 0.45, cz + 0.040 * H - 0.050 * H * k),
                        V(sx * cw * 0.92, cd * 0.28, cz + 0.020 * H - 0.050 * H * k)]
                b.add(f"LichRib.{nm}{k}", tube(ctrl, [0.014 * H, 0.018 * H, 0.017 * H, 0.010 * H], sides=7, samples=10, ref=(0, 1, 0)),
                      bone_gold, weights_fn=wt, smooth=True)
        # pectoral bone-gold yoke with violet gem
        yoke_c = V(0.0, -cd * 1.03, cz + 0.105 * H)
        for sx, nm in ((1, "L"), (-1, "R")):
            ctrl = [V(sx * cw * 0.88, -cd * 0.56, top - 0.030 * H), V(sx * cw * 0.52, -cd * 0.94, cz + 0.105 * H),
                    V(sx * cw * 0.10, -cd * 1.035, cz + 0.085 * H)]
            b.add(f"LichYoke.{nm}", tube(ctrl, [0.024 * H, 0.030 * H, 0.020 * H], sides=8, samples=9, ref=(0, 1, 0)), bone_gold, weights_fn=wt, smooth=True)
        b.add("LichYokeGem", ellipsoid(yoke_c, (cw * 0.25, 0.026 * H, cw * 0.30), sides=10, rings=6, exp=1.5), violet, weights_fn=wt, smooth=True)
        b.add("LichYokeRing", torus(yoke_c + V(0, 0.012 * H, 0), cw * 0.30, 0.020 * H, 18, 7, "Y"), bone_gold, weights_fn=wt, smooth=True)
        # ragged robe chest strips
        for k in range(4):
            x = (k - 1.5) * ww * 0.42
            pts = [(x, -cd * 0.86, top - 0.075 * H), (x * 1.05, -wd * 1.02, cz), (x * 1.08, -wd * 1.03, sz + 0.040 * H)]
            _front_ribbon(b, f"LichChestTatter{k}", pts, [0.026 * H, 0.034 * H, 0.020 * H], 0.016 * H,
                          robe if k % 2 == 0 else robe_alt, wt, samples=8)
        # back tattered mantle strips
        for k in range(4):
            x = (k - 1.5) * cw * 0.36
            ctrl = [V(x, cd * 0.96, top - 0.035 * H), V(x * 1.05, cd * 1.08, cz + 0.020 * H),
                    V(x * 1.08, cd * 1.10 + 0.02 * H, sz + 0.030 * H), V(x * 1.10, cd * 1.12 + 0.04 * H, sz - 0.10 * H)]
            g = flat_ribbon(ctrl, [0.036 * H, 0.048 * H, 0.044 * H, 0.006 * H], 0.016 * H, normal_hint=(0, 1, 0), sides=6, samples=9)
            b.add(f"LichBackTatter{k}", g, robe_alt if k % 2 else robe, weights_fn=wt, smooth=True)

    elif style == "chimera_harness":
        hide = _z(b, lk, "upper", "skin")
        harness = _z(b, lk, "harness", _z(b, lk, "belt", trim))
        metal = _z(b, lk, "harness_metal", _z(b, lk, "trim", trim))
        glowz = _z(b, lk, "emblem", glow)
        fang = _z(b, lk, "claw", _z(b, lk, "horn", trim))
        # massive beast pectorals
        for sx, nm in ((1, "L"), (-1, "R")):
            b.add(f"ChimeraPec.{nm}", ellipsoid(V(sx * cw * 0.46, -cd * 0.78, cz + 0.055 * H),
                                               (cw * 0.56, cd * 0.45, 0.085 * H), sides=11, rings=6), hide, weights_fn=wt, smooth=True)
            for row in range(2):
                b.add(f"ChimeraAbs.{nm}{row}", ellipsoid(V(sx * ww * 0.42, -wd * 0.94, sz + 0.085 * H + row * 0.060 * H),
                                                         (ww * 0.46, wd * 0.30, 0.042 * H), sides=9, rings=5), hide, weights_fn=wt, smooth=True)
        # organic chitin chest plates over the upper torso
        for sx, nm in ((1, "L"), (-1, "R")):
            c = (sx * cw * 0.48, -cd * 0.94, cz + 0.070 * H)
            b.add(f"ChimeraChitin.{nm}", unit_plate(c, cw * 0.80, 0.115 * H, 0.034 * H,
                                               outline=[(-0.5, -0.15), (-0.22, 0.46), (0.36, 0.5), (0.5, 0.02), (0.22, -0.48), (-0.32, -0.42)],
                                               plane="XZ", rot=(0.0, -sx * 14.0, sx * 5.0), front_scale=0.82),
                  armor, weights_fn=wt, smooth=True, mods=[("BEVEL", 0.010 * H, 2)])
        # thick metal harness X straps and waist belt
        for sx, nm in ((1, "L"), (-1, "R")):
            pts = [(sx * cw * 0.86, -cd * 0.44, top - 0.060 * H), (sx * cw * 0.40, -cd * 0.98, cz + 0.060 * H),
                   (-sx * cw * 0.12, -cd * 1.035, cz - 0.020 * H), (-sx * cw * 0.56, -wd * 1.03, sz + 0.050 * H),
                   (-sx * cw * 0.94, -wd * 0.50, sz + 0.030 * H)]
            _front_ribbon(b, f"ChimeraStrap.{nm}", pts, [0.050 * H, 0.054 * H, 0.054 * H, 0.050 * H, 0.042 * H],
                          0.032 * H, harness, wt, samples=13)
            # cable running parallel
            ctrl = [V(sx * cw * 0.88, -cd * 0.46, top - 0.056 * H), V(sx * cw * 0.43, -cd * 1.015, cz + 0.045 * H),
                    V(-sx * cw * 0.10, -cd * 1.06, cz - 0.025 * H), V(-sx * cw * 0.54, -wd * 1.055, sz + 0.038 * H)]
            b.add(f"ChimeraCable.{nm}", tube(ctrl, [0.016 * H, 0.018 * H, 0.016 * H, 0.013 * H], sides=7, samples=12, ref=(0, 1, 0)),
                  metal, weights_fn=wt, smooth=True)
        # waist harness
        b.add("ChimeraWaistBand", loft_z([
            {"z": sz + 0.040 * H, "rx": ww * 1.08, "ry": wd * 1.12},
            {"z": sz + 0.070 * H, "rx": ww * 1.12, "ry": wd * 1.16},
            {"z": sz + 0.105 * H, "rx": ww * 1.24, "ry": wd * 1.24, "cy": -0.004 * H},
        ], sides=14), harness, weights_fn=wt, smooth=True)
        # sternum power core with ring housing and cables
        core_c = V(0.0, -cd * 1.055, cz - 0.005 * H)
        b.add("ChimeraCoreHousing", torus(core_c + V(0, 0.010 * H, 0), cw * 0.27, 0.040 * H, 22, 8, "Y"), metal, weights_fn=wt, smooth=True)
        b.add("ChimeraCore", ellipsoid(core_c, (cw * 0.21, 0.032 * H, cw * 0.23), sides=11, rings=6, exp=1.6), glowz, weights_fn=wt, smooth=True)
        b.add("ChimeraCoreRim", torus(core_c, cw * 0.31, 0.016 * H, 20, 7, "Y"), _z(b, lk, "trim", "trim"), weights_fn=wt, smooth=True)
        # glowing nodes along the harness
        for k, (x, y, z) in enumerate(((cw * 0.42, -cd * 0.99, cz + 0.070 * H), (-cw * 0.42, -cd * 0.99, cz + 0.070 * H),
                                        (cw * 0.30, -wd * 1.085, sz + 0.075 * H), (-cw * 0.30, -wd * 1.085, sz + 0.075 * H),
                                        (0.0, -wd * 1.11, sz + 0.075 * H))):
            b.add(f"ChimeraNode{k}", ellipsoid(V(x, y, z), (0.030 * H, 0.020 * H, 0.030 * H), sides=8, rings=4), glowz, weights_fn=wt, smooth=True)
        # dorsal bone/chitin spines and back harness
        b.add("ChimeraBackHarness", plate(V(0.0, cd * 1.02, cz + 0.045 * H), cw * 0.86, 0.17 * H, 0.036 * H,
                                          outline=shield_outline(cw * 0.86, 0.17 * H, 0.2), plane="XZ"), metal, weights_fn=wt, smooth=False,
              mods=[("BEVEL", 0.010 * H, 2)])
        for k in range(5):
            base = V((k - 2) * cw * 0.18, cd * 1.00, cz + 0.12 * H - 0.070 * H * k)
            b.add(f"ChimeraDorsal{k}", spike_geom(base, ((k - 2) * 0.20, 0.76, 0.60), (0.145 - 0.015 * abs(k - 2)) * H, 0.042 * H,
                                                  curve=(0.0, 0.03 * H, 0.025 * H), sides=8, segments=3), fang, weights_fn=wt, smooth=True)
        for k in range(3):
            b.add(f"ChimeraBackNode{k}", ellipsoid(V(0.0, cd * 1.08 + 0.006 * H, cz + 0.060 * H - 0.055 * H * k),
                                                   (0.030 * H, 0.018 * H, 0.032 * H), sides=8, rings=4), glowz, weights_fn=wt, smooth=True)
        # neck brace / cyber collar
        b.add("ChimeraNeckBrace", torus(V(0.0, 0.004 * H, top + 0.006 * H), L["neck_r"] * 1.95, 0.036 * H, 22, 8, "Z"), metal,
              weights_fn=lambda co: {"Chest": 0.6, "Neck": 0.4}, smooth=True)


def build_style_extras(b):
    L, lk, H, style = b.L, b.spec["look"], b.L["H"], b.spec.get("style", "hero")
    glow = _z(b, lk, "emblem", _z(b, lk, "glow", "glow"))
    trim = _z(b, lk, "trim", "trim")
    if style == "bhasma_magma":
        magma = _z(b, lk, "magma_glow", glow)
        obs = _z(b, lk, "obsidian", _z(b, lk, "armor", "armor"))
        # glowing cracks and obsidian shards across limbs
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            el, wr = L[f"elbow_{side}"], L[f"wrist_{side}"]
            for k, t in enumerate((0.36, 0.58, 0.78)):
                c = el.lerp(wr, t) + V(sgn * L["forearm_r"] * 0.72, -L["forearm_r"] * 0.82, 0.0)
                b.add(f"MagmaArmVein.{side}{k}", plate(c, L["forearm_r"] * 0.95, 0.030 * H, 0.018 * H,
                                                       outline=rect_outline(L["forearm_r"] * 0.95, 0.030 * H, 0.008 * H), plane="XZ",
                                                       rot=(0.0, 0.0, sgn * 14.0)), magma, bone=f"Forearm.{side}", smooth=False)
            kn, an = L[f"knee_{side}"], L[f"ankle_{side}"]
            c = kn.lerp(an, 0.42) + V(0.0, -L["shin_r"] * 1.16, 0.0)
            b.add(f"MagmaShinCrack.{side}", unit_plate(c, L["shin_r"] * 0.82, (an - kn).length * 0.36, 0.016 * H,
                                                  outline=[(0.0, -0.5), (0.42, -0.1), (0.22, 0.5), (-0.3, 0.25), (-0.4, -0.25)], plane="XZ"),
                  magma, bone=f"Shin.{side}", smooth=False)
            hp, kp = L[f"hip_{side}"], L[f"knee_{side}"]
            c = hp.lerp(kp, 0.50) + V(sgn * L["thigh_r"] * 0.86, -L["thigh_r"] * 0.86, 0.0)
            b.add(f"MagmaThighShard.{side}", unit_plate(c, L["thigh_r"] * 1.05, 0.060 * H, 0.028 * H,
                                                   outline=[(-0.5, -0.25), (-0.25, 0.42), (0.36, 0.5), (0.5, 0.0), (0.15, -0.48)], plane="XZ",
                                                   rot=(0.0, -sgn * 12.0, sgn * 8.0)), obs, bone=f"Thigh.{side}", smooth=True,
                  mods=[("BEVEL", 0.008 * H, 2)])
    elif style == "lich_robed":
        bone_gold = _z(b, lk, "crown", trim)
        # floating bone shards orbiting the shoulders (part of the robe silhouette)
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            sh = L[f"shoulder_{side}"]
            for k in range(3):
                base = sh + V(sgn * (L["arm_r"] * 1.9 + 0.04 * H * k), 0.02 * H * (k - 1), 0.06 * H + 0.095 * H * k)
                b.add(f"LichBoneShard.{side}{k}", spike_geom(base, (sgn * 0.45, 0.25 * (k - 1), 0.85), 0.085 * H, 0.028 * H,
                                                             curve=(sgn * 0.015 * H, 0.0, 0.0), sides=7, segments=3),
                      bone_gold, bone=f"Shoulder.{side}", smooth=True)
        # glowing violet aura crystals sewn into the stole
        for k, zz in enumerate((0.10, 0.06, 0.02)):
            b.add(f"LichStoleGem{k}", ellipsoid(V(0.0, -L["chest_d"] * 1.035 - 0.012 * H, L["chest_z"] + zz * H),
                                               (0.022 * H, 0.018 * H, 0.030 * H), sides=8, rings=4), glow,
                  weights_fn=torso_weights(L), smooth=True)
    elif style == "demon_armor" and lk.get("royal") == "emperor":
        lava = _z(b, lk, "lava_gold", glow)
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            kn, an = L[f"knee_{side}"], L[f"ankle_{side}"]
            # molten crack running down the greave
            b.add(f"EmperorGreaveCrack.{side}", unit_plate(kn.lerp(an, 0.56) + V(0.0, -L["shin_r"] * 1.20, 0.0),
                                                      L["shin_r"] * 0.46, (an - kn).length * 0.34, 0.020 * H,
                                                      outline=[(0.0, -0.5), (0.45, -0.15), (0.20, 0.5), (-0.34, 0.2), (-0.42, -0.25)], plane="XZ"),
                  lava, bone=f"Shin.{side}", smooth=False)
            el, wr = L[f"elbow_{side}"], L[f"wrist_{side}"]
            b.add(f"EmperorBracerCrack.{side}", plate(el.lerp(wr, 0.55) + V(0.0, -L["forearm_r"] * 1.28, 0.0),
                                                      L["forearm_r"] * 0.50, (wr - el).length * 0.30, 0.018 * H,
                                                      outline=rect_outline(L["forearm_r"] * 0.50, (wr - el).length * 0.30, 0.008 * H), plane="XZ"),
                  lava, bone=f"Forearm.{side}", smooth=False)
    elif style == "chimera_harness":
        # extra cyber clamp and plating on the mutated left forearm
        el, wr = L["elbow_L"], L["wrist_L"]
        c = el.lerp(wr, 0.5) + V(0.0, -L["forearm_r"] * 1.05, 0.0)
        metal = _z(b, lk, "harness_metal", trim)
        b.add("ChimeraForearmClamp", plate(c, L["forearm_r"] * 3.0, (wr - el).length * 0.58, 0.028 * H,
                                           outline=shield_outline(L["forearm_r"] * 3.0, (wr - el).length * 0.58, 0.18), plane="XZ",
                                           front_scale=0.84), metal, bone="Forearm.L", smooth=False, mods=[("BEVEL", 0.008 * H, 2)])
        b.add("ChimeraForearmNode", ellipsoid(c + V(0, -0.028 * H, 0.0), (L["forearm_r"] * 0.66, 0.022 * H, L["forearm_r"] * 0.66),
                                              sides=9, rings=5), glow, bone="Forearm.L", smooth=True)
    elif style == "avasta_suit":
        # energy vents on the outer thighs and gauntlets
        glowz = _z(b, lk, "emblem", glow)
        for side, sgn in (("L", 1.0), ("R", -1.0)):
            el, wr = L[f"elbow_{side}"], L[f"wrist_{side}"]
            c = el.lerp(wr, 0.58) + V(sgn * L["forearm_r"] * 0.78, -L["forearm_r"] * 0.82, 0.0)
            b.add(f"GauntletVent.{side}", plate(c, L["forearm_r"] * 0.62, (wr - el).length * 0.34, 0.016 * H,
                                                outline=rect_outline(L["forearm_r"] * 0.62, (wr - el).length * 0.34, 0.008 * H),
                                                plane="XZ", rot=(0.0, 0.0, sgn * 10.0)), glowz, bone=f"Forearm.{side}", smooth=False)
            hp, kn = L[f"hip_{side}"], L[f"knee_{side}"]
            c2 = hp.lerp(kn, 0.52) + V(sgn * L["thigh_r"] * 0.94, -L["thigh_r"] * 0.72, 0.0)
            b.add(f"ThighVent2.{side}", plate(c2, L["thigh_r"] * 0.64, (kn - hp).length * 0.28, 0.018 * H,
                                              outline=rect_outline(L["thigh_r"] * 0.64, (kn - hp).length * 0.28, L["thigh_r"] * 0.14),
                                              plane="XZ", rot=(0.0, 0.0, -sgn * 12.0)), glowz, bone=f"Thigh.{side}", smooth=False)


# ---------------------------------------------------------------------------
# Biped archetype orchestrator
# ---------------------------------------------------------------------------

def build_biped(b):
    lk = b.spec["look"]
    head_type = lk.get("head_type", "human")
    # Core body
    build_torso(b)
    build_belt(b)
    build_skirt(b)
    build_style_torso(b)

    # Head
    if head_type == "human":
        build_human_head(b, lk.get("human_variant", "default"))
    elif head_type == "bull":
        build_bull_head(b)
    elif head_type == "magma":
        build_magma_head(b)
    elif head_type == "crow":
        build_crow_head(b)
    elif head_type == "peacock":
        build_peacock_head(b)
    elif head_type == "demon":
        build_demon_head(b, lk.get("demon_variant", "scout"))
    elif head_type == "lich":
        build_lich_head(b)
    elif head_type == "chimera":
        build_chimera_head(b)
    else:
        build_human_head(b, "default")

    # Limbs
    for side in ("L", "R"):
        build_arm(b, side)
        build_leg(b, side)

    # Appendages, wardrobe & weapon
    build_capes(b)
    build_tail(b)
    build_wings(b)
    build_fan(b)
    build_serpents(b)
    build_arm2(b)
    build_weapon(b)
    build_style_extras(b)


# ---------------------------------------------------------------------------
# Spider archetype (Makad Singh)
# ---------------------------------------------------------------------------

def build_spider(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    s = L["scale"]
    chitin = _z(b, lk, "chitin", "armor")
    plate_z = _z(b, lk, "armor", chitin)
    glow = _z(b, lk, "emblem", "glow")
    neon = _z(b, lk, "neon", glow)
    joint = _z(b, lk, "joint", chitin)
    eye = _z(b, lk, "eye", glow)
    mand = _z(b, lk, "mandible", plate_z)
    belly = _z(b, lk, "belly", chitin)
    claw = _z(b, lk, "claw", _z(b, lk, "horn", plate_z))

    body_c = L["body_center"]
    # cephalothorax core
    b.add("Cephalothorax", ellipsoid(body_c, (0.43 * s, 0.55 * s, 0.32 * s), sides=14, rings=7, exp=2.25),
          chitin, bone="Body", smooth=True)
    # underside belly plate
    b.add("BellyPlate", ellipsoid(body_c + V(0, 0.03 * s, -0.16 * s), (0.34 * s, 0.44 * s, 0.17 * s), sides=12, rings=5, exp=2.3),
          belly, bone="Body", smooth=True)
    # armoured dorsal carapace on cephalothorax
    b.add("ThoraxCarapace", loft_z([
        {"z": body_c.z - 0.04 * s, "rx": 0.39 * s, "ry": 0.50 * s, "cy": body_c.y - 0.01 * s, "exp": 2.2},
        {"z": body_c.z + 0.13 * s, "rx": 0.37 * s, "ry": 0.46 * s, "cy": body_c.y - 0.01 * s, "exp": 2.2},
        {"z": body_c.z + 0.25 * s, "rx": 0.27 * s, "ry": 0.35 * s, "cy": body_c.y + 0.01 * s, "exp": 2.0},
        {"z": body_c.z + 0.33 * s, "rx": 0.12 * s, "ry": 0.18 * s, "cy": body_c.y + 0.02 * s},
    ], sides=14), plate_z, bone="Body", smooth=True)
    # neon hazard stripe down the thorax
    _front_ribbon(b, "ThoraxNeonStripe", [(0.0, body_c.y - 0.34 * s, body_c.z + 0.29 * s), (0.0, body_c.y, body_c.z + 0.365 * s),
                                          (0.0, body_c.y + 0.30 * s, body_c.z + 0.30 * s)],
                  [0.035 * s, 0.045 * s, 0.028 * s], 0.035 * s, neon, rigid_weights("Body"), samples=9, sides=6, normal_hint=(0, 0, 1))
    # side neon warning slashes
    for sx, nm in ((1, "L"), (-1, "R")):
        for k in range(2):
            c = V(sx * 0.30 * s, body_c.y - 0.08 * s + 0.20 * s * k, body_c.z + 0.20 * s)
            b.add(f"ThoraxNeonMark.{nm}{k}", unit_plate(c, 0.085 * s, 0.18 * s, 0.030 * s,
                                                   outline=[(-0.5, -0.42), (0.35, -0.5), (0.5, 0.35), (-0.2, 0.5)], plane="XZ",
                                                   rot=(0.0, 0.0, sx * 28.0)), neon, bone="Body", smooth=False)

    # head and eight eyes
    hc = L["head_center"]
    b.add("SpiderHead", ellipsoid(hc, (0.30 * s, 0.25 * s, 0.235 * s), sides=13, rings=6, exp=2.2),
          chitin, bone="Head", smooth=True)
    b.add("HeadPlate", loft_z([
        {"z": hc.z + 0.03 * s, "rx": 0.25 * s, "ry": 0.20 * s, "cx": 0.0, "cy": hc.y - 0.01 * s, "exp": 2.2},
        {"z": hc.z + 0.12 * s, "rx": 0.23 * s, "ry": 0.17 * s, "cx": 0.0, "cy": hc.y, "exp": 2.0},
        {"z": hc.z + 0.20 * s, "rx": 0.12 * s, "ry": 0.10 * s, "cx": 0.0, "cy": hc.y + 0.01 * s},
    ], sides=12), plate_z, bone="Head", smooth=True)
    # 8 eyes: 2 large front, 2 upper-mid, 2 side, 2 tiny top
    eye_data = [
        (0.105, -0.212, 0.050, 0.050, 0.048, "Main"),
        (0.200, -0.140, 0.070, 0.036, 0.034, "Side"),
        (0.075, -0.190, 0.115, 0.027, 0.024, "Top"),
        (0.165, -0.150, 0.135, 0.022, 0.020, "Tiny"),
    ]
    for sx, nm in ((1, "L"), (-1, "R")):
        for k, (xf, yf, zf, ryf, rzf, _eye_tag) in enumerate(eye_data):
            c = V(sx * xf * s, hc.y + yf * s, hc.z + zf * s)
            b.add(f"SpiderEye.{nm}{k}", ellipsoid(c, (ryf * s, 0.030 * s, rzf * s), sides=9, rings=5),
                  eye, bone="Head", smooth=True)
            b.add(f"SpiderEyeRim.{nm}{k}", ellipsoid(c + V(0, 0.020 * s, 0), (ryf * 1.35 * s, 0.028 * s, rzf * 1.35 * s), sides=9, rings=4),
                  joint, bone="Head", smooth=True)
    # chelicerae and pedipalps
    for sx, side in ((1, "L"), (-1, "R")):
        pts = L[f"mandible_{side}"]
        b.add(f"Mandible.{side}", tube(pts, [0.080 * s, 0.064 * s, 0.016 * s], sides=9, samples=9, ref=(0, 0, 1)),
              mand, bone=f"Mandible.{side}", smooth=True)
        # neon fang base ring
        d = (pts[1] - pts[0]).normalized()
        b.add(f"MandibleGlow.{side}", tube([pts[0] + d * 0.03 * s, pts[0] + d * 0.085 * s], [0.090 * s, 0.086 * s], sides=9, samples=3),
              neon, bone=f"Mandible.{side}", smooth=True)
        # curved fang tip
        b.add(f"FangTip.{side}", spike_geom(pts[2] - (pts[2] - pts[1]) * 0.04 * s, (pts[2] - pts[1]).normalized() + V(-sx * 0.25, 0.0, -0.35),
                                            0.10 * s, 0.032 * s, curve=(sx * 0.04 * s, -0.03 * s, -0.03 * s), sides=8, segments=3),
              claw, bone=f"Mandible.{side}", smooth=True)
        # pedipalps
        pp = [V(sx * 0.20 * s, hc.y - 0.20 * s, hc.z - 0.05 * s), V(sx * 0.27 * s, hc.y - 0.33 * s, hc.z - 0.10 * s),
              V(sx * 0.22 * s, hc.y - 0.43 * s, hc.z - 0.14 * s)]
        b.add(f"Pedipalp.{side}", tube(pp, [0.055 * s, 0.045 * s, 0.020 * s], sides=8, samples=8), chitin, bone="Head", smooth=True)
        b.add(f"PedipalpGlow.{side}", ellipsoid(pp[1], (0.052 * s, 0.060 * s, 0.052 * s), sides=8, rings=4), neon, bone="Head", smooth=True)

    # segmented abdomen with layered radioactive carapace
    abdomen_defs = [
        ("Abdomen1", L["abdomen_1"], (0.39 * s, 0.31 * s, 0.30 * s), 0.30 * s),
        ("Abdomen2", L["abdomen_2"], (0.47 * s, 0.36 * s, 0.36 * s), 0.36 * s),
        ("Abdomen3", L["abdomen_3"], (0.34 * s, 0.29 * s, 0.29 * s), 0.27 * s),
    ]
    for idx, (bone, ac, radii, ring_r) in enumerate(abdomen_defs):
        b.add(f"{bone}Core", ellipsoid(ac, radii, sides=14, rings=7, exp=2.3), chitin, bone=bone, smooth=True)
        # overlapping top carapace shell
        b.add(f"{bone}Carapace", loft_z([
            {"z": ac.z - 0.03 * s, "rx": radii[0] * 1.06, "ry": radii[1] * 1.04, "cy": ac.y, "exp": 2.3},
            {"z": ac.z + radii[2] * 0.42, "rx": radii[0] * 1.02, "ry": radii[1] * 0.98, "cy": ac.y, "exp": 2.25},
            {"z": ac.z + radii[2] * 0.82, "rx": radii[0] * 0.76, "ry": radii[1] * 0.72, "cy": ac.y + 0.01 * s, "exp": 2.0},
            {"z": ac.z + radii[2] * 1.08, "rx": radii[0] * 0.38, "ry": radii[1] * 0.38, "cy": ac.y + 0.02 * s},
        ], sides=14), plate_z, bone=bone, smooth=True)
        # glowing radioactive girth rings
        for k, yo in enumerate((-0.16 * s, 0.17 * s)):
            rc = V(ac.x, ac.y + yo, ac.z - 0.005 * s)
            rr = ring_r * (0.94 if k == 0 else 1.00)
            b.add(f"{bone}NeonRing{k}", torus(rc, rr, 0.028 * s, 22, 7, "Y"), neon, bone=bone, smooth=True)
        # dorsal neon stripe + chevron marks
        _front_ribbon(b, f"{bone}NeonStripe", [(ac.x, ac.y - radii[1] * 0.86, ac.z + radii[2] * 0.56),
                                               (ac.x, ac.y, ac.z + radii[2] * 0.86),
                                               (ac.x, ac.y + radii[1] * 0.86, ac.z + radii[2] * 0.52)],
                      [0.040 * s, 0.060 * s, 0.034 * s], 0.028 * s, neon, rigid_weights(bone), samples=9, sides=6, normal_hint=(0, 0, 1))
        # dorsal armour ridges / studs
        for sx, nm in ((1, "L"), (-1, "R")):
            for k in range(2):
                c = V(sx * radii[0] * (0.42 + 0.10 * k), ac.y + (k - 0.5) * 0.22 * s, ac.z + radii[2] * 0.72)
                b.add(f"{bone}NeonMark.{nm}{k}", unit_plate(c, 0.10 * s, 0.075 * s, 0.028 * s,
                                                       outline=[(-0.5, 0.0), (0.0, -0.5), (0.5, 0.0), (0.0, 0.5)], plane="XZ",
                                                       rot=(0.0, sx * 26.0, 0.0)), neon, bone=bone, smooth=False)
        # side armor spikes
        for sx, nm in ((1, "L"), (-1, "R")):
            base = V(sx * radii[0] * 0.86, ac.y + 0.06 * s * (1 if idx != 1 else -1), ac.z + 0.06 * s)
            b.add(f"{bone}Spike.{nm}", spike_geom(base, (sx * 0.88, 0.20, 0.35), 0.16 * s, 0.050 * s, sides=7, segments=3),
                  claw, bone=bone, smooth=True)
    # soft joint collars between segments
    for idx, (ac, r) in enumerate(((L["abdomen_1"], 0.31 * s), (L["abdomen_2"], 0.35 * s))):
        jc = ac + V(0, 0.25 * s, 0.01 * s)
        b.add(f"AbdomenJoint{idx}", torus(jc, r * 0.86, 0.048 * s, 20, 7, "Y"), joint,
              weights={"Abdomen1" if idx == 0 else "Abdomen2": 0.6, "Abdomen2" if idx == 0 else "Abdomen3": 0.4}, smooth=True)
    # spinneret
    sp = L["abdomen_3"] + V(0.0, 0.26 * s, -0.10 * s)
    sp_tip = sp + V(0.0, 0.20 * s, -0.13 * s)
    b.add("Spinneret", tube([sp, sp.lerp(sp_tip, 0.55), sp_tip], [0.12 * s, 0.085 * s, 0.042 * s], sides=9, samples=7),
          plate_z, bone="Spinneret", smooth=True)
    b.add("SpinneretGlow", ellipsoid(sp_tip + V(0, 0.0, 0.0), (0.055 * s, 0.055 * s, 0.040 * s), sides=8, rings=4),
          neon, bone="Spinneret", smooth=True)
    for k in range(2):
        c = sp + V((k - 0.5) * 0.11 * s, 0.12 * s, -0.03 * s)
        b.add(f"SpinneretNub{k}", tube([c, c + V((k - 0.5) * 0.08 * s, 0.11 * s, -0.07 * s)], [0.042 * s, 0.020 * s], sides=7, samples=4),
              claw, bone="Spinneret", smooth=True)

    # 8 articulated legs: three segments, joints, neon hazard bands, sharp tips
    for leg in L["legs"]:
        sgn = leg["sign"]
        i = leg["index"]
        root, upper, mid, foot = leg["root"], leg["upper"], leg["mid"], leg["foot"]
        n_up, n_mid, n_low = leg["names"]
        # upper (coxa + femur)
        b.add(f"Leg{i}_Upper.{leg['side']}Mesh",
              tube([root, root.lerp(upper, 0.32), root.lerp(upper, 0.70), upper],
                   [0.135 * s, 0.120 * s, 0.100 * s, 0.092 * s], sides=10, samples=9),
              chitin, bone=n_up, smooth=True)
        # mid (patella + tibia)
        b.add(f"Leg{i}_Mid.{leg['side']}Mesh",
              tube([upper, upper.lerp(mid, 0.30), upper.lerp(mid, 0.68), mid],
                   [0.098 * s, 0.090 * s, 0.075 * s, 0.062 * s], sides=10, samples=9),
              plate_z, bone=n_mid, smooth=True)
        # lower (tarsus + tip)
        b.add(f"Leg{i}_Lower.{leg['side']}Mesh",
              tube([mid, mid.lerp(foot, 0.30), mid.lerp(foot, 0.72), foot + (foot - mid).normalized() * 0.10 * s],
                   [0.064 * s, 0.055 * s, 0.035 * s, 0.005 * s], sides=9, samples=10),
              chitin, bone=n_low, smooth=True)
        # joints
        b.add(f"Leg{i}JointTop.{leg['side']}", ellipsoid(root, (0.165 * s, 0.165 * s, 0.150 * s), sides=10, rings=5, exp=2.1),
              joint, bone=n_up, smooth=True)
        b.add(f"Leg{i}JointKnee.{leg['side']}", ellipsoid(upper, (0.125 * s, 0.135 * s, 0.125 * s), sides=10, rings=5, exp=2.0),
              plate_z, bone=n_mid, smooth=True)
        b.add(f"Leg{i}JointAnkle.{leg['side']}", ellipsoid(mid, (0.085 * s, 0.090 * s, 0.085 * s), sides=9, rings=5, exp=2.0),
              joint, bone=n_low, smooth=True)
        # knee armour spur
        kdir = (upper - root).normalized() * 0.45 + Vector((0, 0, 0.9))
        b.add(f"Leg{i}KneeSpur.{leg['side']}", spike_geom(upper + V(0, 0, 0.05 * s), kdir, 0.17 * s, 0.048 * s,
                                                          curve=(sgn * 0.02 * s, 0, 0), sides=7, segments=3),
              claw, bone=n_mid, smooth=True)
        # neon hazard bands on each segment
        for seg_name, a, bb, bone_seg, offsets, base_r in (
            ("Upper", root, upper, n_up, (0.34, 0.66), 0.124 * s),
            ("Mid", upper, mid, n_mid, (0.32, 0.68), 0.088 * s),
            ("Lower", mid, foot, n_low, (0.30, 0.62), 0.056 * s),
        ):
            dseg = (bb - a).normalized()
            for k, t in enumerate(offsets):
                c = a.lerp(bb, t)
                r_here = base_r * (1.0 - t * 0.35)
                b.add(f"Leg{i}{seg_name}Neon.{leg['side']}{k}",
                      tube([c - dseg * 0.024 * s, c + dseg * 0.024 * s], [r_here * 1.14, r_here * 1.14], sides=10, samples=3),
                      neon, bone=bone_seg, smooth=True)
        # tip claw
        tip_dir = (foot - mid).normalized() + Vector((sgn * 0.15, 0.0, -0.15))
        b.add(f"Leg{i}ClawTip.{leg['side']}", spike_geom(foot - tip_dir.normalized() * 0.02 * s, tip_dir, 0.15 * s, 0.036 * s,
                                                         curve=(sgn * 0.02 * s, 0.0, 0.0), sides=7, segments=3),
              claw, bone=n_low, smooth=True)


# ---------------------------------------------------------------------------
# Naga archetype
# ---------------------------------------------------------------------------

def build_naga(b):
    L, lk, H = b.L, b.spec["look"], b.L["H"]
    samples = L["naga_points"]
    scale = L["scale"]
    top = L["naga_top"]
    hdir = L["head_dir"]
    scale_z = _z(b, lk, "scales", "skin")
    scale_alt = _z(b, lk, "scales_alt", scale_z)
    belly = _z(b, lk, "belly", scale_alt)
    hood_z = _z(b, lk, "hood", scale_alt)
    hood_trim = _z(b, lk, "hood_trim", _z(b, lk, "trim", "trim"))
    hood_eye = _z(b, lk, "hood_eye", _z(b, lk, "emblem", "trim"))
    armor = _z(b, lk, "armor", _z(b, lk, "trim", "trim"))
    trim = _z(b, lk, "trim", "trim")
    eye = _z(b, lk, "eye", "eye")
    fang = _z(b, lk, "fang", "trim")
    tongue = _z(b, lk, "tongue", _z(b, lk, "lip", "trim"))
    glow = _z(b, lk, "emblem", _z(b, lk, "glow", "trim"))
    spine_names = [f"NagaSpine{i:02d}" for i in range(1, 17)]
    wfn = path_chain_weights(samples, spine_names)

    # radius profile along the body (tail -> thick raised neck -> head joint)
    profile = [(0.0, 0.024), (0.08, 0.048), (0.20, 0.082), (0.34, 0.122), (0.48, 0.160),
               (0.62, 0.190), (0.74, 0.208), (0.84, 0.210), (0.92, 0.185), (1.0, 0.150)]
    radii = []
    for i in range(len(samples)):
        t = i / (len(samples) - 1)
        for k in range(len(profile) - 1):
            if t <= profile[k + 1][0]:
                f = (t - profile[k][0]) / max(1e-6, profile[k + 1][0] - profile[k][0])
                radii.append(lerp(profile[k][1], profile[k + 1][1], smoothstep(clamp(f, 0, 1))) * scale)
                break
        else:
            radii.append(profile[-1][1] * scale)
    b.add("NagaBody", tube(samples, radii, sides=14, samples=len(samples), ref=(0, 1, 0)), scale_z,
          weights_fn=wfn, smooth=True)

    # helper to get outward belly direction based on body height
    def belly_dir(p):
        f = smoothstep(clamp((p.z - 0.45 * scale) / (0.45 * scale), 0.0, 1.0))
        d = Vector((0.0, -0.95 * f, -0.95 * (1.0 - f) - 0.25 * f)).normalized()
        return d

    # ventral gold belly scutes, split into ground and raised sections
    def add_belly_strip(name, idx_start, idx_end, step, ref_dir, offset_fn):
        sub = samples[idx_start:idx_end:step]
        if len(sub) < 3:
            return
        pts = []
        rr = []
        for p in sub:
            # find corresponding radius by nearest sample index
            j = min(range(len(samples)), key=lambda q: (samples[q] - p).length_squared)
            r_here = radii[j]
            pts.append(p + offset_fn(p, r_here))
            rr.append((r_here * 0.70, max(0.018 * scale, r_here * 0.16)))
        b.add(name, loft_path(pts, rr, sides=8, ref=ref_dir, cap=True, exp=2.4), belly, weights_fn=wfn, smooth=True)

    low_end = 0
    for i, p in enumerate(samples):
        if p.z > 0.43 * scale:
            low_end = i + 3
            break
    low_end = max(low_end, 10)
    add_belly_strip("NagaBellyGround", 2, min(64, low_end), 2, (0, 0, -1),
                    lambda p, r: Vector((0.0, -0.05 * scale, -r * 0.88)))
    high_start = 0
    for i, p in enumerate(samples):
        if p.z > 0.50 * scale:
            high_start = max(0, i - 2)
            break
    add_belly_strip("NagaBellyRaised", high_start, 65, 2, (0, -1, 0),
                    lambda p, r: Vector((0.0, -r * 0.86, 0.0)))
    # side scute rims / gold flanks
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        pts = []
        rr = []
        for i in range(high_start, 65, 3):
            p = samples[i]
            r_here = radii[i]
            pts.append(p + Vector((sgn * r_here * 0.90, -r_here * 0.20, 0.0)))
            rr.append((r_here * 0.16, 0.022 * scale))
        if len(pts) >= 3:
            b.add(f"NagaFlankRidge.{side}", loft_path(pts, rr, sides=7, ref=(0, -1, 0), cap=True, exp=2.0), trim, weights_fn=wfn, smooth=True)

    # dorsal gold/emerald fin spines along the body
    dense = catmull_rom(samples, 97) if len(samples) > 4 else samples
    for k, idx in enumerate(range(3, 94, 6)):
        p = dense[idx]
        tang = (dense[min(96, idx + 1)] - dense[max(0, idx - 1)]).normalized()
        j = min(range(len(samples)), key=lambda q: (samples[q] - p).length_squared)
        r_here = radii[j]
        bd = belly_dir(p)
        up = (-bd - tang * tang.dot(-bd)).normalized()
        base = p + up * (r_here * 0.90)
        length = (0.078 + 0.032 * math.sin(idx * 0.7)) * scale * (0.75 if p.z < 0.3 * scale else 1.0)
        b.add(f"NagaFin{k}", spike_geom(base, (up * 0.86 + tang * 0.42).normalized(), length, 0.036 * scale,
                                        curve=(tang.x * 0.025 * scale, tang.y * 0.025 * scale, tang.z * 0.025 * scale),
                                        sides=7, segments=3),
              trim if k % 2 else hood_trim, weights_fn=wfn, smooth=True)

    # raised neck golden bands and royal pectoral regalia
    for k, idx in enumerate((49, 53, 57)):
        p = samples[idx]
        r_here = radii[idx]
        b.add(f"NagaCollarRing{k}", torus(p, r_here * 1.06, 0.028 * scale, 22, 7, "Z"), armor, weights_fn=wfn, smooth=True)
    # segmented pectoral necklace hanging on the front of the raised neck
    pc_center = V(0.0, top.y - 0.210 * scale, top.z - 0.40 * scale)
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * 0.115 * scale, pc_center.y - 0.020 * scale, pc_center.z)
        out = shield_outline(0.22 * scale, 0.30 * scale, 0.24)
        _plate_stack(b, f"NagaPectoral.{nm}", c, 0.22 * scale, 0.30 * scale, out, trim, armor, rigid_weights("NagaSpine15"), thick=0.045, bevel=0.010,
                     rot=(0.0, 0.0, sx * 10.0), inner_scale=0.80)
    b.add("NagaPectoralGem", ellipsoid(V(0.0, pc_center.y - 0.044 * scale, pc_center.z + 0.015 * scale),
                                      (0.075 * scale, 0.050 * scale, 0.10 * scale), sides=10, rings=6, exp=1.5), glow,
          weights_fn=rigid_weights("NagaSpine15"), smooth=True)
    b.add("NagaPectoralRing", torus(V(0.0, pc_center.y - 0.028 * scale, pc_center.z + 0.015 * scale), 0.092 * scale, 0.022 * scale, 18, 7, "Y"),
          trim, weights_fn=rigid_weights("NagaSpine15"), smooth=True)

    # flared royal hood behind the neck
    hood_bottom = top.z - 0.70 * scale
    hood_top = top.z + 0.025 * scale
    hy = top.y + 0.105 * scale
    hood_secs = [
        {"z": hood_bottom, "rx": 0.085 * scale, "ry": 0.055 * scale, "cy": hy + 0.035 * scale},
        {"z": hood_bottom + 0.14 * scale, "rx": 0.26 * scale, "ry": 0.085 * scale, "cy": hy + 0.020 * scale},
        {"z": hood_bottom + 0.30 * scale, "rx": 0.45 * scale, "ry": 0.080 * scale, "cy": hy},
        {"z": hood_bottom + 0.46 * scale, "rx": 0.55 * scale, "ry": 0.072 * scale, "cy": hy - 0.008 * scale, "exp": 2.3},
        {"z": hood_bottom + 0.60 * scale, "rx": 0.47 * scale, "ry": 0.062 * scale, "cy": hy + 0.004 * scale, "exp": 2.2},
        {"z": hood_top, "rx": 0.22 * scale, "ry": 0.045 * scale, "cy": hy + 0.020 * scale},
    ]
    hood_geom = loft_z(hood_secs, sides=16)
    # Weights: edges -> Hood.L/R, centre -> NagaSpine16
    def hood_weights(co):
        ax = abs(co.x) / max(0.5 * scale, 1e-5)
        w = smoothstep(clamp((ax - 0.08) / 0.42, 0.0, 1.0)) * 0.86
        hb = "Hood.L" if co.x > 0.0 else "Hood.R"
        return {hb: w, "NagaSpine16": 1.0 - w}
    b.add("NagaHood", hood_geom, hood_z, weights_fn=hood_weights, smooth=True, mods=[("SUBSURF", 1)])
    # hood royal border along both outer edges
    for sx, nm in ((1, "L"), (-1, "R")):
        edge_pts = []
        for f in (0.05, 0.22, 0.40, 0.58, 0.74, 0.90, 1.0):
            z = hood_bottom + (hood_top - hood_bottom) * f
            # approximate hood outline radius at this height
            best = min(hood_secs, key=lambda s: abs(s["z"] - z))
            x = sx * best["rx"] * 0.96
            edge_pts.append(V(x, best["cy"] - best["ry"] * 0.55, z))
        b.add(f"NagaHoodBorder.{nm}", tube(edge_pts, [0.022 * scale, 0.032 * scale, 0.032 * scale, 0.028 * scale, 0.022 * scale, 0.015 * scale, 0.006 * scale],
                                           sides=7, samples=18, ref=(0, 1, 0)), hood_trim, weights_fn=hood_weights, smooth=True)
    # large royal eye-spot markings on the hood face (front-facing)
    for sx, nm in ((1, "L"), (-1, "R")):
        c = V(sx * 0.255 * scale, hy - 0.070 * scale, hood_bottom + 0.40 * scale)
        outer = ellipsoid(c + V(0, 0.008 * scale, 0), (0.155 * scale, 0.032 * scale, 0.225 * scale), sides=12, rings=7)
        outer = rotate_geom(outer, c, (0.0, -sx * 18.0, 0.0))
        b.add(f"NagaHoodMarkOuter.{nm}", outer, trim, weights_fn=hood_weights, smooth=True)
        inner = ellipsoid(c + V(0, -0.014 * scale, 0), (0.110 * scale, 0.036 * scale, 0.165 * scale), sides=12, rings=7)
        inner = rotate_geom(inner, c, (0.0, -sx * 18.0, 0.0))
        b.add(f"NagaHoodMarkEye.{nm}", inner, hood_eye, weights_fn=hood_weights, smooth=True)
        # gold ring framing the eye
        b.add(f"NagaHoodMarkRing.{nm}", torus(c + V(0, -0.028 * scale, 0), 0.105 * scale, 0.018 * scale, 18, 6, "Y"), hood_trim,
              weights_fn=hood_weights, smooth=True)
    # hood top crest spines
    for k in range(3):
        base = V((k - 1) * 0.13 * scale, hy + 0.02 * scale, hood_top - 0.04 * scale)
        b.add(f"NagaHoodCrest{k}", spike_geom(base, ((k - 1) * 0.25, 0.25, 0.95), 0.16 * scale, 0.040 * scale, sides=7, segments=3),
              hood_trim, weights_fn=hood_weights, smooth=True)

    # cobra head
    hc = top + hdir * (0.095 * scale)
    b.add("NagaHead", ellipsoid(hc, (0.195 * scale, 0.255 * scale, 0.115 * scale), sides=14, rings=7, exp=2.2,
                                rot=(math.radians(10.0), 0.0, 0.0)), scale_z, bone="Head", smooth=True)
    snout = top + hdir * (0.285 * scale) + V(0, 0, -0.035 * scale)
    b.add("NagaSnout", ellipsoid(snout, (0.145 * scale, 0.135 * scale, 0.078 * scale), sides=12, rings=6, exp=2.1,
                                 rot=(math.radians(12.0), 0.0, 0.0)), scale_alt, bone="Head", smooth=True)
    # dark brow ridges / plate over the eyes
    for sx, nm in ((1, "L"), (-1, "R")):
        bc = top + hdir * (0.135 * scale) + V(sx * 0.125 * scale, 0.0, 0.070 * scale)
        bg = unit_plate(bc, 0.13 * scale, 0.060 * scale, 0.18 * scale,
                   outline=[(-0.5, -0.15), (-0.2, 0.46), (0.42, 0.34), (0.5, -0.2), (0.1, -0.46)], plane="XZ",
                   rot=(math.radians(34.0), -sx * 14.0, 0.0))
        b.add(f"NagaBrow.{nm}", bg, armor, bone="Head", smooth=True, mods=[("BEVEL", 0.012 * scale, 2)])
        # glowing slit eye
        ec = top + hdir * (0.165 * scale) + V(sx * 0.150 * scale, 0.0, 0.022 * scale)
        b.add(f"NagaEye.{nm}", ellipsoid(ec, (0.045 * scale, 0.040 * scale, 0.042 * scale), sides=10, rings=5),
              eye, bone="Head", smooth=True)
        # nostril
        nc = snout + V(sx * 0.060 * scale, -0.070 * scale, 0.030 * scale)
        b.add(f"NagaNostril.{nm}", ellipsoid(nc, (0.020 * scale, 0.020 * scale, 0.014 * scale), sides=7, rings=4),
              _z(b, lk, "socket", scale_alt), bone="Head", smooth=True)
        # golden brow crown plate with gem
        gc = top + hdir * (0.085 * scale) + V(sx * 0.055 * scale, 0.0, 0.100 * scale)
        b.add(f"NagaBrowCrown.{nm}", unit_plate(gc, 0.10 * scale, 0.065 * scale, 0.075 * scale,
                                           outline=[(-0.5, -0.3), (0.0, 0.5), (0.5, -0.2), (0.2, -0.5)], plane="XZ",
                                           rot=(math.radians(28.0), -sx * 10.0, sx * 12.0)), trim, bone="Head", smooth=False,
              mods=[("BEVEL", 0.010 * scale, 2)])
    b.add("NagaCrownGem", ellipsoid(top + hdir * (0.085 * scale) + V(0.0, 0.0, 0.128 * scale),
                                    (0.040 * scale, 0.050 * scale, 0.032 * scale), sides=9, rings=5, exp=1.5),
          glow, bone="Head", smooth=True)
    # lower jaw
    jh, jt = L["jaw_head"], L["jaw_tip"]
    jaw_ctrl = [jh, jh.lerp(jt, 0.45) + V(0, 0.0, -0.020 * scale), jt]
    b.add("NagaJaw", tube(jaw_ctrl, [(0.155 * scale, 0.055 * scale), (0.125 * scale, 0.052 * scale), (0.065 * scale, 0.034 * scale)],
                           sides=10, samples=9), belly, bone="Jaw", smooth=True)
    # mouth interior dark strip
    b.add("NagaMouthLine", tube([top + hdir * (0.29 * scale) + V(0, 0, -0.020 * scale), top + hdir * (0.35 * scale) + V(0, 0, -0.035 * scale)],
                                [0.070 * scale, 0.050 * scale], sides=8, samples=4), _z(b, lk, "socket", scale_alt), bone="Head", smooth=True)
    # upper fangs
    for sx, nm in ((1, "L"), (-1, "R")):
        fr = top + hdir * (0.305 * scale) + V(sx * 0.082 * scale, 0.0, -0.040 * scale)
        b.add(f"NagaFang.{nm}", spike_geom(fr, (sx * 0.10, -0.35, -1.0), 0.175 * scale, 0.034 * scale,
                                           curve=(sx * 0.015 * scale, 0.045 * scale, -0.02 * scale), sides=8, segments=4),
              fang, bone="Head", smooth=True)
        # small lower fangs
        fr2 = jh.lerp(jt, 0.72) + V(sx * 0.058 * scale, 0.0, 0.010 * scale)
        b.add(f"NagaLowerFang.{nm}", spike_geom(fr2, (sx * 0.05, -0.25, 1.0), 0.095 * scale, 0.024 * scale, sides=7, segments=3),
              fang, bone="Jaw", smooth=True)
    # forked tongue
    troot = top + hdir * (0.34 * scale) + V(0.0, 0.0, -0.045 * scale)
    tbase = troot + V(0.0, -0.085 * scale, -0.030 * scale)
    b.add("NagaTongue", tube([troot, tbase, tbase + V(0.0, -0.075 * scale, -0.008 * scale)],
                             [0.022 * scale, 0.016 * scale, 0.012 * scale], sides=6, samples=7), tongue, bone="Jaw", smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        t2 = tbase + V(0.0, -0.070 * scale, -0.008 * scale)
        b.add(f"NagaTongueFork.{nm}", tube([t2, t2 + V(sx * 0.032 * scale, -0.055 * scale, 0.004 * scale)],
                                           [0.012 * scale, 0.003 * scale], sides=6, samples=4), tongue, bone="Jaw", smooth=True)


def build_archetype(b):
    arche = b.spec.get("archetype", "biped")
    if arche == "spider":
        build_spider(b)
    elif arche == "naga":
        build_naga(b)
    else:
        build_biped(b)




