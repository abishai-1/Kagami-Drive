"""Turns a car model into game-ready GLBs: nose along +Z, real size, wheels split off, plus a lighter version.
blender -b --factory-startup --disable-autoexec --python tools/convert_car.py -- OUTDIR id|length|nose|path ..."""
import bpy, sys, os, json, time
import numpy as np
from mathutils import Matrix
args = sys.argv[sys.argv.index('--') + 1:]; OUT = args[0]
ANG = {'-y': 0, '+y': 180, '+x': -90, '-x': 90}

def only(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def tris(o): return int(sum(p.loop_total - 2 for p in o.data.polygons))

def coords(me):
    a = np.empty(len(me.vertices) * 3, np.float32); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)

def islands(me, co):
    """Connected-part label per vertex, ignoring split seams."""
    _, inv = np.unique(np.round(co / (np.ptp(co, axis=0).max() * 1e-4)).astype(np.int64), axis=0, return_inverse=True); inv = inv.ravel()
    e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = inv[e.reshape(-1, 2)]
    lab = np.arange(inv.max() + 1)
    while True:
        m = np.minimum(lab[e[:, 0]], lab[e[:, 1]]); new = lab.copy()
        np.minimum.at(new, lab[e[:, 0]], m); np.minimum.at(new, lab[e[:, 1]], m); new = new[new]
        if np.array_equal(new, lab): return np.unique(lab[inv], return_inverse=True)[1].ravel()
        lab = new

def bounds(co, lab):
    n = lab.max() + 1; lo = np.full((n, 3), 1e9); hi = -lo
    np.minimum.at(lo, lab, co); np.maximum.at(hi, lab, co); return lo, hi

def convert(cid, length, nose, path):
    t0 = time.time(); bpy.ops.wm.read_factory_settings(use_empty=True)
    if path.lower().endswith('.fbx'): bpy.ops.import_scene.fbx(filepath=path)
    else: bpy.ops.wm.usd_import(filepath=path)
    ms = [o for o in bpy.context.scene.objects if o.type == 'MESH' and len(o.data.polygons)]
    for o in ms:
        w = o.matrix_world.copy(); o.data = o.data.copy(); o.modifiers.clear(); o.parent = None
        o.data.transform(w); o.matrix_world = Matrix.Identity(4)
        if w.determinant() < 0: o.data.flip_normals()
        uv = o.data.uv_layers
        if uv:
            for i, l in enumerate(uv): l.name = 'tmp%d' % i
            act = next((l for l in uv if l.active_render), uv[0]); act.name = 'UVMap'
            for n in [l.name for l in uv if l.name != 'UVMap']: uv.remove(uv[n])
    for o in [o for o in bpy.context.scene.objects if o not in ms]: bpy.data.objects.remove(o)
    only(ms)
    if len(ms) > 1: bpy.ops.object.join()
    car = bpy.context.view_layer.objects.active; me = car.data
    me.transform(Matrix.Rotation(np.radians(ANG[nose]), 4, 'Z')); co = coords(me)
    # Drop fake ground shadows and lettering: big parts with no height at the bottom.
    lab = islands(me, co); lo, hi = bounds(co, lab); s = hi - lo; H = np.ptp(co[:, 2])
    flat = (s[:, 2] < H * .012) & (lo[:, 2] < co[:, 2].min() + H * .04)
    keep = ~flat[lab]
    k = length / np.ptp(co[keep, 1])
    mid = (co[keep].max(0) + co[keep].min(0)) / 2
    me.transform(Matrix.Scale(k, 4) @ Matrix.Translation((-mid[0], -mid[1], -co[keep][:, 2].min())))
    co = coords(me); lo, hi = bounds(co, lab); s = hi - lo; c = (lo + hi) / 2
    # Tyres: round from the side, thin, resting near the ground.
    ok = (s[:, 1] > .45) & (s[:, 1] < 1.1) & (abs(s[:, 1] / np.maximum(s[:, 2], 1e-6) - 1) < .08) & (s[:, 0] < .55) & (lo[:, 2] < .14)
    group = np.zeros(lab.max() + 1, np.int32); wheels = []
    for i, (sx, sy) in enumerate([(1, -1), (-1, -1), (1, 1), (-1, 1)]):
        q = np.where(ok & (c[:, 0] * sx > .3) & (c[:, 1] * sy > .4))[0]
        if not len(q): continue
        t = q[np.argmax(s[q, 1])]; r = s[t, 1] / 2; w0, w1 = lo[t, 0] - .09, hi[t, 0] + .09
        cor = np.maximum(abs(lo[:, 1:] - c[t, 1:]), abs(hi[:, 1:] - c[t, 1:])).max(1)
        inside = (cor < r * 1.04) & (lo[:, 0] > w0) & (hi[:, 0] < w1) & (group == 0) & ~flat
        group[inside] = i + 1; wheels.append(dict(i=i, r=float(r), p=[float(c[t, 0]), float(c[t, 1]), float(c[t, 2])]))
    group[flat] = 9
    fv = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_start', fv)
    lv = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', lv); fg = group[lab[lv[fv]]]
    parts = {}
    for g in (9, 1, 2, 3, 4):
        if not (fg == g).any(): continue
        me = car.data; a = np.empty(len(me.polygons), np.int32); me.attributes['g'].data.foreach_get('value', a) if 'g' in me.attributes else None
        if 'g' not in me.attributes:
            me.attributes.new('g', 'INT', 'FACE').data.foreach_set('value', fg); a = fg
        only([car]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_mode(type='FACE'); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        car.data.polygons.foreach_set('select', a == g); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT')
        new = [o for o in bpy.context.selected_objects if o != car][0]
        if g == 9: bpy.data.objects.remove(new)
        else: parts[g] = new
    car.name = 'body'
    for w in wheels:
        o = parts[w['i'] + 1]; o.name = 'wheel%d' % w['i']; o.data.transform(Matrix.Translation([-v for v in w['p']])); o.location = w['p']
    objs = [car] + list(parts.values())
    for o in objs:
        if 'g' in o.data.attributes: o.data.attributes.remove(o.data.attributes['g'])
        only([o]); bpy.ops.object.material_slot_remove_unused()
    area = {}
    for p in car.data.polygons:
        m = car.data.materials[p.material_index] if car.data.materials else None; n = m.name if m else '-'; area[n] = area.get(n, 0) + p.area
    for im in bpy.data.images:
        if im.size[0] and max(im.size) > 1024:
            f = 1024 / max(im.size); im.scale(max(1, int(im.size[0] * f)), max(1, int(im.size[1] * f)))
    full = sum(map(tris, objs)); counts = []
    for suffix, cap in (('', 95000), ('_lo', 24000)):
        n = sum(map(tris, objs))
        if n > cap:
            for o in objs:
                only([o]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=.0004); bpy.ops.object.mode_set(mode='OBJECT')
                m = o.modifiers.new('d', 'DECIMATE'); m.ratio = cap / n; bpy.ops.object.modifier_apply(modifier='d')
                bpy.ops.object.shade_smooth_by_angle(angle=.6)
        counts.append(sum(map(tris, objs))); only(objs)
        bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, cid + suffix + '.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=82, export_animations=False, export_yup=True)
    b = coords(car.data)
    info = dict(id=cid, size=[round(float(v), 2) for v in np.ptp(b, axis=0)], wheels=[dict(r=round(w['r'], 3), p=[round(v, 3) for v in w['p']]) for w in wheels],
        wt=[tris(parts[w['i'] + 1]) for w in wheels], tris=[full] + counts, mats=sorted(((n[:40], round(a, 1)) for n, a in area.items()), key=lambda x: -x[1])[:7], secs=round(time.time() - t0))
    print('@@', json.dumps(info), flush=True)

for a in args[1:]:
    cid, length, nose, path = a.split('|')
    try: convert(cid, float(length), nose, path)
    except Exception as e:
        import traceback; print('@@ FAIL', cid, traceback.format_exc()[-500:].replace('\n', ' / '), flush=True)
