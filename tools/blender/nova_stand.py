"""
NOVA Dock: the headphone stand shown in the "Atelier" chapter.

Generates the model from scratch and exports a web-ready GLB (no Draco, so no decoder to ship).
Run from the project root:

    blender --background --factory-startup --python tools/blender/nova_stand.py -- public/models/nova-dock.glb

Units match the web scene (Y up after export): floor at y = -1.78, the headband cushion rests at y ≈ 1.27.
Object names follow the prefix convention read by NovaDock.tsx (metal_, rubber_, led_).
"""

import math
import os
import sys

import bmesh
import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = os.path.abspath(argv[0] if argv else "public/models/nova-dock.glb")

FLOOR = -1.78          # web Y of the floor (Blender Z)
BASE_R = 0.62
BASE_H = 0.07
POST_R = 0.032
CRADLE_R = 1.1         # radius of the arc under the cushion
CRADLE_SPAN = 0.34     # half-angle of the arc (rad)
CRADLE_TUBE = 0.04
CRADLE_TOP = 1.235     # top of the cradle tube, just under the cushion


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, metallic=0.0, roughness=0.5, emission=None):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission:
        bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 2.0
    return mat


def finish(obj, mat, smooth_angle=0.6):
    obj.data.materials.append(mat)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=smooth_angle)
    obj.select_set(False)
    return obj


def link(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def lathe(name, profile, segments=96):
    """Revolve a [(radius, z), ...] profile around Z. Points on the axis (r = 0) become a single
    pole vertex closed by a triangle fan; open ends off the axis are closed by flat caps."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-6:
            rings.append(bm.verts.new((0.0, 0.0, z)))
            continue
        ring = []
        for i in range(segments):
            a = i / segments * math.tau
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        lo, hi = rings[k], rings[k + 1]
        for i in range(segments):
            j = (i + 1) % segments
            if isinstance(lo, list) and isinstance(hi, list):
                bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
            elif isinstance(lo, list):
                bm.faces.new((lo[i], lo[j], hi))
            elif isinstance(hi, list):
                bm.faces.new((lo, hi[j], hi[i]))
    if isinstance(rings[0], list):
        bm.faces.new(list(reversed(rings[0])))
    if isinstance(rings[-1], list):
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(name, bm)


def tube_along(name, points, radius, sides=24):
    """Sweep a circle along a polyline (points in the XZ plane), closed with caps."""
    bm = bmesh.new()
    rings = []
    n = len(points)
    for k, p in enumerate(points):
        a = points[max(k - 1, 0)]
        b = points[min(k + 1, n - 1)]
        tx, tz = b[0] - a[0], b[2] - a[2]
        l = math.hypot(tx, tz) or 1.0
        tx, tz = tx / l, tz / l
        nx, nz = -tz, tx  # in-plane normal
        ring = []
        for i in range(sides):
            a_ = i / sides * math.tau
            c, s = math.cos(a_), math.sin(a_)
            ring.append(bm.verts.new((p[0] + nx * c * radius, s * radius, p[2] + nz * c * radius)))
        rings.append(ring)
    for k in range(n - 1):
        lo, hi = rings[k], rings[k + 1]
        for i in range(sides):
            j = (i + 1) % sides
            bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link(name, bm)


def build():
    alu = material("Aluminium", (0.09, 0.1, 0.1), metallic=1.0, roughness=0.34)
    rubber = material("Rubber", (0.012, 0.014, 0.014), roughness=0.82)
    led = material("Led", (0.56, 0.89, 0.13), emission=(0.56, 0.89, 0.13))

    # Base: a low puck with a soft rounded edge and a shallow recess for the LED ring
    b0 = FLOOR
    base = lathe("metal_base", [
        (0.0, b0), (BASE_R - 0.03, b0), (BASE_R - 0.008, b0 + 0.006), (BASE_R, b0 + 0.022),
        (BASE_R, b0 + BASE_H - 0.022), (BASE_R - 0.008, b0 + BASE_H - 0.006), (BASE_R - 0.03, b0 + BASE_H),
        (0.53, b0 + BASE_H), (0.525, b0 + BASE_H - 0.008), (0.475, b0 + BASE_H - 0.008), (0.47, b0 + BASE_H),
        (0.0, b0 + BASE_H),
    ])
    finish(base, alu)

    ring = lathe("led_ring", [(0.476, b0 + BASE_H - 0.007), (0.524, b0 + BASE_H - 0.007), (0.524, b0 + BASE_H - 0.004), (0.476, b0 + BASE_H - 0.004)], 128)
    finish(ring, led)

    # Post: slightly tapered column, collar at the bottom
    top = CRADLE_TOP - CRADLE_TUBE - 0.01
    post = lathe("metal_post", [
        (0.0, b0 + BASE_H), (0.075, b0 + BASE_H), (0.075, b0 + BASE_H + 0.03), (0.05, b0 + BASE_H + 0.05),
        (POST_R + 0.006, b0 + BASE_H + 0.09), (POST_R, top - 0.05), (POST_R - 0.004, top), (0.0, top),
    ], 48)
    finish(post, alu)

    # Cradle: an arc under the headband cushion, wrapped in rubber
    centre_z = CRADLE_TOP - CRADLE_TUBE - CRADLE_R
    pts = []
    steps = 40
    for i in range(steps + 1):
        t = math.pi / 2 - CRADLE_SPAN + (2 * CRADLE_SPAN) * i / steps
        pts.append((CRADLE_R * math.cos(t), 0.0, centre_z + CRADLE_R * math.sin(t)))
    cradle = tube_along("rubber_cradle", pts, CRADLE_TUBE)
    finish(cradle, rubber, smooth_angle=1.2)

    # Cradle end caps in metal
    for side, p in (("l", pts[0]), ("r", pts[-1])):
        cap = lathe(f"metal_cap_{side}", [(0.0, -0.02), (CRADLE_TUBE + 0.004, -0.02), (CRADLE_TUBE + 0.004, 0.02), (0.0, 0.02)], 32)
        cap.location = p
        # the cap's axis (local Z) follows the arc tangent at its end
        t = math.atan2(p[2] - centre_z, p[0])
        cap.rotation_euler = (0.0, -t, 0.0)
        finish(cap, alu)


def export():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=OUT,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_normals=True,
        export_texcoords=False,
        export_materials="EXPORT",
        export_cameras=False,
        export_lights=False,
        export_animations=False,
    )
    tris = sum(len(o.data.polygons) for o in bpy.data.objects if o.type == "MESH")
    print(f"NOVA_DOCK_EXPORTED {OUT} faces={tris} size={os.path.getsize(OUT)}")


reset()
build()
export()
