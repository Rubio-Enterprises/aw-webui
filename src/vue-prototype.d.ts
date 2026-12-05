import type { AWClient } from 'aw-client';
import type * as filters from './util/filters';
import type { ModalHelpers } from './util/modal';

type Filters = typeof filters;

// Set in main.ts on app.config.globalProperties
declare module 'vue' {
  interface ComponentCustomProperties extends Filters {
    $aw: AWClient;
    // Set by registerBootstrap() in bootstrap.ts
    $modal: ModalHelpers;
    // Set by the build for the Android app; unset otherwise
    $isAndroid: string | undefined;
    PRODUCTION: boolean;
    COMMIT_HASH: string;
  }
}
