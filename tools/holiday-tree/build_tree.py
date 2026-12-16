# Procedural Christmas fir for the Lapdle Winter Paddock, rendered in Cycles.
# blender -b -P tools/holiday-tree/build_tree.py -- out.png spots.json  (then bloom + webp: apps/web/public/holiday-tree-3d.webp)
import bpy, bmesh, math, json, sys
import numpy as np
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

argv = sys.argv[sys.argv.index("--") + 1:]
OUT, SPOTS = argv[0], argv[1]
W, H = 520, 610
rng = np.random.default_rng(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, color, rough=0.5, metal=0.0, emit=None, strength=0.0, coat=0.0, attr=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if coat:
        p.inputs["Coat Weight"].default_value = coat
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = strength
    if attr:
        a = nt.nodes.new("ShaderNodeAttribute")
        a.attribute_name = attr
        nt.links.new(a.outputs["Color"], p.inputs["Base Color"])
    return m

def mesh_obj(name, verts, faces, material, cols=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(verts))
    me.vertices.foreach_set("co", np.asarray(verts, np.float32).ravel())
    faces = np.asarray(faces, np.int32)
    n = len(faces)
    k = faces.shape[1]
    me.loops.add(n * k)
    me.loops.foreach_set("vertex_index", faces.ravel())
    me.polygons.add(n)
    me.polygons.foreach_set("loop_start", np.arange(0, n * k, k, dtype=np.int32))
    me.polygons.foreach_set("loop_total", np.full(n, k, np.int32))
    if cols is not None:
        ca = me.color_attributes.new("col", "FLOAT_COLOR", "CORNER")
        ca.data.foreach_set("color", np.repeat(np.asarray(cols, np.float32), k, axis=0).ravel())
    me.update()
    me.validate()
    ob = bpy.data.objects.new(name, me)
    ob.data.materials.append(material)
    sc.collection.objects.link(ob)
    return ob

# ---- skeleton: whorls of drooping branches with side twigs
TOP, BASE = 2.05, 0.2
segs = []      # (p0, p1, outer weight 0..1)
tips = []      # branch points near the surface, for lights and baubles
for z in np.arange(BASE, 2.0, 0.07):
    t = (z - BASE) / (2.0 - BASE)
    n = int(round(8 - 3 * t))
    rot = rng.uniform(0, 2 * np.pi)
    for i in range(n):
        a = rot + i * 2 * np.pi / n + rng.normal(0, 0.18)
        L = (0.05 + 0.82 * (1 - t) ** 1.05) * rng.uniform(0.85, 1.08)
        d = np.array([np.cos(a), np.sin(a), 0.0])
        side = np.array([-np.sin(a), np.cos(a), 0.0])
        zz = z + rng.normal(0, 0.012)
        def at(s):
            return np.array([0, 0, zz]) + d * (L * s) + np.array([0, 0, 0.06 * L * s - 0.22 * L * s * s])
        pts = [at(s) for s in np.linspace(0, 1, 7)]
        for j in range(6):
            segs.append((pts[j], pts[j + 1], j / 5))
        for s in np.linspace(0.85, 1.0, 2):
            tips.append(at(s))
        for s in np.arange(0.18, 0.95, 0.11):
            base = at(s)
            for sgn in (-1, 1):
                l2 = (0.3 * L * (1 - s) + 0.05) * rng.uniform(0.7, 1.1)
                dd = d * 0.55 + side * sgn * 0.85
                dd = dd / np.linalg.norm(dd)
                e = base + dd * l2 + np.array([0, 0, -0.05 * l2])
                m_ = (base + e) / 2 + np.array([0, 0, 0.01 * l2])
                segs.append((base, m_, s))
                segs.append((m_, e, s))
# the leader
for z0 in np.arange(1.85, TOP + 0.08, 0.03):
    segs.append((np.array([0, 0, z0]), np.array([0, 0, z0 + 0.04]), 0.5))

# ---- needles: thin tapered quads all along every segment
P0 = np.array([s[0] for s in segs]); P1 = np.array([s[1] for s in segs]); OW = np.array([s[2] for s in segs])
seglen = np.linalg.norm(P1 - P0, axis=1)
cnt = np.maximum(1, (seglen * 1100).astype(int))
idx = np.repeat(np.arange(len(segs)), cnt)
u = rng.random(len(idx))
base = P0[idx] + (P1[idx] - P0[idx]) * u[:, None]
axis = (P1[idx] - P0[idx]) / np.maximum(seglen[idx], 1e-6)[:, None]
rnd = rng.normal(size=(len(idx), 3))
perp = rnd - axis * np.sum(rnd * axis, 1)[:, None]
perp /= np.linalg.norm(perp, axis=1)[:, None]
dirn = perp * 0.8 + axis * 0.55 + np.array([0, 0, -0.08])
dirn /= np.linalg.norm(dirn, axis=1)[:, None]
height = base[:, 2]
nl = rng.uniform(0.026, 0.042, len(idx)) * (1 - 0.35 * np.clip((height - 1.5) / 0.6, 0, 1))
tip = base + dirn * nl[:, None]
w = np.cross(dirn, rng.normal(size=(len(idx), 3)))
w /= np.linalg.norm(w, axis=1)[:, None]
w *= 0.0011
V = np.stack([base - w, base + w, tip + w * 0.2, tip - w * 0.2], 1).reshape(-1, 3)
F = np.arange(len(V)).reshape(-1, 4)
# colour: dark inside, fresher green at the tips, a few blue-green and yellow-green needles
r = np.linalg.norm(base[:, :2], axis=1)
rmax = np.maximum(0.06, 0.9 * (1 - (height - BASE) / (TOP - BASE)))
outer = np.clip(r / rmax, 0, 1)
g = 0.018 + 0.05 * outer ** 1.5 + rng.normal(0, 0.006, len(idx))
cols = np.stack([g * 0.42, g * 1.0 + 0.004, g * 0.55, np.ones_like(g)], 1)
cols[:, :3] = np.clip(cols[:, :3], 0.002, 1)
print("needles", len(idx))
needle_m = mat("needle", (0.05, 0.12, 0.06), rough=0.45, attr="col")
needle_m.node_tree.nodes["Principled BSDF"].inputs["Specular IOR Level"].default_value = 0.6
mesh_obj("needles", V, F, needle_m, cols)

# twigs, a dark brown core so no sky shows through
bark = mat("bark", (0.06, 0.035, 0.02), rough=0.8)
bm = bmesh.new()
for p0, p1, _ in segs[::1]:
    v = bm.verts.new(p0); v2 = bm.verts.new(p1)
    bm.edges.new((v, v2))
me = bpy.data.meshes.new("twigs"); bm.to_mesh(me); bm.free()
tw = bpy.data.objects.new("twigs", me); sc.collection.objects.link(tw)
tw.data.materials.append(bark)
sk = tw.modifiers.new("skin", "SKIN")
for vtx in tw.data.skin_vertices[0].data:
    vtx.radius = (0.004, 0.004)
bpy.ops.mesh.primitive_cylinder_add(radius=0.045, depth=1.6, location=(0, 0, 0.8))
bpy.context.object.data.materials.append(bark)

# ---- lights: warm micro bulbs on the outer branches
tips = np.array(tips)
outer_pts = tips[rng.permutation(len(tips))]
bulb_m = mat("bulb", (1, 0.8, 0.5), emit=(1.0, 0.68, 0.32), strength=18)
bm = bmesh.new()
nb = 0
for p in outer_pts[:170]:
    q = p + rng.normal(0, 0.02, 3)
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.007, matrix=__import__("mathutils").Matrix.Translation(q))
    nb += 1
me = bpy.data.meshes.new("bulbs"); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new("bulbs", me); ob.data.materials.append(bulb_m); sc.collection.objects.link(ob)

# ---- glass baubles hanging at branch tips
bauble_mats = [
    mat("red", (0.55, 0.015, 0.03), rough=0.12, metal=0.85, coat=1),
    mat("gold", (0.95, 0.62, 0.22), rough=0.18, metal=1.0),
    mat("silver", (0.85, 0.87, 0.9), rough=0.1, metal=1.0),
    mat("wine", (0.25, 0.01, 0.04), rough=0.25, metal=0.6, coat=1),
]
cap_m = mat("cap", (0.8, 0.6, 0.25), rough=0.3, metal=1)
placed = []
for p in tips[rng.permutation(len(tips))]:
    if p[1] > 0.05 or p[2] < 0.5 or len(placed) >= 12:
        continue  # front half only, the back is not seen
    if any(np.linalg.norm(p - q) < 0.22 for q in placed):
        continue
    placed.append(p)
    rad = rng.uniform(0.032, 0.048)
    c = p + np.array([0, 0, -rad - 0.02])
    bpy.ops.mesh.primitive_uv_sphere_add(radius=rad, location=c, segments=32, ring_count=16)
    o = bpy.context.object; bpy.ops.object.shade_smooth()
    o.data.materials.append(bauble_mats[len(placed) % len(bauble_mats)])
    bpy.ops.mesh.primitive_cylinder_add(radius=rad * 0.25, depth=rad * 0.3, location=c + np.array([0, 0, rad]))
    bpy.context.object.data.materials.append(cap_m)

# ---- presents round the trunk
def present(x, y, sx, sy, sz, paper, ribbon, rot):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, sz / 2))
    b = bpy.context.object; b.scale = (sx, sy, sz); b.rotation_euler[2] = rot
    bv = b.modifiers.new("bevel", "BEVEL"); bv.width = 0.008; bv.segments = 3
    b.data.materials.append(paper)
    for (rx, ry) in ((sx + 0.004, 0.03), (0.03, sy + 0.004)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, sz / 2))
        rb = bpy.context.object; rb.scale = (rx, ry, sz + 0.004); rb.rotation_euler[2] = rot
        rb.data.materials.append(ribbon)
    for sgn in (-1, 1):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.035, minor_radius=0.009,
                                         location=(x + sgn * 0.03 * math.cos(rot), y + sgn * 0.03 * math.sin(rot), sz + 0.02),
                                         rotation=(math.pi / 2, 0.35 * sgn, rot))
        bw = bpy.context.object; bw.scale = (1, 0.6, 1); bpy.ops.object.shade_smooth()
        bw.data.materials.append(ribbon)

papers = [
    mat("p_red", (0.42, 0.02, 0.03), rough=0.35, coat=0.4),
    mat("p_green", (0.02, 0.12, 0.05), rough=0.4, coat=0.4),
    mat("p_gold", (0.8, 0.55, 0.2), rough=0.3, metal=0.7),
    mat("p_cream", (0.75, 0.7, 0.6), rough=0.6),
    mat("p_navy", (0.02, 0.04, 0.12), rough=0.4, coat=0.4),
]
rib_gold = mat("r_gold", (0.95, 0.7, 0.3), rough=0.25, metal=1)
rib_red = mat("r_red", (0.6, 0.02, 0.03), rough=0.3, coat=0.6)
rib_white = mat("r_white", (0.85, 0.85, 0.82), rough=0.35)
present(-0.42, -0.45, 0.32, 0.28, 0.26, papers[0], rib_gold, 0.3)
present(0.05, -0.62, 0.36, 0.3, 0.2, papers[3], rib_red, -0.15)
present(0.45, -0.42, 0.28, 0.28, 0.3, papers[1], rib_gold, -0.4)
present(-0.12, -0.85, 0.22, 0.2, 0.14, papers[2], rib_white, 0.5)
present(0.32, -0.8, 0.2, 0.18, 0.12, papers[0], rib_white, 0.2)
present(-0.62, -0.1, 0.24, 0.24, 0.2, papers[4], rib_gold, 0.6)

# floor catches the shadows only
bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, 0))
bpy.context.object.is_shadow_catcher = True

# ---- light and world
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.012, 0.03, 0.022, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
def area(loc, rot, power, color, size):
    bpy.ops.object.light_add(type="AREA", location=loc, rotation=rot)
    l = bpy.context.object.data; l.energy = power; l.color = color; l.size = size
area((-2.2, -3.0, 2.8), (math.radians(58), 0, math.radians(-35)), 260, (1.0, 0.85, 0.7), 2.5)
area((2.6, -1.5, 1.6), (math.radians(70), 0, math.radians(60)), 90, (0.7, 0.8, 1.0), 2.0)
area((0.5, 2.5, 2.5), (math.radians(-60), 0, math.radians(170)), 120, (1.0, 0.9, 0.8), 2.0)

# ---- camera
bpy.ops.object.camera_add(location=(0, -5.6, 1.15), rotation=(math.radians(88.5), 0, 0))
cam = bpy.context.object; sc.camera = cam
cam.data.sensor_fit = "VERTICAL"; cam.data.sensor_height = 24; cam.data.lens = 50

r = sc.render
r.engine = "CYCLES"; r.resolution_x = W; r.resolution_y = H; r.film_transparent = True
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"; r.filepath = OUT
sc.cycles.samples = 160; sc.cycles.use_denoising = True
sc.view_settings.view_transform = "AgX"
try:
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "METAL"; pr.get_devices()
    for d in pr.devices: d.use = True
    sc.cycles.device = "GPU"
except Exception as e:
    print("cpu", e)

# where the player's 14 baubles can hang: outer branch tips at the front, spread out, in image %
cands = []
for p in tips:
    if p[1] > -0.1:
        continue
    v = world_to_camera_view(sc, cam, Vector(p))
    cands.append((v.x * 100, (1 - v.y) * 100, p))
spots = []
for x, y, p in sorted(cands, key=lambda c: c[1]):
    if y < 12 or y > 74:
        continue
    if any(math.hypot(x - a, (y - b) * 1.2) < 9.5 for a, b in spots):
        continue
    if any(np.linalg.norm(p - q) < 0.12 for q in placed):
        continue
    spots.append((round(x), round(y)))
json.dump(spots, open(SPOTS, "w"))
print("spots", len(spots), spots)
# PADDOCK=1: more hanging points for the paddock's daily baubles, clear of the player's (no render)
import os
if os.environ.get("PADDOCK"):
    mine = [tuple(x) for x in json.loads(os.environ["PADDOCK"])]
    more = []
    for x, y, p in sorted(cands, key=lambda c: c[1]):
        if y < 14 or y > 76 or any(math.hypot(x - a, (y - b) * 1.2) < 7.5 for a, b in mine + more):
            continue
        if any(np.linalg.norm(p - q) < 0.1 for q in placed):
            continue
        more.append((round(x), round(y)))
    print("paddock", len(more), more)
    raise SystemExit
bpy.ops.render.render(write_still=True)
