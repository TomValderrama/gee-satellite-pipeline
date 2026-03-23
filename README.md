# GEE Satellite Pipeline

Reproducible workflow for downloading and analyzing satellite data in Google Earth Engine (GEE), developed for a remote sensing analytics project (LATLON SpA, Aug 2025).

## Overview

The pipeline processes two satellite products for three Chilean regions (Valparaíso, Metropolitana, O'Higgins):

| Product | Source | Period | Output |
|---|---|---|---|
| PAR (monthly mean) | MODIS MCD18A2 | 2021–2022 | GeoTIFF + CSV stats |
| NDVI, NDWI, DO (monthly composite) | Sentinel-2 SR | 2023–2024 | GeoTIFF + metadata CSV |

The workflow also includes a Python script that generates a spatial heatmap of Sentinel-2 image footprint density using a 0.5° grid tessellation.

## Repository structure

```
gee/
  modis_par_pipeline.js         # Monthly MODIS PAR statistics and exports
  sentinel2_indices_pipeline.js # Monthly Sentinel-2 NDVI/NDWI/DO composites
python/
  tessellation_heatmap.py       # Spatial coverage heatmap from metadata CSV
```

## GEE scripts

### `modis_par_pipeline.js`

- Loads MODIS MCD18A2 (500 m resolution)
- Masks invalid values (PAR ≤ 0)
- Computes monthly mean, median, min, max, stdDev, sum and pixel count per region
- Exports one GeoTIFF per region/month and a consolidated CSV to Google Drive

### `sentinel2_indices_pipeline.js`

- Loads Sentinel-2 SR, filtered by cloud cover < 20%
- Computes three indices per image:
  - **NDVI** = (B8 − B4) / (B8 + B4)
  - **NDWI** = (B3 − B8) / (B3 + B8)
  - **DO** (Dissolved Oxygen proxy) = empirical formula using B4, B5 reflectance
- Builds monthly mean composites per region
- Exports GeoTIFFs to Google Cloud Storage and metadata CSVs to Google Drive

### `python/tessellation_heatmap.py`

- Reads the metadata CSV exported from GEE
- Creates a 0.5° rectangular grid over the study area
- Performs a spatial join to count Sentinel-2 footprints per cell
- Outputs a choropleth heatmap with region boundaries overlaid
- Saves results as Shapefile and GeoJSON

Dependencies: `pandas`, `geopandas`, `matplotlib`, `shapely`

## Usage

1. Open the GEE scripts in the [Earth Engine Code Editor](https://code.earthengine.google.com/)
2. Run `modis_par_pipeline.js` for PAR products
3. Run `sentinel2_indices_pipeline.js` for Sentinel-2 indices
4. After exports complete, download the metadata CSV from Google Drive
5. Run `python tessellation_heatmap.py` (update `csv_folder` path as needed)

## Context

This workflow was developed from scratch in GEE during a consulting engagement, covering:
- Initial exploration with Sentinel-2 for all of Chile
- Refinement to three central regions based on client feedback
- Addition of MODIS PAR products and metadata exports on client request
- Spatial coverage analysis (tessellation heatmap) proposed as an improvement over manual QGIS workflows

Total GEE compute cost: ~USD 400 across two accounts for the full 2023–2024 run.
