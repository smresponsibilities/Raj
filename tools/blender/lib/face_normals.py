"""R14-3-T1: Guilty Gear Xrd style face normal editing.

Transfers simplified spherical/ellipsoid normals from a smooth head proxy onto
the character's face vertices with a Blender Data Transfer modifier, applied
before GLB export. Cel-shaded shadows then wrap cleanly across cheeks and
jawlines instead of breaking into nose/eye-socket blotches.

A deterministic direct ellipsoid normal pass is kept as a fallback so a Blender
API change can never leave the face with raw topology normals.
"""

from __future__ import annotations

import bpy
from mathutils import Vector


def _face_ellipsoid(spec, L):
    head_center = L.get("head_center")
    if head_center is None:
        head_base = float(L.get("head_base_z", L.get("neck_z", 0.86 * float(L.get("H", 1.8)))))
        head_top = float(L.get("head_top_z", float(L.get("H", 1.8))))
        head_center = Vector((0.0, 0.0, (head_base + head_top) * 0.5))
    if isinstance(head_center, tuple):
        head_center = Vector(head_center)
    radii = L.get("face_ellipsoid")
    H = float(L.get("H", 1.8))
    if not radii:
        radii = (
            float(L.get("head_w", 0.052 * H)) * 1.22,
            float(L.get("head_d", 0.057 * H)) * 1.22,
            max(0.06 * H, float(L.get("head_h", 0.071 * H)) * 1.35),
        )
    return Vector(head_center), (max(0.01, radii[0]), max(0.01, radii[1]), max(0.01, radii[2]))


def apply_face_normal_edit(body, spec, L) -> dict:
    """Apply proxy Data Transfer custom normals to the head/face region."""
    info = {"applied": False, "used_data_transfer": False, "used_direct_ellipsoid": False, "face_vertices": 0}
    if body is None or getattr(body, "type", "") != "MESH":
        return info
    mesh = body.data
    H = float(L.get("H", spec.get("height", 1.8)))
    center, radii = _face_ellipsoid(spec, L)
    neck_z = float(L.get("neck_z", L.get("head_base_z", 0.825 * H)))
    face_ids = [v.index for v in mesh.vertices if v.co.z >= neck_z]
    if not face_ids:
        return info
    info["face_vertices"] = len(face_ids)

    vg = body.vertex_groups.get("FaceNormalEdit")
    if vg is None:
        vg = body.vertex_groups.new(name="FaceNormalEdit")
    vg.add(face_ids, 1.0, "REPLACE")

    # Smooth ellipsoid head proxy for the Data Transfer modifier.
    proxy = None
    try:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, radius=1.0, location=center)
        proxy = bpy.context.active_object
        proxy.name = f"{spec.get('id', 'face')}_FaceNormalProxy"
        proxy.scale = radii
        bpy.context.view_layer.update()
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        try:
            for poly in proxy.data.polygons:
                poly.use_smooth = True
        except Exception:
            pass

        bpy.ops.object.select_all(action="DESELECT")
        body.select_set(True)
        bpy.context.view_layer.objects.active = body
        mod = body.modifiers.new("FaceNormalTransfer", "DATA_TRANSFER")
        mod.object = proxy
        mod.use_loop_data = True
        mod.vertex_group = vg.name
        try:
            mod.data_types_loops = {"CUSTOM_NORMAL"}
        except Exception:
            try:
                mod.data_types_loops = {"CUSTOM_NORMAL", "NORMAL"}
            except Exception:
                pass
        for mapping in ("NEAREST_POLYNOR", "POLYINTERP_NEAREST", "NEAREST_POLY"):
            try:
                mod.loop_mapping = mapping
                break
            except Exception:
                continue
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
            info["used_data_transfer"] = True
        except Exception as exc:
            print(f"[face_normals] Data Transfer apply failed for {spec.get('id')}: {exc}")
            try:
                body.modifiers.remove(mod)
            except Exception:
                pass
    except Exception as exc:
        print(f"[face_normals] proxy creation failed for {spec.get('id')}: {exc}")
    finally:
        if proxy is not None:
            try:
                bpy.data.objects.remove(proxy, do_unlink=True)
            except Exception:
                pass

    # Direct ellipsoid normals guarantee the smooth wrap even if the modifier
    # path was unavailable (older/newer Blender custom-normal API).
    try:
        face_set = set(face_ids)
        normals = []
        for v in mesh.vertices:
            if v.index in face_set:
                d = Vector(((v.co.x - center.x) / (radii[0] ** 2),
                            (v.co.y - center.y) / (radii[1] ** 2),
                            (v.co.z - center.z) / (radii[2] ** 2)))
                if d.length < 1e-8:
                    d = v.normal.copy()
                normals.append(d.normalized())
            else:
                normals.append(Vector(v.normal))
        mesh.normals_split_custom_set_from_vertices(normals)
        mesh.update()
        info["used_direct_ellipsoid"] = True
    except Exception as exc:
        print(f"[face_normals] direct ellipsoid normals skipped for {spec.get('id')}: {exc}")

    info["applied"] = bool(info["used_data_transfer"] or info["used_direct_ellipsoid"])
    if info["applied"]:
        try:
            body["raj_face_normals"] = "ellipsoid-proxy-data-transfer"
        except Exception:
            pass
    return info
