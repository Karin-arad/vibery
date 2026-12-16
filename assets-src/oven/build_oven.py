"""
Deterministic build of the Vibery oven hero.

Run from the repo root:
    /path/to/python-with-bpy assets-src/oven/build_oven.py            # model, GLB, posters
    /path/to/python-with-bpy assets-src/oven/build_oven.py --no-render # model and GLB only

Outputs
    assets-src/oven/oven.blend          editable source scene
    assets-src/oven/build/oven-raw.glb  uncompressed export (git-ignored)
    public/hero/oven.glb                meshopt-compressed runtime asset (via gltf-transform)
    public/hero/oven-poster[@2x].webp   open door, flames (the fallback still)
    public/hero/oven-closed[@2x].webp   closed door (placeholder before the 3D scene takes over)

Contract with src/components/hero/scene.ts (keep in step):
    OvenDoor        empty at the bottom hinge; rotate +X to open (radians, 0 = closed)
    CavityBack      back panel of the cavity; hidden when the camera passes into the tunnel
    Flame_Outer_i   outer flame shells (i = 0..FLAMES-1), Flame_Core_i inner cores
    PosterCamera    the camera the posters are rendered from; the web camera starts there
    Materials: Enamel, EnamelInner, Trim, Brass, Glass, Rack, OvenLight, Flame, FlameCore
Units are metres, Blender Z up / -Y towards the viewer (glTF: Y up / +Z towards the viewer).
Tested with Blender 5.3.1 (bpy module), Cycles on CPU.
"""
import math
import os
import subprocess
import sys

import bpy  # noqa: I001 (bpy must load before addon_utils)
import addon_utils
import bmesh
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
BUILD = os.path.join(HERE, "build")
PUBLIC = os.path.join(ROOT, "public", "hero")
RENDER = "--no-render" not in sys.argv
SAMPLES = int(os.environ.get("OVEN_SAMPLES", "384"))

# Poster frame: 440 x 460 CSS px (the hero's figure box), rendered at 2x.
POSTER_W, POSTER_H = 880, 920
SHADOW_SIZE = 2.4  # metres covered by the baked floor shadow (centred under the oven)

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("cycles", default_set=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- palette (DESIGN.md)


def srgb(hexcol):
    h = hexcol.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


CHOCOLATE = "#2A1712"
PLUM = "#6D3FC4"
LEMON = "#F5E663"
LEMON_DEEP = "#E6D23A"
MACARON = "#F9D7DF"
MERINGUE = "#FAF5EC"
LATTE = "#E8DCCB"

# ---------------------------------------------------------------- materials


def principled(name, base, rough=0.4, metal=0.0, coat=0.0, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(base)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        # Clear-coated enamel: the gloss lives in the coat, the base stays deep.
        b.inputs["Specular IOR Level"].default_value = 0.15
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.08
    if emit:
        b.inputs["Emission Color"].default_value = srgb(emit)
        b.inputs["Emission Strength"].default_value = strength
    return m


def glass_material():
    m = principled("Glass", "#B4A3D6", rough=0.04)  # transmission tint: a light plum
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Transmission Weight"].default_value = 1.0
    b.inputs["IOR"].default_value = 1.45
    return m


def flame_material(name, stops, strength, edge_power):
    """Emission tinted by height (Generated Z) and faded at grazing angles, like a gas flame."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    coord = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = stops[0][0], srgb(stops[0][1])
    els[1].position, els[1].color = stops[-1][0], srgb(stops[-1][1])
    for pos, col in stops[1:-1]:
        e = els.new(pos)
        e.color = srgb(col)
    emis = nt.nodes.new("ShaderNodeEmission")
    emis.inputs["Strength"].default_value = strength
    lw = nt.nodes.new("ShaderNodeLayerWeight")
    lw.inputs["Blend"].default_value = 0.5
    inv = nt.nodes.new("ShaderNodeMath")
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = edge_power
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    l = nt.links
    l.new(coord.outputs["Generated"], sep.inputs[0])
    l.new(sep.outputs["Z"], ramp.inputs["Fac"])
    l.new(ramp.outputs["Color"], emis.inputs["Color"])
    l.new(lw.outputs["Facing"], inv.inputs[1])
    l.new(inv.outputs[0], pw.inputs[0])
    l.new(pw.outputs[0], mix.inputs["Fac"])
    l.new(transp.outputs[0], mix.inputs[1])
    l.new(emis.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs["Surface"])
    return m


def glow_material(name, color, strength):
    """Soft radial emission that fades to fully transparent at its rim (Generated coords)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    coord = nt.nodes.new("ShaderNodeTexCoord")
    grad = nt.nodes.new("ShaderNodeTexGradient")
    grad.gradient_type = "SPHERICAL"
    mapn = nt.nodes.new("ShaderNodeMapping")
    mapn.inputs["Location"].default_value = (-1.0, -1.0, -1.0)  # (p - 0.5) * 2: centred
    mapn.inputs["Scale"].default_value = (2.0, 2.0, 2.0)
    pw = nt.nodes.new("ShaderNodeMath")
    pw.operation = "POWER"
    pw.inputs[1].default_value = 1.8
    emis = nt.nodes.new("ShaderNodeEmission")
    emis.inputs["Color"].default_value = srgb(color)
    emis.inputs["Strength"].default_value = strength
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    l = nt.links
    l.new(coord.outputs["Generated"], mapn.inputs["Vector"])
    l.new(mapn.outputs["Vector"], grad.inputs["Vector"])
    l.new(grad.outputs["Fac"], pw.inputs[0])
    l.new(pw.outputs[0], mix.inputs["Fac"])
    l.new(transp.outputs[0], mix.inputs[1])
    l.new(emis.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs["Surface"])
    return m


M = {
    # Glossy chocolate enamel with a clear coat: the body and the door.
    "enamel": principled("Enamel", CHOCOLATE, rough=0.32, coat=1.0),
    # Inside of the cavity: the same chocolate, satin, so the flame light reads on it.
    "inner": principled("EnamelInner", CHOCOLATE, rough=0.55),
    "trim": principled("Trim", MACARON, rough=0.35, coat=0.6),
    "brass": principled("Brass", LEMON_DEEP, rough=0.24, metal=1.0),
    "glass": glass_material(),
    "rack": principled("Rack", LATTE, rough=0.3, metal=1.0),
    "light": principled("OvenLight", LEMON, rough=0.5, emit=LEMON, strength=6.0),
    "flame": flame_material(
        "Flame", [(0.0, PLUM), (0.16, PLUM), (0.45, MACARON), (0.8, LEMON)], strength=1.6, edge_power=1.8
    ),
    "glow": glow_material("DoorGlowMat", PLUM, 2.2),
    "core": flame_material("FlameCore", [(0.0, MACARON), (0.35, LEMON), (1.0, LEMON)], strength=1.8, edge_power=1.6),
}

# ---------------------------------------------------------------- geometry helpers


def subtree(o):
    out = []
    for c in o.children:
        out.append(c)
        out.extend(subtree(c))
    return out


def link(obj, parent=None):
    scene.collection.objects.link(obj)
    if parent is not None:
        obj.parent = parent
    return obj


def rounded_rect(w, h, r, seg=10):
    """Outline (counter-clockwise) of a w x h rectangle with corner radius r, centred on 0."""
    pts = []
    corners = [(w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)]
    for cx, cy, a0 in corners:
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


def slab(name, w, h, r, depth, loc, mat, bevel=0.004, seg=10, parent=None):
    """A rounded rectangle in the XZ plane (front view), extruded along +Y by depth. loc = centre of the front face."""
    bm = bmesh.new()
    outline = rounded_rect(w, h, r, seg)
    front = [bm.verts.new((x, 0.0, z)) for x, z in outline]
    back = [bm.verts.new((x, depth, z)) for x, z in outline]
    n = len(outline)
    bm.faces.new(list(reversed(front)))
    bm.faces.new(back)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc
    me.materials.append(mat)
    if bevel:
        for p in me.polygons:
            p.use_smooth = True
        bv = o.modifiers.new("bevel", "BEVEL")
        bv.width = bevel
        bv.segments = 4
        bv.limit_method = "ANGLE"
        bv.angle_limit = math.radians(50)
        bv.harden_normals = True
    return o


def frame(name, w, h, r, hole_w, hole_h, hole_r, hole_dz, depth, loc, mat, inner_mat=None, bevel=0.004, seg=12, parent=None):
    """Like slab(), with a rounded-rect hole through it (offset hole_dz up from the centre).
    Built as clean bridged quads so the large flat faces shade without n-gon artefacts."""
    bm = bmesh.new()
    outer = rounded_rect(w, h, r, seg)
    inner = [(x, z + hole_dz) for x, z in rounded_rect(hole_w, hole_h, hole_r, seg)]
    n = len(outer)
    of = [bm.verts.new((x, 0.0, z)) for x, z in outer]
    ob = [bm.verts.new((x, depth, z)) for x, z in outer]
    inf = [bm.verts.new((x, 0.0, z)) for x, z in inner]
    inb = [bm.verts.new((x, depth, z)) for x, z in inner]
    inner_faces = []
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((of[i], of[j], ob[j], ob[i]))  # outer wall
        bm.faces.new((of[j], of[i], inf[i], inf[j]))  # front ring
        bm.faces.new((ob[i], ob[j], inb[j], inb[i]))  # back ring
        inner_faces.append(bm.faces.new((inf[i], inf[j], inb[j], inb[i])))  # hole wall
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if inner_mat is not None:
        for f in inner_faces:
            f.material_index = 1
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc
    me.materials.append(mat)
    if inner_mat is not None:
        me.materials.append(inner_mat)
    for p in me.polygons:
        p.use_smooth = True
    if bevel:
        bv = o.modifiers.new("bevel", "BEVEL")
        bv.width = bevel
        bv.segments = 4
        bv.limit_method = "ANGLE"
        bv.angle_limit = math.radians(50)
        bv.harden_normals = True
    return o


def cylinder(name, r, depth, loc, rot, mat, verts=48, bevel=0.0, parent=None):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=depth)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc
    o.rotation_euler = rot
    me.materials.append(mat)
    if bevel:
        for p in me.polygons:
            p.use_smooth = True
        bv = o.modifiers.new("bevel", "BEVEL")
        bv.width = bevel
        bv.segments = 3
        bv.limit_method = "ANGLE"
    o.modifiers.new("wn", "WEIGHTED_NORMAL").keep_sharp = True
    return o


def sphere(name, r, loc, mat, parent=None, seg=24):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc
    me.materials.append(mat)
    return o


def tube(name, points, radius, mat, closed=False, parent=None, res=6):
    """A round tube along a polyline (curve with a round bevel), for piping, rods and racks."""
    cu = bpy.data.curves.new(name, "CURVE")
    cu.dimensions = "3D"
    cu.bevel_mode = "ROUND"
    cu.bevel_depth = radius
    cu.bevel_resolution = res
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for p, co in zip(sp.points, points):
        p.co = (*co, 1.0)
    sp.use_cyclic_u = closed
    o = link(bpy.data.objects.new(name, cu), parent)
    cu.materials.append(mat)
    return o


def lathe(name, profile, seg, loc, mat, parent=None, tag=None):
    """Surface of revolution around local Z from (radius, z) pairs (first/last radius 0 = poles)."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            rings.append([bm.verts.new((r * math.cos(2 * math.pi * i / seg), r * math.sin(2 * math.pi * i / seg), z)) for i in range(seg)])
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1:
            for i in range(seg):
                bm.faces.new((a[0], b[i], b[(i + 1) % seg]))
        elif len(b) == 1:
            for i in range(seg):
                bm.faces.new((a[i], b[0], a[(i + 1) % seg]))
        else:
            for i in range(seg):
                bm.faces.new((a[i], a[(i + 1) % seg], b[(i + 1) % seg], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    if tag is not None:
        # COLOR_0 for the web shader: R = height along this flame (0..1), G = flame index (0..1).
        top = max(v.co.z for v in me.vertices) or 1.0
        attr = me.color_attributes.new("FlameData", "FLOAT_COLOR", "POINT")
        for v, c in zip(me.vertices, attr.data):
            c.color = (v.co.z / top, tag, 0.0, 1.0)
        me.color_attributes.active_color = attr
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc
    me.materials.append(mat)
    return o


# ---------------------------------------------------------------- the oven
# Overall: 0.80 wide, 0.84 tall (with feet), 0.60 deep. Front face of the body at y = -0.30.
W, D = 0.80, 0.60
Z0, Z1 = 0.045, 0.845  # body bottom / top
FRONT = -D / 2
oven = link(bpy.data.objects.new("Oven", None))

# The body is a frame open front and back; the cavity walls get the satin inner enamel.
# The back is a separate panel (CavityBack) the web scene hides when the camera enters the tunnel.
CAV_W, CAV_Z0, CAV_Z1 = 0.64, 0.105, 0.635
body = frame(
    "Body", W, Z1 - Z0, 0.05, CAV_W, CAV_Z1 - CAV_Z0, 0.035, (CAV_Z0 + CAV_Z1) / 2 - (Z0 + Z1) / 2, D,
    (0, FRONT, (Z0 + Z1) / 2), M["enamel"], inner_mat=M["inner"], bevel=0.012, parent=oven,
)
BACK_Y = 0.255
back = slab("CavityBack", CAV_W + 0.02, CAV_Z1 - CAV_Z0 + 0.02, 0.035, 0.03, (0, BACK_Y, (CAV_Z0 + CAV_Z1) / 2), M["inner"], bevel=0, parent=oven)

# Control panel: four knobs and a centre dial, brass-rimmed.
PANEL_Z = 0.742
for i, x in enumerate((-0.30, -0.19, 0.19, 0.30)):
    cylinder(f"Knob_{i}", 0.026, 0.03, (x, FRONT - 0.015, PANEL_Z), (math.pi / 2, 0, 0), M["enamel"], bevel=0.006, parent=oven)
    cylinder(f"KnobRing_{i}", 0.031, 0.006, (x, FRONT - 0.003, PANEL_Z), (math.pi / 2, 0, 0), M["brass"], bevel=0.0015, parent=oven)
    tube(f"KnobMark_{i}", [(x, FRONT - 0.031, PANEL_Z + 0.006), (x, FRONT - 0.031, PANEL_Z + 0.02)], 0.0022, M["brass"], parent=oven)
cylinder("Dial", 0.046, 0.012, (0, FRONT - 0.006, PANEL_Z), (math.pi / 2, 0, 0), M["brass"], bevel=0.003, verts=64, parent=oven)
cylinder("DialFace", 0.038, 0.01, (0, FRONT - 0.011, PANEL_Z), (math.pi / 2, 0, 0), M["enamel"], bevel=0.002, verts=64, parent=oven)
for k in range(9):  # tick marks around the dial
    a = math.radians(-120 + 30 * k)
    p0 = (0.030 * math.sin(a), FRONT - 0.0165, PANEL_Z + 0.030 * math.cos(a))
    p1 = (0.035 * math.sin(a), FRONT - 0.0165, PANEL_Z + 0.035 * math.cos(a))
    tube(f"DialTick_{k}", [p0, p1], 0.0013, M["trim"], parent=oven, res=2)
tube("DialHand", [(0, FRONT - 0.018, PANEL_Z), (0.017, FRONT - 0.018, PANEL_Z + 0.017)], 0.0024, M["brass"], parent=oven)
# A thin macaron line where the panel meets the door.
tube("PanelTrim", [(-0.36, FRONT - 0.002, 0.686), (0.36, FRONT - 0.002, 0.686)], 0.0035, M["trim"], parent=oven)

# Brass feet.
for i, (x, y) in enumerate(((-0.33, -0.22), (0.33, -0.22), (-0.33, 0.22), (0.33, 0.22))):
    lathe(f"Foot_{i}", [(0, 0), (0.018, 0.0), (0.022, 0.012), (0.017, 0.03), (0.02, Z0 + 0.004), (0, Z0 + 0.004)], 32, (x, y, 0), M["brass"], parent=oven)

# Rack: one wire shelf, latte metal.
RACK_Z = 0.43
rx, ry0, ry1 = CAV_W / 2 - 0.012, FRONT + 0.03, BACK_Y - 0.02
tube("RackFrame", [(-rx, ry0, RACK_Z), (rx, ry0, RACK_Z), (rx, ry1, RACK_Z), (-rx, ry1, RACK_Z)], 0.0045, M["rack"], closed=True, parent=oven, res=3)
for i in range(13):
    x = -rx + 0.03 + i * (2 * rx - 0.06) / 12
    tube(f"RackRod_{i}", [(x, ry0, RACK_Z), (x, ry1, RACK_Z)], 0.0028, M["rack"], parent=oven, res=2)
for side in (-1, 1):  # runners on the cavity walls
    tube(f"Runner_{side}", [(side * (CAV_W / 2 - 0.004), ry0, RACK_Z - 0.006), (side * (CAV_W / 2 - 0.004), ry1, RACK_Z - 0.006)], 0.004, M["rack"], parent=oven, res=3)

# Oven light, top back.
slab("OvenLamp", 0.09, 0.03, 0.012, 0.006, (0, BACK_Y - 0.004, CAV_Z1 - 0.045), M["light"], bevel=0, parent=oven)

# Burner and flames along the back of the cavity floor.
BURN_Y, BURN_Z = 0.14, 0.122
FLAMES = 15
tube("Burner", [(-0.27, BURN_Y, BURN_Z), (0.27, BURN_Y, BURN_Z)], 0.008, M["brass"], parent=oven, res=4)


def flame_profile(width, height, n=16):
    """A slender gas-flame shell: round at the burner, drawn to a fine tip."""
    pts = [(0.0, 0.0)]
    for i in range(1, n):
        t = i / n
        r = width * (t ** 0.42) * ((1 - t) ** 1.6) / (0.21 ** 0.42 * 0.79 ** 1.6)
        pts.append((r, height * t))
    pts.append((0.0, height))
    return pts


FLAME_X = 0.25
for i in range(FLAMES):
    u = i / (FLAMES - 1)
    x = -FLAME_X + 2 * FLAME_X * u
    # Deterministic variation (no RNG): taller towards the middle, with an irregular rhythm.
    hgt = 0.11 + 0.03 * math.sin(math.pi * u) + 0.009 * math.sin(i * 2.3 + 0.7)
    o = lathe(f"Flame_Outer_{i}", flame_profile(0.0145, hgt), 20, (x, BURN_Y, BURN_Z + 0.004), M["flame"], parent=oven, tag=u)
    o.rotation_euler = (0.06 * math.sin(i * 1.7), 0.08 * math.sin(i * 2.9 + 1.0), 0)
    c = lathe(f"Flame_Core_{i}", flame_profile(0.0068, hgt * 0.45), 16, (x, BURN_Y - 0.001, BURN_Z + 0.006), M["core"], parent=oven, tag=u)
    c.rotation_euler = o.rotation_euler

# ---------------------------------------------------------------- the door (pivot on the bottom hinge)
DOOR_W, DOOR_Z0, DOOR_Z1, DOOR_T = 0.77, 0.07, 0.676, 0.045
hinge = link(bpy.data.objects.new("OvenDoor", None), oven)
hinge.location = (0, FRONT, DOOR_Z0)
dh = DOOR_Z1 - DOOR_Z0
WIN_W, WIN_H, WIN_Z = 0.55, 0.34, 0.33  # window, relative to the hinge
door = frame(
    "DoorSlab", DOOR_W, dh, 0.034, WIN_W, WIN_H, 0.04, WIN_Z - dh / 2, DOOR_T,
    (0, -DOOR_T, dh / 2), M["enamel"], bevel=0.008, parent=hinge,
)
slab("DoorGlass", WIN_W + 0.01, WIN_H + 0.01, 0.045, 0.008, (0, -DOOR_T * 0.55, WIN_Z), M["glass"], bevel=0, parent=hinge)
# Pilot glow behind the closed glass ("something is baking"). The web scene fades it as the door opens.
slab("DoorGlow", WIN_W * 0.98, WIN_H * 0.98, 0.04, 0.001, (0, 0.012, WIN_Z), M["glow"], bevel=0, parent=hinge)
outline = rounded_rect(WIN_W + 0.012, WIN_H + 0.012, 0.046, 10)
tube("WindowTrim", [(x, -DOOR_T - 0.001, WIN_Z + z) for x, z in outline], 0.0045, M["trim"], closed=True, parent=hinge, res=4)
# Handle: a brass bar on two posts.
HZ, HY, HL = dh - 0.055, -DOOR_T - 0.05, 0.62
tube("Handle", [(-HL / 2, HY, HZ), (HL / 2, HY, HZ)], 0.0115, M["brass"], parent=hinge, res=6)
for s in (-1, 1):
    sphere(f"HandleCap_{s}", 0.0135, (s * HL / 2, HY, HZ), M["brass"], parent=hinge)
    cylinder(f"HandlePost_{s}", 0.0085, 0.05, (s * (HL / 2 - 0.05), -DOOR_T - 0.025, HZ), (math.pi / 2, 0, 0), M["brass"], verts=24, parent=hinge)
    cylinder(f"HandleRose_{s}", 0.015, 0.006, (s * (HL / 2 - 0.05), -DOOR_T - 0.002, HZ), (math.pi / 2, 0, 0), M["brass"], verts=32, bevel=0.002, parent=hinge)

# ---------------------------------------------------------------- camera, lights, floor
cam_data = bpy.data.cameras.new("PosterCamera")
cam_data.lens = 58
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 24
cam = link(bpy.data.objects.new("PosterCamera", cam_data))
cam.location = (0, -3.55, 1.34)
target = Vector((0, -0.22, 0.35))
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = cam


def area(name, loc, size, power, color, aim=(0, 0, 0.42), size_y=None):
    ld = bpy.data.lights.new(name, "AREA")
    ld.shape = "RECTANGLE"
    ld.size = size
    ld.size_y = size_y or size
    ld.energy = power
    ld.color = srgb(color)[:3]
    o = link(bpy.data.objects.new(name, ld))
    o.location = loc
    o.rotation_euler = (Vector(aim) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def point(name, loc, power, color, radius=0.05):
    ld = bpy.data.lights.new(name, "POINT")
    ld.energy = power
    ld.color = srgb(color)[:3]
    ld.shadow_soft_size = radius
    o = link(bpy.data.objects.new(name, ld))
    o.location = loc
    o.visible_glossy = False  # no light spheres reflected in the door glass
    o.visible_transmission = False
    return o


# A soft studio: a large key high and to the left, a low fill, a macaron rim from behind.
area("Key", (-1.1, -1.9, 3.1), 2.4, 150, "#FFF4E6", size_y=1.2)
area("Fill", (2.4, -2.2, 1.8), 2.0, 34, MERINGUE)
rim = area("Rim", (0.9, 1.9, 2.3), 1.6, 110, MACARON)  # linked to the oven: no long shadow forward
# Tall strip softboxes either side of the camera: the long glossy gradients on the enamel front.
# Specular only (no diffuse), so they draw highlights without lifting the chocolate.
strips = [
    area("StripL", (-1.25, -3.0, 1.0), 0.35, 220, "#FFF4E6", aim=(0, 0, 0.5), size_y=2.2),
    area("StripR", (1.35, -2.9, 1.0), 0.35, 80, MERINGUE, aim=(0, 0, 0.5), size_y=2.2),
]

for o in strips:
    o.visible_diffuse = False
cavity_lights = [
    point("CavityGlow", (0, 0.02, 0.30), 70.0, PLUM, 0.3),  # pilot glow seen through the glass
]
flame_lights = [
    point("FlameLightPink", (0, 0.10, 0.20), 9.0, MACARON, 0.15),
    point("FlameLightPlum", (0, 0.06, 0.30), 5.0, PLUM, 0.2),
    point("FlameLightLemon", (0, 0.13, 0.17), 5.0, LEMON, 0.1),
]

# Flame and cavity light stays on the oven (light linking): it must not pool on the floor under the open door.
oven_parts = bpy.data.collections.new("OvenLit")
def collect(o):
    if o.type in {"MESH", "CURVE"}:
        oven_parts.objects.link(o)
    for c in o.children:
        collect(c)
collect(oven)
for l in cavity_lights + flame_lights + strips + [rim]:
    l.light_linking.receiver_collection = oven_parts

world = bpy.data.worlds.new("World")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
# A dark studio: the enamel reflects darkness and the softboxes, so it reads as chocolate, not grey.
# The page behind the poster is meringue (film is transparent), so the world never shows directly.
bg.inputs["Color"].default_value = srgb(CHOCOLATE)
bg.inputs["Strength"].default_value = 0.25
scene.world = world

floor_me = bpy.data.meshes.new("Floor")
bm = bmesh.new()
bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=40)
bm.to_mesh(floor_me)
bm.free()
floor = link(bpy.data.objects.new("Floor", floor_me))
floor.is_shadow_catcher = True
# Only seen in reflections (the catcher itself renders transparent): a warm cocoa keeps the enamel rich.
floor_me.materials.append(principled("FloorMat", "#6B4A45", rough=0.9))

os.makedirs(BUILD, exist_ok=True)
os.makedirs(PUBLIC, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "oven.blend"))

# ---------------------------------------------------------------- posters
if RENDER:
    r = scene.render
    r.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.01
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.transparent_max_bounces = 16
    scene.cycles.seed = 7
    r.film_transparent = True
    r.resolution_x, r.resolution_y, r.resolution_percentage = POSTER_W, POSTER_H, 100
    # Standard keeps the DESIGN.md colours honest (AgX turns chocolate enamel grey).
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    r.image_settings.file_format = "WEBP"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.quality = 86

    def feather(img, margin=0.07):
        """Fade alpha to 0 near the frame edges so the floor shadow never ends in a hard line on the page."""
        import numpy as np

        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
        def ramp(n):
            t = np.minimum(np.arange(n) + 0.5, n - np.arange(n) - 0.5) / (margin * n)
            t = np.clip(t, 0, 1)
            return t * t * (3 - 2 * t)
        px[..., 3] *= ramp(h)[:, None] * ramp(w)[None, :]
        img.pixels[:] = px.ravel()

    def shoot(name, open_angle, flames_on):
        hinge.rotation_euler = (open_angle, 0, 0)
        for o in scene.objects:
            if o.name.startswith("Flame_"):
                o.hide_render = not flames_on
        for l in flame_lights:
            l.hide_render = not flames_on
        for l in cavity_lights:
            l.hide_render = flames_on
        scene.objects["DoorGlow"].hide_render = flames_on
        path2x = os.path.join(PUBLIC, f"{name}@2x.webp")
        r.filepath = path2x
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path2x)
        feather(img)
        img.filepath_raw = path2x
        img.file_format = "WEBP"
        img.save()
        img.scale(POSTER_W // 2, POSTER_H // 2)
        img.filepath_raw = os.path.join(PUBLIC, f"{name}.webp")
        img.file_format = "WEBP"
        img.save()
        print("poster", name, os.path.getsize(path2x))

    shoot("oven-closed", 0.0, False)
    shoot("oven-poster", math.radians(88), True)

    # Contact shadows for the web floor: a top-down orthographic shot of the shadow catcher alone,
    # stored as a grey map (white = full shadow) for three.js's alphaMap. Closed and open door.
    import numpy as np

    top = bpy.data.cameras.new("ShadowCam")
    top.type = "ORTHO"
    top.ortho_scale = SHADOW_SIZE
    top_cam = link(bpy.data.objects.new("ShadowCam", top))
    top_cam.location = (0, 0, 4)
    scene.camera = top_cam
    r.resolution_x = r.resolution_y = 512
    scene.cycles.samples = max(64, SAMPLES // 3)
    for o in subtree(oven):
        o.visible_camera = False
    for name, angle in (("oven-shadow-closed", 0.0), ("oven-shadow-open", math.radians(88))):
        hinge.rotation_euler = (angle, 0, 0)
        for o in scene.objects:
            if o.name.startswith("Flame_"):
                o.hide_render = True
        path = os.path.join(BUILD, f"{name}.png")
        r.image_settings.file_format = "PNG"
        r.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path)
        px = np.array(img.pixels[:], dtype=np.float32).reshape(512, 512, 4)
        a = px[..., 3:4].copy()
        # Fade out towards the edges so the floor plane never shows a border on the page.
        yy, xx = np.mgrid[0:512, 0:512]
        rr = np.hypot(xx - 255.5, yy - 255.5) / 256.0
        a *= np.clip((1.0 - rr) / 0.35, 0.0, 1.0)[..., None] ** 1.5
        px = np.concatenate([np.repeat(a, 3, axis=2), np.ones_like(a)], axis=2)
        img.pixels[:] = px.ravel()
        img.filepath_raw = os.path.join(PUBLIC, f"{name}.webp")
        img.file_format = "WEBP"
        img.save()
    for o in subtree(oven):
        o.visible_camera = True
    scene.camera = cam
    for o in scene.objects:
        o.hide_render = False
    floor.hide_render = False


# ---------------------------------------------------------------- export (door closed)
# The .blend keeps every part separate and editable. For the web, parts are merged per role so the
# oven draws in a handful of calls: static body, door, glass, glow, and two flame meshes.
def merged(name, objs, parent):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_viewport = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target="MESH")  # applies modifiers, curves become meshes
    keep = [o for o in bpy.context.selected_objects]
    # Bake each part's own rotation and scale: the joined mesh keeps the first part's origin only.
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.context.view_layer.objects.active = keep[0]
    if len(keep) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = name
    mw = o.matrix_world.copy()
    o.parent = parent
    o.matrix_world = mw
    return o


hinge.rotation_euler = (0, 0, 0)
door_parts = [o for o in subtree(hinge) if o.type in {"MESH", "CURVE"}]
static_parts = [o for o in subtree(oven) if o.type in {"MESH", "CURVE"} and o not in door_parts]
special = {"CavityBack", "DoorGlass", "DoorGlow"}
# Group by name first: join() renames and deletes objects, so object lists go stale.
groups = {
    "FlamesOuter": ([o.name for o in static_parts if o.name.startswith("Flame_Outer_")], oven),
    "FlamesCore": ([o.name for o in static_parts if o.name.startswith("Flame_Core_")], oven),
    "OvenBody": ([o.name for o in static_parts if not o.name.startswith("Flame_") and o.name not in special], oven),
    "DoorBody": ([o.name for o in door_parts if o.name not in special], hinge),
}
for gname, (names, parent) in groups.items():
    merged(gname, [scene.objects[n] for n in names], parent)

export_objs = [o for o in scene.objects if o.type in {"MESH", "EMPTY", "CAMERA"} and o is not floor and o.name != "ShadowCam"]
bpy.ops.object.select_all(action="DESELECT")
for o in export_objs:
    o.hide_viewport = False
    o.select_set(True)
raw = os.path.join(BUILD, "oven-raw.glb")
bpy.ops.export_scene.gltf(
    filepath=raw,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_cameras=True,
    export_lights=False,
    export_extras=False,
    export_texcoords=False,
    export_normals=True,
    export_materials="EXPORT",
    export_vertex_color="ACTIVE",
)
out = os.path.join(PUBLIC, "oven.glb")
cli = os.path.join(ROOT, "node_modules", ".bin", "gltf-transform")
subprocess.run([cli, "weld", raw, out], check=True)
subprocess.run([cli, "meshopt", out, out, "--level", "medium"], check=True)
print("glb bytes", os.path.getsize(raw), "->", os.path.getsize(out))
print("nodes", sorted(o.name for o in export_objs))
