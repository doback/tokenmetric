import Plotly from 'plotly.js-dist-min';
import createPlotlyComponent from 'react-plotly.js/factory';

// react-plotly.js ships without a bundled Plotly by default so you can pick
// the build size that fits (full/gl/basic/dist-min/etc). We use the
// precompiled dist-min build here to keep install + bundle size down.
const Plot = createPlotlyComponent(Plotly);

export default Plot;
