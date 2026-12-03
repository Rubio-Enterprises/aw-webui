import { mount } from '@vue/test-utils';
import Timespiral from '~/visualizations/Timespiral.vue';

function event(timestamp: string, duration: number) {
  return { timestamp, duration, data: { status: 'not-afk' } };
}

describe('Timespiral', () => {
  test('draws the spiral once per change and leaves other svgs alone', async () => {
    // An icon elsewhere on the page that comes before the chart
    document.body.innerHTML = '<svg id="icon"><path d="M0 0"></path></svg><div id="app"></div>';
    const wrapper = mount(Timespiral, {
      props: { events: [event('2026-12-02T09:00:00Z', 1800)] },
      attachTo: '#app',
    });
    const groups = () => wrapper.findAll('svg#timespiral > g').length;
    expect(groups()).toBe(1);

    await wrapper.setProps({
      events: [event('2026-12-02T09:00:00Z', 1800), event('2026-12-02T11:00:00Z', 600)],
    });
    expect(groups()).toBe(1);
    expect(document.querySelector('#icon path')).not.toBeNull();
    wrapper.unmount();
  });
});
