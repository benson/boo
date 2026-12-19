"""Blender -b --factory-startup -P art/kit/corners.py
The right return of each cover occupies x <= 0, y = 0..0.16.
The bather's soles, rather than the head, define the floor plane.
"""
import sys
from math import sin, cos, pi, exp
from pathlib import Path
import bpy
sys.path.insert(0, str(Path(__file__).resolve().parent))
import studio as st
from studio import box, ball, rod, tube, loft, assemble

bpy.ops.wm.read_factory_settings(use_empty=True)
st.palette.update({
    "wax": ("989787", .36), "milk": ("d6dfcb", .21), "rubberLip": ("929e93", .29),
    "recess": ("354143", .62), "porcelain": ("b6c6b8", .32), "patina": ("425e60", .37, .48),
    "palm": ("c9bba7", .33), "nails": ("e0dac7", .23), "slate": ("344647", .42),
})
for name, (color, r, *rest) in st.palette.items():
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = [((v/255+.055)/1.055)**2.4 for v in bytes.fromhex(color)] + [1]
    bs.inputs["Roughness"].default_value = r
    bs.inputs["Metallic"].default_value = rest[0] if rest else 0
    st.materials[name] = m

def finish(name, organic=False):
    obj, _ = assemble(name, (0,0,0))
    if organic:
        mod = obj.modifiers.new("Tendon and cap smoothing", "SUBSURF")
        mod.levels = 1
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return obj

def circle(n=24):
    return [i*2*pi/n for i in range(n)]

# The extended sternum, dropped shoulder and pronounced sternomastoid
# lead into a narrow jaw. Leave the orbits empty and deeply recessed.
def form(rows, mat):
    loft([[(x+rx*cos(t), y+ry*sin(t), z) for t in circle()] for z,x,y,rx,ry in rows], mat)

for i in (-1,1):
    x = -.42+.094*i
    tube([(x,.43,.039),(x,.43,.095),(x,.43,.29),(x,.40,.42),(x,.38,.49),
          (x,.38,.52),(x,.42,.67),(x,.43,.83),(x,.43,.91)],
         [.032,.029,.047,.033,.043,.041,.065,.073,.057],"wax")
    ball(x,.372,.036,.041,.112,.036,"wax")
    for j in range(5):
        ball(x+i*(j-2)*.014,.275+j*.005,.016,.009,.031-j*.002,.015,"wax",10)
form([(.79,-.42,.425,.115,.067),(.83,-.42,.42,.148,.09),
      (.945,-.42,.42,.136,.091),(1,-.414,.42,.113,.077)],"slate")
form([(.94,-.42,.42,.108,.078),(1.06,-.408,.43,.091,.069),
      (1.18,-.38,.422,.116,.089),(1.31,-.344,.409,.145,.098),
      (1.386,-.316,.409,.176,.086),(1.421,-.321,.409,.195,.074),
      (1.47,-.318,.404,.133,.068),(1.5,-.3,.4,.05,.045)],"wax")
for i in (-1,1):
    tube([(-.32,.321,1.417),(-.32+i*.071,.332,1.443),(-.32+i*.161,.371,1.426)],
         [.007,.013,.009],"wax")
tube([(-.49,.403,1.44),(-.535,.429,1.355),(-.584,.437,1.163),
      (-.568,.403,1.102),(-.56,.362,.982),(-.563,.34,.805)],
     [.066,.059,.035,.042,.039,.023],"wax")
tube([(-.18,.4,1.413),(-.142,.4,1.405),(-.118,.422,1.337),
      (-.113,.444,1.197),(-.108,.436,1.14),(-.107,.399,1.108)],
     [.071,.069,.055,.041,.046,.032],"wax")
tube([(-.106,.419,1.13),(-.078,.383,1.16),(-.05,.339,1.21),
      (-.01,.273,1.255),(.024,.204,1.277)], [.041,.045,.05,.033,.028],"palm")
form([(1.41,-.293,.408,.136,.067),(1.47,-.196,.402,.103,.063),
      (1.52,-.10,.395,.08,.058),(1.56,-.055,.39,.065,.061),
      (1.60,-.042,.381,.066,.072),(1.68,-.042,.36,.071,.064)],"wax")
tube([(-.31,.35,1.446),(-.145,.34,1.5),(-.061,.337,1.56),(-.022,.313,1.643)],
     [.011,.009,.012,.015],"wax")
for i in range(4):
    a = .008*i
    tube([(-.119+a,.343,1.519+a),(-.091+a,.335,1.528+a),(-.061+a,.339,1.54+a)],.003,"rubberLip",8)
# Tilt the crown towards the exposed side. Model the brow, temples,
# nasal bridge and jaw in the loft itself.
rows = []
for z,w,d in [(-.144,.032,.042),(-.132,.059,.067),(-.09,.082,.093),
              (-.049,.092,.105),(-.023,.097,.111),(.005,.096,.105),
              (.023,.098,.108),(.047,.107,.119),(.086,.098,.105)]:
    ring=[]
    for t in circle(40):
        u=w*cos(t)
        front=max(0,-sin(t))
        nose=.024*exp(-(u/.021)**2-((z+.044)/.052)**2)
        eye=.021*exp(-((abs(u)-.042)/.023)**2-((z-.008)/.027)**2)
        ring.append((-.014+u+.29*z,.34+d*sin(t)+(eye-nose)*front,1.704+z-.29*u))
    rows.append(ring)
loft(rows,"recess")
for i in (-1,1):
    ball(-.014+i*.092,.355,1.675-.024*i,.016,.023,.039,"rubberLip")
for mat, profile in [("rubberLip",[(.018,.109),(.023,.116),(.031,.117),(.034,.113)]),
                     ("milk",[(.029,.113),(.036,.119),(.045,.115),(.055,.118),
                               (.087,.109),(.116,.095),(.148,.064),(.161,.032),(.165,.003)])]:
    rows=[]
    for z,r in profile:
        ring=[]
        for t in circle(48):
            u=(r+.0023*sin(t*11+z*31)+.0016*sin(6*t))*cos(t)
            ring.append((-.014+u+.29*z,.348+1.12*r*sin(t),1.704+z-.29*u-.026*(1+sin(t))))
        rows.append(ring)
    loft(rows,mat)
tube([(-.01,.22,1.745),(.000,.237,1.808),(.026,.29,1.856),
      (.034,.354,1.847),(.023,.443,1.811),(-.005,.477,1.696)],.0025,"rubberLip",8)
body=finish("Gaunt", True)

# Curl around the front arris with a different reach at each joint.
ball(.033,.14,1.29,.031,.083,.066,"palm")
for j,length in enumerate([.074,.095,.087,.066]):
    z=1.342-j*.031
    tube([(.032,.13,z),(.034,.084,z+.003),(.027,.047,z+.005),
          (.025,.012,z+.006),(.021,-.02,z+.005),(-.011,-.039,z+.003),
          (-length*.56,-.034,z),(-length,-.033,z-.006),(-length-.005,-.032,z-.007)],
         [.015,.014,.014,.012,.015,.014,.011,.011,.006],"palm",12)
    ball(-length+.007,-.043,z-.006,.01,.003,.007,"nails",10)
    tube([(.057,.16,1.3),(.064,.12,z),(.049,.075,z)],.003,"palm",8)
finish("Crook",True)

# Matched depth and return on each stile lets the same hand use all four.
for name in ("Locker","Cutout","Jamb","Pier"):
    box(-.39,.08,1.015,.78,.16,2.03,"patina" if name!="Pier" else "slate",.008)
    if name=="Locker":
        for x in (-.582,-.198):
            box(x,-.009,1.032,.365,.022,1.91,"porcelain",.006)
            for h in (.19,1.78):
                for i in range(6):
                    box(x,-.022,h+i*.022,.201,.008,.008,"slate",.003)
                    box(x,-.026,h+i*.022+.005,.208,.009,.005,"steel",.002)
            box(x-.109,-.027,1.076,.062,.016,.155,"patina")
            rod((x-.11,-.054,1.033),(x-.11,-.054,1.114),.011)
            for z in (.26,1.05,1.83):
                rod((x+.174,-.019,z),(x+.174,-.019,z+.113),.009)
    elif name=="Cutout":
        box(-.4,-.014,1.25,.61,.044,1.15,"slate")
        for x in (-.54,-.29):
            for z in (1.22,1.49):
                box(x,-.043,z,.225,.031,.195,"steel")
                box(x,-.064,z,.183,.02,.132,"chalk")
                for i in range(7):
                    box(x-.072+.024*i,-.077,z+.037,.004,.008,.017,"coal")
                rod((x,-.083,z-.055),(x+.041,-.083,z+.032),.004,"rubber")
            for z in (.82,.94,1.06):
                rod((x,-.039,z),(x,-.086,z),.03,"chrome")
                rod((x,-.082,z),(x,-.096,z),.021,"mud")
            for i in (-1,1):
                rod((x+i*.043,-.042,.012),(x+i*.043,-.042,.68),.024,"steel")
    else:
        nx,ny=(4,10) if name=="Jamb" else (6,16)
        for i in range(nx):
            for j in range(ny):
                w,h=.78/nx,2.03/ny
                x,z=-w*(i+.5),h*(j+.5)
                box(x,-.006,z,w-.004,.012,h-.004,"glass" if name=="Jamb" else
                    "patina" if j in (1,12) else "porcelain",.005)
                if name=="Jamb":
                    box(x,-.014,z,w-.039,.009,h-.04,"steel",.004)
    box(-.023,-.008,1.02,.039,.022,2.038,"steel",.005)
    finish(name)

# A return ledge and two triangulated steel brackets against a side wall.
box(0,.38,-.095,1.95,.81,.19,"porcelain")
for x in (-.78,.78):
    rod((x,.743,-.67),(x,.08,-.12),.042,"steel")
    box(x,.731,-.41,.12,.084,.62,"patina")
box(0,.032,-.084,1.955,.05,.055,"teal")
finish("Corbel")

bpy.ops.export_scene.gltf(filepath=str(Path(__file__).resolve().parents[2]/"public/assets/corners.glb"),
    export_format="GLB",export_texcoords=False,export_animations=False,export_image_format="NONE")
