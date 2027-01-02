"""R14-2-T2: hand-bone weapon sockets for canon hero/boss weapons.

Detaches Avasta's double-ring cyan Chakra Staff, Zohak's crystal spear and
Vizukama's broadsword from the body mesh: each weapon is its own rigidly skinned
mesh weighted 100% to the right hand bone (`Hand.R`), so it follows every attack
and transformation without ever clipping through a shoulder. The glTF exporter
writes it as a sibling node/primitive with its own material and the socket name
`Weapon.<id>`.
"""

from __future__ import annotations

import math

import bpy
from mathutils import Vector

WEAPON_SPECS = {
    "avasta": {"kind": "chakra_staff", "length": 2.15, "color": (0.05, 0.78, 1.0), "metal": 0.35},
    "zohak": {"kind": "crystal_spear", "length": 2.7, "color": (1.0, 0.26, 0.16), "metal": 0.7},
    "vizukama": {"kind": "broadsword", "length": 1.85, "color": (0.62, 0.72, 0.9), "metal": 0.9},
}


def _make_material(name, color, metal, emission=0.0):
    mat = bpy.data.materials.get(name)
    if mat is not None:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (color[0], color[1], color[2], 1.0)
        bsdf.inputs["Metallic"].default_value = float(metal)
        bsdf.inputs["Roughness"].default_value = 0.28
        if emission > 0:
            try:
                bsdf.inputs["Emission Color"].default_value = (color[0], color[1], color[2], 1.0)
                bsdf.inputs["Emission Strength"].default_value = emission
            except Exception:
                pass
    return mat


def _mesh_from_parts(name, verts, faces, uvs, material):
    mesh = bpy.data.meshes.new(name + "_mesh")
    mesh.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    mesh.update()
    uvl = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            vi = mesh.loops[li].vertex_index
            if vi < len(uvs):
                uvl.data[li].uv = uvs[vi]
        poly.use_smooth = True
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def _add_box(verts, faces, uvs, center, half):
    cx, cy, cz = center
    hx, hy, hz = half
    base = len(verts)
    pts = [
        (cx - hx, cy - hy, cz - hz), (cx + hx, cy - hy, cz - hz),
        (cx + hx, cy + hy, cz - hz), (cx - hx, cy + hy, cz - hz),
        (cx - hx, cy - hy, cz + hz), (cx + hx, cy - hy, cz + hz),
        (cx + hx, cy + hy, cz + hz), (cx - hx, cy + hy, cz + hz),
    ]
    verts.extend(pts)
    uvs.extend([(0.5, 0.5)] * 8)
    quads = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)]
    for q in quads:
        faces.append(tuple(base + i for i in q))


def _add_ring(verts, faces, uvs, center, radius, tube, axis_y=True, segments=18):
    base = len(verts)
    cx, cy, cz = center
    sides = 8
    for i in range(segments):
        a = (i / segments) * 2.0 * math.pi
        # Ring lies in the XZ plane around the staff axis (Y).
        px = cx + radius * math.cos(a)
        pz = cz + radius * math.sin(a)
        for j in range(sides):
            b = (j / sides) * 2.0 * math.pi
            rr = tube * math.cos(b)
            ry = tube * math.sin(b)
            nx = math.cos(a)
            nz = math.sin(a)
            verts.append((px + nx * rr, cy + ry, pz + nz * rr))
            uvs.append((0.5, 0.5))
    for i in range(segments):
        ni = (i + 1) % segments
        for j in range(sides):
            nj = (j + 1) % sides
            a0 = base + i * sides + j
            a1 = base + ni * sides + j
            a2 = base + ni * sides + nj
            a3 = base + i * sides + nj
            faces.append((a0, a1, a2, a3))


def attach_weapon_socket(arm, spec, L, atlas_size=1024):
    """Create and bind the hand-socket weapon object (or None when unarmed)."""
    idn = spec.get("id", "")
    weapon = spec.get("weapon", "none")
    if idn not in WEAPON_SPECS or weapon in ("", "none", None):
        return None
    cfg = WEAPON_SPECS[idn]
    L_H = float(L.get("H", spec.get("height", 1.8)))
    hand_tip = L.get("hand_tip_R")
    wrist = L.get("wrist_R")
    if hand_tip is None or wrist is None:
        return None
    hand_tip = Vector(hand_tip)
    wrist = Vector(wrist)
    hand_dir = (hand_tip - wrist)
    if hand_dir.length < 1e-5:
        hand_dir = Vector((0.0, 0.0, -1.0))
    hand_dir.normalize()
    grip = wrist + hand_dir * max(0.02, (hand_tip - wrist).length * 0.55)
    length = cfg["length"] * (L_H / 1.9)
    name = f"Weapon.{idn}"
    verts, faces, uvs = [], [], []
    blade_mat = _make_material(f"{idn}_weapon_metal", cfg["color"], cfg["metal"], 0.4)
    glow_mat = _make_material(f"{idn}_weapon_glow", (0.2, 0.95, 1.0), 0.2, 2.6)

    # Build the weapon upright along +Z in local space around the grip, then
    # move it into the right hand's rest-pose grip position.
    if cfg["kind"] == "chakra_staff":
        _add_box(verts, faces, uvs, (0, 0, length * 0.5), (0.028, 0.028, length * 0.5))
        _add_ring(verts, faces, uvs, (0, 0, length), 0.24, 0.035)
        _add_ring(verts, faces, uvs, (0, 0, length), 0.13, 0.022)
        _add_box(verts, faces, uvs, (0, 0, length), (0.085, 0.085, 0.085))
    elif cfg["kind"] == "crystal_spear":
        _add_box(verts, faces, uvs, (0, 0, length * 0.48), (0.024, 0.024, length * 0.5))
        _add_box(verts, faces, uvs, (0, 0, length * 1.02), (0.085, 0.05, length * 0.14))
        _add_box(verts, faces, uvs, (0.0, 0.0, length * 0.16), (0.09, 0.09, 0.025))
    else:  # broadsword
        _add_box(verts, faces, uvs, (0, 0, length * 0.5), (0.07, 0.022, length * 0.5))
        _add_box(verts, faces, uvs, (0, 0, length * 0.12), (0.24, 0.04, 0.045))
        _add_box(verts, faces, uvs, (0, 0, -length * 0.08), (0.032, 0.032, length * 0.16))

    obj = _mesh_from_parts(name, verts, faces, uvs, blade_mat if cfg["kind"] != "chakra_staff" else glow_mat)
    # Place the weapon axis along the hand direction, gripping near its lower
    # handle, and move it to the right hand rest-pose position.
    world_center = grip + hand_dir * (length * 0.18)
    obj.location = world_center
    # Rotate local +Z to the hand direction.
    z_axis = Vector((0.0, 0.0, 1.0))
    try:
        obj.rotation_mode = "QUATERNION"
        obj.rotation_quaternion = z_axis.rotation_difference(hand_dir)
    except Exception:
        pass
    bpy.context.view_layer.update()
    try:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    except Exception:
        pass

    # Rigid skin binding to the hand bone keeps it a detachable socket node.
    vg = obj.vertex_groups.new(name="Hand.R")
    vg.add([v.index for v in obj.data.vertices], 1.0, "REPLACE")
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    mod.use_vertex_groups = True
    obj.parent = arm
    try:
        obj.matrix_parent_inverse = arm.matrix_world.inverted()
    except Exception:
        pass
    obj["raj_weapon_socket"] = "Hand.R"
    obj["raj_weapon_kind"] = cfg["kind"]
    print(f"[{idn}] weapon socket attached: {name} ({cfg['kind']})")
    return obj
