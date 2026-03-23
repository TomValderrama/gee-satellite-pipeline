/**
 * Sentinel-2 Monthly Indices Pipeline
 *
 * Computes monthly mean composites of NDVI, NDWI, and Dissolved Oxygen (DO)
 * from Sentinel-2 SR for three Chilean regions (Valparaíso, Metropolitana,
 * O'Higgins), 2023–2024.
 *
 * Outputs:
 *   - Monthly GeoTIFF (NDVI, NDWI, DO) per region → Google Cloud Storage
 *   - Monthly metadata CSV (image count, angles, cloud %) → Google Drive
 *
 * Author: Tomás Valderrama — LATLON SpA project, Aug 2025
 */

// === 1. Regions ===
var REGION_NAMES = [
  "Libertador Gral. Bernardo O'Higgins",
  "Metropolitana",
  "Valparaiso"
];

var regionsFC = ee.FeatureCollection("FAO/GAUL/2015/level1")
  .filter(ee.Filter.eq('ADM0_NAME', 'Chile'));

var selectedRegions = regionsFC
  .filter(ee.Filter.inList('ADM1_NAME', REGION_NAMES));

// === 2. Time range ===
var DATE_START = ee.Date('2023-01-01');
var DATE_END   = ee.Date('2025-01-01');

var numMonths = DATE_END.difference(DATE_START, 'month').toInt();
var monthList = ee.List.sequence(0, numMonths.subtract(1));

var MONTHS_DESIRED = [
  '2023-01','2023-02','2023-03','2023-04','2023-05','2023-06',
  '2023-07','2023-08','2023-09','2023-10','2023-11','2023-12',
  '2024-01','2024-02','2024-03','2024-04','2024-05','2024-06',
  '2024-07','2024-08','2024-09','2024-10','2024-11','2024-12'
];

// === 3. Index calculation ===
function calcIndices(img) {
  var ndvi = img.normalizedDifference(['B8', 'B4']).rename('NDVI');
  var ndwi = img.normalizedDifference(['B3', 'B8']).rename('NDWI');

  var b4 = img.select('B4').divide(10000);
  var b5 = img.select('B5').divide(10000);
  var doIdx = b4.expression(
    '(-39.2556 + (0.8061 / B4) + (4288.3263 * B4 * B5) + (19.4829 * (B4 / B5))) * 0.001',
    {B4: b4, B5: b5}
  ).rename('DO');

  return img.addBands([ndvi, ndwi, doIdx]);
}

// === 4. Load and process Sentinel-2 collection ===
var collection = ee.ImageCollection("COPERNICUS/S2_SR")
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
  .filterDate(DATE_START, DATE_END)
  .map(calcIndices);

// === 5. Build monthly composites ===
var monthlyCollection = ee.ImageCollection(
  monthList.map(function(offset) {
    var start   = DATE_START.advance(offset, 'month');
    var end     = start.advance(1, 'month');
    var monthly = collection
      .filterDate(start, end)
      .select(['NDVI', 'NDWI', 'DO'])
      .map(function(img) { return img.toFloat(); })
      .mean()
      .rename(['NDVI', 'NDWI', 'DO'])
      .set({
        'system:time_start': start.millis(),
        'mes': start.format('YYYY-MM')
      });
    return monthly;
  })
);

// === 6. Export monthly GeoTIFFs per region to Cloud Storage ===
selectedRegions.aggregate_array('ADM1_NAME').evaluate(function(regionNames) {
  regionNames.forEach(function(name) {
    var geom = selectedRegions
      .filter(ee.Filter.eq('ADM1_NAME', name))
      .geometry();

    MONTHS_DESIRED.forEach(function(monthStr) {
      var start   = ee.Date.parse('YYYY-MM', monthStr);
      var end     = start.advance(1, 'month');
      var monthly = collection
        .filterDate(start, end)
        .filterBounds(geom)
        .select(['NDVI', 'NDWI', 'DO'])
        .map(function(img) { return img.toFloat(); })
        .mean()
        .rename(['NDVI', 'NDWI', 'DO']);

      Export.image.toCloudStorage({
        image:          monthly,
        description:    'S2_' + name + '_' + monthStr,
        bucket:         'promedios_mensuales_regiones',
        region:         geom,
        scale:          10,
        maxPixels:      1e13
      });
    });
  });
});

// === 7. Export monthly metadata CSV per month to Google Drive ===
function exportMetadataCSV(monthStr) {
  var start = ee.Date.parse('YYYY-MM', monthStr);
  var end   = start.advance(1, 'month');

  var metadata = ee.ImageCollection('COPERNICUS/S2_SR')
    .filterDate(start, end)
    .filterBounds(selectedRegions.geometry())
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
    .map(function(img) {
      return ee.Feature(img.geometry().centroid(1), {
        fecha:          img.date().format('YYYY-MM-dd'),
        id:             img.id(),
        platform:       img.get('SPACECRAFT_NAME'),
        orbit_num:      img.get('SENSING_ORBIT_NUMBER'),
        orbit_dir:      img.get('SENSING_ORBIT_DIRECTION'),
        cloud_pct:      img.get('CLOUDY_PIXEL_PERCENTAGE'),
        sun_zenith:     img.get('MEAN_SOLAR_ZENITH_ANGLE'),
        sun_azimuth:    img.get('MEAN_SOLAR_AZIMUTH_ANGLE'),
        view_zenith:    img.get('MEAN_VIEW_ZENITH_ANGLE'),
        view_azimuth:   img.get('MEAN_VIEW_AZIMUTH_ANGLE'),
        solar_irr_b4:   img.get('SOLAR_IRRADIANCE_B4'),
        solar_irr_b8:   img.get('SOLAR_IRRADIANCE_B8'),
        snow_ice_pct:   img.get('SNOW_ICE_PERCENTAGE'),
        water_pct:      img.get('WATER_PERCENTAGE'),
        veg_pct:        img.get('VEGETATION_PERCENTAGE')
      });
    });

  Export.table.toDrive({
    collection:    metadata,
    description:   'Metadata_S2_' + monthStr.replace('-', '_'),
    folder:        'RM_VALPO_RLBO_metadata',
    fileNamePrefix:'Metadata_S2_' + monthStr,
    fileFormat:    'CSV'
  });
}

MONTHS_DESIRED.forEach(function(monthStr) {
  exportMetadataCSV(monthStr);
});
