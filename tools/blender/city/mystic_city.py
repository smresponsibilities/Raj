"""Mystic City modular kit builder.

Builds four game-ready static GLBs with a single 1024 px PBR atlas each:
  - temple_spire.glb       Golden Indian Shikhara temple + glowing mystic plaza dial
  - city_blocks.glb        3 modular sandstone/terracotta haveli, market and tower blocks
  - destructible_pillar.glb  intact ornate pillar + 8-chunk Voronoi pre-fracture debris
  - city_props.glb         arches, lanterns with emissive bulbs, market stalls, boulders

Usage:
  blender --background --factory-startup --python tools/blender/city/mystic_city.py -- --out build/raw
"""

import os
import sys
import math
import argparse
import bpy
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "tools", "blender", "lib"))

from geom_lib import (
    V, TAU, loft_z, ellipsoid, tube, flat_ribbon, prism, plate, unit_plate, rect_outline, shield_outline,
    spike_geom, torus, combine_geoms, rotate_geom, translate_geom, transform_geom, half_arch_points,
    boulder_geom,
)
from rig_lib import clear_scene
from static_builder import StaticBuilder
from fracture_lib import make_frustum, make_box, voronoi_cells, polys_bounds, polys_to_geometries


# ---------------------------------------------------------------------------
# Shared geometry helpers
# ---------------------------------------------------------------------------

def lathe(profile, sides=14, cx=0.0, cy=0.0, exp=2.0, cap=True):
    secs = []
    for item in profile:
        if len(item) == 2:
            z, r = item
            rx = ry = float(r)
        else:
            z, rx, ry = item
        secs.append({"z": float(z), "rx": float(rx), "ry": float(ry), "cx": cx, "cy": cy, "exp": exp})
    return loft_z(secs, sides=sides, cap=cap)


def box_geo(cx, cy, cz, sx, sy, sz, chamfer=0.04):
    outline = rect_outline(sx, sy, min(chamfer, sx * 0.2, sy * 0.2))
    return prism(outline, sz, center=(cx, cy, cz), plane="XY")


def circle_outline(radius, segments=32):
    return [(math.cos(TAU * i / segments) * radius, math.sin(TAU * i / segments) * radius) for i in range(segments)]


def planar_disc(center, radius, thickness, sides=40, rings=(0.16, 0.34, 0.52, 0.70, 0.86, 1.0)):
    c = Vector(center)
    zt = thickness * 0.5
    zb = -thickness * 0.5
    verts = []
    uvs = []
    faces = []

    def add_planar(z):
        base = len(verts)
        verts.append(Vector((c.x, c.y, c.z + z)))
        uvs.append((0.5, 0.5))
        ring_indices = []
        for f in rings:
            row = []
            for j in range(sides):
                a = TAU * j / sides
                x = math.cos(a) * radius * f
                y = math.sin(a) * radius * f
                row.append(len(verts))
                verts.append(Vector((c.x + x, c.y + y, c.z + z)))
                uvs.append((0.5 + x / (2.0 * radius), 0.5 + y / (2.0 * radius)))
            ring_indices.append(row)
        return base, ring_indices

    top_base, top_rings = add_planar(zt)
    for j in range(sides):
        j2 = (j + 1) % sides
        faces.append((top_base, top_rings[0][j], top_rings[0][j2]))
    for r in range(len(rings) - 1):
        a, b = top_rings[r], top_rings[r + 1]
        for j in range(sides):
            j2 = (j + 1) % sides
            faces.append((a[j], b[j], b[j2], a[j2]))
    bot_base, bot_rings = add_planar(zb)
    for j in range(sides):
        j2 = (j + 1) % sides
        faces.append((bot_base, bot_rings[0][j2], bot_rings[0][j]))
    for r in range(len(rings) - 1):
        a, b = bot_rings[r], bot_rings[r + 1]
        for j in range(sides):
            j2 = (j + 1) % sides
            faces.append((a[j], a[j2], b[j2], b[j]))
    # side wall
    outer_top = []
    outer_bot = []
    for j in range(sides + 1):
        a = TAU * j / sides
        x = math.cos(a) * radius
        y = math.sin(a) * radius
        outer_bot.append(len(verts))
        verts.append(Vector((c.x + x, c.y + y, c.z + zb)))
        uvs.append((j / sides, 0.0))
        outer_top.append(len(verts))
        verts.append(Vector((c.x + x, c.y + y, c.z + zt)))
        uvs.append((j / sides, 1.0))
    for j in range(sides):
        faces.append((outer_bot[j], outer_bot[j + 1], outer_top[j + 1], outer_top[j]))
    return verts, faces, uvs


def arch_outline_c(width, height, arch_ratio=0.45, n_arc=10):
    hw = width * 0.5
    hh = height * 0.5
    ah = min(height * arch_ratio, hw * 0.95)
    spring = -hh + (height - ah)
    pts = [(-hw, -hh), (hw, -hh), (hw, spring)]
    for i in range(1, n_arc):
        a = math.pi * i / n_arc
        pts.append((math.cos(a) * hw, spring + math.sin(a) * ah * (1.0 + 0.10 * (math.sin(a) ** 2) * math.cos(a * 2.0))))
    pts.append((-hw, spring))
    return pts


def dome_geo(cx, cy, z0, radius, zone_finial=None):
    r = radius
    prof = [
        (z0, r * 0.72), (z0 + r * 0.10, r * 0.84), (z0 + r * 0.30, r * 1.02), (z0 + r * 0.52, r * 1.01),
        (z0 + r * 0.74, r * 0.88), (z0 + r * 0.92, r * 0.66), (z0 + r * 1.05, r * 0.38),
        (z0 + r * 1.12, r * 0.12), (z0 + r * 1.14, r * 0.03),
    ]
    return lathe(prof, sides=18, cx=cx, cy=cy)


def finial_geo(cx, cy, z0, radius):
    r = radius
    prof = [
        (z0, r * 0.30), (z0 + r * 0.22, r * 0.46), (z0 + r * 0.38, r * 0.28), (z0 + r * 0.62, r * 0.42),
        (z0 + r * 0.82, r * 0.22), (z0 + r * 1.12, r * 0.08), (z0 + r * 1.55, 0.012),
    ]
    return lathe(prof, sides=12, cx=cx, cy=cy)


def mini_shikhara_geo(cx, cy, z0, base_w, height, sides=12, exp=3.0, tiers=6, rib=False):
    """Stepped curvilinear spire used for temple clusters and roof spires."""
    parts = []
    secs = []
    for i in range(tiers + 1):
        f = i / tiers
        w = base_w * (1.0 - 0.78 * (f ** 1.15)) + 0.035
        z = z0 + height * (f ** 0.92)
        secs.append({"z": z, "rx": w * 0.5, "ry": w * 0.5, "cx": cx, "cy": cy, "exp": exp})
    parts.append(loft_z(secs, sides=sides))
    # era bands
    for i in range(1, tiers):
        f = i / tiers
        w = base_w * (1.0 - 0.78 * (f ** 1.15)) + 0.07
        z = z0 + height * (f ** 0.92)
        parts.append(lathe([(z - 0.05, w * 0.5), (z, w * 0.56), (z + 0.05, w * 0.5)], sides=sides, cx=cx, cy=cy, exp=exp))
    # amalaka + finial
    zt = z0 + height
    parts.append(lathe([(zt - 0.02, base_w * 0.17), (zt + 0.08, base_w * 0.25), (zt + 0.20, base_w * 0.21), (zt + 0.28, base_w * 0.08)],
                       sides=14, cx=cx, cy=cy))
    parts.append(finial_geo(cx, cy, zt + 0.28, max(0.12, base_w * 0.12)))
    return combine_geoms(parts)


def pillar_geo(cx, cy, z0, height, radius, sides=12, flutes=0, zone_flutes=None):
    r = radius
    h = height
    prof = [
        (z0, r * 1.55), (z0 + r * 0.14, r * 1.55), (z0 + r * 0.22, r * 1.18), (z0 + r * 0.36, r * 1.04),
        (z0 + h * 0.42, r * 1.0), (z0 + h * 0.78, r * 0.94), (z0 + h - r * 0.46, r * 1.02),
        (z0 + h - r * 0.34, r * 1.22), (z0 + h - r * 0.16, r * 1.42), (z0 + h - r * 0.05, r * 1.52),
        (z0 + h, r * 1.52),
    ]
    parts = [lathe(prof, sides=sides, cx=cx, cy=cy, exp=2.0)]
    if flutes > 0:
        for k in range(flutes):
            a = TAU * k / flutes
            fx = cx + math.cos(a) * r * 0.96
            fy = cy + math.sin(a) * r * 0.96
            pts = [V(fx, fy, z0 + r * 0.45), V(fx, fy, z0 + h * 0.5), V(fx, fy, z0 + h - r * 0.48)]
            parts.append(tube(pts, [r * 0.12, r * 0.14, r * 0.12], sides=6, samples=6))
    return combine_geoms(parts)


def add_dome(b, group, name, cx, cy, z0, radius, zones_dome, zones_finial, gold):
    b.add(group, name + "_dome", dome_geo(cx, cy, z0, radius), zones_dome, smooth=True)
    b.add(group, name + "_neck", lathe([(z0 - 0.10, radius * 0.70), (z0 + 0.02, radius * 0.74), (z0 + 0.12, radius * 0.70)],
                                       sides=18, cx=cx, cy=cy), gold, smooth=True)
    b.add(group, name + "_finial", finial_geo(cx, cy, z0 + radius * 1.12, max(0.14, radius * 0.22)), zones_finial, smooth=True)


def add_chhatri(b, group, name, cx, cy, z0, radius, pillar_h, zones_stone, zones_dome, gold, pillars=4):
    """Small domed rooftop pavilion."""
    slab_h = 0.22
    b.add(group, name + "_base", box_geo(cx, cy, z0 + slab_h * 0.5, radius * 2.15, radius * 2.15, slab_h, 0.05),
          zones_stone, smooth=False, mods=[("BEVEL", 0.05, 2)])
    pr = radius * 0.16
    for k in range(pillars):
        a = TAU * k / pillars + math.pi * 0.25
        px = cx + math.cos(a) * radius * 0.68
        py = cy + math.sin(a) * radius * 0.68
        b.add(group, f"{name}_pillar{k}", pillar_geo(px, py, z0 + slab_h, pillar_h, pr), zones_stone, smooth=True)
        b.add(group, f"{name}_pcap{k}", box_geo(px, py, z0 + slab_h + pillar_h + 0.06, pr * 2.8, pr * 2.8, 0.14, 0.03),
              gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    eave_z = z0 + slab_h + pillar_h + 0.16
    b.add(group, name + "_eave", box_geo(cx, cy, eave_z, radius * 2.35, radius * 2.35, 0.18, 0.08), gold, smooth=False,
          mods=[("BEVEL", 0.05, 2)])
    add_dome(b, group, name, cx, cy, eave_z + 0.08, radius * 0.74, zones_dome, gold, gold)


def add_lantern(b, group, name, center, size=0.70, bulb_zone="emissive_warm", frame_zone="iron", gold="gold_trim",
                chain_links=0):
    c = Vector(center)
    h = size * 1.15
    r = size * 0.32
    parts_glass = []
    parts_frame = []
    parts_gold = []
    # glass bulb
    prof = [(0.0, r * 0.48), (h * 0.10, r * 0.86), (h * 0.34, r * 1.06), (h * 0.62, r * 0.98), (h * 0.86, r * 0.64), (h, r * 0.38)]
    parts_glass.append(lathe([(z, rr) for z, rr in prof], sides=14))
    # bulb core bright
    parts_glass.append(ellipsoid(V(0, 0, h * 0.48), (r * 0.36, r * 0.36, h * 0.24), sides=10, rings=5))
    # top and bottom caps
    parts_frame.append(lathe([(h * 0.96, r * 0.44), (h * 1.04, r * 0.72), (h * 1.12, r * 0.64), (h * 1.20, r * 0.24), (h * 1.26, r * 0.10)],
                             sides=12))
    parts_frame.append(lathe([(-h * 0.12, r * 0.30), (-h * 0.06, r * 0.56), (h * 0.03, r * 0.62)], sides=12))
    # cage ribs
    for k in range(6):
        a = TAU * k / 6.0
        ca, sa = math.cos(a), math.sin(a)
        pts = [
            V(ca * r * 0.58, sa * r * 0.58, -h * 0.03),
            V(ca * r * 1.05, sa * r * 1.05, h * 0.28),
            V(ca * r * 1.06, sa * r * 1.06, h * 0.64),
            V(ca * r * 0.64, sa * r * 0.64, h * 1.02),
        ]
        parts_frame.append(tube(pts, [r * 0.075, r * 0.085, r * 0.085, r * 0.075], sides=6, samples=8))
    # horizontal rings
    parts_gold.append(lathe([(h * 0.26, r * 1.11), (h * 0.29, r * 1.13), (h * 0.32, r * 1.11)], sides=14))
    parts_gold.append(lathe([(h * 0.62, r * 1.04), (h * 0.65, r * 1.06), (h * 0.68, r * 1.04)], sides=14))
    # top hanging ring / chain
    ztop = h * 1.26
    parts_gold.append(torus(V(0.0, 0.0, ztop + size * 0.12), size * 0.14, size * 0.035, 14, 6, "Y"))
    for k in range(chain_links):
        zc = ztop + size * 0.30 + k * size * 0.20
        axis = "X" if k % 2 == 0 else "Y"
        parts_gold.append(torus(V(0.0, 0.0, zc), size * 0.09, size * 0.028, 12, 5, axis))
    # hanging tassel
    parts_gold.append(spike_geom(V(0.0, 0.0, -h * 0.10), (0.0, 0.0, -1.0), size * 0.42, size * 0.07, sides=7, segments=3))
    b.add(group, name + "_glass", combine_geoms(parts_glass), bulb_zone, smooth=True, matrix=Matrix.Translation(c))
    b.add(group, name + "_frame", combine_geoms(parts_frame), frame_zone, smooth=True, matrix=Matrix.Translation(c))
    b.add(group, name + "_gold", combine_geoms(parts_gold), gold, smooth=True, matrix=Matrix.Translation(c))


def add_arch_window(b, group, name, cx, cy, cz, width, height, panel_zone, frame_zone, sill_zone, gold,
                    panel_thickness=0.08, frame_r=0.065, depth=0.0):
    """Arched window/door on a front (-Y) wall face centered at (cx, cy, cz)."""
    outline = arch_outline_c(width, height, 0.42)
    panel = prism(outline, panel_thickness, center=(cx, cy, cz), plane="XZ")
    b.add(group, name + "_panel", panel, panel_zone, smooth=False, recalc=True)
    hh = height * 0.5
    hw = width * 0.5
    ah = min(height * 0.42, hw * 0.95)
    spring = cz - hh + (height - ah)
    yf = cy - panel_thickness * 0.5 - frame_r * 0.55
    left = tube([V(cx - hw, yf, cz - hh), V(cx - hw, yf, spring)], [frame_r, frame_r], sides=7, samples=5)
    right = tube([V(cx + hw, yf, cz - hh), V(cx + hw, yf, spring)], [frame_r, frame_r], sides=7, samples=5)
    arch_pts = half_arch_points(V(cx, yf, spring), width, 0.0, segments=10, plane="XZ", rise=ah)
    arch = tube(arch_pts, [frame_r] * len(arch_pts), sides=7, samples=16, ref=(0, 1, 0))
    b.add(group, name + "_frameL", left, frame_zone, smooth=True)
    b.add(group, name + "_frameR", right, frame_zone, smooth=True)
    b.add(group, name + "_frameArch", arch, gold, smooth=True)
    # keystone gem
    b.add(group, name + "_keystone", ellipsoid(V(cx, yf - frame_r * 0.50, spring + ah), (frame_r * 1.3, frame_r * 0.9, frame_r * 1.5),
                                              sides=8, rings=4, exp=1.5), gold, smooth=True)
    # sill
    b.add(group, name + "_sill", box_geo(cx, cy - panel_thickness * 0.35, cz - hh - 0.06, width * 1.28, panel_thickness + 0.16, 0.13, 0.03),
          sill_zone, smooth=False, mods=[("BEVEL", 0.03, 1)])


def add_molding_band(b, group, name, cx, cy, cz, sx, sy, height, zone):
    b.add(group, name, box_geo(cx, cy, cz, sx, sy, height, 0.04), zone, smooth=False, mods=[("BEVEL", 0.04, 1)])


def add_awning(b, group, name, controls, half_widths, thickness, zone, poles=None, pole_zone="wood", pole_r=0.07):
    g = flat_ribbon(controls, half_widths, thickness, normal_hint=(0, 0, 1), sides=8, samples=12, exp=3.2)
    b.add(group, name, g, zone, smooth=True)
    if poles:
        for k, (p_bottom, p_top) in enumerate(poles):
            b.add(group, f"{name}_pole{k}", tube([p_bottom, p_top], [pole_r * 1.15, pole_r * 0.9], sides=8, samples=5),
                  pole_zone, smooth=True)
            b.add(group, f"{name}_poleCap{k}", ellipsoid(p_top + V(0, 0, pole_r * 0.4), (pole_r * 1.4, pole_r * 1.4, pole_r * 1.4),
                                                         sides=8, rings=4), "gold_trim", smooth=True)


# ---------------------------------------------------------------------------
# 1. Temple Spire + Mystic Plaza Dial
# ---------------------------------------------------------------------------

TEMPLE_ZONES = {
    "sandstone": {"color": "#c58d5c", "accent": "#ebc291", "pattern": "carved", "roughness": 0.72},
    "sandstone_dark": {"color": "#8a5b3e", "accent": "#ba8c65", "pattern": "masonry", "roughness": 0.78},
    "terracotta": {"color": "#a34f31", "accent": "#d07c52", "pattern": "terracotta", "roughness": 0.70},
    "gold": {"color": "#d7a537", "accent": "#fff0aa", "pattern": "ornate_metal", "roughness": 0.25, "metallic": 0.88},
    "gold_bright": {"color": "#f2c04a", "accent": "#fff7cf", "pattern": "metal", "roughness": 0.20, "metallic": 0.92},
    "marble": {"color": "#e8dcc2", "accent": "#f8f0dd", "pattern": "sandstone", "roughness": 0.55},
    "dial_glow": {"color": "#39e9ff", "accent": "#ffe28a", "pattern": "dial", "emission": "#35dfff", "roughness": 0.24, "metallic": 0.30},
    "emerald": {"color": "#0e7a5c", "accent": "#3ce0ae", "pattern": "scales", "roughness": 0.30, "metallic": 0.35},
    "shadow": {"color": "#1b1419", "accent": "#36292c", "pattern": "generic", "roughness": 0.82},
}


def _temple_tower_radius(f):
    return 0.55 + 1.75 * ((1.0 - f) ** 0.70)


def build_temple_spire(out_dir):
    clear_scene()
    b = StaticBuilder("TempleSpire", TEMPLE_ZONES, seed=4201, emission_strength=2.4, texture_prefix="CityTempleAtlas")
    g = "temple"
    sd, sdark, terra, gold, gbright, marble, dial, emerald, shadow = (
        "sandstone", "sandstone_dark", "terracotta", "gold", "gold_bright", "marble", "dial_glow", "emerald", "shadow",
    )

    # --- stepped jagati plinth ---
    tiers = [(11.4, 11.4, 0.21, 0.42, sdark), (9.9, 9.9, 0.63, 0.42, sd), (8.4, 8.4, 1.05, 0.42, sdark)]
    for i, (sx, sy, cz, sz, zone) in enumerate(tiers):
        b.add(g, f"PlinthTier{i}", box_geo(0, 0, cz, sx, sy, sz, 0.06), zone, smooth=False, mods=[("BEVEL", 0.05, 2)])
        b.add(g, f"PlinthBand{i}", box_geo(0, 0, cz + sz * 0.5 - 0.04, sx + 0.12, sy + 0.12, 0.11, 0.05), gold, smooth=False,
              mods=[("BEVEL", 0.03, 1)])
    # carved frieze band around the third tier
    b.add(g, "PlinthFrieze", box_geo(0, 0, 1.10, 8.56, 8.56, 0.16, 0.04), terra, smooth=False, mods=[("BEVEL", 0.03, 1)])
    # entrance stairs (front)
    for i, (y, cz, h) in enumerate(((-6.50, 0.20, 0.40), (-6.02, 0.45, 0.90), (-5.56, 0.75, 1.50))):
        b.add(g, f"Stair{i}", box_geo(0, y, cz, 5.0, 0.66, h, 0.04), sd, smooth=False, mods=[("BEVEL", 0.04, 2)])
        b.add(g, f"StairNosing{i}", box_geo(0, y - 0.30, cz + h * 0.5 + 0.01, 5.08, 0.12, 0.07, 0.02), gbright, smooth=False)
    # stair cheek walls with small lion-ish finials
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"StairCheek.{nm}", box_geo(sx * 2.68, -6.02, 0.66, 0.42, 1.55, 1.32, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
        b.add(g, f"StairCheekCap.{nm}", lathe([(1.32, 0.30), (1.42, 0.34), (1.50, 0.22), (1.68, 0.15), (1.86, 0.02)],
                                              sides=10, cx=sx * 2.68, cy=-6.62), gold, smooth=True)

    # --- sanctum (garbhagriha) ---
    syc = 0.35
    b.add(g, "Sanctum", box_geo(0, syc, 2.99, 4.8, 4.4, 3.46, 0.08), sd, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "SanctumBandLow", box_geo(0, syc, 1.55, 4.92, 4.52, 0.16, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "SanctumBandMid", box_geo(0, syc, 4.24, 4.92, 4.52, 0.20, 0.05), terra, smooth=False, mods=[("BEVEL", 0.04, 1)])
    b.add(g, "SanctumCornice", box_geo(0, syc, 4.56, 5.15, 4.75, 0.24, 0.08), sdark, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "SanctumCorniceGold", box_geo(0, syc, 4.70, 5.25, 4.85, 0.10, 0.06), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    # corner pilasters
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * 2.26, syc + sy * 2.06
            b.add(g, f"SanctumPilaster.{sx}.{sy}", pillar_geo(px, py, 1.26, 3.30, 0.25, sides=10), sd, smooth=True)
            b.add(g, f"SanctumPilasterCap.{sx}.{sy}", box_geo(px, py, 4.66, 0.56, 0.56, 0.18, 0.04), gold, smooth=False,
                  mods=[("BEVEL", 0.03, 1)])
    # main doorway and flanking sanctum windows
    add_arch_window(b, g, "TempleDoor", 0.0, -1.87, 2.62, 1.55, 2.72, shadow, gold, sdark, gbright, panel_thickness=0.14, frame_r=0.11)
    b.add(g, "DoorGlowGem", ellipsoid(V(0.0, -2.02, 4.10), (0.22, 0.12, 0.26), sides=10, rings=5, exp=1.5), dial, smooth=True)
    b.add(g, "DoorGlowRing", torus(V(0.0, -1.96, 4.10), 0.30, 0.065, 18, 6, "Y"), gbright, smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        add_arch_window(b, g, f"SanctumWindow.{nm}", sx * 1.62, -1.87, 3.30, 0.70, 1.20, "emerald", gold, sdark, gbright,
                        panel_thickness=0.10, frame_r=0.065)
        # carved side panels / niches on front wall
        b.add(g, f"SanctumPanel.{nm}", box_geo(sx * 1.62, -1.865, 2.10, 0.74, 0.10, 0.90, 0.04), terra, smooth=False,
              mods=[("BEVEL", 0.03, 1)])

    # --- pillared portico with three arches, stepped roof and small dome ---
    col_xs = (-2.10, -0.70, 0.70, 2.10)
    for i, x in enumerate(col_xs):
        b.add(g, f"PorticoColumn{i}", pillar_geo(x, -4.18, 1.26, 2.96, 0.215, sides=12, flutes=6), sd, smooth=True)
        b.add(g, f"PorticoColumnBase{i}", box_geo(x, -4.18, 1.35, 0.74, 0.74, 0.18, 0.04), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
        b.add(g, f"PorticoColumnCap{i}", box_geo(x, -4.18, 4.31, 0.72, 0.72, 0.22, 0.05), gold, smooth=False, mods=[("BEVEL", 0.04, 2)])
    for sx in (-1, 1):
        b.add(g, f"PorticoRearColumn.{sx}", pillar_geo(sx * 2.16, -2.95, 1.26, 2.96, 0.21, sides=12, flutes=6), sd, smooth=True)
        b.add(g, f"PorticoRearCap.{sx}", box_geo(sx * 2.16, -2.95, 4.31, 0.70, 0.70, 0.22, 0.05), gold, smooth=False, mods=[("BEVEL", 0.04, 2)])
    # arches spanning front columns
    for i in range(3):
        midx = (col_xs[i] + col_xs[i + 1]) * 0.5
        span = (col_xs[i + 1] - col_xs[i]) - 0.28
        pts = half_arch_points(V(midx, -4.22, 3.27), span, 0.0, segments=10, plane="XZ", rise=0.66)
        b.add(g, f"PorticoArch{i}", tube(pts, [0.105] * len(pts), sides=8, samples=16, ref=(0, 1, 0)), gbright, smooth=True)
        pts2 = half_arch_points(V(midx, -4.15, 3.33), span * 0.82, 0.0, segments=10, plane="XZ", rise=0.52)
        b.add(g, f"PorticoArchInner{i}", tube(pts2, [0.055] * len(pts2), sides=7, samples=14, ref=(0, 1, 0)), terra, smooth=True)
        # small hanging lantern under the arch
        if i == 1:
            add_lantern(b, g, f"PorticoLantern{i}", V(0.0, -4.18, 3.25), size=0.42, bulb_zone=dial, frame_zone=gold, gold=gbright, chain_links=1)
    # portico roof slab + stepped pyramidal roof
    b.add(g, "PorticoSlab", box_geo(0, -3.05, 4.44, 5.60, 3.10, 0.34, 0.08), sdark, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "PorticoSlabGold", box_geo(0, -3.05, 4.31, 5.76, 3.26, 0.12, 0.06), gold, smooth=False, mods=[("BEVEL", 0.04, 1)])
    b.add(g, "PorticoRoof1", box_geo(0, -2.95, 4.75, 4.75, 2.62, 0.28, 0.08), terra, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "PorticoRoof2", box_geo(0, -2.85, 5.04, 3.65, 2.00, 0.28, 0.08), sdark, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "PorticoRoof3", box_geo(0, -2.75, 5.33, 2.45, 1.40, 0.28, 0.08), terra, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "PorticoRoofGold", box_geo(0, -2.75, 5.50, 2.55, 1.50, 0.09, 0.06), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    add_dome(b, g, "PorticoDome", 0.0, -2.68, 5.55, 0.56, terra, gbright, gold)
    # guardian lantern pillars flanking stairs
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"GatePillar.{nm}", lathe([(0.0, 0.58), (0.25, 0.58), (0.34, 0.38), (1.55, 0.30), (2.0, 0.36), (2.14, 0.50), (2.28, 0.44)],
                                           sides=12, cx=sx * 3.35, cy=-6.20), sdark, smooth=True)
        add_lantern(b, g, f"GateLantern.{nm}", V(sx * 3.35, -6.20, 2.28), size=0.55, bulb_zone=dial, frame_zone=gold, gold=gbright)

    # --- central shikhara tower ---
    base_z = 4.72
    top_z = 13.10
    tower_cx, tower_cy = 0.0, syc
    secs = []
    for i in range(11):
        f = i / 10.0
        w = _temple_tower_radius(f)
        secs.append({"z": base_z + (top_z - base_z) * f, "rx": w, "ry": w * 0.92, "cx": tower_cx, "cy": tower_cy, "exp": 3.15})
    b.add(g, "ShikharaCore", loft_z(secs, sides=18), sd, smooth=True)
    # era bands around the tower
    for i in range(1, 10):
        f = i / 10.0
        w = _temple_tower_radius(f) + 0.08
        z = base_z + (top_z - base_z) * f
        band_zone = gold if i in (1, 5, 9) else sdark
        b.add(g, f"ShikharaBand{i}", lathe([(z - 0.09, w * 0.985), (z, w * 1.03), (z + 0.09, w * 0.985)], sides=18,
                                           cx=tower_cx, cy=tower_cy, exp=3.15), band_zone, smooth=True)
    # vertical face ribs
    for face in ("front", "back", "left", "right"):
        for k, u in enumerate((-0.62, -0.21, 0.21, 0.62)):
            pts = []
            for i in range(11):
                f = i / 10.0
                w = _temple_tower_radius(f)
                z = base_z + (top_z - base_z) * f
                if face == "front":
                    pts.append(V(tower_cx + u * w, tower_cy - w * 0.92 * 0.985, z))
                elif face == "back":
                    pts.append(V(tower_cx + u * w, tower_cy + w * 0.92 * 0.985, z))
                elif face == "left":
                    pts.append(V(tower_cx - w * 0.985, tower_cy + u * w * 0.92, z))
                else:
                    pts.append(V(tower_cx + w * 0.985, tower_cy + u * w * 0.92, z))
            radii = [0.135 * (1.0 - 0.45 * (i / 10.0)) for i in range(11)]
            b.add(g, f"ShikharaRib.{face}{k}", tube(pts, radii, sides=8, samples=16, ref=(0, 1, 0)), sdark, smooth=True)
    # golden corner ribs
    for sx in (-1, 1):
        for sy in (-1, 1):
            pts = []
            for i in range(11):
                f = i / 10.0
                w = _temple_tower_radius(f)
                z = base_z + (top_z - base_z) * f
                pts.append(V(tower_cx + sx * w * 0.84, tower_cy + sy * w * 0.92 * 0.84, z))
            radii = [0.16 * (1.0 - 0.55 * (i / 10.0)) for i in range(11)]
            b.add(g, f"ShikharaCornerRib.{sx}.{sy}", tube(pts, radii, sides=8, samples=16, ref=(0, 1, 0)), gold, smooth=True)
    # clustered corner and cardinal miniature spires (urushringas)
    for sx in (-1, 1):
        for sy in (-1, 1):
            cx, cy = sx * 1.78, syc + sy * 1.78
            b.add(g, f"ClusterSpireCorner.{sx}.{sy}", mini_shikhara_geo(cx, cy, 4.95, 1.20, 3.55, sides=14, exp=3.0, tiers=6),
                  sd, smooth=True)
            b.add(g, f"ClusterSpireCornerFinial.{sx}.{sy}", finial_geo(cx, cy, 4.95 + 3.55 + 0.36, 0.24), gbright, smooth=True)
            b.add(g, f"ClusterCornerBase.{sx}.{sy}", box_geo(cx, cy, 4.82, 1.45, 1.45, 0.22, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    for nm, cx, cy in (("L", -2.62, syc), ("R", 2.62, syc), ("F", 0.0, syc - 1.80), ("B", 0.0, syc + 2.62)):
        b.add(g, f"ClusterSpireSide.{nm}", mini_shikhara_geo(cx, cy, 4.74, 1.05, 2.85, sides=12, exp=3.0, tiers=5),
              sd, smooth=True)
        b.add(g, f"ClusterSpireSideFinial.{nm}", finial_geo(cx, cy, 4.74 + 2.85 + 0.32, 0.20), gbright, smooth=True)
    # tower medallion accents on the four faces
    for face, (nx, ny) in (("front", (0.0, -1.0)), ("back", (0.0, 1.0)), ("left", (-1.0, 0.0)), ("right", (1.0, 0.0))):
        w = _temple_tower_radius(0.46) * 0.92
        zc = base_z + (top_z - base_z) * 0.46
        if face == "front":
            c = V(tower_cx, tower_cy - w * 0.99, zc)
            ax = "Y"
        elif face == "back":
            c = V(tower_cx, tower_cy + w * 0.99, zc)
            ax = "Y"
        elif face == "left":
            c = V(tower_cx - w * 1.04, tower_cy, zc)
            ax = "X"
        else:
            c = V(tower_cx + w * 1.04, tower_cy, zc)
            ax = "X"
        b.add(g, f"ShikharaMedallion.{face}", torus(c, 0.34, 0.085, 20, 7, ax), gbright, smooth=True)
        b.add(g, f"ShikharaMedallionGem.{face}", ellipsoid(c, (0.22, 0.22, 0.28), sides=10, rings=5, exp=1.5), emerald, smooth=True)

    # --- amalaka crown + kalasha finial ---
    b.add(g, "Amalaka", lathe([(13.02, 0.36), (13.12, 0.86), (13.27, 1.06), (13.43, 0.94), (13.57, 0.62), (13.66, 0.30)],
                              sides=20, cx=tower_cx, cy=tower_cy), sdark, smooth=True)
    for k in range(16):
        a = TAU * k / 16.0
        ca, sa = math.cos(a), math.sin(a)
        pts = [V(tower_cx + ca * 0.38, tower_cy + sa * 0.38, 13.08),
               V(tower_cx + ca * 0.98, tower_cy + sa * 0.98, 13.25),
               V(tower_cx + ca * 0.62, tower_cy + sa * 0.62, 13.58)]
        b.add(g, f"AmalakaRib{k}", tube(pts, [0.075, 0.095, 0.055], sides=7, samples=8, ref=(0, 0, 1)), gold if k % 2 else sdark, smooth=True)
    b.add(g, "KalashaBaseRing", torus(V(tower_cx, tower_cy, 13.66), 0.43, 0.10, 22, 8, "Z"), gold, smooth=True)
    kalasha_prof = [
        (13.72, 0.36), (13.82, 0.58), (13.95, 0.50), (14.06, 0.25), (14.22, 0.50), (14.42, 0.60),
        (14.58, 0.44), (14.74, 0.18), (14.92, 0.36), (15.08, 0.40), (15.22, 0.25), (15.40, 0.15), (15.68, 0.015),
    ]
    b.add(g, "KalashaFinial", lathe(kalasha_prof, sides=14, cx=tower_cx, cy=tower_cy), gbright, smooth=True)
    for k, (zz, rr) in enumerate(((14.08, 0.32), (14.78, 0.24), (15.22, 0.26))):
        b.add(g, f"KalashaRing{k}", torus(V(tower_cx, tower_cy, zz), rr, 0.07, 18, 6, "Z"), gold, smooth=True)
    # tiny crown flags / rays around the finial base
    for k in range(8):
        a = TAU * k / 8.0
        p0 = V(tower_cx + math.cos(a) * 0.52, tower_cy + math.sin(a) * 0.52, 13.78)
        p1 = V(tower_cx + math.cos(a) * 0.94, tower_cy + math.sin(a) * 0.94, 13.96)
        b.add(g, f"KalashaRay{k}", spike_geom(p0, p1 - p0, 0.42, 0.075, curve=(0, 0, 0.08), sides=7, segments=3), gold, smooth=True)

    # --- glowing mystic plaza dial in front of the temple ---
    dy = -9.25
    b.add(g, "DialBase", lathe([(0.02, 3.30), (0.08, 3.30), (0.20, 3.20), (0.25, 3.02)], sides=44, cx=0.0, cy=dy), sdark, smooth=True)
    b.add(g, "DialBaseBand", torus(V(0.0, dy, 0.13), 3.24, 0.07, 56, 7, "Z"), gold, smooth=True)
    b.add(g, "DialSurface", planar_disc(V(0.0, dy, 0.315), 2.74, 0.13, sides=48), dial, smooth=True)
    b.add(g, "DialGoldRing", torus(V(0.0, dy, 0.35), 2.86, 0.085, 64, 8, "Z"), gbright, smooth=True)
    b.add(g, "DialOuterRing", torus(V(0.0, dy, 0.36), 3.08, 0.055, 64, 7, "Z"), gold, smooth=True)
    for k in range(12):
        a = TAU * k / 12.0
        x = math.cos(a) * 3.12
        y = dy + math.sin(a) * 3.12
        zz = 0.42
        obelisk = lathe([(0.24, 0.16), (0.34, 0.21), (0.66, 0.12), (0.86, 0.015)], sides=6, cx=x, cy=y)
        b.add(g, f"DialObelisk{k}", obelisk, dial if k % 3 == 0 else (gbright if k % 2 == 0 else gold), smooth=True)
        b.add(g, f"DialObeliskBase{k}", lathe([(0.24, 0.28), (0.30, 0.29), (0.36, 0.22)], sides=8, cx=x, cy=y), sdark, smooth=True)
    # curved inner rune arcs on the dial surface
    for k in range(3):
        rad = 0.95 + 0.42 * k
        pts = []
        for i in range(17):
            a = TAU * 0.12 + TAU * 0.30 * (i / 16.0) + k * 1.3
            pts.append(V(math.cos(a) * rad, dy + math.sin(a) * rad, 0.392))
        b.add(g, f"DialRuneArc{k}", tube(pts, [0.035] * len(pts), sides=6, samples=20, ref=(0, 0, 1)), gbright, smooth=True)
    # four corner lantern pylons around the dial
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (1, -1), (-1, -1))):
        px, py = sx * 2.55, dy + sy * 1.85
        if sy < 0:
            py = dy - 2.85
        b.add(g, f"DialPost{k}", pillar_geo(px, py, 0.28, 1.55, 0.17, sides=10), sd, smooth=True)
        b.add(g, f"DialPostBase{k}", box_geo(px, py, 0.16, 0.56, 0.56, 0.30, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
        add_lantern(b, g, f"DialLantern{k}", V(px, py, 1.95), size=0.42, bulb_zone=dial, frame_zone=gold, gold=gbright)

    obj = b.join_group(g, "Temple_Spire")
    info = b.export(os.path.join(out_dir, "temple_spire.glb"))
    return info


# ---------------------------------------------------------------------------
# 2. Modular City Blocks
# ---------------------------------------------------------------------------

CITY_ZONES = {
    "sandstone": {"color": "#c58d5c", "accent": "#ebc291", "pattern": "masonry", "roughness": 0.75},
    "sandstone_dark": {"color": "#8b5c40", "accent": "#bb8c65", "pattern": "carved", "roughness": 0.78},
    "plaster_cream": {"color": "#e2cba4", "accent": "#f4e4c6", "pattern": "sandstone", "roughness": 0.70},
    "terracotta": {"color": "#a85032", "accent": "#d27c52", "pattern": "terracotta", "roughness": 0.72},
    "terracotta_dark": {"color": "#7c3d2a", "accent": "#a85d3d", "pattern": "masonry", "roughness": 0.80},
    "gold_trim": {"color": "#d6a33a", "accent": "#fff0ad", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.88},
    "window_glow": {"color": "#2b1b18", "accent": "#ffbf55", "pattern": "lattice", "emission": "#ffae3a", "roughness": 0.40, "metallic": 0.20},
    "window_dark": {"color": "#26222c", "accent": "#494252", "pattern": "lattice", "roughness": 0.40, "metallic": 0.25},
    "fabric_red": {"color": "#a52c2c", "accent": "#ecc96c", "pattern": "stripes", "roughness": 0.76},
    "fabric_teal": {"color": "#176e78", "accent": "#ecc96c", "pattern": "stripes", "roughness": 0.76},
    "wood": {"color": "#5a3924", "accent": "#90603c", "pattern": "wood", "roughness": 0.72},
    "marble": {"color": "#e6dac0", "accent": "#f6eedc", "pattern": "sandstone", "roughness": 0.55},
    "iron": {"color": "#2a2c36", "accent": "#5c6072", "pattern": "metal", "roughness": 0.36, "metallic": 0.80},
}


def add_railing(b, group, name, p0, p1, z_base, height=0.78, zone="iron", gold="gold_trim", spacing=0.52, posts=True):
    a = V(p0[0], p0[1], 0.0)
    c = V(p1[0], p1[1], 0.0)
    length = (c - a).length
    if length < 1e-4:
        return
    n = max(1, int(round(length / spacing)))
    # rails
    b.add(group, name + "_topRail", tube([a + V(0, 0, z_base + height), c + V(0, 0, z_base + height)],
                                         [0.055, 0.055], sides=8, samples=5), gold, smooth=True)
    b.add(group, name + "_midRail", tube([a + V(0, 0, z_base + height * 0.30), c + V(0, 0, z_base + height * 0.30)],
                                         [0.035, 0.035], sides=7, samples=5), zone, smooth=True)
    # balusters
    for i in range(n + 1):
        p = a.lerp(c, i / n)
        r = 0.055 if i % 2 == 0 else 0.045
        prof = [
            (z_base, r * 1.4), (z_base + height * 0.14, r * 1.7), (z_base + height * 0.34, r * 0.95),
            (z_base + height * 0.56, r * 1.35), (z_base + height * 0.78, r * 0.9), (z_base + height * 0.96, r * 1.25),
        ]
        b.add(group, f"{name}_baluster{i}", lathe(prof, sides=8, cx=p.x, cy=p.y), zone if i % 3 else gold, smooth=True)
    if posts:
        for k, pt in enumerate((a, c)):
            b.add(group, f"{name}_post{k}", lathe([(z_base - 0.02, 0.16), (z_base + 0.12, 0.18), (z_base + height * 0.55, 0.10),
                                                   (z_base + height, 0.13), (z_base + height + 0.10, 0.19), (z_base + height + 0.22, 0.06)],
                                                  sides=10, cx=pt.x, cy=pt.y), zone, smooth=True)
            b.add(group, f"{name}_postCap{k}", ellipsoid(V(pt.x, pt.y, z_base + height + 0.26), (0.12, 0.12, 0.16), sides=9, rings=5),
                  gold, smooth=True)


def add_crate(b, group, name, cx, cy, cz, size, zone="wood", gold="gold_trim", matrix=None):
    b.add(group, name, box_geo(cx, cy, cz, size, size, size * 0.92, 0.035), zone, smooth=False,
          mods=[("BEVEL", 0.035, 2)], matrix=matrix)
    # cross slats
    for sgn in (-1, 1):
        b.add(group, name + f"_slat{sgn}", box_geo(cx + sgn * size * 0.31, cy, cz, size * 0.08, size * 1.02, size * 0.96, 0.015),
              gold, smooth=False, matrix=matrix)


def add_pot(b, group, name, pos, radius, zone="terracotta", height=None):
    c = Vector(pos)
    cx, cy, cz = c.x, c.y, c.z
    h = height or radius * 1.6
    prof = [(cz, radius * 0.55), (cz + h * 0.12, radius * 0.86), (cz + h * 0.46, radius), (cz + h * 0.78, radius * 0.72),
            (cz + h * 0.94, radius * 0.50), (cz + h, radius * 0.58)]
    b.add(group, name, lathe(prof, sides=12, cx=cx, cy=cy), zone, smooth=True)


def build_block_haveli(b):
    g = "block_haveli"
    sd, sdark, plaster, terra, tdark, gold, wglow, wdark, fred, fteal, wood, marble, iron = (
        "sandstone", "sandstone_dark", "plaster_cream", "terracotta", "terracotta_dark", "gold_trim",
        "window_glow", "window_dark", "fabric_red", "fabric_teal", "wood", "marble", "iron",
    )
    # plinth + ground floor
    b.add(g, "HaveliPlinth", box_geo(0, 0, 0.20, 6.25, 5.65, 0.40, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "HaveliPlinthBand", box_geo(0, 0, 0.38, 6.34, 5.74, 0.10, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "HaveliGroundFloor", box_geo(0, 0, 2.0, 5.6, 4.9, 3.2, 0.07), plaster, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "HaveliGroundBaseBand", box_geo(0, 0, 0.62, 5.74, 5.04, 0.28, 0.05), sd, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "HaveliGroundFrieze", box_geo(0, 0, 3.42, 5.72, 5.02, 0.20, 0.05), terra, smooth=False, mods=[("BEVEL", 0.04, 1)])
    b.add(g, "HaveliFloorBelt", box_geo(0, 0, 3.62, 5.92, 5.22, 0.24, 0.07), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "HaveliFloorBeltGold", box_geo(0, 0, 3.76, 5.98, 5.28, 0.08, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    # ground-floor openings
    add_arch_window(b, g, "HaveliDoor", 0.0, -2.46, 1.68, 1.48, 2.50, wglow, gold, sdark, gold, panel_thickness=0.14, frame_r=0.10)
    for sx, nm in ((1, "L"), (-1, "R")):
        add_arch_window(b, g, f"HaveliGroundWindow.{nm}", sx * 1.82, -2.455, 1.72, 0.82, 1.35, wglow, gold, sdark, gold,
                        panel_thickness=0.10, frame_r=0.07)
        b.add(g, f"HaveliGroundPilaster.{nm}", box_geo(sx * 2.62, -2.30, 2.0, 0.26, 0.24, 3.1, 0.04), sdark, smooth=False,
              mods=[("BEVEL", 0.04, 2)])
        add_pot(b, g, f"HaveliDoorPot.{nm}", V(sx * 1.02, -2.92, 0.40), 0.19, terra)
    # upper floor
    b.add(g, "HaveliUpperFloor", box_geo(0, 0.05, 5.02, 4.95, 4.35, 2.82, 0.07), sd, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "HaveliUpperCrown", box_geo(0, 0.05, 6.36, 5.14, 4.52, 0.20, 0.07), tdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "HaveliUpperCrownGold", box_geo(0, 0.05, 6.47, 5.20, 4.58, 0.08, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"HaveliUpperPilaster.{nm}", box_geo(sx * 2.34, -2.18, 5.02, 0.26, 0.24, 2.78, 0.04), plaster, smooth=False,
              mods=[("BEVEL", 0.04, 2)])
        add_arch_window(b, g, f"HaveliUpperWindow.{nm}", sx * 1.62, -2.19, 5.10, 0.78, 1.34, wglow, gold, sdark, gold,
                        panel_thickness=0.10, frame_r=0.07)
        add_pot(b, g, f"HaveliUpperPot.{nm}", V(sx * 1.62, -2.36, 4.30), 0.14, gold)
    # projecting jharokha bay window
    jy = -2.78
    b.add(g, "JharokhaBase", box_geo(0, jy, 3.92, 2.40, 1.24, 0.24, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "JharokhaBaseGold", box_geo(0, jy - 0.02, 3.80, 2.48, 1.30, 0.09, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "JharokhaBody", box_geo(0, jy + 0.08, 5.18, 2.12, 0.96, 2.30, 0.07), plaster, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "JharokhaRoof", box_geo(0, jy + 0.02, 6.42, 2.52, 1.38, 0.22, 0.07), tdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "JharokhaRoofGold", box_geo(0, jy + 0.02, 6.56, 2.58, 1.44, 0.09, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    for k, x in enumerate((-0.68, 0.0, 0.68)):
        add_arch_window(b, g, f"JharokhaWindow{k}", x, jy - 0.405, 5.22, 0.52, 1.36, wglow, gold, sdark, gold,
                        panel_thickness=0.08, frame_r=0.055)
    for k, x in enumerate((-0.80, 0.0, 0.80)):
        # carved brackets under the bay
        b.add(g, f"JharokhaBracket{k}", tube([V(x, -2.25, 3.26), V(x, -2.62, 3.50), V(x, -2.92, 3.80)],
                                             [0.11, 0.12, 0.09], sides=8, samples=8), sdark, smooth=True)
    add_dome(b, g, "JharokhaDome", 0.0, jy + 0.12, 6.66, 0.50, terra, gold, gold)
    for sx, nm in ((1, "L"), (-1, "R")):
        add_lantern(b, g, f"HaveliHangingLantern.{nm}", V(sx * 1.05, jy - 0.36, 3.36), size=0.34, bulb_zone=wglow, frame_zone=iron, gold=gold, chain_links=1)
    # rooftop parapet, corner domes and chhatri
    rooftop = 6.46
    b.add(g, "HaveliParapetFront", box_geo(0, -2.16, rooftop + 0.36, 4.95, 0.18, 0.72, 0.04), terra, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "HaveliParapetBack", box_geo(0, 2.26, rooftop + 0.36, 4.95, 0.18, 0.72, 0.04), terra, smooth=False, mods=[("BEVEL", 0.03, 1)])
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"HaveliParapetSide.{nm}", box_geo(sx * 2.40, 0.05, rooftop + 0.36, 0.18, 4.40, 0.72, 0.04), terra, smooth=False,
              mods=[("BEVEL", 0.03, 1)])
        b.add(g, f"HaveliParapetCap.{nm}", box_geo(sx * 2.40, 0.05, rooftop + 0.74, 0.26, 4.46, 0.09, 0.04), gold, smooth=False)
    b.add(g, "HaveliParapetCapFront", box_geo(0, -2.16, rooftop + 0.74, 4.98, 0.26, 0.09, 0.04), gold, smooth=False)
    b.add(g, "HaveliParapetCapBack", box_geo(0, 2.26, rooftop + 0.74, 4.98, 0.26, 0.09, 0.04), gold, smooth=False)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * 2.32, 0.05 + sy * 2.14
            b.add(g, f"HaveliCornerPost.{sx}.{sy}", lathe([(rooftop, 0.19), (rooftop + 0.25, 0.22), (rooftop + 0.52, 0.12),
                                                          (rooftop + 0.72, 0.17), (rooftop + 0.90, 0.05)], sides=9, cx=px, cy=py),
                  sdark, smooth=True)
            b.add(g, f"HaveliCornerDome.{sx}.{sy}", dome_geo(px, py, rooftop + 0.80, 0.28), terra, smooth=True)
            b.add(g, f"HaveliCornerFinial.{sx}.{sy}", finial_geo(px, py, rooftop + 0.80 + 0.28 * 1.12, 0.10), gold, smooth=True)
    add_chhatri(b, g, "HaveliChhatri", 0.0, 0.55, rooftop, 1.02, 1.65, sd, terra, gold)
    # small rooftop stair room
    b.add(g, "HaveliRoofRoom", box_geo(-1.55, 1.15, rooftop + 0.40, 0.95, 1.05, 0.80, 0.05), plaster, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "HaveliRoofRoomRoof", box_geo(-1.55, 1.15, rooftop + 0.84, 1.10, 1.20, 0.12, 0.05), tdark, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "HaveliRoofRoomDoor", box_geo(-1.55, 0.61, rooftop + 0.35, 0.44, 0.08, 0.68, 0.02), wdark, smooth=False)
    # side balconies / ledges on both sides
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"HaveliSideBalcony.{nm}", box_geo(sx * 2.78, 0.05, 3.95, 0.55, 2.6, 0.18, 0.04), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
        add_railing(b, g, f"HaveliSideRailing.{nm}", (sx * 3.04, -1.25), (sx * 3.04, 1.35), 4.02, height=0.68, zone=iron, gold=gold, spacing=0.52)


def build_block_haat(b):
    g = "block_haat"
    sd, sdark, plaster, terra, tdark, gold, wglow, wdark, fred, fteal, wood, marble, iron = (
        "sandstone", "sandstone_dark", "plaster_cream", "terracotta", "terracotta_dark", "gold_trim",
        "window_glow", "window_dark", "fabric_red", "fabric_teal", "wood", "marble", "iron",
    )
    # base and arcade block
    b.add(g, "HaatBase", box_geo(0, 0, 0.20, 6.55, 5.55, 0.40, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "HaatBaseBand", box_geo(0, 0, 0.38, 6.64, 5.64, 0.10, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "HaatBody", box_geo(0, 0, 1.96, 6.05, 5.05, 3.12, 0.07), sd, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "HaatFrieze", box_geo(0, 0, 3.25, 6.18, 5.18, 0.26, 0.05), terra, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "HaatFriezeGold", box_geo(0, 0, 3.42, 6.24, 5.24, 0.09, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "HaatBodyBase", box_geo(0, 0, 0.62, 6.15, 5.15, 0.26, 0.05), terra, smooth=False, mods=[("BEVEL", 0.04, 2)])
    # three-bay arcade with lit shop interiors
    bay_xs = (-1.95, 0.0, 1.95)
    for i, x in enumerate(bay_xs):
        add_arch_window(b, g, f"HaatShopArch{i}", x, -2.54, 1.82, 1.62, 2.36, wglow, sdark, gold, gold,
                        panel_thickness=0.12, frame_r=0.095)
        # shop counter + goods
        b.add(g, f"HaatCounter{i}", box_geo(x, -3.08, 0.88, 1.62, 0.42, 0.20, 0.03), wood, smooth=False, mods=[("BEVEL", 0.04, 2)])
        b.add(g, f"HaatCounterFront{i}", box_geo(x, -3.28, 0.60, 1.62, 0.08, 0.52, 0.02), wood, smooth=False)
        b.add(g, f"HaatCounterCloth{i}", box_geo(x, -3.20, 0.86, 1.50, 0.16, 0.06, 0.02), fred if i % 2 == 0 else fteal, smooth=False)
        for k, (ox, rr, zz) in enumerate(((-0.50, 0.17, 0.72), (-0.18, 0.20, 0.70), (0.20, 0.15, 0.72), (0.50, 0.18, 0.74))):
            zone = (gold, terra, fteal, fred)[(i + k) % 4]
            if k % 2 == 0:
                add_pot(b, g, f"HaatGoods{i}_{k}", V(x + ox, -3.04, zz + 0.24), rr, zone, height=rr * 1.5)
            else:
                b.add(g, f"HaatGoods{i}_{k}", ellipsoid(V(x + ox, -3.04, zz + 0.40), (rr * 1.1, rr * 1.0, rr * 0.9), sides=9, rings=5),
                      zone, smooth=True)
        # striped awning + support poles
        x0 = x - 0.92
        x1 = x + 0.92
        controls = [V(x, -2.56, 3.18), V(x, -2.98, 2.90), V(x, -3.42, 2.58), V(x, -3.52, 2.34)]
        widths = [0.88, 0.96, 0.98, 0.90]
        b.add(g, f"HaatAwning{i}", flat_ribbon(controls, widths, 0.055, normal_hint=(0, 0, 1), sides=8, samples=12, exp=3.0),
              fred if i % 2 == 0 else fteal, smooth=True)
        # scalloped valance strip
        b.add(g, f"HaatAwningTrim{i}", flat_ribbon([V(x, -3.50, 2.34), V(x, -3.56, 2.16), V(x, -3.54, 2.06)],
                                                    [0.90, 0.92, 0.88], 0.045, normal_hint=(0, 0, 1), sides=8, samples=6, exp=2.0),
              gold, smooth=True)
        for sx2 in (-1, 1):
            px = x + sx2 * 0.86
            b.add(g, f"HaatAwningPole{i}.{sx2}", tube([V(px, -3.44, 0.0), V(px, -3.44, 2.62)], [0.065, 0.055], sides=8, samples=5),
                  wood, smooth=True)
            b.add(g, f"HaatAwningPoleCap{i}.{sx2}", ellipsoid(V(px, -3.44, 2.67), (0.085, 0.085, 0.09), sides=8, rings=4), gold, smooth=True)
    # arcade pillars
    for i, x in enumerate((-2.95, -0.975, 0.975, 2.95)):
        b.add(g, f"HaatPillar{i}", pillar_geo(x, -2.72, 0.40, 2.74, 0.175, sides=11, flutes=5), sdark, smooth=True)
        b.add(g, f"HaatPillarCap{i}", box_geo(x, -2.72, 3.22, 0.54, 0.54, 0.18, 0.04), gold, smooth=False, mods=[("BEVEL", 0.04, 2)])
    # terrace floor
    b.add(g, "HaatTerraceSlab", box_geo(0, 0, 3.66, 6.42, 5.42, 0.30, 0.07), sdark, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "HaatTerraceGoldEdge", box_geo(0, 0, 3.84, 6.52, 5.52, 0.09, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    terrace = 3.88
    # terrace railings (front + both sides)
    add_railing(b, g, "HaatRailFront", (-3.08, -2.62), (3.08, -2.62), terrace, height=0.72, zone=iron, gold=gold, spacing=0.56)
    add_railing(b, g, "HaatRailLeft", (-3.08, -2.62), (-3.08, 2.62), terrace, height=0.72, zone=iron, gold=gold, spacing=0.58)
    add_railing(b, g, "HaatRailRight", (3.08, -2.62), (3.08, 2.62), terrace, height=0.72, zone=iron, gold=gold, spacing=0.58)
    # rear parapet
    b.add(g, "HaatRearParapet", box_geo(0, 2.64, terrace + 0.38, 6.30, 0.20, 0.76, 0.04), terra, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "HaatRearParapetCap", box_geo(0, 2.64, terrace + 0.78, 6.36, 0.28, 0.09, 0.04), gold, smooth=False)
    # rooftop chhatri (rear centre)
    add_chhatri(b, g, "HaatChhatri", 0.75, 1.32, terrace, 0.94, 1.60, sd, terra, gold)
    # rooftop market stall (left)
    sx0, sy0 = -1.95, -0.78
    for k, (ox, oy) in enumerate(((-0.72, -0.58), (0.72, -0.58), (-0.72, 0.58), (0.72, 0.58))):
        px, py = sx0 + ox, sy0 + oy
        b.add(g, f"HaatRoofStallPost{k}", tube([V(px, py, terrace), V(px, py, terrace + 1.72 - (0.22 if oy > 0 else 0.0))],
                                               [0.07, 0.055], sides=8, samples=5), wood, smooth=True)
    roof_controls = [V(sx0, sy0 + 0.62, terrace + 1.78), V(sx0, sy0, terrace + 1.92), V(sx0, sy0 - 0.58, terrace + 1.68),
                     V(sx0, sy0 - 0.74, terrace + 1.46)]
    b.add(g, "HaatRoofStallAwning", flat_ribbon(roof_controls, [0.86, 0.94, 0.95, 0.88], 0.055, normal_hint=(0, 0, 1), sides=8, samples=10),
          fteal, smooth=True)
    b.add(g, "HaatRoofStallTrim", flat_ribbon([V(sx0, sy0 - 0.70, terrace + 1.56), V(sx0, sy0 - 0.76, terrace + 1.40)],
                                              [0.90, 0.90], 0.045, normal_hint=(0, 0, 1), sides=8, samples=5), gold, smooth=True)
    b.add(g, "HaatRoofStallCounter", box_geo(sx0, sy0 - 0.34, terrace + 0.44, 1.48, 0.42, 0.72, 0.04), wood, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "HaatRoofStallTop", box_geo(sx0, sy0 - 0.34, terrace + 0.82, 1.62, 0.54, 0.09, 0.03), marble, smooth=False, mods=[("BEVEL", 0.03, 2)])
    for k, (ox, rr, zone) in enumerate(((-0.46, 0.15, gold), (-0.12, 0.18, terra), (0.24, 0.14, fteal), (0.50, 0.13, fred))):
        add_pot(b, g, f"HaatRoofGoods{k}", V(sx0 + ox, sy0 - 0.34, terrace + 0.86), rr, zone, height=rr * 1.5)
    add_crate(b, g, "HaatRoofCrateA", sx0 + 0.98, sy0 + 0.12, terrace + 0.26, 0.46, wood, gold)
    add_lantern(b, g, "HaatRoofLantern", V(sx0, sy0 - 0.08, terrace + 1.26), size=0.34, bulb_zone=wglow, frame_zone=iron, gold=gold, chain_links=1)
    # rooftop water tank / drum (right rear)
    tx, ty = 2.02, 1.52
    tank_prof = [(terrace, 0.56), (terrace + 0.12, 0.62), (terrace + 0.78, 0.62), (terrace + 0.98, 0.54),
                 (terrace + 1.14, 0.34), (terrace + 1.20, 0.12)]
    b.add(g, "HaatWaterTank", lathe(tank_prof, sides=14, cx=tx, cy=ty), iron, smooth=True)
    b.add(g, "HaatWaterTankBandA", torus(V(tx, ty, terrace + 0.26), 0.62, 0.055, 18, 6, "Z"), gold, smooth=True)
    b.add(g, "HaatWaterTankBandB", torus(V(tx, ty, terrace + 0.74), 0.62, 0.055, 18, 6, "Z"), gold, smooth=True)
    b.add(g, "HaatWaterSpout", tube([V(tx - 0.55, ty, terrace + 0.42), V(tx - 0.82, ty, terrace + 0.36), V(tx - 0.86, ty, terrace + 0.18)],
                                    [0.065, 0.055, 0.05], sides=8, samples=7), gold, smooth=True)
    add_crate(b, g, "HaatRoofCrateB", 1.02, -1.15, terrace + 0.26, 0.50, wood, gold)
    add_crate(b, g, "HaatRoofCrateC", 1.18, -0.58, terrace + 0.20, 0.38, wood, gold)
    # hanging lanterns under the terrace edge
    for k, x in enumerate((-2.35, 0.0, 2.35)):
        add_lantern(b, g, f"HaatEdgeLantern{k}", V(x, -2.72, 3.10), size=0.30, bulb_zone=wglow, frame_zone=iron, gold=gold, chain_links=1)
    # side stairs from ground to arcade plinth on the right
    for k in range(3):
        b.add(g, f"HaatStep{k}", box_geo(3.35, -1.95 + 0.42 * k, 0.25 + 0.19 * k, 0.78, 0.46, 0.50 + 0.38 * k, 0.03), sd, smooth=False,
              mods=[("BEVEL", 0.03, 1)])


def build_block_tower(b):
    g = "block_tower"
    sd, sdark, plaster, terra, tdark, gold, wglow, wdark, fred, fteal, wood, marble, iron = (
        "sandstone", "sandstone_dark", "plaster_cream", "terracotta", "terracotta_dark", "gold_trim",
        "window_glow", "window_dark", "fabric_red", "fabric_teal", "wood", "marble", "iron",
    )
    b.add(g, "TowerBase", box_geo(0, 0, 0.20, 4.75, 4.75, 0.40, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "TowerBaseBand", box_geo(0, 0, 0.38, 4.84, 4.84, 0.10, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    # floor 1
    b.add(g, "TowerFloor1", box_geo(0, 0, 1.75, 4.20, 4.20, 2.60, 0.06), terra, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "TowerFloor1BandLow", box_geo(0, 0, 0.62, 4.32, 4.32, 0.26, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerFloor1Frieze", box_geo(0, 0, 2.88, 4.32, 4.32, 0.20, 0.05), tdark, smooth=False, mods=[("BEVEL", 0.04, 1)])
    b.add(g, "TowerFloor1Belt", box_geo(0, 0, 3.08, 4.44, 4.44, 0.22, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerFloor1BeltGold", box_geo(0, 0, 3.21, 4.50, 4.50, 0.08, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    add_arch_window(b, g, "TowerDoor", 0.0, -2.12, 1.72, 1.30, 2.30, wood, gold, sdark, gold, panel_thickness=0.13, frame_r=0.09)
    b.add(g, "TowerDoorStudL", torus(V(-0.34, -2.215, 1.72), 0.075, 0.028, 12, 5, "Y"), gold, smooth=True)
    b.add(g, "TowerDoorStudR", torus(V(0.34, -2.215, 1.72), 0.075, 0.028, 12, 5, "Y"), gold, smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        add_arch_window(b, g, f"TowerFloor1Window.{nm}", sx * 1.38, -2.115, 1.82, 0.58, 1.05, wdark, gold, sdark, gold,
                        panel_thickness=0.09, frame_r=0.06)
        add_pot(b, g, f"TowerDoorPot.{nm}", V(sx * 0.94, -2.62, 0.40), 0.18, terra)
        b.add(g, f"TowerFloor1Corner.{nm}", box_geo(sx * 1.96, -1.98, 1.75, 0.26, 0.26, 2.58, 0.04), sdark, smooth=False,
              mods=[("BEVEL", 0.04, 2)])
    # floor 2
    b.add(g, "TowerFloor2", box_geo(0, 0, 4.18, 4.00, 4.00, 2.26, 0.06), plaster, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "TowerFloor2Frieze", box_geo(0, 0, 5.14, 4.12, 4.12, 0.20, 0.05), terra, smooth=False, mods=[("BEVEL", 0.04, 1)])
    b.add(g, "TowerFloor2Belt", box_geo(0, 0, 5.32, 4.24, 4.24, 0.20, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerFloor2BeltGold", box_geo(0, 0, 5.44, 4.30, 4.30, 0.08, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    add_arch_window(b, g, "TowerFloor2BalconyDoor", 0.0, -2.015, 4.38, 0.86, 1.46, wglow, gold, sdark, gold,
                    panel_thickness=0.10, frame_r=0.07)
    for sx, nm in ((1, "L"), (-1, "R")):
        add_arch_window(b, g, f"TowerFloor2Window.{nm}", sx * 1.16, -2.015, 4.26, 0.66, 1.24, wglow, gold, sdark, gold,
                        panel_thickness=0.09, frame_r=0.065)
        b.add(g, f"TowerFloor2Corner.{nm}", box_geo(sx * 1.86, -1.86, 4.18, 0.24, 0.24, 2.22, 0.04), terra, smooth=False,
              mods=[("BEVEL", 0.04, 2)])
    # projecting balcony on floor 2
    b.add(g, "TowerBalconySlab", box_geo(0, -2.48, 3.40, 2.86, 0.92, 0.18, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerBalconySlabGold", box_geo(0, -2.96, 3.34, 2.92, 0.10, 0.11, 0.04), gold, smooth=False)
    for k, x in enumerate((-1.12, 0.0, 1.12)):
        b.add(g, f"TowerBalconyBracket{k}", tube([V(x, -2.04, 2.82), V(x, -2.38, 3.06), V(x, -2.80, 3.32)], [0.10, 0.11, 0.08], sides=8, samples=8),
              sdark, smooth=True)
    add_railing(b, g, "TowerBalconyRailF", (-1.38, -2.92), (1.38, -2.92), 3.49, height=0.70, zone=iron, gold=gold, spacing=0.46)
    add_railing(b, g, "TowerBalconyRailL", (-1.38, -2.92), (-1.38, -2.10), 3.49, height=0.70, zone=iron, gold=gold, spacing=0.44, posts=False)
    add_railing(b, g, "TowerBalconyRailR", (1.38, -2.92), (1.38, -2.10), 3.49, height=0.70, zone=iron, gold=gold, spacing=0.44, posts=False)
    add_lantern(b, g, "TowerBalconyLanternL", V(-0.72, -2.56, 4.18), size=0.27, bulb_zone=wglow, frame_zone=iron, gold=gold, chain_links=1)
    add_lantern(b, g, "TowerBalconyLanternR", V(0.72, -2.56, 4.18), size=0.27, bulb_zone=wglow, frame_zone=iron, gold=gold, chain_links=1)
    # floor 3
    b.add(g, "TowerFloor3", box_geo(0, 0, 6.46, 3.80, 3.80, 2.24, 0.06), terra, smooth=False, mods=[("BEVEL", 0.06, 2)])
    b.add(g, "TowerFloor3Frieze", box_geo(0, 0, 6.10, 3.92, 3.92, 0.18, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 1)])
    b.add(g, "TowerFloor3Crown", box_geo(0, 0, 7.50, 4.04, 4.04, 0.20, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerFloor3CrownGold", box_geo(0, 0, 7.62, 4.10, 4.10, 0.08, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    for sx, nm in ((1, "L"), (-1, "R")):
        add_arch_window(b, g, f"TowerFloor3Window.{nm}", sx * 1.14, -1.915, 6.56, 0.62, 1.18, wglow, gold, sdark, gold,
                        panel_thickness=0.09, frame_r=0.06)
        b.add(g, f"TowerFloor3Corner.{nm}", box_geo(sx * 1.76, -1.76, 6.46, 0.24, 0.24, 2.20, 0.04), terra, smooth=False,
              mods=[("BEVEL", 0.04, 2)])
    # top-floor jharokha
    b.add(g, "TowerTopJharokhaBase", box_geo(0, -2.40, 5.80, 2.05, 0.96, 0.18, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerTopJharokhaBody", box_geo(0, -2.34, 6.58, 1.72, 0.78, 1.62, 0.06), plaster, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "TowerTopJharokhaRoof", box_geo(0, -2.34, 7.42, 2.06, 1.12, 0.18, 0.06), tdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "TowerTopJharokhaGold", box_geo(0, -2.34, 7.54, 2.12, 1.18, 0.08, 0.05), gold, smooth=False)
    for k, x in enumerate((-0.54, 0.0, 0.54)):
        add_arch_window(b, g, f"TowerTopJharokhaWindow{k}", x, -2.755, 6.60, 0.42, 1.08, wglow, gold, sdark, gold,
                        panel_thickness=0.07, frame_r=0.05)
    for k, x in enumerate((-0.66, 0.0, 0.66)):
        b.add(g, f"TowerTopJharokhaBracket{k}", tube([V(x, -1.88, 5.40), V(x, -2.18, 5.62), V(x, -2.42, 5.78)], [0.085, 0.095, 0.07],
                                                     sides=8, samples=8), sdark, smooth=True)
    add_dome(b, g, "TowerTopJharokhaDome", 0.0, -2.30, 7.60, 0.42, terra, gold, gold)
    # rooftop parapet, chhatri and corner spires
    rooftop = 7.66
    b.add(g, "TowerParapetFront", box_geo(0, -1.84, rooftop + 0.32, 3.82, 0.18, 0.64, 0.04), terra, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "TowerParapetBack", box_geo(0, 1.88, rooftop + 0.32, 3.82, 0.18, 0.64, 0.04), terra, smooth=False, mods=[("BEVEL", 0.03, 1)])
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"TowerParapetSide.{nm}", box_geo(sx * 1.86, 0.02, rooftop + 0.32, 0.18, 3.82, 0.64, 0.04), terra, smooth=False,
              mods=[("BEVEL", 0.03, 1)])
        b.add(g, f"TowerParapetCap.{nm}", box_geo(sx * 1.86, 0.02, rooftop + 0.66, 0.26, 3.88, 0.09, 0.04), gold, smooth=False)
    b.add(g, "TowerParapetCapFront", box_geo(0, -1.84, rooftop + 0.66, 3.86, 0.26, 0.09, 0.04), gold, smooth=False)
    b.add(g, "TowerParapetCapBack", box_geo(0, 1.88, rooftop + 0.66, 3.86, 0.26, 0.09, 0.04), gold, smooth=False)
    add_chhatri(b, g, "TowerChhatri", 0.0, 0.16, rooftop, 0.88, 1.40, sd, terra, gold)
    for sx in (-1, 1):
        for sy in (-1, 1):
            px, py = sx * 1.76, 0.02 + sy * 1.76
            b.add(g, f"TowerRoofSpire.{sx}.{sy}", mini_shikhara_geo(px, py, rooftop + 0.06, 0.50, 1.22, sides=10, exp=2.8, tiers=4),
                  sdark, smooth=True)
            b.add(g, f"TowerRoofSpireFinial.{sx}.{sy}", finial_geo(px, py, rooftop + 0.06 + 1.22 + 0.15, 0.10), gold, smooth=True)
    # side wall accent niches / bands
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"TowerSideBand.{nm}", box_geo(sx * 2.115, 0.0, 4.20, 0.10, 3.40, 0.16, 0.04), gold, smooth=False)
        b.add(g, f"TowerSideMedallion.{nm}", torus(V(sx * 2.13, 0.0, 4.20), 0.42, 0.075, 18, 6, "X"), gold, smooth=True)
        b.add(g, f"TowerSideMedallionCore.{nm}", ellipsoid(V(sx * 2.10, 0.0, 4.20), (0.10, 0.28, 0.28), sides=10, rings=5), fteal, smooth=True)


def build_city_blocks(out_dir):
    clear_scene()
    b = StaticBuilder("CityBlocks", CITY_ZONES, seed=4302, emission_strength=2.2, texture_prefix="CityBlocksAtlas")
    build_block_haveli(b)
    build_block_haat(b)
    build_block_tower(b)
    b.join_group("block_haveli", "block_haveli", location=(-8.3, 0.0, 0.0))
    b.join_group("block_haat", "block_haat", location=(0.0, 0.0, 0.0))
    b.join_group("block_tower", "block_tower", location=(8.1, 0.0, 0.0))
    return b.export(os.path.join(out_dir, "city_blocks.glb"))


# ---------------------------------------------------------------------------
# 3. Destructible Pillar (intact + 8-chunk Voronoi pre-fracture)
# ---------------------------------------------------------------------------

PILLAR_ZONES = {
    "sandstone_carved": {"color": "#c58d5c", "accent": "#ebc291", "pattern": "carved", "roughness": 0.74},
    "sandstone_warm": {"color": "#b98052", "accent": "#e0b386", "pattern": "masonry", "roughness": 0.78},
    "stone_dark": {"color": "#7e543a", "accent": "#a87c5c", "pattern": "masonry", "roughness": 0.80},
    "gold_trim": {"color": "#d7a63a", "accent": "#fff0ad", "pattern": "ornate_metal", "roughness": 0.25, "metallic": 0.88},
    "emissive_cyan": {"color": "#36e6ff", "accent": "#ffe48a", "pattern": "rune", "emission": "#35e8ff", "roughness": 0.22, "metallic": 0.25},
    "stone_chip": {"color": "#9b6b4d", "accent": "#c89872", "pattern": "sandstone", "roughness": 0.86},
}


def build_pillar_intact(b, g="intact"):
    carved, warm, sdark, gold, glow, chip = (
        "sandstone_carved", "sandstone_warm", "stone_dark", "gold_trim", "emissive_cyan", "stone_chip",
    )
    # stepped base
    b.add(g, "PillarBase1", box_geo(0, 0, 0.16, 1.96, 1.96, 0.32, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "PillarBase2", box_geo(0, 0, 0.46, 1.58, 1.58, 0.28, 0.05), warm, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "PillarBaseBand", box_geo(0, 0, 0.615, 1.62, 1.62, 0.07, 0.04), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    b.add(g, "PillarBaseMolding", lathe([(0.60, 0.74), (0.70, 0.76), (0.82, 0.58), (0.92, 0.48), (1.00, 0.44)], sides=16),
          carved, smooth=True)
    # shaft with a flared top and curved bulge
    shaft_prof = [
        (0.98, 0.44), (1.12, 0.37), (1.45, 0.325), (1.95, 0.335), (2.50, 0.345), (3.02, 0.325),
        (3.34, 0.37), (3.54, 0.45),
    ]
    b.add(g, "PillarShaft", lathe(shaft_prof, sides=18, exp=2.0), warm, smooth=True)
    # vertical flutes / ribs (8 around the shaft)
    for k in range(8):
        a = TAU * (k + 0.5) / 8.0
        ca, sa = math.cos(a), math.sin(a)
        pts = []
        rr = []
        for i, (zz, r0) in enumerate(shaft_prof):
            rad = r0 * 0.99 + 0.015
            pts.append(V(ca * rad, sa * rad, zz))
            rr.append(0.045 if 0 < i < len(shaft_prof) - 1 else 0.03)
        b.add(g, f"PillarFlute{k}", tube(pts, rr, sides=7, samples=14, ref=(0, 0, 1)), carved, smooth=True)
    # carved rings and glowing rune band
    for k, (zz, rr, tn, zone) in enumerate((
        (0.98, 0.455, 0.060, gold), (1.16, 0.385, 0.050, sdark), (1.95, 0.372, 0.072, gold),
        (2.04, 0.376, 0.048, glow), (2.12, 0.376, 0.048, glow), (3.02, 0.360, 0.058, sdark), (3.34, 0.416, 0.060, gold),
    )):
        b.add(g, f"PillarRing{k}", torus(V(0, 0, zz), rr, tn, 28, 8, "Z"), zone, smooth=True)
    # glowing rune medallions front and back
    for sy, nm in ((-1, "Front"), (1, "Back")):
        for k, ang in enumerate((-28, 28)):
            c = V(0.0, sy * 0.355, 2.54)
            c2 = c + V(math.sin(math.radians(ang)) * 0.0 + (k - 0.5) * 0.14, sy * 0.025, 0.0)
            plate_g = unit_plate(c2, 0.17, 0.30, 0.06, outline=[(0.0, -0.5), (0.46, -0.06), (0.26, 0.5), (-0.26, 0.5), (-0.46, -0.06)],
                            plane="XZ", rot=(0.0, 0.0, math.radians(ang * 0.0 + (10 if k == 0 else -10))))
            b.add(g, f"PillarMedallionFrame.{nm}{k}", plate_g, gold, smooth=True, mods=[("BEVEL", 0.02, 2)])
            inner = unit_plate(c2 + V(0.0, sy * 0.03, 0.0), 0.11, 0.21, 0.055, outline=[(0.0, -0.5), (0.46, -0.06), (0.26, 0.5), (-0.26, 0.5), (-0.46, -0.06)],
                          plane="XZ")
            b.add(g, f"PillarMedallionGlow.{nm}{k}", inner, glow, smooth=False)
    # capital
    b.add(g, "PillarCapital", lathe([(3.52, 0.45), (3.62, 0.57), (3.74, 0.65), (3.83, 0.59), (3.89, 0.64)], sides=18),
          carved, smooth=True)
    b.add(g, "PillarCapitalRing", torus(V(0, 0, 3.72), 0.60, 0.075, 28, 8, "Z"), gold, smooth=True)
    # four volute brackets
    for k in range(4):
        a = TAU * k / 4.0 + math.pi * 0.25
        ca, sa = math.cos(a), math.sin(a)
        c = V(ca * 0.60, sa * 0.60, 3.86)
        bg = ellipsoid(c, (0.20, 0.20, 0.18), sides=10, rings=5, exp=1.6)
        b.add(g, f"PillarVolute{k}", bg, gold, smooth=True)
    b.add(g, "PillarAbacus", box_geo(0, 0, 4.04, 1.58, 1.58, 0.26, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "PillarAbacusGold", box_geo(0, 0, 4.14, 1.64, 1.64, 0.07, 0.04), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    # lotus cushion + finial
    b.add(g, "PillarLotus", lathe([(4.18, 0.44), (4.25, 0.48), (4.34, 0.36), (4.46, 0.23), (4.58, 0.12), (4.66, 0.03)],
                                  sides=16), carved, smooth=True)
    b.add(g, "PillarFinial", finial_geo(0, 0, 4.64, 0.15), gold, smooth=True)


def build_destructible_pillar(out_dir):
    clear_scene()
    b = StaticBuilder("DestructiblePillar", PILLAR_ZONES, seed=4403, emission_strength=2.6, texture_prefix="CityPillarAtlas")
    # intact version
    build_pillar_intact(b, "intact")
    # volumetric convex primitives describing the pillar for Voronoi splitting
    prims = [
        {"poly": make_box(0, 0, 0.16, 1.96, 1.96, 0.32), "zone": "stone_dark"},
        {"poly": make_box(0, 0, 0.46, 1.58, 1.58, 0.28), "zone": "sandstone_warm"},
        {"poly": make_frustum(16, 0.74, 0.44, 0.60, 1.00), "zone": "sandstone_carved"},
        {"poly": make_frustum(16, 0.44, 0.33, 1.00, 1.60), "zone": "sandstone_warm"},
        {"poly": make_frustum(16, 0.33, 0.335, 1.60, 2.10), "zone": "sandstone_carved"},
        {"poly": make_frustum(16, 0.335, 0.345, 2.10, 2.60), "zone": "sandstone_warm"},
        {"poly": make_frustum(16, 0.345, 0.325, 2.60, 3.10), "zone": "sandstone_carved"},
        {"poly": make_frustum(16, 0.325, 0.45, 3.10, 3.54), "zone": "sandstone_warm"},
        {"poly": make_frustum(16, 0.45, 0.64, 3.54, 3.90), "zone": "sandstone_carved"},
        {"poly": make_box(0, 0, 4.04, 1.58, 1.58, 0.26), "zone": "stone_dark"},
        {"poly": make_frustum(14, 0.44, 0.04, 4.18, 4.68), "zone": "gold_trim"},
    ]
    seeds = [
        V(-0.16, 0.12, 0.46), V(0.20, -0.10, 0.92), V(-0.12, -0.16, 1.42), V(0.16, 0.12, 1.94),
        V(-0.18, 0.06, 2.42), V(0.14, -0.12, 2.92), V(0.02, 0.15, 3.52), V(0.04, -0.04, 4.24),
    ]
    cells = voronoi_cells(prims, seeds)
    chunk_locations = []
    for ci, cell in enumerate(cells):
        group = f"chunk_{ci + 1:02d}"
        if not cell:
            # Safety fallback: tiny chip so the roster still has 8 destructible bodies.
            g = ellipsoid(V(0, 0, 0.1), (0.15, 0.15, 0.12), sides=8, rings=4)
            b.add(group, f"Chunk{ci + 1}_chip", g, "stone_chip", smooth=False)
            centroid = V(0, 0, 0.2)
            chunks_geoms = []
        else:
            mn, mx = polys_bounds(cell)
            centroid = (mn + mx) * 0.5
            chunks_geoms = polys_to_geometries(cell, centroid)
            for pi, (local, faces, uvs, zone) in enumerate(chunks_geoms):
                b.add(group, f"Chunk{ci + 1}_piece{pi}", (local, faces, uvs), zone, smooth=False,
                      mods=[("BEVEL", 0.016, 1, 32.0)])
        loc = (3.25 + centroid.x * 2.15, centroid.y * 2.15, 0.35 + centroid.z * 1.30)
        chunk_locations.append(loc)
    b.join_group("intact", "pillar_intact", location=(-2.85, 0.0, 0.0))
    for ci in range(8):
        b.join_group(f"chunk_{ci + 1:02d}", f"pillar_chunk_{ci + 1:02d}", location=chunk_locations[ci])
    return b.export(os.path.join(out_dir, "destructible_pillar.glb"))


# ---------------------------------------------------------------------------
# 4. City Props (arches, lanterns, market stalls, boulders)
# ---------------------------------------------------------------------------

PROP_ZONES = {
    "wood": {"color": "#5a3924", "accent": "#90603c", "pattern": "wood", "roughness": 0.72},
    "wood_light": {"color": "#8a5c38", "accent": "#bd8a5a", "pattern": "wood", "roughness": 0.70},
    "fabric_red": {"color": "#a52c2c", "accent": "#ecc96c", "pattern": "stripes", "roughness": 0.76},
    "fabric_teal": {"color": "#176e78", "accent": "#ecc96c", "pattern": "stripes", "roughness": 0.76},
    "fabric_gold": {"color": "#c99a32", "accent": "#f5e3a8", "pattern": "stripes", "roughness": 0.74},
    "gold_trim": {"color": "#d6a33a", "accent": "#fff0ad", "pattern": "ornate_metal", "roughness": 0.26, "metallic": 0.88},
    "iron": {"color": "#2a2c36", "accent": "#5c6072", "pattern": "metal", "roughness": 0.36, "metallic": 0.80},
    "sandstone": {"color": "#c58d5c", "accent": "#ebc291", "pattern": "masonry", "roughness": 0.74},
    "sandstone_dark": {"color": "#8b5c40", "accent": "#bb8c65", "pattern": "carved", "roughness": 0.78},
    "emissive_warm": {"color": "#ffb347", "accent": "#ffe9a8", "pattern": "emissive", "emission": "#ffaf3a", "roughness": 0.25, "metallic": 0.15},
    "emissive_cool": {"color": "#3ce8ff", "accent": "#d9fdff", "pattern": "emissive", "emission": "#34dcff", "roughness": 0.22, "metallic": 0.20},
    "rock_warm": {"color": "#6f5a4d", "accent": "#a08a75", "pattern": "rock", "roughness": 0.86},
    "rock_dark": {"color": "#3e3a42", "accent": "#6e6977", "pattern": "rock", "roughness": 0.83},
    "leaf": {"color": "#1c7a4a", "accent": "#50c67b", "pattern": "scales", "roughness": 0.58, "metallic": 0.05},
    "terracotta": {"color": "#a85032", "accent": "#d27c52", "pattern": "terracotta", "roughness": 0.72},
    "marble": {"color": "#e6dac0", "accent": "#f6eedc", "pattern": "sandstone", "roughness": 0.55},
}


def build_prop_arch_gate(b, g="prop_arch_gate"):
    sd, sdark, gold, iron, warm, cool, terra, leaf, marble, wood, woodl = (
        "sandstone", "sandstone_dark", "gold_trim", "iron", "emissive_warm", "emissive_cool",
        "terracotta", "leaf", "marble", "wood", "wood_light",
    )
    # stepped pillar plinths
    for sx, nm in ((1, "L"), (-1, "R")):
        x = sx * 1.78
        b.add(g, f"ArchPlinth1.{nm}", box_geo(x, 0, 0.16, 1.15, 1.15, 0.32, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
        b.add(g, f"ArchPlinth2.{nm}", box_geo(x, 0, 0.46, 0.88, 0.88, 0.28, 0.05), sd, smooth=False, mods=[("BEVEL", 0.05, 2)])
        b.add(g, f"ArchPlinthGold.{nm}", box_geo(x, 0, 0.62, 0.92, 0.92, 0.08, 0.04), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
        b.add(g, f"ArchColumn.{nm}", pillar_geo(x, 0, 0.66, 3.46, 0.275, sides=14, flutes=8), sd, smooth=True)
        b.add(g, f"ArchColumnCap.{nm}", box_geo(x, 0, 4.24, 0.86, 0.86, 0.26, 0.06), gold, smooth=False, mods=[("BEVEL", 0.05, 2)])
        b.add(g, f"ArchColumnCapStone.{nm}", box_geo(x, 0, 4.44, 1.04, 1.04, 0.18, 0.05), sdark, smooth=False, mods=[("BEVEL", 0.04, 2)])
        b.add(g, f"ArchColumnFinial.{nm}", finial_geo(x, 0, 4.53, 0.20), gold, smooth=True)
        # column medallion + hanging pennant
        b.add(g, f"ArchColumnMedallion.{nm}", torus(V(x, -0.305, 3.16), 0.22, 0.065, 18, 6, "Y"), gold, smooth=True)
        b.add(g, f"ArchColumnMedallionCore.{nm}", ellipsoid(V(x, -0.285, 3.16), (0.16, 0.08, 0.16), sides=9, rings=5), terra, smooth=True)
        b.add(g, f"ArchPennant.{nm}", flat_ribbon([V(x + sx * 0.05, -0.32, 2.72), V(x + sx * 0.22, -0.30, 2.25), V(x + sx * 0.28, -0.26, 1.72)],
                                                  [0.10, 0.16, 0.03], 0.035, normal_hint=(0, 1, 0), sides=6, samples=8),
              "fabric_red" if sx > 0 else "fabric_teal", smooth=True)
    # great cusped arch
    pts_outer = half_arch_points(V(0.0, 0.0, 4.12), 3.42, 0.0, segments=14, plane="XZ", rise=1.28)
    b.add(g, "ArchOuter", tube(pts_outer, [0.25] * len(pts_outer), sides=12, samples=24, ref=(0, 1, 0)), sdark, smooth=True)
    b.add(g, "ArchOuterCarving", tube([p + V(0, -0.20, 0) for p in pts_outer], [0.085] * len(pts_outer), sides=8, samples=22, ref=(0, 1, 0)),
          sd, smooth=True)
    pts_inner = half_arch_points(V(0.0, -0.23, 4.12), 2.94, 0.0, segments=14, plane="XZ", rise=1.07)
    b.add(g, "ArchInnerGold", tube(pts_inner, [0.075] * len(pts_inner), sides=8, samples=22, ref=(0, 1, 0)), gold, smooth=True)
    # keystone and crest
    b.add(g, "ArchKeystone", plate(V(0.0, -0.10, 5.44), 0.62, 0.74, 0.34, outline=shield_outline(0.62, 0.74, 0.22), plane="XZ", front_scale=0.86),
          gold, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "ArchKeystoneGem", ellipsoid(V(0.0, -0.31, 5.46), (0.17, 0.08, 0.22), sides=10, rings=5, exp=1.5), cool, smooth=True)
    # top pavilion / small pediment with dome
    b.add(g, "ArchCrestBase", box_geo(0, 0, 5.86, 2.40, 1.12, 0.24, 0.06), sdark, smooth=False, mods=[("BEVEL", 0.05, 2)])
    b.add(g, "ArchCrestGold", box_geo(0, 0, 5.74, 2.46, 1.18, 0.09, 0.05), gold, smooth=False, mods=[("BEVEL", 0.03, 1)])
    add_dome(b, g, "ArchCrestDome", 0.0, 0.0, 5.94, 0.64, terra, gold, gold)
    for sx, nm in ((1, "L"), (-1, "R")):
        b.add(g, f"ArchCrestPot.{nm}", lathe([(5.86, 0.16), (5.98, 0.25), (6.14, 0.20), (6.24, 0.10), (6.32, 0.16)], sides=10, cx=sx * 0.88, cy=0),
              gold, smooth=True)
    # hanging lanterns and side garlands
    add_lantern(b, g, "ArchLanternCenter", V(0.0, -0.05, 3.68), size=0.62, bulb_zone=warm, frame_zone=iron, gold=gold, chain_links=2)
    add_lantern(b, g, "ArchLanternSideL", V(-0.92, -0.14, 4.02), size=0.36, bulb_zone=warm, frame_zone=iron, gold=gold, chain_links=1)
    add_lantern(b, g, "ArchLanternSideR", V(0.92, -0.14, 4.02), size=0.36, bulb_zone=warm, frame_zone=iron, gold=gold, chain_links=1)
    # leafy vines winding around the left column
    vine_pts = []
    for i in range(12):
        a = i * 1.1
        z = 1.0 + i * 0.24
        vine_pts.append(V(-1.78 + math.cos(a) * 0.34, math.sin(a) * 0.34, z))
    b.add(g, "ArchVine", tube(vine_pts, [0.05] * len(vine_pts), sides=6, samples=24), leaf, smooth=True)
    for i in range(8):
        p = vine_pts[1 + i]
        b.add(g, f"ArchVineLeaf{i}", ellipsoid(p + V(0.10 * (1 if i % 2 else -1), -0.10, 0.04), (0.14, 0.08, 0.20), sides=7, rings=4),
              leaf, smooth=True)


def build_prop_lantern_a(b, g="prop_lantern_a"):
    iron, gold, warm = "iron", "gold_trim", "emissive_warm"
    # ornate floor pedestal
    b.add(g, "StandBase1", lathe([(0.0, 0.44), (0.10, 0.48), (0.22, 0.38), (0.32, 0.20)], sides=14), iron, smooth=True)
    b.add(g, "StandBaseGold", torus(V(0, 0, 0.12), 0.45, 0.055, 22, 7, "Z"), gold, smooth=True)
    b.add(g, "StandStem", lathe([(0.30, 0.14), (0.46, 0.10), (0.86, 0.085), (1.20, 0.10), (1.46, 0.15), (1.62, 0.30)],
                                sides=12), gold, smooth=True)
    for k, zz in enumerate((0.62, 0.98, 1.32)):
        b.add(g, f"StandRing{k}", torus(V(0, 0, zz), 0.13 + 0.02 * k, 0.05, 16, 6, "Z"), iron, smooth=True)
    # curved side arms with miniature lanterns
    for sx, nm in ((1, "L"), (-1, "R")):
        arm = [V(sx * 0.10, 0, 1.38), V(sx * 0.36, 0, 1.48), V(sx * 0.56, 0, 1.62), V(sx * 0.60, 0, 1.82)]
        b.add(g, f"StandArm.{nm}", tube(arm, [0.055, 0.05, 0.045, 0.04], sides=8, samples=10), gold, smooth=True)
        add_lantern(b, g, f"StandMiniLantern.{nm}", V(sx * 0.60, 0.0, 1.58), size=0.25, bulb_zone=warm, frame_zone=iron, gold=gold)
    add_lantern(b, g, "StandLantern", V(0.0, 0.0, 1.72), size=0.70, bulb_zone=warm, frame_zone=iron, gold=gold)
    # little crown finial on top of lantern
    b.add(g, "StandCrown", lathe([(2.78, 0.10), (2.84, 0.20), (2.92, 0.12), (3.02, 0.04), (3.18, 0.012)], sides=10), gold, smooth=True)


def build_prop_lantern_b(b, g="prop_lantern_b"):
    iron, gold, cool, gold_f = "iron", "gold_trim", "emissive_cool", "fabric_gold"
    # heavier hanging lantern with long chain and halo crown
    add_lantern(b, g, "HangLantern", V(0.0, 0.0, 1.08), size=0.86, bulb_zone=cool, frame_zone=iron, gold=gold, chain_links=3)
    # halo crown above lantern
    b.add(g, "HangHalo", torus(V(0, 0, 2.38), 0.56, 0.065, 28, 8, "Z"), gold, smooth=True)
    b.add(g, "HangHaloInner", torus(V(0, 0, 2.38), 0.36, 0.04, 22, 7, "Z"), iron, smooth=True)
    for k in range(8):
        a = TAU * k / 8.0
        px, py = math.cos(a) * 0.56, math.sin(a) * 0.56
        b.add(g, f"HangHaloSpike{k}", spike_geom(V(px, py, 2.38), (math.cos(a) * 0.6, math.sin(a) * 0.6, 0.85), 0.40, 0.065,
                                                 curve=(0, 0, 0.08), sides=7, segments=3), gold, smooth=True)
    # hanging tassel curtains / charms
    for k in range(6):
        a = TAU * k / 6.0
        px, py = math.cos(a) * 0.44, math.sin(a) * 0.44
        pts = [V(px, py, 0.82), V(px * 1.08, py * 1.08, 0.56), V(px * 1.14, py * 1.14, 0.24)]
        b.add(g, f"HangTassel{k}", tube(pts, [0.045, 0.055, 0.018], sides=7, samples=7), gold if k % 2 == 0 else gold_f, smooth=True)
        b.add(g, f"HangCharm{k}", ellipsoid(V(px * 1.14, py * 1.14, 0.20), (0.075, 0.075, 0.11), sides=8, rings=4), cool if k % 3 == 0 else gold, smooth=True)


def build_prop_market_stall(b, g, variant=0):
    wood, woodl, fred, fteal, fgold, gold, terracotta, leaf, marble, iron, cool, warm = (
        "wood", "wood_light", "fabric_red", "fabric_teal", "fabric_gold", "gold_trim",
        "terracotta", "leaf", "marble", "iron", "emissive_cool", "emissive_warm",
    )
    awning_zone = fred if variant == 0 else fteal
    valance_zone = fgold if variant == 0 else fred
    drape_zone = fteal if variant == 0 else gold
    # layout: front = -Y
    fx, bx = 1.52, 1.42
    front_y, back_y = -0.96, 0.86
    front_h, back_h = 2.34, 2.82
    # corner posts
    for nm, px, py, ph in (("FL", -fx, front_y, front_h), ("FR", fx, front_y, front_h),
                            ("BL", -bx, back_y, back_h), ("BR", bx, back_y, back_h)):
        b.add(g, f"StallPost{nm}", tube([V(px, py, 0.0), V(px, py, ph * 0.55), V(px, py, ph)], [0.085, 0.078, 0.070],
                                        sides=8, samples=7), wood, smooth=True)
        b.add(g, f"StallPostFoot{nm}", lathe([(0.0, 0.15), (0.10, 0.16), (0.18, 0.10)], sides=9, cx=px, cy=py), iron, smooth=True)
        b.add(g, f"StallPostCap{nm}", ellipsoid(V(px, py, ph + 0.06), (0.10, 0.10, 0.11), sides=8, rings=4), gold, smooth=True)
    # cross beams
    for nm, p0, p1 in (("FrontTop", V(-fx, front_y, front_h - 0.06), V(fx, front_y, front_h - 0.06)),
                        ("BackTop", V(-bx, back_y, back_h - 0.06), V(bx, back_y, back_h - 0.06))):
        b.add(g, f"StallBeam{nm}", tube([p0, p0.lerp(p1, 0.5), p1], [0.06, 0.065, 0.06], sides=8, samples=7), wood, smooth=True)
    for sx, nm in ((1, "L"), (-1, "R")):
        p0 = V(sx * fx, front_y, front_h - 0.06)
        p1 = V(sx * bx, back_y, back_h - 0.06)
        b.add(g, f"StallBeamSide.{nm}", tube([p0, p0.lerp(p1, 0.5), p1], [0.055, 0.06, 0.055], sides=8, samples=7), wood, smooth=True)
        # diagonal brace
        b.add(g, f"StallBrace.{nm}", tube([V(sx * fx, front_y, front_h * 0.62), V(sx * bx, back_y, back_h * 0.84)],
                                          [0.04, 0.04], sides=7, samples=5), wood, smooth=True)
    # sloped striped awning with scalloped valance
    sign = 1.0 if variant == 0 else 1.0
    awn = [V(0, back_y + 0.12, back_h + 0.10), V(0, 0.22, back_h + 0.04), V(0, -0.52, (back_h + front_h) * 0.5 + 0.12),
           V(0, -1.06, front_h + 0.06), V(0, -1.20, front_h - 0.14)]
    widths = [1.58, 1.72, 1.84, 1.86, 1.76]
    b.add(g, "StallAwning", flat_ribbon(awn, widths, 0.06, normal_hint=(0, 0, 1), sides=8, samples=14, exp=3.0), awning_zone, smooth=True)
    val = [V(0, -1.16, front_h - 0.10), V(0, -1.22, front_h - 0.26), V(0, -1.20, front_h - 0.40)]
    b.add(g, "StallValance", flat_ribbon(val, [1.76, 1.82, 1.78], 0.05, normal_hint=(0, 0, 1), sides=8, samples=7, exp=2.0), valance_zone, smooth=True)
    for k, x in enumerate((-1.2, -0.6, 0.0, 0.6, 1.2)):
        b.add(g, f"StallTassel{k}", ellipsoid(V(x, -1.22, front_h - 0.48), (0.06, 0.06, 0.10), sides=8, rings=4), gold, smooth=True)
    # counter + draped cloth
    b.add(g, "StallCounter", box_geo(0, -0.62, 0.47, 3.02, 0.56, 0.94, 0.04), wood, smooth=False, mods=[("BEVEL", 0.04, 2)])
    b.add(g, "StallCounterTop", box_geo(0, -0.64, 0.98, 3.16, 0.74, 0.11, 0.03), woodl, smooth=False, mods=[("BEVEL", 0.03, 2)])
    b.add(g, "StallCounterDrape", box_geo(0, -0.93, 0.72, 2.84, 0.06, 0.48, 0.02), drape_zone, smooth=False)
    b.add(g, "StallCounterTrim", box_geo(0, -0.965, 0.93, 2.88, 0.05, 0.08, 0.02), gold, smooth=False)
    # back shelves
    for k, zz in enumerate((1.22, 1.72, 2.20)):
        b.add(g, f"StallShelf{k}", box_geo(0, back_y - 0.12, zz, 2.74, 0.30, 0.075, 0.025), woodl, smooth=False, mods=[("BEVEL", 0.025, 1)])
    for sx in (-1.34, 0.0, 1.34):
        b.add(g, f"StallShelfPost.{sx}", box_geo(sx, back_y - 0.12, 1.50, 0.085, 0.10, 1.90, 0.025), wood, smooth=False)
    # hanging back banner / carpet for variant 1
    if variant == 1:
        b.add(g, "StallBackBanner", flat_ribbon([V(0, back_y - 0.20, 2.14), V(0, back_y - 0.24, 1.72), V(0, back_y - 0.22, 1.44)],
                                                [1.06, 1.10, 1.02], 0.045, normal_hint=(0, 1, 0), sides=8, samples=8), fgold, smooth=True)
        b.add(g, "StallBackBannerTrim", flat_ribbon([V(0, back_y - 0.24, 1.48), V(0, back_y - 0.25, 1.36), V(0, back_y - 0.23, 1.28)],
                                                    [1.06, 1.06, 0.98], 0.04, normal_hint=(0, 1, 0), sides=8, samples=5), fred, smooth=True)
    # goods on the counter
    goods = [
        ("PotA", -1.18, -0.62, 0.04, 0.20, terracotta), ("JarB", -0.76, -0.62, 0.04, 0.16, marble),
        ("BowlC", -0.34, -0.62, 0.04, 0.22, gold), ("UrnD", 0.16, -0.62, 0.04, 0.19, terracotta),
        ("JarE", 0.62, -0.62, 0.04, 0.17, fteal if variant == 0 else fred), ("PotF", 1.05, -0.62, 0.04, 0.20, gold),
    ]
    for nm, px, py, pz, rr, zone in goods:
        if nm.startswith("Bowl"):
            b.add(g, f"StallGoods{nm}", lathe([(pz, rr * 0.5), (pz + 0.06, rr), (pz + 0.16, rr * 1.12), (pz + 0.20, rr * 0.94)], sides=12, cx=px, cy=py),
                  zone, smooth=True)
            for k in range(4):
                b.add(g, f"StallGoods{nm}Fruit{k}", ellipsoid(V(px + (k - 1.5) * rr * 0.42, py, pz + 0.24 + 0.03 * (k % 2)),
                                                              (rr * 0.28, rr * 0.28, rr * 0.28), sides=8, rings=4), leaf if k % 2 else gold, smooth=True)
        else:
            add_pot(b, g, f"StallGoods{nm}", V(px, py, pz + 0.04), rr, zone, height=rr * 1.75)
    # folded cloth stack and basket on counter
    for k in range(3):
        b.add(g, f"StallClothStack{k}", box_geo(0.40 if variant == 0 else -0.40, -0.78, 1.07 + k * 0.075, 0.46, 0.34, 0.07, 0.025),
              (fred, fgold, fteal)[(k + variant) % 3], smooth=False, mods=[("BEVEL", 0.025, 1)])
    # shelf goods
    for k, (px, pz, rr, zone) in enumerate(((-1.02, 1.225, 0.16, terracotta), (-0.52, 1.225, 0.16, gold), (0.30, 1.225, 0.18, marble),
                                             (0.90, 1.225, 0.15, fteal if variant == 0 else fred), (-0.82, 1.725, 0.17, leaf),
                                             (-0.22, 1.725, 0.18, terracotta), (0.42, 1.725, 0.16, gold), (0.96, 1.725, 0.15, marble),
                                             (-0.48, 2.20, 0.16, gold), (0.18, 2.20, 0.14, terracotta), (0.74, 2.20, 0.15, leaf))):
        add_pot(b, g, f"StallShelfGoods{k}", V(px, back_y - 0.25, pz + 0.04), rr, zone, height=rr * 1.6)
    # hanging lanterns under front beam
    lantern_xs = (-1.06, 0.0, 1.06) if variant == 1 else (-1.20, 1.20)
    for k, lx in enumerate(lantern_xs):
        add_lantern(b, g, f"StallLantern{k}", V(lx, front_y - 0.06, front_h - 0.70), size=0.31,
                    bulb_zone=cool if (variant == 1 and k == 1) else warm, frame_zone=iron, gold=gold, chain_links=1)
    # goods on the ground in front/side
    add_crate(b, g, "StallCrateA", 1.84 if variant == 0 else -1.84, -0.66, 0.24, 0.46, woodl, gold)
    add_crate(b, g, "StallCrateB", 1.82 if variant == 0 else -1.82, -0.16, 0.55, 0.36, wood, gold)
    add_pot(b, g, "StallGroundPot", V(-1.82 if variant == 0 else 1.82, -0.68, 0.0), 0.25, terracotta, height=0.42)


def build_prop_boulder(b, g, variant=0):
    if variant == 0:
        # warm sandstone boulder with gold ore veins
        gmain = boulder_geom(V(0, 0, 0.84), (1.20, 0.95, 0.86), seed=7.3, sides=9, rings=6, roughness=0.25)
        b.add(g, "BoulderMain", gmain, "rock_warm", smooth=False)
        b.add(g, "BoulderSideA", boulder_geom(V(0.95, 0.35, 0.38), (0.58, 0.52, 0.42), seed=12.1, sides=8, rings=5, roughness=0.28),
              "rock_warm", smooth=False)
        b.add(g, "BoulderSideB", boulder_geom(V(-0.86, -0.25, 0.30), (0.48, 0.42, 0.34), seed=3.8, sides=7, rings=5, roughness=0.26),
              "rock_dark", smooth=False)
        # glowing gold veins
        vein_pts = [V(-0.72, -0.70, 0.36), V(-0.30, -0.93, 0.82), V(0.16, -0.88, 0.94), V(0.55, -0.68, 0.72), V(0.82, -0.42, 0.94)]
        b.add(g, "BoulderVeinA", tube(vein_pts, [0.035, 0.05, 0.055, 0.045, 0.03], sides=7, samples=16), "gold_trim", smooth=True)
        vein_pts2 = [V(-0.55, -0.52, 0.42), V(-0.10, -0.74, 0.42), V(0.34, -0.68, 0.38)]
        b.add(g, "BoulderVeinB", tube(vein_pts2, [0.03, 0.045, 0.025], sides=7, samples=12), "gold_trim", smooth=True)
    elif variant == 1:
        # tall dark boulder cluster with glowing mystic crystals
        b.add(g, "BoulderMain", boulder_geom(V(0, 0, 1.30), (0.92, 0.82, 1.24), seed=22.7, sides=9, rings=6, roughness=0.24),
              "rock_dark", smooth=False)
        b.add(g, "BoulderSideA", boulder_geom(V(0.80, 0.12, 0.52), (0.54, 0.50, 0.55), seed=5.1, sides=8, rings=5, roughness=0.28),
              "rock_dark", smooth=False)
        b.add(g, "BoulderSideB", boulder_geom(V(-0.72, -0.24, 0.40), (0.48, 0.44, 0.42), seed=9.9, sides=8, rings=5, roughness=0.26),
              "rock_warm", smooth=False)
        # crystal cluster erupting from the top/front
        for k, (base, direction, length, rad, zone) in enumerate((
            (V(-0.12, -0.25, 2.20), (0.10, -0.20, 1.0), 1.10, 0.20, "emissive_cool"),
            (V(0.20, -0.10, 2.28), (0.36, -0.05, 1.0), 0.80, 0.15, "emissive_cool"),
            (V(-0.34, 0.08, 2.10), (-0.38, 0.12, 1.0), 0.68, 0.14, "emissive_cool"),
            (V(0.02, -0.74, 1.08), (0.02, -0.55, 0.85), 0.72, 0.15, "emissive_cool"),
            (V(-0.42, -0.62, 0.86), (-0.30, -0.45, 0.85), 0.50, 0.11, "emissive_cool"),
        )):
            pts = [base, base + Vector(direction).normalized() * length * 0.55, base + Vector(direction).normalized() * length]
            b.add(g, f"BoulderCrystal{k}", loft_shard(pts, rad), zone, smooth=False)
            b.add(g, f"BoulderCrystalBase{k}", lathe([(base.z - 0.18, rad * 1.45), (base.z - 0.02, rad * 1.15)], sides=6, cx=base.x, cy=base.y),
                  "emissive_cool", smooth=False)
    else:
        # wide layered boulder with gold seams and a small shrub
        b.add(g, "BoulderMain", boulder_geom(V(0, 0, 0.66), (1.46, 1.06, 0.70), seed=31.4, sides=10, rings=6, roughness=0.23),
              "rock_dark", smooth=False)
        b.add(g, "BoulderLayer", boulder_geom(V(-0.28, 0.12, 1.08), (1.00, 0.80, 0.52), seed=14.2, sides=9, rings=5, roughness=0.25),
              "rock_warm", smooth=False)
        b.add(g, "BoulderSideA", boulder_geom(V(1.22, -0.18, 0.36), (0.50, 0.46, 0.38), seed=8.4, sides=8, rings=5, roughness=0.27),
              "rock_warm", smooth=False)
        b.add(g, "BoulderSideB", boulder_geom(V(-1.24, 0.28, 0.32), (0.44, 0.42, 0.34), seed=17.6, sides=7, rings=5, roughness=0.26),
              "rock_dark", smooth=False)
        b.add(g, "BoulderVein", tube([V(-0.82, -0.72, 0.36), V(-0.32, -0.96, 0.62), V(0.22, -0.90, 0.74), V(0.76, -0.56, 0.44)],
                                     [0.035, 0.05, 0.055, 0.03], sides=7, samples=16), "gold_trim", smooth=True)
        # leafy shrub cluster on top
        for k in range(5):
            a = TAU * k / 5.0
            b.add(g, f"BoulderShrub{k}", ellipsoid(V(-0.15 + math.cos(a) * 0.34, 0.08 + math.sin(a) * 0.28, 1.56 + 0.08 * (k % 2)),
                                                   (0.38, 0.34, 0.28), sides=8, rings=5), "leaf", smooth=True)
        b.add(g, "BoulderShrubCore", ellipsoid(V(-0.15, 0.08, 1.60), (0.30, 0.28, 0.25), sides=8, rings=5), "leaf", smooth=True)


def loft_shard(pts, radius, sides=6):
    """Faceted crystal shard with pointed tip."""
    p0, p1, p2 = pts
    d = (p2 - p0).normalized()
    ring1 = []
    ring2 = []
    r1 = radius
    r2 = radius * 0.72
    ref = Vector((0.0, 1.0, 0.0))
    n1 = d.cross(ref)
    if n1.length < 1e-4:
        n1 = d.cross(Vector((1.0, 0.0, 0.0)))
    n1.normalize()
    n2 = d.cross(n1).normalized()
    verts = []
    uvs = []
    for r, c in ((r1, p0), (r2, p1)):
        for j in range(sides):
            a = TAU * j / sides
            verts.append(c + n1 * math.cos(a) * r + n2 * math.sin(a) * r)
            uvs.append((j / sides, 0.15 if r == r1 else 0.7))
    tip_i = len(verts)
    verts.append(p2.copy())
    uvs.append((0.5, 1.0))
    c0 = len(verts)
    verts.append(p0.copy())
    uvs.append((0.5, 0.0))
    faces = []
    for j in range(sides):
        j2 = (j + 1) % sides
        faces.append((c0, j2, j))
        faces.append((j, j2, sides + j2, sides + j))
        faces.append((sides + j, sides + j2, tip_i))
    return verts, faces, uvs


def build_city_props(out_dir):
    clear_scene()
    b = StaticBuilder("CityProps", PROP_ZONES, seed=4504, emission_strength=2.4, texture_prefix="CityPropsAtlas")

    # R8-3-T4: real CC BY 4.0 / CC0 Polyfork kit props replace their primitive
    # equivalents when vendored under assets/cc0_kits/city_modular/.
    from city_kit_lib import kit_prop_installed
    kit_used = {}
    kit_zones = {
        "prop_arch_gate": "sandstone",
        "prop_market_stall_a": "wood",
        "prop_market_stall_b": "wood_light",
        "prop_boulder_a": "rock_warm",
        "prop_boulder_b": "rock_dark",
        "prop_boulder_c": "terracotta",
    }
    for prop_id in ("prop_arch_gate", "prop_market_stall_a", "prop_market_stall_b",
                    "prop_boulder_a", "prop_boulder_b", "prop_boulder_c"):
        kit_obj = kit_prop_installed(
            prop_id,
            atlas=b.atlas,
            material=b.material,
            zone=kit_zones.get(prop_id, "sandstone"),
        )
        if kit_obj is not None:
            b.groups.setdefault(prop_id, []).append(kit_obj)
            kit_used[prop_id] = True

    if "prop_arch_gate" not in kit_used:
        build_prop_arch_gate(b, "prop_arch_gate")
    build_prop_lantern_a(b, "prop_lantern_a")
    build_prop_lantern_b(b, "prop_lantern_b")
    if "prop_market_stall_a" not in kit_used:
        build_prop_market_stall(b, "prop_market_stall_a", variant=0)
    if "prop_market_stall_b" not in kit_used:
        build_prop_market_stall(b, "prop_market_stall_b", variant=1)
    if "prop_boulder_a" not in kit_used:
        build_prop_boulder(b, "prop_boulder_a", variant=0)
    if "prop_boulder_b" not in kit_used:
        build_prop_boulder(b, "prop_boulder_b", variant=1)
    if "prop_boulder_c" not in kit_used:
        build_prop_boulder(b, "prop_boulder_c", variant=2)
    layout = {
        "prop_arch_gate": (-6.05, 2.35, 0.0),
        "prop_market_stall_a": (-0.95, 2.25, 0.0),
        "prop_market_stall_b": (2.70, 2.25, 0.0),
        "prop_lantern_a": (6.35, 2.20, 0.0),
        "prop_lantern_b": (-6.05, -2.55, 0.0),
        "prop_boulder_a": (-3.20, -2.40, 0.0),
        "prop_boulder_b": (-0.15, -2.25, 0.0),
        "prop_boulder_c": (3.55, -2.55, 0.0),
    }
    for group_name, loc in layout.items():
        b.join_group(group_name, group_name, location=loc)
    return b.export(os.path.join(out_dir, "city_props.glb"))


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    argv = sys.argv
    after = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=os.path.join(ROOT, "build", "raw"))
    parser.add_argument("--only", default="all")
    ns, _ = parser.parse_known_args(after)
    os.makedirs(ns.out, exist_ok=True)
    if ns.only in ("all", "temple_spire"):
        build_temple_spire(ns.out)
    if ns.only in ("all", "city_blocks"):
        build_city_blocks(ns.out)
    if ns.only in ("all", "destructible_pillar"):
        build_destructible_pillar(ns.out)
    if ns.only in ("all", "city_props"):
        build_city_props(ns.out)


if __name__ == "__main__":
    main()



