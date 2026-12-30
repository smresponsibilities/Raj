"""Static (unrigged) asset builder for the Mystic City modular kit."""

import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from material_lib import AtlasMaterial
from rig_lib import ROOT_DIR


class StaticBuilder:
    def __init__(self, name, zones, seed=1337, emission_strength=3.5, texture_prefix=None, atlas_size=1024):
        self.name = name
        self.atlas = AtlasMaterial(
            name=texture_prefix or name,
            zones=zones,
            size=atlas_size,
            seed=seed,
            emission_strength=emission_strength,
        )
        self.material = self.atlas.material
        self.groups = {}
        self.objects = []

    def add(self, group, part_name, geom, zone, smooth=True, mods=None, matrix=None, recalc=True):
        if geom is None:
            return None
        if isinstance(geom, list):
            from geom_lib import combine_geoms
            geom = combine_geoms(geom)
        verts, faces, uvs = geom
        if len(verts) == 0 or len(faces) == 0:
            return None
        if zone not in self.atlas.zone_info:
            raise ValueError(f"{self.name}: unknown zone '{zone}' for {part_name}")
        if matrix is not None:
            verts = [matrix @ Vector(p) for p in verts]
        mesh = bpy.data.meshes.new(part_name + "_mesh")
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
        mapped = [self.atlas.map_uv(zone, uv[0], uv[1]) for uv in uvs]
        for poly in mesh.polygons:
            for li in poly.loop_indices:
                vi = loops[li].vertex_index
                uv_data[li].uv = mapped[vi]
            poly.use_smooth = bool(smooth)
        mesh.materials.append(self.material)
        obj = bpy.data.objects.new(f"{self.name}_{part_name}", mesh)
        bpy.context.collection.objects.link(obj)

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
                    raise ValueError("Unknown modifier: " + kind)
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception as exc:
                    print(f"[{self.name}] modifier failed on {part_name}: {exc}")
                    try:
                        obj.modifiers.remove(mod)
                    except Exception:
                        pass
        self.groups.setdefault(group, []).append(obj)
        return obj

    def join_group(self, group, object_name, location=(0.0, 0.0, 0.0), finalize=True):
        objs = self.groups.get(group, [])
        if not objs:
            return None
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        obj.name = object_name
        obj.data.name = object_name + "_Mesh"
        obj.location = Vector(location)
        if finalize:
            self.objects.append(obj)
        return obj

    def export(self, out_path):
        os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
        for o in bpy.context.view_layer.objects:
            o.select_set(False)
        for o in self.objects:
            o.select_set(True)
        if self.objects:
            bpy.context.view_layer.objects.active = self.objects[0]
        bpy.ops.export_scene.gltf(
            filepath=out_path,
            export_format="GLB",
            export_apply=True,
            export_animations=True,
            export_force_sampling=True,
            export_cameras=False,
            export_lights=False,
            check_existing=False,
        )
        tris = 0
        for o in self.objects:
            tris += sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        print(f"[city] exported {out_path} objects={[o.name for o in self.objects]} tris={tris}")
        return {"path": out_path, "objects": [o.name for o in self.objects], "triangles": tris}
