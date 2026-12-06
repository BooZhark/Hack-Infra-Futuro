import bpy
import bmesh
import json
import math

# ==============================================================================
# Script Blender: Mapa esquemático 3D de la Región Metropolitana (52 comunas)
# Crea cada comuna como un MESH separado + un terreno base con relieve mínimo.
# ==============================================================================

GEOJSON_PATH = "/home/seba/Repositorios/Hack-Infra-Futuro/assets/rm_comunas.geojson"
CENTER_LON = -70.65
CENTER_LAT = -33.45
# Escala: ~1 unidad = 1 km
KM_PER_DEG_LAT = 111.32
KM_PER_DEG_LON = 111.32 * math.cos(math.radians(CENTER_LAT))


def limpiar_escena():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)


def lonlat_a_xy(lon, lat):
    x = (lon - CENTER_LON) * KM_PER_DEG_LON
    y = (lat - CENTER_LAT) * KM_PER_DEG_LAT
    return x, y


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


def crear_malla_poligono(nombre, anillos, altura=0.8, mat=None):
    mesh = bpy.data.meshes.new(nombre)
    obj = bpy.data.objects.new(nombre, mesh)
    bpy.context.scene.collection.objects.link(obj)

    bm = bmesh.new()
    for anillo in anillos:
        # Simplificar ligeramente puntos muy cercanos para mantener baja resolución
        pts = []
        for lon, lat in anillo:
            x, y = lonlat_a_xy(lon, lat)
            if not pts or math.hypot(x - pts[-1][0], y - pts[-1][1]) > 0.15:
                pts.append((x, y))
        if len(pts) < 3:
            continue
        if math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 0.05:
            pts.pop()
        if len(pts) < 3:
            continue

        verts_base = [bm.verts.new((x, y, 0.0)) for x, y in pts]
        try:
            face = bm.faces.new(verts_base)
        except ValueError:
            continue

        # Extruir volumen básico de la comuna
        res = bmesh.ops.extrude_face_region(bm, geom=[face])
        verts_top = [ele for ele in res["geom"] if isinstance(ele, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, verts=verts_top, vec=(0.0, 0.0, altura))

    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()

    if mat:
        obj.data.materials.append(mat)
    return obj


def crear_terreno_aproximado(min_x, max_x, min_y, max_y):
    cx = (min_x + max_x) / 2.0
    cy = (min_y + max_y) / 2.0
    ancho = (max_x - min_x) + 30.0
    largo = (max_y - min_y) + 30.0

    bpy.ops.mesh.primitive_grid_add(
        x_subdivisions=36,
        y_subdivisions=36,
        size=1.0,
        location=(cx, cy, -0.35),
    )
    terreno = bpy.context.active_object
    terreno.name = "terreno_rm"
    terreno.scale = (ancho, largo, 1.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # Relieve mínimo aproximado: más alto hacia el este (Cordillera de los Andes)
    for v in terreno.data.vertices:
        nx = (v.co.x - min_x) / max(1.0, (max_x - min_x))
        ny = (v.co.y - min_y) / max(1.0, (max_y - min_y))
        cordillera = max(0.0, nx - 0.55) ** 2 * 14.0
        ondulacion = 0.35 * math.sin(nx * 6.0) * math.cos(ny * 5.0)
        v.co.z = -0.35 + cordillera + ondulacion

    mat_terreno = crear_material("Mat_Terreno_RM", (0.88, 0.86, 0.82, 1.0), roughness=0.95)
    terreno.data.materials.append(mat_terreno)


def main():
    limpiar_escena()

    with open(GEOJSON_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    mat_comuna = crear_material("Mat_Comuna_RM", (0.76, 0.35, 0.25, 1.0), roughness=0.8)

    min_x, min_y = float("inf"), float("inf")
    max_x, max_y = float("-inf"), float("-inf")

    for feat in data["features"]:
        props = feat.get("properties", {})
        nombre = props.get("Comuna", "Comuna")
        geom = feat.get("geometry", {})
        gtype = geom.get("type")
        coords = geom.get("coordinates", [])

        anillos = []
        if gtype == "Polygon":
            anillos = [coords[0]]
        elif gtype == "MultiPolygon":
            anillos = [poly[0] for poly in coords]

        for anillo in anillos:
            for lon, lat in anillo:
                x, y = lonlat_a_xy(lon, lat)
                min_x, max_x = min(min_x, x), max(max_x, x)
                min_y, max_y = min(min_y, y), max(max_y, y)

        crear_malla_poligono(nombre, anillos, altura=0.8, mat=mat_comuna)

    crear_terreno_aproximado(min_x, max_x, min_y, max_y)
    print(f"RM generada: {len(data['features'])} comunas separadas + terreno_rm.")


if __name__ == "__main__":
    main()
