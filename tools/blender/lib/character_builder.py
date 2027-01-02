"""Shared character assembly: mesh creation, PBR UV mapping, skinning, budget, export."""

import os
import sys
import json
import math
import argparse
import bpy
import bmesh
from mathutils import Vector

from geom_lib import combine_geoms
from material_lib import AtlasMaterial
from rig_lib import (
    ROOT_DIR,
    clear_scene,
    make_rig,
    raw_asset_exists,
    raw_asset_path,
    import_raw_and_bind,
    nearest_bone_name,
    cc0_animal_exists,
    cc0_animal_path,
    import_cc0_animal,
)

from mpfb_humanoid import MPFB_HUMANOIDS

# R8.5-T2: the four non-humanoid avatars use real CC0/CC-BY species meshes committed under
# assets/cc0_kits/animals/, re-rigged onto the canonical armature with the shared canon PBR
# atlas (sourceType mcp-cc0-rerigged). An assets/raw/<id>.glb TRELLIS.2 sculpt still wins.
CC0_SPECIES = {
    "makad_singh": {
        "zone": "chitin", "alt": None, "rule": None,
        "provenance": "Polyfork tarantula-base (https://polyfork.dev/asset/tarantula-base) CC BY 4.0 — Tarantula by Polyfork; rerigged via rig_lib.import_cc0_animal",
    },
    "naga": {
        "zone": "scales", "alt": "belly", "rule": "lower",
        "provenance": "Polyfork king-cobra-base (https://polyfork.dev/asset/king-cobra-base) CC BY 4.0 — King cobra by Polyfork; rerigged via rig_lib.import_cc0_animal",
    },
    "kaka": {
        "zone": "feather", "alt": None, "rule": None,
        "provenance": "Polyfork crow-base (https://polyfork.dev/asset/crow-base) CC BY 4.0 — Crow by Polyfork; rerigged via rig_lib.import_cc0_animal",
    },
    "mayur": {
        "zone": "feather", "alt": "peacock_eye", "rule": "fan",
        "provenance": "Mint CC0 Peacock (https://mint.gg/free-3d-models/peacock) CC0 1.0; rerigged via rig_lib.import_cc0_animal",
    },
}


class AssetBuilder:
    def __init__(self, spec, arm, L):
        self.spec = spec
        self.id = spec["id"]
        self.arm = arm
        self.L = L
        self.H = L["H"]
        self.zones = spec["zones"]
        self.atlas = AtlasMaterial(
            name=spec.get("atlas_name", self.id.title() + "Atlas"),
            zones=self.zones,
            size=int(spec.get("atlas_size", 1024)),
            seed=float(spec.get("seed", 1337)),
            emission_strength=float(spec.get("emission_strength", 4.0)),
        )
        self.material = self.atlas.material
        self.objects = []
        self.part_count = 0

    def add(self, name, geom, zone, bone=None, weights_fn=None, weights=None, smooth=True,
            mods=None, recalc=True, material=None):
        if geom is None:
            return None
        if isinstance(geom, list):
            geom = combine_geoms(geom)
        verts, faces, uvs = geom
        if len(verts) == 0 or len(faces) == 0:
            return None
        if zone not in self.atlas.zone_info:
            raise ValueError(f"{self.id}: unknown material zone '{zone}' for part '{name}'")
        used_mat = material or self.material
        mesh = bpy.data.meshes.new(name + "_mesh")
        mesh.from_pydata([tuple(p) for p in verts], [], [tuple(f) for f in faces])
        mesh.update()
        if recalc:
            bm = bmesh.new()
            bm.from_mesh(mesh)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(mesh)
            bm.free()
        try:
            mesh.validate(verbose=False, clean_customdata=False)
        except TypeError:
            mesh.validate(verbose=False)
        mesh.update()

        uv_layer = mesh.uv_layers.new(name="UVMap")
        uv_data = uv_layer.data
        loops = mesh.loops
        if len(uvs) != len(verts):
            raise ValueError(f"{self.id}:{name} uv count mismatch ({len(uvs)} != {len(verts)})")
        mapped = [self.atlas.map_uv(zone, uv[0], uv[1]) for uv in uvs]
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = loops[li].vertex_index
                uv_data[li].uv = mapped[vi]
            poly.use_smooth = bool(smooth)
        mesh.materials.append(used_mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj["raj_zone"] = zone

        # Apply authored modifiers (bevel / subdivision / solidify).
        if mods:
            bpy.context.view_layer.objects.active = obj
            for o in bpy.context.view_layer.objects:
                o.select_set(False)
            obj.select_set(True)
            for m in mods:
                kind = m[0].upper()
                if kind == "BEVEL":
                    mod = obj.modifiers.new("Bevel", "BEVEL")
                    mod.width = float(m[1])
                    mod.segments = int(m[2]) if len(m) > 2 else 2
                    mod.limit_method = "ANGLE"
                    mod.angle_limit = math.radians(float(m[3])) if len(m) > 3 else math.radians(35.0)
                    try:
                        mod.harden_normals = False
                    except Exception:
                        pass
                elif kind == "SUBSURF":
                    mod = obj.modifiers.new("Subdivision", "SUBSURF")
                    mod.levels = int(m[1]) if len(m) > 1 else 1
                    mod.render_levels = mod.levels
                elif kind == "SOLIDIFY":
                    mod = obj.modifiers.new("Solidify", "SOLIDIFY")
                    mod.thickness = float(m[1])
                    mod.offset = 0.0
                elif kind == "DECIMATE":
                    mod = obj.modifiers.new("Decimate", "DECIMATE")
                    mod.ratio = float(m[1])
                else:
                    raise ValueError("Unknown modifier kind: " + kind)
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception as exc:
                    print(f"[{self.id}] modifier {kind} on {name} failed: {exc}")
                    obj.modifiers.remove(mod)

        # Bind vertex groups (weights are evaluated after modifiers).
        weights_fn_resolved = None
        if weights is not None and isinstance(weights, dict):
            weights_fn_resolved = lambda co, w=weights: w
        elif bone is not None:
            weights_fn_resolved = lambda co, b=bone: {b: 1.0}
        elif weights_fn is not None:
            weights_fn_resolved = weights_fn
        else:
            weights_fn_resolved = lambda co: {"Root": 1.0}

        group_cache = {}
        for v in obj.data.vertices:
            wmap = weights_fn_resolved(v.co.copy())
            if not wmap:
                wmap = {"Root": 1.0}
            # Retain top 4 influences and normalize.
            items = sorted(((k, float(val)) for k, val in wmap.items() if val > 1e-5), key=lambda x: -x[1])[:4]
            total = sum(val for _, val in items)
            if total <= 1e-8:
                items = [("Root", 1.0)]
                total = 1.0
            for bn, val in items:
                vg = group_cache.get(bn)
                if vg is None:
                    vg = obj.vertex_groups.get(bn) or obj.vertex_groups.new(name=bn)
                    group_cache[bn] = vg
                vg.add([v.index], val / total, "REPLACE")

        self.objects.append(obj)
        self.part_count += 1
        return obj

    def add_many(self, parts):
        for p in parts:
            self.add(**p)


def tri_count_object(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def _apply_single_modifier(obj, mod):
    bpy.context.view_layer.objects.active = obj
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    obj.select_set(True)
    try:
        bpy.ops.object.modifier_apply(modifier=mod.name)
        return True
    except Exception as exc:
        print("[budget] modifier failed:", exc)
        try:
            obj.modifiers.remove(mod)
        except Exception:
            pass
        return False


def finalize_body(builder, mesh_name=None):
    spec = builder.spec
    idn = builder.id
    if not builder.objects:
        raise RuntimeError(f"{idn}: builder created no mesh parts")
    bpy.context.view_layer.objects.active = builder.objects[0]
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in builder.objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = builder.objects[0]
    bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = mesh_name or f"{idn}_Body"
    body.data.name = (mesh_name or f"{idn}_Body") + "Mesh"
    body["raj_source"] = "procedural"
    body["raj_provenance"] = "procedural://tools/blender/lib/archetypes.py"

    target_min = int(spec.get("tris_min", 8000))
    target_max = int(spec.get("tris_max", 16000))
    if target_max > 17500:
        target_max = 17500
    raw_tris = tri_count_object(body)
    print(f"[{idn}] authored triangles: {raw_tris} (target {target_min}-{target_max})")

    if raw_tris > target_max:
        ratio = min(0.98, (target_max * 0.94) / max(1, raw_tris))
        mod = body.modifiers.new("BudgetDecimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        _apply_single_modifier(body, mod)
    elif raw_tris < target_min:
        # Preserve authored silhouette while lifting density into the target window.
        mod = body.modifiers.new("BudgetSubsurf", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        _apply_single_modifier(body, mod)
        now = tri_count_object(body)
        if now > target_max:
            mod = body.modifiers.new("BudgetDecimate", "DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = min(0.98, (target_max * 0.94) / max(1, now))
            _apply_single_modifier(body, mod)

    tris = tri_count_object(body)
    print(f"[{idn}] final triangles: {tris}")

    # Ensure every vertex has at least one bone influence.
    bone_names = [b.name for b in builder.arm.data.bones]
    valid_groups = {g.index: g.name for g in body.vertex_groups if g.name in bone_names}
    fallback_group = {}
    for v in body.data.vertices:
        has = any((g.group in valid_groups and g.weight > 1e-6) for g in v.groups)
        if not has:
            bn = nearest_bone_name(builder.arm, v.co)
            vg = fallback_group.get(bn)
            if vg is None:
                vg = body.vertex_groups.get(bn) or body.vertex_groups.new(name=bn)
                fallback_group[bn] = vg
            vg.add([v.index], 1.0, "REPLACE")

    # Drop vertex groups that reference bones outside this skeleton.
    for g in list(body.vertex_groups):
        if g.name not in bone_names:
            try:
                body.vertex_groups.remove(g)
            except Exception:
                pass

    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = builder.arm
    mod.use_vertex_groups = True
    body.parent = builder.arm
    body.matrix_parent_inverse = builder.arm.matrix_world.inverted()

    # Recalculate outward normals on the final mesh.
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(body.data)
    bm.free()
    body.data.update()
    return body, tris


def export_character(arm, body, spec, L, out_path, tris, source="procedural"):
    from anim_lib import attach_animations

    # R14-3-T1: Guilty Gear Xrd style ellipsoid face normals (smooth cel wrap).
    try:
        from face_normals import apply_face_normal_edit
        fn_info = apply_face_normal_edit(body, spec, L)
        if fn_info.get("applied"):
            print(f"[{spec['id']}] face normal edit applied ({fn_info})")
    except Exception as exc:
        print(f"[{spec['id']}] face normal edit skipped:", exc)

    # R14-2-T2: detach hero/boss weapons into Hand.R sockets (no shoulder clipping).
    try:
        from weapons import attach_weapon_socket
        attach_weapon_socket(arm, spec, L)
    except Exception as exc:
        print(f"[{spec['id']}] weapon socket skipped:", exc)

    clips = attach_animations(arm, spec, L)

    # R8-3-T2: overlay real CC0 Quaternius Universal Animation Library motion on
    # the standard clips when the checksum-verified cache is present.
    try:
        from quaternius_retarget import apply_quaternius_clips
        retargeted = apply_quaternius_clips(arm)
        if retargeted:
            print(f"[{spec['id']}] quaternius retargeted clips: {retargeted}")
    except Exception as exc:
        print(f"[{spec['id']}] quaternius retarget skipped:", exc)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)

    for o in bpy.context.view_layer.objects:
        if o is not None:
            o.select_set(False)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    body.select_set(True)

    kwargs = dict(
        filepath=out_path,
        export_format="GLB",
        export_apply=True,
        export_animations=True,
        export_force_sampling=True,
        export_cameras=False,
        export_lights=False,
        check_existing=False,
        export_extras=True,
        export_animation_mode="NLA_TRACKS",
    )
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError as exc:
        print("[export] retrying with minimal kwargs:", exc)
        kwargs.pop("export_animation_mode", None)
        bpy.ops.export_scene.gltf(**kwargs)

    stats = {
        "id": spec["id"],
        "name": spec.get("name", spec["id"]),
        "source": source,
        "provenance": str(body.get("raj_provenance", "")),
        "triangles": int(tris),
        "joints": len(arm.data.bones),
        "clips": clips,
        "height": float(spec["height"]),
        "archetype": spec.get("archetype", "biped"),
        "emission_strength": float(spec.get("emission_strength", 4.0)),
    }
    stats_dir = os.path.join(ROOT_DIR, "build", "stats")
    try:
        os.makedirs(stats_dir, exist_ok=True)
        with open(os.path.join(stats_dir, spec["id"] + ".json"), "w", encoding="utf-8") as fh:
            json.dump(stats, fh, indent=2)
    except Exception as exc:
        print("[stats] write skipped:", exc)
    print("RAJ_ASSET_STATS " + json.dumps(stats))
    return stats


def build_from_spec(spec, out_dir=None):
    clear_scene()
    arm, L = make_rig(spec)
    idn = spec["id"]
    if out_dir is None:
        out_dir = os.path.join(ROOT_DIR, "build", "raw")
    out_path = os.path.join(out_dir, idn + ".glb")

    if raw_asset_exists(idn):
        raw_path = raw_asset_path(idn)
        print(f"[{idn}] using custom raw asset: {raw_path}")
        body = import_raw_and_bind(
            arm, raw_path, float(spec.get("raw_height", spec["height"])), idn,
            quad_remesh=bool(spec.get("raw_quadremesh", False)),
            yaw_deg=float(spec.get("raw_yaw_deg", 0.0)),
            tris_max=int(spec.get("raw_tris_max", 15500)),
        )
        tris = tri_count_object(body)
        body["raj_source"] = "raw"
        body["raj_provenance"] = "file://assets/raw/" + idn + ".glb"
        return export_character(arm, body, spec, L, out_path, tris, source="raw")

    from archetypes import build_archetype
    builder = AssetBuilder(spec, arm, L)

    # R8-3-T1: real MPFB2 (CC0) anatomical bodies for the nine humanoid ids.
    # No procedural humanoid fallback is allowed to exist after this point.
    if idn in MPFB_HUMANOIDS:
        from mpfb_humanoid import build_mpfb_character  # raises when MPFB2 is missing
        body = build_mpfb_character(arm, spec, L, builder)
        tris = tri_count_object(body)
        return export_character(arm, body, spec, L, out_path, tris, source="mpfb2")

    if idn in CC0_SPECIES and cc0_animal_exists(idn):
        cfg = CC0_SPECIES[idn]
        look = spec.get("look", {})
        zone = look.get(cfg["zone"], cfg["zone"])
        alt = look.get(cfg["alt"], cfg["alt"]) if cfg.get("alt") else None
        body = import_cc0_animal(
            arm, cc0_animal_path(idn), float(spec.get("raw_height", spec["height"])), idn,
            builder.material, builder.atlas, zone, alt_zone=alt, alt_rule=cfg.get("rule"),
            yaw_deg=float(spec.get("raw_yaw_deg", 0.0)),
            tris_min=int(spec.get("tris_min", 8000)),
            tris_max=int(spec.get("raw_tris_max", 15500)),
        )
        tris = tri_count_object(body)
        body["raj_source"] = "mcp-cc0"
        body["raj_provenance"] = cfg["provenance"]
        return export_character(arm, body, spec, L, out_path, tris, source="mcp-cc0")

    build_archetype(builder)
    body, tris = finalize_body(builder)
    return export_character(arm, body, spec, L, out_path, tris, source="procedural")


def run_spec_cli(spec):
    argv = sys.argv
    args_after = argv[argv.index("--") + 1:] if "--" in argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default=None)
    ns, _ = parser.parse_known_args(args_after)
    build_from_spec(spec, ns.out)
