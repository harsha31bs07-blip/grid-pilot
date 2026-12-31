"""India's relief in moonlight, seen straight from above: blender -b --factory-startup -P tools/relief.blend.py -- <heights.npy> <out.png> [half]
A real surface, lit in Cycles: a low moon in the south-west with soft shadows, and a dim sky that leaves the valleys dark."""
import math, sys
import bpy, numpy as np

src, out = sys.argv[sys.argv.index("--") + 1 :][:2]
h = np.load(src).astype(np.float32)
if "half" in sys.argv:
    h = h.reshape(h.shape[0] // 2, 2, h.shape[1] // 2, 2).mean((1, 3))  # 1792 x 1664, for phones and the first moment
H, W = h.shape
UNIT = W / 6.5  # points in one unit of length
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# low hills count more than their height, or the Ghats vanish beside the Himalaya
z = (h / 8848) ** 0.72 * 0.62
xs, ys = np.meshgrid((np.arange(W) + 0.5) / UNIT, (H - np.arange(H) - 0.5) / UNIT)
co = np.stack([xs, ys, z], 2).reshape(-1, 3)
i = np.arange(W * H).reshape(H, W)
quads = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], 2).reshape(-1, 4)
me = bpy.data.meshes.new("india")
me.vertices.add(len(co)); me.vertices.foreach_set("co", co.ravel())
me.loops.add(quads.size); me.loops.foreach_set("vertex_index", quads.ravel().astype(np.int32))
me.polygons.add(len(quads)); me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
me.update(calc_edges=True); me.shade_smooth()
ob = bpy.data.objects.new("india", me); scene.collection.objects.link(ob)
m = bpy.data.materials.new("clay"); m.use_nodes = True
b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (0.72, 0.72, 0.72, 1); b.inputs["Roughness"].default_value = 0.9; b.inputs["Specular IOR Level"].default_value = 0.1
me.materials.append(m)
sun = bpy.data.lights.new("moon", "SUN"); sun.energy = 3.1; sun.angle = math.radians(9)
so = bpy.data.objects.new("moon", sun); scene.collection.objects.link(so)
# from the south-west: the page looks at India from the south, so the wall of the Himalaya stands in the light
from mathutils import Vector
so.rotation_euler = Vector((1, 0.62, -0.72)).to_track_quat("-Z", "Y").to_euler()
world = bpy.data.worlds.new("sky"); world.use_nodes = True; scene.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); world.node_tree.nodes["Background"].inputs[1].default_value = 0.42
cam = bpy.data.cameras.new("up"); cam.type = "ORTHO"; cam.ortho_scale = max(W, H) / UNIT
co_ = bpy.data.objects.new("up", cam); co_.location = (W / UNIT / 2, H / UNIT / 2, 5); scene.collection.objects.link(co_); scene.camera = co_
r = scene.render; r.engine = "CYCLES"; r.resolution_x, r.resolution_y, r.resolution_percentage = W, H, 100
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "BW"; r.image_settings.color_depth = "16"; r.filepath = out
scene.view_settings.view_transform = "Standard"
c = scene.cycles; c.samples = 32; c.use_denoising = True; c.max_bounces = 4
p = bpy.context.preferences.addons["cycles"].preferences
for kind in ("OPTIX", "CUDA"):
    try:
        p.compute_device_type = kind; p.get_devices()
        for d in p.devices: d.use = d.type == kind
        c.device = "GPU"; break
    except TypeError: pass
bpy.ops.render.render(write_still=True)
