"""Blender -b -t 2 -P tools/blender/build_attachments.py. Origin at the socket, Z up."""
from pathlib import Path
import math
import bpy
from mathutils import Vector
out = Path(__file__).resolve().parents[2] / "public/assets/models/attachments"
out.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)

def metal(label, rgb, amount=.65, rough=.29, glow=0):
    m = bpy.data.materials.new(label)
    m.use_nodes = True
    shader = m.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = amount
    shader.inputs["Roughness"].default_value = rough
    if glow:
        shader.inputs["Emission Color"].default_value = (*rgb, 1)
        shader.inputs["Emission Strength"].default_value = glow
    return m

silver = metal("Silver", (.64,.74,.84))
gold = metal("Gold", (.92,.49,.09))
iron = metal("Gunmetal", (.085,.11,.16))
wing = metal("Wing edge", (.22,.085,.29), .24)
onyx = metal("Obsidian", (.059,.022,.095), .3)
aqua = metal("Chakra", (.025,.83,1), .12, .18, 2.4)
ice = metal("Crystal", (.38,.76,1), .31, .16, .32)

def finish(material, bevel=0):
    obj = bpy.context.object
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new("Chamfer","BEVEL")
        mod.width, mod.segments = bevel, 2
    return obj

def shaft(z0,z1,r0,r1,m, n=24):
    bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=r0,radius2=r1,depth=z1-z0,location=(0,0,(z0+z1)/2))
    finish(m,.0015)

def export(name):
    bpy.ops.object.select_all(action='SELECT')
    # Join by finish to keep draw calls low. Preserve transforms in scene nodes.
    for mat in {o.active_material for o in bpy.context.selected_objects}:
        objects=[o for o in bpy.context.scene.objects if o.active_material==mat]
        bpy.ops.object.select_all(action="DESELECT")
        for o in objects: o.select_set(True)
        bpy.context.view_layer.objects.active=objects[0]
        bpy.ops.object.convert(target='MESH')
        if len(objects)>1: bpy.ops.object.join()
        bpy.context.object.name = name+'_'+mat.name
    bpy.ops.export_scene.gltf(filepath=str(out/(name+'.glb')), export_format='GLB',export_apply=True,export_animations=False)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete()

shaft(-.90,.54,.013,.019,silver)
shaft(-.12,.12,.019,.019,iron)
for z in (-.89,-.12,.11,.43,.51): shaft(z,z+.02,.028,.025,silver)
shaft(.51,.59,.039,.014,silver)
for r,w,m in ((.133,.012,silver),(.093,.009,silver),(.055,.005,aqua)):
    bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=w,major_segments=48,minor_segments=10,location=(0,0,.71),rotation=(math.pi/2,0,0))
    finish(m)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3,radius=.041,location=(0,0,.71))
finish(aqua)
export("chakra_staff")
shaft(-.86,.69,.016,.014,iron)
for z in (-.86,-.18,.15,.55,.62): shaft(z,z+.035,.026,.023,gold)
shaft(.66,.76,.019,.053,gold,8)
shaft(.76,.84,.053,.075,ice,6)
shaft(.84,1.08,.075,.001,ice,6)
shaft(-.91,-.86,.001,.025,gold,8)
export("crystal_spear")

def shell(name, points, width, m, depth=0):
    mesh=bpy.data.meshes.new(name)
    n=len(points)
    verts=[(x,depth+y,z) for y in (-width,width) for x,z in points]
    faces=[list(range(n)),list(reversed(range(n,2*n)))]
    faces += [(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    mesh.from_pydata(verts,[],faces)
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active=obj
    finish(m,.004)
    import bmesh
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()

shaft(-.13,.13,.019,.019,iron)
shaft(-.16,-.12,.022,.029,gold)
shell("Guard",[(-.14,.10),(0,.14),(.14,.10),(.13,.15),(0,.19),(-.13,.15)],.022,gold)
shell("Blade",[(-.052,.16),(-.041,.78),(0,.99),(.041,.78),(.052,.16)],.011,silver)
shell("Fuller",[(-.015,.17),(0,.84),(.015,.17)],.013,iron)
export("vizukama_sword")
for sign,side in ((-1,'r'),(1,'l')):
    for k in range(3):
        h=.06*k
        points=[(0,h),(.065,.024+h),(.14,.085+h),(.206,.18+h),(.238,.309+h),
                (.181,.212+h),(.112,.148+h),(.053,.115+h),(-.012,.10+h)]
        shell("Pinion",[(sign*x,z) for x,z in points],.012,silver,.039*k)
    export("kaka_blades_"+side)
for sign in (-1,1):
    points=[(.08,.01),(.26,-.085),(.39,.025),(.47,.153),(.54,.21),(.415,.169),(.32,.136),(.18,.122)]
    shell("Mantle",[(sign*x,z) for x,z in points],.075,onyx)
    shell("Ridge",[(sign*x,z) for x,z in [(.10,.09),(.335,.107),(.54,.21),(.34,.145),(.18,.14)]],.081,wing)
export("kaalicharan_wings")
