"""Headless Blender QA contact sheet renderer.

Usage:
  blender --background --factory-startup --python tools/blender/lib/render_qa.py -- \
      --glb build/raw/raj.glb --out artifacts/asset-sheets/raj.png --label raj

Imports the raw exported GLB, resets the rig to rest pose, renders four orthographic
studio views (Front, 3/4, Side, Back) with EEVEE (falling back to Workbench/Cycles),
and stitches them horizontally into a single PNG contact sheet.
"""

import os
import sys
import math
import argparse
import bpy
import numpy as np
from mathutils import Vector


PANEL_W = 512
PANEL_H = 640
GAP = 10
PAD = 12


def _parse_args():
    argv = sys.argv
    after = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--glb", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--label", default="")
    p.add_argument("--engine", default="auto")
    p.add_argument("--wide", action="store_true")
    return p.parse_args(after)


def _reset_pose_and_collect():
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    for o in bpy.context.scene.objects:
        if o.type == "ARMATURE":
            anim = o.animation_data
            if anim is not None:
                anim.action = None
                try:
                    anim.use_nla = False
                except Exception:
                    pass
                for tr in anim.nla_tracks:
                    tr.mute = True
            for pb in o.pose.bones:
                pb.rotation_mode = "QUATERNION"
                pb.rotation_quaternion = (1.0, 0.0, 0.0, 0.0)
                pb.location = (0.0, 0.0, 0.0)
                pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()
    return meshes


def _collect_points(meshes):
    pts = []
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        ev = obj.evaluated_get(depsgraph)
        try:
            mesh = ev.to_mesh()
        except Exception:
            mesh = obj.data
        if mesh is None:
            continue
        mw = obj.matrix_world
        step = max(1, len(mesh.vertices) // 4000)
        for i in range(0, len(mesh.vertices), step):
            pts.append(mw @ mesh.vertices[i].co)
        if ev is not obj:
            try:
                ev.to_mesh_clear()
            except Exception:
                pass
    if not pts:
        pts = [Vector((-1, -1, 0)), Vector((1, 1, 2))]
    return pts


def _look_at(cam_obj, location, target):
    cam_obj.location = location
    direction = (Vector(target) - Vector(location)).normalized()
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def _make_ground(z, size):
    verts = [(-size, -size, z), (size, -size, z), (size, size, z), (-size, size, z)]
    faces = [(0, 1, 2, 3)]
    mesh = bpy.data.meshes.new("QA_GroundMesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("QA_Ground", mesh)
    bpy.context.scene.collection.objects.link(obj)
    mat = bpy.data.materials.new("QA_GroundMat")
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (0.035, 0.042, 0.065, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.72
        bsdf.inputs["Metallic"].default_value = 0.05
    mesh.materials.append(mat)
    return obj


def _make_area_light(name, location, target, energy, color, size):
    data = bpy.data.lights.new(name + "Data", type="AREA")
    data.energy = energy
    data.color = color
    data.shape = "DISK"
    data.size = max(0.5, size)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    _look_at(obj, location, target)
    return obj


def _setup_world():
    world = bpy.data.worlds.new("QA_World")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.018, 0.024, 0.045, 1.0)
        bg.inputs["Strength"].default_value = 0.55
    bpy.context.scene.world = world


def _configure_engine(scene, engine):
    if engine == "auto":
        candidates = ["BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH", "CYCLES"]
        for cand in candidates:
            try:
                scene.render.engine = cand
                break
            except Exception:
                continue
    else:
        scene.render.engine = engine
    scene.render.resolution_x = PANEL_W
    scene.render.resolution_y = PANEL_H
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False
    scene.render.use_file_extension = True
    try:
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.film_transparent = False
    except Exception:
        pass
    scene.render.use_compositing = False
    scene.render.use_sequencer = False

    if scene.render.engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.eevee.taa_render_samples = 16
        except Exception:
            pass
        for attr, val in (("use_gtao", True), ("use_bloom", True), ("use_ssr", False), ("use_shadows", True)):
            try:
                setattr(scene.eevee, attr, val)
            except Exception:
                pass
    elif scene.render.engine == "CYCLES":
        scene.cycles.samples = 24
        scene.cycles.use_denoising = False
        try:
            scene.cycles.device = "CPU"
        except Exception:
            pass
    elif scene.render.engine == "BLENDER_WORKBENCH":
        sh = scene.display.shading
        sh.light = "STUDIO"
        sh.color_type = "TEXTURE"
        sh.show_shadows = True
        sh.show_cavity = True
        sh.cavity_type = "BOTH"

    # colour management: crisp studio contrast
    try:
        scene.view_settings.view_transform = "AgX"
        try:
            scene.view_settings.look = "AgX - Medium High Contrast"
        except Exception:
            pass
    except Exception:
        try:
            scene.view_settings.view_transform = "Filmic"
        except Exception:
            scene.view_settings.view_transform = "Standard"
    try:
        scene.view_settings.exposure = 0.25
        scene.view_settings.gamma = 1.0
    except Exception:
        pass


def _render_views(scene, camera, points, center, span, forward_axes, tmp_paths):
    W, H = PANEL_W, PANEL_H
    up_world = Vector((0.0, 0.0, 1.0))
    cam_data = camera.data
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.clip_start = 0.05
    cam_data.clip_end = 200.0
    D = max(6.0, span * 2.2)
    view_angles = [("Front", 0.0), ("ThreeQuarter", -38.0), ("Side", -90.0), ("Back", 180.0)]
    for idx, (vname, deg) in enumerate(view_angles):
        a = math.radians(deg)
        # camera sits at azimuth a in front of the model: front = -Y
        forward = Vector((-math.sin(a), math.cos(a), 0.0)).normalized()
        right = forward.cross(up_world)
        if right.length < 1e-5:
            right = Vector((1.0, 0.0, 0.0))
        right.normalize()
        up = right.cross(forward).normalized()
        hmin = vmin = 1e9
        hmax = vmax = -1e9
        for p in points:
            rel = p - center
            h = rel.dot(right)
            v = rel.dot(up)
            hmin = min(hmin, h); hmax = max(hmax, h)
            vmin = min(vmin, v); vmax = max(vmax, v)
        h_mid = (hmin + hmax) * 0.5
        v_mid = (vmin + vmax) * 0.5
        target = center + right * h_mid + up * v_mid
        loc = target - forward * D
        _look_at(camera, loc, target)
        h_ext = max(1e-3, hmax - hmin)
        v_ext = max(1e-3, vmax - vmin)
        # vertical sensor fit: ortho_scale spans image height; width = scale * W/H
        scale = max(v_ext * 1.12, h_ext * 1.12 * (H / W))
        cam_data.ortho_scale = scale
        out_file = tmp_paths[idx]
        scene.render.filepath = out_file
        bpy.ops.render.render(write_still=True)
        print(f"[render_qa] rendered {vname} -> {out_file}")


def _stitch(tmp_paths, out_path, label):
    imgs = []
    for p in tmp_paths:
        img = bpy.data.images.load(p, check_existing=False)
        w, h = img.size[0], img.size[1]
        arr = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        arr = arr.reshape((h, w, 4))
        imgs.append(arr[..., :3])
        bpy.data.images.remove(img)
    # all panels should be PANEL_W x PANEL_H
    p_h = imgs[0].shape[0]
    p_w = imgs[0].shape[1]
    total_w = p_w * 4 + GAP * 5
    total_h = p_h + GAP * 2
    canvas = np.zeros((total_h, total_w, 3), dtype=np.float32)
    canvas[..., 0] = 0.020
    canvas[..., 1] = 0.026
    canvas[..., 2] = 0.045
    for i, arr in enumerate(imgs):
        if arr.shape[0] != p_h or arr.shape[1] != p_w:
            arr = arr[:p_h, :p_w]
        x0 = GAP + i * (p_w + GAP)
        canvas[GAP:GAP + p_h, x0:x0 + p_w, :] = arr
    rgba = np.ones((total_h, total_w, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(canvas, 0.0, 1.0)
    out_dir = os.path.dirname(os.path.abspath(out_path))
    os.makedirs(out_dir, exist_ok=True)
    out_img = bpy.data.images.new("QA_ContactSheet", width=total_w, height=total_h, alpha=False)
    try:
        out_img.pixels.foreach_set(np.ascontiguousarray(rgba, dtype=np.float32).ravel())
    except Exception:
        out_img.pixels[:] = rgba.ravel().tolist()
    out_img.filepath_raw = out_path
    out_img.file_format = "PNG"
    out_img.save()
    print(f"[render_qa] contact sheet saved: {out_path} ({total_w}x{total_h}) label={label}")


def render_contact_sheet(glb_path, out_path, label="", engine="auto"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    glb_abs = os.path.abspath(glb_path)
    bpy.ops.import_scene.gltf(filepath=glb_abs)
    meshes = _reset_pose_and_collect()
    points = _collect_points(meshes)
    mn = Vector((min(p.x for p in points), min(p.y for p in points), min(p.z for p in points)))
    mx = Vector((max(p.x for p in points), max(p.y for p in points), max(p.z for p in points)))
    center = (mn + mx) * 0.5
    span = max(0.5, max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z))
    scene = bpy.context.scene
    _setup_world()
    ground_z = mn.z - max(0.004, span * 0.006)
    _make_ground(ground_z, max(30.0, span * 12.0))

    if engine == "auto":
        candidates = ["BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "CYCLES", "BLENDER_WORKBENCH"]
    else:
        candidates = [engine]
    chosen = None
    for cand in candidates:
        try:
            scene.render.engine = cand
            chosen = cand
            break
        except Exception:
            continue
    if chosen is None:
        chosen = "BLENDER_WORKBENCH"
    _configure_engine(scene, engine)
    # If engine param was auto, _configure_engine may have selected a different valid engine.
    print(f"[render_qa] active engine: {scene.render.engine}")

    cam_data = bpy.data.cameras.new("QA_CamData")
    cam_obj = bpy.data.objects.new("QA_Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # lights sized relative to the model
    dist = max(4.0, span * 1.8)
    key_pos = Vector((-span * 1.1, -span * 1.8, span * 1.6))
    fill_pos = Vector((span * 1.7, -span * 1.2, span * 0.7))
    rim_pos = Vector((span * 0.6, span * 2.0, span * 1.8))
    key_e = 160.0 * dist * dist
    _make_area_light("QA_Key", key_pos + center, center + Vector((0, 0, span * 0.08)), key_e, (1.0, 0.94, 0.86), span * 0.85)
    _make_area_light("QA_Fill", fill_pos + center, center, key_e * 0.38, (0.72, 0.84, 1.0), span * 1.1)
    _make_area_light("QA_Rim", rim_pos + center, center + Vector((0, 0, span * 0.15)), key_e * 0.75, (0.55, 0.72, 1.0), span * 0.7)

    tmp_dir = os.path.join(os.path.dirname(os.path.abspath(out_path)), "_qa_tmp")
    os.makedirs(tmp_dir, exist_ok=True)
    base = (label or os.path.splitext(os.path.basename(out_path))[0]).replace(" ", "_")
    tmp_paths = [os.path.join(tmp_dir, f"{base}_{i}.png") for i in range(4)]

    try:
        _render_views(scene, cam_obj, points, center, span, None, tmp_paths)
    except Exception as exc:
        print(f"[render_qa] engine {scene.render.engine} failed: {exc}")
        if scene.render.engine != "CYCLES":
            print("[render_qa] retrying with CYCLES CPU")
            _configure_engine(scene, "CYCLES")
            _render_views(scene, cam_obj, points, center, span, None, tmp_paths)
        elif scene.render.engine != "BLENDER_WORKBENCH":
            print("[render_qa] retrying with BLENDER_WORKBENCH")
            _configure_engine(scene, "BLENDER_WORKBENCH")
            _render_views(scene, cam_obj, points, center, span, None, tmp_paths)
        else:
            raise

    _stitch(tmp_paths, out_path, label)
    for p in tmp_paths:
        try:
            os.remove(p)
        except Exception:
            pass
    try:
        os.rmdir(tmp_dir)
    except Exception:
        pass


def main():
    global PANEL_W, PANEL_H
    ns = _parse_args()
    if ns.wide:
        PANEL_W = 800
        PANEL_H = 540
    render_contact_sheet(ns.glb, ns.out, ns.label, ns.engine)


if __name__ == "__main__":
    main()
