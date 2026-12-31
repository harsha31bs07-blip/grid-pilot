"""Lights the cloud of tools/cloud.py from a dim, wide sky with a high moon: blender -b --factory-startup -P tools/cloud.blend.py -- <cloud.npy> <out.png>"""
import math, sys
import bpy, numpy as np
from mathutils import Vector

src, out = sys.argv[sys.argv.index("--") + 1 :][:2]
h = np.load(src)[0]
N = h.shape[0]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
xs, ys = np.meshgrid((np.arange(N) + 0.5) / N * 2 - 1, 1 - (np.arange(N) + 0.5) / N * 2)
co = np.stack([xs, ys, h * 0.34], 2).reshape(-1, 3).astype(np.float32)
i = np.arange(N * N).reshape(N, N)
quads = np.stack([i[:-1, :-1], i[1:, :-1], i[1:, 1:], i[:-1, 1:]], 2).reshape(-1, 4)
me = bpy.data.meshes.new("cloud")
me.vertices.add(len(co)); me.vertices.foreach_set("co", co.ravel())
me.loops.add(quads.size); me.loops.foreach_set("vertex_index", quads.ravel().astype(np.int32))
me.polygons.add(len(quads)); me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
me.update(calc_edges=True); me.shade_smooth()
ob = bpy.data.objects.new("cloud", me); scene.collection.objects.link(ob)
m = bpy.data.materials.new("vapour"); m.use_nodes = True
b = m.node_tree.nodes["Principled BSDF"]
b.inputs["Base Color"].default_value = (0.9, 0.9, 0.9, 1); b.inputs["Roughness"].default_value = 1; b.inputs["Specular IOR Level"].default_value = 0
b.inputs["Subsurface Weight"].default_value = 0.6; b.inputs["Subsurface Radius"].default_value = (1, 1, 1); b.inputs["Subsurface Scale"].default_value = 0.02
me.materials.append(m)
sun = bpy.data.lights.new("moon", "SUN"); sun.energy = 1.1; sun.angle = math.radians(40)
so = bpy.data.objects.new("moon", sun); so.rotation_euler = Vector((0.0, 0.0, -1)).to_track_quat("-Z", "Y").to_euler(); scene.collection.objects.link(so)
world = bpy.data.worlds.new("sky"); world.use_nodes = True; scene.world = world
world.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1); world.node_tree.nodes["Background"].inputs[1].default_value = 0.55
cam = bpy.data.cameras.new("up"); cam.type = "ORTHO"; cam.ortho_scale = 2
c_ = bpy.data.objects.new("up", cam); c_.location = (0, 0, 5); scene.collection.objects.link(c_); scene.camera = c_
r = scene.render; r.engine = "CYCLES"; r.resolution_x = r.resolution_y = N; r.resolution_percentage = 100
r.image_settings.file_format = "PNG"; r.image_settings.color_mode = "BW"; r.image_settings.color_depth = "16"; r.filepath = out
scene.view_settings.view_transform = "Standard"
c = scene.cycles; c.samples = 40; c.use_denoising = True; c.max_bounces = 6
p = bpy.context.preferences.addons["cycles"].preferences
p.compute_device_type = "OPTIX"; p.get_devices()
for d in p.devices: d.use = d.type == "OPTIX"
c.device = "GPU"
bpy.ops.render.render(write_still=True)
