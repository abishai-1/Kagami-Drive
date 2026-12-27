"""Makes lightweight versions of the Max Hay buildings: public/assets/buildings/<name>.glb (used close up; plain towers stand in at a distance)."""
import bpy, sys, os, json
import numpy as np
from mathutils import Matrix
a = sys.argv[sys.argv.index('--') + 1:]; OUT, part = a[0], int(a[1])
bpy.ops.wm.open_mainfile(filepath='D:/Assets/Buildings/Max Hay Free Buildings Pack/Free Buildings Pack.blend', use_scripts=False, load_ui=False)
obs = sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name)
obs = [o for o in obs if o.name in ('HK Building 2', 'HK Building 3', 'HK Building 4', 'Regular Tall Building', 'Office Building Short')][part::3]
names = [o.name for o in obs]
for im in bpy.data.images:
    if im.size[0] and max(im.size) > 1024: f = 1024 / max(im.size); im.scale(int(im.size[0] * f), int(im.size[1] * f))
tris = lambda o: sum(p.loop_total - 2 for p in o.data.polygons)
for n in names:
    src = bpy.data.objects[n]; me = bpy.data.meshes.new_from_object(src.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.transform(src.matrix_world); o = bpy.data.objects.new('b', me); bpy.context.scene.collection.objects.link(o)
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
    co = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); lo, hi = co.min(0), co.max(0)
    me.transform(Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]))); full = tris(o); out = []
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.002); bpy.ops.object.mode_set(mode='OBJECT')
    for suf, cap in (('', 1e9),):  # flat areas are simplified, shapes are kept
        m = o.modifiers.new('p', 'DECIMATE'); m.decimate_type = 'DISSOLVE'; m.angle_limit = .02; m.delimit = {'MATERIAL'}; bpy.ops.object.modifier_apply(modifier='p')
        t = tris(o)
        if t > cap: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = cap / t; bpy.ops.object.modifier_apply(modifier='d')
        bpy.ops.object.shade_flat(); out.append(tris(o))
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, n.lower().replace(' ', '_') + suf + '.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=80, export_animations=False, export_yup=True)
    print('@@', json.dumps(dict(n=n, size=[round(float(v), 1) for v in hi - lo], full=full, tris=out, mats=[m.name for m in o.data.materials if m])), flush=True)
