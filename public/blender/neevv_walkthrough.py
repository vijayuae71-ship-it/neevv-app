"""
neevv walk-through for Blender.

Builds the house from house.json (exported from the neevv layout), adds walls with
window and door openings, floors, a ceiling, simple materials and light, then
renders a walk-through camera path as a PNG sequence.

Run from the command line (Blender 4.x or 5.x):

  blender -b -P neevv_walkthrough.py -- --house house.json --out renders --quality draft
  blender -b -P neevv_walkthrough.py -- --house house.json --out renders --quality final

Options after "--":
  --house PATH     the house.json file (default: house.json next to this script)
  --out DIR        folder for the PNG frames (default: renders)
  --quality NAME   draft (fast, small) or final (slower, sharper)  (default: draft)
  --floors LIST    which floors to build, e.g. 0 or 0,1 (default: 0)
  --still          render only the first frame, to check the set-up
  --frames N       number of frames to render (default depends on --quality)
"""

import bpy
import bmesh
import json
import math
import os
import sys
from mathutils import Vector

# ---------------------------------------------------------------- options

def read_options():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {"house": None, "out": "renders", "quality": "draft", "floors": "0", "still": False, "frames": None}
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--still":
            opts["still"] = True
        elif a.startswith("--") and i + 1 < len(argv):
            opts[a[2:]] = argv[i + 1]
            i += 1
        i += 1
    here = os.path.dirname(os.path.abspath(__file__))
    if not opts["house"]:
        opts["house"] = os.path.join(here, "house.json")
    return opts


OPTS = read_options()
QUALITY = {
    "draft": {"res": (960, 540), "samples": 24, "frames": 120},
    "final": {"res": (1920, 1080), "samples": 128, "frames": 360},
}[OPTS["quality"]]

# ---------------------------------------------------------------- scene helpers

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, rgba, rough=0.6, metal=0.0, alpha=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*rgba, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if alpha < 1.0:
        # glass: transmission instead of the old blend mode (Blender 4.2+)
        bsdf.inputs["Transmission Weight"].default_value = 0.9
        bsdf.inputs["IOR"].default_value = 1.45
    return mat


# Start from an empty scene before any material is created.
clear_scene()

MATS = {
    "wall": material("Wall paint", (0.93, 0.91, 0.86), rough=0.9),
    "floor": material("Floor tile", (0.80, 0.72, 0.60), rough=0.35),
    "ceiling": material("Ceiling", (0.97, 0.97, 0.96), rough=0.95),
    "wood": material("Wood door", (0.42, 0.26, 0.14), rough=0.5),
    "glass": material("Glass", (0.55, 0.75, 0.85), rough=0.05, alpha=0.25),
    "frame": material("Window frame", (0.92, 0.92, 0.92), rough=0.4),
    "plinth": material("Plinth", (0.35, 0.33, 0.30), rough=0.9),
}


def box(name, x0, x1, y0, y1, z0, z1, mat):
    """Axis-aligned box from min/max corners (metres). Built with bmesh so faces and normals are correct."""
    x0, x1 = min(x0, x1), max(x0, x1)
    y0, y1 = min(y0, y1), max(y0, y1)
    z0, z1 = min(z0, z1), max(z0, z1)
    cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    sx, sy, sz = max(x1 - x0, 0.001), max(y1 - y0, 0.001), max(z1 - z0, 0.001)
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = (cx + v.co.x * sx, cy + v.co.y * sy, cz + v.co.z * sz)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


# ---------------------------------------------------------------- house model

def load_house(path):
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def room_edges(rooms):
    """Unique wall lines from room rectangles.
    Each edge is ('h', y, x0, x1) for a horizontal line or ('v', x, y0, y1) for a vertical one."""
    edges = {}
    for r in rooms:
        x0, x1, y0, y1 = r["x"], r["x"] + r["w"], r["y"], r["y"] + r["d"]
        for e in (("h", round(y0, 3), round(x0, 3), round(x1, 3)),
                  ("h", round(y1, 3), round(x0, 3), round(x1, 3)),
                  ("v", round(x0, 3), round(y0, 3), round(y1, 3)),
                  ("v", round(x1, 3), round(y0, 3), round(y1, 3))):
            key = (e[0], e[1], min(e[2], e[3]), max(e[2], e[3]))
            edges[key] = edges.get(key, 0) + 1
    return edges  # count 1 = outside edge, 2 = shared between rooms


def opening_on_edge(o, rooms_by_name, floor_rooms):
    """Return (orientation, line_coord, centre_along, width_m, height_m, sill_m, type) or None."""
    room = rooms_by_name.get(o["room"])
    if room is None or not o.get("face"):
        return None
    pos = (o.get("positionMm") or 0) / 1000.0
    w = o["widthMm"] / 1000.0
    h = o["heightMm"] / 1000.0
    sill = (o.get("sillHeightMm") or 0) / 1000.0
    face = o["face"]
    if face == "front":      # bottom side of the room (low y)
        return ("h", room["y"], room["x"] + pos, w, h, sill, o["type"])
    if face == "rear":       # top side of the room (high y)
        return ("h", room["y"] + room["d"], room["x"] + pos, w, h, sill, o["type"])
    if face == "left":       # low x side
        return ("v", room["x"], room["y"] + pos, w, h, sill, o["type"])
    if face == "right":      # high x side
        return ("v", room["x"] + room["w"], room["y"] + pos, w, h, sill, o["type"])
    return None


def merged_wall_lines(edges, bx0, bx1, by0, by1):
    """Join touching wall pieces on the same line, so each opening sits in exactly one wall."""
    groups = {}
    for (orient, line, a, b), n in edges.items():
        outside = n == 1 and (
            (orient == "h" and (abs(line - by0) < 0.01 or abs(line - by1) < 0.01)) or
            (orient == "v" and (abs(line - bx0) < 0.01 or abs(line - bx1) < 0.01)))
        groups.setdefault((orient, line, outside), []).append((a, b))
    out = []
    for (orient, line, outside), ivs in groups.items():
        ivs.sort()
        cur = None
        for a, b in ivs:
            if cur and a <= cur[1] + 0.01:
                cur[1] = max(cur[1], b)
            else:
                if cur:
                    out.append((orient, line, cur[0], cur[1], outside))
                cur = [a, b]
        if cur:
            out.append((orient, line, cur[0], cur[1], outside))
    return out


def build_walls(floor_index, rooms, openings, z0, height, t_ext, t_int):
    """Walls for one floor. Openings cut gaps; solid pieces are added around them."""
    edges = room_edges(rooms)
    xs = [r["x"] for r in rooms] + [r["x"] + r["w"] for r in rooms]
    ys = [r["y"] for r in rooms] + [r["y"] + r["d"] for r in rooms]
    bx0, bx1, by0, by1 = min(xs), max(xs), min(ys), max(ys)
    rooms_by_name = {r["name"]: r for r in rooms}
    ops = [opening_on_edge(o, rooms_by_name, rooms) for o in openings if o.get("floor", 0) == floor_index]
    ops = [o for o in ops if o is not None]
    # The layout can list the same opening twice (shared walls). Keep one copy of each.
    seen, unique = set(), []
    for o in ops:
        key = (o[0], round(o[1], 2), round(o[2], 2), o[6])
        if key not in seen:
            seen.add(key)
            unique.append(o)
    ops = unique

    count = 0
    for orient, line, a, b, outside in merged_wall_lines(edges, bx0, bx1, by0, by1):
        t = t_ext if outside else t_int
        # each opening belongs to the one merged wall piece that contains its centre
        cuts = []
        for (o_or, o_line, o_c, o_w, o_h, o_sill, o_type) in ops:
            if o_or != orient or abs(o_line - line) > 0.02:
                continue
            if not (a - 0.01 <= o_c < b + 0.01):
                continue
            cuts.append((o_c - o_w / 2, o_c + o_w / 2, o_h, o_sill, o_type))
        cuts.sort()
        cursor = a
        for c0, c1, h, sill, typ in cuts:
            if c0 - cursor > 0.02:
                add_segment(orient, line, cursor, c0, t, z0, z0 + height, count); count += 1
            cursor = max(cursor, c1)
        if b - cursor > 0.02:
            add_segment(orient, line, cursor, b, t, z0, z0 + height, count); count += 1
        for c0, c1, h, sill, typ in cuts:
            if sill > 0.01:
                add_segment(orient, line, c0, c1, t, z0, z0 + sill, count, MATS["wall"]); count += 1
            if sill + h < height - 0.01:
                add_segment(orient, line, c0, c1, t, z0 + sill + h, z0 + height, count, MATS["wall"]); count += 1
            add_infill(orient, line, c0, c1, t, z0 + sill, z0 + sill + h, typ, count); count += 1
    return count


def add_segment(orient, line, p0, p1, t, z0, z1, idx, mat=None):
    m = mat or MATS["wall"]
    if orient == "h":
        return box(f"wall_{idx}", p0, p1, line - t / 2, line + t / 2, z0, z1, m)
    return box(f"wall_{idx}", line - t / 2, line + t / 2, p0, p1, z0, z1, m)


def door_leaf(name, x0, x1, y0, y1, z0, z1, mat):
    """Door leaf made with the standard cube operator (the bmesh version left the scene black)."""
    cx, cy, cz = (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (max(x1 - x0, 0.001), max(y1 - y0, 0.001), max(z1 - z0, 0.001))
    obj.data.materials.append(mat)
    return obj


def add_infill(orient, line, c0, c1, t, z0, z1, typ, idx):
    """Glass for windows, a wooden door leaf for doors, nothing for ventilators."""
    if typ == "window":
        mat = MATS["glass"]
        thin = 0.02
        frame = MATS["frame"]
        if orient == "h":
            box(f"glass_{idx}", c0, c1, line - thin / 2, line + thin / 2, z0, z1, mat)
        else:
            box(f"glass_{idx}", line - thin / 2, line + thin / 2, c0, c1, z0, z1, mat)
    elif typ == "door":
        leaf = 0.04
        if orient == "h":
            x0, x1, y0, y1 = c0 + 0.02, c1 - 0.02, line - leaf / 2, line + leaf / 2
        else:
            x0, x1, y0, y1 = line - leaf / 2, line + leaf / 2, c0 + 0.02, c1 - 0.02
        door_leaf(f"door_{idx}", x0, x1, y0, y1, z0, z0 + 2.1, MATS["wood"])


def build_floor_slab(floor_index, rooms, z0):
    xs = [r["x"] for r in rooms] + [r["x"] + r["w"] for r in rooms]
    ys = [r["y"] for r in rooms] + [r["y"] + r["d"] for r in rooms]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    box(f"floor_{floor_index}", x0, x1, y0, y1, z0 - 0.15, z0, MATS["floor"])
    box(f"ceiling_{floor_index}", x0, x1, y0, y1, z0 + 3.0 - 0.15, z0 + 3.0, MATS["ceiling"])


# ---------------------------------------------------------------- light and camera

def set_lights(extent):
    # sun for daylight and soft shadows
    bpy.ops.object.light_add(type="SUN", location=(extent, -extent, 10))
    sun = bpy.context.active_object
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(55), 0, math.radians(35))
    # soft fill from the window side
    # fill light just under the ceiling so it lights the rooms (a light above the slab lights nothing)
    bpy.ops.object.light_add(type="AREA", location=(extent / 2, extent / 2, 2.6))
    fill = bpy.context.active_object
    fill.data.energy = 900
    fill.data.size = max(extent, 4)
    fill.data.size_y = max(extent, 4)
    # sky colour as world light
    world = bpy.data.worlds.new("Sky")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.75, 0.82, 0.92, 1.0)
    bg.inputs["Strength"].default_value = 1.0
    bpy.context.scene.world = world


def walk_path(rooms, entry=None):
    """Simple walk: enter at the largest room's centre, visit each room centre once, come back."""
    centres = [(r["x"] + r["w"] / 2, r["y"] + r["d"] / 2, r["name"]) for r in rooms]
    if not centres:
        return [(0, 0)]
    start = entry or centres[0]
    order = [start]
    left = [c for c in centres if c is not start]
    while left:
        last = order[-1]
        nxt = min(left, key=lambda c: (c[0] - last[0]) ** 2 + (c[1] - last[1]) ** 2)
        order.append(nxt)
        left.remove(nxt)
    order.append(start)
    return [(p[0], p[1]) for p in order]


def set_camera(points, frames, eye_h=1.6):
    """Camera walks the path; it faces the direction of travel (no constraint needed)."""
    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    cam.data.lens = 24  # wide-ish interior lens
    cam.rotation_mode = "XYZ"
    bpy.context.scene.camera = cam

    seg = max(1, frames // max(1, len(points) - 1))
    for i in range(len(points) - 1):
        (ax, ay), (bx, by) = points[i], points[i + 1]
        heading = math.atan2(by - ay, bx - ax) - math.pi / 2  # camera looks along -Z; X=90 turns it to +Y
        for k in range(seg + 1):
            f = i * seg + k + 1
            t = k / seg
            cam.location = (ax + (bx - ax) * t, ay + (by - ay) * t, eye_h)
            cam.rotation_euler = (math.radians(90), 0, heading)
            cam.keyframe_insert("location", frame=f)
            cam.keyframe_insert("rotation_euler", frame=f)
    return cam


# ---------------------------------------------------------------- render

def set_render(out_dir, frames):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = QUALITY["samples"]
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = QUALITY["res"]
    scene.render.resolution_percentage = 100
    scene.frame_start = 1
    scene.frame_end = frames
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = os.path.join(out_dir, "frame_")
    os.makedirs(out_dir, exist_ok=True)


def main():
    house = load_house(OPTS["house"])
    floors_to_build = [int(x) for x in OPTS["floors"].split(",") if x.strip() != ""]
    all_floors = {f["floor"]: f for f in house["floors"]}
    t_ext = house.get("wallExternalM", 0.23)
    t_int = house.get("wallInternalM", 0.115)
    fh = house.get("floorHeightM", 3.0)

    for fi in floors_to_build:
        f = all_floors.get(fi)
        if f is None:
            continue
        z0 = fi * fh
        build_floor_slab(fi, f["rooms"], z0)
        build_walls(fi, f["rooms"], house.get("openings", []), z0, fh - 0.15, t_ext, t_int)

    ground = all_floors[floors_to_build[0]]["rooms"]
    xs = [r["x"] + r["w"] for r in ground]
    extent = max(xs) if xs else 10
    set_lights(extent)

    entry = None
    living = [r for r in ground if "living" in r["name"].lower() or r["type"] == "hall"]
    if living:
        r = living[0]
        entry = (r["x"] + r["w"] / 2, r["y"] + r["d"] / 2, r["name"])
    points = walk_path(ground, entry)

    frames = 1 if OPTS["still"] else int(OPTS["frames"] or QUALITY["frames"])
    set_camera(points, frames)
    set_render(OPTS["out"], frames)
    if OPTS["still"]:
        bpy.context.scene.render.filepath = os.path.join(OPTS["out"], "still.png")
        bpy.ops.render.render(write_still=True)
    else:
        bpy.ops.render.render(animation=True)
    print("NEEVV walk-through rendered to", OPTS["out"])


if __name__ == "__main__":
    main()
