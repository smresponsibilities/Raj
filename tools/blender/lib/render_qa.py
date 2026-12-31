"""Headless Blender QA contact-sheet / 6-angle turnaround renderer.

Usage (character turnaround):
  blender --background --factory-startup --python tools/blender/lib/render_qa.py -- \
      --glb build/raw/raj.glb --out artifacts/asset-sheets/raj.png --label raj --turnaround

Usage (city 4-view sheet):
  blender --background --factory-startup --python tools/blender/lib/render_qa.py -- \
      --glb build/raw/temple_spire.glb --out artifacts/asset-sheets/temple_spire.png --label temple_spire --wide

Character sheets render six panels: Front, 3/4 Front, Left Profile, Right
Profile, Back and a Hero Low-Angle Action perspective, against a clean contrast
studio backdrop with 0.5 m striped scale rulers around the model.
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
HEADER_H = 28
LABEL_H = 22

# Minimal 3x5 pixel font (rows top -> bottom, 3 columns per glyph).
_FONT = {
    "A": ("010", "101", "111", "101", "101"),
    "B": ("110", "101", "110", "101", "110"),
    "C": ("011", "100", "100", "100", "011"),
    "D": ("110", "101", "101", "101", "110"),
    "E": ("111", "100", "110", "100", "111"),
    "F": ("111", "100", "110", "100", "100"),
    "G": ("011", "100", "101", "101", "011"),
    "H": ("101", "101", "111", "101", "101"),
    "I": ("111", "010", "010", "010", "111"),
    "J": ("001", "001", "001", "101", "010"),
    "K": ("101", "101", "110", "101", "101"),
    "L": ("100", "100", "100", "100", "111"),
    "M": ("101", "111", "111", "101", "101"),
    "N": ("101", "111", "111", "111", "101"),
    "O": ("010", "101", "101", "101", "010"),
    "P": ("110", "101", "110", "100", "100"),
    "Q": ("010", "101", "101", "111", "011"),
    "R": ("110", "101", "110", "101", "101"),
    "S": ("011", "100", "010", "001", "110"),
    "T": ("111", "010", "010", "010", "010"),
    "U": ("101", "101", "101", "101", "111"),
    "V": ("101", "101", "101", "101", "010"),
    "W": ("101", "101", "111", "111", "101"),
    "X": ("101", "101", "010", "101", "101"),
    "Y": ("101", "101", "010", "010", "010"),
    "Z": ("111", "001", "010", "100", "111"),
    "0": ("111", "101", "101", "101", "111"),
    "1": ("010", "110", "010", "010", "111"),
    "2": ("110", "001", "010", "100", "111"),
    "3": ("110", "001", "010", "001", "110"),
    "4": ("101", "101", "111", "001", "001"),
    "5": ("111", "100", "110", "001", "110"),
    "6": ("011", "100", "111", "101", "111"),
    "7": ("111", "001", "010", "010", "010"),
    "8": ("111", "101", "111", "101", "111"),
    "9": ("111", "101", "111", "001", "110"),
    " ": ("000", "000", "000", "000", "000"),
    "-": ("000", "000", "111", "000", "000"),
    "/": ("001", "001", "010", "100", "100"),
    ".": ("000", "000", "000", "000", "010"),
    ":": ("000", "010", "000", "010", "000"),
    "&": ("010", "101", "010", "101", "011"),
}


def _parse_args():
    argv = sys.argv
    after = argv[argv.index("--") + 1:] if "--" in argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--glb", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--label", default="")
    p.add_argument("--engine", default="auto")
    p.add_argument("--wide", action="store_true")
    p.add_argument("--turnaround", action="store_true")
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


def _simple_material(name, rgb, roughness=0.72, metallic=0.05):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf is not None:
        bsdf.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def _make_ground(z, size):
    verts = [(-size, -size, z), (size, -size, z), (size, size, z), (-size, size, z)]
    faces = [(0, 1, 2, 3)]
    mesh = bpy.data.meshes.new("QA_GroundMesh")
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("QA_Ground", mesh)
    bpy.context.scene.collection.objects.link(obj)
    mesh.materials.append(_simple_material("QA_GroundMat", (0.075, 0.085, 0.115), 0.78, 0.04))
    return obj


def _add_box(verts, faces, cx, cy, z0, z1, half):
    base = len(verts)
    corners = [
        (cx - half, cy - half, z0), (cx + half, cy - half, z0),
        (cx + half, cy + half, z0), (cx - half, cy + half, z0),
        (cx - half, cy - half, z1), (cx + half, cy - half, z1),
        (cx + half, cy + half, z1), (cx - half, cy + half, z1),
    ]
    verts.extend(corners)
    faces.extend([
        (base + 0, base + 1, base + 2, base + 3),
        (base + 4, base + 7, base + 6, base + 5),
        (base + 0, base + 4, base + 5, base + 1),
        (base + 1, base + 5, base + 6, base + 2),
        (base + 2, base + 6, base + 7, base + 3),
        (base + 3, base + 7, base + 4, base + 0),
    ])


def _make_scale_rulers(mn, mx, span):
    """0.25 m alternating dark/light bars around the model; every two bands = 0.5 m."""
    margin = max(0.10, span * 0.045)
    top_z = math.ceil((mx.z - mn.z) / 0.25) * 0.25 + mn.z
    base_z = mn.z
    half = max(0.012, span * 0.006)
    corners = [
        (mn.x - margin, mn.y - margin),
        (mx.x + margin, mn.y - margin),
        (mn.x - margin, mx.y + margin),
        (mx.x + margin, mx.y + margin),
    ]
    dark_v, dark_f = [], []
    light_v, light_f = [], []
    steps = max(2, int(round((top_z - base_z) / 0.25)))
    for (cx, cy) in corners:
        for s in range(steps):
            z0 = base_z + s * 0.25
            z1 = min(top_z, z0 + 0.25)
            if (s % 2) == 0:
                _add_box(dark_v, dark_f, cx, cy, z0, z1, half)
            else:
                _add_box(light_v, light_f, cx, cy, z0, z1, half)
    for name, verts, faces, rgb in (
        ("QA_RulerDark", dark_v, dark_f, (0.035, 0.040, 0.055)),
        ("QA_RulerLight", light_v, light_f, (0.88, 0.84, 0.72)),
    ):
        if not verts:
            continue
        mesh = bpy.data.meshes.new(name + "Mesh")
        mesh.from_pydata(verts, [], faces)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        mesh.materials.append(_simple_material(name + "Mat", rgb, 0.62, 0.05))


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
        # Clean neutral contrast studio backdrop (not near-black) so dark costumes read.
        bg.inputs["Color"].default_value = (0.095, 0.108, 0.145, 1.0)
        bg.inputs["Strength"].default_value = 0.85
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
            scene.eevee.taa_render_samples = 8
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
        scene.view_settings.exposure = 0.05
        scene.view_settings.gamma = 1.0
    except Exception:
        pass


def _view_bounds(points, center, forward):
    up_world = Vector((0.0, 0.0, 1.0))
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
        hmin = min(hmin, h)
        hmax = max(hmax, h)
        vmin = min(vmin, v)
        vmax = max(vmax, v)
    h_mid = (hmin + hmax) * 0.5
    v_mid = (vmin + vmax) * 0.5
    target = center + right * h_mid + up * v_mid
    return right, up, target, hmax - hmin, vmax - vmin


def _render_ortho(scene, camera, points, center, span, deg, out_file):
    W, H = PANEL_W, PANEL_H
    cam_data = camera.data
    cam_data.type = "ORTHO"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.clip_start = 0.05
    cam_data.clip_end = 200.0
    D = max(6.0, span * 2.2)
    a = math.radians(deg)
    forward = Vector((-math.sin(a), math.cos(a), 0.0)).normalized()
    _, _, target, h_ext, v_ext = _view_bounds(points, center, forward)
    loc = target - forward * D
    _look_at(camera, loc, target)
    cam_data.ortho_scale = max(max(1e-3, v_ext) * 1.12, max(1e-3, h_ext) * 1.12 * (H / W))
    scene.render.filepath = out_file
    bpy.ops.render.render(write_still=True)


def _render_hero_low(scene, camera, center, span, mn, out_file):
    W, H = PANEL_W, PANEL_H
    cam_data = camera.data
    cam_data.type = "PERSP"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.lens = 35.0
    cam_data.clip_start = 0.05
    cam_data.clip_end = 220.0
    a = math.radians(28.0)
    forward = Vector((-math.sin(a), math.cos(a), 0.0)).normalized()
    target = center + Vector((0.0, 0.0, span * 0.05))
    D = max(2.6, span * 1.62)
    loc = center - forward * D
    loc.z = mn.z + max(0.16, span * 0.17)
    _look_at(camera, loc, target)
    scene.render.filepath = out_file
    bpy.ops.render.render(write_still=True)


def _draw_text(canvas, text, x, y_top, scale, color):
    """Draw 3x5 bitmap text into a bottom-origin canvas; y_top is the top edge."""
    h, w, _ = canvas.shape
    cx = int(x)
    for ch in text.upper():
        glyph = _FONT.get(ch, _FONT[" "])
        for r, row in enumerate(glyph):
            for c, bit in enumerate(row):
                if bit != "1":
                    continue
                x0 = cx + c * scale
                x1 = x0 + scale
                y1 = int(y_top) - r * scale
                y0 = y1 - scale
                if x0 < 0 or y0 < 0 or x1 > w or y1 > h:
                    continue
                canvas[y0:y1, x0:x1, :] = color
        cx += 4 * scale


def _stitch(tmp_paths, out_path, label, cols, rows, view_labels):
    imgs = []
    for p in tmp_paths:
        img = bpy.data.images.load(p, check_existing=False)
        w, h = img.size[0], img.size[1]
        arr = np.empty(w * h * 4, dtype=np.float32)
        img.pixels.foreach_get(arr)
        arr = arr.reshape((h, w, 4))
        imgs.append(arr[..., :3])
        bpy.data.images.remove(img)
    p_h = imgs[0].shape[0]
    p_w = imgs[0].shape[1]
    total_w = p_w * cols + GAP * (cols + 1)
    total_h = HEADER_H + p_h * rows + GAP * (rows + 1)
    canvas = np.zeros((total_h, total_w, 3), dtype=np.float32)
    canvas[..., 0] = 0.028
    canvas[..., 1] = 0.034
    canvas[..., 2] = 0.055
    for i, arr in enumerate(imgs):
        if arr.shape[0] != p_h or arr.shape[1] != p_w:
            arr = arr[:p_h, :p_w]
        col = i % cols
        row = i // cols
        x0 = GAP + col * (p_w + GAP)
        y0 = total_h - HEADER_H - GAP - (row + 1) * p_h - row * GAP
        y0 = max(0, y0)
        canvas[y0:y0 + p_h, x0:x0 + p_w, :] = arr
        # label chip at the top-left of each panel
        if i < len(view_labels):
            chip_top = y0 + p_h - 4
            chip_bottom = chip_top - LABEL_H
            canvas[chip_bottom:chip_top, x0 + 4:x0 + 4 + min(p_w - 8, 24 + len(view_labels[i]) * 14), :] *= 0.25
            _draw_text(canvas, view_labels[i], x0 + 10, chip_top - 6, 2, np.array([0.98, 0.92, 0.80], dtype=np.float32))
    header_text = f"{label.upper()} - 6-ANGLE TURNAROUND" if len(imgs) == 6 else f"{label.upper()} - TURNAROUND SHEET"
    if len(imgs) == 6:
        header_text += " - SCALE TICKS 0.5M"
    _draw_text(canvas, header_text, GAP + 2, total_h - 7, 2, np.array([0.95, 0.78, 0.42], dtype=np.float32))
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
    print(f"[render_qa] sheet saved: {out_path} ({total_w}x{total_h}) label={label} views={len(imgs)}")


def render_contact_sheet(glb_path, out_path, label="", engine="auto", turnaround=False, wide=False):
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
    if turnaround:
        _make_scale_rulers(mn, mx, span)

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
    print(f"[render_qa] active engine: {scene.render.engine}")

    cam_data = bpy.data.cameras.new("QA_CamData")
    cam_obj = bpy.data.objects.new("QA_Cam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = max(4.0, span * 1.8)
    key_pos = Vector((-span * 1.1, -span * 1.8, span * 1.6))
    fill_pos = Vector((span * 1.7, -span * 1.2, span * 0.7))
    rim_pos = Vector((span * 0.6, span * 2.0, span * 1.8))
    key_e = 135.0 * dist * dist
    _make_area_light("QA_Key", key_pos + center, center + Vector((0, 0, span * 0.08)), key_e, (1.0, 0.94, 0.86), span * 0.85)
    _make_area_light("QA_Fill", fill_pos + center, center, key_e * 0.38, (0.72, 0.84, 1.0), span * 1.1)
    _make_area_light("QA_Rim", rim_pos + center, center + Vector((0, 0, span * 0.15)), key_e * 0.70, (0.55, 0.72, 1.0), span * 0.7)

    tmp_dir = os.path.join(os.path.dirname(os.path.abspath(out_path)), "_qa_tmp")
    os.makedirs(tmp_dir, exist_ok=True)
    base = (label or os.path.splitext(os.path.basename(out_path))[0]).replace(" ", "_")
    view_defs = (
        [("1 FRONT", 0.0), ("2 3/4 FRONT", 35.0), ("3 LEFT PROFILE", 90.0),
         ("4 BACK", 180.0), ("5 HEAD DETAIL", None), ("6 GLB TRI WIRES", None),
         ("7 ATTACK1 MID", None), ("8 RAJ 1.68M REF", None)]
        if turnaround
        else [("1 FRONT", 0.0), ("2 3/4", -38.0), ("3 SIDE", -90.0), ("4 BACK", 180.0)]
    )
    tmp_paths = [os.path.join(tmp_dir, f"{base}_{i}.png") for i in range(len(view_defs))]

    def _render_all():
        for idx, (vname, deg) in enumerate(view_defs):
            if deg is None:
                arm = next(o for o in scene.objects if o.type == 'ARMATURE')
                if idx == 4:
                    head = arm.pose.bones.get('Head')
                    aim = arm.matrix_world @ head.center if head else Vector((center.x, center.y, mx.z - span * .15))
                    _look_at(cam_obj, aim + Vector((0, -6, 0)), aim)
                    cam_data.ortho_scale = span * .46
                    scene.render.filepath = tmp_paths[idx]
                    bpy.ops.render.render(write_still=True)
                elif idx == 5:
                    mods = []
                    try:
                        for obj in meshes:
                            mod = obj.modifiers.new('Topology', 'WIREFRAME')
                            mods.append((obj, mod))
                            mod.use_replace = False
                            mod.thickness = span * .0012
                            mod.material_offset = len(obj.data.materials)
                            obj.data.materials.append(_simple_material('Ink', (.002, .005, .01)))
                        _render_ortho(scene, cam_obj, points, center, span, 35, tmp_paths[idx])
                    finally:
                        for obj, mod in mods:
                            obj.modifiers.remove(mod)
                            obj.data.materials.pop(index=len(obj.data.materials)-1)
                elif idx == 6:
                    # Use the action actually shipped on the NLA track ("Attack1" may be
                    # the procedural base or the retargeted "Attack1_Quat" action).
                    action = None
                    anim = arm.animation_data
                    if anim is not None:
                        for track in anim.nla_tracks:
                            if track.name.lower() == 'attack1' and track.strips:
                                action = track.strips[0].action
                                break
                    if action is None:
                        candidates = [a for a in bpy.data.actions if 'attack1' in a.name.lower()]
                        candidates.sort(key=lambda a: (0 if a.name.endswith('_Quat') else 1, a.name))
                        action = candidates[0] if candidates else None
                    if action is None:
                        raise RuntimeError('no Attack1 action found for mid-attack panel')
                    try:
                        anim = arm.animation_data_create()
                        anim.action = action
                        if len(getattr(action, 'slots', [])) and hasattr(anim, 'action_slot'):
                            anim.action_slot = action.slots[0]
                        mid = int(round(sum(action.frame_range) * 0.5))
                        scene.frame_set(mid)
                        bpy.context.view_layer.update()
                        _render_ortho(scene, cam_obj, _collect_points(meshes), center, span, 35, tmp_paths[idx])
                    finally:
                        _reset_pose_and_collect()
                else:
                    before = set(scene.objects)
                    try:
                        bpy.ops.import_scene.gltf(filepath=os.path.join(os.path.dirname(glb_abs), 'raj.glb'))
                        refs = [o for o in scene.objects if o not in before]
                        _reset_pose_and_collect()
                        bodies = [o for o in refs if o.type == 'MESH']
                        coords = _collect_points(bodies)
                        floor = min(p.z for p in coords)
                        scale = 1.68 / (max(p.z for p in coords) - floor)
                        for obj in refs:
                            if not obj.parent:
                                obj.scale *= scale
                                obj.location = obj.location * scale + Vector((mx.x + .85, 0, mn.z - floor * scale))
                        bpy.context.view_layer.update()
                        _render_ortho(scene, cam_obj, points + _collect_points(bodies), center, span, 0, tmp_paths[idx])
                    finally:
                        for obj in list(scene.objects):
                            if obj not in before:
                                bpy.data.objects.remove(obj, do_unlink=True)
            else:
                _render_ortho(scene, cam_obj, points, center, span, deg, tmp_paths[idx])
            print(f"[render_qa] rendered {vname} -> {tmp_paths[idx]}")

    try:
        _render_all()
    except Exception as exc:
        print(f"[render_qa] engine {scene.render.engine} failed: {exc}")
        if scene.render.engine != "CYCLES":
            print("[render_qa] retrying with CYCLES CPU")
            _configure_engine(scene, "CYCLES")
            _render_all()
        elif scene.render.engine != "BLENDER_WORKBENCH":
            print("[render_qa] retrying with BLENDER_WORKBENCH")
            _configure_engine(scene, "BLENDER_WORKBENCH")
            _render_all()
        else:
            raise

    cols, rows = (4, 2) if turnaround else (4, 1)
    _stitch(tmp_paths, out_path, label, cols, rows, [v[0] for v in view_defs])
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
    render_contact_sheet(ns.glb, ns.out, ns.label, ns.engine, turnaround=ns.turnaround, wide=ns.wide)


if __name__ == "__main__":
    main()
