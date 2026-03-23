/**
 * MODIS PAR Monthly Pipeline
 *
 * Extracts monthly Photosynthetically Active Radiation (PAR) statistics
 * from MODIS MCD18A2 for three Chilean regions (Valparaíso, Metropolitana,
 * O'Higgins), 2021–2022.
 *
 * Outputs:
 *   - Monthly GeoTIFF (mean PAR) per region → Google Drive
 *   - Consolidated CSV with statistics per region/month → Google Drive
 *
 * Author: Tomás Valderrama — LATLON SpA project, Aug 2025
 */

// === 1. Parameters ===
var REGION_NAMES = [
  "Valparaiso",
  "Metropolitana",
  "Libertador Gral. Bernardo O'Higgins"
];
var YEARS  = ee.List([2021, 2022]);
var MONTHS = ee.List.sequence(1, 12);

// === 2. Load regions ===
var regionsFC = ee.FeatureCollection("FAO/GAUL/2015/level1")
  .filter(ee.Filter.eq("ADM0_NAME", "Chile"))
  .filter(ee.Filter.inList("ADM1_NAME", REGION_NAMES));

// === 3. Build feature list ===
var features = [];

REGION_NAMES.forEach(function(regionName) {
  var regionFC = regionsFC.filter(ee.Filter.eq("ADM1_NAME", regionName));
  var region   = regionFC.geometry();

  YEARS.getInfo().forEach(function(year) {
    MONTHS.getInfo().forEach(function(month) {

      var monthStr  = ('0' + month).slice(-2);
      var label     = year + '-' + monthStr;
      var dateStart = ee.Date(year + '-' + monthStr + '-01');
      var dateEnd   = dateStart.advance(1, 'month');

      // === 4. Load MODIS PAR collection ===
      var collection = ee.ImageCollection("MODIS/062/MCD18A2")
        .filterDate(dateStart, dateEnd)
        .select("PAR")
        .map(function(img) {
          var par  = img.select("PAR");
          var mask = par.gt(0);
          return par.updateMask(mask).copyProperties(img, img.propertyNames());
        });

      var monthly = collection.mean();

      // === 5. Combined reducer ===
      var reducer = ee.Reducer.mean()
        .combine({reducer2: ee.Reducer.median(), sharedInputs: true})
        .combine({reducer2: ee.Reducer.min(),    sharedInputs: true})
        .combine({reducer2: ee.Reducer.max(),    sharedInputs: true})
        .combine({reducer2: ee.Reducer.stdDev(), sharedInputs: true})
        .combine({reducer2: ee.Reducer.sum(),    sharedInputs: true})
        .combine({reducer2: ee.Reducer.count(),  sharedInputs: true});

      // === 6. Extract statistics ===
      var stats = monthly.reduceRegion({
        reducer:   reducer,
        geometry:  region,
        scale:     500,
        maxPixels: 1e13
      });

      // === 7. Build feature ===
      features.push(ee.Feature(null, {
        region:         regionName,
        fecha:          label,
        media_PAR:      stats.get("PAR_mean"),
        mediana_PAR:    stats.get("PAR_median"),
        minimo_PAR:     stats.get("PAR_min"),
        maximo_PAR:     stats.get("PAR_max"),
        desviacion_PAR: stats.get("PAR_stdDev"),
        suma_PAR:       stats.get("PAR_sum"),
        conteo_pixeles: stats.get("PAR_count")
      }));

      // === 8. Export monthly GeoTIFF ===
      Export.image.toDrive({
        image:          monthly.clip(region),
        description:    'PAR_' + regionName + '_' + label,
        fileNamePrefix: 'PAR_' + regionName + '_' + label,
        region:         region,
        scale:          500,
        maxPixels:      1e13,
        fileFormat:     'GeoTIFF'
      });

    });
  });
});

// === 9. Export consolidated CSV ===
Export.table.toDrive({
  collection:    ee.FeatureCollection(features),
  description:   "Metadatos_MODIS_PAR_2021-2022",
  fileFormat:    "CSV"
});
