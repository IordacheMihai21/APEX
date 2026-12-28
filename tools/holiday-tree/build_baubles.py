# F1 baubles for the Winter Paddock paddock tree, rendered in Cycles (transparent round them).
# blender -b -P tools/holiday-tree/build_baubles.py -- <design> <out_dir> [frames]
#   design: helmet | livery | flag | tyre | kerb | lights | purple | safety | pole | drs | xmas | trophy ; frames: 1 = a still (bauble.png), N = a turntable (f0001.png ...)
import bpy, os, bmesh, math, sys
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:]
DESIGN, OUT = argv[0], argv[1]
FRAMES = int(argv[2]) if len(argv) > 2 else 1
SIZE = 512 if FRAMES == 1 else 900
HERO = os.environ.get("HERO") == "1"  # vertical 1080x1920 shot: camera pulls back from a macro, bokeh lights behind

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def lin(hexs):
    h = hexs.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

def paint_mat(name, layers, base, rough=0.22, metal=0.15, coat=1.0):
    """layers: [(colour, mask builder)], painted over `base` in order; masks are built from the
    normalised object coordinates, so the edges stay crisp at any size"""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nv = nt.nodes.new("ShaderNodeVectorMath"); nv.operation = "NORMALIZE"
    nt.links.new(tc.outputs["Object"], nv.inputs[0])
    sep = nt.nodes.new("ShaderNodeSeparateXYZ"); nt.links.new(nv.outputs[0], sep.inputs[0])
    X, Y, Z = sep.outputs["X"], sep.outputs["Y"], sep.outputs["Z"]
    def math(op, a, b=None):
        n = nt.nodes.new("ShaderNodeMath"); n.operation = op; n.use_clamp = False
        for i, v in enumerate((a, b)):
            if v is None: continue
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: nt.links.new(v, n.inputs[i])
        return n.outputs[0]
    def step(v, edge, soft=0.008):
        n = nt.nodes.new("ShaderNodeMapRange"); n.clamp = True
        nt.links.new(v, n.inputs["Value"]) if not isinstance(v, (int, float)) else None
        n.inputs["From Min"].default_value = edge - soft; n.inputs["From Max"].default_value = edge + soft
        return n.outputs["Result"]
    def band(v, lo, hi):
        return math("MULTIPLY", step(v, lo), math("SUBTRACT", 1.0, step(v, hi)))
    env = dict(X=X, Y=Y, Z=Z, math=math, step=step, band=band)
    col = nt.nodes.new("ShaderNodeRGB"); col.outputs[0].default_value = (*base, 1); cur = col.outputs[0]
    for colour, fn in layers:
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
        nt.links.new(fn(env), mix.inputs["Factor"])
        nt.links.new(cur, mix.inputs[6])
        mix.inputs[7].default_value = (*colour, 1)
        cur = mix.outputs[2]
    nt.links.new(cur, p.inputs["Base Color"])
    p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat; p.inputs["Coat Roughness"].default_value = 0.03
    return m

def plain(name, col, rough=0.3, metal=0.0, coat=0.0, alpha=1.0, trans=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*lin(col), 1)
    p.inputs["Roughness"].default_value = rough; p.inputs["Metallic"].default_value = metal
    p.inputs["Coat Weight"].default_value = coat
    if trans: p.inputs["Transmission Weight"].default_value = trans
    return m

def ico(radius, subdiv=6):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=radius)
    me = bpy.data.meshes.new("s"); bm.to_mesh(me); bm.free()
    ob = bpy.data.objects.new("s", me); sc.collection.objects.link(ob)
    for f in me.polygons: f.use_smooth = True
    return ob

def set_paint(ob, fn):
    me = ob.data
    ca = me.color_attributes.new("paint", "FLOAT_COLOR", "POINT")
    co = np.zeros(len(me.vertices) * 3, np.float32); me.vertices.foreach_get("co", co); co = co.reshape(-1, 3)
    n = co / np.linalg.norm(co, axis=1)[:, None]
    cols = fn(n)
    ca.data.foreach_set("color", np.concatenate([cols, np.ones((len(cols), 1))], 1).astype(np.float32).ravel())

def hanger(top_z):
    cap = plain("cap", "#c9a646", rough=0.25, metal=1.0)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=0.12, location=(0, 0, top_z + 0.04), vertices=48)
    bpy.context.object.data.materials.append(cap)
    bv = bpy.context.object.modifiers.new("b", "BEVEL"); bv.width = 0.012; bv.segments = 3
    bpy.ops.mesh.primitive_torus_add(major_radius=0.06, minor_radius=0.012, location=(0, 0, top_z + 0.16), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.data.materials.append(cap)
    # the thread it hangs from, up out of the frame
    bpy.ops.mesh.primitive_cylinder_add(radius=0.004, depth=3, location=(0, 0, top_z + 1.7))
    bpy.context.object.data.materials.append(plain("thread", "#d8c79a", rough=0.6))

def wrap_text(ball, body, loc, size, col):
    """Flat text bent onto the sphere: a dense mesh shrink-wrapped onto the glass."""
    bpy.ops.object.text_add(location=loc)
    t = bpy.context.object; t.data.body = body; t.data.size = size; t.data.extrude = 0.0
    # flat letters, shrink-wrapped then thickened: an extruded text collapses its front and back onto the glass
    t.data.font = bpy.data.fonts.load("/System/Library/Fonts/Supplemental/Arial Black.ttf")
    t.data.align_x = "CENTER"; t.data.align_y = "CENTER"
    t.rotation_euler = (math.pi / 2, 0, 0)
    t.data.materials.append(plain("txt", col, rough=0.25, coat=1.0))
    t.parent = root
    bpy.context.view_layer.objects.active = t; t.select_set(True)
    bpy.ops.object.convert(target="MESH")
    bm = bmesh.new(); bm.from_mesh(t.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=4, use_grid_fill=False)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(t.data); bm.free()
    sw = t.modifiers.new("wrap", "SHRINKWRAP"); sw.target = ball; sw.offset = 0.004
    so = t.modifiers.new("thick", "SOLIDIFY"); so.thickness = 0.012; so.offset = 1.0

root = bpy.data.objects.new("root", None); sc.collection.objects.link(root)

if DESIGN == "helmet":
    # an F1 helmet as a glass ornament: shell, dark visor, painted stripes (our own design, no driver's)
    Y, G, B, K = lin("#f4f2ec"), lin("#c8102e"), lin("#e0b33c"), lin("#101014")
    shell = ico(1.0, 5); shell.scale = (0.92, 1.12, 0.95)
    shell.data.materials.append(paint_mat("paint", [
        (G, lambda e: e["band"](e["Z"], -0.02, 0.14)),
        (B, lambda e: e["band"](e["Z"], 0.14, 0.2)),
        (G, lambda e: e["math"]("MULTIPLY", e["step"](e["Z"], 0.5), e["math"]("SUBTRACT", 1.0, e["step"](e["math"]("ABSOLUTE", e["X"]), 0.12)))),
        (K, lambda e: e["math"]("SUBTRACT", 1.0, e["step"](e["Z"], -0.62))),
    ], Y))
    # visor: a dark glossy band across the front
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=96, v_segments=48, radius=1.0)
    for f in list(bm.faces):
        c = f.calc_center_median()
        az = math.degrees(math.atan2(c.x, -c.y))
        if not (-0.02 < c.z < 0.42 and -62 < az < 62):
            bm.faces.remove(f)
    for v in [v for v in bm.verts if not v.link_faces]: bm.verts.remove(v)
    me = bpy.data.meshes.new("visor"); bm.to_mesh(me); bm.free()
    visor = bpy.data.objects.new("visor", me); sc.collection.objects.link(visor)
    visor.scale = (0.95, 1.16, 0.98)
    for f in me.polygons: f.use_smooth = True
    sol = visor.modifiers.new("t", "SOLIDIFY"); sol.thickness = 0.03
    visor.data.materials.append(plain("visor", "#0a0c12", rough=0.04, metal=0.6, coat=1.0))
    # chin and the opening, a darker shade below the visor
    for o in (shell, visor): o.parent = root
    hanger(0.95)
    tilt = (math.radians(-8), 0, math.radians(-28))
elif DESIGN == "livery":
    # a glass bauble in a race livery: deep red, white swoosh, gold pinstripes, black lower half, a white race number
    R, W, Gd, K = lin("#b0101f"), lin("#f2f0ea"), lin("#d9a93a"), lin("#121216")
    ball = ico(1.0, 5)
    sw_ = lambda e: e["math"]("ADD", e["math"]("MULTIPLY", e["Z"], 0.85), e["math"]("MULTIPLY", e["X"], 0.5))
    roundel = lambda e: e["math"]("MULTIPLY", e["math"]("SUBTRACT", 1.0, e["step"](e["math"]("SQRT", e["math"]("ADD",
        e["math"]("POWER", e["math"]("SUBTRACT", e["X"], 0.32), 2.0), e["math"]("POWER", e["math"]("SUBTRACT", e["Z"], 0.42), 2.0))), 0.27)),
        e["math"]("SUBTRACT", 1.0, e["step"](e["Y"], 0.0)))
    ball.data.materials.append(paint_mat("paint", [
        (Gd, lambda e: e["band"](sw_(e), -0.17, 0.18)),
        (W, lambda e: e["band"](sw_(e), -0.1, 0.12)),
        (K, lambda e: e["math"]("SUBTRACT", 1.0, e["step"](e["Z"], -0.55))),
    ], R, rough=0.12, metal=0.25))
    ball.parent = root
    wrap_text(ball, "1", (0.32, -0.99, 0.37), 0.42, "#f2f0ea")  # the number on the roundel
    hanger(1.0)
    tilt = (0, 0, math.radians(-20))
elif DESIGN == "flag":
    # the chequered flag as a glass bauble: black and white squares, a gold band round the middle
    W, K, Gd = lin("#f4f2ec"), lin("#111114"), lin("#d9a93a")
    ball = ico(1.0, 5)
    chk = lambda e: e["step"](e["math"]("MULTIPLY",
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 7.0)),
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCSINE", e["Z"]), 7.0))), 0.0, 0.02)
    ball.data.materials.append(paint_mat("paint", [
        (K, chk),
        (Gd, lambda e: e["band"](e["Z"], -0.06, 0.06)),
    ], W, rough=0.1, metal=0.2))
    ball.parent = root
    hanger(1.0)
    tilt = (math.radians(12), 0, math.radians(-20))
elif DESIGN == "tyre":
    # a slick as an ornament: black rubber, a red soft-compound ring on the sidewall, a gold wheel rim
    bpy.ops.mesh.primitive_torus_add(major_radius=0.6, minor_radius=0.4, major_segments=96, minor_segments=48, rotation=(math.pi / 2, 0, 0))
    tyre = bpy.context.object
    for f in tyre.data.polygons: f.use_smooth = True
    R, Kr = lin("#d81e2c"), lin("#16161a")
    # object coords before the rotation: the sidewall faces local +-Z, the ring sits at a fixed distance from the axis
    rad = lambda e: e["math"]("SQRT", e["math"]("ADD", e["math"]("POWER", e["X"], 2.0), e["math"]("POWER", e["Y"], 2.0)))
    tyre.data.materials.append(paint_mat("rubber", [
        (R, lambda e: e["math"]("MULTIPLY", e["band"](rad(e), 0.86, 0.9), e["step"](e["math"]("ABSOLUTE", e["Z"]), 0.3))),
    ], Kr, rough=0.55, metal=0.0, coat=0.3))
    bpy.ops.mesh.primitive_cylinder_add(radius=0.34, depth=0.5, vertices=64, rotation=(math.pi / 2, 0, 0))
    rim = bpy.context.object; rim.data.materials.append(plain("rim", "#c9a646", rough=0.2, metal=1.0))
    bv = rim.modifiers.new("b", "BEVEL"); bv.width = 0.03; bv.segments = 3
    bpy.ops.mesh.primitive_cylinder_add(radius=0.09, depth=0.56, vertices=6, rotation=(math.pi / 2, 0, 0))
    nut = bpy.context.object; nut.data.materials.append(plain("nut", "#d81e2c", rough=0.3, metal=0.6))
    for o in (tyre, rim, nut): o.parent = root
    hanger(1.0)
    tilt = (0, 0, math.radians(-28))
elif DESIGN == "kerb":
    # a kerb as a glass bauble: red and white stripes spiralling round it like a candy cane, a gold band at the waist
    R, W, Gd = lin("#d4162a"), lin("#f4f2ec"), lin("#d9a93a")
    ball = ico(1.0, 5)
    stripe = lambda e: e["step"](e["math"]("SINE", e["math"]("ADD", e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 5.0),
        e["math"]("MULTIPLY", e["Z"], 5.0))), 0.0, 0.02)
    ball.data.materials.append(paint_mat("paint", [
        (R, stripe),
        (Gd, lambda e: e["band"](e["Z"], -0.05, 0.05)),
    ], W, rough=0.1, metal=0.2))
    ball.parent = root
    hanger(1.0)
    tilt = (math.radians(8), 0, math.radians(-20))
elif DESIGN == "lights":
    # the start lights as a bauble: a black glossy ball, a row of five red lights across the front, a gold band below
    K, R, Gd = lin("#0e0e12"), lin("#ff2a1e"), lin("#d9a93a")
    ball = ico(1.0, 5)
    def dot(cx, cz):
        return lambda e: e["math"]("MULTIPLY", e["math"]("SUBTRACT", 1.0, e["step"](e["math"]("SQRT", e["math"]("ADD",
            e["math"]("POWER", e["math"]("SUBTRACT", e["X"], cx), 2.0), e["math"]("POWER", e["math"]("SUBTRACT", e["Z"], cz), 2.0))), 0.11)),
            e["math"]("SUBTRACT", 1.0, e["step"](e["Y"], 0.0)))
    # the camera looks along +Y at the -Y face; the root turns -20 degrees, so the row is shifted to face the lens
    row = [(math.sin(math.radians(a + 20)), 0.2) for a in (-40, -20, 0, 20, 40)]
    ball.data.materials.append(paint_mat("paint", [(R, dot(x, z)) for x, z in row] + [
        (Gd, lambda e: e["band"](e["Z"], -0.2, -0.12)),
    ], K, rough=0.08, metal=0.1))
    ball.parent = root
    hanger(1.0)
    tilt = (0, 0, math.radians(-20))
elif DESIGN == "purple":
    # purple sector: a deep purple glossy ball, three white timing lines round the top, a gold band at the waist
    P, W, Gd = lin("#6b1fc4"), lin("#f4f2ec"), lin("#d9a93a")
    ball = ico(1.0, 5)
    ball.data.materials.append(paint_mat("paint", [
        (W, lambda e: e["band"](e["Z"], 0.3, 0.34)),
        (W, lambda e: e["band"](e["Z"], 0.42, 0.46)),
        (W, lambda e: e["band"](e["Z"], 0.54, 0.58)),
        (Gd, lambda e: e["band"](e["Z"], -0.05, 0.05)),
    ], P, rough=0.08, metal=0.25))
    ball.parent = root
    hanger(1.0)
    tilt = (math.radians(8), 0, math.radians(-20))
elif DESIGN == "safety":
    # the safety car: a bright yellow ball, a black chequer band round the waist, SC in black on the front
    Y, K = lin("#f5c313"), lin("#111114")
    ball = ico(1.0, 5)
    chk = lambda e: e["math"]("MULTIPLY", e["band"](e["Z"], -0.12, 0.12), e["step"](e["math"]("MULTIPLY",
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 12.0)),
        e["math"]("SINE", e["math"]("MULTIPLY", e["Z"], 26.0))), 0.0, 0.02))
    ball.data.materials.append(paint_mat("paint", [(K, chk)], Y, rough=0.1, metal=0.15))
    ball.parent = root
    wrap_text(ball, "SC", (0.34, -0.99, 0.4), 0.55, "#111114")
    hanger(1.0)
    tilt = (0, 0, math.radians(-20))
elif DESIGN == "pole":
    # pole position: a racing-red ball, a thin white band round the top, P1 in white on the front
    R, W = lin("#d4141c"), lin("#f4f2ec")
    ball = ico(1.0, 5)
    ball.data.materials.append(paint_mat("paint", [(W, lambda e: e["band"](e["Z"], 0.62, 0.68)), (W, lambda e: e["band"](e["Z"], -0.42, -0.36))], R, rough=0.08, metal=0.2))
    ball.parent = root
    wrap_text(ball, "P1", (0.34, -0.99, 0.4), 0.55, "#f4f2ec")
    hanger(1.0)
    tilt = (0, 0, math.radians(-20))
elif DESIGN == "drs":
    # DRS open: a gloss-black ball, a bright green band at the waist, DRS in green on the front
    K, G = lin("#111114"), lin("#2bd94a")
    ball = ico(1.0, 5)
    ball.data.materials.append(paint_mat("paint", [(G, lambda e: e["band"](e["Z"], -0.3, -0.22))], K, rough=0.08, metal=0.3))
    ball.parent = root
    wrap_text(ball, "DRS", (0.45, -0.99, 0.32), 0.45, "#2bd94a")
    hanger(1.0)
    tilt = (0, 0, math.radians(-20))
elif DESIGN == "xmas":
    # the Christmas Grand Prix: a pine-green ball with a wavy cap of snow, a red band low down, 25 in white on the front
    P, W, R = lin("#0f6b3a"), lin("#f4f2ec"), lin("#d4141c")
    ball = ico(1.0, 5)
    snow = lambda e: e["step"](e["math"]("ADD", e["Z"], e["math"]("MULTIPLY",
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 9.0)), 0.06)), 0.72)
    ball.data.materials.append(paint_mat("paint", [(W, snow), (R, lambda e: e["band"](e["Z"], -0.42, -0.3))], P, rough=0.1, metal=0.2))
    ball.parent = root
    wrap_text(ball, "25", (0.34, -0.99, 0.26), 0.55, "#f4f2ec")
    hanger(1.0)
    tilt = (0, 0, math.radians(-20))
elif DESIGN == "trophy":
    # the winner's trophy: a polished gold ball, a black and white chequer band round the waist
    Gd, K, W = lin("#e0a526"), lin("#111114"), lin("#f4f2ec")
    ball = ico(1.0, 5)
    waist = lambda e: e["band"](e["Z"], -0.24, 0.24)
    chk = lambda e: e["math"]("MULTIPLY", waist(e), e["step"](e["math"]("MULTIPLY",
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 9.0)),
        e["math"]("SINE", e["math"]("MULTIPLY", e["Z"], math.pi / 0.24))), 0.0, 0.02))
    ball.data.materials.append(paint_mat("paint", [(W, waist), (K, chk)], Gd, rough=0.12, metal=0.75))
    ball.parent = root
    hanger(1.0)
    tilt = (math.radians(8), 0, math.radians(-20))
elif DESIGN == "night":
    # the night race: a midnight-blue ball strung with rows of warm floodlights, a gold band at the waist
    N, L, Gd = lin("#0b1a4a"), lin("#ffe9a8"), lin("#d9a93a")
    ball = ico(1.0, 5)
    lamps = lambda e: e["step"](e["math"]("MULTIPLY",
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 12.0)),
        e["math"]("SINE", e["math"]("MULTIPLY", e["math"]("ARCSINE", e["Z"]), 12.0))), 0.72, 0.04)
    ball.data.materials.append(paint_mat("paint", [
        (L, lamps),
        (Gd, lambda e: e["band"](e["Z"], -0.06, 0.06)),
    ], N, rough=0.08, metal=0.25))
    ball.parent = root
    hanger(1.0)
    tilt = (math.radians(8), 0, math.radians(-20))
elif DESIGN == "wets":
    # full wets: a bright blue ball with the tread's slanted white grooves above and below a plain waist
    B, W = lin("#1467d8"), lin("#f4f2ec")
    ball = ico(1.0, 5)
    grooves = lambda e: e["math"]("MULTIPLY", e["step"](e["math"]("ABSOLUTE", e["Z"]), 0.2), e["step"](e["math"]("SINE", e["math"]("ADD",
        e["math"]("MULTIPLY", e["math"]("ARCTAN2", e["X"], e["Y"]), 8.0), e["math"]("MULTIPLY", e["math"]("ABSOLUTE", e["Z"]), 9.0))), 0.45, 0.03))
    ball.data.materials.append(paint_mat("paint", [(W, grooves), (W, lambda e: e["band"](e["Z"], -0.03, 0.03))], B, rough=0.08, metal=0.2))
    ball.parent = root
    hanger(1.0)
    tilt = (math.radians(8), 0, math.radians(-20))
else:
    raise SystemExit("unknown design " + DESIGN)

# ---- light: a big warm softbox for the long reflection, a cool rim, a little gold bounce
world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.01, 0.02, 0.015, 1)
def area(loc, power, color, size):
    bpy.ops.object.light_add(type="AREA", location=loc)
    o = bpy.context.object; l = o.data; l.energy = power; l.color = color; l.size = size
    d = Vector((0, 0, 0)) - Vector(loc); o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
area((-3, -4, 3), 900, (1.0, 0.9, 0.78), 3.0)
area((4, 2, 2), 500, (0.7, 0.82, 1.0), 2.0)
area((1, -3, -3), 150, (1.0, 0.75, 0.4), 3.0)
# warm points out of frame that show as little glints of tree lights in the glass
for i, p in enumerate([(-2.5, -3, 1.5), (2.2, -3.5, 0.6), (-1.2, -4, -0.8), (2.8, -2.5, 2.2)]):
    bpy.ops.object.light_add(type="POINT", location=p)
    bpy.context.object.data.energy = 60; bpy.context.object.data.color = (1, 0.7, 0.35)
    bpy.context.object.data.shadow_soft_size = 0.05

bpy.ops.object.camera_add(location=(0, -7.2, 0.45))
cam = bpy.context.object; sc.camera = cam
cam.rotation_euler = (Vector((0, 0, 0.15)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = 80

r = sc.render
r.engine = "CYCLES"; r.resolution_x = SIZE; r.resolution_y = SIZE; r.film_transparent = True
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "RGBA"
sc.cycles.samples = 64 if FRAMES > 1 else 160; sc.cycles.use_denoising = True
sc.view_settings.view_transform = "AgX"
sc.view_settings.look = "AgX - Punchy"
try:
    if os.environ.get("CPU") == "1": raise RuntimeError("CPU=1")  # when the GPU is out of memory
    pr = bpy.context.preferences.addons["cycles"].preferences
    pr.compute_device_type = "METAL"; pr.get_devices()
    for d in pr.devices: d.use = True
    sc.cycles.device = "GPU"
except Exception as e:
    print("cpu", e)

if HERO:
    import random; random.seed(7 if DESIGN == "helmet" else 11)
    r.resolution_x, r.resolution_y, r.film_transparent = 1080, 1920, False
    for i in range(70):  # out-of-focus tree lights far behind the bauble
        bpy.ops.mesh.primitive_uv_sphere_add(radius=random.uniform(0.12, 0.3), location=(random.uniform(-7, 7), random.uniform(5, 12), random.uniform(-9, 9)))
        c = random.choice([(1, .62, .25), (1, .62, .25), (1, .8, .45), (.9, .12, .1), (.3, .9, .4)])
        m = bpy.data.materials.new(f"bk{i}"); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
        e = nt.nodes.new("ShaderNodeEmission"); e.inputs[0].default_value = (*c, 1); e.inputs[1].default_value = 14
        o = nt.nodes.new("ShaderNodeOutputMaterial"); nt.links.new(e.outputs[0], o.inputs[0])
        bpy.context.object.data.materials.append(m)
    cam.data.dof.use_dof = True; cam.data.dof.aperture_fstop = 2.0
    cam.data.lens = 85
    sc.frame_start = 1; sc.frame_end = FRAMES
    for f, loc in ((1, (0.55, -3.7, 0.75)), (FRAMES, (0.15, -9.6, 0.2))):  # focus on the near surface of the ball
        cam.location = loc; cam.keyframe_insert("location", frame=f)
        cam.data.dof.focus_distance = Vector(loc).length - 0.95; cam.data.dof.keyframe_insert("focus_distance", frame=f)
    c2 = cam.constraints.new("TRACK_TO"); c2.target = root; c2.track_axis = "TRACK_NEGATIVE_Z"; c2.up_axis = "UP_Y"
    root.rotation_euler = (tilt[0], tilt[1], tilt[2] - 1.1); root.keyframe_insert("rotation_euler", frame=1)
    root.rotation_euler = (tilt[0], tilt[1], tilt[2] + 0.5); root.keyframe_insert("rotation_euler", frame=FRAMES)
    sc.cycles.samples = 40; r.filepath = f"{OUT}/f"
    bpy.ops.render.render(animation=True); raise SystemExit

root.rotation_euler = tilt
if FRAMES == 1:
    r.filepath = f"{OUT}/bauble.png"
    bpy.ops.render.render(write_still=True)
else:
    sc.frame_start = 1; sc.frame_end = FRAMES
    root.rotation_euler = tilt
    root.keyframe_insert("rotation_euler", frame=1)
    root.rotation_euler = (tilt[0], tilt[1], tilt[2] + 2 * math.pi)
    root.keyframe_insert("rotation_euler", frame=FRAMES + 1)
    for fc in root.animation_data.action.fcurves if hasattr(root.animation_data.action, "fcurves") else []:
        for k in fc.keyframe_points: k.interpolation = "LINEAR"
    r.filepath = f"{OUT}/f"
    bpy.ops.render.render(animation=True)
