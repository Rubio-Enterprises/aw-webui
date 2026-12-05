<script lang="ts">
// Draws a Font Awesome icon from src/util/icons.ts as an inline SVG, sized and classed the way
// vue-awesome 3 (MIT, GU Yiling), which had no Vue 3 release, drew it: the longer side is
// 16px times `scale`, and the root carries `fa-icon` (styled in style.scss).
import { defineComponent, h } from 'vue';
import { icons } from '~/util/icons';

export default defineComponent({
  name: 'FaIcon',
  props: {
    name: { type: String, required: true },
    scale: { type: [Number, String], default: 1 },
    spin: Boolean,
    pulse: Boolean,
    inverse: Boolean,
    flip: { type: String, default: undefined },
    label: { type: String, default: undefined },
    title: { type: String, default: undefined },
  },
  computed: {
    definition() {
      const icon = icons[this.name];
      if (!icon) console.warn(`Unknown icon "${this.name}": add it to src/util/icons.ts.`);
      return icon;
    },
    normalizedScale(): number {
      const scale = Number(this.scale);
      return Number.isNaN(scale) || scale <= 0 ? 1 : scale;
    },
  },
  render() {
    const definition = this.definition;
    if (!definition) return null;
    const [width, height, , , pathData] = definition.icon;
    const ratio = Math.max(width, height) / 16;
    const labelled = Boolean(this.label || this.title);
    return h(
      'svg',
      {
        class: {
          'fa-icon': true,
          'fa-spin': this.spin,
          'fa-pulse': this.pulse,
          'fa-inverse': this.inverse,
          'fa-flip-horizontal': this.flip === 'horizontal',
          'fa-flip-vertical': this.flip === 'vertical',
        },
        style: this.normalizedScale === 1 ? undefined : { fontSize: `${this.normalizedScale}em` },
        role: labelled ? 'img' : undefined,
        'aria-label': this.label,
        'aria-hidden': String(!labelled),
        width: (width / ratio) * this.normalizedScale,
        height: (height / ratio) * this.normalizedScale,
        viewBox: `0 0 ${width} ${height}`,
        focusable: 'false',
      },
      [
        ...(this.title ? [h('title', this.title)] : []),
        ...(Array.isArray(pathData) ? pathData : [pathData]).map((d) => h('path', { d })),
      ],
    );
  },
});
</script>

<style>
.fa-icon {
  display: inline-block;
  fill: currentColor;
}

.fa-flip-horizontal {
  transform: scale(-1, 1);
}

.fa-flip-vertical {
  transform: scale(1, -1);
}

.fa-spin {
  animation: fa-spin 1s 0s infinite linear;
}

.fa-inverse {
  color: #fff;
}

.fa-pulse {
  animation: fa-spin 1s infinite steps(8);
}

@keyframes fa-spin {
  0% {
    transform: rotate(0deg);
  }
  100% {
    transform: rotate(360deg);
  }
}
</style>
