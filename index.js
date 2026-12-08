// elevationChart.js
// Module for handling the elevation chart logic

// Import OpenLayers classes
import VectorSource from 'ol/source/Vector';
import VectorLayer from 'ol/layer/Vector';
import { Draw, Modify } from 'ol/interaction';
import { Style, Stroke, Circle, Fill } from 'ol/style';
import Feature from 'ol/Feature';
import Point from 'ol/geom/Point';
import { getDistance } from 'ol/sphere'; // Add this import
import { getTransform } from 'ol/proj';
import './elevationChart.css'; // Import CSS for the chart


//--------------------------------------------------------------------------
// Function to transform the drawn line's coordinates
function transformDrawnLineToLatLon(line) {
  // Get the coordinates of the drawn line
  const cartesianCoordinates = line.getCoordinates();

  // Get the transformation function from EPSG:49910 to EPSG:49901
  const transformToLatLon = getTransform('EPSG:49910', 'EPSG:49901');

  // Transform each coordinate
  const latLonCoordinates = cartesianCoordinates.map(coord => transformToLatLon(coord));

  return latLonCoordinates;
}

// Function to calculate total distance over a series of points
function calculateTotalDistance(points) {
  let totalDistance = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const point1 = points[i];
    const point2 = points[i + 1];

    // Calculate the distance between consecutive points
    const segmentDistance = getDistance(point1, point2, 3396190); // Radius of the sphere (e.g., Mars)
    totalDistance += segmentDistance;
  }

  return totalDistance;
}

// Function to process the drawn line, fetch elevation data and update the chart
function processLineAndDrawElevationChart(line) {
  const viewResolution = activeMap.getView().getResolution();
  const projection = activeMap.getView().getProjection();
  const linelatLonCoordinates = transformDrawnLineToLatLon(line);
  const totalDistance = calculateTotalDistance(linelatLonCoordinates);

  let sampleDistanceUnit = document.getElementById('samplingDistanceUnit').value;
  let userSampleDistanceInput = document.getElementById('samplingDistanceValue').value;
  if (sampleDistanceUnit === 'km') {
    userSampleDistanceInput *= 1000; // convert km to m
  } else if (sampleDistanceUnit === 'cm') {
    userSampleDistanceInput *= 0.01; // convert cm to m
  }
  const sampleDistance = userSampleDistanceInput;
  const totalPoints = Math.ceil(totalDistance / sampleDistance);

  // Show loading overlay (attach to the inner chart container)
  const chartContainer = document.getElementById('chartContainer');
  showLoading(chartContainer);

  // Get the transformation function to convert map coords to lat/lon
  const transformToLatLon = getTransform('EPSG:49910', 'EPSG:49901');

  // Create array to store all elevation query promises
  const promises = Array.from({ length: totalPoints + 1 }, (_, i) => {
    const fraction = i / totalPoints;
    const coord = line.getCoordinateAt(fraction);
    const latLonCoord = transformToLatLon(coord);
    const lon = latLonCoord[0];
    const lat = latLonCoord[1];
    const layersource = activeDtmLayer.getSource();

    const url = layersource.getFeatureInfoUrl(
      coord,
      viewResolution,
      projection,
      {
        INFO_FORMAT: 'application/json',
        QUERY_LAYERS: layersource.getParams().LAYERS,
      }
    );

    if (url) {
      return fetch(url)
        .then((resp) => resp.json())
        .then((json) => {
          if (json.features && json.features.length > 0) {
            const val = json.features[0].properties.value_0;
            return {
              distance: fraction * (totalDistance / 1000), // Distance in kilometers
              elevation: val / 1000, // Convert to kilometers
              lat: lat,
              lon: lon,
            };
          }
          return null;
        })
        .catch((err) => {
          console.warn('Error fetching elevation for point:', err);
          return null;
        });
    }
    return Promise.resolve(null);
  });

  // Process all elevation values
  Promise.all(promises)
    .then((elevationPoints) => {
      // Filter out null values and sort by distance
      const validPoints = elevationPoints
        .filter((point) => point !== null && !isNaN(point.elevation))
        .sort((a, b) => a.distance - b.distance);

      if (validPoints.length === 0) {
        console.warn('No elevation data found for the drawn line');
        hideLoading(chartContainer);
        alert('No elevation data found for the drawn line');
        
        // Re-enable draw button
        drawBtn.disabled = false;
        drawBtn.classList.remove("clicked");
              
        // force focus/active state to clear so style updates immediately
        drawBtn.blur();
        
        // Remove the current drawing
        drawSource.clear();
        
        // Remove the draw interaction
        activeMap.removeInteraction(drawInteraction);

        // Re-render map
        activeMap.render();
        
        return;
      }
      
      // Update chart with new data
      const labels = validPoints.map(p => p.distance.toFixed(1));
      const data = validPoints.map(p => p.elevation);

      // Store full data for CSV export
      storedElevationPoints = validPoints;
      
      updateElevationChart(labels, data, totalDistance/1000);
      
      // Update chart info with statistics
      updateChartInfo(
          totalDistance, // Total distance in meters
          validPoints.length // Number of sampling points
      );
      
      console.log('Updated elevation profile with', validPoints.length, 'points');
      
      // Enable clear button
      clearBtn.disabled = false;
      
      // Hide loading overlay immediately after chart update
      hideLoading(chartContainer);
    })
    .catch(err => {
      console.error('Error fetching elevation data:', err);
      hideLoading(chartContainer);
      alert('Error processing elevation data. Please try again.');
      
      // Re-enable draw button on error
      drawBtn.disabled = false;
      drawBtn.classList.remove("clicked");

      // force focus/active state to clear so style updates immediately
      drawBtn.blur();

      // Enable clear button
      clearBtn.disabled = false;
      
      // // Remove the current drawing
      // drawSource.clear();
      
      // // Remove the draw interaction
      // activeMap.removeInteraction(drawInteraction);

      // // Re-render map
      // activeMap.render();
    });
}
//--------------------------------------------------------------------------

// Create and export drawing layer so it can be used in index.js
export const drawSource = new VectorSource({wrapX: false});
export const drawLayer = new VectorLayer({ 
  source: drawSource,
  visible: true,
  // title: 'Drawn Line',
  style: new Style({
    stroke: new Stroke({
      color: '#ff8938',
      width: 5
    }),
  })
});

// Create highlight point source and layer for hover effect on map
const highlightPointStyle = new Style({
  image: new Circle({
    radius: 6,
    fill: new Fill({
      color: '#ff8938'
    }),
    stroke: new Stroke({
      color: '#ffffff',
      width: 2
    })
  })
});

export const highlightPointSource = new VectorSource();
export const highlightPointLayer = new VectorLayer({
  source: highlightPointSource,
  style: highlightPointStyle,
  zIndex: 999 // Make sure it's on top
});

// Chart and drawing state
let elevationChart = null;
let drawInteraction = null;
let modifyInteraction = null;
let activeMap = null;
let activeDtmLayer = null;
let chartContainer = null;
let drawBtn = null;
let clearBtn = null;
let fullscreenBtn = null;
let newWindowBtn = null;
let zoomToLineBtn = null;
let downloadChartBtn = null;
let csvExportBtn = null;

// Store elevation data for CSV export
let storedElevationPoints = [];

// Chart styles configuration
const chartStyles = {
  normal: {
    hoverRadius: 8,
    hoverLineWidth: 2,
    hoverFont: 'bold 12px sans-serif',
    hoverBoxHeight: 16,
    hoverPaddingX: 12,
    hoverPaddingY: 4,
    pointRadius: 8,
    tooltipFont: 12
  },
  fullscreen: {
    hoverRadius: 12,
    hoverLineWidth: 4,
    hoverFont: 'bold 36px sans-serif',
    hoverBoxHeight: 48,
    hoverPaddingX: 24,
    hoverPaddingY: 8,
    pointRadius: 12,
    tooltipFont: 36
  }
};

// Default style
let currentStyle = chartStyles.normal;

// Hover line plugin
const hoverLinePlugin = {
  id: 'hoverLine',
  afterDatasetsDraw(chart) {
    const { ctx, tooltip, chartArea: { left, right, top, bottom } } = chart;

    if (!tooltip._active || tooltip._active.length === 0) return;

    const point = tooltip._active[0].element;
    const xCoord = point.x;
    const yCoord = point.y;
    const radius = currentStyle.hoverRadius;

    ctx.save();

    // --- Draw hover lines ---
    ctx.strokeStyle = 'black';
    ctx.lineWidth = currentStyle.hoverLineWidth;
    ctx.setLineDash([5, 5]);

    // Horizontal line
    ctx.beginPath();
    ctx.moveTo(left, yCoord);
    ctx.lineTo(xCoord - radius, yCoord);
    ctx.stroke();

    // Vertical line
    ctx.beginPath();
    ctx.moveTo(xCoord, yCoord + radius);
    ctx.lineTo(xCoord, bottom);
    ctx.stroke();

    ctx.setLineDash([]);

    // --- Draw X-value below X-axis ---
    const xText = tooltip.dataPoints[0].parsed.x;
    ctx.font = currentStyle.hoverFont;

    const metricsX = ctx.measureText(xText);
    const textWidthX = metricsX.width + currentStyle.hoverPaddingX * 2;
    const textHeightX = metricsX.actualBoundingBoxAscent + metricsX.actualBoundingBoxDescent;
    let xTextPos = xCoord - textWidthX / 2;
    xTextPos = Math.max(left, Math.min(right - textWidthX, xTextPos));
    const xTextPosY = bottom + 5;

    ctx.fillStyle = 'black';
    ctx.roundRect(xTextPos, xTextPosY, textWidthX, currentStyle.hoverBoxHeight, 5);
    ctx.fill();

    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const xTextY = xTextPosY + (currentStyle.hoverBoxHeight - textHeightX) / 2 + metricsX.actualBoundingBoxAscent;

    // --- Draw Y-value left of Y-axis ---
    const yText = tooltip.dataPoints[0].parsed.y.toFixed(1);
    const metricsY = ctx.measureText(yText);
    const textWidthY = metricsY.width + currentStyle.hoverPaddingX * 2;
    const textHeightY = metricsY.actualBoundingBoxAscent + metricsY.actualBoundingBoxDescent;
    const yTextPosX = left - textWidthY - 5;
    const yTextPosY = yCoord - currentStyle.hoverBoxHeight / 2;

    ctx.fillStyle = 'black';
    ctx.roundRect(yTextPosX, yTextPosY, textWidthY, currentStyle.hoverBoxHeight, 4);
    ctx.fill();

    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const yTextY = yTextPosY + (currentStyle.hoverBoxHeight - textHeightY) / 2 + metricsY.actualBoundingBoxAscent;
    ctx.fillText(yText, yTextPosX + textWidthY / 2, yTextY);

    // --- Draw highlight circle ---
    ctx.strokeStyle = 'black';
    ctx.lineWidth = currentStyle.hoverLineWidth;
    ctx.beginPath();
    ctx.arc(xCoord, yCoord, radius, 0, Math.PI * 2);
    ctx.stroke();
    
    ctx.fillText(xText, xTextPos + textWidthX / 2, xTextY);

    ctx.restore();
  }
};

// Function to create the chart HTML elements
function createChartHTML(targetContainer) {
  const outerChartContainer = document.createElement('div');
  outerChartContainer.id = 'outerChartContainer';
  outerChartContainer.style.position = 'relative'; // Ensure relative positioning for overlay
  
  const chartTitle = document.createElement('div');
  chartTitle.id = 'chartTitle';
  chartTitle.style.display = 'none';
  chartTitle.textContent = 'Elevation Chart';
  
  const chartContainer = document.createElement('div');
  chartContainer.id = 'chartContainer';
  chartContainer.style.position = 'relative'; // Ensure chart container is positioned
  
  const canvas = document.createElement('canvas');
  canvas.id = 'elevationChart';
  canvas.style.position = 'relative'; // Ensure canvas is positioned
  canvas.style.zIndex = '1'; // Lower z-index than overlay
  
  // Create info container for chart statistics
  const infoContainer = document.createElement('div');
  infoContainer.id = 'chartInfoContainer';
  infoContainer.className = 'chart-info-container';
  
  // Create individual info fields
  const totalDistanceInfo = document.createElement('div');
  totalDistanceInfo.className = 'chart-info-item';
  totalDistanceInfo.innerHTML = '<span class="info-label">Total Distance:</span> <span id="totalDistanceValue" class="info-value">-</span>';
  
  const samplingPointsInfo = document.createElement('div');
  samplingPointsInfo.className = 'chart-info-item';
  samplingPointsInfo.innerHTML = '<span class="info-label">Sample Points:</span> <span id="samplingPointsValue" class="info-value">-</span>';
  
  const samplingDistanceInfo = document.createElement('div');
  samplingDistanceInfo.className = 'chart-info-item';
  samplingDistanceInfo.innerHTML = `<span class="info-label">Sample Distance:</span>
                                    <div class="sampling-distance-input">
                                      <input type="number" id="samplingDistanceValue" class="info-value" value="1000"/>
                                      <select id="samplingDistanceUnit" class="info-value">
                                        <option value="km">km</option>
                                        <option value="m" selected>m</option>
                                        <option value="cm">cm</option>
                                      </select>
                                    </div>
  `;
  
  // Add info items to container
  infoContainer.appendChild(totalDistanceInfo);
  infoContainer.appendChild(samplingPointsInfo);
  infoContainer.appendChild(samplingDistanceInfo);
  
  const buttonContainer = document.createElement('div');
  buttonContainer.id = 'buttonContainer';
  
  // Create draw button
  drawBtn = document.createElement('button');
  drawBtn.className = 'chart-control';
  drawBtn.id = 'drawLineBtn';
  drawBtn.title = 'Draw Line';
  drawBtn.innerHTML = '<i class="fas fa-pen"></i>';
  
  // Create clear button
  clearBtn = document.createElement('button');
  clearBtn.className = 'chart-control';
  clearBtn.id = 'clearLineBtn';
  clearBtn.title = 'Clear Line';
  clearBtn.disabled = true;
  clearBtn.innerHTML = '<i class="fa fa-trash"></i>';
  
  // Create fullscreen button
  fullscreenBtn = document.createElement('button');
  fullscreenBtn.className = 'chart-control';
  fullscreenBtn.id = 'fullscreenBtn';
  fullscreenBtn.title = 'Open Fullscreen';
  fullscreenBtn.disabled = true;
  fullscreenBtn.innerHTML = '<i class="fas fa-expand"></i>';
  
  // Create new window button
  newWindowBtn = document.createElement('button');
  newWindowBtn.className = 'chart-control';
  newWindowBtn.id = 'newWindowBtn';
  newWindowBtn.title = 'Open in New Window';
  newWindowBtn.disabled = true;
  newWindowBtn.innerHTML = '<i class="fas fa-external-link-alt"></i>';
  
  // Create zoom-to-line button
  zoomToLineBtn = document.createElement('button');
  zoomToLineBtn.className = 'chart-control';
  zoomToLineBtn.id = 'zoomToLineBtn';
  zoomToLineBtn.title = 'Zoom to Line';
  zoomToLineBtn.disabled = true;
  zoomToLineBtn.innerHTML = '<i class="fas fa-search-location"></i>';

  // Create download chart button
  downloadChartBtn = document.createElement('button');
  downloadChartBtn.className = 'chart-control';
  downloadChartBtn.id = 'downloadChartBtn';
  downloadChartBtn.title = 'Export Chart as PNG';
  downloadChartBtn.disabled = true;
  downloadChartBtn.innerHTML = '<i class="fas fa-download"></i>';

  // Create CSV export button
  csvExportBtn = document.createElement('button');
  csvExportBtn.className = 'chart-control';
  csvExportBtn.id = 'csvExportBtn';
  csvExportBtn.title = 'Export Data as CSV';
  csvExportBtn.disabled = true;
  csvExportBtn.innerHTML = '<i class="fas fa-file-csv"></i>';

  buttonContainer.appendChild(zoomToLineBtn);

  // Assemble the structure
  chartContainer.appendChild(canvas);
  outerChartContainer.appendChild(chartTitle);
  outerChartContainer.appendChild(chartContainer);
  outerChartContainer.appendChild(infoContainer); // Add info container after chart

  // Create fullscreen-only download button (inside outerChartContainer so it's visible in fullscreen)
  const fullscreenDownloadBtn = document.createElement('button');
  fullscreenDownloadBtn.className = 'chart-control fullscreen-download-btn';
  fullscreenDownloadBtn.id = 'fullscreenDownloadBtn';
  fullscreenDownloadBtn.title = 'Export Chart as PNG';
  fullscreenDownloadBtn.innerHTML = '<i class="fas fa-download"></i>';
  fullscreenDownloadBtn.addEventListener('click', () => exportChartAsPng());
  outerChartContainer.appendChild(fullscreenDownloadBtn);

  // Create fullscreen-only CSV export button
  const fullscreenCsvBtn = document.createElement('button');
  fullscreenCsvBtn.className = 'chart-control fullscreen-csv-btn';
  fullscreenCsvBtn.id = 'fullscreenCsvBtn';
  fullscreenCsvBtn.title = 'Export Data as CSV';
  fullscreenCsvBtn.innerHTML = '<i class="fas fa-file-csv"></i>';
  fullscreenCsvBtn.addEventListener('click', () => exportChartAsCsv());
  outerChartContainer.appendChild(fullscreenCsvBtn);
  
  buttonContainer.appendChild(drawBtn);
  buttonContainer.appendChild(clearBtn);
  buttonContainer.appendChild(fullscreenBtn);
  buttonContainer.appendChild(newWindowBtn);
  buttonContainer.appendChild(downloadChartBtn);
  buttonContainer.appendChild(csvExportBtn);
  
  // Add to target container
  targetContainer.appendChild(outerChartContainer);
  targetContainer.appendChild(buttonContainer);
  
  // Return the new button along with others
  return {
    drawBtn,
    clearBtn,
    fullscreenBtn,
    newWindowBtn,
    zoomToLineBtn,
    downloadChartBtn,
    canvas,
    chartContainer: outerChartContainer,
    chartTitle,
    innerChartContainer: chartContainer,
    infoContainer
  };
}

// Function to create loading overlay
function createLoadingOverlay(container) {
  const loadingOverlay = document.createElement('div');
  loadingOverlay.id = 'chartLoadingOverlay';
  loadingOverlay.innerHTML = `
    <div id="loadimg" class="initProgressChild">
      <iframe src="assets/loading_gif.svg" width="200" height="200" frameBorder="0" allowFullScreen></iframe>
    </div>
  `;
  
  container.appendChild(loadingOverlay);
  return loadingOverlay;
}

// Function to show loading overlay
function showLoading(container) {
  let loadingOverlay = container.querySelector('#chartLoadingOverlay');
  if (!loadingOverlay) {
    loadingOverlay = createLoadingOverlay(container);
  }
  loadingOverlay.classList.add('show');
  document.getElementById('samplingDistanceUnit').disabled = true; // Disable sampling distance unit select during loading
  document.getElementById('samplingDistanceValue').disabled = true; // Disable sampling distance value input during loading
}

// Function to hide loading overlay
function hideLoading(container) {
  const loadingOverlay = container.querySelector('#chartLoadingOverlay');
  if (loadingOverlay) {
    loadingOverlay.classList.remove('show');
    document.getElementById('samplingDistanceUnit').disabled = false; // Re-enable sampling distance unit select after loading
    document.getElementById('samplingDistanceValue').disabled = false; // Re-enable sampling distance value input after loading
  }
}

// Function to create chart configuration (reusable)
function createChartConfig(data, includeMapHover = true) {
  return {
    type: 'line',
    plugins: [hoverLinePlugin], // Reuse the existing hover line plugin
    data: data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        intersect: false,
        mode: 'index',
      },
      onHover: includeMapHover ? (event, elements) => {
        const chartEl = event.native.target;
        chartEl.style.cursor = elements.length ? 'pointer' : 'default';

        // Clear previous highlight
        highlightPointSource.clear();

        if (elements.length > 0) {
          const dataIndex = elements[0].index;
          const features = drawSource.getFeatures();
          
          if (features.length > 0) {
            const line = features[0].getGeometry();
            const fraction = dataIndex / (elevationChart.data.labels.length - 1);
            const coordinate = line.getCoordinateAt(fraction);

            // Add highlight point at the corresponding location
            const point = new Feature({
              geometry: new Point(coordinate)
            });
            highlightPointSource.addFeature(point);
          }
        }
      } : (event, elements) => {
        // For new window, just change cursor
        const chartEl = event.native.target;
        chartEl.style.cursor = elements.length ? 'pointer' : 'default';
      },
      scales: {
        x: {
          type: 'linear',
          title: {
            display: true,
            text: 'Distance (km)'
          },
          afterBuildTicks(scale) {
            const max = scale.max;
            let step;

            if (max <= 10) step = 5;
            else if (max <= 50) step = 10;
            else if (max <= 100) step = 50;
            else if (max <= 500) step = 100;
            else if (max <= 3000) step = 500;
            else step = 1000;

            const newTicks = [];
            for (let v = scale.min; v <= scale.max; v += step) {
              newTicks.push({ value: v });
            }
            scale.ticks = newTicks;
          }
        },
        y: {
          title: {
            display: true,
            text: 'Elevation (km)'
          }
        }
      },
      plugins: {
        tooltip: {
          enabled: true,
          displayColors: false,
          backgroundColor: 'transparent',
          titleColor: 'transparent',
          bodyColor: 'transparent',
          borderWidth: 0,
          padding: 0,
          caretSize: 0
        },
        legend: {
          display: false
        },
        title: {
          display: false
        }
      }
    }
  };
}

// Function to create chart dataset (reusable)
function createChartDataset(labels, data) {
  return {
    labels: labels,
    datasets: [{
      label: 'Elevation (km)',
      data: data,
      borderColor: 'rgba(179, 67, 2, 0.9)',
      backgroundColor: 'rgba(255, 137, 56, 0.1)',
      borderWidth: 1,
      fill: false,
      tension: 0.3,
      pointRadius: 0,
      hoverBackgroundColor: '#ff8938',
      hoverBorderColor: 'white',
      hoverRadius: 6,
      hoverBorderWidth: 2
    }]
  };
}

// Initialize the chart with empty data
function initChart(canvasId) {
  const ctx = document.getElementById(canvasId).getContext('2d');
  
  const emptyData = createChartDataset([], []);
  const config = createChartConfig(emptyData, true); // Include map hover for main chart
  
  elevationChart = new Chart(ctx, config);

  // Clear highlight when leaving chart area
  ctx.canvas.addEventListener('mouseleave', () => {
    highlightPointSource.clear();
  });
}

// Simplified openChartInNewWindow function using reusable components
function openChartInNewWindow() {
  if (!elevationChart || !elevationChart.data.labels.length) {
    alert('Please draw a line and generate elevation data first.');
    return;
  }

  // Create new window
  const newWindow = window.open('', 'ElevationChart', 
    `width=${newWindowConfig.width},height=${newWindowConfig.height},resizable=yes,scrollbars=yes`);
  
  if (!newWindow) {
    alert('Popup blocked! Please allow popups for this site.');
    return;
  }

  // Get the path to your CSS file (adjust path as needed)
  const cssPath = new URL('./elevationChart.css', import.meta.url).href;

  // Write simple HTML that references your existing CSS
  newWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>${newWindowConfig.title}</title>
      <script src="https://cdn.jsdelivr.net/npm/chart.js"></script>
      <link rel="stylesheet" href="${cssPath}">
    </head>
    <body class="new-window-body">
      <div class="new-window-chart-container">
        <div class="new-window-chart-title">Elevation Profile</div>
        <canvas id="chartCanvas" class="new-window-chart-canvas"></canvas>
        <div class="new-window-chart-controls">
          <button class="new-window-control" onclick="exportChart()">
            📥 Export PNG
          </button>
          <button class="new-window-control" onclick="exportCsv()">
            📄 Export CSV
          </button>
          <button class="new-window-control" onclick="window.print()">
            🖨️ Print
          </button>
        </div>
      </div>
    </body>
    </html>
  `);

  newWindow.document.close();

  // Setup chart when window loads
  newWindow.onload = function() {
    const ctx = newWindow.document.getElementById('chartCanvas').getContext('2d');
    
    // Reuse chart dataset and config creation functions
    const chartData = createChartDataset(
      [...elevationChart.data.labels],
      [...elevationChart.data.datasets[0].data]
    );
    
    // Create config without map hover functionality for new window
    const chartConfig = createChartConfig(chartData, true);
    
    // Override some specific settings for the new window
    chartConfig.data.datasets[0].borderWidth = 2; // Slightly thicker line for new window
    chartConfig.options.plugins.legend.display = true; // Show legend in new window
    
    // Create the chart with reused configuration
    const newChart = new newWindow.Chart(ctx, chartConfig);

    // Export function
    newWindow.exportChart = function() {
      const timestamp = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
      const link = newWindow.document.createElement('a');
      link.download = `elevation-profile-${timestamp}.png`;
      link.href = newChart.toBase64Image();
      link.click();
    };

    // CSV export function for new window
    const pointsCopy = [...storedElevationPoints];
    newWindow.exportCsv = function() {
      if (!pointsCopy.length) {
        newWindow.alert('No elevation data available.');
        return;
      }
      const header = 'latitude,longitude,distance_km,elevation_km';
      const rows = pointsCopy.map(p =>
        `${p.lat},${p.lon},${p.distance.toFixed(3)},${p.elevation.toFixed(6)}`
      );
      const csvContent = [header, ...rows].join('\n');
      const timestamp = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = newWindow.document.createElement('a');
      link.download = `elevation-profile-${timestamp}.csv`;
      link.href = url;
      link.click();
      URL.revokeObjectURL(url);
    };

    // Handle window resize
    newWindow.addEventListener('resize', () => {
      setTimeout(() => newChart.resize(), 100);
    });
  };
}

// Chart initialization and rendering
export function initElevationChart(config) {
  // Store references to external dependencies
  activeMap = config.map;
  activeDtmLayer = config.dtmLayer;
  
  // Get or create the target container
  const targetContainer = config.targetContainer || document.getElementById('plot');
  if (!targetContainer) {
    console.error('Target container not found for elevation chart');
    return;
  }
  
  // Create the HTML elements
  const elements = createChartHTML(targetContainer);
  
  // Store button references at module level
  drawBtn = elements.drawBtn;
  clearBtn = elements.clearBtn;
  fullscreenBtn = elements.fullscreenBtn;
  newWindowBtn = elements.newWindowBtn; // Add this line
  
  // Add the highlight point layer to the map
  if (!activeMap.getLayers().getArray().includes(highlightPointLayer)) {
    activeMap.addLayer(highlightPointLayer);
  }
  
  // The draw layer is already created at module level and exported
  // Just make sure it's added to the map if not already added
  if (!activeMap.getLayers().getArray().includes(drawLayer)) {
    activeMap.addLayer(drawLayer);
  }
  
  // Create the Draw interaction
  drawInteraction = new Draw({
    source: drawSource,
    type: 'LineString',
    // maxPoints: 2,
    style: new Style({
      stroke: new Stroke({
        color: '#ff8938',
        width: 5,
        lineCap: 'round',
        lineJoin: 'round'
      })
    })
  });

  // Hover effect to highlight points on the line
  activeMap.on('pointermove', (event) => {
    activeMap.forEachFeatureAtPixel(event.pixel, (feature, layer) => {
      if (feature && feature.getGeometry()) { // Ensure feature is defined and has geometry
        if (feature === drawInteraction.getOverlay().getSource().getFeatures()[0]) {
          // Highlight the points of the line
          feature.getGeometry().forEachSegment((start, end) => {
            const point = new Feature(new Point(start));
            point.setStyle(
              new Style({
                image: new Circle({
                  radius: 5,
                  fill: new Fill({ color: 'red' }),
                  stroke: new Stroke({ color: 'white', width: 2 }),
                }),
              })
            );
          });
        }
      }
    });
  });

  // Create the Modify interaction to allow editing the drawn line
  modifyInteraction = new Modify({ source: drawSource });

  // Listen for the modifyend event
  modifyInteraction.on('modifyend', (evt) => {  
    const modifiedFeature = evt.features.getArray()[0];
    const modifiedCoordinates = modifiedFeature.getGeometry().getCoordinates();
    const line = modifiedFeature.getGeometry();
  
    // Disable drawing and update UI
    activeMap.removeInteraction(drawInteraction);
    drawBtn.disabled = true;
    drawBtn.classList.remove('clicked');
    fullscreenBtn.disabled = false;
    newWindowBtn.disabled = false;
    zoomToLineBtn.disabled = false;
    downloadChartBtn.disabled = false;
    csvExportBtn.disabled = false;
  
    // Process the line and redraw the elevation chart with the updated coordinates
    processLineAndDrawElevationChart(line);  
  });

  // When drawing starts, clear previous lines and highlight points
  drawInteraction.on('drawstart', () => {
    drawSource.clear();
    highlightPointSource.clear();
  });

  // Set up drawing event handler
  drawInteraction.on('drawend', function (evt) {
    const line = evt.feature.getGeometry();
  
    // Disable drawing and update UI
    activeMap.removeInteraction(drawInteraction);
    drawBtn.disabled = true;
    drawBtn.classList.remove('clicked');
    fullscreenBtn.disabled = false;
    newWindowBtn.disabled = false;
    zoomToLineBtn.disabled = false;
    downloadChartBtn.disabled = false;
    csvExportBtn.disabled = false;
  
    // Process the line and draw the elevation chart
    processLineAndDrawElevationChart(line);

    // Add the modify interaction to allow editing
    activeMap.addInteraction(modifyInteraction);
  });
  
  // Add event listener for escape key
  document.addEventListener('keydown', function(event) {
    if (event.key === 'Escape') {
      drawBtn.classList.remove("clicked");
      
      // force focus/active state to clear so style updates immediately
      drawBtn.blur();
      
      // Remove the current drawing
      drawSource.clear();
      
      // Remove the draw interaction
      activeMap.removeInteraction(drawInteraction);

      // Re-render map
      activeMap.render();
    }
  });
  
  // Button event listeners - now using the module-level variables
  drawBtn.addEventListener('click', () => startDrawing());
  clearBtn.addEventListener('click', () => clearDrawing());
  newWindowBtn.addEventListener('click', () => openChartInNewWindow());
  zoomToLineBtn.addEventListener('click', () => zoomToLine());
  downloadChartBtn.addEventListener('click', () => exportChartAsPng());
  csvExportBtn.addEventListener('click', () => exportChartAsCsv());
  
  // Setup fullscreen functionality
  setupFullscreenHandlers(elements);
  
  // Initialize chart with empty data
  initChart('elevationChart');
}

// Setup fullscreen functionality
function setupFullscreenHandlers(elements) {
  const { fullscreenBtn, chartContainer, innerChartContainer, chartTitle } = elements;
  
  // Fullscreen button click handler
  fullscreenBtn.addEventListener('click', () => {
    if (chartContainer.requestFullscreen) {
      chartContainer.requestFullscreen();
    } else if (chartContainer.webkitRequestFullscreen) { // Safari
      chartContainer.webkitRequestFullscreen();
    } else if (chartContainer.msRequestFullscreen) { // IE11
      chartContainer.msRequestFullscreen();
    }
  });

  // Fullscreen change event handler
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement === chartContainer) {
      // Entering fullscreen
      currentStyle = chartStyles.fullscreen;

      // Adjust DOM
      chartContainer.classList.add('fullscreen-bg');
      innerChartContainer.classList.add('fullscreen-chart');
      chartTitle.style.display = 'block';

      // Update chart style for fullscreen
      updateChartStyle(42, 36, 4, currentStyle.pointRadius, currentStyle.tooltipFont);
    } else {
      // Exiting fullscreen
      currentStyle = chartStyles.normal;

      chartContainer.classList.remove('fullscreen-bg');
      innerChartContainer.classList.remove('fullscreen-chart');
      chartTitle.style.display = 'none';

      // Update chart style for normal view
      updateChartStyle(14, 12, 2, currentStyle.pointRadius, currentStyle.tooltipFont);
    }
  });

  // Handle webkit fullscreen change (Safari)
  document.addEventListener('webkitfullscreenchange', () => {
    if (document.webkitFullscreenElement === chartContainer) {
      currentStyle = chartStyles.fullscreen;
      chartContainer.classList.add('fullscreen-bg');
      innerChartContainer.classList.add('fullscreen-chart');
      chartTitle.style.display = 'block';
      updateChartStyle(42, 36, 4, currentStyle.pointRadius, currentStyle.tooltipFont);
    } else {
      currentStyle = chartStyles.normal;
      chartContainer.classList.remove('fullscreen-bg');
      innerChartContainer.classList.remove('fullscreen-chart');
      chartTitle.style.display = 'none';
      updateChartStyle(14, 12, 2, currentStyle.pointRadius, currentStyle.tooltipFont);
    }
  });
}

// Function to update chart style
function updateChartStyle(labelFontSize, tickFontSize, borderWidth, pointRadius, tooltipFontSize) {
  if (!elevationChart) return;

  // Update line thickness
  elevationChart.data.datasets.forEach(ds => {
    ds.borderWidth = borderWidth;
    ds.pointHoverRadius = pointRadius;     // hovered points
  });

  // Update axes
  elevationChart.options.scales.x.ticks.font = { size: tickFontSize };
  elevationChart.options.scales.y.ticks.font = { size: tickFontSize };
  elevationChart.options.scales.x.title.font = { size: labelFontSize };
  elevationChart.options.scales.y.title.font = { size: labelFontSize };

  // Update legend
  elevationChart.options.plugins.legend.labels.font = { size: labelFontSize };

  // Update tooltip font
  elevationChart.options.plugins.tooltip.bodyFont = { size: tooltipFontSize };
  elevationChart.options.plugins.tooltip.titleFont = { size: tooltipFontSize };

  elevationChart.update();
}

// Function to update chart with new data
export function updateElevationChart(labels, data, maxDistance = null) {
  if (elevationChart) {
    elevationChart.data.labels = labels;
    elevationChart.data.datasets[0].data = data;
    
    // Update scales with new data
    const minValue = Math.min(...data);
    const maxValue = Math.max(...data);
    const padding = 0.1;
    
    elevationChart.options.scales.y.suggestedMin = minValue - (Math.abs(minValue) * padding);
    elevationChart.options.scales.y.suggestedMax = maxValue + (Math.abs(maxValue) * padding);
    
    // Update x-axis scale if maxDistance is provided
    if (maxDistance !== null) {
      elevationChart.options.scales.x.max = maxDistance;
      elevationChart.options.scales.x.ticks.stepSize = Math.ceil(maxDistance / 10);  // Show ~10 ticks
    }
    
    elevationChart.update();
  }
}

// Function to start drawing
function startDrawing() {
  if (drawBtn.classList.contains("clicked")) {
    // If already in drawing mode, disable it
    activeMap.removeInteraction(drawInteraction);
    activeMap.render();
    drawBtn.disabled = false;
    drawBtn.classList.remove("clicked");

    // force focus/active state to clear so style updates immediately
    drawBtn.blur();
  } else {
    // Enable drawing mode
    drawBtn.classList.add("clicked");
    clearBtn.disabled = true;

    // Add the interaction only if it's not already on the map
    if (!activeMap.getInteractions().getArray().includes(drawInteraction)) {
      activeMap.addInteraction(drawInteraction);
    }
  }
}

// Function to clear drawings
function clearDrawing() {
  if (!clearBtn.disabled) {
    drawSource.clear();
    activeMap.removeInteraction(drawInteraction);
    activeMap.render();

    drawBtn.disabled = false;
    drawBtn.classList.remove("clicked");
    clearBtn.disabled = true;
    fullscreenBtn.disabled = true;
    newWindowBtn.disabled = true;
    zoomToLineBtn.disabled = true;
    downloadChartBtn.disabled = true;
    csvExportBtn.disabled = true;

    elevationChart.data.labels = [];          // clear labels
    elevationChart.data.datasets.forEach(ds => ds.data = []); // clear data
    elevationChart.update();                  // redraw chart
    
    // Clear stored elevation data
    storedElevationPoints = [];
    
    // Clear chart info
    clearChartInfo();
  }
}

// Function to export the chart as a PNG image
function exportChartAsPng() {
  if (!elevationChart || !elevationChart.data.labels.length) {
    alert('Please draw a line and generate elevation data first.');
    return;
  }

  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
  const link = document.createElement('a');
  link.download = `elevation-profile-${timestamp}.png`;
  link.href = elevationChart.toBase64Image();
  link.click();
}

// Function to export elevation data as CSV
function exportChartAsCsv() {
  if (!storedElevationPoints || storedElevationPoints.length === 0) {
    alert('Please draw a line and generate elevation data first.');
    return;
  }

  // Build CSV content
  const header = 'latitude,longitude,distance_km,elevation_km';
  const rows = storedElevationPoints.map(p =>
    `${p.lat},${p.lon},${p.distance.toFixed(3)},${p.elevation.toFixed(6)}`
  );
  const csvContent = [header, ...rows].join('\n');

  const timestamp = new Date().toISOString().slice(0, 19).replace(/[:]/g, '-');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `elevation-profile-${timestamp}.csv`;
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
}

// Simple configuration object
const newWindowConfig = {
  title: 'Elevation Chart',
  width: 800,
  height: 600
};

// Function to update chart info
function updateChartInfo(totalDistanceMeters, samplingPoints) {
  const totalDistanceElement = document.getElementById('totalDistanceValue');
  const samplingPointsElement = document.getElementById('samplingPointsValue');
  
  if (totalDistanceElement && samplingPointsElement) {
    // Format total distance (show in km if > 1000m, otherwise in meters)
    let totalDistanceText;
    if (totalDistanceMeters >= 1000) {
      totalDistanceText = `${(totalDistanceMeters / 1000).toFixed(2)} km`;
    } else {
      totalDistanceText = `${totalDistanceMeters.toFixed(0)} m`;
    }

    totalDistanceElement.textContent = totalDistanceText;
    samplingPointsElement.textContent = samplingPoints.toString();
  }
}

// Function to clear chart info
function clearChartInfo() {
  const totalDistanceElement = document.getElementById('totalDistanceValue');
  const samplingPointsElement = document.getElementById('samplingPointsValue');
  
  if (totalDistanceElement && samplingPointsElement) {
    totalDistanceElement.textContent = '-';
    samplingPointsElement.textContent = '-';
  }
}

function zoomToLine() {
  if (!drawSource || drawSource.getFeatures().length === 0) {
    alert('No line drawn. Please draw a line first.');
    return;
  }

  const features = drawSource.getFeatures();
  const line = features[0].getGeometry(); // Assuming only one line is drawn
  const extent = line.getExtent(); // Get the extent of the line

  // Fit the map view to the extent of the line
  activeMap.getView().fit(extent, {
    padding: [50, 50, 50, 50], // Add padding around the extent
    duration: 1000 // Smooth animation
  });
}