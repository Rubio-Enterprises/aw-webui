// vue-color's types import tinycolor2, which ships no types of its own. This covers the
// parts aw-webui and vue-color's declarations use.
declare module 'tinycolor2' {
  namespace tinycolor {
    type ColorInput = string | Record<string, unknown>;
    interface Instance {
      getAlpha(): number;
      toHexString(): string;
      toRgbString(): string;
    }
  }
  function tinycolor(color?: tinycolor.ColorInput): tinycolor.Instance;
  export default tinycolor;
}
