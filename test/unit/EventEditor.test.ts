import { mount, type VueWrapper } from '@vue/test-utils';
import moment from 'moment';
import { type ComponentPublicInstance, h } from 'vue';
import EventEditor from '~/components/EventEditor.vue';
import { bootstrap, withVm } from '../helpers/vue';

interface EditorVm {
  busy: boolean;
  error: string;
  editedEvent: { duration: number; timestamp: string | Date; data: { title: string } };
  $refs: { eventEditModal: { show: () => void; hide: () => void } };
  save: () => Promise<void>;
  delete_: () => Promise<void>;
  close: () => void;
}

// Stands in for BModal: its show/hide are spies, and its content renders in place.
// The props mirror the BModal ones the editor binds.
const modalStub = {
  name: 'BModal',
  props: {
    id: String,
    title: String,
    centered: Boolean,
    noFooter: Boolean,
    noCloseOnBackdrop: Boolean,
    noCloseOnEsc: Boolean,
    noHeaderClose: Boolean,
  },
  data: () => ({ visible: false }),
  methods: {
    show: jest.fn(function (this: { visible: boolean }) {
      this.visible = true;
    }),
    hide: jest.fn(function (this: { visible: boolean }) {
      this.visible = false;
    }),
  },
  template: '<div class="modal" v-if="visible"><slot /></div>',
};
const stubs = { 'b-modal': modalStub, icon: true };
const mocks = { friendlyduration: (v: unknown) => String(v) };

// A promise whose settlement the test controls, so "request in flight" is an
// observable state rather than a race.
function deferred() {
  let resolve: () => void;
  let reject: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

// The modal renders its content only once shown, so visible-text assertions open it first.
async function showModal(wrapper: VueWrapper<ComponentPublicInstance & EditorVm>) {
  wrapper.vm.$refs.eventEditModal.show();
  await flush();
  await wrapper.vm.$nextTick();
}

const visibleText = () => document.body.textContent;

function makeEvent(id = 1) {
  return {
    id,
    timestamp: '2026-09-10T12:00:00+00:00',
    duration: 60,
    data: { title: 'original' },
  };
}

// Mounts the editor with a stubbed client. getEvent resolves immediately with a
// copy, mirroring the real flow where the editor re-fetches the event.
function mountEditor({
  event = makeEvent(),
  replaceEvent,
  deleteEvent,
}: {
  event?: ReturnType<typeof makeEvent>;
  replaceEvent?: jest.Mock;
  deleteEvent?: jest.Mock;
} = {}) {
  const $aw = {
    getEvent: jest.fn().mockImplementation(async () => JSON.parse(JSON.stringify(event))),
    replaceEvent: replaceEvent || jest.fn().mockResolvedValue(undefined),
    deleteEvent: deleteEvent || jest.fn().mockResolvedValue(undefined),
  };

  const wrapper = withVm<EditorVm>(
    mount(EventEditor, {
      props: { event, bucket_id: 'test-bucket' },
      attachTo: document.body,
      global: { plugins: [bootstrap], mocks: { ...mocks, $aw }, stubs },
    }),
  );

  return { wrapper, $aw };
}

describe('EventEditor save', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.spyOn(console, 'error').mockImplementation(jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('does not emit save or close while the request is in flight', async () => {
    const inFlight = deferred();
    const { wrapper } = mountEditor({
      replaceEvent: jest.fn().mockReturnValue(inFlight.promise),
    });
    await flush();
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    wrapper.vm.save();
    await flush();

    expect(wrapper.emitted('save')).toBeUndefined();
    expect(hide).not.toHaveBeenCalled();
    expect(wrapper.vm.busy).toBe(true);

    inFlight.resolve();
    await flush();
  });

  test('emits save once with the edited event, then closes', async () => {
    const { wrapper, $aw } = mountEditor();
    await flush();
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    wrapper.vm.editedEvent.data.title = 'edited';
    await wrapper.vm.save();
    await flush();

    expect($aw.replaceEvent).toHaveBeenCalledTimes(1);
    expect($aw.replaceEvent).toHaveBeenCalledWith('test-bucket', wrapper.vm.editedEvent);
    expect(wrapper.emitted('save')).toHaveLength(1);
    // Payload compatibility: save emits the edited event.
    expect(wrapper.emitted('save')[0][0].data.title).toBe('edited');
    expect(hide).toHaveBeenCalledTimes(1);
    expect(wrapper.vm.busy).toBe(false);
  });

  test('emits the submitted snapshot even if the editable event changes during Save', async () => {
    const inFlight = deferred();
    const { wrapper, $aw } = mountEditor({
      replaceEvent: jest.fn().mockReturnValue(inFlight.promise),
    });
    await flush();
    wrapper.vm.editedEvent.data.title = 'submitted';
    const saving = wrapper.vm.save();
    wrapper.vm.editedEvent.data.title = 'not submitted';
    wrapper.vm.editedEvent.duration = 999;
    inFlight.resolve();
    await saving;
    const payload = wrapper.emitted('save')[0][0];
    expect(payload.data.title).toBe('submitted');
    expect(payload.duration).toBe(60);
    expect($aw.replaceEvent.mock.calls[0][1]).toEqual(payload);
    wrapper.unmount();
  });

  test('closes the modal before notifying the parent', async () => {
    const { wrapper } = mountEditor();
    await flush();

    const order: string[] = [];
    jest
      .spyOn(wrapper.vm.$refs.eventEditModal, 'hide')
      .mockImplementation(() => order.push('hide'));
    await wrapper.setProps({ onSave: () => order.push('emit') } as never);

    await wrapper.vm.save();
    await flush();

    expect(order).toEqual(['hide', 'emit']);
  });

  test('a failed request emits nothing, shows the error, and keeps the input', async () => {
    const failure = Object.assign(new Error('Request failed'), {
      response: { data: { message: 'server exploded' } },
    });
    const replaceEvent = jest.fn().mockRejectedValue(failure);
    const { wrapper } = mountEditor({ replaceEvent });
    await flush();
    await showModal(wrapper);
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    wrapper.vm.editedEvent.data.title = 'edited';
    await wrapper.vm.save();
    await flush();
    await wrapper.vm.$nextTick();

    expect(wrapper.emitted('save')).toBeUndefined();
    expect(hide).not.toHaveBeenCalled();
    expect(wrapper.vm.error).toBe('server exploded');
    expect(visibleText()).toContain('server exploded');
    // The user's edit is still there to retry with.
    expect(wrapper.vm.editedEvent.data.title).toBe('edited');
    expect(wrapper.vm.busy).toBe(false);
  });

  test('falls back to the error message when the server sends no detail', async () => {
    const replaceEvent = jest.fn().mockRejectedValue(new Error('Network Error'));
    const { wrapper } = mountEditor({ replaceEvent });
    await flush();

    await wrapper.vm.save();
    expect(wrapper.vm.error).toBe('Network Error');
  });

  test('a retry after a failure succeeds and clears the error', async () => {
    const replaceEvent = jest
      .fn()
      .mockRejectedValueOnce(new Error('Network Error'))
      .mockResolvedValueOnce(undefined);
    const { wrapper } = mountEditor({ replaceEvent });
    await flush();

    await wrapper.vm.save();
    expect(wrapper.vm.error).toBe('Network Error');
    expect(wrapper.emitted('save')).toBeUndefined();

    await wrapper.vm.save();
    await flush();

    expect(replaceEvent).toHaveBeenCalledTimes(2);
    expect(wrapper.vm.error).toBe('');
    expect(wrapper.emitted('save')).toHaveLength(1);
  });

  test('repeated clicks while pending cause only one request', async () => {
    const inFlight = deferred();
    const replaceEvent = jest.fn().mockReturnValue(inFlight.promise);
    const { wrapper } = mountEditor({ replaceEvent });
    await flush();

    const first = wrapper.vm.save();
    const second = wrapper.vm.save();
    const third = wrapper.vm.save();
    await flush();

    expect(replaceEvent).toHaveBeenCalledTimes(1);

    inFlight.resolve();
    await Promise.all([first, second, third]);
    await flush();

    expect(replaceEvent).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('save')).toHaveLength(1);
  });

  test('a late response is ignored once the editor moved to another event', async () => {
    const inFlight = deferred();
    const replaceEvent = jest.fn().mockReturnValue(inFlight.promise);
    const { wrapper } = mountEditor({ replaceEvent });
    await flush();

    const save = wrapper.vm.save();
    await flush();

    // The editor gets pointed at a different event mid-request.
    wrapper.setProps({ event: makeEvent(2) });
    await flush();

    inFlight.resolve();
    await save;
    await flush();

    expect(wrapper.emitted('save')).toBeUndefined();
    // The server still changed the original event, so parents hear about that.
    expect(wrapper.emitted('saved')).toHaveLength(1);
    expect(wrapper.emitted('saved')[0][0].id).toBe(1);
  });
});

describe('EventEditor delete', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('does not emit delete while the request is in flight', async () => {
    const inFlight = deferred();
    const { wrapper } = mountEditor({
      deleteEvent: jest.fn().mockReturnValue(inFlight.promise),
    });
    await flush();
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    wrapper.vm.delete_();
    await flush();

    expect(wrapper.emitted('delete')).toBeUndefined();
    expect(hide).not.toHaveBeenCalled();

    inFlight.resolve();
    await flush();
  });

  test('emits delete once with the original event, then closes', async () => {
    const event = makeEvent();
    const { wrapper, $aw } = mountEditor({ event });
    await flush();
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    await wrapper.vm.delete_();
    await flush();

    expect($aw.deleteEvent).toHaveBeenCalledWith('test-bucket', event.id);
    expect(wrapper.emitted('delete')).toHaveLength(1);
    // Payload compatibility: delete emits the original event.
    expect(wrapper.emitted('delete')[0][0]).toBe(event);
    expect(hide).toHaveBeenCalledTimes(1);
  });

  test('a failed delete emits nothing and surfaces the error', async () => {
    const deleteEvent = jest.fn().mockRejectedValue(new Error('nope'));
    const { wrapper } = mountEditor({ deleteEvent });
    await flush();

    await wrapper.vm.delete_();
    await flush();

    expect(wrapper.emitted('delete')).toBeUndefined();
    expect(wrapper.vm.error).toBe('nope');
  });

  test('repeated delete clicks while pending cause only one request', async () => {
    const inFlight = deferred();
    const deleteEvent = jest.fn().mockReturnValue(inFlight.promise);
    const { wrapper } = mountEditor({ deleteEvent });
    await flush();

    const first = wrapper.vm.delete_();
    const second = wrapper.vm.delete_();
    expect(deleteEvent).toHaveBeenCalledTimes(1);

    inFlight.resolve();
    await Promise.all([first, second]);
    expect(deleteEvent).toHaveBeenCalledTimes(1);
  });
});

describe('EventEditor cancel', () => {
  test('closes without sending a mutation request when idle', async () => {
    const { wrapper, $aw } = mountEditor();
    await flush();
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    wrapper.vm.close();
    await flush();

    expect(hide).toHaveBeenCalledTimes(1);
    expect(wrapper.emitted('close')).toHaveLength(1);
    expect($aw.replaceEvent).not.toHaveBeenCalled();
    expect($aw.deleteEvent).not.toHaveBeenCalled();
  });

  test('does not close while a request is pending', async () => {
    const inFlight = deferred();
    const { wrapper } = mountEditor({
      replaceEvent: jest.fn().mockReturnValue(inFlight.promise),
    });
    await flush();
    const hide = jest.spyOn(wrapper.vm.$refs.eventEditModal, 'hide');

    wrapper.vm.save();
    await flush();
    wrapper.vm.close();

    expect(hide).not.toHaveBeenCalled();
    expect(wrapper.emitted('close')).toBeUndefined();

    inFlight.resolve();
    await flush();
  });

  test('dismissal is blocked only while busy', async () => {
    const inFlight = deferred();
    const { wrapper } = mountEditor({
      replaceEvent: jest.fn().mockReturnValue(inFlight.promise),
    });
    await flush();

    const modal = wrapper.findComponent({ ref: 'eventEditModal' });
    expect(modal.props('noCloseOnEsc')).toBe(false);
    expect(modal.props('noCloseOnBackdrop')).toBe(false);

    wrapper.vm.save();
    await wrapper.vm.$nextTick();

    expect(modal.props('noCloseOnEsc')).toBe(true);
    expect(modal.props('noCloseOnBackdrop')).toBe(true);
    expect(modal.props('noHeaderClose')).toBe(true);

    inFlight.resolve();
    await flush();
  });
});

describe('EventEditor inside a parent that reacts to success', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.spyOn(console, 'error').mockImplementation(jest.fn());
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Mirrors VisTimeline/EventList: the editor is rendered behind a v-if on the
  // event being edited, so a parent clearing it on save destroys the editor.
  function mountParent({ replaceEvent }: { replaceEvent?: jest.Mock } = {}) {
    const $aw = {
      getEvent: jest.fn().mockImplementation(async () => makeEvent()),
      replaceEvent: replaceEvent || jest.fn().mockResolvedValue(undefined),
      deleteEvent: jest.fn().mockResolvedValue(undefined),
    };
    const saved: unknown[] = [];

    const Parent = {
      components: { EventEditor },
      data() {
        return { event: makeEvent() };
      },
      methods: {
        onSave(e) {
          saved.push(e);
          // Destroys the editor, as the real consumers do.
          this.event = null;
        },
      },
      render() {
        return h(
          'div',
          this.event
            ? [h(EventEditor, { event: this.event, bucket_id: 'test-bucket', onSave: this.onSave })]
            : [],
        );
      },
    };

    const wrapper = mount(Parent, {
      attachTo: document.body,
      global: { plugins: [bootstrap], mocks: { ...mocks, $aw }, stubs },
    });
    return { wrapper, $aw, saved };
  }

  test('a parent destroying the editor on save does not throw', async () => {
    const { wrapper, saved } = mountParent();
    await flush();

    const editor = withVm<EditorVm>(wrapper.findComponent(EventEditor));
    await editor.vm.save();
    await flush();

    expect(saved).toHaveLength(1);
    expect(wrapper.findComponent(EventEditor).exists()).toBe(false);
    // No "cannot read property hide of undefined" from the teardown.
    expect(console.error).not.toHaveBeenCalled();
  });

  test('a failed save leaves the editor mounted in the parent', async () => {
    const { wrapper, saved } = mountParent({
      replaceEvent: jest.fn().mockRejectedValue(new Error('nope')),
    });
    await flush();

    const editor = withVm<EditorVm>(wrapper.findComponent(EventEditor));
    await showModal(editor);
    await editor.vm.save();
    await flush();
    await editor.vm.$nextTick();

    expect(saved).toHaveLength(0);
    expect(wrapper.findComponent(EventEditor).exists()).toBe(true);
    expect(visibleText()).toContain('nope');
  });
});

describe('EventEditor start and end inputs', () => {
  test('edit local times to the minute, keeping the end when the start moves', async () => {
    const { wrapper } = mountEditor();
    await flush();
    await showModal(wrapper);

    const start = wrapper.find('[data-testid="event-editor-start"]');
    const end = wrapper.find('[data-testid="event-editor-end"]');
    const local = (iso: string) => moment(iso).format('YYYY-MM-DDTHH:mm');
    expect((start.element as HTMLInputElement).value).toBe(local('2026-09-10T12:00:00Z'));
    expect((end.element as HTMLInputElement).value).toBe(local('2026-09-10T12:01:00Z'));

    await end.setValue(local('2026-09-10T12:30:00Z'));
    expect(wrapper.vm.editedEvent.duration).toBe(30 * 60);

    await start.setValue(local('2026-09-10T12:10:00Z'));
    expect(moment(wrapper.vm.editedEvent.timestamp).toISOString()).toBe('2026-09-10T12:10:00.000Z');
    expect(wrapper.vm.editedEvent.duration).toBe(20 * 60);

    // A cleared input leaves the event as it was
    await start.setValue('');
    expect(wrapper.vm.editedEvent.duration).toBe(20 * 60);
  });
});

describe('EventEditor data table', () => {
  test('shows each data key beside its editable value', async () => {
    const { wrapper } = mountEditor();
    await flush();
    await showModal(wrapper);

    const tables = wrapper.findAll('table');
    const inputs = tables[tables.length - 1].findAll('input');
    expect(inputs.map((i) => (i.element as HTMLInputElement).value)).toEqual(['title', 'original']);
    expect((inputs[0].element as HTMLInputElement).disabled).toBe(true);
  });
});
