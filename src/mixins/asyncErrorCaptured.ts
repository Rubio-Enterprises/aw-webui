// This mixin makes errors thrown by async component methods reach errorCaptured hooks, which
// the ErrorBoundary component relies on. Vue already does this for template event handlers,
// lifecycle hooks and watchers, but not for a method another method or hook calls without
// awaiting it. Based on https://markeev.com/posts/vue-error-handling/
// (mark functions async and await them properly).

import type { ComponentOptions, ComponentPublicInstance } from 'vue';

type ErrorCapturedHook = (err: unknown, vm: ComponentPublicInstance, info: string) => unknown;

function handleError(error: unknown, vm: ComponentPublicInstance, info: string) {
  for (let cur = vm.$parent; cur; cur = cur.$parent) {
    const option = cur.$options.errorCaptured as
      | ErrorCapturedHook
      | ErrorCapturedHook[]
      | undefined;
    // Vue merges a hook declared by several mixins into an array.
    const hooks = Array.isArray(option) ? option : option ? [option] : [];
    for (const hook of hooks) {
      if (Reflect.apply(hook, cur, [error, vm, info]) === false) return;
    }
  }
}

const asyncErrorCaptured: ComponentOptions = {
  // Vue 3 shares one merged $options object between every instance of a component, so wrap
  // the instance's bound methods (available from created on), not the options.
  created(this: ComponentPublicInstance) {
    const instance = this as ComponentPublicInstance & Record<string, unknown>;
    const methods = this.$options.methods || {};
    for (const key of Object.keys(methods)) {
      const original = instance[key];
      if (typeof original !== 'function') continue;
      instance[key] = (...args: unknown[]) => {
        try {
          const result = original(...args);
          if (result && typeof result.then === 'function' && typeof result.catch === 'function') {
            return result.catch((err: unknown) => {
              handleError(err, this, key);
            });
          }
          return result;
        } catch (e) {
          handleError(e, this, key);
        }
      };
    }
  },
};

export default asyncErrorCaptured;
