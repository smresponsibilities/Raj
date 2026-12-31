"""Deterministic 1024 px PBR texture atlas and Principled BSDF material wiring.

Blender procedural shader nodes do not survive glTF export, so every asset gets
a single packed 1024x1024 texture atlas (Albedo / ORM / Normal / Emissive) wired
into a standard Principled BSDF. Each atlas tile is a named material zone; mesh
UVs are mapped into those tiles by AssetBuilder.
"""

import os
import math
import numpy as np
import bpy

TAU = math.pi * 2.0


def _hex_rgb(value):
    if isinstance(value, str):
        s = value.strip().lstrip("#")
        if len(s) == 3:
            s = "".join(ch * 2 for ch in s)
        return np.array([int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16)], dtype=np.float32) / 255.0
    if isinstance(value, (tuple, list)):
        v = np.array(value[:3], dtype=np.float32)
        return v / 255.0 if float(np.max(v)) > 1.0 else v
    return np.array([1.0, 1.0, 1.0], dtype=np.float32)


def _mix(a, b, t):
    t = np.clip(t, 0.0, 1.0)
    if np.ndim(t) == 2 and np.ndim(a) == 1:
        t = t[..., None]
    elif np.ndim(t) == 2 and np.ndim(a) == 3:
        t = t[..., None]
    return a * (1.0 - t) + b * t


def _smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _hash2(ix, iy, seed):
    v = np.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123
    return v - np.floor(v)


def value_noise(x, y, fx, fy, seed, periodic_x=True):
    fx_i = max(1, int(round(fx))) if periodic_x else max(1e-3, float(fx))
    fy_f = max(1e-3, float(fy))
    gx = x * fx_i
    gy = y * fy_f
    ix = np.floor(gx)
    iy = np.floor(gy)
    tx = gx - ix
    ty = gy - iy
    sx = tx * tx * (3.0 - 2.0 * tx)
    sy = ty * ty * (3.0 - 2.0 * ty)
    ix0 = ix
    ix1 = ix + 1.0
    if periodic_x:
        ix0 = np.mod(ix0, fx_i)
        ix1 = np.mod(ix1, fx_i)
    n00 = _hash2(ix0, iy, seed)
    n10 = _hash2(ix1, iy, seed)
    n01 = _hash2(ix0, iy + 1.0, seed)
    n11 = _hash2(ix1, iy + 1.0, seed)
    nx0 = n00 * (1.0 - sx) + n10 * sx
    nx1 = n01 * (1.0 - sx) + n11 * sx
    return nx0 * (1.0 - sy) + nx1 * sy


def fbm(x, y, freq, seed, octaves=4, gain=0.5, stretch_x=1.0, stretch_y=1.0, periodic_x=True):
    total = np.zeros_like(x, dtype=np.float32)
    amp = 1.0
    norm = 0.0
    f = float(freq)
    for o in range(octaves):
        fx = max(1, int(round(f * stretch_x)))
        fy = max(1.0, f * stretch_y)
        total += amp * value_noise(x, y, fx, fy, seed + o * 17.13, periodic_x=periodic_x)
        norm += amp
        amp *= gain
        f *= 2.0
    return total / max(1e-6, norm)


def _grid(ts):
    xs = np.linspace(0.0, 1.0, ts, endpoint=False, dtype=np.float32) + 0.5 / ts
    u, v = np.meshgrid(xs, xs)
    return u, v


def _scale_pattern(u, v, cols, rows):
    row_f = np.floor(v * rows)
    u_shift = u * cols + 0.5 * np.mod(row_f, 2.0)
    cu = u_shift - np.floor(u_shift) - 0.5
    cv = v * rows - row_f - 0.5
    d = np.sqrt((cu * 1.7) ** 2 + (cv * 1.35) ** 2)
    rim = np.exp(-((d - 0.52) / 0.10) ** 2)
    dome = np.clip(1.0 - d * 1.2, 0.0, 1.0)
    return rim, dome


def _crack_mask(u, v, seed, freq=5):
    n1 = value_noise(u, v, freq, freq, seed)
    n2 = value_noise(u, v, freq * 2, freq * 2, seed + 5.7)
    n3 = value_noise(u, v, freq * 4, freq * 4, seed + 11.3)
    field = np.abs(n1 + 0.5 * n2 + 0.25 * n3 - 0.875)
    cracks = 1.0 - _smoothstep(0.0, 0.075, field)
    secondary = 1.0 - _smoothstep(0.0, 0.035, np.abs(n2 - 0.5))
    return np.clip(cracks + 0.35 * secondary, 0.0, 1.0)


def _tile_pattern(pattern, u, v, base, accent, seed, roughness, metallic, emission_color):
    ts = u.shape[0]
    n_big = fbm(u, v, 4, seed, octaves=4)
    n_med = fbm(u, v, 9, seed + 31.7, octaves=3)
    n_fine = fbm(u, v, 26, seed + 61.3, octaves=2)
    dark = base * 0.32
    rough = np.full_like(u, float(roughness), dtype=np.float32)
    metal = np.full_like(u, float(metallic), dtype=np.float32)
    height = 0.5 + (n_big - 0.5) * 0.35 + (n_med - 0.5) * 0.20
    albedo = np.clip(base[None, None, :] * (0.78 + 0.42 * n_big[..., None]) + (n_fine[..., None] - 0.5) * 0.08, 0.0, 1.0)
    emis = np.zeros_like(u, dtype=np.float32)
    n_strength = 1.0

    if pattern in ("skin", "cel"):
        # Stylized cel-shaded skin: clean broad form shading, zero waffle noise.
        band = _smoothstep(0.30, 0.72, n_big)
        albedo = base[None, None, :] * (0.88 + 0.16 * band[..., None])
        rim = _smoothstep(0.78, 0.98, n_big)
        albedo = _mix(albedo, accent[None, None, :], rim * 0.35)
        albedo = _mix(albedo, base[None, None, :] * 0.86, np.clip((0.35 - n_med) * 0.4, 0.0, 0.12))
        albedo = np.clip(albedo, 0.0, 1.0)
        rough = np.full_like(u, float(roughness), dtype=np.float32) + (n_med - 0.5) * 0.04
        height = 0.5 + (band - 0.5) * 0.05
        n_strength = 0.35

    elif pattern == "hair":
        # Crisp stylized hair locks: long smooth strands + polished highlight band.
        strands = 0.5 + 0.5 * np.sin(u * TAU * 7.0 + 0.35 * np.sin(v * TAU))
        ridge = _smoothstep(0.45, 0.92, strands)
        highlight = _smoothstep(0.80, 1.0, strands) * np.exp(-((v - 0.62) / 0.24) ** 2)
        albedo = base[None, None, :] * (0.80 + 0.26 * ridge[..., None])
        albedo = _mix(albedo, accent[None, None, :], np.clip(ridge * 0.35 + highlight * 0.55, 0.0, 0.85))
        albedo = np.clip(albedo, 0.0, 1.0)
        rough = np.clip(rough - highlight * 0.18 + (1.0 - ridge) * 0.08, 0.12, 0.95)
        metal = np.clip(metal + highlight * 0.15, 0.0, 1.0)
        height = 0.5 + ridge * 0.12
        n_strength = 0.55

    elif pattern == "fabric":
        folds = np.sin(u * TAU * 3.0 + 0.35 * np.sin(v * TAU))
        fu = np.mod(u * 2.0, 1.0)
        seam_u = 1.0 - _smoothstep(0.0, 0.025, np.minimum(fu, 1.0 - fu))
        albedo = base[None, None, :] * (0.93 + 0.07 * folds[..., None] + 0.05 * (n_big[..., None] - 0.5))
        albedo = _mix(albedo, accent[None, None, :], np.clip(seam_u * 0.4, 0.0, 0.35))
        albedo = np.clip(albedo, 0.0, 1.0)
        rough = np.clip(rough + (n_med - 0.5) * 0.05, 0.35, 1.0)
        height = 0.5 + 0.06 * folds
        n_strength = 0.35

    elif pattern == "stripes":
        count = 8.0
        s = np.mod(u * count, 1.0) < 0.5
        stripe = s.astype(np.float32)
        weave = np.sin(u * TAU * 40.0) * np.sin(v * TAU * 40.0)
        albedo = np.where(stripe[..., None] > 0.5, base[None, None, :], accent[None, None, :])
        albedo = np.clip(albedo * (0.84 + 0.18 * weave[..., None] + 0.10 * (n_big[..., None] - 0.5)), 0.0, 1.0)
        rough = np.clip(rough + 0.1 * weave, 0.3, 1.0)
        height = 0.5 + 0.24 * weave

    elif pattern == "stripes_h":
        count = 6.0
        s = np.mod(v * count, 1.0) < 0.5
        stripe = s.astype(np.float32)
        albedo = np.where(stripe[..., None] > 0.5, base[None, None, :], accent[None, None, :])
        albedo = np.clip(albedo * (0.86 + 0.20 * (n_med[..., None] - 0.5)), 0.0, 1.0)
        rough = np.clip(rough + (n_fine - 0.5) * 0.15, 0.25, 1.0)

    elif pattern == "leather":
        # Smooth stylized leather: soft grain, crisp dark edge, no heavy pores.
        grain = _smoothstep(0.35, 0.75, n_big)
        albedo = _mix(base, accent, grain * 0.30)
        albedo = np.clip(albedo * (0.92 + 0.12 * grain[..., None]), 0.0, 1.0)
        rough = np.clip(rough + (n_med - 0.5) * 0.08, 0.2, 0.95)
        height = 0.5 + (grain - 0.5) * 0.10
        n_strength = 0.45

    elif pattern == "scales":
        rim, dome = _scale_pattern(u, v, 7, 8)
        albedo = _mix(base * 0.55, base, dome)
        albedo = _mix(albedo, accent, np.clip(dome * 0.55 + rim * 0.35, 0.0, 0.85))
        albedo = np.clip(albedo * (0.88 + 0.16 * (n_med[..., None] - 0.5)), 0.0, 1.0)
        rough = np.clip(rough - dome * 0.12 + rim * 0.12, 0.12, 1.0)
        metal = np.clip(metal + rim * 0.12, 0.0, 1.0)
        height = 0.35 + dome * 0.32 - rim * 0.28
        n_strength = 1.5
        if emission_color is not None:
            emis = np.clip(rim * 0.7 + np.exp(-((np.sqrt((u - 0.5) ** 2 + (v - 0.5) ** 2)) / 0.35) ** 2) * 0.15, 0.0, 1.0)

    elif pattern == "rock":
        cracks = _crack_mask(u, v, seed)
        facet = _smoothstep(0.42, 0.58, n_big)
        albedo = _mix(base * 0.82, accent * 0.92, facet * 0.45)
        albedo = np.clip(albedo * (0.94 + 0.10 * n_big[..., None]), 0.0, 1.0)
        albedo = _mix(albedo, dark, cracks * 0.55)
        height = 0.5 + (facet - 0.5) * 0.16 - cracks * 0.12
        rough = np.clip(rough + (facet - 0.5) * 0.14, 0.25, 0.98)
        n_strength = 0.9
        if emission_color is not None:
            albedo = _mix(albedo, emission_color[None, None, :], cracks * 0.85)
            emis = np.clip(cracks * (0.72 + 0.28 * n_med), 0.0, 1.0)
            rough = np.clip(rough - cracks * 0.2, 0.15, 1.0)

    elif pattern == "obsidian":
        ridge = np.abs(fbm(u, v, 5, seed, octaves=3) - 0.5) * 2.0
        facet = _smoothstep(0.18, 0.46, ridge)
        albedo = _mix(base * 0.80, accent * 0.92, facet * 0.35)
        albedo = np.clip(albedo * (0.92 + 0.14 * facet[..., None]), 0.0, 1.0)
        rough = np.clip(rough + (facet - 0.5) * 0.12, 0.2, 0.88)
        height = 0.5 + (facet - 0.5) * 0.12
        n_strength = 0.8
        cracks = _crack_mask(u, v, seed + 3.1, freq=4)
        if emission_color is not None:
            emis = cracks * 0.95
            albedo = _mix(albedo, emission_color[None, None, :] * 1.1, np.clip(cracks * 1.1, 0, 1) * 0.9)

    elif pattern == "magma":
        flows = fbm(u, v, 3, seed, octaves=4, stretch_y=0.6)
        core = _smoothstep(0.34, 0.72, flows)
        albedo = _mix(base, accent, core)
        albedo = _mix(albedo, np.array([1.0, 0.95, 0.65], dtype=np.float32), np.clip(core * 0.45, 0, 1))
        emis = np.clip(0.55 + 0.45 * core + 0.2 * (n_fine - 0.5), 0.0, 1.0)
        rough = np.clip(rough + (n_med - 0.5) * 0.2, 0.15, 1.0)
        height = 0.35 + core * 0.3 + n_med * 0.15

    elif pattern == "flame":
        flows = fbm(u, v, 4, seed, octaves=3, stretch_y=2.0)
        core = _smoothstep(0.3, 0.75, flows)
        albedo = _mix(base, accent, core)
        albedo = _mix(albedo, np.array([1.0, 0.97, 0.7], dtype=np.float32), np.clip(core * 0.5, 0, 1))
        emis = np.clip(0.65 + 0.35 * core, 0.0, 1.0)
        rough = np.full_like(u, 0.35)

    elif pattern in ("metal", "gold"):
        # Clean polished stylized metal with a bright cel highlight band.
        polish = _smoothstep(0.30, 0.72, n_big)
        band = np.exp(-((u + v - 0.85) / 0.22) ** 2)
        albedo = base[None, None, :] * (0.84 + 0.20 * polish[..., None])
        albedo = _mix(albedo, accent[None, None, :], np.clip(polish * 0.35 + band * 0.45, 0.0, 0.85))
        albedo = np.clip(albedo, 0.0, 1.0)
        rough = np.clip(rough + (polish - 0.5) * 0.10, 0.06, 0.95)
        height = 0.5 + (polish - 0.5) * 0.06
        n_strength = 0.45

    elif pattern == "ornate_metal":
        polish = _smoothstep(0.30, 0.72, n_big)
        swirl = np.sin(u * TAU * 6.0 + 0.6 * np.sin(v * TAU * 4.0)) + np.sin(v * TAU * 6.0 + 0.6 * np.cos(u * TAU * 4.0))
        filigree = _smoothstep(0.55, 0.95, swirl)
        albedo = base[None, None, :] * (0.86 + 0.18 * polish[..., None])
        albedo = _mix(albedo, accent[None, None, :], filigree * 0.85)
        albedo = _mix(albedo, dark, (1.0 - filigree) * 0.28)
        rough = np.clip(rough + (1.0 - filigree) * 0.12, 0.08, 0.9)
        metal = np.clip(metal - (1.0 - filigree) * 0.18, 0.0, 1.0)
        height = 0.45 + filigree * 0.28
        n_strength = 1.0

    elif pattern in ("sandstone", "stone"):
        grain = fbm(u, v, 16, seed + 9.1, octaves=3)
        speck = (value_noise(u, v, 48, 48, seed + 3.7) > 0.83).astype(np.float32)
        albedo = _mix(base, accent, np.clip((n_big - 0.5) * 0.7 + (grain - 0.5) * 0.5, 0.0, 0.65))
        albedo = np.clip(albedo * (0.88 + 0.16 * grain[..., None]) - speck[..., None] * 0.06, 0.0, 1.0)
        rough = np.clip(rough + (grain - 0.5) * 0.18, 0.35, 0.98)
        height = 0.5 + (grain - 0.5) * 0.24 + (n_big - 0.5) * 0.14

    elif pattern == "masonry":
        rows = 7.0
        cols = 4.0
        row = np.floor(v * rows)
        uu = u * cols + 0.5 * np.mod(row, 2.0)
        fu = uu - np.floor(uu)
        fv = v * rows - row
        seam_u = 1.0 - _smoothstep(0.0, 0.055, np.minimum(fu, 1.0 - fu))
        seam_v = 1.0 - _smoothstep(0.0, 0.055, np.minimum(fv, 1.0 - fv))
        seam = np.clip(np.maximum(seam_u, seam_v), 0.0, 1.0)
        block_id = _hash2(np.floor(uu), row, seed)
        albedo = base[None, None, :] * (0.78 + 0.35 * block_id[..., None]) * (0.9 + 0.2 * n_med[..., None])
        albedo = _mix(albedo, accent, np.clip((n_big - 0.58) * 1.0, 0.0, 0.35))
        albedo = _mix(albedo, dark, seam * 0.7)
        rough = np.clip(rough + (n_med - 0.5) * 0.2, 0.4, 0.98)
        height = 0.55 + (n_med - 0.5) * 0.2 - seam * 0.35
        n_strength = 1.7

    elif pattern == "terracotta":
        bands = np.sin(v * TAU * 10.0)
        albedo = np.clip(base[None, None, :] * (0.82 + 0.18 * n_med[..., None] + 0.08 * bands[..., None]), 0.0, 1.0)
        albedo = _mix(albedo, accent, np.clip((n_big - 0.62) * 1.2, 0.0, 0.4))
        rough = np.clip(rough + (n_fine - 0.5) * 0.16, 0.45, 0.98)
        height = 0.5 + 0.22 * bands + (n_fine - 0.5) * 0.15
        n_strength = 1.6

    elif pattern == "wood":
        grain = fbm(u, v, 7, seed, octaves=3, stretch_x=3.0, stretch_y=0.25)
        rings = np.sin((v * 22.0 + grain * 2.4) * TAU * 0.5)
        grooves = _smoothstep(0.55, 0.95, np.abs(rings))
        albedo = _mix(base, accent, np.clip(grain * 0.8, 0.0, 0.8))
        albedo = _mix(albedo, dark, grooves * 0.45)
        rough = np.clip(rough + (grain - 0.5) * 0.2, 0.35, 0.95)
        height = 0.5 + (grain - 0.5) * 0.25 - grooves * 0.18

    elif pattern == "feather":
        barb = np.sin((v * 30.0 + np.abs(u - 0.5) * 10.0) * TAU)
        sheen = fbm(u, v, 6, seed, octaves=3, stretch_x=0.5, stretch_y=1.5)
        albedo = np.clip(base[None, None, :] * (0.72 + 0.34 * sheen[..., None] + 0.10 * barb[..., None]), 0.0, 1.0)
        albedo = _mix(albedo, accent, np.clip((sheen - 0.45) * 0.9, 0.0, 0.7))
        rough = np.clip(rough + (sheen - 0.5) * 0.3, 0.18, 0.9)
        height = 0.5 + 0.18 * barb + (sheen - 0.5) * 0.2
        n_strength = 1.5

    elif pattern == "eye_spot":
        cu = (u - 0.5) / 0.44
        cv = (v - 0.5) / 0.44
        r = np.sqrt(cu * cu + cv * cv)
        outer = _smoothstep(0.62, 0.95, r)
        ring = _smoothstep(0.42, 0.6, r) * (1.0 - _smoothstep(0.7, 0.86, r))
        inner = _smoothstep(0.24, 0.42, r) * (1.0 - _smoothstep(0.46, 0.6, r))
        pupil = 1.0 - _smoothstep(0.14, 0.24, r)
        albedo = np.zeros((ts, ts, 3), dtype=np.float32) + accent[None, None, :] * 0.5
        albedo = _mix(albedo, base, outer)
        albedo = _mix(albedo, accent, ring)
        albedo = _mix(albedo, np.array([0.95, 0.75, 0.20], dtype=np.float32), inner * 0.85)
        albedo = _mix(albedo, np.array([0.05, 0.04, 0.10], dtype=np.float32), pupil)
        emis = np.clip(ring * 0.75 + inner * 0.9, 0.0, 1.0)
        rough = np.clip(0.35 + outer * 0.2, 0.15, 0.9)
        metal = ring * 0.25
        height = 0.5 + pupil * 0.2 - ring * 0.1
        albedo = np.clip(albedo, 0.0, 1.0)
        n_strength = 0.6

    elif pattern == "eye":
        cu = (u - 0.5) / 0.5
        cv = (v - 0.5) / 0.5
        r = np.sqrt(cu * cu + cv * cv)
        iris = 1.0 - _smoothstep(0.50, 0.62, r)
        pupil = 1.0 - _smoothstep(0.20, 0.30, r)
        albedo = np.zeros((ts, ts, 3), dtype=np.float32) + base[None, None, :]
        albedo = _mix(albedo, accent, iris)
        albedo = _mix(albedo, np.array([0.02, 0.02, 0.03], dtype=np.float32), pupil)
        emis = iris * (0.85 if emission_color is not None else 0.0)
        rough = np.clip(0.18 + iris * 0.15, 0.05, 0.6)
        metal = 0.0
        height = 0.5 - pupil * 0.2
        n_strength = 0.5

    elif pattern == "lens":
        refl = np.exp(-((v - 0.68) / 0.12) ** 2) * 0.9 + np.exp(-((u - 0.28) / 0.09) ** 2) * 0.4
        refl += 0.25 * _smoothstep(0.2, 0.9, v)
        albedo = _mix(base, accent, np.clip(refl, 0.0, 0.95))
        albedo = _mix(albedo, np.array([0.95, 0.98, 1.0], dtype=np.float32), np.clip(refl - 0.7, 0, 0.3))
        rough = np.full_like(u, 0.06)
        metal = np.full_like(u, 0.92)
        height = np.full_like(u, 0.5)
        n_strength = 0.25

    elif pattern == "lattice":
        gw = 6.0
        fu = np.mod(u * gw, 1.0)
        fv = np.mod(v * gw * 1.5, 1.0)
        bar = np.maximum(
            1.0 - _smoothstep(0.0, 0.14, np.minimum(fu, 1.0 - fu)),
            1.0 - _smoothstep(0.0, 0.14, np.minimum(fv, 1.0 - fv)),
        )
        diamond = np.abs(np.mod(u * 4.0 + v * 4.0, 1.0) - 0.5) + np.abs(np.mod(u * 4.0 - v * 4.0, 1.0) - 0.5)
        lattice = _smoothstep(0.34, 0.44, diamond)
        mask = np.clip(1.0 - lattice, 0.0, 1.0)
        albedo = _mix(base, accent, mask)
        emis = mask * (0.7 + 0.3 * mask)
        rough = np.full_like(u, 0.42)
        metal = lattice * 0.4
        height = 0.5 + mask * 0.2 - lattice * 0.2
        n_strength = 1.2

    elif pattern == "dial":
        cu = (u - 0.5) * 2.0
        cv = (v - 0.5) * 2.0
        r = np.sqrt(cu * cu + cv * cv)
        ang = np.arctan2(cv, cu)
        rings = np.exp(-((r - 0.35) / 0.045) ** 2) + np.exp(-((r - 0.62) / 0.055) ** 2) + np.exp(-((r - 0.88) / 0.04) ** 2)
        spokes = (np.cos(ang * 12.0) > 0.82).astype(np.float32) * _smoothstep(0.25, 0.36, r) * (1.0 - _smoothstep(0.84, 0.95, r))
        ticks = (np.cos(ang * 24.0) > 0.92).astype(np.float32) * _smoothstep(0.66, 0.72, r) * (1.0 - _smoothstep(0.80, 0.86, r))
        glyphs = (np.sin(ang * 8.0 + r * 12.0) > 0.3).astype(np.float32) * _smoothstep(0.42, 0.48, r) * (1.0 - _smoothstep(0.54, 0.6, r))
        mask = np.clip(rings + spokes * 0.9 + ticks + glyphs * 0.7, 0.0, 1.0)
        center = 1.0 - _smoothstep(0.06, 0.11, r)
        mask = np.clip(mask + center, 0.0, 1.0)
        albedo = _mix(dark, base, np.clip(mask, 0.0, 0.7))
        albedo = _mix(albedo, accent, mask)
        emis = np.clip(mask * 1.15, 0.0, 1.0)
        rough = np.clip(0.45 - mask * 0.2, 0.1, 0.9)
        metal = np.clip(0.35 + mask * 0.4, 0.0, 1.0)
        height = 0.5 + mask * 0.28
        n_strength = 1.5

    elif pattern == "carved":
        motif = np.sin(u * TAU * 6.0) * np.sin(v * TAU * 6.0) + 0.6 * np.sin((u + v) * TAU * 4.0)
        grooves = 1.0 - _smoothstep(0.0, 0.22, np.abs(motif))
        albedo = np.clip(base[None, None, :] * (0.82 + 0.25 * n_med[..., None]), 0.0, 1.0)
        albedo = _mix(albedo, accent, np.clip(_smoothstep(0.25, 0.8, motif) * 0.45, 0.0, 0.5))
        albedo = _mix(albedo, dark, grooves * 0.55)
        rough = np.clip(rough + (n_fine - 0.5) * 0.15, 0.4, 0.98)
        height = 0.5 + 0.25 * _smoothstep(0.25, 0.8, motif) - grooves * 0.30
        n_strength = 2.0

    elif pattern == "rune":
        line = 1.0 - _smoothstep(0.0, 0.10, np.abs(np.sin(u * TAU * 3.0) * np.sin(v * TAU * 2.0)) - 0.0)
        glyph = _smoothstep(0.55, 0.75, value_noise(u, v, 6, 6, seed + 7.7))
        mask = np.clip(glyph * 0.8 + line * 0.3, 0.0, 1.0)
        albedo = _mix(base * 0.45, accent, mask)
        emis = mask * 0.95
        rough = np.full_like(u, 0.35)
        metal = np.full_like(u, 0.55)
        height = 0.5 + mask * 0.25
        n_strength = 1.5

    elif pattern in ("emissive", "shadow", "teeth", "claws", "aura", "cloth"):
        if pattern == "emissive":
            albedo = _mix(base, accent, np.clip(n_med, 0.0, 0.8))
            emis = np.clip(0.72 + 0.28 * n_med, 0.0, 1.0)
            height = 0.5 + (n_fine - 0.5) * 0.12
            n_strength = 0.8
        elif pattern == "shadow":
            wisp = fbm(u, v, 5, seed, octaves=4, stretch_y=1.8)
            albedo = _mix(base * 0.45, accent * 0.7, np.clip((wisp - 0.45) * 0.8, 0.0, 0.6))
            emis = np.clip((wisp - 0.68) * 2.2, 0.0, 0.8) if emission_color is not None else 0.0
            rough = np.clip(rough + (wisp - 0.5) * 0.25, 0.25, 0.95)
            height = 0.5 + (wisp - 0.5) * 0.2
        elif pattern == "cloth":
            folds = np.sin(u * TAU * 4.0 + (n_big - 0.5) * 3.0)
            albedo = _mix(base * 0.88, base * 1.04, np.clip(0.5 + 0.28 * folds + 0.18 * (n_big - 0.5), 0.0, 1.0))
            albedo = _mix(albedo, accent, np.clip((n_big - 0.70) * 0.8, 0.0, 0.25))
            rough = np.clip(rough + (n_med - 0.5) * 0.05, 0.35, 1.0)
            height = 0.5 + 0.07 * folds
            n_strength = 0.4
        elif pattern == "teeth":
            albedo = _mix(base, accent, np.clip((v - 0.55) * 1.2 + (n_med - 0.5) * 0.5, 0.0, 0.75))
            albedo = np.clip(albedo * (0.92 + 0.12 * n_fine[..., None]), 0.0, 1.0)
            rough = np.clip(rough + (n_fine - 0.5) * 0.1, 0.15, 0.75)
            height = 0.5 + (v - 0.5) * 0.2 + (n_fine - 0.5) * 0.1
        elif pattern == "claws":
            albedo = _mix(base, accent, np.clip(v * 0.9, 0.0, 0.85))
            albedo = np.clip(albedo * (0.88 + 0.16 * n_fine[..., None]), 0.0, 1.0)
            rough = np.clip(rough + (n_fine - 0.5) * 0.12, 0.12, 0.8)
            height = 0.5 + (n_fine - 0.5) * 0.18
        else:  # aura
            n_aura = fbm(u, v, 6, seed, octaves=3, stretch_y=2.0, periodic_x=False)
            albedo = _mix(base, accent, np.clip(n_aura, 0.0, 0.9))
            emis = np.clip(0.45 + 0.55 * n_aura, 0.0, 1.0)
            rough = np.full_like(u, 0.45)
            height = 0.5 + (n_aura - 0.5) * 0.15

    else:
        # Crisp stylized fallback: flat base + clean broad gradient, no mottled noise.
        band = _smoothstep(0.28, 0.74, n_big)
        albedo = base[None, None, :] * (0.88 + 0.16 * band[..., None])
        albedo = _mix(albedo, accent[None, None, :], _smoothstep(0.80, 0.98, n_big) * 0.35)
        albedo = np.clip(albedo, 0.0, 1.0)
        height = 0.5 + (band - 0.5) * 0.06
        n_strength = 0.35

    rough = np.clip(rough, 0.04, 1.0).astype(np.float32)
    metal = np.clip(metal, 0.0, 1.0).astype(np.float32)
    height = np.clip(height, 0.0, 1.0).astype(np.float32)
    albedo = np.clip(albedo, 0.0, 1.0).astype(np.float32)
    emis = np.clip(emis, 0.0, 1.0).astype(np.float32)
    if emission_color is None:
        emis = np.zeros_like(emis)
    return albedo, height, rough, metal, emis, n_strength


class AtlasMaterial:
    """One material, one 1024 px PBR atlas, up to 16 named material zones."""

    def __init__(self, name, zones, size=1024, seed=1337, grid=4, emission_strength=4.0, texture_dir=None):
        self.name = name
        self.size = int(size)
        self.grid = int(grid)
        self.emission_strength = float(emission_strength)
        self.seed = float(seed)
        if len(zones) > self.grid * self.grid:
            raise ValueError(f"Atlas {name} has {len(zones)} zones; max is {self.grid * self.grid}")
        self.zone_list = []
        self.zone_info = {}
        for idx, (zone_name, cfg) in enumerate(zones.items()):
            col = idx % self.grid
            row = idx // self.grid
            info = dict(cfg)
            info["col"] = col
            info["row"] = row
            info["index"] = idx
            self.zone_info[zone_name] = info
            self.zone_list.append(zone_name)
        if texture_dir is None:
            root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
            texture_dir = os.path.join(root, "build", "textures")
        self.texture_dir = texture_dir
        os.makedirs(self.texture_dir, exist_ok=True)
        self.images = {}
        self._build_atlas()
        self.material = self._make_material()

    def map_uv(self, zone, u, v, inset=0.012):
        info = self.zone_info[zone]
        g = self.grid
        col, row = info["col"], info["row"]
        u = min(1.0, max(0.0, float(u)))
        v = min(1.0, max(0.0, float(v)))
        tu = col + inset + (1.0 - 2.0 * inset) * u
        tv = row + inset + (1.0 - 2.0 * inset) * v
        return (tu / g, tv / g)

    def _build_atlas(self):
        size = self.size
        g = self.grid
        ts = size // g
        full = ts * g
        albedo = np.zeros((full, full, 3), dtype=np.float32)
        orm = np.zeros((full, full, 3), dtype=np.float32)
        orm[..., 0] = 0.9
        orm[..., 1] = 0.65
        normal = np.zeros((full, full, 3), dtype=np.float32)
        normal[..., 0] = 0.5
        normal[..., 1] = 0.5
        normal[..., 2] = 1.0
        emission = np.zeros((full, full, 3), dtype=np.float32)

        u, v = _grid(ts)
        for zone_name in self.zone_list:
            info = self.zone_info[zone_name]
            col, row = info["col"], info["row"]
            base = _hex_rgb(info.get("color", "#808080"))
            accent = _hex_rgb(info.get("accent", info.get("color", "#808080")))
            pattern = info.get("pattern", "generic")
            roughness = float(info.get("roughness", 0.55))
            metallic = float(info.get("metallic", 0.0))
            emission_color = _hex_rgb(info["emission"]) if info.get("emission") else None
            seed = self.seed + (info["index"] + 1) * 13.37
            a_tile, h_tile, r_tile, m_tile, e_tile, n_strength = _tile_pattern(
                pattern, u, v, base, accent, seed, roughness, metallic, emission_color
            )

            y0 = row * ts
            y1 = y0 + ts
            x0 = col * ts
            x1 = x0 + ts
            albedo[y0:y1, x0:x1, :] = a_tile
            orm[y0:y1, x0:x1, 0] = np.clip(0.82 + h_tile * 0.18, 0.0, 1.0)
            orm[y0:y1, x0:x1, 1] = r_tile
            orm[y0:y1, x0:x1, 2] = m_tile

            # Normal map from height.
            gy, gx = np.gradient(h_tile.astype(np.float32))
            strength = float(info.get("normal_strength", 1.2)) * n_strength
            nx = -gx * ts * strength * 0.035
            ny = -gy * ts * strength * 0.035
            nz = np.ones_like(nx)
            ln = np.sqrt(nx * nx + ny * ny + nz * nz)
            nx = nx / ln
            ny = ny / ln
            nz = nz / ln
            normal[y0:y1, x0:x1, 0] = 0.5 + 0.5 * nx
            normal[y0:y1, x0:x1, 1] = 0.5 + 0.5 * ny
            normal[y0:y1, x0:x1, 2] = 0.5 + 0.5 * nz

            scans = {'sandstone': 'medieval_blocks_02', 'sandstone_carved': 'stone_wall_04',
                     'stone_dark': 'stone_wall_04', 'marble': 'cobblestone_floor_08',
                     'gold_trim': 'metal_plate_02', 'gold': 'metal_plate_02'}
            folder = 'public/assets/polyhaven/textures'
            if 'sandstone' in self.zone_list or 'sandstone_carved' in self.zone_list:
                scan = scans.get(zone_name)
                if scan and os.path.isdir(folder):
                    def sample(role):
                        file = os.path.abspath(f'{folder}/{scan}/{scan}_{role}.jpg')
                        img = bpy.data.images.load(file, check_existing=False)
                        img.colorspace_settings.name = 'Non-Color'
                        img.scale(ts, ts)
                        buf = np.empty(ts * ts * 4, dtype=np.float32)
                        img.pixels.foreach_get(buf)
                        bpy.data.images.remove(img)
                        return buf.reshape(ts, ts, 4)[:, :, :3]
                    area = np.s_[y0:y1, x0:x1]
                    diffuse = sample('albedo')
                    detail = diffuse.mean(axis=2, keepdims=True)
                    albedo[area] = np.clip(a_tile * (0.3 + 0.7 * detail / max(0.1, detail.mean())), 0, 1)
                    normal[area] = sample('normal')
                    orm[area][..., 1] = 0.55 * r_tile + 0.45 * sample('roughness')[..., 0]

            if emission_color is not None:
                emission[y0:y1, x0:x1, :] = emission_color[None, None, :] * e_tile[..., None]
            else:
                emission[y0:y1, x0:x1, :] = 0.0

        def rgba(rgb, alpha=None):
            out = np.ones((full, full, 4), dtype=np.float32)
            out[..., :3] = np.clip(rgb, 0.0, 1.0)
            if alpha is not None:
                out[..., 3] = alpha
            return out

        self.images["albedo"] = self._save_image(
            f"{self.name}_albedo", rgba(albedo), self.texture_dir, "sRGB"
        )
        self.images["orm"] = self._save_image(
            f"{self.name}_orm", rgba(orm), self.texture_dir, "Non-Color"
        )
        self.images["normal"] = self._save_image(
            f"{self.name}_normal", rgba(normal), self.texture_dir, "Non-Color"
        )
        self.images["emissive"] = self._save_image(
            f"{self.name}_emissive", rgba(emission), self.texture_dir, "sRGB"
        )

    @staticmethod
    def _save_image(name, rgba_array, directory, colorspace):
        h, w = rgba_array.shape[0], rgba_array.shape[1]
        path = os.path.join(directory, name + ".png")
        try:
            img = bpy.data.images.new(name, width=w, height=h, alpha=False, float_buffer=False)
        except TypeError:
            img = bpy.data.images.new(name, width=w, height=h, alpha=False)
        flat = np.ascontiguousarray(rgba_array, dtype=np.float32).ravel()
        try:
            img.pixels.foreach_set(flat)
        except Exception:
            img.pixels[:] = flat.tolist()
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()
        try:
            bpy.data.images.remove(img)
        except Exception:
            pass
        loaded = bpy.data.images.load(path, check_existing=False)
        loaded.name = name
        loaded.colorspace_settings.name = colorspace
        try:
            loaded.pack()
        except Exception:
            pass
        return loaded

    def _make_material(self):
        mat = bpy.data.materials.new(self.name + "_Mat")
        mat.use_nodes = True
        nt = mat.node_tree
        nodes = nt.nodes
        links = nt.links
        bsdf = None
        output = None
        for n in nodes:
            if n.type == "BSDF_PRINCIPLED":
                bsdf = n
            elif n.type == "OUTPUT_MATERIAL":
                output = n
        if bsdf is None:
            bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        if output is None:
            output = nodes.new("ShaderNodeOutputMaterial")
        output.location = (520, 0)
        bsdf.location = (180, 0)
        links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

        def tex_node(img, loc, label):
            n = nodes.new("ShaderNodeTexImage")
            n.image = img
            n.location = loc
            n.label = label
            n.name = label
            return n

        t_alb = tex_node(self.images["albedo"], (-560, 320), "Albedo")
        links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

        t_orm = tex_node(self.images["orm"], (-760, 40), "ORM_Packed")
        sep = nodes.new("ShaderNodeSeparateColor")
        sep.location = (-400, 40)
        links.new(t_orm.outputs["Color"], sep.inputs["Color"])
        links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

        t_nrm = tex_node(self.images["normal"], (-560, -240), "Normal")
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.location = (-250, -240)
        nmap.inputs["Strength"].default_value = 1.0
        links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

        t_emi = tex_node(self.images["emissive"], (-560, -520), "Emissive")
        if "Emission Color" in bsdf.inputs:
            links.new(t_emi.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = self.emission_strength
        elif "Emission" in bsdf.inputs:
            links.new(t_emi.outputs["Color"], bsdf.inputs["Emission"])
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = self.emission_strength

        bsdf.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
        bsdf.inputs["Metallic"].default_value = 1.0
        bsdf.inputs["Roughness"].default_value = 1.0

        mat["raj_atlas_size"] = self.size
        mat["raj_emission_strength"] = self.emission_strength
        return mat
