// Neither `react-plotly.js` nor `plotly.js-dist-min` ship first-party
// TypeScript declarations. These minimal ambient modules unblock
// compilation; feel free to replace with `@types/plotly.js` +
// `@types/react-plotly.js` (community-maintained) if you want full
// autocomplete on the Plotly config/layout objects.

declare module 'plotly.js-dist-min' {
  const Plotly: any;
  export default Plotly;
  // Loose aliases so `import type { Data, Layout } from 'plotly.js-dist-min'`
  // type-checks without pulling in the full @types/plotly.js package.
  export type Data = Record<string, any>;
  export type Layout = Record<string, any>;
  export type Config = Record<string, any>;
}

declare module 'react-plotly.js/factory' {
  import { Component } from 'react';
  const createPlotlyComponent: (plotly: any) => typeof Component<any>;
  export default createPlotlyComponent;
}
