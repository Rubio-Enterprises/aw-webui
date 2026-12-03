// Jest transform for single-file components: @vue/vue3-jest with two corrections.
//
// vue3-jest 29.2.6 compiles a TypeScript component's template with
// `transpileModule(code, { tsconfig })`, a key TypeScript ignores, so the template
// keeps TypeScript's default module kind. From TypeScript 6 that is ES modules,
// which Jest cannot run, and vue3-jest skips attaching the render function. The
// Babel pass below turns the template's imports into requires and attaches render.
//
// vue3-jest also compiles <script lang="ts"> for ES5, where `[...map]` becomes an
// empty array without downlevelIteration. The `ts` transformer compiles it for ES2020.
const { transformSync } = require('@babel/core');
const ts = require('typescript');
const vueJest = require('@vue/vue3-jest');

const typescript = {
  process(source, filename) {
    const { outputText, sourceMapText } = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        isolatedModules: true,
        sourceMap: true,
      },
      fileName: filename,
    });
    // vue3-jest maps the script's lines into the component with this map
    const code = `${outputText.replace(/\/\/# sourceMappingURL=.*$/, '')}\n`;
    return { code, map: JSON.parse(sourceMapText) };
  },
};

function withTsTransform(options) {
  const config = options.config ?? {};
  const globals = config.globals ?? {};
  const vueJestConfig = globals['vue-jest'] ?? {};
  return {
    ...options,
    config: {
      ...config,
      globals: {
        ...globals,
        'vue-jest': { ...vueJestConfig, transform: { ts: typescript, typescript } },
      },
    },
  };
}

module.exports = {
  getCacheKey: vueJest.getCacheKey,
  process(source, filename, options) {
    const result = vueJest.process(source, filename, withTsTransform(options));
    if (!/^import /m.test(result.code)) return result;
    let { code } = transformSync(result.code, {
      filename,
      babelrc: false,
      configFile: false,
      plugins: ['@babel/plugin-transform-modules-commonjs'],
      sourceMaps: false,
    });
    if (!code.includes('exports.default = {...exports.default, render}')) {
      code += '\n;exports.default = {...exports.default, render};\n';
    }
    return { code };
  },
};
