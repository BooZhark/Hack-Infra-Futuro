import bpy
from mathutils import Vector

# ==============================================================================
# Script Blender + Blosm: Plaza Ñuñoa
# Ejecutar desde el Scripting workspace de Blender (con el addon Blosm activo)
# ==============================================================================

# Coordenadas del cuadrante Plaza Ñuñoa
MIN_LAT = -33.4576
MAX_LAT = -33.4545
MIN_LON = -70.5958
MAX_LON = -70.5916
CENTER_LAT = -33.45608
CENTER_LON = -70.59371


def limpiar_escena():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for col in list(bpy.data.collections):
        if col.users == 0:
            bpy.data.collections.remove(col)


def configurar_e_importar_blosm():
    scene = bpy.context.scene
    if not hasattr(scene, "blosm"):
        raise RuntimeError(
            "El addon 'blosm' no está activo. Actívalo en Edit > Preferences > Add-ons."
        )

    blosm = scene.blosm
    blosm.dataType = 'osm'
    blosm.osmSource = 'file'
    blosm.osmFilepath = "/home/seba/Repositorios/Hack-Infra-Futuro/assets/plaza_nunoa.osm"
    blosm.minLat = MIN_LAT
    blosm.maxLat = MAX_LAT
    blosm.minLon = MIN_LON
    blosm.maxLon = MAX_LON

    # Dejar edificios separados (desmarcar Import as single object)
    if hasattr(blosm, "singleObject"):
        blosm.singleObject = False

    # Capas a importar
    if hasattr(blosm, "buildings"):
        blosm.buildings = True
    if hasattr(blosm, "highways"):
        blosm.highways = True
    if hasattr(blosm, "water"):
        blosm.water = False
    if hasattr(blosm, "forests"):
        blosm.forests = True
    if hasattr(blosm, "vegetation"):
        blosm.vegetation = True

    # Importar desde OpenStreetMap
    bpy.ops.blosm.import_data()


def eliminar_duplicados_malla(obj):
    if obj.type != 'MESH':
        return
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.001)
    bpy.ops.object.mode_set(mode='OBJECT')


def convertir_calles_a_mesh():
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
                eliminar_duplicados_malla(obj)
                objetos_calles.append(obj)

    if len(objetos_calles) > 1:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objetos_calles:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objetos_calles[0]
        bpy.ops.object.join()
        objetos_calles[0].name = "calles"
    elif len(objetos_calles) == 1:
        objetos_calles[0].name = "calles"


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


def calcular_bounds_xy():
    min_x, min_y = float('inf'), float('inf')
    max_x, max_y = float('-inf'), float('-inf')
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            for v in obj.bound_box:
                world_v = obj.matrix_world @ Vector(v)
                min_x = min(min_x, world_v.x)
                min_y = min(min_y, world_v.y)
                max_x = max(max_x, world_v.x)
                max_y = max(max_y, world_v.y)
    if min_x == float('inf'):
        return -200.0, 200.0, -200.0, 200.0
    return min_x, max_x, min_y, max_y


def crear_base_suelo_y_plaza():
    min_x, max_x, min_y, max_y = calcular_bounds_xy()
    cx = (min_x + max_x) / 2.0
    cy = (min_y + max_y) / 2.0
    ancho = (max_x - min_x) + 40.0
    largo = (max_y - min_y) + 40.0

    # Plano oscuro abajo (base_suelo), bajado en Z (-0.15m) para evitar z-fighting
    # (Nota: en GLB/Three.js el eje Z de Blender pasa a ser Y)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(cx, cy, -0.15))
    base = bpy.context.active_object
    base.name = "base_suelo"
    base.scale = (ancho, largo, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mat_suelo = crear_material("Mat_Base_Suelo", (0.04, 0.04, 0.05, 1.0), roughness=0.95)
    base.data.materials.append(mat_suelo)

    # Plaza verde al centro nombrada exactamente plaza_nunoa
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(cx, cy, -0.02))
    plaza = bpy.context.active_object
    plaza.name = "plaza_nunoa"
    # Tamaño aproximado de Plaza Ñuñoa (~110m x 95m)
    plaza.scale = (110.0, 95.0, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mat_plaza = crear_material("Mat_Plaza_Nunoa", (0.08, 0.42, 0.18, 1.0), roughness=0.9)
    plaza.data.materials.append(mat_plaza)


def main():
    limpiar_escena()
    configurar_e_importar_blosm()

    # Limpiar duplicados en edificios importados
    for obj in list(bpy.data.objects):
        if obj.type == 'MESH':
            eliminar_duplicados_malla(obj)

    convertir_calles_a_mesh()
    crear_base_suelo_y_plaza()
    print("Plaza Ñuñoa generada correctamente. Exporta como File > Export > glTF 2.0 (.glb).")


if __name__ == "__main__":
    main()
