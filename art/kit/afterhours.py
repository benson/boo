"""Shared dressing and partial figures. Blender -b -P art/kit/afterhours.py"""
import sys
from pathlib import Path
from math import sin, cos, pi, exp
import bpy
from mathutils import Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
import studio as s
from studio import assemble, box, ball, loft, rod, tube, hoop, TAU

bpy.ops.wm.read_factory_settings(use_empty=True)
s.palette.update({
    "salt": ("c6d3cb", .62), "seam": ("81999a", .54), "hollow": ("10232a", .84),
    "frost": ("94c2c1", .44), "terry": ("e2c8a4", .9), "clay": ("b97167", .6),
})
s.init()
scene = bpy.context.scene
root = s.ROOT.parents[1]
out = root / "art/previews/polish3"
out.mkdir(parents=True, exist_ok=True)
objects = {}


def finish(name):
    ob, _ = assemble(name, (0, 0, 0))
    if name in ("Grip", "Shins", "Bather"):
        mod = ob.modifiers.new("Round knuckles and bone contours", "SUBSURF")
        mod.levels = 1
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=mod.name)
    objects[name] = ob


def angles(n):
    return [i*TAU/n for i in range(n)]


def oval(profile, m, n=32):
    loft([[(w*cos(a), y+d*sin(a), z) for a in angles(n)] for z,w,d,y in profile], m)


# Centre the pivot between the clavicles. The face is a deep inset behind
# the rolled aperture of the cap, with no eyes or mouth to fixate on.
oval([(-.27,.182,.087,.025),(-.12,.185,.095,.024),(-.051,.178,.081,.018),
      (-.018,.146,.069,.017),(.003,.08,.055,.01),(.045,.043,.043,.016),
      (.145,.048,.044,.018)],"seam")
for d in [-1,1]:
    tube([(d*.055,.006,.008),(d*.148,.009,-.036),(d*.181,.02,-.084),
          (d*.194,.008,-.23),(d*.219,-.013,-.33)],[.028,.045,.047,.031,.034],"seam")
    tube([(d*.09,-.062,-.15),(d*.101,-.061,-.054),(d*.116,-.038,-.003),
          (d*.126,.016,.003),(d*.123,.066,-.023)],.008,"chalk",10)
oval([(.042,.023,.028,-.052),(.054,.05,.065,-.032),(.095,.076,.082,-.015),
      (.151,.092,.103,.002),(.224,.098,.101,.01),(.274,.078,.082,.012),
      (.309,.014,.019,.019)],"hollow",48)


def bonnet(a,t):
    # Fold a damp bathing hood back from the narrow oval opening.
    x,z=cos(a),sin(a)
    w=.081+.023*(1-exp(-t*15))
    fold=.0018*sin(18*a+4*t)*sin(pi*t)**2+.0012*sin(36*a-5*t)*sin(pi*t)
    r=cos(1.56*t)+fold*9
    return (x*(w+.014*z)*r, -.093+.226*sin(t*1.57)+.02*x*x-.013*z,
            .177+z*(.124+.025*(1-exp(-t*16)))*r+.009*t)


# Open the first ring. A rolled binding and twin needle lines tuck inside it.
rows=[[bonnet(a,i/28) for a in angles(64)] for i in range(29)]
loft(rows,"salt")
s.parts["salt"][1].pop(0)
for t,r,m in [(0,.008,"chalk"),(.04,.002,"seam"),(.061,.0015,"snow")]:
    tube([bonnet(a,t) for a in angles(64)],r,m,10,True)
for d in [-1,1]:
    tube([bonnet(pi/2+.52*d,t/30) for t in range(30)],.002,"chalk",8)
    for j in range(3):
        tube([bonnet(j*.1+d*.04+(pi if d<0 else 0)+.12*sin(i*.14+j),.08+i*.022)
              for i in range(19)], [.003*sin(pi*(i+.1)/19) for i in range(19)],"salt",8)
for d in [-1,1]:
    for i in range(3):
        tube([(d*(.038+.012*i),-.032,.028), (d*(.033+.012*i),-.052,-.038),
              (d*(.018+.019*i),-.069,-.12), (d*(.008+.031*i),-.062,-.255)],
             [.002,.005,.005,.001],"seam",8)
    tube([(d*.106,-.055,-.014),(d*.096,-.069,-.053),(d*.052,-.074,-.064),
          (-d*.014,-.081,-.069) ],.005,"chalk",8)
finish("Bather")

# The palm comes up the back of the coping and hooks over the lip.
oval([(-.21,.029,.024,.062),(-.095,.023,.022,.045),(-.05,.03,.02,.036),
      (-.024,.046,.025,.017),(.017,.052,.024,-.004),
      (.033,.047,.02,-.009),(.037,.023,.012,-.01)],"salt")
for j in range(4):
    x=(j-1.5)*.025
    length=[.11,.134,.126,.089][j]
    points=[]
    widths=[]
    for i in range(22):
        t=i/21
        y=-.01-length*t
        z=.018+.014*sin(t*3.02)-.012*t+.004*sin(t*7+j)
        points.append((x*(1+.76*t)+.005*sin(5*t+j),y,z))
        widths.append((.012-.004*t+.0018*cos(4*pi*t))*min(1,(1.03-t)**.5*2.5))
    tube(points,widths,"salt",14)
    a,b,c=points[-3]
    ball(a,b,c+.0048,.005,.008,.002,"chalk",12)
    for i in (9,15):
        a,b,c=points[i]
        tube([(a+u*.008,b+.001*u*u,c+widths[i]*(1-.43*u*u)) for u in [-1,-.5,0,.5,1]],
             .00054,"seam",6)
tube([(-.034,.022,-.026),(-.056,.012,-.01),(-.067,-.013,.018),
      (-.092,-.042,.02),(-.097,-.052,.01)],[.018,.015,.013,.011,.005],"salt")
finish("Grip")

for d in [-1,1]:
    x=d*.084
    y=d*.061
    tube([(x,y,.045),(x,y,.078),(x,y+.008,.115),(x-d*.008,y+.024,.235),
          (x-d*.01,y+.012,.33),(x,y,.415),(x,y,.55)],
         [.034,.028,.024,.044,.036,.034,.048],"salt",24)
    foot = [(.049,.027,.008,.018),(.036,.038,.032,.037),
            (.009,.042,.039,.046),(-.032,.038,.038,.034),
            (-.081,.029,.044,.023),(-.117,.023,.049,.021),
            (-.143,.02,.045,.015),(-.149,.018,.028,.01)]
    loft([[(x+w*cos(a),y+v,z+h*sin(a)) for a in angles(20)] for v,z,w,h in foot],"salt")
    for j in range(5):
        tube([(x+d*(j-2)*.017,y-.111,.022),(x+d*(j-2)*.017,y-.146,.017),
              (x+d*(j-2)*.018,y-.171+.004*j,.015),(x+d*(j-2)*.018,y-.18+.004*j,.015)],
             [.012,.011,.011-j*.0008,.003],"salt",10)
finish("Shins")

# Pool screens and worn metal hardware. The low kick gap is deliberate.
for glass in [False,True]:
    for d in [-1,1]:
        post=d*.407
        box(post,0,.925,.037,.072,1.85,"steel")
        box(post,0,.025,.11,.135,.05,"navy")
        for z in [.435,1.61]:
            box(post,-.048,z,.076,.019,.097,"chrome",.004)
            rod((post,-.057,z-.055),(post,-.057,z+.055),.014,"steel")
    box(0,0,1.062,.78,.044,1.432,"frost" if glass else "teal")
    for z in [.367,1.763]:
        box(0,0,z,.796,.062,.034,"chalk")
    if not glass:
        for j in range(6):
            box(0,-.024,1.48+.031*j,.6,.026,.014,"navy",.004)
    box(.306,-.042,1.1,.098,.042,.115,"steel")
    hoop(.308,-.068,1.1,.031,.008,"snow",True,22)
    ball(.308,-.066,1.1,.028,.01,.028,"clay",12)
    finish("Screen" if glass else "Stall")

for d in [-1,1]:
    x=d*.096
    y=.027*d
    outline=[(x+.052*cos(a)*(.91+.15*sin(a))+.007*d*sin(a),y+.128*sin(a)) for a in angles(32)]
    for h,m in [(.009,"navy"),(.018,"clay")]:
        loft([[(x+(u-x)*k,y+(v-y)*k,z) for u,v in outline]
              for z,k in [(h-.008,.95),(h-.006,1),(h-.001,1),(h,.97)]],m)
    for j in [-1,1]:
        tube([(x+.038*j,y-.024,.018),(x+.036*j,y-.004,.035),
              (x+.024*j,y+.044,.052),(x-.008*d,y+.067,.045),
              (x-.008*d,y+.072,.018)],.006,"terry",10)
finish("Sandals")

for d in [-1,1]:
    x=.04*d
    ball(x,0,.017,.036,.026,.014,"navy")
    for z,m in [(.021,"mint"),(.03,"rubber")]:
        tube([(x+.034*cos(a),.025*sin(a),z) for a in angles(30)],.004,m,8,True)
tube([(-.01,0,.023),(0,.004,.027),(.01,0,.023)],.0035,"mint",8)
tube([(.091*cos(a),.089*sin(a)+.021,.013+.004*cos(4*a)) for a in angles(48) if sin(a)>-.23],
     .005,"rubber",8)
finish("Goggles")

# Sagging inflatable with alternating welded panels and a recessed valve.
for j in range(8):
    verts,faces=s.parts[["terry","pool","terry","clay"][j%4]]
    for i in range(21):
        b=pi*(i/20-.5)
        for k in range(9):
            a=(j+k/8)*TAU/8
            r=.195*cos(b)*(1+.038*sin(pi*k/8))
            z=.144+.161*sin(b)-.069*exp(-7*((r*cos(a)-.06)**2+(r*sin(a)+.095)**2)/.04)*max(0,sin(b))
            verts.append((r*cos(a),r*sin(a),max(.002,z)))
            idx=len(verts)-1
            if i and k: faces.append((idx-10,idx-9,idx,idx-1))
hoop(0,0,.303,.019,.003,"terry",False,18)
ball(0,0,.304,.017,.017,.004,"clay",12)
finish("Ball")

tube([(.126*cos(a)+.027*sin(3*a),.061*sin(a),.006+.003*cos(a*5)) for a in angles(58)],
     .0028,"clay",8,True)
hoop(.124,.003,.009,.014,.002,"steel",False,18)
rod((.147,-.014,.018),(.147,.014,.018),.017,"gold")
box(.169,0,.021,.047,.026,.014,"gold",.003)
box(.161,0,.029,.012,.014,.002,"rubber",.0005)
finish("Whistle")

# A louvred return crate, half open with striped terry spilling over its front.
box(0,0,.025,.56,.39,.05,"navy")
for d in [-1,1]:
    box(.264*d,0,.206,.027,.388,.378,"teal")
    for k in [-1,1]:
        box(.258*d,.187*k,.213,.041,.041,.412,"teal")
    for j in range(7):
        box(0,.187*d,.074+.05*j,.53,.02,.038,"teal")
    box(0,.19*d,.42,.568,.04,.042,"chalk")
    box(.265*d,0,.42,.04,.4,.042,"chalk")
for i in range(3):
    ball(.084*i-.1,0,.347,.129,.154,.088,["iris","chalk","pool"][i])
for j in range(61):
    t=j/60
    a=pi/2*max(0,min(1,(t-.44)/.21))
    y=.096-.612*min(t,.44)-.068*sin(a)
    z=.482-.068*(1-cos(a))-.60*max(0,t-.65)
    row=[]
    for i in range(37):
        u=i/36
        fold=.011*cos(17*u+1.6*t)+.008*sin(21*u+6*t)+.004*sin(42*u+t)
        row.append((-.18+.28*u+.019*t*t, y-fold*sin(a), z+fold*cos(a)+.025*u*t))
    if j:
        m="clay" if j in (51,52,55) else "terry"
        verts,faces=s.parts[m]
        idx=len(verts)
        verts.extend(prev+row)
        for i in range(idx,idx+36):
            faces.append((i,i+1,i+38,i+37))
    prev=row
    if j==60: tube(row,.003,"terry",6)
finish("Crate")

# Thin, asymmetric print. Recede to scattered droplets at the arch.
for x,y,w,l in [(0,-.068,.03,.043),(-.018,-.017,.014,.047),(0,.034,.042,.038)]:
    ball(x,y,.001,w,l,.0007,"wet",16)
for i in range(5):
    ball((i-2)*.018,.088-.002*i*i,.001,.011-i*.001,.017-.0015*i,.0007,"wet",10)
for i in range(16):
    ball(.045*cos(i*1.7),.11*sin(i*.77),.001,.003,.004,.0007,"wet",8)
finish("Print")
bpy.ops.export_scene.gltf(filepath=str(root/"public/assets/afterhours.glb"),export_format="GLB",
                         export_texcoords=False,export_animations=False,export_image_format="NONE")
scene.render.engine="CYCLES"
prefs=bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type="OPTIX"
prefs.get_devices()
for device in prefs.devices:
    device.use=device.type=="OPTIX"
if any(d.use for d in prefs.devices): scene.cycles.device="GPU"
scene.cycles.samples=36
scene.cycles.use_denoising=True
scene.render.resolution_x=1440
scene.render.resolution_y=960
scene.render.resolution_percentage=100
scene.world=bpy.data.worlds.new("Pool light")
scene.world.color=(.024,.057,.063)
s.lamp((-1,-.7,1.15),(0,0,0),.95,19,(.74,.95,1))
s.lamp((.6,.8,.8),(0,0,.1),.68,30,(.39,.88,1))
s.lamp((.8,-1,.2),(0,0,0),.7,5,(1,.73,.6))
cam=bpy.data.cameras.new("Detail")
camera=bpy.data.objects.new("Detail",cam)
scene.collection.objects.link(camera)
scene.camera=camera
cam.lens=64
for name,pos,target in [
    ("Bather",(.38,-1.19,.29),(0,0,.116)),
    ("Grip",(.206,-.343,.41),(0,-.054,.017)),
    ("Shins",(.28,-1.11,.17),(0,-.05,.181)),
    ("Crate",(.88,-1.57,.94),(0,0,.24))]:
    for key,ob in objects.items(): ob.hide_render=key!=name
    box(0,0 if name!="Grip" else -1.01, -.04 if name!="Bather" else -.31,2,2,.08,"teal")
    ground,_=assemble("Plinth",(0,0,0))
    camera.location=pos
    camera.rotation_euler=(Vector(target)-Vector(pos)).to_track_quat("-Z","Y").to_euler()
    scene.render.filepath=str(out/(name.lower()+".png"))
    bpy.ops.render.render(write_still=True)
    ground.hide_render=True
