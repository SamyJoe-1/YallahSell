/**
 * In-house chart kit. Plain SVG, no dependency, themed by the app's CSS
 * variables and vector in print (which is what makes the PDF export work).
 * See `primitives.tsx` for the reasoning and the shared maths.
 */
export { BarChart, type BarSeries } from "./BarChart";
export { DonutChart, type Slice } from "./DonutChart";
export { FunnelChart, type FunnelStage } from "./FunnelChart";
export { HeatMap } from "./HeatMap";
export { LineChart, type LineSeries } from "./LineChart";
export { RadialGauge } from "./RadialGauge";
export { Sparkline } from "./Sparkline";
export { Legend, SERIES, STATUS_COLOR, type LegendItem } from "./primitives";
