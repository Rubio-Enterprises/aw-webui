import type { VueWrapper } from '@vue/test-utils';
import type { ComponentPublicInstance } from 'vue';
import { registerBootstrap } from '~/bootstrap';

type Member = (this: unknown, ...args: unknown[]) => unknown;
type Hook = (this: unknown) => unknown;

/** The Options API members of a single-file component, as tests call them directly. */
export interface OptionsApi {
  methods: Record<string, Member>;
  computed: Record<string, Member>;
  watch: Record<string, Member>;
  data: <Data = Record<string, unknown>>() => Data;
  created: Hook;
  mounted: Hook;
  beforeUnmount: Hook;
}

/**
 * The `*.vue` module shim types every component as a generic DefineComponent, which does
 * not expose the Options API members that unit tests call with a stand-in `this`.
 */
export function optionsApi(component: unknown): OptionsApi {
  return component as OptionsApi;
}

/** A mounted component whose instance members are read by name in assertions. */
export type VmWrapper = VueWrapper<ComponentPublicInstance & Record<string, unknown>>;

/**
 * Types the instance of a mounted component: the `*.vue` shim only knows a generic
 * component, so each test names the members of the component it reads.
 */
export function withVm<Vm extends object>(
  wrapper: VueWrapper,
): VueWrapper<ComponentPublicInstance & Vm> {
  return wrapper as unknown as VueWrapper<ComponentPublicInstance & Vm>;
}

/** The `$t` stub that test/jest-setup.js gives every mount, for tests that build a `this` by hand. */
export function $t(key: string, params?: Record<string, unknown>): string {
  return (globalThis as unknown as { __awTestT: typeof $t }).__awTestT(key, params);
}

/** Installs BootstrapVueNext as the app does, for `global.plugins` in a mount. */
export const bootstrap = { install: registerBootstrap };
