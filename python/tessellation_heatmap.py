  import os
import ast
import pandas as pd
import geopandas as gpd
import matplotlib.pyplot as plt
import matplotlib as mpl
from shapely.geometry import Point, box

# ===============================
# 1. Definir carpetas de trabajo
# ===============================
base_folder = r"C:/Users/MSI/Documents/LatLon"
csv_folder = os.path.join(base_folder, "VALPO_RM_RLBO_2023-2024")

# ===============================
# 2. Leer CSV con metadatos
# ===============================
metadata = pd.read_csv(
    os.path.join(csv_folder, "Metadatos_Sentinel2_Valpo-RLBO-RM-2023-2024.csv")
)

# ===============================
# 3. Función para extraer coordenadas de columna ".geo"
# ===============================
def extract_coords(geo_str):
    try:
        if pd.isna(geo_str):
            return None
        data = ast.literal_eval(geo_str)
        if data.get("type") == "Point":
            coords = data.get("coordinates", [])
            if (
                isinstance(coords, (list, tuple))
                and len(coords) == 2
                and all(isinstance(c, (int, float)) for c in coords)
            ):
                return coords
        return None
    except Exception:
        return None

# ===============================
# 4. Crear GeoDataFrame de puntos
# ===============================
metadata["coords"] = metadata[".geo"].apply(extract_coords)
metadata = metadata[metadata["coords"].notnull()].copy()

metadata[["longitude", "latitude"]] = pd.DataFrame(
    metadata["coords"].tolist(), index=metadata.index
)

gdf = gpd.GeoDataFrame(
    metadata,
    geometry=gpd.points_from_xy(metadata.longitude, metadata.latitude),
    crs="EPSG:4326"
)

# ===============================
# 5. Crear grilla rectangular (teselado)
# ===============================
minx, miny, maxx, maxy = gdf.total_bounds
cell_size = 0.5  # tamaño de celda en grados

grid_cells = []
x = minx
while x < maxx:
    y = miny
    while y < maxy:
        grid_cells.append(box(x, y, x + cell_size, y + cell_size))
        y += cell_size
    x += cell_size

grid = gpd.GeoDataFrame(grid_cells, columns=["geometry"], crs=gdf.crs)

# ===============================
# 6. Spatial join: asignar puntos a celdas
# ===============================
join = gpd.sjoin(gdf, grid, how="left", predicate="within")

# ===============================
# 7. Contar puntos por celda
# ===============================
counts = join.groupby("index_right").size()
grid["count"] = counts
grid["count"] = grid["count"].fillna(0).astype(int)

# ===============================
# 8. Guardar resultados
# ===============================
output_shp = os.path.join(base_folder, "teselado.shp")
output_geojson = os.path.join(base_folder, "teselado.geojson")

grid.to_file(output_shp)        # como Shapefile
grid.to_file(output_geojson, driver="GeoJSON")  # como GeoJSON

print("Teselado generado y guardado en:", base_folder)
print(grid.head())

# ===============================
# 9. Leer shapefile/geojson de regiones
# ===============================
regiones = gpd.read_file(
    os.path.join(base_folder, "regiones_valposi_rm_rlbo.geojson")
)

# ===============================
# 10. Graficar resultados
# ===============================

# Crear figura y ejes
fig, ax = plt.subplots(figsize=(8, 10))

# Bordes de las regiones
regiones.boundary.plot(ax=ax, edgecolor="black", linewidth=1)

# Plot de grid SIN la leyenda automática
gridplot = grid.plot(
    ax=ax,
    column="count",
    cmap="OrRd",
    alpha=0.5,
    edgecolor="gray",
    linewidth=0.2,
    legend=False   # importante: no dejar que geopandas haga el colorbar
)

# Dibujar puntos
gdf.plot(ax=ax, color="blue", edgecolor="black", markersize=20, linewidth=.5, label="Puntos Sentinel-2")

# Ajustar aspecto y límites
ax.set_aspect("equal")
ax.set_xlim(-72.5, -69)
ax.set_ylim(-35, -31.6)

# Crear colorbar manualmente del mismo alto
sm = plt.cm.ScalarMappable(
    cmap="OrRd",
    norm=plt.Normalize(vmin=grid["count"].min(), vmax=grid["count"].max())
)
sm._A = []  # truco para que funcione sin data explícita
cbar = fig.colorbar(sm, ax=ax, fraction=0.05, pad=0.04)

# Opcional: ajustar a mismo alto exacto
cbar.ax.set_position([
    ax.get_position().x1 + 0.01,   # posición en x (al lado del plot)
    ax.get_position().y0,          # mismo inicio en y
    0.02,                          # ancho del colorbar
    ax.get_position().height       # misma altura que el eje
])

# Títulos y leyendas
plt.legend()
plt.title("Teselado + Puntos Sentinel-2 2023-2024", fontsize=12)
plt.tight_layout()
plt.show()