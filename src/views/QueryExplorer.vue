<template lang="pug">

div
  h3 {{ $t('query.title') }}

  | {{ $t('query.docsHelpPrefix') }}#[a(href="https://docs.activitywatch.net/en/latest/examples/querying-data.html") {{ $t('query.docsHelpLink') }}]{{ $t('query.docsHelpSuffix') }}

  hr

  div.alert.alert-danger(v-if="error")
    | {{error}}

  div.alert.alert-danger(v-if="saved_query_error")
    | {{saved_query_error}}

  form
    div.row.form-row.align-items-end
      div.mb-3.col-lg-6
        label.mb-1(for="saved-query-select") {{ $t('ui.query.savedQueries') }}
        select#saved-query-select.form-select(v-model="selected_saved_query_id", @change="loadSelectedQuery()")
          option(value="") {{ $t('ui.query.selectSaved') }}
          option(v-for="savedQuery in savedQueries", :key="savedQuery.id", :value="savedQuery.id")
            | {{savedQuery.name}}
      div.mb-3.col-lg-6
        div.saved-query-actions
          button.btn.btn-success.me-2(type="button", @click="saveCurrentQuery()") {{ $t('ui.query.saveCurrent') }}
          button.btn.btn-secondary.me-2(type="button", @click="renameSelectedQuery()", :disabled="!selected_saved_query_id") {{ $t('ui.query.rename') }}
          button.btn.btn-danger(type="button", @click="deleteSelectedQuery()", :disabled="!selected_saved_query_id")
            icon(name="trash")
            |  {{ $t('common.delete') }}

    div.row.form-row
      div.mb-3.col-md-6
        | {{ $t('query.start') }}
        input.form-control(type="date", :max="today", v-model="startdate")
      div.mb-3.col-md-6
        | {{ $t('query.end') }}
        input.form-control(type="date", :max="tomorrow", v-model="enddate")

    div.mb-3
      textarea.form-control(v-model="query_code", @keypress.ctrl.enter="query()" style="font-family: monospace", rows=10)
    div.d-flex.flex-wrap.align-items-center
      div
        button.btn.btn-success(type="button", @click="query()") {{ $t('ui.query.run') }}
      span(style="padding-left: 1em;")
      | {{eventcount_str}}

  hr

  aw-selectable-eventview(:events="events", :event_type="event_type")

  b-modal(
    v-model="showSaveQueryModal"
    :title="$t('ui.query.saveTitle')"
    :ok-title="$t('common.save')"
    @ok="onSaveQueryConfirm"
    @shown="$refs.saveQueryNameInput && $refs.saveQueryNameInput.focus()"
  )
    b-form-group(:label="$t('ui.query.savedNameLabel')")
      b-form-input(
        ref="saveQueryNameInput"
        v-model="saveQueryName"
        :placeholder="$t('ui.query.namePlaceholder')"
      )

  b-modal(
    v-model="showRenameQueryModal"
    :title="$t('ui.query.renameTitle')"
    :ok-title="$t('ui.query.rename')"
    @ok="onRenameQueryConfirm"
    @shown="$refs.renameQueryNameInput && $refs.renameQueryNameInput.focus()"
  )
    b-form-group(:label="$t('ui.query.newNameLabel')")
      b-form-input(
        ref="renameQueryNameInput"
        v-model="renameQueryName"
        :placeholder="$t('ui.query.namePlaceholder')"
      )
</template>

<style scoped lang="scss">
// Bootstrap 4's .form-row: columns with 10px gutters
.form-row {
  --bs-gutter-x: 10px;
}

.saved-query-actions {
  align-items: center;
  display: flex;
  flex-wrap: wrap;
}
</style>

<script lang="ts">
import _ from 'lodash';
import moment from 'moment';
import { defineComponent } from 'vue';
import { querystr_to_array } from '~/queries';
import { useCategoryStore } from '~/stores/categories';
import { useSettingsStore } from '~/stores/settings';
import {
  buildSavedQuery,
  buildSavedQueryId,
  getDefaultSavedQueryName,
  resolveSavedQueryDates,
  SavedQuery,
  sortSavedQueries,
} from '~/util/savedQueries';

// The error shape of a failed aw-client request
type RequestError = { message?: string; response?: { data?: { message?: string } } };

const today = moment().startOf('day');
const tomorrow = moment(today).add(24, 'hours');

export default defineComponent({
  name: 'QueryExplorer',
  data() {
    const settingsStore = useSettingsStore();

    // allow queries to be saved in a URL parameter
    // (a repeated parameter gives an array; the first one is used)
    const routeQuery = this.$route.query.q;
    let queryCode: string = (Array.isArray(routeQuery) ? routeQuery[0] : routeQuery) ?? '';

    if (_.isEmpty(routeQuery)) {
      queryCode = `
afk_events = query_bucket(find_bucket("aw-watcher-afk_"));
window_events = query_bucket(find_bucket("aw-watcher-window_"));
window_events = filter_period_intersect(window_events, filter_keyvals(afk_events, "status", ["not-afk"]));
merged_events = merge_events_by_keys(window_events, ["app", "title"]);
merged_events = categorize(merged_events, __CATEGORIES__);
RETURN = sort_by_duration(merged_events);
`.trim();
    }

    return {
      settingsStore,
      query_code: queryCode,
      event_type: 'currentwindow',
      events: [] as unknown[],
      today: today.format(),
      tomorrow: tomorrow.format(),
      error: '',
      saved_query_error: '',
      selected_saved_query_id: '',
      startdate: today.format('YYYY-MM-DD'),
      enddate: tomorrow.format('YYYY-MM-DD'),
      showSaveQueryModal: false,
      saveQueryName: '',
      showRenameQueryModal: false,
      renameQueryName: '',
    };
  },
  computed: {
    savedQueries: function (): SavedQuery[] {
      return sortSavedQueries(this.settingsStore.saved_queries || []);
    },
    selectedSavedQuery: function (): SavedQuery | null {
      return this.savedQueries.find((query) => query.id === this.selected_saved_query_id) || null;
    },
    eventcount_str: function () {
      if (Array.isArray(this.events)) return `Number of events: ${this.events.length}`;
      return '';
    },
  },
  mounted: async function () {
    await this.settingsStore.ensureLoaded();
    useCategoryStore().load();
  },
  methods: {
    persistSavedQueries: async function (savedQueries: SavedQuery[]) {
      try {
        this.saved_query_error = '';
        await this.settingsStore.update({ saved_queries: sortSavedQueries(savedQueries) });
        return true;
      } catch (e) {
        console.error('Failed to save query presets', e);
        this.saved_query_error = 'Failed to save query presets.';
        return false;
      }
    },
    loadSelectedQuery: function () {
      if (!this.selectedSavedQuery) {
        return;
      }

      const { startdate, enddate } = resolveSavedQueryDates(this.selectedSavedQuery);
      this.query_code = this.selectedSavedQuery.query_code;
      this.event_type = this.selectedSavedQuery.event_type || 'currentwindow';
      this.startdate = startdate;
      this.enddate = enddate;
      this.saved_query_error = '';
    },
    saveCurrentQuery: async function () {
      const current = this.selectedSavedQuery;

      if (current) {
        const confirmed = await this.$modal.msgBoxConfirm(`Update saved query "${current.name}"?`, {
          title: 'Update Query',
          okTitle: 'Update',
          cancelTitle: 'Cancel',
          centered: true,
        });
        if (!confirmed) {
          return;
        }

        const updatedQuery = buildSavedQuery({
          id: current.id,
          name: current.name,
          query_code: this.query_code,
          startdate: this.startdate,
          enddate: this.enddate,
          event_type: this.event_type,
        });

        const didPersist = await this.persistSavedQueries(
          this.savedQueries.map((savedQuery) =>
            savedQuery.id === current.id ? updatedQuery : savedQuery,
          ),
        );
        if (didPersist) {
          this.selected_saved_query_id = current.id;
        }
        return;
      }

      // No existing query — open modal to get a name
      this.saveQueryName = getDefaultSavedQueryName(this.query_code);
      this.showSaveQueryModal = true;
    },
    onSaveQueryConfirm: async function (event: Event) {
      event.preventDefault();

      const trimmedName = this.saveQueryName.trim();
      if (_.isEmpty(trimmedName)) {
        this.saved_query_error = 'Saved query name cannot be empty.';
        return;
      }

      const newId = buildSavedQueryId(
        trimmedName,
        this.savedQueries.map((savedQuery) => savedQuery.id),
      );
      const newQuery = buildSavedQuery({
        id: newId,
        name: trimmedName,
        query_code: this.query_code,
        startdate: this.startdate,
        enddate: this.enddate,
        event_type: this.event_type,
      });

      const didPersist = await this.persistSavedQueries([...this.savedQueries, newQuery]);
      if (didPersist) {
        this.selected_saved_query_id = newId;
        this.showSaveQueryModal = false;
      }
    },
    renameSelectedQuery: async function () {
      if (!this.selectedSavedQuery) {
        return;
      }

      this.renameQueryName = this.selectedSavedQuery.name;
      this.showRenameQueryModal = true;
    },
    onRenameQueryConfirm: async function (event: Event) {
      event.preventDefault();

      if (!this.selectedSavedQuery) {
        return;
      }

      const trimmedName = this.renameQueryName.trim();
      if (_.isEmpty(trimmedName)) {
        this.saved_query_error = 'Saved query name cannot be empty.';
        return;
      }

      const selectedQueryId = this.selectedSavedQuery.id;
      const didPersist = await this.persistSavedQueries(
        this.savedQueries.map((savedQuery) =>
          savedQuery.id === selectedQueryId ? { ...savedQuery, name: trimmedName } : savedQuery,
        ),
      );
      if (didPersist) {
        this.showRenameQueryModal = false;
      }
    },
    deleteSelectedQuery: async function () {
      if (!this.selectedSavedQuery) {
        return;
      }

      const confirmed = await this.$modal.msgBoxConfirm(
        `Delete saved query "${this.selectedSavedQuery.name}"? This cannot be undone.`,
        {
          title: 'Delete Query',
          okTitle: 'Delete',
          okVariant: 'danger',
          cancelTitle: 'Cancel',
          centered: true,
        },
      );
      if (!confirmed) {
        return;
      }

      const didPersist = await this.persistSavedQueries(
        this.savedQueries.filter((savedQuery) => savedQuery.id !== this.selected_saved_query_id),
      );
      if (didPersist) {
        this.selected_saved_query_id = '';
      }
    },
    query: async function () {
      let query = this.query_code;

      // replace magic string `__CATEGORIES__` in query text with latest category rule
      if (_.includes(query, '__CATEGORIES__')) {
        const categoryRules = useCategoryStore().classes_for_query;

        if (useCategoryStore().classes_for_query.length === 0) {
          this.error = '__CATEGORIES__ was used in query but no categories have been defined yet.';
          return;
        }

        query = query.replace('__CATEGORIES__', JSON.stringify(categoryRules));
      }

      // the aw-client expects an array of commands with whitespace cleaned up
      const queryLines = querystr_to_array(query);
      const timeperiods = [`${moment(this.startdate).format()}/${moment(this.enddate).format()}`];

      try {
        const data = await this.$aw.query(timeperiods, queryLines);
        this.events = data[0];
        this.error = '';
      } catch (e) {
        const err = e as RequestError | undefined;
        this.error = err?.response?.data?.message ?? err?.message ?? 'The query failed.';
      }
    },
  },
});
</script>
