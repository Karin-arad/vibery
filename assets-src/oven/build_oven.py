"""
Deterministic build of the Vibery oven hero.

Run from the repo root:
    /path/to/python-with-bpy assets-src/oven/build_oven.py            # model, GLB, posters
    /path/to/python-with-bpy assets-src/oven/build_oven.py --no-render # model and GLB only
    OVEN_PREVIEW=1 ... build_oven.py                                    # quick 1x low-sample posters

The look (round 2) follows the first spike: a chunky, frontal, toy-like chocolate oven with a tall
control panel, four big glossy macaron ball knobs, a macaron trim strip, a thick lemon bar handle,
a big plum-tinted window in a macaron frame, two racks, a lemon oven light and tall fbm flames over
a warm orange glow.

Outputs
    assets-src/oven/oven.blend              editable source scene
    assets-src/oven/build/oven-raw.glb      uncompressed export (git-ignored)
    public/hero/oven.glb                    meshopt-compressed runtime asset (via gltf-transform)
    assets-src/oven/renders/oven-poster@2x.webp   open door, fire (the fallback still), master
    assets-src/oven/renders/oven-closed@2x.webp   closed door (shown until the visitor scrolls), master
        then `node assets-src/oven/posters.mjs` writes public/hero/oven-{poster,closed}-{720..2160}.{avif,webp}
    public/hero/oven-floor-{closed,open}.webp   the floor under the oven: a soft latte ellipse, the
                                            baked contact shadow and (open) the warm light spill
    src/components/hero/oven.generated.ts   poster frame, oven box, cavity and flame layout

Contract with src/components/hero/scene.ts (through oven.generated.ts):
    OvenDoor        empty at the bottom hinge; rotate +X to open (radians, 0 = closed)
    CavityBack      back panel of the cavity; hidden when the camera passes into the tunnel
    DoorGlass       the window glass (the web scene gives it its own material)
    PosterCamera    the camera the posters are rendered from; the web camera starts there
    Materials: Enamel, EnamelInner (cavity lining), DoorInner, Trim, Knob, Handle, Glass, Rack, OvenLight
Both renderers use the Khronos PBR Neutral view transform (three.js NeutralToneMapping), so the
poster and the live canvas share one tone curve.
Units are metres, Blender Z up / -Y towards the viewer (glTF: Y up / +Z towards the viewer).
Tested with Blender 5.3.1 (bpy module), Cycles on CPU.
"""
import json
import math
import os
import subprocess
import sys

import bpy  # noqa: I001 (bpy must load before addon_utils)
import addon_utils
import bmesh
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
BUILD = os.path.join(HERE, "build")
RENDERS = os.path.join(HERE, "renders")
PUBLIC = os.path.join(ROOT, "public", "hero")
GENERATED = os.path.join(ROOT, "src", "components", "hero", "oven.generated.ts")
RENDER = "--no-render" not in sys.argv
PREVIEW = os.environ.get("OVEN_PREVIEW") == "1"
SAMPLES = int(os.environ.get("OVEN_SAMPLES", "32" if PREVIEW else "320"))

# Poster width at 2x. The height follows from the camera fit below.
POSTER_W2 = 2160
SHADOW_SIZE = 2.4  # metres covered by the floor texture (centred under the oven)
FLOOR_PX = 512
POSTER_QUALITY = 80  # WebP; the closed poster is the LCP image

bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("cycles", default_set=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- palette (DESIGN.md)


def srgb(hexcol):
    h = hexcol.lstrip("#")
    c = [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1.0,)


def hex01(hexcol):
    h = hexcol.lstrip("#")
    return [int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)]


CHOCOLATE = "#2A1712"
COCOA = "#6B4A45"
PLUM = "#6D3FC4"
LEMON = "#F5E663"
MACARON = "#F9D7DF"
MERINGUE = "#FAF5EC"
LATTE = "#E8DCCB"
EMBER = "#F5A04A"  # the warm interior light (a light colour, never a surface)

# ---------------------------------------------------------------- materials


def principled(name, base, rough=0.4, metal=0.0, coat=0.0, coat_rough=0.06, emit=None, strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(base)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if coat:
        # Clear-coated enamel: the gloss lives in the coat, the base stays deep.
        b.inputs["Specular IOR Level"].default_value = 0.2
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = coat_rough
    if emit:
        b.inputs["Emission Color"].default_value = srgb(emit)
        b.inputs["Emission Strength"].default_value = strength
    return m


def glass_material():
    """Plum-tinted glass: mostly the lit tint, a little of the dark cavity behind it."""
    m = principled("Glass", "#B596DC", rough=0.08, coat=1.0, coat_rough=0.03)
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Alpha"].default_value = 0.9
    b.inputs["Emission Color"].default_value = srgb(PLUM)
    b.inputs["Emission Strength"].default_value = 0.08
    return m


class Nodes:
    """Tiny helper for math-heavy node trees."""

    def __init__(self, nt):
        self.nt = nt

    def math(self, op, a, b=None, clamp=False):
        n = self.nt.nodes.new("ShaderNodeMath")
        n.operation = op
        n.use_clamp = clamp
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.nt.links.new(v, n.inputs[i])
        return n.outputs[0]


def flame_material(seed, time):
    """The spike's flameFS as Cycles nodes: an fbm-licked tongue tinted plum -> pink -> lemon -> cream,
    added over what is behind it (additive, like the web shader)."""
    m = bpy.data.materials.new(f"Flame_{seed:.2f}")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = Nodes(nt)
    L = nt.links
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(tc.outputs["UV"], sep.inputs[0])
    u, v = sep.outputs["X"], sep.outputs["Y"]
    t = time * 1.6 + seed * 10.0
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    L.new(N.math("ADD", N.math("MULTIPLY", u, 3.0), seed), comb.inputs["X"])
    L.new(N.math("SUBTRACT", N.math("MULTIPLY", v, 2.5), t), comb.inputs["Y"])
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.noise_dimensions = "2D"
    noise.inputs["Scale"].default_value = 1.0
    noise.inputs["Detail"].default_value = 4.0
    noise.inputs["Roughness"].default_value = 0.5
    noise.inputs["Lacunarity"].default_value = 2.03
    L.new(comb.outputs[0], noise.inputs["Vector"])
    q = noise.outputs["Fac"]
    shape = N.math("POWER", N.math("MAXIMUM", N.math("SUBTRACT", 1.0, N.math("MULTIPLY", N.math("ABSOLUTE", N.math("SUBTRACT", u, 0.5)), 2.0)), 0.0), 0.8)
    f = N.math("MULTIPLY", N.math("MULTIPLY", shape, N.math("SUBTRACT", 1.0, v)), 1.6)
    f = N.math("ADD", f, N.math("MULTIPLY", N.math("SUBTRACT", q, 0.5), 1.1))
    f = N.math("SUBTRACT", f, N.math("MULTIPLY", v, 0.35))
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.interpolation_type = "SMOOTHSTEP"
    mr.inputs["From Min"].default_value = 0.25
    mr.inputs["From Max"].default_value = 0.75
    L.new(f, mr.inputs["Value"])
    # Soften the hard bottom edge of each plane where it meets the cavity floor.
    base = nt.nodes.new("ShaderNodeMapRange")
    base.interpolation_type = "SMOOTHSTEP"
    base.inputs["From Min"].default_value = 0.0
    base.inputs["From Max"].default_value = 0.08
    L.new(v, base.inputs["Value"])
    alpha = N.math("MULTIPLY", mr.outputs["Result"], base.outputs["Result"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "EASE"
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.3, srgb(PLUM)
    els[1].position, els[1].color = 1.0, srgb("#FFF8E8")
    for pos, col in ((0.6, "#F99EC7"), (0.85, LEMON)):
        e = els.new(pos)
        e.color = srgb(col)
    L.new(f, ramp.inputs["Fac"])
    emis = nt.nodes.new("ShaderNodeEmission")
    L.new(ramp.outputs["Color"], emis.inputs["Color"])
    L.new(N.math("MULTIPLY", alpha, 1.5), emis.inputs["Strength"])
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    add = nt.nodes.new("ShaderNodeAddShader")
    L.new(transp.outputs[0], add.inputs[0])
    L.new(emis.outputs[0], add.inputs[1])
    L.new(add.outputs[0], out.inputs["Surface"])
    return m


def floor_material(name, path):
    """The baked floor texture as an unlit decal: what the web floor shows, pixel for pixel."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    tex.image.colorspace_settings.name = "sRGB"
    tex.image.alpha_mode = "STRAIGHT"
    tex.interpolation = "Cubic"
    uv = nt.nodes.new("ShaderNodeTexCoord")
    emis = nt.nodes.new("ShaderNodeEmission")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    L = nt.links
    L.new(uv.outputs["UV"], tex.inputs["Vector"])
    L.new(tex.outputs["Color"], emis.inputs["Color"])
    L.new(tex.outputs["Alpha"], mix.inputs["Fac"])
    L.new(transp.outputs[0], mix.inputs[1])
    L.new(emis.outputs[0], mix.inputs[2])
    L.new(mix.outputs[0], out.inputs["Surface"])
    return m


M = {
    # Glossy chocolate enamel under a clear coat: the body, panel and door.
    "enamel": principled("Enamel", CHOCOLATE, rough=0.26, coat=1.0, coat_rough=0.05),
    # The cavity lining: a warmer satin, so the ember light turns it red-orange.
    "inner": principled("EnamelInner", "#4A2A20", rough=0.45),
    "trim": principled("Trim", MACARON, rough=0.3, coat=0.7),
    "knob": principled("Knob", MACARON, rough=0.28, coat=1.0, coat_rough=0.16),
    "handle": principled("Handle", LEMON, rough=0.2, coat=1.0, coat_rough=0.04),
    "liner": principled("DoorInner", "#5A3328", rough=0.4),
    "glass": glass_material(),
    "rack": principled("Rack", LATTE, rough=0.3, metal=1.0),
    "light": principled("OvenLight", LEMON, rough=0.5, emit=LEMON, strength=8.0),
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




def plane(name, w, h, loc, mat, parent=None):
    """An upright w x h quad in the XZ plane facing -Y, bottom edge at loc, with 0..1 UVs (v up)."""
    bm = bmesh.new()
    vs = [bm.verts.new(co) for co in ((-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, 0, h), (-w / 2, 0, h))]
    f = bm.faces.new(vs)
    uv = bm.loops.layers.uv.new("UVMap")
    for loop, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = co
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    o = link(bpy.data.objects.new(name, me), parent)
    o.location = loc
    me.materials.append(mat)
    return o


# ---------------------------------------------------------------- the oven
# The spike's proportions at 0.4 scale: 0.80 wide, a 0.68 body under a 0.17 control panel, 0.60 deep.
W, D = 0.80, 0.60
BODY_H, PANEL_H = 0.68, 0.17
FRONT = -D / 2
oven = link(bpy.data.objects.new("Oven", None))

# The body is a thick-walled frame, open front and back; the cavity walls get the inner enamel.
# The back is a separate panel (CavityBack) the web scene hides when the camera enters the tunnel.
CAV_W, CAV_Z0, CAV_Z1 = 0.70, 0.05, 0.63
CAV_Y = (CAV_Z0 + CAV_Z1) / 2
frame(
    "Body", W, BODY_H, 0.045, CAV_W, CAV_Z1 - CAV_Z0, 0.03, CAV_Y - BODY_H / 2, D,
    (0, FRONT, BODY_H / 2), M["enamel"], inner_mat=M["inner"], bevel=0.014, parent=oven,
)
BACK_Y = 0.255
slab("CavityBack", CAV_W + 0.02, CAV_Z1 - CAV_Z0 + 0.02, 0.03, 0.03, (0, BACK_Y, CAV_Y), M["inner"], bevel=0, parent=oven)

# The tall control panel, standing a little proud of the door, with four big ball knobs.
PANEL_Y = FRONT - 0.05
PANEL_Z = BODY_H + PANEL_H / 2
slab("Panel", W, PANEL_H, 0.05, D + 0.05, (0, PANEL_Y, PANEL_Z), M["enamel"], bevel=0.016, seg=14, parent=oven)
slab("PanelTrim", W + 0.016, 0.026, 0.013, D + 0.06, (0, PANEL_Y - 0.006, BODY_H), M["trim"], bevel=0.005, parent=oven)
KNOB_X = (-0.24, -0.08, 0.08, 0.24)
for i, x in enumerate(KNOB_X):
    k = sphere(f"Knob_{i}", 0.047, (x, PANEL_Y - 0.02, PANEL_Z + 0.004), M["knob"], parent=oven, seg=40)
    k.scale = (1.0, 0.74, 1.0)
    cylinder(f"KnobCollar_{i}", 0.036, 0.012, (x, PANEL_Y - 0.004, PANEL_Z + 0.004), (math.pi / 2, 0, 0), M["trim"], verts=48, bevel=0.003, parent=oven)

# Two wire racks, latte metal, on runners.
RACKS = (0.22, 0.42)
rx, ry0, ry1 = CAV_W / 2 - 0.014, FRONT + 0.035, BACK_Y - 0.02
for j, z in enumerate(RACKS):
    tube(f"RackFrame_{j}", [(-rx, ry0, z), (rx, ry0, z), (rx, ry1, z), (-rx, ry1, z)], 0.005, M["rack"], closed=True, parent=oven, res=3)
    for i in range(11):
        x = -rx + 0.035 + i * (2 * rx - 0.07) / 10
        tube(f"RackRod_{j}_{i}", [(x, ry0, z), (x, ry1, z)], 0.003, M["rack"], parent=oven, res=2)
    for side in (-1, 1):
        tube(f"Runner_{j}_{side}", [(side * (CAV_W / 2 - 0.004), ry0, z - 0.007), (side * (CAV_W / 2 - 0.004), ry1, z - 0.007)], 0.0045, M["rack"], parent=oven, res=3)

# The lemon oven light, top of the back wall.
slab("OvenLamp", 0.13, 0.034, 0.014, 0.006, (0, BACK_Y - 0.004, CAV_Z1 - 0.05), M["light"], bevel=0, parent=oven)

# ---------------------------------------------------------------- the door (pivot on the bottom hinge)
DOOR_W, DOOR_Z0, DOOR_H, DOOR_T = 0.784, 0.008, 0.664, 0.04
DOOR_OPEN = math.radians(80)  # resting open: the handle clears the floor
hinge = link(bpy.data.objects.new("OvenDoor", None), oven)
hinge.location = (0, FRONT, DOOR_Z0)
WIN_W, WIN_H = 0.53, 0.34
WIN_Z = 0.374 - DOOR_Z0  # the spike's big window, relative to the hinge
frame(
    "DoorSlab", DOOR_W, DOOR_H, 0.04, WIN_W, WIN_H, 0.03, WIN_Z - DOOR_H / 2, DOOR_T,
    (0, -DOOR_T, DOOR_H / 2), M["enamel"], bevel=0.012, seg=14, parent=hinge,
)
# The inner liner of the door: warm satin like the cavity, so the open door catches the fire's light.
frame(
    "DoorLiner", CAV_W - 0.01, CAV_Z1 - CAV_Z0 - 0.01, 0.03, WIN_W, WIN_H, 0.03, WIN_Z - (CAV_Y - DOOR_Z0), 0.006,
    (0, 0.0, CAV_Y - DOOR_Z0), M["liner"], bevel=0.002, parent=hinge,
)
slab("DoorGlass", WIN_W + 0.01, WIN_H + 0.01, 0.035, 0.008, (0, -DOOR_T * 0.5, WIN_Z), M["glass"], bevel=0, parent=hinge)
frame(
    "WindowFrame", WIN_W + 0.064, WIN_H + 0.064, 0.05, WIN_W, WIN_H, 0.03, 0.0, 0.016,
    (0, -DOOR_T - 0.012, WIN_Z), M["trim"], bevel=0.006, parent=hinge,
)
# The thick lemon bar handle on two posts.
HZ, HY, HL = DOOR_H - 0.058, -DOOR_T - 0.062, 0.60
tube("Handle", [(-HL / 2, HY, HZ), (HL / 2, HY, HZ)], 0.02, M["handle"], parent=hinge, res=8)
for s in (-1, 1):
    sphere(f"HandleCap_{s}", 0.0205, (s * HL / 2, HY, HZ), M["handle"], parent=hinge)
    cylinder(f"HandlePost_{s}", 0.012, 0.064, (s * (HL / 2 - 0.05), -DOOR_T - 0.032, HZ), (math.pi / 2, 0, 0), M["handle"], verts=32, parent=hinge)
    cylinder(f"HandleRose_{s}", 0.021, 0.008, (s * (HL / 2 - 0.05), -DOOR_T - 0.003, HZ), (math.pi / 2, 0, 0), M["handle"], verts=40, bevel=0.0025, parent=hinge)
# Hinge knuckles at the bottom corners, macaron.
for s in (-1, 1):
    cylinder(f"Hinge_{s}", 0.014, 0.07, (s * 0.31, -0.02, 0.004), (0, math.pi / 2, 0), M["trim"], verts=32, bevel=0.003, parent=hinge)

# ---------------------------------------------------------------- flames (poster only; the web builds its own)
# The spike's seven tall tongues plus two in front, fixed (no RNG). (x, z towards the viewer, width, height, seed)
FLAMES = [
    (-0.25, -0.13, 0.22, 0.46, 0.00),
    (-0.17, -0.04, 0.25, 0.54, 0.37),
    (-0.085, 0.05, 0.21, 0.42, 0.74),
    (0.0, -0.12, 0.27, 0.58, 1.11),
    (0.085, -0.02, 0.23, 0.50, 1.48),
    (0.17, 0.06, 0.21, 0.44, 1.85),
    (0.25, -0.10, 0.23, 0.52, 2.22),
    (-0.13, 0.12, 0.19, 0.34, 2.59),
    (0.13, 0.13, 0.19, 0.36, 2.96),
]
FLAME_TIME = 1.3  # the moment the poster freezes
flame_objs = []
for i, (x, z, w, h, seed) in enumerate(FLAMES):
    flame_objs.append(plane(f"Flame_{i}", w, h, (x, -z, CAV_Z0 + 0.002), flame_material(seed, FLAME_TIME), parent=oven))

# ---------------------------------------------------------------- camera: frontal, toy-like, framed to fit
ELL_Y, ELL_R = -0.1, 0.76  # the floor ellipse (a circle on the floor), centre and radius
cam_data = bpy.data.cameras.new("PosterCamera")
cam_data.sensor_fit = "VERTICAL"
cam_data.sensor_height = 24
cam_data.clip_start = 0.05
cam = link(bpy.data.objects.new("PosterCamera", cam_data))
cam.location = Vector((0, -3.9, 0.98))
scene.camera = cam

fit_points = [Vector((x, y, z)) for x in (-0.41, 0.41) for y in (FRONT - 0.075, 0.3) for z in (0.0, BODY_H + PANEL_H)]
fit_points += [Vector((x, FRONT - DOOR_H - 0.09, z)) for x in (-0.4, 0.4) for z in (0.0, 0.06)]  # the open door
fit_points += [Vector((ELL_R * math.cos(a), ELL_Y + ELL_R * math.sin(a), 0.0)) for a in [k * math.pi / 32 for k in range(64)]]


def tangents(rot, pts):
    inv = rot.inverted()
    out = []
    for p in pts:
        c = inv @ (p - cam.location)
        out.append((c.x / -c.z, c.y / -c.z))
    return out


rot = (Vector((0, 0, 0.42)) - cam.location).to_track_quat("-Z", "Y")
for _ in range(6):  # aim at the centre of everything that must be in frame
    t = tangents(rot, fit_points)
    xs, ys = [a for a, _ in t], [b for _, b in t]
    mid = Vector(((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, -1.0)).normalized()
    rot = ((rot @ mid)).to_track_quat("-Z", "Y")
t = tangents(rot, fit_points)
xs, ys = [a for a, _ in t], [b for _, b in t]
FILL = 0.88  # content spans 88% of the frame; the rest is clear meringue for the feathered edge
half_y = (max(ys) - min(ys)) / 2 / FILL
half_x = (max(xs) - min(xs)) / 2 / FILL
cam.rotation_mode = "QUATERNION"
cam.rotation_quaternion = rot
cam_data.lens = (cam_data.sensor_height / 2) / half_y
POSTER_H2 = int(round(POSTER_W2 * half_y / half_x / 2)) * 2
scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = POSTER_W2, POSTER_H2, 100

# ---------------------------------------------------------------- lights, world, floor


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
    o.visible_camera = False
    return o


def point(name, loc, power, color, radius=0.05):
    ld = bpy.data.lights.new(name, "POINT")
    ld.energy = power
    ld.color = srgb(color)[:3]
    ld.shadow_soft_size = radius
    o = link(bpy.data.objects.new(name, ld))
    o.location = loc
    o.visible_glossy = False  # no light spheres reflected in the glass
    o.visible_camera = False
    o.visible_transmission = False
    return o


# A soft studio: a large key high and to the left, a low fill, a macaron rim from behind, and tall
# strip softboxes either side of the camera for the long glossy gradients on the enamel.
area("Key", (-1.1, -1.9, 3.1), 2.4, 150, "#FFF4E6", size_y=1.2)
area("Fill", (2.4, -2.2, 1.8), 2.0, 40, MERINGUE)
rim = area("Rim", (0.9, 1.9, 2.3), 1.6, 110, MACARON)
strips = [
    area("StripL", (-1.25, -3.0, 1.0), 0.35, 220, "#FFF4E6", aim=(0, 0, 0.5), size_y=2.2),
    area("StripR", (1.35, -2.9, 1.0), 0.35, 90, MERINGUE, aim=(0, 0, 0.5), size_y=2.2),
]
for o in strips:
    o.visible_diffuse = False
# The fire: a warm ember glow low in the cavity, a plum glow above it, the lamp's lemon.
fire_lights = [
    point("Ember", (0, -0.02, 0.2), 46.0, EMBER, 0.08),
    point("EmberPlum", (0, 0.12, 0.48), 14.0, PLUM, 0.1),
]
closed_lights = [point("PilotPlum", (0, 0.02, CAV_Y), 5.0, PLUM, 0.2)]

# Rim and cavity light stay on the oven (light linking): no long shadow forward, no glow on the catcher.
oven_parts = bpy.data.collections.new("OvenLit")


def collect(o):
    if o.type in {"MESH", "CURVE"}:
        oven_parts.objects.link(o)
    for c in o.children:
        collect(c)


collect(oven)
for l in fire_lights + closed_lights + strips + [rim]:
    l.light_linking.receiver_collection = oven_parts

world = bpy.data.worlds.new("World")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
# A dark studio: the enamel reflects darkness and the softboxes, so it reads as chocolate.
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
# Only seen in reflections and as the shadow catcher for the floor bake: a warm cocoa keeps the enamel rich.
floor_me.materials.append(principled("FloorMat", COCOA, rough=0.9))

# The floor decal: the baked floor texture on a quad (UV 0..1 over SHADOW_SIZE, as in the web scene).
decal_me = bpy.data.meshes.new("FloorDecal")
bm = bmesh.new()
vs = [bm.verts.new((x * SHADOW_SIZE / 2, y * SHADOW_SIZE / 2, 0.0008)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
f = bm.faces.new(vs)
uvl = bm.loops.layers.uv.new("UVMap")
for loop, co in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
    loop[uvl].uv = co
bm.to_mesh(decal_me)
bm.free()
decal = link(bpy.data.objects.new("FloorDecal", decal_me))
decal.visible_shadow = False

os.makedirs(BUILD, exist_ok=True)
os.makedirs(PUBLIC, exist_ok=True)
os.makedirs(RENDERS, exist_ok=True)
FLOOR_FILES = {k: os.path.join(PUBLIC, f"oven-floor-{k}.webp") for k in ("closed", "open")}

r = scene.render
r.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.02 if PREVIEW else 0.008
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 8
scene.cycles.transparent_max_bounces = 24
scene.cycles.seed = 7
r.film_transparent = True
# Khronos PBR Neutral: the same curve as three.js NeutralToneMapping, so poster and canvas agree.
scene.view_settings.view_transform = "Khronos PBR Neutral"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0.0
scene.view_settings.gamma = 1.0


def set_door(open_):
    hinge.rotation_euler = (DOOR_OPEN if open_ else 0.0, 0, 0)
    for o in flame_objs:
        o.hide_render = not open_
    for l in fire_lights:
        l.hide_render = not open_
    for l in closed_lights:
        l.hide_render = open_


if RENDER:
    import numpy as np

    def smoothstep(a, b, x):
        t = np.clip((x - a) / (b - a), 0.0, 1.0)
        return t * t * (3 - 2 * t)

    # 1. Contact shadows: a top-down orthographic shot of the shadow catcher alone.
    top = bpy.data.cameras.new("ShadowCam")
    top.type = "ORTHO"
    top.ortho_scale = SHADOW_SIZE
    top_cam = link(bpy.data.objects.new("ShadowCam", top))
    top_cam.location = (0, 0, 4)
    scene.camera = top_cam
    r.resolution_x = r.resolution_y = FLOOR_PX
    scene.cycles.samples = max(48, SAMPLES // 3)
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA"
    for o in subtree(oven):
        o.visible_camera = False
    decal.hide_render = True
    shadows = {}
    for key, open_ in (("closed", False), ("open", True)):
        set_door(open_)
        for l in fire_lights + closed_lights:
            l.hide_render = True
        for o in flame_objs:
            o.hide_render = True
        path = os.path.join(BUILD, f"shadow-{key}.png")
        r.filepath = path
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path)
        shadows[key] = np.array(img.pixels[:], dtype=np.float32).reshape(FLOOR_PX, FLOOR_PX, 4)[..., 3]
    for o in subtree(oven):
        o.visible_camera = True

    # 2. The floor textures: latte ellipse, contact shadow, and the ember spill in front of the open door.
    n = FLOOR_PX
    g = (np.arange(n) + 0.5) / n * SHADOW_SIZE - SHADOW_SIZE / 2
    X, Y = np.meshgrid(g, g)  # rows run -Y -> +Y (Blender images are stored bottom-up)
    rr = np.hypot(X, Y - ELL_Y) / ELL_R
    ellipse = 0.97 * (1 - smoothstep(0.74, 1.0, rr))
    window = 1 - smoothstep(0.85, 1.15, np.hypot(X, Y))
    latte, choc, ember = (np.array(hex01(c), dtype=np.float32) for c in (LATTE, CHOCOLATE, EMBER))
    macaron = np.array(hex01(MACARON), dtype=np.float32)
    for key in ("closed", "open"):
        s = np.clip((shadows[key] - 0.03) * 1.15, 0, 1)  # drop the catcher's faint noise far out
        col = latte[None, None, :] * (1 - 0.62 * s[..., None]) + choc[None, None, :] * (0.62 * s[..., None])
        alpha = np.clip(ellipse + 0.35 * s, 0, 1)
        if key == "open":
            rs = np.hypot(X / 0.72, (Y - (FRONT - 0.6)) / 0.5)
            spill = (1 - smoothstep(0.0, 1.0, rs)) ** 1.3
            halo = (1 - smoothstep(0.4, 1.5, rs)) * 0.5
            warm = macaron[None, None, :] * (1 - spill[..., None]) + ember[None, None, :] * spill[..., None]
            k = np.clip(spill * 0.85 + halo * 0.5, 0, 1)[..., None]
            col = col * (1 - k) + warm * k
            alpha = np.clip(alpha + spill * 0.45 + halo * 0.2, 0, 1)
        alpha *= window  # nothing reaches the edge of the floor quad
        px = np.concatenate([col, alpha[..., None]], axis=2).astype(np.float32)
        img = bpy.data.images.new(f"floor-{key}", n, n, alpha=True)
        img.pixels[:] = px.ravel()
        img.filepath_raw = FLOOR_FILES[key]
        img.file_format = "WEBP"
        img.save(quality=90)
        print("floor", key, os.path.getsize(FLOOR_FILES[key]))

FLOOR_MATS = {k: floor_material(f"Floor_{k}", p) for k, p in FLOOR_FILES.items() if os.path.exists(p)}
if FLOOR_MATS:
    decal_me.materials.append(FLOOR_MATS["closed"])
decal.hide_render = False
scene.camera = cam
r.resolution_x, r.resolution_y = POSTER_W2, POSTER_H2
set_door(False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, "oven.blend"))

# ---------------------------------------------------------------- posters
if RENDER:
    import numpy as np

    scene.cycles.samples = SAMPLES
    floor.visible_camera = False  # the decal is the floor now; the catcher stays for reflections
    scale = 0.5 if PREVIEW else 1.0
    r.resolution_percentage = int(scale * 100)
    r.image_settings.file_format = "WEBP"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.quality = 88

    def feather(img, margin=0.035):
        """Fade alpha to 0 at the very edge, so nothing ever ends in a hard line on the page."""
        w, h = img.size
        px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)

        def ramp(k):
            t = np.minimum(np.arange(k) + 0.5, k - np.arange(k) - 0.5) / (margin * k)
            t = np.clip(t, 0, 1)
            return t * t * (3 - 2 * t)

        px[..., 3] *= ramp(h)[:, None] * ramp(w)[None, :]
        img.pixels[:] = px.ravel()

    def shoot(name, open_):
        set_door(open_)
        decal_me.materials[0] = FLOOR_MATS["open" if open_ else "closed"]
        path2x = os.path.join(RENDERS, f"{name}@2x.webp")
        r.filepath = path2x
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(path2x)
        feather(img)
        img.filepath_raw = path2x
        img.file_format = "WEBP"
        img.save(quality=POSTER_QUALITY)
        w, h = img.size
        img.scale(w // 2, h // 2)
        img.filepath_raw = os.path.join(RENDERS, f"{name}.webp")
        img.file_format = "WEBP"
        img.save(quality=POSTER_QUALITY)
        print("poster", name, os.path.getsize(path2x), os.path.getsize(img.filepath_raw))

    shoot("oven-closed", False)
    shoot("oven-poster", True)
    set_door(False)
    floor.visible_camera = True
    r.resolution_percentage = 100

# ---------------------------------------------------------------- the generated contract
# Where the closed oven sits in the poster frame (fractions, top-left origin), for the page layout.
corners = [Vector((x, y, z)) for x in (-0.408, 0.408) for y in (FRONT - 0.075, 0.3) for z in (0.0, BODY_H + PANEL_H)]
proj = [world_to_camera_view(scene, cam, c) for c in corners]
ox0, ox1 = min(p.x for p in proj), max(p.x for p in proj)
oy0, oy1 = 1 - max(p.y for p in proj), 1 - min(p.y for p in proj)
contract = {
    "poster": {"width": POSTER_W2 // 2, "height": POSTER_H2 // 2, "fill": FILL},
    "oven": {"x": round(ox0, 4), "y": round(oy0, 4), "w": round(ox1 - ox0, 4), "h": round(oy1 - oy0, 4)},
    # glTF axes from here on: y up, +z towards the viewer.
    "cavity": {"y": CAV_Y, "floor": CAV_Z0, "top": CAV_Z1, "halfWidth": CAV_W / 2, "back": -BACK_Y, "front": -FRONT},
    "floor": {"size": SHADOW_SIZE},
    "doorOpen": round(DOOR_OPEN, 4),
    "flameTime": FLAME_TIME,
    "flames": [{"x": x, "z": z, "w": w, "h": h, "seed": s} for x, z, w, h, s in FLAMES],
}
with open(GENERATED, "w") as fh:
    fh.write("// Generated by assets-src/oven/build_oven.py. Do not edit; rebuild the oven instead.\n")
    fh.write("// Poster frame in CSS px at 1x; the oven box in fractions of it (top-left origin); metres elsewhere.\n")
    fh.write(f"export const OVEN = {json.dumps(contract, indent=2)} as const;\n")
print("contract", json.dumps(contract["poster"]), json.dumps(contract["oven"]))


# ---------------------------------------------------------------- export (door closed)
# The .blend keeps every part separate and editable. For the web, parts are merged per role so the
# oven draws in a handful of calls: static body, door, glass and the cavity back.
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


set_door(False)
for o in flame_objs:
    bpy.data.objects.remove(o, do_unlink=True)
door_parts = [o for o in subtree(hinge) if o.type in {"MESH", "CURVE"}]
static_parts = [o for o in subtree(oven) if o.type in {"MESH", "CURVE"} and o not in door_parts]
special = {"CavityBack", "DoorGlass"}
groups = {
    "OvenBody": ([o.name for o in static_parts if o.name not in special], oven),
    "DoorBody": ([o.name for o in door_parts if o.name not in special], hinge),
}
for gname, (names, parent) in groups.items():
    merged(gname, [scene.objects[n] for n in names], parent)

skip = {"Floor", "FloorDecal", "ShadowCam"}
export_objs = [o for o in scene.objects if o.type in {"MESH", "EMPTY", "CAMERA"} and o.name not in skip]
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
    export_vertex_color="NONE",
)
out = os.path.join(PUBLIC, "oven.glb")
cli = os.path.join(ROOT, "node_modules", ".bin", "gltf-transform")
subprocess.run([cli, "weld", raw, out], check=True)
subprocess.run([cli, "meshopt", out, out, "--level", "medium"], check=True)
print("glb bytes", os.path.getsize(raw), "->", os.path.getsize(out))
print("nodes", sorted(o.name for o in export_objs))
