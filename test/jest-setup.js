import { config } from '@vue/test-utils';
import { getActivePinia } from 'pinia';
import en from '~/i18n/locales/en';

function lookup(obj, keys) {
  const [head, ...rest] = keys;
  if (obj === undefined || obj === null) return null;
  if (rest.length === 0) return typeof obj[head] === 'string' ? obj[head] : null;
  if (typeof obj[head] === 'object') return lookup(obj[head], rest);
  return null;
}

// Provide a global stub for Vue-i18n's $t so component tests that mount
// components with i18n strings don't crash with "$t is not a function".
// Uses the actual English translations so tests can match on readable strings.
const $t = (key, params) => {
  const result = lookup(en, key.split('.'));
  if (result === null) return key;
  if (!params) return result;
  return result.replace(/\{(\w+)\}/g, (_, k) =>
    params[k] !== undefined ? String(params[k]) : `{${k}}`,
  );
};

// For tests that call component methods with a hand-built `this` (test/helpers/vue.ts)
globalThis.__awTestT = $t;

// Every mount gets the $t stub, and the Pinia the test made active, as $pinia: components
// using mapStores read it, as an app with app.use(pinia) would provide it.
const activePinia = {
  install(app) {
    const pinia = getActivePinia();
    if (pinia) app.use(pinia);
  },
};

beforeEach(() => {
  config.global.mocks = { $t };
  config.global.plugins = [activePinia];
});
