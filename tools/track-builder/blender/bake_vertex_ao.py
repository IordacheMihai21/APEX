"""
Bakes a car's ambient occlusion onto its vertices (run by bake-vertex-ao.ts, not by hand):

  blender --background --factory-startup --python bake_vertex_ao.py -- DIR

DIR holds, for each mesh i of N: i.pos (float32 xyz, the car's frame) and i.idx (uint32 triangles). Writes i.ao (one
uint8 a vertex, 255 open). Every mesh shades every other one, within 35 cm: the gaps between parts.
"""
import os
import sys

import bpy
import numpy as np

d = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 128
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for dev in prefs.devices:
        dev.use = True
    scene.cycles.device = "GPU"
except Exception:
    scene.cycles.device = "CPU"
scene.world = bpy.data.worlds.new("world")
scene.world.light_settings.distance = 0.35
scene.render.bake.target = "VERTEX_COLORS"

obs = []
n = len([f for f in os.listdir(d) if f.endswith(".pos")])
for i in range(n):
    pos = np.fromfile(os.path.join(d, f"{i}.pos"), np.float32)
    idx = np.fromfile(os.path.join(d, f"{i}.idx"), np.uint32).astype(np.int32)
    me = bpy.data.meshes.new(str(i))
    me.vertices.add(len(pos) // 3)
    me.vertices.foreach_set("co", pos)
    me.loops.add(len(idx))
    me.loops.foreach_set("vertex_index", idx)
    me.polygons.add(len(idx) // 3)
    me.polygons.foreach_set("loop_start", np.arange(0, len(idx), 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.polygons.foreach_set("use_smooth", np.ones(len(idx) // 3, dtype=bool))
    me.materials.append(bpy.data.materials.new(str(i)))
    me.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
    ob = bpy.data.objects.new(str(i), me)
    scene.collection.objects.link(ob)
    obs.append(ob)
for i, ob in enumerate(obs):
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.color_attributes.active_color_index = 0
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    c = np.empty(len(ob.data.vertices) * 4, np.float32)
    ob.data.color_attributes[0].data.foreach_get("color", c)
    ao = np.clip(c[0::4], 0, 1)
    (ao * 255).round().astype(np.uint8).tofile(os.path.join(d, f"{i}.ao"))
    print(f"baked {i}: {len(ao)} vertices, mean {ao.mean():.2f}, dark {(ao < 0.3).mean():.2f}", flush=True)
