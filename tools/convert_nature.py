"""Makes light game versions of the Poly Haven rocks and plants: public/assets/nature/<id>.glb"""
import bpy, os
R = os.path.abspath('public/assets'); os.makedirs(R + '/nature', exist_ok=True)
for n, cap in (('rock_07', 1100), ('rock_09', 1100), ('fern_02', 1500), ('shrub_02', 2500), ('shrub_04', 2500), ('street_lamp_01', 3000)):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'assets-src/models/{n}/{n}.gltf')
    ms = [o for o in bpy.data.objects if o.type == 'MESH']; t = lambda o: sum(p.loop_total - 2 for p in o.data.polygons)
    if n.startswith(('shrub', 'fern')): ms = sorted(ms, key=t)[-1:]  # one plant from the set
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.parent = None; bpy.ops.object.transform_apply(); full = t(o)
    xs = [v.co for v in o.data.vertices]; cx = (min(v.x for v in xs) + max(v.x for v in xs)) / 2; cy = (min(v.y for v in xs) + max(v.y for v in xs)) / 2; z = min(v.z for v in xs)
    for v in o.data.vertices: v.co.x -= cx; v.co.y -= cy; v.co.z -= z
    if full > cap: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = cap / full; bpy.ops.object.modifier_apply(modifier='d')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{R}/nature/{n}.glb', export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=80)
    print('@@', n, full, t(o), [round(d, 2) for d in o.dimensions], [m.name for m in o.data.materials])
