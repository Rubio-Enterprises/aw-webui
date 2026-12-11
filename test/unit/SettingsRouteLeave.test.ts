import { mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import {
  createMemoryHistory,
  createRouter,
  isNavigationFailure,
  NavigationFailureType,
  RouterView,
} from 'vue-router';
import Settings from '~/views/settings/Settings.vue';

const { beforeRouteLeave } = Settings as unknown as {
  beforeRouteLeave: () => Promise<boolean>;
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
            beforeRouteLeave,
          }),
        },
        { path: '/next', component: { render: () => h('div') } },
      ],
    });
    await router.push('/settings');
    const wrapper = mount(RouterView, {
      global: { plugins: [router], mocks: { $modal: { msgBoxConfirm }, $t: (key: string) => key } },
    });
    try {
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
