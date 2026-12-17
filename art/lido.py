"""Run with Python or directly with Blender -b --python art/lido.py -- [room numbers]."""
import os, sys, subprocess, math
from pathlib import Path
from math import sin, cos, pi
if 'bpy' not in sys.modules and not hasattr(sys, 'argv_blender') and not sys.executable.lower().endswith('blender.exe'):
    try:
        import bpy
    except ImportError:
        sys.exit(subprocess.call([os.environ['BLENDER'], '-b', '--factory-startup',
                                  '--python-exit-code', '1', '--python', __file__, '--', *sys.argv[1:]]))
import bpy
from mathutils import Vector
root = Path(__file__).resolve().parents[1]
assets = root/'public/assets'
previews = root/'art/previews'
for folder in (assets, previews):
    folder.mkdir(parents=True, exist_ok=True)

palette = dict(Tile='edefe8', Wet='75a6ab', Rose='f2a7c3', Lilac='b9a7e8', Mint='5fd3c0',
               Ink='153f49', Steel='829ba4', Light='fff9da', Red='eb6153', Cream='fff2bd',
               Deep='052636', Ghost='cce5ce', Abyss='010912', Glass='0a5666')

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global mats, static
    mats, static = {}, []
    for key, hexcode in palette.items():
        m = mats[key] = bpy.data.materials.new(key)
        m.diffuse_color = [pow(int(hexcode[i:i+2],16)/255,2.2) for i in (0,2,4)] + [1]
        m.roughness = .16 if key in ('Wet','Rose','Lilac','Steel') else .52
        m.metallic = .55 if key=='Steel' else 0
        if key=='Light':
            m.use_nodes=True
            bs=m.node_tree.nodes['Principled BSDF']
            bs.inputs['Emission Color'].default_value=(1,.94,.78,1)
            bs.inputs['Emission Strength'].default_value=3

def finish(mat):
    o=bpy.context.object
    o.data.materials.append(mats[mat])
    static.append(o)
    return o

def box(x,s,h,w,l,d,mat='Tile',bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=(x,s,h))
    o=finish(mat)
    o.scale=(w,l,d)
    if bevel:
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        mod=o.modifiers.new('Soft','BEVEL')
        mod.width=bevel
        mod.segments=3
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return o

def rod(a,b,r,mat='Steel',n=12):
    a,b=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=(b-a).length,location=(a+b)/2)
    o=finish(mat)
    o.rotation_euler=(b-a).to_track_quat('Z','Y').to_euler()
    return o

def ball(x,s,h,w,l,d,mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=28,ring_count=14,location=(x,s,h))
    o=finish(mat)
    o.scale=(w,l,d)
    for f in o.data.polygons: f.use_smooth=True
    return o

def label(x,s,h,msg,size,mat='Ink',angle=0):
    bpy.ops.object.text_add(location=(x,s,h),rotation=(pi/2,0,angle))
    o=bpy.context.object
    o.data.body=msg
    o.data.align_x='CENTER'
    o.data.align_y='CENTER'
    o.data.size=size
    o.data.resolution_u=3
    bpy.ops.object.convert(target='MESH')
    finish(mat)

def marker(name,x,s,h,**data):
    o=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(o)
    o.location=(x,s,h)
    for k,v in data.items(): o[k]=v

def merge(name):
    if not static: return
    bpy.ops.object.select_all(action='DESELECT')
    for o in static: o.select_set(True)
    bpy.context.view_layer.objects.active=static[0]
    if len(static)>1: bpy.ops.object.join()
    o=static[0]
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    o.name=name
    static.clear()
    return o

def export(name):
    bpy.ops.export_scene.gltf(filepath=str(assets/(name+'.glb')),export_extras=True,export_format='GLB')

def preview(name,eye,target):
    sc=bpy.context.scene
    sc.render.engine='CYCLES'
    sc.cycles.samples=4
    sc.cycles.use_denoising=True
    sc.render.resolution_x,sc.render.resolution_y=800,460
    sc.render.resolution_percentage=100
    sc.world=bpy.data.worlds.new('Sky')
    sc.world.color=(.75,.86,1)
    bpy.ops.object.camera_add(location=eye)
    sc.camera=bpy.context.object
    sc.camera.rotation_euler=(Vector(target)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
    sc.camera.data.lens=20
    sc.render.filepath=str(previews/(name+'.png'))
    bpy.ops.render.render(write_still=True)

def props():
    reset()
    rod((0,-.5,.075),(0,.5,.075),.032,'Ink')
    for i in range(10):
        y=i*.1-.5
        rod((0,y,.075),(0,y+.088,.075),.075,'Red' if i<5 else 'Cream')
    merge('Rope')
    rod((0,-.75,.06),(0,.75,.06),.06,'Rose',20)
    merge('Noodle')
    bpy.ops.mesh.primitive_torus_add(major_radius=.68,minor_radius=.31,major_segments=40,minor_segments=16,location=(0,0,.31))
    ring=finish('Lilac')
    ring.data.materials.append(mats['Cream'])
    for p in ring.data.polygons:
        p.use_smooth=True
        p.material_index=int(cos(8*math.atan2(p.center.y,p.center.x))>.72)
    merge('Ring')
    for i in range(5): box((i-2)*.36,0,.18,.38,2,.36,'Mint' if i%2 else 'Cream',.178)
    merge('Raft')
    ball(0,0,0,7,150,4,'Abyss')
    ball(0,32,0,15,24,.7,'Abyss')
    merge('Leviathan')
    ball(0,0,0,11,16,2,'Ghost')
    merge('Pale')
    export('props')
    for i,name in enumerate(['Rope','Noodle','Ring','Raft']):
        bpy.data.objects[name].location.x=[-2.3,-1.8,-.45,1.8][i]
    for n in ['Pale','Leviathan']: bpy.data.objects[n].hide_render=True
    preview('props',(0,-4,2.7),(0,0,.2))

def platform(x,s,h,w,l,kind='tile',**data):
    # h is the top of the walkable surface
    if kind in ('tile','wet','seat','towel','rim'):
        d=.14 if kind in ('seat','towel','rim') else .6
        mat=dict(wet='Wet',seat='Red',towel='Rose',rim='Lilac').get(kind,'Tile')
        box(x,s,h-d/2,w,l,d,mat,.022)
        if d>.5: box(x,s,h-.18,w+.012,l+.012,.065,'Mint' if kind=='tile' else 'Ink')
    o=box(x,s,h-.05,w,l,.1)
    static.pop()
    o.name=kind+'_col'
    o.hide_render=True
    for k,v in dict(type=kind,w=w,l=l,top=h,**data).items(): o[k]=v

def arch(x,s,h):
    box(x,s-2.3,h/2,.72,.62,h)
    box(x,s-2.3,.9,.76,.65,.16,'Rose')
    for i in range(16):
        a=(i+.5)*pi/16
        o=box(x,s+2.17*cos(a),h+2.17*sin(a),.7,.37,.43)
        o.rotation_euler.x=a
    box(x,s,h+2.55,.7,4.6,.5)

def shell(n,L):
    H=18 if n==4 else 9
    end=L if n!=4 else 44
    for side in [-1,1]:
        x=side*9
        box(x,end/2,H/2-1,.3,end,H+2)
        for h in [.12,1.3,H-1]:
            box(x,end/2,h,.34,end,.14,'Lilac' if h>1 else 'Mint')
        for s in range(3,end,5):
            if side==-1: arch(-7,s,3.5)
            else:
                box(8.4,s,H/2,.88,.8,H)
                box(8.4,s,1.3,.91,.83,.16,'Lilac')
        for y in [0,end]:
            box(side*5.45,y,H/2-1,6.9,.4,H+2)
            box(side*2,y-3 if y==0 else y+3,2,.2,6,6)
    for y in ([0] if n==4 else [0,end]):
        box(0,y,(H+4)/2,4,.4,H-4)
        box(0,y-3 if y==0 else y+3,4,4,6,.25)
    box(0,-6,1,4,.25,6)
    if n!=4:
        box(0,end+6,1,4,.25,6,'Light')
        box(0,end-.25,4.6,4,.12,.92,'Rose')
        label(0,end-.32,4.6,['02   LAP POOL','06   FOUNTAINS','09   SLIDES'][n-1],.42)
        platform(0,L+1,.5,4,10)
    for s in range(0,end,5):
        for x in [-6,0,6]: box(x,s+2.5,H,6,5,.25,'Light' if x==0 or s%10==0 else 'Tile')
        box(0,s,H-.3,18,.28,.6)
        for x in [-3,3]: box(x,s+2.5,H-.24,.18,5,.45)
        label(8.82,s+1.8,2,['1.2 m','2 m','40 m','400 m','4,000 m'][min(s//5,4)],.46,'Ink',-pi/2)
        if s%10==0: label(-6.61,s+3,2.4,'NO RUNNING',.32,'Ink',pi/2)
        for side in [-1,1]:
            box(side*6,s+2.5,-2.15,6,5,.3)
            box(side*5,s+2.5,-1.99,.23,5,.022,'Ink')
        if s%15==0 and not (n==4 and s>=40):
            box(0,s+1,-2.15,6,2,.3)
            for i in range(-5,6): box(i*.55,s+3.5,-2.05,.065,3,.1,'Steel')
    marker('room',0,0,0,length=L)
    marker('wake_path_01',0,end/2,-9)
    marker('sfx_drip_03',5,6,3)
    platform(0,-1,.5,4,10)

def entrance():
    marker('spawn_cp1',0,-4,.5)
    box(-1.22,-2,.71,1.2,1,.42,'Steel',.05)
    platform(-1.22,-2,1,1.18,.96,'towel')
    for y in [-2.36,-2.25]: box(-1.22,y,1,.99,.04,.01,'Cream')
    box(-1.84,-2,1.76,.08,2,1.25,'Ink')
    box(-1.84,-2,2.66,.12,2.6,.42,'Light')
    label(-1.76,-2,2.66,'LIFEGUARD ON DUTY',.207,'Ink',pi/2)
    marker('chalk',-1.79,-2,1.76)
    for x in [-1.35,1.35]:
        box(x,.4,1.02,1,1.4,1.04,'Steel',.1)
        box(x,.4,1.56,.85,1.2,.08,'Rose',.03)
        platform(x,.4,1.6,1,1.4,'barrier')
        for a in [0,2*pi/3,4*pi/3]:
            rod((x*.62,.4,1.15),(x*.35,.4+.47*cos(a),1.15+.47*sin(a)),.04)
    label(0,-.23,4.85,'L I D O',.97)

def chair(x,s,h,last=False):
    top=h+3
    for dx in [-.36,.36]:
        for ds in [-.35,.35]:
            rod((x+dx,s+ds,h),(x+dx,s+ds,top+.45),.045)
        rod((x+dx,s-.35,top+.45),(x+dx,s+.35,top+.45),.045,'Red')
    for i in range(10):
        rod((x-.36,s-.37,h+.22+i*.3),(x+.36,s-.37,h+.22+i*.3),.048,'Cream')
    platform(x,s,top,.8,.8,'ladder' if last else 'seat',base=h)
    if last: box(x,s,top-.07,.8,.8,.14,'Tile')
    platform(x,s+1.6,top,2.5,2.4)

def slide():
    for i,x in enumerate([0,.65,0,0]): chair(x,3+4*i,.5+i*3,i==3)
    for i in range(2):
        platform((-1 if i else 1)*.58,19,12.5,.24,2,'rim')
    # Tube built out of longitudinal panels. A missing arc frames deep water.
    for start,end in [(18,20),(20,50),(50,62),(62,72)]:
        for i in range(32):
            a=i*pi/16
            if start==18 and cos(a)<.8: continue
            if start==50 and cos(a)<.55: continue
            v=[]
            for s in [start,end]:
                for b in [a-pi/32,a+pi/32]:
                    v.append((1.55*sin(b),s,12.5-max(0,s-20)*.45+1.55*(1-cos(b))))
            mesh=bpy.data.meshes.new('Tube')
            mesh.from_pydata(v,[],[(0,1,3,2),(2,3,1,0)])
            o=bpy.data.objects.new('Panel',mesh)
            bpy.context.collection.objects.link(o)
            mesh.materials.append(mats['Lilac' if i%4==0 else 'Cream'])
            static.append(o)
    for s in range(21,73,3):
        bpy.ops.mesh.primitive_torus_add(major_radius=1.55,minor_radius=.052,major_segments=40,minor_segments=6,
            location=(0,s,14.05-(s-20)*.45),rotation=(pi/2-math.atan(.45),0,0))
        finish('Light' if s%2 else 'Rose')
    box(0,74,-9,7,.3,7,'Light')
    label(0,73.8,-9,'02    PLANT',.68)

def room(n):
    reset()
    L=[32,107,32,72][n-1]
    shell(n,L)
    if n==1:
        entrance()
        for i,x in enumerate([.3,1.4,.4,-.9,-1.5,-.2]):
            platform(x,6.7+i*3.65,.5,1.85,2,'wet' if i in (1,4) else 'tile')
    if n==2:
        for lane in [-4,0,4]:
            for i in range(10):
                x=lane+(i%2-.5)*.72
                platform(x,8+i*10,.32,.15,8,'rope')
                if i<9: platform(lane,13+i*10,.5,2,2)
    if n==3:
        for i in range(4): platform(0,4.75+i*1.5,1.12+i*.62,2,1.5)
        for x,s,k in [(0,11.8,'raft'),(.45,15.25,'ring'),(.5,18.4,'noodle'),
                      (-.2,21.2,'noodle'),(-.65,24.4,'ring'),(0,27,'raft')]:
            w,l,h=dict(raft=(1.8,2,.33),ring=(1.98,1.98,.55),noodle=(.12,1.5,.105))[k]
            platform(x,s,h,w,l,k,sinkDelay=1.5 if k=='noodle' else 3,resurfaceDelay=4)
        for x in [-4,4]:
            for s in [6,16,26]:
                rod((x,s,-2),(x,s,2),.16,'Lilac')
                ball(x,s,2,1.55,1.55,.48,'Rose')
                for i in range(18):
                    a=i*pi/9
                    rod((x+1.4*cos(a),s+1.4*sin(a),1.9),(x+1.5*cos(a),s+1.5*sin(a),0),.019,'Mint',6)
    if n==4: slide()
    merge('Hall')
    export('room'+str(n))
    box(0,L/2,-.04,18,L,.08,'Mint')
    if n==2:
        for o in list(bpy.context.scene.objects):
            if o.name.startswith('rope_col'): box(o.location.x,o.location.y,.24,.15,8,.15,'Red')
    preview('room'+str(n),(1,1.8,3.8 if n!=4 else 6),(0,14,1 if n!=4 else 7))

args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
for i in map(int,args or range(5)):
    room(i) if i else props()

