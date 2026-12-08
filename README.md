# Elevation Chart

A reusable elevation profile charting library for geospatial applications. This package provides interactive elevation profile visualization for geographical data with support for drawing lines on maps and generating elevation profiles.

## Features

- **Interactive Elevation Profiles**: Draw lines on a map and visualize elevation data
- **Multiple Export Formats**: Export charts as PNG or elevation data as CSV
- **Fullscreen Mode**: View charts in fullscreen with enhanced styling
- **New Window Support**: Open charts in a separate window
- **Responsive Design**: Works on desktop and mobile devices
- **Customizable Styling**: Easy to theme and style
- **Chart Interactions**: Hover over data points to highlight corresponding map locations

## Dependencies

This package requires the following peer dependencies:

- **chart.js** (>=3.0.0): For chart rendering
- **ol** (OpenLayers, >=10.0.0): For map interactions

## Installation

### Using npm with GitHub URL

```bash
npm install github:muntrob/elevation-chart
```

### Using npm with git+https

```bash
npm install git+https://github.com/muntrob/elevation-chart.git
```

### Using yarn

```bash
yarn add github:muntrob/elevation-chart
```

## Usage

### Basic Setup

```javascript
import { initElevationChart, drawLayer } from 'elevation-chart';
import 'elevation-chart/css';

// Add the draw layer to your map
map.addLayer(drawLayer);

// Initialize the elevation chart
initElevationChart({
  map: myOpenLayersMap,
  dtmLayer: myDTMDataLayer,
  targetContainer: document.getElementById('chart-container')
});
```

### Configuration

The `initElevationChart` function accepts a configuration object with the following properties:

| Property | Type | Description |
|----------|------|-------------|
| `map` | ol/Map | Your OpenLayers map instance |
| `dtmLayer` | ol/layer/Layer | The DTM/elevation data layer for querying elevation values |
| `targetContainer` | HTMLElement | The DOM element where the chart will be rendered (defaults to `#plot`) |

### Exported Functions and Objects

#### `initElevationChart(config)`
Initializes the elevation chart module with the given configuration.

#### `updateElevationChart(labels, data, maxDistance)`
Updates the elevation chart with new data.

**Parameters:**
- `labels` (Array<string>): X-axis labels (distance values)
- `data` (Array<number>): Y-axis data (elevation values)
- `maxDistance` (number): Maximum distance for the x-axis

#### `drawLayer`
Pre-created drawing layer that should be added to your map.

#### `drawSource`
Vector source for the drawn lines.

#### `highlightPointLayer`
Layer for highlighting points when hovering over the chart.

## Styling

The package comes with default styles in `index.css`. You can override these styles by importing the CSS and adding your own CSS rules:

```javascript
import 'elevation-chart/css';

/* Your custom styles */
#chartContainer {
  height: 400px; /* Override default height */
}
```

## Chart Elements

The elevation chart creates several DOM elements:

- `#chartContainer`: Main chart canvas container
- `#outerChartContainer`: Wrapper for chart and controls
- `#chartTitle`: Title shown in fullscreen mode
- `#chartInfoContainer`: Statistics about the drawn line
- `#buttonContainer`: Button controls for chart operations
- `#elevationChart`: The actual canvas element

### Available Buttons

- **Draw** (pen icon): Start/stop drawing mode
- **Clear** (trash icon): Clear all drawings
- **Fullscreen** (expand icon): Enter fullscreen mode
- **New Window**: Open chart in a separate window
- **Zoom to Line**: Zoom map to fit the drawn line
- **Export PNG** (download icon): Save chart as PNG image
- **Export CSV** (file icon): Export elevation data as CSV

## Browser Support

- Chrome/Edge: Full support
- Firefox: Full support
- Safari: Full support (with webkit-prefixed fullscreen APIs)
- IE11: Limited support (lacks some ES6 features)

## Examples

### Complete Example

```javascript
import { initElevationChart, drawLayer } from 'elevation-chart';
import 'elevation-chart/css';

// Initialize your map
const map = new ol.Map({
  target: 'map',
  layers: [baseLayer, dtmLayer],
  view: new ol.View({ center: [0, 0], zoom: 10 })
});

// Add drawing layer
map.addLayer(drawLayer);

// Initialize elevation chart
initElevationChart({
  map: map,
  dtmLayer: dtmLayer,
  targetContainer: document.getElementById('elevation-chart')
});
```

## CSV Export Format

The CSV export includes the following columns:

```
latitude,longitude,distance_km,elevation_km
```

Each row represents a sample point along the drawn line.

## License

ISC

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## Support

For issues and questions, please use the GitHub Issues page.
