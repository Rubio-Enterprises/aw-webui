<template lang="pug">
div.graph
  div.viewport(ref="viewport")
    //- Information shown on top of the graph
    slot(name="top" :nodes="graphNodes")
</template>

<script lang="ts">
// The Vue side of the category sunburst; sunburstChart.ts draws it.
import { defineComponent, markRaw, type PropType } from 'vue';
import {
  SunburstChart,
  type SunburstDatum,
  type SunburstLabelNode,
  type SunburstNode,
  type SunburstOptions,
} from './sunburstChart';

// The chart and its observer, kept out of Vue's reactivity
const charts = new WeakMap<object, { chart: SunburstChart; observer?: ResizeObserver }>();

export default defineComponent({
  name: 'sunburst-chart',
  props: {
    data: { type: Object as PropType<SunburstDatum>, required: false },
    // Maps a node's category to its colour
    colorScale: { type: Function as PropType<(category: string) => string>, required: true },
    // Maps a node to the category colorScale receives
    getCategoryForColor: {
      type: Function as PropType<(datum: SunburstDatum) => string>,
      default: (d: SunburstDatum) => d.name,
    },
    // Returns the label of an arc, or null for none
    showLabels: {
      type: Function as PropType<(node: SunburstLabelNode) => string | null>,
      required: true,
    },
    // Arcs narrower than this angle (radians) are hidden
    minAngleDisplayed: { type: Number, default: 0.005 },
    inAnimationDuration: { type: Number, default: 100 },
    // How far, in pixels, a label may run past its ring
    maxLabelText: { type: Number, default: 45 },
    // Opacity of the arcs off the highlighted path
    highlightOpacity: { type: Number, default: 0.3 },
  },
  data() {
    return {
      // Read by the `top` slot
      graphNodes: {
        mouseOver: null as SunburstNode | null,
        zoomed: null as SunburstNode | null,
        root: null as SunburstNode | null,
      },
    };
  },
  watch: {
    data: {
      handler() {
        this.chart()?.draw(this.data);
      },
      deep: true,
    },
    colorScale() {
      const chart = this.chart();
      if (!chart) return;
      chart.options = this.chartOptions();
      chart.recolor();
    },
  },
  mounted() {
    const chart = new SunburstChart(this.$refs.viewport as HTMLElement, this.chartOptions(), {
      mouseOver: (node) => {
        this.graphNodes.mouseOver = node && markRaw(node);
      },
      zoomed: (node) => {
        this.graphNodes.zoomed = markRaw(node);
      },
      rootChanged: (node) => {
        this.graphNodes.root = node && markRaw(node);
      },
    });
    const observer =
      typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => {
            if (chart.resize(false)) chart.draw(this.data, { onlyRedraw: true });
          });
    charts.set(this, { chart, observer });
    chart.resize(true);
    chart.draw(this.data);
    observer?.observe(this.$refs.viewport as HTMLElement);
  },
  beforeUnmount() {
    charts.get(this)?.observer?.disconnect();
    charts.delete(this);
  },
  methods: {
    chart(): SunburstChart | undefined {
      return charts.get(this)?.chart;
    },
    chartOptions(): SunburstOptions {
      return {
        color: (datum) => this.colorScale(this.getCategoryForColor(datum)),
        label: (node) => this.showLabels(node),
        minAngleDisplayed: this.minAngleDisplayed,
        inAnimationDuration: this.inAnimationDuration,
        maxLabelText: this.maxLabelText,
        highlightOpacity: this.highlightOpacity,
      };
    },
    // The radial scale, for callers fitting labels to their ring
    scaleY(y: number): number | undefined {
      return this.chart()?.scaleY(y);
    },
  },
});
</script>

<style lang="scss" scoped>
.graph {
  height: 100%;
  width: 100%;
  display: flex;
  flex-flow: column wrap;
}

.viewport {
  width: 100%;
  flex: 1 1 auto;
}
</style>

<style lang="scss">
svg {
  text.node-info {
    pointer-events: none;
    font-size: 8px;
    overflow: hidden;
  }

  @for $i from 1 through 4 {
    .slice-#{$i} text.node-info {
      font-size: #{12 - $i}px;
    }
  }
}
</style>
