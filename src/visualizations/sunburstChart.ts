// The zoomable category sunburst, drawn with d3.
//
// Adapted from vue-d3-sunburst 1.x (MIT, Copyright (c) 2018 David Desmaisons,
// https://github.com/David-Desmaisons/Vue.D3.sunburst), which has no Vue 3 release.
// Only what aw-webui uses is kept: arc labels, highlight on hover and zoom on click.
// The d3 event handlers take d3 v7's (event, datum) arguments.
import {
  arc,
  type HierarchyRectangularNode,
  hierarchy,
  interpolate,
  partition,
  type ScaleLinear,
  type ScalePower,
  type Selection,
  scaleLinear,
  scaleSqrt,
  select,
} from 'd3';
// Adds selection.transition(). d3 marks itself free of side effects, so a bundler drops
// this patch unless it is imported on its own.
import 'd3-transition';

// A node of the data the chart is given: a name, and either a size or children
export interface SunburstDatum {
  name: string;
  size?: number;
  children?: SunburstDatum[];
  parent?: string[];
}

export type SunburstNode = HierarchyRectangularNode<SunburstDatum> & { id: string };

// A node with its position relative to the zoomed node, as the label function receives it
export type SunburstLabelNode = SunburstNode & {
  context: { angle: number; relativeDepth: number };
};

export interface SunburstOptions {
  // The colour of a node
  color: (datum: SunburstDatum) => string;
  // The label of an arc, or null for none
  label: (node: SunburstLabelNode) => string | null;
  // Arcs narrower than this angle (radians) are hidden
  minAngleDisplayed: number;
  inAnimationDuration: number;
  // How far, in pixels, a label may run past its ring
  maxLabelText: number;
  // Opacity of the arcs off the highlighted path
  highlightOpacity: number;
}

// What the chart reports to the component that shows it
export interface SunburstListener {
  mouseOver(node: SunburstNode | null): void;
  zoomed(node: SunburstNode): void;
  rootChanged(node: SunburstNode | null): void;
}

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

type PathWithExtent = SVGPathElement & { _current?: Extent };
type Groups = Selection<SVGGElement, SunburstNode, SVGGElement, unknown>;
type Texts = Selection<SVGTextElement, SunburstNode, SVGGElement, unknown>;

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

function extentOf(d: Extent): Extent {
  return { x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1 };
}

export class SunburstChart {
  readonly scaleX: ScaleLinear<number, number>;
  readonly scaleY: ScalePower<number, number>;
  private readonly arcPath;
  private readonly vis: Selection<SVGGElement, unknown, null, undefined>;
  private cachedNodes: Record<string, NodeValue> = {};
  private nodes: SunburstNode[] = [];
  private root: SunburstNode | null = null;
  private zoomed: SunburstNode | null = null;
  private radius = 0;
  private width = 0;
  private height = 0;

  constructor(
    private readonly viewport: HTMLElement,
    public options: SunburstOptions,
    private readonly listener: SunburstListener,
  ) {
    const scaleX = scaleLinear()
      .range([0, 2 * Math.PI])
      .clamp(true);
    const scaleY = scaleSqrt().clamp(false);
    this.scaleX = scaleX;
    this.scaleY = scaleY;
    this.arcPath = arc<Extent>()
      .startAngle((d) => scaleX(d.x0))
      .endAngle((d) => scaleX(d.x1))
      .innerRadius((d) => Math.max(0, scaleY(d.y0)))
      .outerRadius((d) => Math.max(0, scaleY(d.y1)));

    this.vis = select(viewport)
      .append('svg')
      .style('overflow', 'visible')
      .attr('class', 'root')
      .attr('width', '100%')
      .attr('height', '100%')
      .append('g');
    this.vis.append('defs');

    select(viewport).on('mouseleave', () => {
      this.listener.mouseOver(null);
      this.resetHighlight();
    });
  }

  private get zoomedDepth(): number {
    return this.zoomed === null ? 0 : this.zoomed.depth;
  }

  // Sizes the chart to its viewport; returns false when the size has not changed
  resize(force: boolean): boolean {
    const width = this.viewport.clientWidth;
    const height = this.viewport.clientHeight;
    if (!force && width === this.width && height === this.height) return false;
    this.vis
      .attr('width', width)
      .attr('height', height)
      .attr('transform', `translate(${width / 2}, ${height / 2} )`);
    this.width = width;
    this.height = height;
    this.radius = Math.min(width, height) / 2;
    this.scaleY.range([this.zoomedDepth > 0 ? MINIMAL_RADIUS : 0, this.radius]);
    return true;
  }

  recolor() {
    this.groups()
      .select('path')
      .attr('fill', (d) => this.options.color(d.data));
  }

  // Draws the data; with onlyRedraw, redraws the current nodes at the current size
  draw(data: SunburstDatum | undefined, { onlyRedraw = false } = {}) {
    if (!data) {
      this.vis.selectAll('g').remove();
      this.root = null;
      this.zoomed = null;
      this.listener.mouseOver(null);
      this.listener.rootChanged(null);
      return;
    }

    if (!onlyRedraw || this.root === null) {
      const root = hierarchy(data)
        .sum((d) => d.size ?? 0)
        .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
      const nodes = partition<SunburstDatum>()(root).descendants() as SunburstNode[];
      for (const d of nodes) {
        d.id = recursiveName(d);
        Object.freeze(d);
      }
      this.nodes = nodes;
      this.root = nodes[0] ?? null;
      this.cachedNodes = {};
    }
    const rootNode = this.root;
    if (rootNode === null) return;

    const zoomedNode = this.zoomed ?? rootNode;
    this.scaleY.domain([zoomedNode.y0, 1]);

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
      .attr('d', (ring) => this.ringClip(ring, ringNumber));
    definitions.exit().remove();

    const groups = this.groups();
    const newGroups = groups.enter().append('g').attr('fill-opacity', 1);
    const mergedGroups = newGroups
      .merge(groups)
      .attr('class', (d) => this.arcClass(d))
      .attr('display', (d) => (this.arcAngle(d) > this.options.minAngleDisplayed ? null : 'none'))
      .attr('clip-path', (d) => `url(#clip-${d.depth})`);

    // Hovering an arc highlights its path and lets its label overflow the clip
    mergedGroups
      .on('mouseover', (event: MouseEvent, node) => {
        this.listener.mouseOver(node);
        this.highlightPath(node);
        select(event.currentTarget as SVGGElement).attr('clip-path', null);
      })
      .on('mouseleave', (event: MouseEvent, d) => {
        select(event.currentTarget as SVGGElement).attr('clip-path', `url(#clip-${d.depth})`);
      })
      .on('click', (_event: MouseEvent, node) => this.zoomToNode(node));

    const arcPath = this.arcPath;
    newGroups
      .append('path')
      .each(function (d) {
        (this as PathWithExtent)._current = extentOf(d);
      })
      .merge(groups.select<SVGPathElement>('path'))
      .attr('fill', (d) => this.options.color(d.data))
      .transition('enter')
      .duration(this.options.inAnimationDuration)
      .attrTween('d', function (d) {
        const el = this as PathWithExtent;
        const from = el._current ?? d;
        const x0 = interpolate(from.x0, d.x0);
        const x1 = interpolate(from.x1, d.x1);
        const y0 = interpolate(from.y0, d.y0);
        const y1 = interpolate(from.y1, d.y1);
        el._current = extentOf(d);
        return (t: number) => arcPath({ x0: x0(t), x1: x1(t), y0: y0(t), y1: y1(t) }) ?? '';
      });

    const newTexts = newGroups.append('text').attr('class', 'node-info').attr('dy', '.35em');
    this.addTextAttribute(newTexts.merge(groups.select<SVGTextElement>('text')));

    groups.exit().remove();

    if (!onlyRedraw) {
      this.listener.rootChanged(rootNode);
    }
  }

  private groups(): Groups {
    return this.vis
      .selectAll<SVGGElement, SunburstNode>('g')
      .data(this.nodes, (d) => (d as SunburstNode).id);
  }

  private nodeValue({ id }: SunburstNode): NodeValue {
    let value = this.cachedNodes[id];
    if (!value) {
      value = {};
      this.cachedNodes[id] = value;
    }
    return value;
  }

  private arcAngle(d: Extent): number {
    return this.scaleX(d.x1) - this.scaleX(d.x0);
  }

  private textAngle(d: SunburstNode): number {
    return (this.scaleX((d.x0 + d.x1) / 2) * 180) / Math.PI;
  }

  private textTransform(d: SunburstNode): string {
    const y = this.scaleY(d.y0);
    const angle = this.nodeValue(d).textAngle ?? 0;
    return `rotate(${angle - 90}) translate(${y},0) rotate(${angle < 180 ? 0 : 180})`;
  }

  private textAnchor(d: SunburstNode): string {
    return (this.nodeValue(d).textAngle ?? 0) < 180 ? 'start' : 'end';
  }

  private storeDx(d: SunburstNode): number {
    const value = this.nodeValue(d);
    const dx = getDx(value);
    value.currentDx = dx;
    return dx;
  }

  private arcClass({ depth, height }: SunburstNode): string {
    return `slice-${depth - this.zoomedDepth} depth-${depth} height-${height}`;
  }

  private labelNode(d: SunburstNode): SunburstLabelNode {
    const angle = (this.arcAngle(d) * 180) / Math.PI;
    return Object.assign(Object.create(Object.getPrototypeOf(d)), d, {
      context: { angle, relativeDepth: d.depth - this.zoomedDepth },
    });
  }

  private addTextAttribute(selection: Texts) {
    const texts = selection
      .each((d) => {
        this.nodeValue(d).textValue = this.options.label(this.labelNode(d));
      })
      .attr('display', (d) =>
        this.nodeValue(d).textValue === null || d.depth === 0 ? 'none' : null,
      )
      .filter((d) => this.nodeValue(d).textValue !== null)
      .each((d) => {
        this.nodeValue(d).textAngle = this.textAngle(d);
      })
      .attr('transform', (d) => this.textTransform(d))
      .attr('text-anchor', (d) => this.textAnchor(d))
      .attr('dx', (d) => this.storeDx(d))
      .text((d) => this.nodeValue(d).textValue ?? '');
    this.adjustText(texts);
  }

  // Labels on the left half are anchored at their end: shift the long ones outwards
  private adjustText(texts: Texts) {
    const { scaleY } = this;
    const maxLabelText = this.options.maxLabelText;
    const nodeValue = (node: SunburstNode) => this.nodeValue(node);
    texts
      .filter(function (node) {
        const d = nodeValue(node);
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
      .attr('dx', (node) => nodeValue(node).currentDx ?? 0);
  }

  // The clip path of a ring: the ring itself plus the label overflow
  private ringClip(ring: number, ringNumberValue: number | null = null): string {
    const ringNumber = ringNumberValue ?? (this.root?.height ?? 0) + 1;
    const outer = this.scaleY((ring + 1) / ringNumber);
    return (
      arc<null>()
        .innerRadius(this.scaleY(ring / ringNumber))
        .outerRadius(outer + this.options.maxLabelText)
        .startAngle(0)
        .endAngle(360)(null) ?? ''
    );
  }

  // Dims every arc not on the path from the root to this node
  private highlightPath(node: SunburstNode) {
    const sequence = node.ancestors();
    const visible = this.vis.selectAll<SVGGElement, SunburstNode>('g');
    visible
      .filter((d) => !sequence.includes(d))
      .attr('fill-opacity', this.options.highlightOpacity);
    visible.filter((d) => sequence.includes(d)).attr('fill-opacity', 1);
  }

  private resetHighlight() {
    this.vis.selectAll('g').attr('fill-opacity', 1);
  }

  zoomToNode(node: SunburstNode) {
    this.zoomed = node;
    this.listener.zoomed(node);

    const descendants: SunburstNode[] = node.descendants() as SunburstNode[];
    const textNodes = this.vis.selectAll<SVGTextElement, SunburstNode>('text');

    const updateText = () => {
      const futureVisibleArcs = textNodes
        .filter((d) => d !== node && descendants.includes(d))
        .attr('display', null);
      this.addTextAttribute(futureVisibleArcs as unknown as Texts);
    };

    textNodes.filter((d) => d === node || !descendants.includes(d)).attr('display', 'none');

    this.vis.selectAll<SVGGElement, SunburstNode>('g').attr('class', (d) => this.arcClass(d));

    const { arcPath, scaleX, scaleY } = this;
    const minAngleDisplayed = this.options.minAngleDisplayed;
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
      .selectAll<SVGTextElement, SunburstNode>('text')
      .filter((d) => this.nodeValue(d).textValue !== null)
      .each(() => {
        countDown++;
      })
      .tween('text.angle', (d) => () => {
        this.nodeValue(d).textAngle = this.textAngle(d);
      })
      .attrTween('transform', (d) => () => this.textTransform(d))
      .attrTween('text-anchor', (d) => () => this.textAnchor(d))
      .attrTween('dx', (d) => () => String(this.storeDx(d)))
      .on('end', () => {
        if (--countDown === 0) {
          updateText();
        }
      });

    transitionSelection
      .selectAll<SVGPathElement, SunburstNode>('path')
      .attrTween('d', (d) => () => arcPath(d) ?? '');

    transitionSelection
      .selectAll<SVGGElement, SunburstNode>('g')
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
      .attrTween('d', (ring) => () => this.ringClip(ring));
  }
}
