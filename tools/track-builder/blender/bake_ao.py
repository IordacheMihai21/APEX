"""
Bakes ambient occlusion for a car (run by the car build scripts, not by hand):

  blender --background --factory-startup --python bake_ao.py -- IN.glb OUT.glb AO_DIR SIZE MESH [MESH...]

Opens IN.glb (uncompressed, from the build), gives each named mesh its own UV layout and bakes the occlusion of the
whole car onto it (Cycles: the crevices, under the wings, round the cockpit), saves AO_DIR/<mesh>.png and writes the
car with its UVs to OUT.glb. The build attaches the PNGs as each material's occlusion texture. The other meshes (the
tyres, which the game redraws, and the rims) are left as they are.

With BAKE_RECALC=1 each baked mesh first gets its faces turned outward (for sources wound both ways, like an STL whose
halves are mirrored) and its normals smoothed again under 40 degrees, so the bake looks out of the car, not into it.

Open sheets can't be turned outward for certain, so every mesh is baked from both sides and each spot keeps the more open
one: the side that is seen.
"""
import math
import os
import sys

import bpy
import numpy as np

argv = sys.argv[sys.argv.index("--") + 1 :]
src, out, ao_dir, size, names = argv[0], argv[1], argv[2], int(argv[3]), set(argv[4:])
recalc = os.environ.get("BAKE_RECALC") == "1"
os.makedirs(ao_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src, import_shading="NORMALS")

scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 96
scene.cycles.use_denoising = False
# the GPU when there is one (Metal on a Mac), else the CPU
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception:
    scene.cycles.device = "CPU"
# occlusion within 35 cm: the gaps between parts, not the whole car darkening its own middle
scene.world = scene.world or bpy.data.worlds.new("world")
scene.world.light_settings.distance = 0.35
scene.render.bake.margin = 8

done = []
for ob in [o for o in scene.objects if o.type == "MESH"]:
    key = ob.data.materials[0].name if ob.data.materials else ""
    if key not in names:
        continue
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    # its own UV layout, the only one it has
    while ob.data.uv_layers:
        ob.data.uv_layers.remove(ob.data.uv_layers[0])
    ob.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    if recalc:
        # the corners split by normal join again first, or every face would be its own island to turn
        bpy.ops.mesh.remove_doubles(threshold=1e-5)
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.004, area_weight=1.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    if recalc:
        # smooth faces, sharp edges over 40 degrees
        ob.data.set_sharp_from_angle(angle=math.radians(40))
    # the bake target: an image node, active, in the mesh's material (one material per baked mesh)
    img = bpy.data.images.new(f"ao-{key}", size, size, alpha=False, float_buffer=False)
    mat = ob.data.materials[0]
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = img
    mat.node_tree.nodes.active = node
    sides = []
    for _ in range(2):
        bpy.ops.object.bake(type="AO", margin=8, use_clear=True)
        px = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(px)
        sides.append(px)
        ob.data.flip_normals()
    img.pixels.foreach_set(np.maximum(*sides))
    img.update()
    img.filepath_raw = os.path.join(ao_dir, f"{key}.png")
    img.file_format = "PNG"
    img.save()
    # the bake node is only the target: out again, so the export keeps the plain material
    mat.node_tree.nodes.remove(node)
    done.append(key)
    print(f"baked {key}: {len(ob.data.polygons)} faces", flush=True)

missing = names - set(done)
if missing:
    raise SystemExit(f"no mesh with material {sorted(missing)}")

bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_extras=True, export_texcoords=True, export_normals=True, export_materials="EXPORT", export_image_format="NONE")
print("wrote", out, flush=True)
