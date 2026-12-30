"""Geometry helpers for the MY NAME IS RAJ procedural asset pipeline.

Every helper builds authored, lofted, tapered or beveled meshes from parametric
profiles. No raw Blender primitive operators are used for characters.
Geometry tuples are (verts, faces, uvs) where uvs holds one (u, v) pair per
vertex in pattern space [0, 1]; AssetBuilder maps them into a PBR atlas tile.
"""

import math
from mathutils import Vector, Matrix, Euler

TAU = math.pi * 2.0


def V(x, y, z):
    return Vector((float(x), float(y), float(z)))


def clamp(x, lo, hi):
    return lo if x < lo else hi if x > hi else x


def lerp(a, b, t):
    return a + (b - a) * t


def smoothstep(x):
    x = clamp(x, 0.0, 1.0)
    return x * x * (3.0 - 2.0 * x)


def _sign(x):
    return -1.0 if x < 0.0 else 1.0


def _to_vec(p):
    if isinstance(p, Vector):
        return p.copy()
    if len(p) == 3 and any(isinstance(item, Vector) for item in p):
        out = Vector((0.0, 0.0, 0.0))
        for i, item in enumerate(p):
            if isinstance(item, Vector):
                out += item
            else:
                out[i] += float(item)
        return out
    return Vector((float(p[0]), float(p[1]), float(p[2])))


def _normalize_radii(radii, count):
    if isinstance(radii, (int, float)):
        return [(float(radii), float(radii))] * count
    r = list(radii)
    if len(r) == 1:
        r = r * count
    out = []
    for item in r:
        if isinstance(item, (int, float)):
            out.append((float(item), float(item)))
        else:
            out.append((float(item[0]), float(item[1])))
    return out


def _interp_radii(radii_tuples, k, samples):
    n = len(radii_tuples)
    if n == 1:
        return radii_tuples[0]
    u = (k / max(1, samples - 1)) * (n - 1)
    i = min(int(u), n - 2)
    t = u - i
    a = radii_tuples[i]
    b = radii_tuples[i + 1]
    return (lerp(a[0], b[0], t), lerp(a[1], b[1], t))


def superellipse(angle, rx, ry, exp=2.0):
    c = math.cos(angle)
    s = math.sin(angle)
    e = 2.0 / max(0.2, exp)
    x = _sign(c) * (abs(c) ** e) * rx if c != 0.0 else 0.0
    y = _sign(s) * (abs(s) ** e) * ry if s != 0.0 else 0.0
    return x, y


def loft_z(sections, sides=12, cap=True, u_repeat=1.0, v_repeat=1.0):
    """Loft closed superellipse rings stacked along Z.

    sections: list of dicts or tuples (z, rx, ry[, cx, cy, exp, rot]).
    """
    secs = []
    for s in sections:
        if isinstance(s, dict):
            d = dict(s)
        else:
            d = {"z": s[0], "rx": s[1], "ry": s[2]}
            if len(s) > 3:
                d["cx"] = s[3]
            if len(s) > 4:
                d["cy"] = s[4]
            if len(s) > 5:
                d["exp"] = s[5]
            if len(s) > 6:
                d["rot"] = s[6]
        d.setdefault("cx", 0.0)
        d.setdefault("cy", 0.0)
        d.setdefault("exp", 2.0)
        d.setdefault("rot", 0.0)
        secs.append(d)

    n = len(secs)
    cols = sides + 1
    verts = []
    uvs = []
    for i, s in enumerate(secs):
        cr = math.cos(s["rot"])
        sr = math.sin(s["rot"])
        for j in range(cols):
            a = TAU * j / sides
            lx, ly = superellipse(a, s["rx"], s["ry"], s["exp"])
            x = s["cx"] + lx * cr - ly * sr
            y = s["cy"] + lx * sr + ly * cr
            verts.append(Vector((x, y, s["z"])))
            uvs.append(((j / sides) * u_repeat, (i / max(1, n - 1)) * v_repeat))

    faces = []
    for i in range(n - 1):
        for j in range(sides):
            a = i * cols + j
            b = i * cols + j + 1
            c = (i + 1) * cols + j + 1
            d = (i + 1) * cols + j
            faces.append((a, b, c, d))

    if cap:
        cb = len(verts)
        verts.append(Vector((secs[0]["cx"], secs[0]["cy"], secs[0]["z"])))
        uvs.append((0.5, 0.0))
        ct = len(verts)
        verts.append(Vector((secs[-1]["cx"], secs[-1]["cy"], secs[-1]["z"])))
        uvs.append((0.5, 1.0))
        for j in range(sides):
            faces.append((cb, j + 1, j))
            a = (n - 1) * cols + j
            b = (n - 1) * cols + j + 1
            faces.append((ct, a, b))

    return verts, faces, uvs


def ellipsoid(center, radii, sides=12, rings=7, exp=2.0, deform=None, rot=None):
    """Organic lofted ellipsoid with optional superellipse exponent and deform callback."""
    c = _to_vec(center)
    rx, ry, rz = float(radii[0]), float(radii[1]), float(radii[2])
    rmat = Euler(rot, "XYZ").to_matrix() if rot else None
    secs = []
    n = max(4, rings)
    for i in range(n):
        t = -1.0 + 2.0 * i / (n - 1)
        f = math.sqrt(max(0.0, 1.0 - t * t))
        f = max(f, 0.035)
        f = f ** (1.0 / max(0.5, exp * 0.55))
        secs.append({
            "z": c.z + rz * t,
            "rx": rx * f,
            "ry": ry * f,
            "cx": c.x,
            "cy": c.y,
            "exp": exp,
        })
    verts, faces, uvs = loft_z(secs, sides=sides)
    if rmat is not None:
        for i, p in enumerate(verts):
            rel = p - c
            verts[i] = c + rmat @ rel
    if deform is not None:
        for i, p in enumerate(verts):
            u = uvs[i][0]
            v = uvs[i][1]
            verts[i] = _to_vec(deform(p, u, v))
    return verts, faces, uvs


def catmull_rom(controls, samples):
    pts = [_to_vec(p) for p in controls]
    n = len(pts)
    if n == 1:
        return [pts[0].copy() for _ in range(samples)]
    if n == 2:
        return [pts[0].lerp(pts[1], k / max(1, samples - 1)) for k in range(samples)]
    out = []
    segs = n - 1
    for k in range(samples):
        u = (k / max(1, samples - 1)) * segs
        i = min(int(u), segs - 1)
        t = u - i
        p0 = pts[max(i - 1, 0)]
        p1 = pts[i]
        p2 = pts[i + 1]
        p3 = pts[min(i + 2, n - 1)]
        t2 = t * t
        t3 = t2 * t
        p = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        out.append(p)
    return out


def loft_path(points, radii, sides=10, ref=None, cap=True, exp=2.0, twist=0.0, samples=None):
    """Loft superellipse rings along a 3D centerline.

    points: list of Vector centers.
    radii: list of scalars or (rx, ry) tuples matching the controls (or scalar).
    """
    pts = [_to_vec(p) for p in points]
    n = len(pts)
    r_tuples = _normalize_radii(radii, n)
    if samples is not None and samples > 1 and n > 2:
        mature = catmull_rom(pts, samples)
        sampled_r = [_interp_radii(r_tuples, k, samples) for k in range(samples)]
        pts = mature
        r_tuples = sampled_r
        n = len(pts)

    if ref is None:
        avg = Vector((0.0, 0.0, 0.0))
        for i in range(n - 1):
            avg += pts[i + 1] - pts[i]
        if avg.length < 1e-8:
            avg = Vector((0.0, 0.0, 1.0))
        avg.normalize()
        ref = Vector((0.0, 1.0, 0.0))
        if abs(avg.dot(ref)) > 0.93:
            ref = Vector((1.0, 0.0, 0.0))
    else:
        ref = _to_vec(ref).normalized()

    cols = sides + 1
    verts = []
    uvs = []
    for i in range(n):
        if i == 0:
            tangent = pts[1] - pts[0]
        elif i == n - 1:
            tangent = pts[-1] - pts[-2]
        else:
            tangent = pts[i + 1] - pts[i - 1]
        if tangent.length < 1e-8:
            tangent = Vector((0.0, 0.0, 1.0))
        tangent.normalize()
        r_loc = ref
        if abs(tangent.dot(r_loc)) > 0.97:
            alt = Vector((1.0, 0.0, 0.0)) if abs(tangent.x) < 0.9 else Vector((0.0, 1.0, 0.0))
            r_loc = alt
        n1 = tangent.cross(r_loc)
        if n1.length < 1e-6:
            n1 = tangent.cross(Vector((0.0, 0.0, 1.0)))
        n1.normalize()
        n2 = tangent.cross(n1).normalized()
        rx, ry = r_tuples[i]
        tw = twist * (i / max(1, n - 1))
        ct, st = math.cos(tw), math.sin(tw)
        for j in range(cols):
            a = TAU * j / sides
            lx, ly = superellipse(a, rx, ry, exp)
            px = lx * ct - ly * st
            py = lx * st + ly * ct
            verts.append(pts[i] + n1 * px + n2 * py)
            uvs.append((j / sides, i / max(1, n - 1)))

    faces = []
    for i in range(n - 1):
        for j in range(sides):
            a = i * cols + j
            b = i * cols + j + 1
            c = (i + 1) * cols + j + 1
            d = (i + 1) * cols + j
            faces.append((a, b, c, d))

    if cap:
        c0 = len(verts)
        verts.append(pts[0].copy())
        uvs.append((0.5, 0.0))
        c1 = len(verts)
        verts.append(pts[-1].copy())
        uvs.append((0.5, 1.0))
        for j in range(sides):
            faces.append((c0, j + 1, j))
            a = (n - 1) * cols + j
            b = (n - 1) * cols + j + 1
            faces.append((c1, a, b))

    return verts, faces, uvs


def tube(controls, radii, sides=10, samples=None, ref=None, exp=2.0, cap=True, twist=0.0):
    n = len(controls)
    if samples is None:
        samples = max(8, n * 4)
    pts = catmull_rom(controls, samples)
    r_t = _normalize_radii(radii, n)
    if len(r_t) == 1:
        r_t = r_t * 2
    rr = [_interp_radii(r_t, k, samples) for k in range(samples)]
    return loft_path(pts, rr, sides=sides, ref=ref, cap=cap, exp=exp, twist=twist, samples=None)


def flat_ribbon(controls, half_widths, thickness, normal_hint=(0.0, 1.0, 0.0), sides=8, samples=None, exp=2.0):
    n = len(controls)
    if samples is None:
        samples = max(8, n * 4)
    pts = catmull_rom(controls, samples)
    hw_t = _normalize_radii(half_widths, n)
    if len(hw_t) == 1:
        hw_t = hw_t * 2
    th = float(thickness)
    rr = []
    for k in range(samples):
        w, _ = _interp_radii(hw_t, k, samples)
        rr.append((max(0.001, w), max(0.001, th * 0.5)))
    return loft_path(pts, rr, sides=sides, ref=normal_hint, cap=True, exp=exp, samples=None)


def rotate_geom(geom, center, euler_deg):
    verts, faces, uvs = geom
    c = _to_vec(center)
    e = Euler((math.radians(euler_deg[0]), math.radians(euler_deg[1]), math.radians(euler_deg[2])), "XYZ")
    m = e.to_matrix()
    out = [c + m @ (p - c) for p in verts]
    return out, faces, uvs


def translate_geom(geom, delta):
    verts, faces, uvs = geom
    d = _to_vec(delta)
    return [p + d for p in verts], faces, uvs


def transform_geom(geom, matrix):
    verts, faces, uvs = geom
    return [matrix @ p for p in verts], faces, uvs


def scale_geom(geom, center, scale):
    verts, faces, uvs = geom
    c = _to_vec(center)
    if isinstance(scale, (int, float)):
        s = Vector((scale, scale, scale))
    else:
        s = Vector((float(scale[0]), float(scale[1]), float(scale[2])))
    return [Vector((c.x + (p.x - c.x) * s.x, c.y + (p.y - c.y) * s.y, c.z + (p.z - c.z) * s.z)) for p in verts], faces, uvs


def mirror_x_geom(geom):
    verts, faces, uvs = geom
    out_v = [Vector((-p.x, p.y, p.z)) for p in verts]
    out_f = [tuple(reversed(f)) for f in faces]
    return out_v, out_f, list(uvs)


def combine_geoms(geoms):
    verts = []
    faces = []
    uvs = []
    for g in geoms:
        if g is None:
            continue
        gv, gf, gu = g
        offset = len(verts)
        verts.extend([p.copy() for p in gv])
        uvs.extend(list(gu))
        for f in gf:
            faces.append(tuple(offset + i for i in f))
    return verts, faces, uvs


def prism(outline, thickness, center=(0.0, 0.0, 0.0), plane="XZ", front_scale=1.0, back_scale=1.0):
    """Extrude a 2D outline into a closed prism (closed caps) in the chosen plane.

    plane 'XZ' faces -Y; 'XY' faces +Z; 'YZ' faces +X.
    """
    if plane == "XZ":
        U, W = Vector((1.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0))
    elif plane == "XY":
        U, W = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))
    elif plane == "YZ":
        U, W = Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))
    else:
        raise ValueError("plane must be XZ, XY or YZ")
    N = U.cross(W).normalized()
    c = _to_vec(center)
    pts = [(float(p[0]), float(p[1])) for p in outline]
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    minx = min(p[0] for p in pts)
    maxx = max(p[0] for p in pts)
    miny = min(p[1] for p in pts)
    maxy = max(p[1] for p in pts)
    w = max(1e-6, maxx - minx)
    h = max(1e-6, maxy - miny)
    half = thickness * 0.5
    n = len(pts)
    verts = []
    uvs = []
    for ring_scale, side in ((front_scale, 1.0), (back_scale, -1.0)):
        for (u, v) in pts:
            lu = cx + (u - cx) * ring_scale
            lv = cy + (v - cy) * ring_scale
            verts.append(c + U * lu + W * lv + N * (half * side))
            uvs.append(((u - minx) / w, (v - miny) / h))
    faces = []
    faces.append(tuple(range(n)))
    faces.append(tuple(reversed(range(n, 2 * n))))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, n + i, n + j, j))
    return verts, faces, uvs


def rect_outline(width, height, chamfer=0.0):
    hw, hh = width * 0.5, height * 0.5
    c = min(chamfer, hw * 0.8, hh * 0.8)
    if c <= 0.0:
        return [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]
    return [
        (-hw + c, -hh), (hw - c, -hh), (hw, -hh + c), (hw, hh - c),
        (hw - c, hh), (-hw + c, hh), (-hw, hh - c), (-hw, -hh + c),
    ]


def shield_outline(width, height, point=0.22, notch=0.0):
    hw, hh = width * 0.5, height * 0.5
    pts = [
        (0.0, -hh),
        (hw * 0.78, -hh * (0.62 - point * 0.2)),
        (hw, hh * 0.20),
        (hw * 0.68, hh * 0.82),
        (0.0, hh),
        (-hw * 0.68, hh * 0.82),
        (-hw, hh * 0.20),
        (-hw * 0.78, -hh * (0.62 - point * 0.2)),
    ]
    if notch > 0.0:
        pts = [(x, y - (notch * hh if i == 0 else 0.0)) for i, (x, y) in enumerate(pts)]
    return pts


def plate(center, width, height, thickness, outline=None, plane="XZ", rot=(0.0, 0.0, 0.0), chamfer=0.02, front_scale=1.0):
    if outline is None:
        outline = rect_outline(width, height, chamfer)
    g = prism(outline, thickness, center=center, plane=plane, front_scale=front_scale)
    if any(abs(a) > 1e-8 for a in rot):
        g = rotate_geom(g, center, rot)
    return g


def unit_plate(center, width, height, thickness, outline, plane="XZ", rot=(0.0, 0.0, 0.0), chamfer=0.02, front_scale=1.0):
    """Plate from an outline authored in normalized [-0.5, 0.5] design units."""
    scaled = [(float(x) * width, float(y) * height) for x, y in outline]
    return plate(center, width, height, thickness, outline=scaled, plane=plane, rot=rot, chamfer=chamfer, front_scale=front_scale)


def spike_geom(base, direction, length, radius, curve=(0.0, 0.0, 0.0), sides=8, segments=4, taper=0.08):
    b = _to_vec(base)
    d = _to_vec(direction).normalized()
    cv = _to_vec(curve)
    controls = []
    for i in range(segments + 1):
        t = i / segments
        p = b + d * (length * t) + cv * (t * t)
        controls.append(p)
    radii = []
    for i in range(segments + 1):
        t = i / segments
        radii.append(max(0.001, radius * ((1.0 - t) ** 0.85) + radius * taper * (1.0 - t)))
    return tube(controls, radii, sides=sides, samples=max(6, segments * 2), ref=None, cap=True)


def torus(center, major_radius, minor_radius, major_segments=16, minor_segments=6, axis="Z", arc=TAU, start_angle=0.0):
    c = _to_vec(center)
    if axis == "Z":
        e1, e2, ax = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))
    elif axis == "X":
        e1, e2, ax = Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0)), Vector((1.0, 0.0, 0.0))
    else:
        e1, e2, ax = Vector((0.0, 0.0, 1.0)), Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))
    closed = abs(arc - TAU) < 1e-5
    mring = major_segments
    cols = minor_segments + 1
    ring_count = mring if closed else mring + 1
    verts = []
    uvs = []
    for i in range(ring_count):
        a = start_angle + arc * (i / mring)
        radial = e1 * math.cos(a) + e2 * math.sin(a)
        center_i = c + radial * major_radius
        for j in range(cols):
            b = TAU * j / minor_segments
            p = center_i + radial * (math.cos(b) * minor_radius) + ax * (math.sin(b) * minor_radius)
            verts.append(p)
            uvs.append((i / mring, j / minor_segments))
    faces = []
    seg_count = mring if closed else mring
    for i in range(seg_count):
        i2 = (i + 1) % ring_count if closed else i + 1
        for j in range(minor_segments):
            a = i * cols + j
            b = i * cols + j + 1
            c2 = i2 * cols + j + 1
            d = i2 * cols + j
            faces.append((a, b, c2, d))
    if not closed:
        c0 = len(verts)
        verts.append(verts[0].copy())
        uvs.append((0.5, 0.5))
        c1 = len(verts)
        verts.append(verts[(ring_count - 1) * cols].copy())
        uvs.append((0.5, 0.5))
        for j in range(minor_segments):
            faces.append((c0, j + 1, j))
            a = (ring_count - 1) * cols + j
            b = (ring_count - 1) * cols + j + 1
            faces.append((c1, a, b))
    return verts, faces, uvs


def boulder_geom(center, radii, seed=0, sides=8, rings=5, roughness=0.22, zone_flat=True):
    """Faceted rock with deterministic pseudo-noise deformation. Returns geometry."""
    c = _to_vec(center)
    rx, ry, rz = radii

    def deform(p, u, v):
        rel = p - c
        n1 = math.sin((u * 6.283 + seed * 1.7) * 2.0) * 0.5 + math.sin(v * 9.3 + seed)
        n2 = math.cos((u * 5.1 + seed * 0.3) * 3.0) * 0.5 + math.sin(v * 7.7 + seed * 2.0)
        n3 = math.sin((u * 4.3 + v * 3.1 + seed) * 2.5)
        f = 1.0 + roughness * (0.45 * n1 + 0.35 * n2 + 0.25 * n3)
        return Vector((c.x + rel.x * f, c.y + rel.y * f, c.z + rel.z * (f * 0.94)))
    return ellipsoid(c, radii, sides=sides, rings=rings, exp=2.6, deform=deform)


def half_arch_points(center, width, height, segments=9, plane="XZ", rise=None):
    """Semicircular / cusped arch centerline points from left base to right base."""
    c = _to_vec(center)
    hw = width * 0.5
    if rise is None:
        rise = hw
    pts = []
    if plane == "XZ":
        U, W = Vector((1.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0))
    elif plane == "YZ":
        U, W = Vector((0.0, 1.0, 0.0)), Vector((0.0, 0.0, 1.0))
    else:
        U, W = Vector((1.0, 0.0, 0.0)), Vector((0.0, 1.0, 0.0))
    for i in range(segments + 1):
        t = i / segments
        a = math.pi * (1.0 - t)
        # Slight cusped/pointed shape: pinch at center, flare at shoulders.
        x = math.cos(a) * hw
        z = math.sin(a) * rise + 0.14 * rise * (math.sin(a) ** 3) * (1.0 - 2.0 * abs(t - 0.5))
        pts.append(c + U * x + W * z)
    return pts


def bounds_of_geoms(geoms):
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for g in geoms:
        for p in g[0]:
            mn.x = min(mn.x, p.x)
            mn.y = min(mn.y, p.y)
            mn.z = min(mn.z, p.z)
            mx.x = max(mx.x, p.x)
            mx.y = max(mx.y, p.y)
            mx.z = max(mx.z, p.z)
    return mn, mx
