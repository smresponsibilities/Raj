"""Selected-to-active texture transfer for static sculpts before skin binding."""
import bpy


def bake_maps(source, target):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 4
    target.data.materials.clear()
    mat = bpy.data.materials.new('Sculpt transfer')
    mat.use_nodes = True
    target.data.materials.append(mat)
    for face in target.data.polygons:
        face.material_index = 0
        face.use_smooth = True
    if not target.data.uv_layers:
        target.data.uv_layers.new()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=0.008)
    bpy.ops.object.mode_set(mode='OBJECT')
    source.select_set(True)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    baked = {}
    for kind in ('DIFFUSE', 'NORMAL'):
        image = bpy.data.images.new(target.name + kind, width=1024, height=1024)
        image.colorspace_settings.name = 'Non-Color' if kind == 'NORMAL' else 'sRGB'
        node = nodes.new('ShaderNodeTexImage')
        node.image = image
        nodes.active = node
        result = bpy.ops.object.bake(type=kind, pass_filter={'COLOR'}, use_selected_to_active=True,
                                     cage_extrusion=0.012, max_ray_distance=0.045, margin=6)
        if 'FINISHED' not in result:
            raise RuntimeError('Transfer failed: ' + kind)
        image.pack()
        baked[kind] = node.outputs['Color']
    normal = nodes.new('ShaderNodeNormalMap')
    links.new(baked['NORMAL'], normal.inputs['Color'])
    links.new(normal.outputs['Normal'], shader.inputs['Normal'])
    links.new(baked['DIFFUSE'], shader.inputs['Base Color'])
    source.select_set(False)
