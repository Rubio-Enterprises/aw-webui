<template lang="pug">
//- Adapted from vue-d3-sunburst 1.x (MIT, Copyright (c) 2018 David Desmaisons,
//- https://github.com/David-Desmaisons/Vue.D3.sunburst), which has no Vue 3 release.
//- Only what aw-webui uses is kept: arc labels, highlight on hover, zoom on click and
//- the `top` slot. A ResizeObserver replaces vue-resize-directive, and the d3 event
//- handlers take d3 v7's (event, datum) arguments.
div.graph
  div.viewport(ref="viewport")
    //- Information shown on top of the graph
    slot(name="top" :nodes="graphNodes")
</template>

<script lang="ts">
import {
  arc,
  type HierarchyRectangularNode,
  hierarchy,
  interpolate,
  partition,
  type Selection,
  scaleLinear,
  scaleSqrt,
  select,
} from 'd3';
import { defineComponent, markRaw, type PropType } from 'vue';

// A node of the data the chart is given: a name, and either a size or children
export interface SunburstDatum {
  name: string;
  size?: number;
  children?: SunburstDatum[];
  [key: string]: unknown;
}

type Node = HierarchyRectangularNode<SunburstDatum> & { id: string };

interface Extent {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

// Per-node label state, kept outside the frozen d3 nodes
interface NodeValue {
  textValue?: string | null;
  textAngle?: number;
  currentDx?: number;
}

// A node with its position relative to the zoomed node, as the label function receives it
export type SunburstLabelNode = Node & { context: { angle: number; relativeDepth: number } };

const MINIMAL_RADIUS = 20;
const ZOOM_DURATION = 750;

function recursiveName(node: HierarchyRectangularNode<SunburstDatum>): string {
  return node
    .ancestors()
    .map((n) => n.data.name)
    .join('-');
}

function getDx({ textAngle, currentDx }: NodeValue): number {
  if (textAngle !== undefined && textAngle <= 180) {
    return 5;
  }
  return currentDx && currentDx < -5 ? currentDx : -5;
}

export default defineComponent({
  name: 'Sunburst',
  props: {
    data: { type: Object as PropType<SunburstDatum>, required: false },
    // Maps a node's category to its colour
    colorScale: { type: Function as PropType<(category: string) => string>, required: true },
    // Maps a node to the category colorScale receives
    getCategoryForColor: {
      type: Function as PropType<(datum: SunburstDatum) => string>,
      default: (d: SunburstDatum) => d.name,
    },
    // Arcs narrower than this angle (radians) are hidden
    minAngleDisplayed: { type: Number, default: 0.005 },
    inAnimationDuration: { type: Number, default: 100 },
    // Returns the label of an arc, or null for none
    showLabels: {
      type: Function as PropType<(node: SunburstLabelNode) => string | null>,
      required: true,
    },
    // How far, in pixels, a label may run past its ring
    maxLabelText: { type: Number, default: 45 },
    // Opacity of the arcs off the highlighted path
    highlightOpacity: { type: Number, default: 0.3 },
  },
  data() {
    return {
      // Read by the `top` slot
      graphNodes: {
        mouseOver: null as Node | null,
        zoomed: null as Node | null,
        root: null as Node | null,
      },
      width: 0,
      height: 0,
      radius: 0,
    };
  },
  computed: {
    zoomedDepth(): number {
      return this.graphNodes.zoomed === null ? 0 : this.graphNodes.zoomed.depth;
    },
  },
  watch: {
    data: {
      handler() {
        this.onData();
      },
      deep: true,
    },
    colorScale() {
      this.getGroups()
        .select('path')
        .attr('fill', (d) => this.colorOf(d));
    },
  },
  created() {
    // d3 state, kept out of Vue's reactivity
    const scaleX = scaleLinear()
      .range([0, 2 * Math.PI])
      .clamp(true);
    const scaleY = scaleSqrt().clamp(false);
    this.scaleX = scaleX;
    this.scaleY = scaleY;
    this.arcSunburst = arc<Extent>()
      .startAngle((d) => scaleX(d.x0))
      .endAngle((d) => scaleX(d.x1))
      .innerRadius((d) => Math.max(0, scaleY(d.y0)))
      .outerRadius((d) => Math.max(0, scaleY(d.y1)));
    this.cachedNodes = {};
    this.nodes = [];
    this.root = null;
  },
  mounted() {
    const viewport = this.$refs.viewport as HTMLElement;
    this.viewport = viewport;
    this.vis = markRaw(
      select(viewport)
        .append('svg')
        .style('overflow', 'visible')
        .attr('class', 'root')
        .attr('width', '100%')
        .attr('height', '100%')
        .append('g'),
    );
    this.vis.append('defs');

    select(viewport).on('mouseleave', () => {
      this.graphNodes.mouseOver = null;
      this.resetHighlight();
    });

    this.resize(true);
    this.resizeObserver = new ResizeObserver(() => this.resize(false));
    this.resizeObserver.observe(viewport);
  },
  beforeUnmount() {
    this.resizeObserver?.disconnect();
  },
  methods: {
    colorOf(d: Node): string {
      return this.colorScale(this.getCategoryForColor(d.data));
    },
    getNodeValue({ id }: Node): NodeValue {
      let value = this.cachedNodes[id];
      if (!value) {
        value = {};
        this.cachedNodes[id] = value;
      }
      return value;
    },
    getTextAngle(d: Node): number {
      return (this.scaleX((d.x0 + d.x1) / 2) * 180) / Math.PI;
    },
    getTextTransform(d: Node): string {
      const y = this.scaleY(d.y0);
      const textAngle = this.getNodeValue(d).textAngle ?? 0;
      return `rotate(${textAngle - 90}) translate(${y},0) rotate(${textAngle < 180 ? 0 : 180})`;
    },
    getTextAnchor(d: Node): string {
      return (this.getNodeValue(d).textAngle ?? 0) < 180 ? 'start' : 'end';
    },
    computeStoreDx(d: Node): number {
      const value = this.getNodeValue(d);
      const dx = getDx(value);
      value.currentDx = dx;
      return dx;
    },
    arcClass({ depth, height }: Node): string {
      return `slice-${depth - this.zoomedDepth} depth-${depth} height-${height}`;
    },
    labelNode(d: Node): SunburstLabelNode {
      const angle = ((this.scaleX(d.x1) - this.scaleX(d.x0)) * 180) / Math.PI;
      return { ...d, context: { angle, relativeDepth: d.depth - this.zoomedDepth } };
    },
    addTextAttribute(selection: Selection<SVGTextElement, Node, SVGGElement, unknown>) {
      const textSelection = selection
        .each((d) => {
          this.getNodeValue(d).textValue = this.showLabels(this.labelNode(d));
        })
        .attr('display', (d) =>
          this.getNodeValue(d).textValue === null || d.depth === 0 ? 'none' : null,
        )
        .filter((d) => this.getNodeValue(d).textValue !== null)
        .each((d) => {
          this.getNodeValue(d).textAngle = this.getTextAngle(d);
        })
        .attr('transform', (d) => this.getTextTransform(d))
        .attr('text-anchor', (d) => this.getTextAnchor(d))
        .attr('dx', (d) => this.computeStoreDx(d))
        .text((d) => this.getNodeValue(d).textValue ?? '');
      this.adjustText(textSelection);
    },
    // Labels on the left half are anchored at their end: shift the long ones outwards
    adjustText(textSelection: Selection<SVGTextElement, Node, SVGGElement, unknown>) {
      const { scaleY, maxLabelText, getNodeValue } = this;
      textSelection
        .filter(function (node) {
          const d = getNodeValue(node);
          if (d.textValue === null || (d.textAngle ?? 0) <= 180) {
            return false;
          }
          const textLength = this.getComputedTextLength();
          const maxLength = scaleY(node.y1) - scaleY(node.y0) + maxLabelText;
          if (textLength + 5 <= maxLength) {
            return false;
          }
          d.currentDx = textLength - maxLength;
          return true;
        })
        .attr('dx', (node) => getNodeValue(node).currentDx ?? 0);
    },
    getGroups() {
      return this.vis
        .selectAll<SVGGElement, Node>('g')
        .data(this.nodes as Node[], (d: Node) => d.id);
    },
    // The clip path of a ring: the ring itself plus the label overflow
    getCircle(ring: number, ringNumberValue: number | null = null): string {
      const ringNumber = ringNumberValue ?? (this.graphNodes.root?.height ?? 0) + 1;
      const outer = this.scaleY((ring + 1) / ringNumber);
      return (
        arc()
          .innerRadius(this.scaleY(ring / ringNumber))
          .outerRadius(outer + this.maxLabelText)
          .startAngle(0)
          .endAngle(360)(undefined as never) ?? ''
      );
    },
    onData({ onlyRedraw = false } = {}) {
      const data = this.data;
      if (!data) {
        this.vis.selectAll('g').remove();
        this.graphNodes.mouseOver = null;
        this.graphNodes.zoomed = null;
        this.graphNodes.root = null;
        return;
      }

      if (!onlyRedraw) {
        const root = hierarchy(data)
          .sum((d) => d.size ?? 0)
          .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
        const nodes = partition<SunburstDatum>()(root).descendants() as Node[];
        for (const d of nodes) {
          d.id = recursiveName(d);
          Object.freeze(d);
        }
        this.root = nodes[0] ?? null;
        this.nodes = nodes;
        this.cachedNodes = {};
      }

      const zoomedNode = (this.graphNodes.zoomed ?? this.root) as Node;
      this.scaleY.domain([zoomedNode.y0, 1]);

      const rootNode = this.nodes[0] as Node;
      const ringNumber = rootNode.height + 1;
      const definitions = this.vis
        .select('defs')
        .selectAll<SVGClipPathElement, number>('clipPath')
        .data([...Array(ringNumber).keys()]);
      definitions
        .enter()
        .append('clipPath')
        .attr('id', (id) => `clip-${id}`)
        .append('path')
        .attr('clip-rule', 'evenodd')
        .merge(definitions.select<SVGPathElement>('path'))
        .attr('d', (d) => this.getCircle(d, ringNumber));
      definitions.exit().remove();

      const groups = this.getGroups();
      const newGroups = groups.enter().append('g').attr('fill-opacity', 1);
      const mergedGroups = newGroups
        .merge(groups)
        .attr('class', (d) => this.arcClass(d))
        .attr('display', (d) =>
          this.scaleX(d.x1) - this.scaleX(d.x0) > this.minAngleDisplayed ? null : 'none',
        )
        .attr('clip-path', (d) => `url(#clip-${d.depth})`);

      // Hovering an arc highlights its path and lets its label overflow the clip
      mergedGroups
        .on('mouseover', (event: MouseEvent, node) => {
          this.graphNodes.mouseOver = node;
          this.highlightPath(node);
          select(event.currentTarget as SVGGElement).attr('clip-path', null);
        })
        .on('mouseleave', (event: MouseEvent, d) => {
          select(event.currentTarget as SVGGElement).attr('clip-path', `url(#clip-${d.depth})`);
        })
        .on('click', (_event: MouseEvent, node) => this.zoomToNode(node));

      const { arcSunburst } = this;
      newGroups
        .append('path')
        .each(function (d) {
          (this as SVGPathElement & { _current?: Extent })._current = {
            x0: d.x0,
            x1: d.x1,
            y0: d.y0,
            y1: d.y1,
          };
        })
        .merge(groups.select<SVGPathElement>('path'))
        .attr('fill', (d) => this.colorOf(d))
        .transition('enter')
        .duration(this.inAnimationDuration)
        .attrTween('d', function (d) {
          const el = this as SVGPathElement & { _current?: Extent };
          const from = el._current ?? d;
          const interpolates = {
            x0: interpolate(from.x0, d.x0),
            x1: interpolate(from.x1, d.x1),
            y0: interpolate(from.y0, d.y0),
            y1: interpolate(from.y1, d.y1),
          };
          el._current = { x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1 };
          return (t: number) =>
            arcSunburst({
              x0: interpolates.x0(t),
              x1: interpolates.x1(t),
              y0: interpolates.y0(t),
              y1: interpolates.y1(t),
            }) ?? '';
        });

      const newTexts = newGroups.append('text').attr('class', 'node-info').attr('dy', '.35em');
      this.addTextAttribute(newTexts.merge(groups.select<SVGTextElement>('text')));

      groups.exit().remove();

      if (!onlyRedraw) {
        this.graphNodes.root = markRaw(rootNode);
      }
    },
    resize(onMount: boolean) {
      const width = this.viewport.clientWidth;
      const height = this.viewport.clientHeight;
      if (!onMount && width === this.width && height === this.height) return;
      this.vis
        .attr('width', width)
        .attr('height', height)
        .attr('transform', `translate(${width / 2}, ${height / 2} )`);
      this.width = width;
      this.height = height;
      this.radius = Math.min(width, height) / 2;
      this.updateScaleY();
      this.onData({ onlyRedraw: !onMount });
    },
    updateScaleY() {
      const scaleYMin = this.zoomedDepth > 0 ? MINIMAL_RADIUS : 0;
      return this.scaleY.range([scaleYMin, this.radius]);
    },
    // Dims every arc not on the path from the root to this node
    highlightPath(node: Node) {
      const sequence = node.ancestors();
      const visible = this.vis.selectAll<SVGGElement, Node>('g');
      visible.filter((d) => !sequence.includes(d)).attr('fill-opacity', this.highlightOpacity);
      visible.filter((d) => sequence.includes(d)).attr('fill-opacity', 1);
    },
    resetHighlight() {
      this.vis.selectAll('g').attr('fill-opacity', 1);
    },
    zoomToNode(node: Node) {
      this.graphNodes.zoomed = markRaw(node);

      const descendants = node.descendants();
      const textNodes = this.vis.selectAll<SVGTextElement, Node>('text');

      const updateText = () => {
        const futureVisibleArcs = textNodes
          .filter((d) => d !== node && descendants.includes(d))
          .attr('display', null);
        this.addTextAttribute(futureVisibleArcs as never);
      };

      textNodes.filter((d) => d === node || !descendants.includes(d)).attr('display', 'none');

      this.vis.selectAll<SVGGElement, Node>('g').attr('class', (d) => this.arcClass(d));

      const { arcSunburst, minAngleDisplayed, scaleX, scaleY } = this;
      const transitionSelection = this.vis
        .transition('zoom')
        .duration(ZOOM_DURATION)
        .tween('scale', () => {
          const xd = interpolate(scaleX.domain(), [node.x0, node.x1]);
          const yd = interpolate(scaleY.domain(), [node.y0, 1]);
          const firstY = node.y0 > 0 ? MINIMAL_RADIUS : 0;
          const yr = interpolate(scaleY.range(), [firstY, this.radius]);
          return (t: number) => {
            scaleX.domain(xd(t));
            scaleY.domain(yd(t)).range(yr(t));
          };
        });

      let countDown = 0;
      transitionSelection
        .selectAll<SVGTextElement, Node>('text')
        .filter((d) => this.getNodeValue(d).textValue !== null)
        .each(() => {
          countDown++;
        })
        .tween('text.angle', (d) => () => {
          this.getNodeValue(d).textAngle = this.getTextAngle(d);
        })
        .attrTween('transform', (d) => () => this.getTextTransform(d))
        .attrTween('text-anchor', (d) => () => this.getTextAnchor(d))
        .attrTween('dx', (d) => () => String(this.computeStoreDx(d)))
        .on('end', () => {
          if (--countDown === 0) {
            updateText();
          }
        });

      transitionSelection
        .selectAll<SVGPathElement, Node>('path')
        .attrTween('d', (d) => () => arcSunburst(d) ?? '');

      transitionSelection
        .selectAll<SVGGElement, Node>('g')
        .filter((d) => descendants.includes(d))
        .attrTween(
          'display',
          (d) => () => (scaleX(d.x1) - scaleX(d.x0) > minAngleDisplayed ? '' : 'none'),
        );

      this.vis
        .select('defs')
        .selectAll<SVGPathElement, number>('path')
        .transition('zoom')
        .duration(ZOOM_DURATION)
        .attrTween('d', (d) => () => this.getCircle(d));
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
