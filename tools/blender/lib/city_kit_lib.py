"""CC0 city-kit integration (R8-3-T4).

Vendors real CC BY 4.0 / CC0 modular city props (Polyfork) into
assets/cc0_kits/city_modular/ and swaps them for their primitive equivalents
when present: market stalls, the stone arch gate and destructible-style
boulders, plus sandstone temple column runs for block accents.

Every kit GLB is normalised to the pipeline convention (feet at z=0, centred in
X/Y, canonical width) and guaranteed to carry NORMAL + TEXCOORD_0 so Gate C
stays green. When a kit file is missing the procedural builder is used, so the
city build never depends on the network.
"""

import os

import bpy
from mathutils import Matrix, Vector

try:
    from rig_lib import ROOT_DIR
except ImportError:  # running from tools/blender/city
    import sys
    sys.path.append(os.path.join(os.path.dirname(os.path.abspath(__file__))))
    from rig_lib import ROOT_DIR

KIT_DIR = os.path.join(ROOT_DIR, "assets", "cc0_kits", "city_modular")

KIT_PROPS = {
    "prop_market_stall_a": ("market_stall.glb", 3.4, 0.0),
    "prop_market_stall_b": ("market_stall.glb", 3.0, 0.0),
    "prop_arch_gate": ("stone_arch_gate.glb", 4.0, 0.0),
    "prop_boulder_a": ("limestone_boulder.glb", 1.5, 0.0),
    "prop_boulder_b": ("claw_scored_boulder.glb", 1.9, 0.0),
    "prop_boulder_c": ("red_scoria_rock.glb", 0.8, 0.0),
    "prop_temple_column_run": ("temple_column_run.glb", 1.4, 0.0),
}

KIT_CREDITS = {
    "market_stall.glb": "Souvenir Stand by Polyfork (https://polyfork.dev/asset/souvenir-stand-4ab3f6), CC BY 4.0",
    "stone_arch_gate.glb": "Arched Cemetery Gate by Polyfork (https://polyfork.dev/asset/arched-cemetery-gate-bdca7c), CC BY 4.0",
    "limestone_boulder.glb": "Limestone Boulder by Polyfork (https://polyfork.dev/asset/limestone-boulder-60c5ca), CC BY 4.0",
    "claw_scored_boulder.glb": "Claw-Scored Boulder by Polyfork (https://polyfork.dev/asset/claw-scored-boulder-c756f3), CC BY 4.0",
    "red_scoria_rock.glb": "Red Scoria Rock by Polyfork (https://polyfork.dev/asset/red-scoria-rock-35bb9c), CC BY 4.0",
    "temple_column_run.glb": "Column Run by Polyfork (https://polyfork.dev/asset/column-run-018da3), CC BY 4.0",
}


def kit_prop_installed(prop_id, temp_name=None, atlas=None, material=None, zone=None):
    """Import + normalise the vendored CC0 kit GLB for prop_id, or return None."""
    entry = KIT_PROPS.get(prop_id)
    if entry is None:
        return None
    filename, target_width, yaw_deg = entry
    glb_path = os.path.join(KIT_DIR, filename)
    if not os.path.isfile(glb_path):
        print(f"[city-kit] no vendored kit for {prop_id} ({filename}); keeping procedural build")
        return None

    before = set(bpy.data.objects)
    try:
        bpy.ops.import_scene.gltf(filepath=glb_path)
    except Exception as exc:
        print(f"[city-kit] import failed for {glb_path}: {exc}")
        return None
    imported = [o for o in bpy.data.objects if o not in before]
    imported_names = [o.name for o in imported]
    meshes = [o for o in imported if o.type == "MESH"]
    if not meshes:
        print(f"[city-kit] {glb_path} has no mesh objects")
        _purge(imported)
        return None

    for o in bpy.context.view_layer.objects:
        if o is not None:
            o.select_set(False)
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

    if abs(float(yaw_deg)) > 1e-6:
        obj.rotation_mode = "XYZ"
        obj.rotation_euler[2] = 3.14159265 * float(yaw_deg) / 180.0
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # Normalise: feet at z=0, centred, canonical width.
    coords = [obj.matrix_world @ v.co for v in obj.data.vertices]
    if not coords:
        _purge(imported + [obj])
        return None
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    width = max(1e-5, mx.x - mn.x)
    s = float(target_width) / width
    obj.data.transform(Matrix.Scale(s, 4))
    coords = [v.co for v in obj.data.vertices]
    mn = Vector((min(p.x for p in coords), min(p.y for p in coords), min(p.z for p in coords)))
    mx = Vector((max(p.x for p in coords), max(p.y for p in coords), max(p.z for p in coords)))
    obj.data.transform(Matrix.Translation(
        (-(mn.x + mx.x) * 0.5, -(mn.y + mx.y) * 0.5, -mn.z)))

    # Gate C requirements: every primitive needs NORMAL and TEXCOORD_0, and the
    # whole city mesh must share one atlas material (gltf-transform prune drops
    # UVs bound to untextured source materials).
    mesh = obj.data
    uv_layer = mesh.uv_layers.active or (mesh.uv_layers[0] if len(mesh.uv_layers) else None)
    has_source_uv = uv_layer is not None
    if uv_layer is None:
        uv_layer = mesh.uv_layers.new(name="UVMap")
    mesh.update()
    xs = [v.co.x for v in mesh.vertices]
    zs = [v.co.z for v in mesh.vertices]
    x0, x1 = min(xs), max(xs)
    z0, z1 = min(zs), max(zs)
    span = max(1e-5, max(x1 - x0, z1 - z0))
    use_atlas = bool(atlas is not None and material is not None and zone in getattr(atlas, "zone_info", {}))
    for poly in mesh.polygons:
        for li in poly.loop_indices:
            if has_source_uv:
                u, v = uv_layer.data[li].uv
                tu = float(u) % 1.0
                tv = float(v) % 1.0
            else:
                co = mesh.vertices[mesh.loops[li].vertex_index].co
                tu = ((co.x - x0) / span) % 1.0
                tv = ((co.z - z0) / span) % 1.0
            uv_layer.data[li].uv = atlas.map_uv(zone, tu, tv) if use_atlas else (tu, tv)
        if not has_source_uv:
            poly.use_smooth = False
        if use_atlas:
            poly.material_index = 0
    if use_atlas:
        mesh.materials.clear()
        mesh.materials.append(material)

    name = temp_name or prop_id
    obj.name = name + "_Kit"
    obj.data.name = name + "_KitMesh"
    print(f"[city-kit] using CC0 kit mesh for {prop_id} <- {filename} "
          f"({KIT_CREDITS.get(filename, 'unknown credit')})")

    # Remove leftover import empties/armatures; keep only the kit mesh. Joined-away
    # mesh objects are already invalidated, so iterate live objects by recorded name.
    for o in list(bpy.data.objects):
        if o is obj or o.name not in imported_names:
            continue
        if o.type in {"ARMATURE", "EMPTY"}:
            try:
                bpy.data.objects.remove(o, do_unlink=True)
            except Exception:
                pass
    try:
        bpy.context.view_layer.update()
    except Exception:
        pass
    return obj


def _purge(objects):
    for o in objects:
        try:
            bpy.data.objects.remove(o, do_unlink=True)
        except Exception:
            pass
    try:
        bpy.context.view_layer.update()
    except Exception:
        pass
