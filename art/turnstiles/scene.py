"""Lido / Turnstiles. X across, Y along the route, Z up, in metres."""
from collections import defaultdict
from math import pi, sin, cos, radians
from pathlib import Path
import sys

import bpy
import bmesh
from mathutils import Vector

here = Path(__file__).resolve().parent
cache = here/'build'
previews = here.parent/'previews/room1-hifi'
previews.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'OPTIX'
prefs.get_devices()
for device in prefs.devices:
    device.use = device.type == 'OPTIX'
    if device.use:
        print('Cycles device', device.name, flush=True)
scene.cycles.device = 'GPU'
scene.cycles.max_bounces = 5
scene.cycles.sample_clamp_indirect = 3
scene.world = bpy.data.worlds.new('Day')
scene.world.color = (.42,.57,.68)

materials = {}
images = {}


def texture(nodes, name, linear=False):
    if name not in images:
        images[name] = bpy.data.images.load(str(cache/(name+'.webp')))
        if linear:
            images[name].colorspace_settings.name = 'Non-Color'
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = images[name]
    return tex


def material(name, color='ffffff', rough=.4, metal=0, emit=0, maps=None):
    m = materials[name] = bpy.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = [pow(int(color[i:i+2],16)/255,2.2) for i in (0,2,4)] + [1]
    m.roughness, m.metallic = rough, metal
    nodes, link = m.node_tree.nodes, m.node_tree.links.new
    bs = nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = m.diffuse_color
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = rough
    if emit:
        bs.inputs['Emission Color'].default_value = m.diffuse_color
        bs.inputs['Emission Strength'].default_value = emit
    if maps:
        m['finish'] = maps
        color_tex = texture(nodes, maps)
        tint = nodes.new('ShaderNodeMixRGB')
        tint.blend_type = 'MULTIPLY'
        tint.inputs[0].default_value = 1
        tint.inputs[2].default_value = m.diffuse_color
        link(color_tex.outputs[0], tint.inputs[1])
        link(tint.outputs[0], bs.inputs['Base Color'])
        normal = nodes.new('ShaderNodeNormalMap')
        normal.uv_map = 'Surface'
        link(texture(nodes, maps+'-n', True).outputs[0], normal.inputs['Color'])
        link(normal.outputs[0], bs.inputs['Normal'])
        rgb = nodes.new('ShaderNodeSeparateColor')
        link(texture(nodes, maps+'-orm', True).outputs[0], rgb.inputs[0])
        link(rgb.outputs[1], bs.inputs['Roughness'])
    return m


material('Porcelain', maps='ivory')
material('Glaze', maps='wet')
material('Mortar', maps='grout')
material('Terrazzo', maps='cast')
material('Milk', maps='enamel')
material('Pink','ff94ad', maps='enamel')
material('Iris','ac9ccc', maps='enamel')
material('Petrol','106370', maps='enamel')
material('Lane','144757', maps='ivory')
material('Coal','102e39')
material('Rubber','101c23',.8)
material('Chrome','c6dae0',.18,.88)
material('Steel','8ba6ac',.34,.6)
material('Ring','fa593d',.26)
material('Sky','ffefd5',emit=2.4)
material('Tube','fff4db',emit=6)
material('Go','52ffbf',emit=3)
material('Exit','ffefdc',emit=2)
material('Bone','c2ceba',.78)

# Gather disconnected solids by bevel width, then join by lighting treatment.
batches = defaultdict(lambda: ([], [], []))
letters = []
names = list(materials)


def solid(points, faces, mat, bevel, batch='Detail', segments=1):
    verts, polys, indices = batches[batch,bevel,segments]
    offset = len(verts)
    verts.extend(points)
    polys.extend(tuple(offset+i for i in f) for f in faces)
    indices.extend([names.index(mat)]*len(faces))


def strip(rings, mat, bevel=0, batch='Detail', segments=1, closed=False):
    n = len(rings[0])
    faces = [] if closed else [list(reversed(range(n))), list(range(len(rings[0:-1])*n,len(rings)*n))]
    for i in range(len(rings) if closed else len(rings)-1):
        for j in range(n):
            a,b = i*n,(i+1)%len(rings)*n
            k = (j+1)%n
            faces.append((a+j,a+k,b+k,b+j))
    solid([p for ring in rings for p in ring], faces, mat, bevel, batch, segments)


def box(x,y,z,w,l,h,mat='Porcelain',r=.012,batch='Detail',seg=1):
    strip([[(x+u*w/2,y+v*l/2,z+t*h/2) for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]]
           for t in [-1,1]], mat, min(r,min(w,l,h)*.42),batch,seg)


def wall(x,y,z,w,l,h,mat='Porcelain',r=.014):
    box(x,y,z,w,l,h,mat,r,'Bath')


def pipe(path, radius, mat='Chrome', n=12, axis=(1,0,0), closed=False):
    points = list(map(Vector,path))
    rings = []
    for i,p in enumerate(points):
        a = points[i-1] if i or closed else p
        b = points[(i+1)%len(points)] if i+1<len(points) or closed else p
        tangent = (b-a).normalized()
        v = tangent.cross(Vector(axis)).normalized()
        u = v.cross(tangent)
        rings.append([p+radius*(cos(j*2*pi/n)*u+sin(j*2*pi/n)*v) for j in range(n)])
    strip(rings,mat,0 if closed else min(.003,radius*.16),closed=closed)


def rod(a,b,r,mat='Chrome',n=12):
    pipe([a,b],r,mat,n,(0,1,0) if abs((Vector(b)-Vector(a)).normalized().x)>.9 else (1,0,0))


def label(x,y,z,text,size,mat='Coal',angle=0):
    curve = bpy.data.curves.new('Type','FONT')
    curve.body, curve.size, curve.resolution_u = text,size,4
    curve.align_x = curve.align_y = 'CENTER'
    curve.materials.append(materials[mat])
    obj = bpy.data.objects.new(text,curve)
    scene.collection.objects.link(obj)
    obj.location, obj.rotation_euler = (x,y,z),(pi/2,0,angle)
    letters.append(obj)


def marker(name,x,y,z,**data):
    obj = bpy.data.objects.new(name,None)
    scene.collection.objects.link(obj)
    obj.location = (x,y,z)
    for k,v in data.items():
        obj[k] = v
    return obj


def collider(x,y,z,w,l,kind='tile'):
    obj = marker(kind+'_col',x,y,z-.05,w=w,l=l,top=z,type=kind)
    obj.empty_display_type = 'CUBE'
    obj.scale = (w/2,l/2,.05)


def area(pos, watts, w,l, color=(1,.89,.72),direction=(0,0,-1)):
    light = bpy.data.lights.new('Fill','AREA')
    light.shape,light.size,light.size_y = 'RECTANGLE', w,l
    light.energy,light.color = watts,color
    obj = bpy.data.objects.new('Fill',light)
    obj.location = pos
    obj.rotation_euler = Vector(direction).to_track_quat('-Z','Y').to_euler()
    scene.collection.objects.link(obj)


def arcade(y):
    # Continuous spandrel with a radiused reveal and individual ceramic voussoirs.
    for sign in [-1,1]:
        outline = [(0,7.4),(2,7.4),(2,3.1)]
        outline += [(1.94*cos(i*pi/32),3.1+1.94*sin(i*pi/32)) for i in range(17)]
        strip([[(x,y+sign*d,z) for d,z in outline] for x in [-7.5,-6.7]],
              'Porcelain',.009,'Bath')
    for i in range(30):
        a,b = i*pi/30+.001,(i+1)*pi/30-.001
        strip([[(x,y+r*cos(t),3.1+r*sin(t)) for r,t in
                [(1.87,a),(2.06,a),(2.06,b),(1.87,b)]] for x in [-7.52,-6.66]],
              'Milk',.008)
    for s in [y-2.16,y+2.16]:
        wall(-7.1,s,5.24,.8,.34,4.32)
    wall(-7.1,y-2.66,.18,.82,1.5,5.85)
    for z,h,mat in [(.19,.16,'Petrol'),(.34,.1,'Pink'),(3,.18,'Milk'),(2.85,.09,'Iris')]:
        box(-7.1,y-2.66,z,.9,1.55,h,mat)
    wall(-7.04,y,6.55,1,5.34,.28,'Terrazzo')
    wall(-11,y,2,.4,5.34,10)
    if y<4 or 15<y<23:
        wall(-10.76,y,1.95,.06,2.7,4.5,'Exit')
        area((-10,y,2.2),150,2,4,(.66,1,.96),(1,0,0))


def hall():
    marker('room',0,0,0,length=32)
    marker('wake_path_01',0,16,-7)
    marker('sfx_drip_03',5,6,3)
    for sign in [-1,1]:
        wall(sign*5.6,16,-3.18,11.2,32,.36)
        for x in [2.8,5.6]:
            box(sign*x,16,-2.99,.2,30,.028,'Lane')
            for y in [1.5,30.5]:
                box(sign*x,y,-2.975,1.3,.2,.024,'Lane')
        for y in [0,32]:
            wall(sign*6.6,y,2.1,9.2,.36,10.6)
            wall(sign*2.13,y+(-3 if not y else 3),2.12,.26,6,3.5)
            for z,h,mat in [(.67,.3,'Petrol'),(2.99,.18,'Pink'),(3.16,.08,'Iris')]:
                box(sign*1.99,y+(-3 if not y else 3),z,.046,6,h,mat)
    for y in [0,32]:
        wall(0,y,5.54,4.1,.36,3.72)
        wall(0,y,-1.45,4,.36,3.5)
        s = y+(-3 if not y else 3)
        wall(0,s,3.82,4,6,.25,'Terrazzo')
        wall(0,s*2-y,2.1,4,.22,3.5,'Exit' if y else 'Porcelain')
        for k in [-1.9,0,1.9]:
            box(0,s+k,3.62,2.12,.32,.13,'Steel')
            for d in [-.08,.08]:
                rod((-.97,s+k+d,3.54),(.97,s+k+d,3.54),.034,'Tube')
            area((0,s+k,3.45),42,2,.3)
    wall(0,31.72,4.38,4.25,.23,1.02,'Petrol')
    label(0,31.59,4.36,'02    LAP POOL',.54,'Milk')
    wall(-8.96,16,7.48,4.2,32,.25,'Terrazzo')
    wall(8.96,16,2.2,.36,32,10.4)
    wall(7.15,16,7.48,4.5,32,.25,'Terrazzo')
    wall(-1.2,16,7.48,5.5,32,.25,'Terrazzo')
    for y in [i*16/3 for i in range(7)]:
        wall(.9,y,7.05,16.4,.32,.68,'Terrazzo')
        wall(8.45,y,2.2,.84,.88,10.35)
        box(8.41,y,1.04,.96,.94,.2,'Pink')
        if y>31:
            break
        s = y+8/3
        arcade(s)
        for x,w in [(-5.42,2.95),(3.22,3.38)]:
            box(x,s,8.65,w+.07,5.48,.15,'Sky',.012,'Roof')
            for edge in [-1,1]:
                wall(x+edge*w/2,s,7.93,.18,5.34,1.5,'Terrazzo')
            for j in range(4):
                box(x,y+j*4/3,7.45,w,.09,.18,'Milk')
            box(x,s,7.54,.09,5.34,.18,'Milk')
            area((x,s,7.96),236,w,4.9)
        for x in [-2.62,.2]:
            box(x,s,7.25,.18,4.24,.16,'Steel')
            box(x,s,7.14,.12,4.12,.08,'Tube')
        wall(8.69,s,4.9,.23,4.5,.22,'Milk')
        wall(8.69,s,1.05,.23,4.5,.21,'Pink')
        wall(8.69,s,.25,.23,4.5,.16,'Petrol')
        wall(8.73,s,5.98,.17,4.4,1.85,'Exit')
        for k in range(-3,4):
            box(8.59,s+k*.56,6,.18,.056,1.94,'Milk')
        depth = ['1.2 m','2 m','40 m','400 m','4,000 m','4,000 m'][round(y*3/16)]
        label(8.73,s,2.38,depth,.76,'Petrol',-pi/2)
        label(8.732,s,1.75,'D E P T H',.23,'Coal',-pi/2)
        if y<12 or y>25:
            label(-6.67,y+5.33,1.95,'NO RUNNING',.19,'Ring',pi/2)
    wall(-7.1,31.6,.18,.82,.85,5.85)
    # The light panels are visible through the roof but let the sun through.
    sun = bpy.data.lights.new('Sun','SUN')
    sun.energy, sun.angle, sun.color = 10,.051,(1,.87,.66)
    obj = bpy.data.objects.new('Sun',sun)
    obj.rotation_euler = Vector((-.53,.26,-1)).to_track_quat('-Z','Y').to_euler()
    scene.collection.objects.link(obj)


def deck(x,y,w,l,wet=False,island=False):
    collider(x,y,.5,w,l,'wet' if wet else 'tile')
    wall(x,y,.085,w-.06,l-.06,.61)
    wall(x,y,.405,w-.035,l-.035,.154,'Mortar' if island else 'Porcelain')
    box(x,y,.265,w-.036,l-.036,.095,'Petrol' if wet else 'Pink')
    # Individually fired tiles on the six landings, recessed into a grout bed.
    if island:
        for i in range(16):
            for j in range(18):
                box(x+(i-7.5)*.1,y+(j-8.5)*.1,.49,.097,.097,.02,
                    'Glaze' if wet else 'Porcelain',.002,'Caps')
    else:
        wall(x,y,.486,w-.24,l-.2,.028)
    for side in [-1,1]:
        for i in range(round(w/.2)):
            pitch = w/round(w/.2)
            box(x-w/2+pitch*(i+.5),y+side*(l/2-.05),.443,pitch-.003,.1,.114,
                'Petrol' if wet else 'Milk',.022,'Detail',3)
        for i in range(round((l-.2)/.2)):
            box(x+side*(w/2-.061),y-l/2+.2+i*.2,.443,.122,.197,.114,
                'Petrol' if wet else 'Milk',.022,'Detail',3)
    if island:
        wall(x,y,-1.55,.84,1,2.92)
        box(x,y,-.33,1.13,1.28,.28,'Milk',.045)
        for t in [-1,1]:
            box(x+t*.69,y-.987,.12,.21,.035,.046,'Tube')
    else:
        s = y+(l/2-.35)*(1 if y<0 else -1)
        box(x,s,.501,3.72,.22,.008,'Rubber')
        for j in range(106):
            box(x+(j-52.5)*.035,s,.505,.024,.216,.012,'Steel',.003)


def fittings():
    for s in [3.1,14.2,26]:
        for y in (s-.32,s+.32):
            path = [(7.2,y,-2),(7.2,y,.9)]
            path += [(7.59-.39*cos(i*pi/16),y,.9+.39*sin(i*pi/16)) for i in range(1,17)]
            pipe(path+[(7.98,y,.35)],.044,axis=(0,1,0))
            rod((7.98,y,.34),(7.98,y,.41),.098,'Steel')
        for i in range(7):
            box(7.2,s,.34-i*.32,.135,.64,.048,'Steel')
        wall(8.35,s,.003,1.24,2.12,.72)
        for d in [-1,1]:
            rod((8.77,s+1.6*d,-.76),(8.66,s+1.6*d,-.76),.24,'Steel',24)
            rod((8.67,s+1.6*d,-.76),(8.63,s+1.6*d,-.76),.18,'Tube',24)
    for y in [5.34,21.33]:
        box(7.95,y,1.91,.15,.1,.32,'Steel')
        for i in range(4):
            for a,b,mat in [(0,1.21,'Ring'),(1.21,pi/2,'Milk')]:
                angles = [i*pi/2+a+(b-a)*k/9 for k in range(10)]
                pipe([(7.86,y+.37*cos(t),1.82+.37*sin(t)) for t in angles],.095,mat)
    for x in [-4.6,4.6]:
        for y in [5,16,27]:
            box(x,y,-2.99,.88,2.7,.05,'Rubber')
            for k in range(19):
                box(x+(k-9)*.046,y,-2.95,.026,2.68,.046,'Steel')
    for i,x in enumerate([.3,1.4,.4,-.9,-1.5,-.2]):
        deck(x,6.7+3.65*i,1.85,2,i in (1,4),True)
    deck(0,-1,4,10)
    deck(0,33,4,10)


def entrance():
    marker('spawn_cp1',0,-4,.5)
    collider(-1.22,-2,1,1.18,.96,'towel')
    for y in [-2.36,-1.64]:
        box(-1.22,y,.69,1,.086,.38,'Steel')
    for i in range(8):
        box(-1.22,-2+(i-3.5)*.133,.889,1.22,.125,.072,'Milk')
    for z in [.945,.98]:
        box(-1.22,-2,z,1.18,.96,.04,'Pink',.017,'Detail',3)
    for y in [-2.38,-2.31,-1.66]:
        box(-1.22,y,1,.156*7,.034,.006,'Milk')
    wall(-1.91,-2,1.76,.13,2.09,1.37,'Milk')
    box(-1.83,-2,1.76,.037,1.96,1.23,'Coal')
    marker('chalk',-1.805,-2,1.76)
    box(-1.9,-2,2.71,.18,2.75,.46,'Petrol')
    box(-1.8,-2,2.71,.04,2.66,.39,'Exit')
    label(-1.772,-2,2.71,'LIFEGUARD ON DUTY',.223,'Coal',pi/2)
    box(1.94,-1.7,2.06,.085,2.18,.52,'Milk')
    label(1.89,-1.7,2.06,'NO RUNNING',.29,'Ring',-pi/2)
    box(0,-.44,3.19,3.94,.18,.68,'Petrol',.04)
    label(0,-.54,3.18,'01      L I D O',.48,'Milk')
    for d in [-1,1]:
        x = d*1.35
        collider(x,.4,1.6,1,1.4,'barrier')
        box(x,.4,.535,1,1.4,.07,'Steel')
        wall(x,.4,1.02,.9,1.31,.9,'Milk',.065)
        box(x,.4,.63,.94,1.35,.115,'Petrol')
        box(x,.4,1.43,.98,1.4,.22,'Chrome',.07,'Detail',4)
        box(x,.4,1.55,.996,1.4,.1,'Pink',.046,'Detail',4)
        for t in [-1,1]:
            for k in [-1,1]:
                rod((x+t*.443,.4+k*.64,.55),(x+t*.443,.4+k*.64,.583),.028,'Chrome',6)
        box(x,-.266,1.09,.63,.028,.38,'Steel')
        box(x,-.29,1.09,.59,.028,.34,'Coal')
        for k in [-1,1]:
            rod((x,-.318,1.19),(x+k*.112,-.318,1.075),.024,'Go')
        rod((x,-.318,1.19),(x,-.318,.98),.024,'Go')
        for j in range(3):
            box(x,-.263,.77+j*.037,.51,.016,.014,'Rubber')
        for i,(r,mat) in enumerate([(.21,'Steel'),(.176,'Rubber'),(.152,'Chrome'),(.084,'Steel')]):
            rod((d*(.92-.045*i),.4,1.12),(d*(.87-.045*i),.4,1.12),r,mat,24)
        for angle in [-.36,1.73,3.83]:
            def arm(t):
                return (d*(.8-.51*t),.4+(.1+t*.44)*cos(angle),1.12+(.1+t*.44)*sin(angle))
            rod(arm(0),arm(1),.035)
            rod(arm(.02),arm(.22),.055,'Steel')
            rod(arm(.88),arm(1.04),.041,'Petrol')


def leviathan():
    # Lengthwise folds curl away from the spine. The ends remain outside the bath.
    for side in [0,-1,1]:
        rings = []
        for j in range(141):
            s = j*2-140
            x = 5*sin(s*.083)+1.8*sin(s*.19)
            r = 8.2+1.3*sin(s*.13) if not side else 1.12+.69*cos(s*.28)
            x += side*(9.1+1.9*sin(s*.17+side))
            z = -11 if not side else -7+1.1*sin(s*.22)
            rings.append([(x+r*cos(t*pi/8),s,z+.7*r*sin(t*pi/8)) for t in range(16)])
        strip(rings,'Bone',batch='Undertow')


def assemble():
    groups = defaultdict(list)
    for (batch,radius,count),(vertices,faces,indices) in batches.items():
        mesh = bpy.data.meshes.new(batch)
        mesh.from_pydata(vertices,[],faces)
        for m in materials.values():
            mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index',indices)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
        if radius:
            bmesh.ops.bevel(bm,geom=bm.edges[:],offset=radius,segments=count,
                            affect='EDGES',clamp_overlap=True)
        bm.normal_update()
        for f in bm.faces:
            f.smooth = batch=='Undertow' or count>1
        uv = bm.loops.layers.uv.new('Surface')
        for f in bm.faces:
            axis = max(range(3),key=lambda i:abs(f.normal[i]))
            for loop in f.loops:
                p = loop.vert.co
                a,b = p[axis==0], p[1 if axis==2 else 2]
                loop[uv].uv = (a/1.6,b/1.6)
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(batch,mesh)
        scene.collection.objects.link(obj)
        if indices[0]==names.index('Sky'):
            obj.visible_shadow = False
        groups[batch].append(obj)
    for key,items in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        bpy.context.view_layer.objects.active = items[0]
        for o in items:
            o.select_set(True)
        if len(items)>1:
            bpy.ops.object.join()
        items[0].name = key
        if key=='Roof':
            items[0].visible_shadow = False
    bpy.ops.object.select_all(action='DESELECT')
    for o in letters:
        o.select_set(True)
    bpy.context.view_layer.objects.active = letters[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    bpy.context.object.name = 'Wayfinding'
    bpy.data.objects['Undertow'].hide_render = True


def preview():
    water = material('Water','35c8cd',.046)
    bs = water.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Transmission Weight'].default_value = .74
    bs.inputs['IOR'].default_value = 1.333
    normal = water.node_tree.nodes.new('ShaderNodeNormalMap')
    normal.inputs['Strength'].default_value  = 1.1
    tex = texture(water.node_tree.nodes,'ripple0',True)
    water.node_tree.links.new(tex.outputs[0],normal.inputs[1])
    water.node_tree.links.new(normal.outputs[0],bs.inputs['Normal'])
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,16,-1.52))
    surface = bpy.context.object
    surface.scale = (22,32,3.04)
    surface.data.materials.append(water)
    for uv in surface.data.uv_layers.active.data:
        uv.uv *= 31
    bpy.ops.object.camera_add()
    scene.camera = cam = bpy.context.object
    cam.data.lens = 20
    scene.render.resolution_x,scene.render.resolution_y = 1920,1080
    draft = '--preview' in sys.argv
    scene.render.resolution_percentage = 55 if draft else 100
    scene.cycles.samples = 6 if draft else 36
    scene.cycles.use_denoising = True
    scene.view_settings.look = 'AgX - Medium High Contrast'
    for key,eye,target in [('hall',(1.32,3.66,2.15),(-2,12,1.25)),
                           ('gate',(0,-3.86,1.94),(0,5,1.65))]:
        cam.location = eye
        cam.rotation_euler = (Vector(target)-Vector(eye)).to_track_quat('-Z','Y').to_euler()
        scene.render.filepath = str((cache if draft else previews)/('cycles-'+key+'.png'))
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(surface,do_unlink=True)


hall()
fittings()
entrance()
leviathan()
assemble()
if '--preview' in sys.argv:
    preview()

def bake():
    shell = bpy.data.objects['Bath']
    caps = bpy.data.objects['Caps']
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = shell
    shell.select_set(True)
    mesh = shell.data
    mesh.uv_layers.new(name='Bounce')
    mesh.uv_layers.active_index = 1
    mesh.uv_layers[0].active_render = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=radians(65), island_margin=.0024,
                             margin_method='FRACTION', rotate_method='AXIS_ALIGNED')
    bpy.ops.object.mode_set(mode='OBJECT')
    light = bpy.data.images.new('Bounce',2048,2048,float_buffer=True)
    for mat in materials.values():
        nodes = mat.node_tree.nodes
        node = nodes.new('ShaderNodeTexImage')
        node.image = light
        nodes.active = node
    # Bake the continuous bed, then transfer its affine UVs to the individual
    # bevelled tiles. This keeps hundreds of tiny UV islands out of the atlas.
    caps.hide_render = True
    scene.cycles.samples = 64
    scene.render.bake.margin_type = 'EXTEND'
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT','INDIRECT'},
                        margin=4, uv_layer='Bounce')
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = -2.5
    light.save_render(str(cache/'bounce.png'),scene=scene)
    scene.view_settings.exposure = 0
    scene.view_settings.view_transform = 'AgX'
    caps.hide_render = False
    from mathutils.interpolate import poly_3d_calc
    beds = []
    for f in mesh.polygons:
        if names[f.material_index]=='Mortar' and f.normal.z>.999 and f.area>1:
            coords = [mesh.vertices[i].co for i in f.vertices]
            uvs = [mesh.uv_layers[1].data[i].uv for i in f.loop_indices]
            beds.append((f.center.copy(),coords,uvs))
    assert len(beds)==6
    dest = caps.data.uv_layers.new(name='Bounce')
    mapped = []
    for v in caps.data.vertices:
        p = v.co.copy()
        center,coords,uvs = min(beds,key=lambda item:abs(p.y-item[0].y))
        p.z = center.z
        weights = poly_3d_calc(coords,p)
        # Store once per vertex, then expand to corners below.
        mapped.append(sum((u*w for u,w in zip(uvs,weights)),Vector((0,0))))
    for loop in caps.data.loops:
        dest.data[loop.index].uv = mapped[loop.vertex_index]
    mesh.uv_layers.active_index = 0
    caps.data.uv_layers.active_index = 0


def export():
    # WebP and packed ORM are attached by pack.mjs. Keep the emission nodes.
    for m in materials.values():
        if 'finish' in m:
            m.use_nodes = False
    bpy.ops.export_scene.gltf(filepath=str(cache/'shell.glb'),export_extras=True,
                              export_format='GLB',export_image_format='NONE')


if '--preview' not in sys.argv:
    bake()
    preview()
    export()
