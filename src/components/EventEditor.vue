<template lang="pug">
b-modal(v-if="event && event.id", :id="'edit-modal-' + event.id", ref="eventEditModal", :title="$t('ui.eventEditor.editTitle')", centered, no-footer, :no-close-on-backdrop="busy", :no-close-on-esc="busy", :no-header-close="busy")
  div(v-if="!editedEvent")
    | {{ $t('ui.eventEditor.loading') }}

  div(v-else)
    table(style="width: 100%")
      tr
        th {{ $t('ui.eventEditor.bucket') }}
        td {{ bucket_id }}
      tr
        th ID
        td {{ event.id }}
      tr
        th {{ $t('ui.eventEditor.start') }}
        td
          input.aw-event-datetime(
            type="datetime-local"
            :value="start"
            :disabled="busy"
            data-testid="event-editor-start"
            @change="start = inputValue($event)"
          )
      tr
        th {{ $t('ui.eventEditor.end') }}
        td
          input.aw-event-datetime(
            type="datetime-local"
            :value="end"
            :disabled="busy"
            data-testid="event-editor-end"
            @change="end = inputValue($event)"
          )
      tr
        th {{ $t('ui.eventEditor.duration') }}
        td {{ friendlyduration(editedEvent.duration) }}

    hr

    table(style="width: 100%")
      tr
        th {{ $t('ui.eventEditor.key') }}
        th {{ $t('ui.eventEditor.value') }}
      tr(v-for="(v, k) in editedEvent.data" :key="k")
        td
          b-form-input(disabled, :model-value="k", size="sm")
        td
          b-form-checkbox(v-if="typeof event.data[k] === typeof true", v-model="editedEvent.data[k]", :disabled="busy", style="margin: 0.25em")
          b-form-input(v-if="typeof event.data[k] === typeof 'string'", v-model="editedEvent.data[k]", :disabled="busy", size="sm")
          b-form-input(v-if="typeof event.data[k] === 'number'", v-model.number="editedEvent.data[k]", :disabled="busy", size="sm", type="number")

    hr

    b-alert(v-if="error" :model-value="true" variant="danger")
      | {{ error }}

    div.float-start
      b-button.mx-1(@click="delete_", variant="danger", :disabled="busy")
        icon.mx-1(name="trash")
        | {{ $t('common.delete') }}
    div.float-end
      b-button.mx-1(@click="close", :disabled="busy")
        icon.mx-1(name="times")
        | {{ $t('common.cancel') }}
      b-button.mx-1(@click="save", variant="primary", :disabled="busy")
        icon.mx-1(name="save")
        | {{ $t('common.save') }}
</template>

<style lang="scss">
.aw-event-datetime {
  border: 1px solid #555;
  padding: 0 4px;
}
</style>

<script lang="ts">
import type { IEvent as AWEvent } from 'aw-client';
import { defineComponent, type PropType } from 'vue';
import type { IEvent } from '~/util/interfaces';
import type { ModalRef } from '~/util/modal';

// This EventEditor can be used to edit events in a specific bucket.
//
// It is used in:
//  - Stopwatch
//  - Bucket viewer
//  - Timeline (on event-click)
//  - Search (soon)

import _ from 'lodash';
import moment from 'moment';

type Mutation = 'save' | 'delete';

// The value format of <input type="datetime-local">
const DATETIME_LOCAL = 'YYYY-MM-DDTHH:mm';

// The error shape of a failed aw-client request
type RequestError = { message?: string; response?: { data?: { message?: string } } };

export default defineComponent({
  name: 'EventEditor',
  emits: ['save', 'delete', 'saved', 'deleted', 'close'],
  props: {
    event: { type: Object as PropType<IEvent> },
    bucket_id: { type: String, required: true },
  },
  data() {
    return {
      editedEvent: null as AWEvent | null,
      // Name of the mutation in flight ('save' / 'delete'), else null.
      pending: null as Mutation | null,
      error: '',
    };
  },
  computed: {
    busy() {
      return this.pending !== null;
    },
    // The start and end inputs are only rendered once the event has loaded
    loadedEvent(): AWEvent {
      if (!this.editedEvent) throw new Error('The event has not loaded yet');
      return this.editedEvent;
    },
    // The start and end inputs edit local wall-clock time to the minute, as vue-datetime did
    start: {
      get: function (): string {
        return moment(this.loadedEvent.timestamp).format(DATETIME_LOCAL);
      },
      set: function (dt: string) {
        // A cleared input has no time to set
        if (!dt) return;
        // Keep the end where it is: the duration is measured from the new start
        const event = this.loadedEvent;
        const end = moment(event.timestamp).add(event.duration, 'seconds');
        event.duration = end.diff(moment(dt), 'seconds');
        event.timestamp = moment(dt).toDate();
      },
    },
    end: {
      get: function (): string {
        const event = this.loadedEvent;
        const end = moment(event.timestamp).add(event.duration, 'seconds');
        return end.format(DATETIME_LOCAL);
      },
      set: function (dt: string) {
        if (!dt) return;
        this.loadedEvent.duration = moment(dt).diff(moment(this.loadedEvent.timestamp), 'seconds');
      },
    },
  },
  watch: {
    async event() {
      this.error = '';
      await this.getEvent();
    },
  },
  mounted: async function () {
    await this.getEvent();
  },
  methods: {
    inputValue(event: Event): string {
      return (event.target as HTMLInputElement).value;
    },
    async save() {
      if (!this.editedEvent) return;
      // Capture before any async suspension: another selection can change
      // this.editedEvent or this.bucket_id while replaceEvent is in-flight.
      const savedEvent = _.cloneDeep(this.editedEvent);
      const bucketId = this.bucket_id;
      await this.runMutation('save', savedEvent, bucketId, () =>
        this.$aw.replaceEvent(bucketId, savedEvent),
      );
    },
    async delete_() {
      const event = this.event;
      const bucketId = this.bucket_id;
      await this.runMutation('delete', event, bucketId, () => {
        if (event?.id === undefined) throw new Error('Cannot delete an event without an id');
        return this.$aw.deleteEvent(bucketId, event.id);
      });
    },
    // Runs one mutation against the server. Parents are told it succeeded only
    // once the request actually has, so a failure leaves the editor open with
    // the user's input intact and retryable.
    //
    // The modal is hidden before the success event is emitted: a parent
    // reacting to it may destroy this component (it is usually rendered behind
    // a v-if on the event being edited), and the ref would be gone by then.
    async runMutation(
      name: Mutation,
      payload: unknown,
      bucketId: string,
      request: () => Promise<void>,
    ) {
      if (this.pending) return;
      const editingId = this.event?.id;
      this.pending = name;
      this.error = '';
      try {
        await request();
      } catch (e) {
        console.error(e);
        this.error = this.requestErrorMessage(e, name);
        return;
      } finally {
        this.pending = null;
      }

      // The editor may have been pointed at a different event while the
      // request was in flight; a late response must not act on the new one.
      if (this.event && this.event.id === editingId) {
        this.hideModal();
        this.$emit(name, payload);
      }
      // The server did change, so this is reported even after the editor moved
      // on. It carries the bucket, for parents that patch their view in place.
      this.$emit(name === 'save' ? 'saved' : 'deleted', payload, bucketId);
    },
    requestErrorMessage(e: unknown, name: Mutation): string {
      const err = e as RequestError | null | undefined;
      const serverMessage = err?.response?.data?.message;
      const verb = name === 'delete' ? 'delete' : 'save';
      return serverMessage || err?.message || `Failed to ${verb} event.`;
    },
    // Hiding is best-effort: the modal may already be gone if a parent
    // re-rendered or destroyed this component.
    hideModal() {
      const modal = this.$refs.eventEditModal as ModalRef | undefined;
      if (modal) modal.hide();
    },
    async getEvent() {
      if (this.bucket_id && this.event?.id) {
        this.editedEvent = await this.$aw.getEvent(this.bucket_id, this.event.id);
      } else {
        this.editedEvent = null;
      }
    },
    close() {
      if (this.pending) return;
      this.hideModal();
      this.$emit('close', this.event);
    },
  },
});
</script>
