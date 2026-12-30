"""Convex half-space clipping used to pre-fracture the Mystic City pillar into 8 Voronoi chunks."""

import math
from mathutils import Vector


def make_frustum(sides=10, r0=0.4, r1=0.4, z0=0.0, z1=1.0, cx=0.0, cy=0.0, exp=2.0, rot=0.0):
    """Convex superellipse prism/frustum polyhedron (outward faces, indices)."""
    verts = []
    for z, r in ((z0, r0), (z1, r1)):
        for j in range(sides):
            a = math.tau * j / sides + rot
            c, s = math.cos(a), math.sin(a)
            e = 2.0 / max(0.2, exp)
            x = (1.0 if c >= 0 else -1.0) * (abs(c) ** e) * r
            y = (1.0 if s >= 0 else -1.0) * (abs(s) ** e) * r
            verts.append(Vector((cx + x, cy + y, z)))
    faces = []
    # bottom (normal -Z) and top (normal +Z)
    faces.append(list(reversed(range(sides))))
    faces.append([sides + j for j in range(sides)])
    for j in range(sides):
        j2 = (j + 1) % sides
        faces.append([j, j2, sides + j2, sides + j])
    return {"verts": verts, "faces": faces}


def make_box(cx, cy, cz, sx, sy, sz):
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    verts = [
        Vector((cx - hx, cy - hy, cz - hz)), Vector((cx + hx, cy - hy, cz - hz)),
        Vector((cx + hx, cy + hy, cz - hz)), Vector((cx - hx, cy + hy, cz - hz)),
        Vector((cx - hx, cy - hy, cz + hz)), Vector((cx + hx, cy - hy, cz + hz)),
        Vector((cx + hx, cy + hy, cz + hz)), Vector((cx - hx, cy + hy, cz + hz)),
    ]
    faces = [
        [3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7],
    ]
    return {"verts": verts, "faces": faces}


def _copy_poly(poly):
    return {"verts": [v.copy() for v in poly["verts"]], "faces": [list(f) for f in poly["faces"]]}


def clip_polyhedron(poly, plane_co, plane_no, eps=1e-5, cap=True):
    """Clip a convex polyhedron, keeping the half-space (p - plane_co) . plane_no <= 0."""
    if poly is None:
        return None
    co = Vector(plane_co)
    no = Vector(plane_no).normalized()
    verts = [Vector(v) for v in poly["verts"]]
    faces = [list(f) for f in poly["faces"]]
    dist = [(v - co).dot(no) for v in verts]
    if all(d <= eps for d in dist):
        return {"verts": verts, "faces": faces}
    if all(d >= -eps for d in dist):
        return None

    new_verts = [v.copy() for v in verts]
    edge_cache = {}

    def intersect(i, j, di, dj):
        key = (i, j) if i < j else (j, i)
        if key in edge_cache:
            return edge_cache[key]
        denom = di - dj
        t = di / denom if abs(denom) > 1e-12 else 0.5
        t = max(0.0, min(1.0, t))
        p = verts[i].lerp(verts[j], t)
        idx = len(new_verts)
        new_verts.append(p)
        edge_cache[key] = idx
        return idx

    new_faces = []
    for face in faces:
        out = []
        m = len(face)
        for k in range(m):
            a = face[k]
            b = face[(k + 1) % m]
            da, db = dist[a], dist[b]
            if da <= eps:
                out.append(a)
            if (da <= -eps and db > eps) or (da > eps and db <= -eps):
                out.append(intersect(a, b, da, db))
        clean = []
        for idx in out:
            if not clean or clean[-1] != idx:
                clean.append(idx)
        if len(clean) > 1 and clean[0] == clean[-1]:
            clean.pop()
        if len(clean) >= 3:
            new_faces.append(clean)

    # Cap: gather all points lying on the cut plane, dedupe, sort around the normal.
    on_plane = {}
    for idx, p in enumerate(new_verts):
        if abs((p - co).dot(no)) <= 1e-4:
            key = (round(p.x, 5), round(p.y, 5), round(p.z, 5))
            on_plane[key] = idx
    cut_ids = list(on_plane.values())
    if cap and len(cut_ids) >= 3:
        center = Vector((0.0, 0.0, 0.0))
        for idx in cut_ids:
            center += new_verts[idx]
        center /= len(cut_ids)
        ref = Vector((1.0, 0.0, 0.0)) if abs(no.x) < 0.85 else Vector((0.0, 1.0, 0.0))
        u = (ref - no * no.dot(ref)).normalized()
        v = no.cross(u)
        ordered = sorted(cut_ids, key=lambda idx: math.atan2((new_verts[idx] - center).dot(v), (new_verts[idx] - center).dot(u)))
        if len(ordered) >= 3:
            new_faces.append(ordered)

    if len(new_faces) < 4:
        return None
    return {"verts": new_verts, "faces": new_faces}


def voronoi_cells(primitives, seeds):
    """Split a list of convex primitives into Voronoi cells.

    primitives: list of dicts {"poly": polyhedron, "zone": zone_name}
    seeds: list of Vector positions
    returns: list (one per seed) of list of dicts {"poly": polyhedron, "zone": zone_name}
    """
    seed_vecs = [Vector(s) for s in seeds]
    cells = [[] for _ in seeds]
    for prim in primitives:
        base_poly = prim["poly"]
        zone = prim["zone"]
        for i, si in enumerate(seed_vecs):
            poly = _copy_poly(base_poly)
            for j, sj in enumerate(seed_vecs):
                if i == j:
                    continue
                no = sj - si
                if no.length < 1e-8:
                    continue
                co = (si + sj) * 0.5
                poly = clip_polyhedron(poly, co, no)
                if poly is None:
                    break
            if poly is not None and len(poly["verts"]) >= 4 and len(poly["faces"]) >= 4:
                cells[i].append({"poly": poly, "zone": zone})
    return cells


def polys_bounds(polys):
    pts = [v for item in polys for v in item["poly"]["verts"]]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx


def polys_to_geometries(polys, origin):
    """Convert clipped convex polys into fan-triangulated geometry tuples recentered at origin."""
    out = []
    for item in polys:
        poly = item["poly"]
        verts_world = poly["verts"]
        local = [v - origin for v in verts_world]
        faces = []
        for face in poly["faces"]:
            if len(face) < 3:
                continue
            for k in range(1, len(face) - 1):
                faces.append((face[0], face[k], face[k + 1]))
        if not faces:
            continue
        # planar-ish UVs in chunk-local space, scaled gently
        uvs = []
        for p in local:
            u = 0.5 + p.x * 0.32 + p.y * 0.18
            v = 0.5 + p.z * 0.32
            uvs.append((min(0.98, max(0.02, u)), min(0.98, max(0.02, v))))
        out.append((local, faces, uvs, item["zone"]))
    return out
