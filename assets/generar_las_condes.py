import bpy
from mathutils import Vector

# ==============================================================================
# Script Blender + Blosm: Comuna de Las Condes (eje urbano a escala)
# Diferencia edificios (separados) y calles (Mesh 'calles') sobre base_suelo.
# ==============================================================================

MIN_LAT = -33.430
MAX_LAT = -33.388
MIN_LON = -70.608
MAX_LON = -70.515


def limpiar_escena():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for col in list(bpy.data.collections):
        if col.users == 0:
            bpy.data.collections.remove(col)


def crear_material(nombre, color_rgba, roughness=0.85):
    mat = bpy.data.materials.get(nombre)
    if mat is None:
        mat = bpy.data.materials.new(name=nombre)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color_rgba
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def importar_blosm():
    scene = bpy.context.scene
    if not hasattr(scene, "blosm"):
        raise RuntimeError("Activa el addon 'blosm' en Edit > Preferences > Add-ons.")

    blosm = scene.blosm
    blosm.dataType = 'osm'
    blosm.osmSource = 'server'
    if hasattr(blosm, "mode"):
        blosm.mode = '3Dsimple'
    blosm.minLat = MIN_LAT
    blosm.maxLat = MAX_LAT
    blosm.minLon = MIN_LON
    blosm.maxLon = MAX_LON

    if hasattr(blosm, "singleObject"):
        blosm.singleObject = False
    if hasattr(blosm, "buildings"):
        blosm.buildings = True
    if hasattr(blosm, "highways"):
        blosm.highways = True
    if hasattr(blosm, "water"):
        blosm.water = False
    if hasattr(blosm, "forests"):
        blosm.forests = False
    if hasattr(blosm, "vegetation"):
        blosm.vegetation = False

    area_3d = next((a for a in bpy.context.screen.areas if a.type == 'VIEW_3D'), None)
    if area_3d is not None:
        region_win = next((r for r in area_3d.regions if r.type == 'WINDOW'), None)
        with bpy.context.temp_override(
            window=bpy.context.window, area=area_3d, region=region_win
        ):
            bpy.ops.blosm.import_data()
    else:
        bpy.ops.blosm.import_data()


def diferenciar_edificios_y_calles():
    mat_edificio = crear_material("Mat_Edificio_LC", (0.86, 0.85, 0.82, 1.0), roughness=0.8)
    mat_calle = crear_material("Mat_Calle_LC", (0.14, 0.14, 0.16, 1.0), roughness=0.95)

    objetos_calles = []
    for obj in list(bpy.data.objects):
        nombre_low = obj.name.lower()
        if any(k in nombre_low for k in ("highway", "road", "street", "way", "calle")):
            if obj.type == 'CURVE':
                bpy.ops.object.select_all(action='DESELECT')
                obj.select_set(True)
                bpy.context.view_layer.objects.active = obj
                bpy.ops.object.convert(target='MESH')
            if obj.type == 'MESH':
                obj.data.materials.clear()
                obj.data.materials.append(mat_calle)
                objetos_calles.append(obj)
        elif obj.type == 'MESH':
            obj.data.materials.clear()
            obj.data.materials.append(mat_edificio)

    if len(objetos_calles) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objetos_calles:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objetos_calles[0]
        bpy.ops.object.join()
        objetos_calles[0].name = "calles"
    elif len(objetos_calles) == 1:
        objetos_calles[0].name = "calles"


def crear_base_suelo():
    min_x, min_y = float('inf'), float('inf')
    max_x, max_y = float('-inf'), float('-inf')
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            for v in obj.bound_box:
                wv = obj.matrix_world @ Vector(v)
                min_x, max_x = min(min_x, wv.x), max(max_x, wv.x)
                min_y, max_y = min(min_y, wv.y), max(max_y, wv.y)

    if min_x == float('inf'):
        return

    cx = (min_x + max_x) / 2.0
    cy = (min_y + max_y) / 2.0
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(cx, cy, -0.15))
    base = bpy.context.active_object
    base.name = "base_suelo"
    base.scale = ((max_x - min_x) + 100.0, (max_y - min_y) + 100.0, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    base.data.materials.append(crear_material("Mat_Base_Suelo_LC", (0.06, 0.06, 0.07, 1.0), 0.95))


def main():
    diferenciar_edificios_y_calles()
    crear_base_suelo()
    print("Las Condes generada: edificios y calles diferenciados a escala.")


if __name__ == "__main__":
    main()
