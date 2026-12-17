"""Generate Zone 1 (Lido) of boo.

Run:  blender -b --python art/zone1.py
Writes public/assets/zone1_room1-1.glb ... zone1_room1-4.glb and zone1_shapes.glb.

Each room .glb holds:
  * merged visual meshes, one per material ("r11_tile", "r11_ceiling", ...)
  * dynamic props as separate nodes (noodles, rings, rafts, ropes, turnstile arms)
  * an empty "<room>_data" whose `gameplay` extra is a JSON string with colliders,
    ladders, platforms, ropes, triggers and markers in three.js coordinates.
Layout values below are Blender coordinates (X right, Y forward along the route, Z up).
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import lib  # noqa: E402
import props  # noqa: E402
from lib import add_box, material  # noqa: E402

DECK = 0.4      # top of decks and tile ledges
FLOOR = -2.0    # visible pool floor
WALL_LO = -9.0  # walls continue below the floor into the dark

random.seed(7)


def T(p):
    """Blender point -> three.js point."""
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


def TB(mn, mx):
    return {"min": [round(mn[0], 4), round(mn[2], 4), round(-mx[1], 4)],
            "max": [round(mx[0], 4), round(mx[2], 4), round(-mn[1], 4)]}


# ------------------------------------------------------------------ materials

def make_materials():
    M = {}
    a, n = lib.tile_texture("tile_white", seed=1)
    M["tile"] = material("tile", tex=a, normal=n, rough=0.22)
    a, n = lib.tile_texture("tile_wet", base="#B9C4BE", grout="#8E9A94", seed=2, vary=0.04)
    M["wet"] = material("tile_wet", tex=a, normal=n, rough=0.04)
    M["ceiling"] = material("tile_ceiling", tex=lib.bpy.data.images["tile_white"], normal=n, rough=0.4)
    a, n2 = lib.tile_texture("tile_floor", base="#E4ECE6", grout="#A9B8B2", seed=3, grime=0.12)
    M["floor"] = material("tile_floor", tex=a, normal=n2, rough=0.3)
    a, n3 = lib.tile_texture("tile_pink", base="#F2A7C3", grout="#D9C2CB", seed=4)
    M["pink"] = material("tile_pink", tex=a, normal=n3, rough=0.25)
    a, n4 = lib.tile_texture("tile_lavender", base="#B9A7E8", grout="#CFC8E3", seed=5)
    M["lav"] = material("tile_lavender", tex=a, normal=n4, rough=0.25)
    a, n5 = lib.tile_texture("tile_grime", base="#C9CFC6", grout="#8F9790", seed=6, grime=0.35, vary=0.06)
    M["grime"] = material("tile_grime", tex=a, normal=n5, rough=0.35)
    M["lane"] = material("lane_dark", color="#24414A", rough=0.4)
    M["sky"] = material("skylight", color="#FFF6E0", emit="#FFF3D6", emit_strength=4.0)
    M["glow"] = material("doorglow", color="#FFF8EA", emit="#FFF1D2", emit_strength=3.0)
    M["dark"] = material("void_dark", color="#0A0F10", rough=1.0)
    M["chrome"] = material("chrome", color="#D9DEE0", rough=0.15, metal=1.0)
    M["steel"] = material("steel", color="#9EA6A8", rough=0.35, metal=0.8)
    M["paint"] = material("paint_white", color="#F3F0E8", rough=0.5)
    M["cushion"] = material("vinyl_pink", color="#F2A7C3", rough=0.45)
    M["vpink"] = material("vinyl_pink", color="#F2A7C3", rough=0.45)
    M["vlav"] = material("vinyl_lavender", color="#B9A7E8", rough=0.45)
    M["vteal"] = material("vinyl_teal", color="#5FD3C0", rough=0.45)
    M["vwhite"] = material("vinyl_white", color="#F6F3EE", rough=0.45)
    M["towel"] = material("towel", color="#B9A7E8", rough=0.95)
    M["towel2"] = material("towel_stripe", color="#F2A7C3", rough=0.95)
    M["wood"] = material("bench_wood", color="#C9B79C", rough=0.7)
    M["signw"] = material("sign_white", color="#F7F5EF", rough=0.6)
    M["signlit"] = material("sign_lit", color="#FFFFFF", emit="#FFF8EE", emit_strength=2.5)
    M["ink"] = material("sign_ink", color="#1E2326", rough=0.8)
    M["inkred"] = material("sign_red", color="#C0394B", rough=0.7)
    M["chalk"] = material("chalkboard", color="#2E3B34", rough=0.9)
    M["spray"] = material("spray", color="#E8FBFF", rough=0.1, alpha=0.35)
    M["flume"] = material("flume", color="#F2A7C3", rough=0.3)
    M["glass"] = material("flume_glass", color="#BFEFF0", rough=0.05, alpha=0.18)
    M["shape"] = material("shape_dark", color="#05080A", rough=1.0)
    M["pale"] = material("shape_pale", color="#D8D2C4", rough=1.0)
    return M


# ------------------------------------------------------------------ room builder

class Room:
    NO_SHADOW = {"ceiling", "sky", "glow", "dark", "floor"}

    def __init__(self, rid, name, M, stare_limit=6.0):
        self.rid = rid
        self.key = "r" + rid.replace("-", "")
        self.name = name
        self.M = M
        self.coll = bpy.data.collections.new(self.key)
        bpy.context.scene.collection.children.link(self.coll)
        self.buckets = {}
        self.data = {"room": rid, "name": name, "stareLimit": stare_limit, "colliders": [], "ladders": [],
                     "platforms": [], "ropes": [], "triggers": [], "markers": {}, "lights": []}
        self.n = 0

    # visual + collider
    def bm(self, bucket):
        if bucket not in self.buckets:
            self.buckets[bucket] = bmesh.new()
        return self.buckets[bucket]

    def vbox(self, mn, mx, bucket="tile"):
        add_box(self.bm(bucket), mn, mx)

    def col(self, mn, mx, **kw):
        c = TB(mn, mx)
        c.update(kw)
        self.data["colliders"].append(c)

    def box(self, mn, mx, bucket="tile", **kw):
        self.vbox(mn, mx, bucket)
        if bucket == "wet":
            kw["wet"] = True
        self.col(mn, mx, **kw)

    def ledge(self, x0, x1, y0, y1, top=DECK, bucket="tile"):
        """Tile pillar from the pool floor up to `top`."""
        self.box((x0, y0, FLOOR - 0.3), (x1, y1, top), bucket)

    def trigger(self, mn, mx, event, **kw):
        t = TB(mn, mx)
        t["event"] = event
        t.update(kw)
        self.data["triggers"].append(t)

    def marker(self, name, p, **kw):
        d = {"pos": T(p)}
        d.update(kw)
        self.data["markers"][name] = d

    def inst(self, mesh, loc, rot_z=0.0, name=None, **kw):
        self.n += 1
        nm = name or f"{self.key}_{mesh.name}_{self.n}"
        return lib.mesh_object(nm, mesh, self.coll, loc=loc, rot_z=rot_z, props=kw)

    # architecture helpers
    def wall_y(self, x0, x1, y, t, zlo, zhi, openings=(), bucket="tile"):
        """Wall in the XZ plane between x0..x1 at y (thickness t toward +Y if t>0).
        openings: (xa, xb, za, zb)."""
        ya, yb = (y, y + t) if t > 0 else (y + t, y)
        xs = sorted([x0, x1] + [o[0] for o in openings] + [o[1] for o in openings])
        cur = x0
        for xa, xb, za, zb in sorted(openings):
            if xa > cur:
                self.box((cur, ya, zlo), (xa, yb, zhi), bucket)
            if za > zlo:
                self.box((xa, ya, zlo), (xb, yb, za), bucket)
            if zb < zhi:
                self.box((xa, ya, zb), (xb, yb, zhi), bucket)
            cur = xb
        if cur < x1:
            self.box((cur, ya, zlo), (x1, yb, zhi), bucket)

    def wall_x(self, x, t, y0, y1, zlo, zhi, openings=(), bucket="tile"):
        xa, xb = (x, x + t) if t > 0 else (x + t, x)
        cur = y0
        for ya, yb, za, zb in sorted(openings):
            if ya > cur:
                self.box((xa, cur, zlo), (xb, ya, zhi), bucket)
            if za > zlo:
                self.box((xa, ya, zlo), (xb, yb, za), bucket)
            if zb < zhi:
                self.box((xa, ya, zb), (xb, yb, zhi), bucket)
            cur = yb
        if cur < y1:
            self.box((xa, cur, zlo), (xb, y1, zhi), bucket)

    def ceiling(self, x0, x1, y0, y1, h, skylights=()):
        self.vbox((x0 - 0.5, y0 - 0.5, h), (x1 + 0.5, y1 + 0.5, h + 0.4), "ceiling")
        for (cx, cy, w, d) in skylights:
            self.vbox((cx - w / 2, cy - d / 2, h - 0.03), (cx + w / 2, cy + d / 2, h - 0.01), "sky")
            # deep frame around the skylight
            self.vbox((cx - w / 2 - 0.15, cy - d / 2 - 0.15, h - 0.35), (cx - w / 2, cy + d / 2 + 0.15, h), "ceiling")
            self.vbox((cx + w / 2, cy - d / 2 - 0.15, h - 0.35), (cx + w / 2 + 0.15, cy + d / 2 + 0.15, h), "ceiling")
            self.vbox((cx - w / 2, cy - d / 2 - 0.15, h - 0.35), (cx + w / 2, cy - d / 2, h), "ceiling")
            self.vbox((cx - w / 2, cy + d / 2, h - 0.35), (cx + w / 2, cy + d / 2 + 0.15, h), "ceiling")
            self.data["lights"].append(T((cx, cy, h - 0.05)))

    def pool_floor(self, x0, x1, y0, y1, keep=0.85, holes=(), lanes=(), broken=(), cell=2.0):
        """Floor panels at FLOOR with missing tiles. holes: forced-empty rects; broken: (rect, keep)."""
        nx = int(round((x1 - x0) / cell))
        ny = int(round((y1 - y0) / cell))
        for i in range(nx):
            for j in range(ny):
                cx0, cy0 = x0 + i * cell, y0 + j * cell
                cx, cy = cx0 + cell / 2, cy0 + cell / 2
                k = keep
                for (bx0, bx1, by0, by1), bk in broken:
                    if bx0 <= cx <= bx1 and by0 <= cy <= by1:
                        k = bk
                if any(hx0 <= cx <= hx1 and hy0 <= cy <= hy1 for hx0, hx1, hy0, hy1 in holes):
                    continue
                if random.random() > k:
                    # a missing panel: sometimes leave a few loose tiles at the rim
                    if random.random() < 0.5:
                        s = cell * random.uniform(0.2, 0.45)
                        ox = random.choice([0, cell - s])
                        self.vbox((cx0 + ox, cy0, FLOOR - 0.25), (cx0 + ox + s, cy0 + cell * random.uniform(0.3, 1), FLOOR), "floor")
                    continue
                self.vbox((cx0, cy0, FLOOR - 0.25), (cx0 + cell, cy0 + cell, FLOOR), "floor")
                for lx in lanes:
                    if cx0 <= lx < cx0 + cell:
                        self.vbox((lx - 0.15, cy0 + 0.1, FLOOR), (lx + 0.15, cy0 + cell - 0.1, FLOOR + 0.01), "lane")

    def shell(self, x0, x1, y0, y1, h, back_door=None, front_door=None, left=(), right=(), bucket="tile"):
        """Four walls + ceiling. Doors are widths centred on x=0, from DECK to DECK+3."""
        bo = [(-back_door / 2, back_door / 2, DECK, DECK + 3.0)] if back_door else []
        fo = [(-front_door / 2, front_door / 2, DECK, DECK + 3.0)] if front_door else []
        self.wall_y(x0 - 0.5, x1 + 0.5, y0, -0.5, WALL_LO, h, bo, bucket)
        self.wall_y(x0 - 0.5, x1 + 0.5, y1, 0.5, WALL_LO, h, fo, bucket)
        self.wall_x(x0, -0.5, y0, y1, WALL_LO, h, left, bucket)
        self.wall_x(x1, 0.5, y0, y1, WALL_LO, h, right, bucket)
        if back_door:
            # door reveal so the wall reads thick
            pass

    def corridor(self, y0, y1, w=3.0, h=3.0):
        self.box((-w / 2, y0, FLOOR), (w / 2, y1, DECK))
        self.box((-w / 2 - 0.5, y0, DECK), (-w / 2, y1, DECK + h))
        self.box((w / 2, y0, DECK), (w / 2 + 0.5, y1, DECK + h))
        self.vbox((-w / 2 - 0.5, y0, DECK + h), (w / 2 + 0.5, y1, DECK + h + 0.4), "ceiling")
        self.col((-w / 2 - 0.5, y0, DECK + h), (w / 2 + 0.5, y1, DECK + h + 0.4))
        # a single tube light
        self.vbox((-0.08, y0 + 0.6, DECK + h - 0.05), (0.08, y1 - 0.6, DECK + h), "sky")

    def glow_recess(self, x_wall, side, ya, yb, za, zb, depth=3.0):
        """Opening in a side wall that leads to a bright, unreachable room."""
        s = -1 if side == "left" else 1
        xb = x_wall + s * depth
        lo, hi = sorted([x_wall, xb])
        self.box((lo, ya - 0.4, WALL_LO), (hi, ya, zb + 0.5))
        self.box((lo, yb, WALL_LO), (hi, yb + 0.4, zb + 0.5))
        self.vbox((lo, ya - 0.4, zb), (hi, yb + 0.4, zb + 0.5), "ceiling")
        gx = xb if s > 0 else xb
        self.vbox((min(gx, gx + s * 0.1), ya, WALL_LO), (max(gx, gx + s * 0.1), yb, zb), "glow")
        self.col((min(gx, gx + s * 0.1), ya, WALL_LO), (max(gx, gx + s * 0.1), yb, zb))

    def sign(self, text, loc, face="-Y", size=0.35, plate_w=None, plate_h=None, plate="signw", ink="ink"):
        """Sign plate with text. face: direction the sign faces."""
        rot = {"-Y": 0.0, "+Y": math.pi, "+X": math.pi / 2, "-X": -math.pi / 2}[face]
        me = lib.text_mesh(f"txt_{self.key}_{self.n}", text, size=size)
        me.materials.append(self.M[ink])
        if plate:
            w = plate_w or (len(text) * size * 0.62 + 0.3)
            h = plate_h or size * 1.8
            pm = props.plate(f"plate_{self.key}_{self.n}", self.M[plate], w, h)
            self.inst(pm, loc, rot)
        off = Matrix.Rotation(rot, 4, "Z") @ Vector((0, -0.012, 0))
        self.inst(me, Vector(loc) + off, rot)

    def finalize(self):
        for name, bm in self.buckets.items():
            lib.world_uv(bm)
            mat = self.M[name]
            pr = {"noShadow": 1} if name in self.NO_SHADOW else {}
            if name == "wet":
                pr["wet"] = 1
            lib.bm_to_object(bm, f"{self.key}_{name}", mat, self.coll, props=pr)
        self.buckets = {}
        lib.empty(f"{self.key}_data", self.coll, (0, 0, 0), {"gameplay": json.dumps(self.data)})
        lib.export_collection(self.coll, f"zone1_room{self.rid}.glb")


# ------------------------------------------------------------------ shared prop meshes

def make_props(M):
    P = {}
    P["noodle_pink"] = props.noodle("noodle_pink", M["vpink"])
    P["noodle_lav"] = props.noodle("noodle_lav", M["vlav"])
    P["noodle_teal"] = props.noodle("noodle_teal", M["vteal"])
    P["ring"] = props.ring("ring", [M["vpink"], M["vwhite"]])
    P["ring_lav"] = props.ring("ring_lav", [M["vlav"], M["vwhite"]])
    P["raft"] = props.raft("raft", [M["vlav"], M["vwhite"]])
    P["pool_ladder"] = props.pool_ladder("pool_ladder", M["chrome"])
    P["ts_body"] = props.turnstile_body("turnstile_body", [M["steel"], M["ink"]])
    P["ts_arms"] = props.turnstile_arms("turnstile_arms", M["chrome"])
    P["bench"] = props.bench("bench", [M["wood"], M["steel"]])
    P["towel"] = props.towel("towel", [M["towel"], M["towel2"]])
    P["fountain"] = props.fountain("fountain", [M["tile"], M["pink"]])
    P["spray"] = props.spray("spray", M["spray"])
    return P


def rope(r, P, M, x, y0, y1, z=DECK - 0.075, route=False, rid=None):
    L = y1 - y0
    me = props.lane_rope(f"rope_{r.key}_{r.n}", L, [M["vpink"], M["vwhite"], M["steel"], M["vlav"]])
    ob = r.inst(me, (x, y0, z), 0.0, name=rid)
    r.data["ropes"].append({"node": ob.name, "start": T((x, y0, z + 0.075)), "end": T((x, y1, z + 0.075)),
                            "width": 0.15, "sag": 0.2, "route": route})


def floater(r, kind, mesh, loc, **params):
    ob = r.inst(mesh, loc, params.pop("rot", 0.0))
    d = {"type": kind, "node": ob.name, "pos": T(loc)}
    d.update(params)
    r.data["platforms"].append(d)
    return ob


# ------------------------------------------------------------------ rooms

def room_1_1(M, P):
    r = Room("1-1", "Turnstiles", M)
    # --- entry corridor with the checkpoint (dry) ---
    r.box((-2, 0, FLOOR), (2, 14, DECK))
    r.wall_y(-2.5, 2.5, 0, -0.5, FLOOR, DECK + 3.4)
    r.box((-2.5, 0, DECK), (-2, 14, DECK + 3.4))
    r.box((2, 0, DECK), (2.5, 14, DECK + 3.4))
    r.vbox((-2.5, -0.5, DECK + 3.4), (2.5, 14, DECK + 3.8), "ceiling")
    r.col((-2.5, -0.5, DECK + 3.4), (2.5, 14, DECK + 3.8))
    for y in (2.0, 7.0, 12.0):
        r.vbox((-0.6, y - 0.6, DECK + 3.37), (0.6, y + 0.6, DECK + 3.4), "sky")
        r.data["lights"].append(T((0, y, DECK + 3.3)))
    # checkpoint station: bench, towel, lit sign, chalkboard
    r.inst(P["bench"], (-1.7, 2.6, DECK), 0.0)
    r.box((-1.92, 1.8, DECK), (-1.48, 3.4, DECK + 0.48), bucket=None) if False else r.col((-1.92, 1.8, DECK), (-1.48, 3.4, DECK + 0.48))
    r.inst(P["towel"], (-1.7, 2.3, DECK + 0.48), 0.0)
    beach = props.plate("beach_towel", M["towel"], 0.9, 1.6, depth=0.012)
    t = r.inst(beach, (0, 3.6, DECK + 0.006), 0.0)
    t.rotation_euler = (math.pi / 2, 0, 0)
    r.sign("LIFEGUARD ON DUTY", (-1.99, 2.6, DECK + 2.2), face="+X", size=0.16, plate="signlit", plate_w=1.9, plate_h=0.36)
    board = props.plate("chalk_frame", M["wood"], 1.3, 0.95, depth=0.04)
    r.inst(board, (1.98, 3.4, DECK + 1.75), math.pi / 2)
    face = props.chalk_face("chalk_face", M["chalk"], 1.2, 0.85)
    r.inst(face, (1.955, 3.4, DECK + 1.75), math.pi / 2, name="chalkboard_face")
    r.marker("spawn_cp1", (0, 3.6, DECK), yaw=0.0)
    r.trigger((-0.6, 2.8, DECK), (0.6, 4.4, DECK + 2), "checkpoint", zone=1)
    r.sign("NO RUNNING", (1.99, 8.0, DECK + 2.1), face="-X", size=0.2, ink="inkred")
    r.sign("ZONE 1  LIDO", (0, 13.95, DECK + 3.1), face="-Y", size=0.18, plate=None)
    # turnstiles
    for x in (-0.95, 0.95):
        r.inst(P["ts_body"], (x, 9.0, DECK))
        r.col((x - 0.15, 8.48, DECK), (x + 0.15, 9.52, DECK + 1.0))
        arms = r.inst(P["ts_arms"], (x - 0.16, 9.0, DECK + 0.92), math.pi)
        arms["turnstile"] = 1
        r.data["platforms"].append({"type": "turnstile", "node": arms.name, "pos": T((x - 0.45, 9.0, DECK))})

    # --- hall ---
    x0, x1, y0, y1, H = -8.0, 8.0, 14.0, 60.0, 7.0
    arches = [20.0, 26.0, 32.0, 38.0, 44.0, 50.0]
    r.wall_y(x0 - 0.5, -2.5, y0, -0.5, WALL_LO, H)
    r.wall_y(2.5, x1 + 0.5, y0, -0.5, WALL_LO, H)
    r.box((-2.5, y0 - 0.5, DECK + 3.4), (2.5, y0, H))
    r.wall_y(x0 - 0.5, x1 + 0.5, y1, 0.5, WALL_LO, H, [(-1.5, 1.5, DECK, DECK + 3.0)])
    r.wall_x(x0, -0.5, y0, y1, WALL_LO, H, [(23.0, 26.0, WALL_LO, 3.6), (41.0, 44.0, WALL_LO, 3.6)])
    r.glow_recess(x0 - 0.5, "left", 23.0, 26.0, WALL_LO, 3.6)
    r.glow_recess(x0 - 0.5, "left", 41.0, 44.0, WALL_LO, 3.6)
    # arch wall on the right, cut with booleans
    me_bm = bmesh.new()
    add_box(me_bm, (x1, y0, WALL_LO), (x1 + 0.5, y1, H))
    wall = lib.bm_to_object(me_bm, "archwall_tmp", None, r.coll)
    cutters = []
    for yc in arches:
        cb = bmesh.new()
        add_box(cb, (x1 - 0.2, yc - 1.4, FLOOR - 0.4), (x1 + 0.7, yc + 1.4, 2.6))
        cutters.append(lib.bm_to_object(cb, "cut_b", None, r.coll))
        cy = bmesh.new()
        bmesh.ops.create_cone(cy, cap_ends=True, segments=24, radius1=1.4, radius2=1.4, depth=0.9,
                              matrix=Matrix.Translation((x1 + 0.25, yc, 2.6)) @ Matrix.Rotation(math.pi / 2, 4, "Y"))
        cutters.append(lib.bm_to_object(cy, "cut_c", None, r.coll))
    lib.boolean_diff(wall, cutters)
    r.bm("tile").from_mesh(wall.data)
    me = wall.data
    bpy.data.objects.remove(wall)
    bpy.data.meshes.remove(me)
    prev = y0
    for yc in arches:
        r.col((x1, prev, WALL_LO), (x1 + 0.5, yc - 1.4, H))
        r.col((x1, yc - 1.4, 2.6), (x1 + 0.5, yc + 1.4, H))
        r.col((x1, yc - 1.4, WALL_LO), (x1 + 0.5, yc + 1.4, FLOOR - 0.4))
        prev = yc + 1.4
    r.col((x1, prev, WALL_LO), (x1 + 0.5, y1, H))
    # side gallery behind the arches (dim, unreachable)
    gx1 = 15.0
    r.vbox((x1 + 0.5, y0 + 2, WALL_LO), (gx1, y0 + 2.5, H), "grime")
    r.vbox((x1 + 0.5, y1 - 2.5, WALL_LO), (gx1, y1 - 2, H), "grime")
    r.vbox((gx1, y0 + 2, WALL_LO), (gx1 + 0.5, y1 - 2, H), "grime")
    r.vbox((x1 + 0.5, y0 + 2, 4.6), (gx1, y1 - 2, 5.0), "grime")
    r.pool_floor(x1 + 0.5, gx1 - 0.5, y0 + 2.5, y1 - 2.5, keep=0.7, cell=1.6)
    r.col((x1 + 0.5, y0 + 2, WALL_LO), (gx1 + 0.5, y1 - 2, H))  # never reachable; blocks stare rays
    r.ceiling(x0, x1, y0, y1, H, [(0, y, 2.2, 2.2) for y in (19, 26, 33, 40, 47, 54)])
    for yc in (24.0, 36.0, 48.0):
        r.box((-5.5, yc - 0.5, WALL_LO), (-4.5, yc + 0.5, H))
    r.pool_floor(x0, x1, 17.0, 56.0, keep=0.82, holes=[(-3.0, 3.0, 37.0, 45.0)], broken=[((-8, 8, 46, 56), 0.6)])
    # open drain rim
    for (a, b, c, d) in [(-3.2, 3.2, 36.8, 37.0), (-3.2, 3.2, 45.0, 45.2), (-3.2, -3.0, 37.0, 45.0), (3.0, 3.2, 37.0, 45.0)]:
        r.vbox((a, c, FLOOR - 0.4), (b, d, FLOOR + 0.05), "lane")
    # decks
    r.box((x0, y0, FLOOR), (x1, 17.0, DECK))
    r.box((x0, 56.3, FLOOR), (x1, y1, DECK))
    # pink accent band along deck edges
    r.vbox((x0, 16.95, DECK - 0.25), (x1, 17.02, DECK - 0.05), "pink")
    r.vbox((x0, 56.23, DECK - 0.25), (x1, 56.3, DECK - 0.05), "pink")
    # steps into the water (decor, but honest)
    for k, top in enumerate((0.1, -0.3, -0.7)):
        r.box((-7.5, 17.0 + k * 0.45, FLOOR), (-4.5, 17.45 + k * 0.45, top))
    r.inst(P["pool_ladder"], (5.5, 16.9, DECK), math.pi)
    r.inst(P["pool_ladder"], (-5.5, 56.4, DECK), 0.0)
    # route: tile ledges over 1-2 m gaps
    route = [
        (-1.0, 1.0, 18.5, 20.5, "tile"),
        (-1.5, 0.5, 22.0, 23.5, "tile"),
        (-1.0, 1.0, 25.3, 27.0, "tile"),
        (-1.0, 1.0, 28.7, 31.2, "wet"),
        (0.5, 2.0, 32.5, 33.5, "tile"),
        (1.5, 3.0, 35.3, 37.6, "tile"),
        (0.0, 1.5, 39.4, 40.6, "tile"),
        (-1.5, 0.0, 42.3, 44.3, "tile"),
        (-2.0, 0.0, 46.1, 48.4, "wet"),
        (-1.0, 0.6, 50.1, 51.1, "tile"),
        (-1.0, 1.0, 52.9, 54.5, "tile"),
    ]
    for (a, b, c, d, bucket) in route:
        r.ledge(a, b, c, d, bucket=bucket)
    # decorative ledges off the route
    for (a, b, c, d) in [(4.0, 6.0, 21.0, 22.0), (-6.5, -4.0, 30.0, 31.0), (5.0, 6.5, 44.0, 47.0)]:
        r.ledge(a, b, c, d)
    # signs and markers
    r.sign("1.2 M", (x0 + 0.01, 18.5, 1.4), face="+X", size=0.3, plate=None)
    r.sign("2 M", (x0 + 0.01, 34.0, 1.4), face="+X", size=0.3, plate=None)
    r.sign("40 M", (x0 + 0.01, 52.0, 1.4), face="+X", size=0.3, plate=None)
    r.sign("ROOM 1", (0, y1 - 0.01, DECK + 3.4), face="-Y", size=0.22)
    r.sign("NO DIVING", (-4.5, y0 + 0.01, 2.4), face="+Y", size=0.2, ink="inkred")
    # shadow under the open drain
    r.trigger((-3, 34.8, 0), (4, 36.0, 4), "shape_pass", once=True,
              start=T((-260, 41, -24)), end=T((260, 41, -24)), duration=14.0, scale=1.0)
    r.trigger((-8, 14.2, 0), (8, 15.0, 4), "room", label="1-1")
    r.finalize()


def room_1_2(M, P):
    r = Room("1-2", "Lap Pool", M)
    r.corridor(60.0, 64.0)
    x0, x1, y0, y1, H = -9.0, 9.0, 64.0, 140.0, 8.0
    r.shell(x0, x1, y0, y1, H, back_door=3.0, front_door=3.0,
            left=[(84.0, 87.0, WALL_LO, 3.6), (112.0, 115.0, WALL_LO, 3.6)])
    r.glow_recess(x0 - 0.5, "left", 84.0, 87.0, WALL_LO, 3.6)
    r.glow_recess(x0 - 0.5, "left", 112.0, 115.0, WALL_LO, 3.6, depth=6.0)
    r.ceiling(x0, x1, y0, y1, H, [(-4.5, y, 2.2, 3.0) for y in range(70, 136, 9)] + [(4.5, y, 2.2, 3.0) for y in range(74, 136, 9)])
    r.box((x0, y0, FLOOR), (x1, 67.0, DECK))
    r.box((x0, 135.0, FLOOR), (x1, y1, DECK))
    r.vbox((x0, 66.95, DECK - 0.25), (x1, 67.02, DECK - 0.05), "lav")
    r.vbox((x0, 134.93, DECK - 0.25), (x1, 135.0, DECK - 0.05), "lav")
    lanes = [-7.0, -5.0, -3.0, -1.0, 1.0, 3.0, 5.0, 7.0]
    r.pool_floor(x0, x1, 67.0, 135.0, keep=0.9, lanes=lanes, broken=[((-6, 6, 82, 128), 0.22)])
    # islands
    islands = [(-0.6, 0.6, 79.0, 80.2), (-0.6, 0.6, 92.0, 93.2), (1.4, 2.6, 94.5, 95.7),
               (1.4, 2.6, 108.0, 109.2), (1.4, 2.6, 121.0, 122.2), (-0.6, 0.6, 123.5, 124.7)]
    for (a, b, c, d) in islands:
        r.ledge(a, b, c, d, bucket="lav")
    # route ropes
    for (x, a, b) in [(0, 67.0, 79.0), (0, 80.2, 92.0), (2, 95.7, 108.0), (2, 109.2, 121.0), (0, 124.7, 135.0)]:
        rope(r, P, M, x, a, b, route=True)
    # full-length lane ropes on the other lanes (walkable too)
    for x in (-6.0, -4.0, -2.0, 4.0, 6.0):
        rope(r, P, M, x, 67.0, 135.0)
    for x in (-8.0, 8.0):
        r.inst(P["pool_ladder"], (x * 0.7, 66.9, DECK), math.pi)
    r.sign("2 M", (0, 66.99, 0.2), face="-Y", size=0.14, plate=None)
    r.sign("4 M", (x0 + 0.01, 80.0, 1.4), face="+X", size=0.3, plate=None)
    r.sign("40 M", (x1 - 0.01, 100.0, 1.4), face="-X", size=0.3, plate=None)
    r.sign("400 M", (x0 + 0.01, 126.0, 1.4), face="+X", size=0.3, plate=None)
    r.sign("ROOM 3", (0, y0 + 0.01, DECK + 3.4), face="+Y", size=0.22)
    r.sign("LANE SWIMMING ONLY", (x1 - 0.01, 70.0, 2.6), face="-X", size=0.18)
    r.sign("ROOM 3", (0, y1 - 0.01, DECK + 3.4), face="-Y", size=0.22)
    # events
    r.trigger((-1, 78.6, 0), (1, 80.4, 4), "shape_pass", once=True,
              start=T((0, -120, -34)), end=T((0, 330, -34)), duration=30.0, scale=1.15)
    r.trigger((1.6, 110.5, 0), (2.4, 111.5, 4), "wake", once=True, duration=5.0, strength=0.55,
              start=T((-260, 116, -16)), end=T((260, 116, -16)), passDuration=9.0)
    r.trigger((-2, 64.2, 0), (2, 65.0, 4), "room", label="1-2")
    r.finalize()


def room_1_3(M, P):
    r = Room("1-3", "Kiddie Fountains", M)
    r.corridor(140.0, 144.0)
    x0, x1, y0, y1, H = -10.0, 10.0, 144.0, 192.0, 9.0
    r.shell(x0, x1, y0, y1, H, back_door=3.0, front_door=3.0,
            right=[(160.0, 164.0, WALL_LO, 4.0)])
    r.glow_recess(x1 + 0.5, "right", 160.0, 164.0, WALL_LO, 4.0, depth=5.0)
    r.ceiling(x0, x1, y0, y1, H, [(x, y, 2.6, 2.6) for x in (-5, 5) for y in (150, 160, 170, 180)] + [(0, 165, 3.0, 3.0)])
    r.box((x0, y0, FLOOR), (x1, 148.0, DECK))
    r.box((x0, 186.2, FLOOR), (x1, y1, DECK))
    r.vbox((x0, 147.95, DECK - 0.25), (x1, 148.02, DECK - 0.05), "pink")
    r.vbox((x0, 186.13, DECK - 0.25), (x1, 186.2, DECK - 0.05), "pink")
    r.pool_floor(x0, x1, 148.0, 186.0, keep=0.6, broken=[((-4, 4, 154, 168), 0.25)])
    # stairs up to the high platform
    rise = (2.4 - DECK) / 7
    for k in range(7):
        r.box((-1.0, 148.0 + k * 0.5, FLOOR), (1.0, 148.5 + k * 0.5, DECK + rise * (k + 1)), "lav" if k % 2 else "tile")
    r.box((-1.5, 151.5, FLOOR), (1.5, 153.5, 2.4))
    for x in (-1.5, 1.5):
        rr = props.railing(f"rail_{x}", M["chrome"], 5.5, 1.0)
        r.inst(rr, (x, 148.0, 0.0), 0.0)
        r.col((x - 0.04 if x < 0 else x, 148.0, DECK), (x if x < 0 else x + 0.04, 153.5, 3.4))
    # the drifting raft below eye level
    floater(r, "raft", P["raft"], (0.0, 157.0, 0.04), half=[1.0, 0.11, 1.0], top=0.15,
            drift=[2.0, 0.0, 0.0], period=10.0, sinkAfter=3.0, back=5.0)
    # noodles and rings
    floater(r, "noodle", P["noodle_pink"], (0.0, 160.55, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    floater(r, "noodle", P["noodle_lav"], (0.0, 163.65, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    floater(r, "ring", P["ring"], (0.3, 166.3, 0.0), half=[0.72, 0.17, 0.72], top=0.17, sinkAfter=3.0, back=5.0)
    floater(r, "ring", P["ring_lav"], (-0.3, 168.9, 0.0), half=[0.72, 0.17, 0.72], top=0.17, sinkAfter=3.0, back=5.0)
    r.ledge(-1.0, 1.0, 170.6, 172.6, bucket="pink")
    floater(r, "noodle", P["noodle_teal"], (0.6, 175.05, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    floater(r, "noodle", P["noodle_pink"], (0.0, 178.15, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    floater(r, "ring", P["ring"], (0.0, 180.6, 0.0), half=[0.72, 0.17, 0.72], top=0.17, sinkAfter=3.0, back=5.0)
    floater(r, "noodle", P["noodle_lav"], (-0.4, 183.65, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    # decoration that still behaves like the real thing
    floater(r, "ring", P["ring_lav"], (-5.0, 165.0, 0.0), half=[0.72, 0.17, 0.72], top=0.17, sinkAfter=3.0, back=5.0)
    floater(r, "ring", P["ring"], (5.5, 176.0, 0.0), half=[0.72, 0.17, 0.72], top=0.17, sinkAfter=3.0, back=5.0)
    floater(r, "noodle", P["noodle_teal"], (-6.5, 181.0, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    floater(r, "noodle", P["noodle_pink"], (6.0, 158.0, 0.03), half=[0.06, 0.06, 0.75], top=0.09, sinkAfter=1.5, back=4.0)
    for (fx, fy) in [(-6.0, 152.0), (6.5, 166.0), (-5.5, 175.0), (5.0, 183.0)]:
        r.inst(P["fountain"], (fx, fy, 0.0))
        r.col((fx - 0.25, fy - 0.25, FLOOR), (fx + 0.25, fy + 0.25, 2.2))
        r.col((fx - 1.2, fy - 1.2, 2.2), (fx + 1.2, fy + 1.2, 2.7))
    for (sx, sy) in [(-3.0, 158.0), (3.5, 170.0), (-2.5, 184.0), (7.0, 150.0)]:
        r.inst(P["spray"], (sx, sy, -0.05))
    r.sign("KIDDIE AREA", (0, y0 + 0.01, DECK + 3.5), face="+Y", size=0.22, ink="inkred")
    r.sign("0.3 M", (x0 + 0.01, 150.0, 1.3), face="+X", size=0.3, plate=None)
    r.sign("40 M", (x1 - 0.01, 172.0, 1.3), face="-X", size=0.3, plate=None)
    r.sign("ROOM 7", (0, y1 - 0.01, DECK + 3.4), face="-Y", size=0.22)
    r.trigger((-2, 144.2, 0), (2, 145.0, 4), "room", label="1-3")
    r.finalize()


FLUME = [(0, 217.4, 10.35), (0, 220, 9.9), (1.5, 223, 9.1), (4.5, 225, 8.2), (6.5, 228.5, 7.1),
         (5.0, 232.5, 6.0), (1.0, 234.2, 5.0), (-3.5, 232.5, 4.0), (-6.2, 229.0, 3.1), (-4.5, 225.2, 2.3),
         (-0.5, 224.0, 1.7), (3.5, 226.5, 1.25), (5.2, 231.0, 0.95), (3.4, 235.5, 0.45), (0.6, 237.6, -0.9),
         (0.0, 238.4, -3.2), (0.0, 239.2, -7.0), (0.0, 241.5, -13.5), (0.0, 248.0, -21.0), (0.0, 262.0, -29.0),
         (0.0, 285.0, -35.0), (0.0, 315.0, -39.0), (0.0, 350.0, -41.0)]
WINDOW_FROM = 16  # FLUME index where the tube turns to glass


def room_1_4(M, P):
    r = Room("1-4", "Slide Tower", M)
    r.corridor(192.0, 196.0)
    x0, x1, y0, y1, H = -10.0, 10.0, 196.0, 240.0, 16.0
    r.shell(x0, x1, y0, y1, H, back_door=3.0, front_door=None,
            left=[(220.0, 226.0, WALL_LO, 6.0)])
    r.glow_recess(x0 - 0.5, "left", 220.0, 226.0, WALL_LO, 6.0, depth=8.0)
    r.ceiling(x0, x1, y0, y1, H, [(x, y, 3.0, 3.0) for x in (-5, 5) for y in (202, 212, 222, 232)])
    r.box((x0, y0, FLOOR), (x1, 199.0, DECK))
    r.vbox((x0, 198.95, DECK - 0.25), (x1, 199.02, DECK - 0.05), "lav")
    r.pool_floor(x0, x1, 199.0, 240.0, keep=0.75, holes=[(-2.5, 2.5, 235.0, 240.0)], broken=[((-10, 10, 226, 236), 0.45)])
    # island with the first chair
    r.ledge(-1.5, 1.5, 200.6, 203.8)
    chairs = [(203.1, 3.0, 0.4), (205.3, 3.5, None), (207.5, 4.0, None)]
    for i, (cy, seat, base) in enumerate(chairs):
        b = base if base is not None else DECK
        if base is None:
            r.ledge(-0.35, 0.35, cy - 0.35, cy + 0.35)
        cm = props.lifeguard_chair(f"chair_{i}", [M["paint"], M["cushion"]], seat - b)
        r.inst(cm, (0, cy, b))
        r.col((-0.5, cy - 0.5, seat - 0.12), (0.5, cy + 0.5, seat))
        r.col((-0.5, cy - 0.5, seat), (-0.42, cy + 0.5, seat + 0.8))
    # ladder up chair 1
    lm = props.ladder("chair_ladder", M["chrome"], 3.0 - DECK)
    r.inst(lm, (0, 202.55, DECK))
    r.data["ladders"].append(dict(TB((-0.4, 201.95, DECK), (0.4, 202.62, 3.05)), top=3.0))
    # tower balcony and tower
    r.box((-2.0, 209.8, 3.6), (2.0, 213.0, 4.0))
    for x in (-1.8, 1.8):
        r.box((x - 0.15, 209.95, FLOOR), (x + 0.15, 210.25, 3.6))
    r.box((-2.0, 213.0, FLOOR), (2.0, 217.0, 10.0))
    r.vbox((-2.02, 212.98, 4.0), (2.02, 213.0, 10.0), "pink")
    for x in (-2.0, 2.0):
        rl = props.railing(f"rail_t{x}", M["chrome"], 3.2, 1.0)
        r.inst(rl, (x, 209.8, 4.0))
        r.col((x - 0.04 if x < 0 else x, 209.8, 4.0), (x if x < 0 else x + 0.04, 213.0, 5.0))
        rl2 = props.railing(f"rail_tt{x}", M["chrome"], 4.0, 1.0)
        r.inst(rl2, (x, 213.0, 10.0))
        r.col((x - 0.04 if x < 0 else x, 213.0, 10.0), (x if x < 0 else x + 0.04, 217.0, 11.0))
    tl = props.ladder("tower_ladder", M["chrome"], 6.0)
    r.inst(tl, (0, 212.95, 4.0))
    r.data["ladders"].append(dict(TB((-0.4, 212.35, 4.0), (0.4, 213.02, 10.05)), top=10.0))
    # flume
    tube = props.flume_tube("flume_tube", M["flume"], FLUME[:WINDOW_FROM + 1], radius=0.85)
    r.inst(tube, (0, 0, 0), name="flume_tube")
    glass = props.flume_tube("flume_glass", M["glass"], FLUME[WINDOW_FROM:], radius=0.85, bevel_res=4)
    r.inst(glass, (0, 0, 0), name="flume_glass")
    # supports under the flume
    for p in FLUME[1:13:2]:
        r.box((p[0] - 0.12, p[1] - 0.12, FLOOR), (p[0] + 0.12, p[1] + 0.12, p[2] - 0.8), "paint")
    r.trigger((-0.9, 216.2, 10.0), (0.9, 217.3, 12.0), "flume")
    r.data["flume"] = {"points": [T(p) for p in FLUME], "windowFrom": WINDOW_FROM, "radius": 0.85}
    r.sign("ROOM 12", (0, y0 + 0.01, DECK + 3.4), face="+Y", size=0.22)
    r.sign("ONE RIDER AT A TIME", (0, 216.99, 11.6), face="-Y", size=0.16)
    r.sign("4,000 M", (x1 - 0.01, 236.0, 1.4), face="-X", size=0.34, plate=None)
    r.sign("WAIT FOR LIFEGUARD", (-2.01, 211.4, 5.6), face="-X", size=0.14)
    r.trigger((-2, 196.2, 0), (2, 197.0, 4), "room", label="1-4")
    r.trigger((-0.6, 199.2, -1), (0.6, 199.6, 3), "shape_pass", once=True,
              start=T((300, 228, -40)), end=T((-300, 228, -40)), duration=22.0, scale=1.3)
    r.finalize()


def shapes(M):
    coll = bpy.data.collections.new("shapes")
    bpy.context.scene.collection.children.link(coll)
    lib.mesh_object("shape_long", props.long_shape("shape_long", M["shape"]), coll, props={"shape": "long"})
    lib.mesh_object("shape_pale", props.pale_mass("shape_pale", M["pale"]), coll, props={"shape": "pale"})
    lib.export_collection(coll, "zone1_shapes.glb")


def main():
    lib.reset()
    M = make_materials()
    P = make_props(M)
    room_1_1(M, P)
    room_1_2(M, P)
    room_1_3(M, P)
    room_1_4(M, P)
    shapes(M)


main()
