import bpy
import bmesh
import json
import math

# ==============================================================================
# Script Blender (sin Blosm): Recorte exacto de la Comuna de Las Condes
# Extrae el polígono oficial de Las Condes desde rm_comunas.geojson a escala.
# ==============================================================================

GEOJSON_PATH = "/home/seba/Repositorios/Hack-Infra-Futuro/assets/rm_comunas.geojson"
CALLES_JSON_PATH = "/home/seba/Repositorios/Hack-Infra-Futuro/assets/las_condes_calles.json"
SAT_IMAGE_PATH = "/home/seba/Repositorios/Hack-Infra-Futuro/assets/las_condes_satelite.png"
CENTER_LON = -70.56
CENTER_LAT = -33.41
# Escala: 1 unidad = 100 metros (10 unidades = 1 km) para buena precisión
UNITS_PER_DEG_LAT = 1113.2
UNITS_PER_DEG_LON = 1113.2 * math.cos(math.radians(CENTER_LAT))

# Límites exactos de los tiles z=14 (x=4978..4986, y=9804..9811) de las_condes_satelite.png
TILE_Z = 14
TILE_X0, TILE_X1 = 4978, 4986
TILE_Y0, TILE_Y1 = 9804, 9811


def limpiar_escena():
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)


def lonlat_a_xy(lon, lat):
    return (lon - CENTER_LON) * UNITS_PER_DEG_LON, (lat - CENTER_LAT) * UNITS_PER_DEG_LAT


def xy_a_uv(x, y):
    lon = CENTER_LON + (x / UNITS_PER_DEG_LON)
    lat = CENTER_LAT + (y / UNITS_PER_DEG_LAT)
    n = 2.0 ** TILE_Z
    xt = (lon + 180.0) / 360.0 * n
    yt = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
    u = (xt - TILE_X0) / (TILE_X1 - TILE_X0 + 1)
    v = 1.0 - ((yt - TILE_Y0) / (TILE_Y1 - TILE_Y0 + 1))
    return u, v


def crear_material_satelital(nombre, img_path):
    mat = bpy.data.materials.get(nombre)
    if mat is None:
        mat = bpy.data.materials.new(name=nombre)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(img_path, check_existing=True)
    if bsdf:
        bsdf.inputs["Roughness"].default_value = 0.9
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def crear_calles_separadas():
    with open(CALLES_JSON_PATH, "r", encoding="utf-8") as f:
        cdata = json.load(f)

    # Agrupar tramos por nombre de calle
    calles_por_nombre = {}
    for el in cdata.get("elements", []):
        if el.get("type") != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        nombre = tags.get("name") or f"Calle_{tags.get('highway', 'via')}"
        calles_por_nombre.setdefault(nombre, []).append(el["geometry"])

    mat_calle = bpy.data.materials.get("Mat_Calle_LC")
    if mat_calle is None:
        mat_calle = bpy.data.materials.new(name="Mat_Calle_LC")
        mat_calle.use_nodes = True
        bsdf = mat_calle.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (0.95, 0.95, 0.95, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.7

    for nombre, tramos in calles_por_nombre.items():
        mesh = bpy.data.meshes.new(nombre)
        obj = bpy.data.objects.new(nombre, mesh)
        bpy.context.scene.collection.objects.link(obj)
        bm = bmesh.new()

        for geom in tramos:
            pts = [lonlat_a_xy(pt["lon"], pt["lat"]) for pt in geom]
            if len(pts) < 2:
                continue
            ancho = 0.08  # ~8 metros en escala 1u = 100m
            for i in range(len(pts) - 1):
                x0, y0 = pts[i]
                x1, y1 = pts[i + 1]
                dx, dy = x1 - x0, y1 - y0
                dist = math.hypot(dx, dy)
                if dist < 1e-5:
                    continue
                nx, ny = -dy / dist * ancho, dx / dist * ancho
                v1 = bm.verts.new((x0 - nx, y0 - ny, 0.52))
                v2 = bm.verts.new((x0 + nx, y0 + ny, 0.52))
                v3 = bm.verts.new((x1 + nx, y1 + ny, 0.52))
                v4 = bm.verts.new((x1 - nx, y1 - ny, 0.52))
                try:
                    bm.faces.new((v1, v2, v3, v4))
                except ValueError:
                    pass

        bm.normal_update()
        bm.to_mesh(mesh)
        bm.free()
        obj.data.materials.append(mat_calle)

    print(f"Calles separadas creadas: {len(calles_por_nombre)}")


def main():
    limpiar_escena()

    with open(GEOJSON_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    feat = next(
        (ft for ft in data["features"] if ft.get("properties", {}).get("Comuna") == "Las Condes"),
        None,
    )
    if not feat:
        raise RuntimeError("No se encontró 'Las Condes' en rm_comunas.geojson")

    geom = feat["geometry"]
    gtype = geom["type"]
    coords = geom["coordinates"]
    anillos = [coords[0]] if gtype == "Polygon" else [p[0] for p in coords]

    mesh = bpy.data.meshes.new("Las_Condes_Recorte")
    obj = bpy.data.objects.new("Las_Condes_Recorte", mesh)
    bpy.context.scene.collection.objects.link(obj)

    bm = bmesh.new()
    for anillo in anillos:
        pts = [lonlat_a_xy(lon, lat) for lon, lat in anillo]
        if len(pts) > 3 and math.hypot(pts[0][0] - pts[-1][0], pts[0][1] - pts[-1][1]) < 0.01:
            pts.pop()
        if len(pts) < 3:
            continue
        verts = [bm.verts.new((x, y, 0.0)) for x, y in pts]
        try:
            face = bm.faces.new(verts)
            res = bmesh.ops.extrude_face_region(bm, geom=[face])
            vtop = [e for e in res["geom"] if isinstance(e, bmesh.types.BMVert)]
            bmesh.ops.translate(bm, verts=vtop, vec=(0.0, 0.0, 0.5))
        except ValueError:
            continue

    bm.normal_update()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for face in bm.faces:
        for loop in face.loops:
            co = loop.vert.co
            loop[uv_layer].uv = xy_a_uv(co.x, co.y)
    bm.to_mesh(mesh)
    bm.free()

    obj.data.materials.append(crear_material_satelital("Mat_Las_Condes_Sat", SAT_IMAGE_PATH))
    crear_calles_separadas()
    print("Recorte exacto de Las Condes con textura satelital y calles separadas generado.")


if __name__ == "__main__":
    main()
