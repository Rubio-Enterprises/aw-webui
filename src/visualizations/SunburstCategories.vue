<template lang="pug">
sunburst.sunburst-categories(:data="data", :colorScale="colorfunc", :getCategoryForColor="categoryForColor", :showLabels="labelFor", ref="sunburst")
  // Add information to be displayed on top of the graph
  template(#top="{ nodes }")
    div.info
      div(v-if="nodes.mouseOver !== null && nodes.mouseOver")
        div.parent {{ nodes.mouseOver.data.parent ? nodes.mouseOver.data.parent.join(" > ") : " " }}
        div.name {{ nodes.mouseOver.data.name }}
        div {{ friendlyduration(nodes.mouseOver.value) }}
        div ({{ Math.round(100 * nodes.mouseOver.value / nodes.root.value) }}%)
</template>

<script lang="ts">
import { defineComponent } from 'vue';

import { useCategoryStore } from '~/stores/categories';
import { useSettingsStore } from '~/stores/settings';
import { getColorFromCategory } from '~/util/color';
import { fitLabel, measureText, sunburstLabelFontPx } from '~/util/sunburstLabels';
import { isDarkThemeApplied } from '~/util/theme';
import Sunburst from './Sunburst.vue';
import type { SunburstDatum, SunburstLabelNode } from './sunburstChart';

const example_data = {
  name: 'flare',
  children: [
    {
      name: 'analytics',
      children: [
        {
          name: 'cluster',
          children: [
            { name: 'AgglomerativeCluster', size: 3938 },
            { name: 'CommunityStructure', size: 3812 },
            { name: 'HierarchicalCluster', size: 6714 },
            { name: 'MergeEdge', size: 743 },
          ],
        },
        {
          name: 'optimization',
          children: [{ name: 'AspectRatioBanker', size: 7074 }],
        },
      ],
    },
  ],
};

const SEP = '>';

// The parts of the sunburst component instance that labelFor reads
interface SunburstRef {
  scaleY(y: number): number | undefined;
  maxLabelText: number;
  $el: Element;
}

export default defineComponent({
  components: {
    sunburst: Sunburst,
  },
  props: {
    data: {
      type: Object,
      default: () => example_data,
    },
  },
  methods: {
    // Called by the sunburst for each arc with the node and its zoom context.
    // Truncates the name to the radial space where it stays visible: the ring
    // itself when child arcs are drawn over the next ring, otherwise the ring
    // plus the library's maxLabelText overflow (minus its 5px text offset).
    labelFor: function (node: SunburstLabelNode): string | null {
      const name = node.data.name;
      const chart = this.$refs.sunburst as SunburstRef | undefined;
      const inner = chart?.scaleY(node.y0);
      const outer = chart?.scaleY(node.y1);
      if (!chart || inner === undefined || outer === undefined) return name;
      const overflow = node.children ? 0 : chart.maxLabelText;
      const maxWidth = outer - inner + overflow - 6;
      const fontPx = sunburstLabelFontPx(node.context.relativeDepth);
      const fontFamily = getComputedStyle(chart.$el).fontFamily;
      return fitLabel(name, maxWidth, (s) => measureText(s, fontPx, fontFamily));
    },
    categoryForColor: (d: SunburstDatum) => {
      const category = d.parent ? d.parent.concat([d.name]) : [d.name];
      return category.join(SEP);
    },
    colorfunc: (s: string) => {
      // 'All' needs to be bright if light theme, and dark if dark theme
      // ('auto' resolves to the theme actually applied to the page, so it
      // stays in sync with the dark stylesheet managed by App.vue/Theme.vue)
      if (s === 'All') {
        const theme = useSettingsStore().theme;
        const resolved = theme === 'auto' ? (isDarkThemeApplied() ? 'dark' : 'light') : theme;
        return resolved === 'dark' ? '#333' : '#fff';
      }

      const categoryStore = useCategoryStore();
      const cat = categoryStore.get_category(s.split(SEP));
      const color = getColorFromCategory(cat, categoryStore.classes);
      return color;
    },
  },
});
</script>

<style lang="scss" scoped>
// Labels on the outermost ring may extend past the chart radius by up to the
// sunburst's maxLabelText (45px by default). The chart sizes itself to fit the
// container, so reserve that space on the sides or the labels get clipped when
// the container is narrow (e.g. on phones).
.sunburst-categories {
  padding: 0 45px;
}

.info {
  width: 300px;
  height: 100px;
  padding: 20px;
  position: absolute;
  top: 50%;
  left: 50%;
  z-level: 10;
  pointer-events: none;
  text-align: center;
  margin-left: -150px;
  margin-top: -70px;

  .name {
    font-size: 1.5em;
  }

  .parent {
    font-size: 0.8em;
  }
}
</style>
