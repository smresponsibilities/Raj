"""Automated LOD1 / LOD2 generation pass for MY NAME IS RAJ.

Usage (inside Blender 5.2 LTS):
  blender --background --factory-startup --python-exit-code 1 \
    --python tools/blender/lod_gen.py -- --generate-lods \
    --raw-dir build/raw --out-dir build/lods \
    --ids temple_spire city_blocks city_props demon_scout \
    --ratios 0.5 0.25

Reads each raw GLB, applies a Collapse Decimate modifier (preserving vertex
groups / skin weights and NLA animation tracks), exports LOD GLBs with the same
glTF flags as the main pipeline and verifies the triangle reduction before
exiting. The GitHub Actions workflow then Meshopt-optimizes and validates them.
"""

import json
import os
import sys
import bpy


def parse_args():
    argv = sys.argv
    argv = argv[argv.index("--") + 1:] if "--" in argv else []
    args = {
        "generate_lods": False,
        "raw_dir": "build/raw",
        "out_dir": "build/lods",
        "stats_dir": "build/stats",
        "ids": [],
        "ratios": [0.5, 0.25],
        "max_tris": [],
    }
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--generate-lods":
            args["generate_lods"] = True
        elif a == "--raw-dir" and i + 1 < len(argv):
            i += 1
            args["raw_dir"] = argv[i]
        elif a == "--out-dir" and i + 1 < len(argv):
            i += 1
            args["out_dir"] = argv[i]
        elif a == "--stats-dir" and i + 1 < len(argv):
            i += 1
            args["stats_dir"] = argv[i]
        elif a == "--ids":
            i += 1
            while i < len(argv) and not argv[i].startswith("--"):
                args["ids"].append(argv[i])
                i += 1
            i -= 1
        elif a == "--ratios":
            i += 1
            ratios = []
            while i < len(argv) and not argv[i].startswith("--"):
                ratios.append(float(argv[i]))
                i += 1
            i -= 1
            if ratios:
                args["ratios"] = ratios
        elif a == "--max-tris":
            i += 1
            caps = []
            while i < len(argv) and not argv[i].startswith("--"):
                caps.append(int(argv[i]))
                i += 1
            i -= 1
            if caps:
                args["max_tris"] = caps
        i += 1
    return args


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def count_triangles(root_objects):
    total = 0
    for obj in root_objects:
        if obj.type != "MESH":
            continue
        mesh = obj.data
        mesh.calc_loop_triangles()
        total += len(mesh.loop_triangles)
    return total


def has_armature(objects):
    return any(o.type == "ARMATURE" for o in objects)


def ensure_nla_tracks(armature, actions):
    """Guarantees every imported glTF animation survives NLA_TRACKS export."""
    anim = armature.animation_data or armature.animation_data_create()
    anim.action = None
    existing_tracks = list(anim.nla_tracks)
    if existing_tracks:
        for track in existing_tracks:
            track.mute = False
        anim.use_nla = True
        return [t.name for t in existing_tracks]

    names = []
    for action in actions:
        name = action.name.split("_")[0] if action.name.endswith("_Armature") else action.name
        track = anim.nla_tracks.new()
        track.name = name
        strip = track.strips.new(name, int(action.frame_range[0]), action)
        strip.name = name
        slot = getattr(anim, "action_slot", None) if hasattr(anim, "action_slot") else None
        if slot is None and hasattr(action, "slots") and len(action.slots) > 0:
            slot = action.slots[0]
        if slot is not None and hasattr(strip, "action_slot"):
            try:
                strip.action_slot = slot
            except Exception as exc:  # pragma: no cover - Blender version bridge
                print("[lod] warning: could not bind action slot:", exc)
        names.append(name)
    anim.use_nla = True
    for track in anim.nla_tracks:
        track.mute = False
    return names


def decimate_mesh_object(obj, ratio):
    if obj.type != "MESH":
        return
    bpy.ops.object.select_all(action="DESELECT")
    obj.hide_set(False)
    obj.hide_viewport = False
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if obj.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    mod = obj.modifiers.new(name="RAJ_LOD_Decimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = float(ratio)
    mod.use_collapse_triangulate = True
    try:
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
    except Exception as exc:
        print("[lod] modifier_move_to_index fallback:", exc)
    bpy.ops.object.modifier_apply(modifier=mod.name)


def export_lod(out_path, animated):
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
    )
    if animated:
        kwargs["export_animation_mode"] = "NLA_TRACKS"
    try:
        bpy.ops.export_scene.gltf(**kwargs)
    except TypeError as exc:
        print("[lod] export retry without export_animation_mode:", exc)
        kwargs.pop("export_animation_mode", None)
        bpy.ops.export_scene.gltf(**kwargs)


def generate_one(asset_id, raw_dir, out_dir, stats_dir, ratios, max_tris=None):
    raw_path = os.path.join(raw_dir, f"{asset_id}.glb")
    if not os.path.isfile(raw_path):
        raise RuntimeError(f"Missing raw GLB: {raw_path}")
    max_tris = max_tris or []
    for idx, ratio in enumerate(ratios):
        level = idx + 1
        reset_scene()
        bpy.ops.import_scene.gltf(filepath=raw_path)
        objects = list(bpy.context.scene.objects)
        meshes = [o for o in objects if o.type == "MESH"]
        if not meshes:
            raise RuntimeError(f"No mesh objects imported from {raw_path}")
        animated = has_armature(objects)
        actions = list(bpy.data.actions)
        if animated:
            for obj in objects:
                if obj.type == "ARMATURE":
                    ensure_nla_tracks(obj, actions)
        before = count_triangles(meshes)
        budget = int(max_tris[idx]) if idx < len(max_tris) and max_tris[idx] > 0 else 0
        effective_ratio = float(ratio)
        if budget and before > 0:
            effective_ratio = min(effective_ratio, budget / float(before))
        for mesh_obj in meshes:
            decimate_mesh_object(mesh_obj, effective_ratio)
        after = count_triangles(meshes)
        if after <= 0:
            raise RuntimeError(f"LOD decimate produced an empty mesh for {asset_id} lod{level}")
        max_allowed = before * 0.82 if level == 1 else before * 0.5
        if after > max_allowed:
            raise RuntimeError(
                f"{asset_id} lod{level} triangle reduction too weak: {before} -> {after} (ratio {after / before:.2f})"
            )
        if budget and after > budget:
            raise RuntimeError(
                f"{asset_id} lod{level} exceeds absolute budget: {after} > {budget} tris"
            )
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, f"{asset_id}_lod{level}.glb")
        export_lod(out_path, animated)
        if not os.path.isfile(out_path):
            raise RuntimeError(f"LOD export missing: {out_path}")
        os.makedirs(stats_dir, exist_ok=True)
        stats = {
            "id": asset_id,
            "level": level,
            "target_ratio": ratio,
            "effective_ratio": round(effective_ratio, 4),
            "budget_tris": budget or None,
            "triangles_before": before,
            "triangles_after": after,
            "actual_ratio": round(after / max(1, before), 4),
            "animated": animated,
            "bytes": os.path.getsize(out_path),
        }
        with open(os.path.join(stats_dir, f"lod_{asset_id}_{level}.json"), "w", encoding="utf-8") as fh:
            json.dump(stats, fh, indent=2)
        print(
            f"[LOD] {asset_id} lod{level}: {before} -> {after} tris "
            f"({stats['actual_ratio'] * 100:.1f}%) {stats['bytes']} bytes"
        )


def main():
    args = parse_args()
    if not args["generate_lods"]:
        print("[LOD] nothing to do (pass --generate-lods)")
        return
    if not args["ids"]:
        raise RuntimeError("--ids is required with --generate-lods")
    for asset_id in args["ids"]:
        generate_one(asset_id, args["raw_dir"], args["out_dir"], args["stats_dir"], args["ratios"], args["max_tris"])
    print("[LOD] --generate-lods completed for:", ", ".join(args["ids"]))


if __name__ == "__main__":
    main()
