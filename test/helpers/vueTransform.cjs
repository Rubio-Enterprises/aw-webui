// Jest transform for single-file components: @vue/vue3-jest, then CommonJS modules.
//
// vue3-jest 29.2.6 compiles a TypeScript component's template with
// `transpileModule(code, { tsconfig })`, a key TypeScript ignores, so the template
// keeps TypeScript's default module kind. From TypeScript 6 that is ES modules,
// which Jest cannot run; the plugin turns the remaining imports into requires.
const { transformSync } = require('@babel/core');
const vueJest = require('@vue/vue3-jest');

module.exports = {
  getCacheKey: vueJest.getCacheKey,
  process(source, filename, options) {
    const result = vueJest.process(source, filename, options);
    const { code } = transformSync(result.code, {
      filename,
      babelrc: false,
      configFile: false,
      plugins: ['@babel/plugin-transform-modules-commonjs'],
      sourceMaps: false,
    });
    return { code, map: result.map };
  },
};
