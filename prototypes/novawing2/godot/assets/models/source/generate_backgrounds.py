"""NovaWing 2 background/obstacle kits. Run with Blender 4.3+:
blender -b -t 4 -P this_file

Exports asteroid, mine, canyonWall and crystal GLBs into ../ (the models
folder Babylon and Godot load). Coordinates match the fleet convention:
XY gameplay plane, +Z toward the camera, export_yup=False. Canyon wall
inner edge sits at y=0 facing -Y with the body extending to y=+3, so the
bottom wall is the same mesh rotated PI about X.
"""
import bpy
import math
import random
import sys
from pathlib import Path
from mathutils import Vector

BASE = Path(__file__).resolve().parent.parent
RNG = random.Random(20261208)


def material(name, color, metallic=0.1, roughness=0.6, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = roughness
    if emission:
        shader.inputs['Emission Color'].default_value = (*color, 1)
        shader.inputs['Emission Strength'].default_value = emission
    return mat


def mesh(name, verts, faces, mat, parent, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    data.update()
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    for poly in data.polygons:
        poly.use_smooth = smooth
    return obj


def box(name, center, size, mat, parent, bevel=0.0):
    x, y, z = center
    a, b, c = (size[0] / 2, size[1] / 2, size[2] / 2)
    verts = [(x - a, y - b, z - c), (x + a, y - b, z - c), (x + a, y + b, z - c), (x - a, y + b, z - c),
             (x - a, y - b, z + c), (x + a, y - b, z + c), (x + a, y + b, z + c), (x - a, y + b, z + c)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    obj = mesh(name, verts, faces, mat, parent)
    if bevel:
        mod = obj.modifiers.new('Machined edges', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
    return obj


def reset(kind):
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for block in list(bpy.data.materials):
        bpy.data.materials.remove(block)
    for block in list(bpy.data.textures):
        bpy.data.textures.remove(block)
    root = bpy.data.objects.new('Model', None)
    bpy.context.collection.objects.link(root)
    root['asset'] = kind
    return root


def export_and_save(root, kind):
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for obj in [root, *root.children_recursive]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(
        filepath=str(BASE / f'{kind}.glb'), export_format='GLB',
        use_selection=True, export_yup=False, export_materials='EXPORT',
        export_extras=True)
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.wm.save_as_mainfile(filepath=str(BASE / 'source' / f'bg_{kind}.blend'))
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons)
               for o in root.children_recursive if o.type == 'MESH')
    print(f'NW2BG {kind}: {tris} tris')
    return tris


def preview(kind, filepath_name):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 768
    scene.render.resolution_y = 512
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (.02, .03, .06, 1)
    bg.inputs[1].default_value = .5
    scene.view_settings.view_transform = 'AgX'
    for name, pos, power, color in [('Key', (-3, 3, 6), 500, (.8, .88, 1)),
                                    ('Warm rim', (3, -3, 3), 300, (1, .6, .4))]:
        data = bpy.data.lights.new(name, 'AREA')
        data.energy = power
        data.shape = 'DISK'
        data.size = 4
        data.color = color
        obj = bpy.data.objects.new(name, data)
        scene.collection.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (Vector((0, 0, 0)) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    cam_data = bpy.data.cameras.new('Preview camera')
    cam = bpy.data.objects.new('Preview camera', cam_data)
    scene.collection.objects.link(cam)
    cam.location = (.5, -.5, 12)
    cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 5.2 if kind == 'canyonWall' else 3.4
    scene.camera = cam
    scene.render.filepath = str(BASE / 'previews' / filepath_name)
    bpy.ops.render.render(write_still=True)


def asteroid():
    root = reset('asteroid')
    rock = material('asteroid_rock', (.16, .19, .26), .25, .72)
    ore = material('asteroid_ore', (.35, .22, .1), .1, .55)
    tex = bpy.data.textures.new('AsteroidNoise', 'CLOUDS')
    tex.noise_scale = .32
    tex.noise_depth = 3
    specs = [('Asteroid main rock', (0, 0, 0), .95, 5, rock),
             ('Asteroid shoulder rock', (.75, -.4, -.2), .42, 4, ore),
             ('Asteroid shard rock', (-.7, .45, .15), .3, 4, rock)]
    for name, loc, radius, subdiv, mat in specs:
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=radius, location=loc)
        obj = bpy.context.object
        obj.name = name
        obj.data.materials.append(mat)
        obj.parent = root
        obj.rotation_euler = (RNG.uniform(0, 3), RNG.uniform(0, 3), RNG.uniform(0, 3))
        bpy.context.view_layer.update()
        mod = obj.modifiers.new('Rock displacement', 'DISPLACE')
        mod.texture = tex
        mod.strength = radius * .38
        mod.mid_level = .5
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
        for poly in obj.data.polygons:
            poly.use_smooth = False
    return root


def mine():
    root = reset('mine')
    hull = material('mine_hull', (.22, .1, .3), .55, .42)
    steel = material('mine_steel', (.32, .38, .44), .75, .3)
    glow = material('mine_core_glow', (1, .18, .3), .1, .4, emission=2.4)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=.42, location=(0, 0, 0))
    core = bpy.context.object
    core.name = 'Mine armored core'
    core.data.materials.append(hull)
    core.parent = root
    for poly in core.data.polygons:
        poly.use_smooth = True
    bpy.ops.mesh.primitive_torus_add(major_segments=36, minor_segments=10,
                                     major_radius=.44, minor_radius=.05, location=(0, 0, .05))
    band = bpy.context.object
    band.name = 'Mine equator band'
    band.data.materials.append(steel)
    band.parent = root
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=.16, depth=.08, location=(0, 0, .4))
    eye = bpy.context.object
    eye.name = 'Mine armed eye'
    eye.data.materials.append(glow)
    eye.parent = root
    dirs = []
    for _ in range(14):
        while True:
            d = Vector((RNG.uniform(-1, 1), RNG.uniform(-1, 1), RNG.uniform(-.6, 1)))
            if d.length > .3:
                break
        dirs.append(d.normalized())
    for i, d in enumerate(dirs):
        length = RNG.uniform(.22, .38)
        start = d * .34
        end = d * (.34 + length)
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=.055, radius2=.006,
                                        depth=length, location=(start + end) / 2)
        spike = bpy.context.object
        spike.name = f'Mine spike {i}'
        spike.rotation_euler = (end - start).to_track_quat('Z', 'Y').to_euler()
        spike.data.materials.append(steel if i % 3 else glow)
        spike.parent = root
    for i, deg in enumerate([45, 135, 225, 315]):
        a = math.radians(deg)
        box(f'Mine stabilizer fin {i}', (math.cos(a) * .42, math.sin(a) * .42, -.18),
            (.3, .07, .16), hull, root, bevel=.015)
    return root


def canyon_wall():
    root = reset('canyonWall')
    rock = material('canyon_rock', (.17, .1, .07), .05, .85)
    strata = material('canyon_strata', (.27, .16, .1), .05, .8)
    # Closed YZ profile: jagged inner edge (y~0) then body out to y=3.
    profile = [(0.0, -1.1), (0.14, -0.55), (-0.06, 0.15), (0.16, 0.7),
               (0.0, 1.1), (3.0, 1.1), (3.0, -1.1)]
    rings = 22
    length = 18.0
    verts = []
    for r in range(rings):
        x = -length / 2 + length * r / (rings - 1)
        for pi, (py, pz) in enumerate(profile):
            jitter_y = RNG.uniform(-.13, .13) if pi < 5 else RNG.uniform(-.03, .03)
            jitter_z = RNG.uniform(-.09, .09) if pi < 5 else RNG.uniform(-.03, .03)
            verts.append((x, py + jitter_y, pz + jitter_z))
    n = len(profile)
    faces = []
    for r in range(rings - 1):
        for pi in range(n):
            a = r * n + pi
            b = r * n + (pi + 1) % n
            c = (r + 1) * n + (pi + 1) % n
            d = (r + 1) * n + pi
            faces.append((a, b, c, d))
    faces.append(tuple(reversed(range(n))))
    faces.append(tuple(range((rings - 1) * n, rings * n)))
    mesh('CanyonWall jagged prism', verts, faces, rock, root, smooth=False)
    # Strata ledges jut from the inner edge and scroll with the wall.
    for i in range(6):
        x = -7.5 + i * 3.0
        z = -0.7 + (i % 3) * 0.65
        box(f'CanyonWall strata ledge {i}', (x, .12, z), (2.2, .3, .34), strata, root, bevel=.03)
        box(f'CanyonWall crest boulder {i}', (x + 1.1, 2.6, -.6 + (i % 2) * 1.1),
            (.8, .7, .9), strata, root, bevel=.08)
    return root


def crystal():
    root = reset('crystal')
    body = material('crystal_body', (.04, .35, .5), .15, .3, emission=.3)
    tip = material('crystal_tip', (.1, .55, .68), .1, .25, emission=.55)
    specs = [((0, 0, 0), 1.15, .3, 0.0),
             ((.55, -.5, -.15), .8, .22, .5),
             ((-.5, -.55, .1), .68, .19, -0.6),
             ((.35, .62, .2), .55, .16, 1.1),
             ((-.42, .5, -.25), .48, .14, 2.2)]
    for i, (center, length, radius, tilt) in enumerate(specs):
        sides = 6
        verts = [(0, length, 0), (0, -length * .42, 0)]
        for j in range(sides):
            a = math.tau * j / sides + i * .4
            verts.append((math.cos(a) * radius, RNG.uniform(-.04, .04), math.sin(a) * radius))
        faces = []
        for j in range(sides):
            faces.append((0, 2 + j, 2 + (j + 1) % sides))
            faces.append((1, 2 + (j + 1) % sides, 2 + j))
        obj = mesh(f'Crystal shard {i}', verts, faces, body if i else tip, root, smooth=False)
        obj.location = center
        obj.rotation_euler = (tilt * .35, 0, tilt)
    return root


if __name__ == '__main__':
    bpy.context.preferences.filepaths.save_version = 0
    requested = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else \
        ['asteroid', 'mine', 'canyonWall', 'crystal']
    builders = {'asteroid': asteroid, 'mine': mine,
                'canyonWall': canyon_wall, 'crystal': crystal}
    for kind in requested:
        root = builders[kind]()
        export_and_save(root, kind)
        preview(kind, f'bg_{kind}.png')
