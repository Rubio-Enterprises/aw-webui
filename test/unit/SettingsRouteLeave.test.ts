import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import {
  createMemoryHistory,
  createRouter,
  isNavigationFailure,
  NavigationFailureType,
  RouterView,
} from 'vue-router';
import SettingsComponent from '~/views/settings/Settings.vue';
import { optionsApi } from '../helpers/vue';

const Settings = optionsApi(SettingsComponent) as unknown as {
  beforeRouteLeave: (...args: unknown[]) => unknown;
};

const mockCategoryStore = { classes_unsaved_changes: true };
jest.mock('~/stores/categories', () => ({
  useCategoryStore: () => mockCategoryStore,
}));

describe('Settings route leave confirmation', () => {
  test.each([
    [true, '/next'],
    [false, '/settings'],
    [null, '/settings'],
  ])('waits for the modal, then respects %s', async (confirmed, expectedPath) => {
    let resolveModal: (confirmed: boolean | null) => void = () => undefined;
    const msgBoxConfirm = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveModal = resolve;
        }),
    );
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/settings',
          component: defineComponent({
            render: () => h('div'),
            beforeRouteLeave: Settings.beforeRouteLeave,
          }),
        },
        { path: '/next', component: { render: () => h('div') } },
      ],
    });
    const wrapper = mount(RouterView, {
      global: { plugins: [router], mocks: { $modal: { msgBoxConfirm }, $t: (key: string) => key } },
    });
    try {
      await router.push('/settings');
      await nextTick();
      const navigation = router.push('/next');
      await nextTick();
      expect(msgBoxConfirm).toHaveBeenCalledTimes(1);
      expect(router.currentRoute.value.path).toBe('/settings');

      resolveModal(confirmed);
      const result = await navigation;
      expect(router.currentRoute.value.path).toBe(expectedPath);
      if (!confirmed) {
        expect(isNavigationFailure(result, NavigationFailureType.aborted)).toBe(true);
      }
    } finally {
      wrapper.unmount();
    }
  });
});
