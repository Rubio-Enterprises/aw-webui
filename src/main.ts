import 'core-js/stable';
import 'regenerator-runtime/runtime';

import { createApp, defineAsyncComponent } from 'vue';

// Load Bootstrap, styled like Bootstrap 4
import './style/bootstrap.scss';
import 'bootstrap-vue-next/dist/bootstrap-vue-next.css';
import { registerBootstrap } from './bootstrap';

// Load the Varela Round font
import 'typeface-varela-round';

// Load the main style
import './style/style.scss';

import Icon from './components/Icon.vue';

// Internationalization
import { i18n } from './i18n';
// A mixin to make async method errors propagate
import asyncErrorCapturedMixin from './mixins/asyncErrorCaptured';
// Sets up the routing (using vue-router)
import router from './route';
// Sets up the pinia store
import pinia from './stores';
// Create an instance of AWClient as this.$aw
// NOTE: needs to be created before the Vue app is created,
//       since stores rely on it having been run.
import { configureClient, createClient, getClient } from './util/awclient';
// Template helpers (Vue 2's filters)
import * as filters from './util/filters';

createClient();

// Setup Vue app
import App from './App.vue';

const app = createApp(App);

app.use(pinia);
app.use(router);
app.use(i18n);
registerBootstrap(app);

// Font Awesome icons, drawn the way vue-awesome drew them
app.component('icon', Icon);

const lazy = (loader: Parameters<typeof defineAsyncComponent>[0]) => defineAsyncComponent(loader);

// General components
app.component(
  'error-boundary',
  lazy(() => import('./components/ErrorBoundary.vue')),
);
app.component(
  'input-timeinterval',
  lazy(() => import('./components/InputTimeInterval.vue')),
);
app.component(
  'aw-header',
  lazy(() => import('./components/Header.vue')),
);
app.component(
  'aw-footer',
  lazy(() => import('./components/Footer.vue')),
);
app.component(
  'aw-devonly',
  lazy(() => import('./components/DevOnly.vue')),
);
app.component(
  'aw-selectable-vis',
  lazy(() => import('./components/SelectableVisualization.vue')),
);
app.component(
  'aw-selectable-eventview',
  lazy(() => import('./components/SelectableEventView.vue')),
);
app.component(
  'new-release-notification',
  lazy(() => import('./components/NewReleaseNotification.vue')),
);
app.component(
  'user-satisfaction-poll',
  lazy(() => import('./components/UserSatisfactionPoll.vue')),
);
app.component(
  'aw-query-options',
  lazy(() => import('./components/QueryOptions.vue')),
);
app.component(
  'aw-select-categories',
  lazy(() => import('./components/SelectCategories.vue')),
);
app.component(
  'aw-select-categories-or-pattern',
  lazy(() => import('./components/SelectCategoriesOrPattern.vue')),
);

// Visualization components
app.component(
  'aw-summary',
  lazy(() => import('./visualizations/Summary.vue')),
);
app.component(
  'aw-periodusage',
  lazy(() => import('./visualizations/PeriodUsage.vue')),
);
app.component(
  'aw-eventlist',
  lazy(() => import('./visualizations/EventList.vue')),
);
app.component(
  'aw-sunburst-categories',
  lazy(() => import('./visualizations/SunburstCategories.vue')),
);
app.component(
  'aw-top-bucket-data',
  lazy(() => import('./visualizations/TopBucketData.vue')),
);
app.component(
  'aw-sunburst-clock',
  lazy(() => import('./visualizations/SunburstClock.vue')),
);
app.component(
  'aw-timeline-inspect',
  lazy(() => import('./visualizations/TimelineInspect.vue')),
);
app.component(
  'aw-timeline',
  lazy(() => import('./visualizations/TimelineSimple.vue')),
);
app.component(
  'vis-timeline',
  lazy(() => import('./visualizations/VisTimeline.vue')),
);
app.component(
  'aw-categorytree',
  lazy(() => import('./visualizations/CategoryTree.vue')),
);
app.component(
  'aw-timeline-barchart',
  lazy(() => import('./visualizations/TimelineBarChart.vue')),
);
app.component(
  'aw-calendar',
  lazy(() => import('./visualizations/Calendar.vue')),
);
app.component(
  'aw-custom-vis',
  lazy(() => import('./visualizations/CustomVisualization.vue')),
);
app.component(
  'aw-score',
  lazy(() => import('./visualizations/Score.vue')),
);

app.mixin(asyncErrorCapturedMixin);

// FIXME: Should follow Vue convention and start with a $.
app.config.globalProperties.PRODUCTION = PRODUCTION;
app.config.globalProperties.COMMIT_HASH = COMMIT_HASH;
app.config.globalProperties.$isAndroid = process.env.VUE_APP_ON_ANDROID;
app.config.globalProperties.$aw = getClient();
Object.assign(app.config.globalProperties, filters);

app.mount('#app');

// Must be run after vue init since it relies on the settings store
configureClient();
