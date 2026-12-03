// BootstrapVueNext. Its plugin installs the shared services (the modal orchestrator behind
// useModal, the registries); the components and directives the templates use are registered
// here by name, as Vue.use(BootstrapVue) did, so templates keep using `b-*` tags.
import {
  BAlert,
  BBadge,
  BButton,
  BButtonGroup,
  BCard,
  BCardGroup,
  BCol,
  BCollapse,
  BDropdown,
  BDropdownDivider,
  BDropdownForm,
  BDropdownHeader,
  BDropdownItem,
  BDropdownItemButton,
  BForm,
  BFormCheckbox,
  BFormFile,
  BFormGroup,
  BFormInput,
  BFormRadioGroup,
  BFormSelect,
  BFormSelectOption,
  BFormTag,
  BFormTags,
  BFormTextarea,
  BInputGroup,
  BInputGroupText,
  BModal,
  BNav,
  BNavbar,
  BNavbarBrand,
  BNavbarNav,
  BNavbarToggle,
  BNavItem,
  BNavItemDropdown,
  BOffcanvas,
  BOrchestrator,
  BPopover,
  BProgress,
  BRow,
  BSpinner,
  BTable,
  BTooltip,
  createBootstrap,
  vBModal,
  vBTooltip,
} from 'bootstrap-vue-next';
import type { App, Component, Directive } from 'vue';
import { createModalHelpers } from './util/modal';

export const components: Record<string, Component> = {
  BAlert,
  BBadge,
  BButton,
  BButtonGroup,
  BCard,
  BCardGroup,
  BCol,
  BCollapse,
  BDropdown,
  BDropdownDivider,
  BDropdownForm,
  BDropdownHeader,
  BDropdownItem,
  BDropdownItemButton,
  BForm,
  BFormCheckbox,
  BFormFile,
  BFormGroup,
  BFormInput,
  BFormRadioGroup,
  BFormSelect,
  BFormSelectOption,
  BFormTag,
  BFormTags,
  BFormTextarea,
  BInputGroup,
  BInputGroupText,
  BModal,
  BNav,
  BNavbar,
  BNavbarBrand,
  BNavbarNav,
  BNavbarToggle,
  BNavItem,
  BNavItemDropdown,
  BOffcanvas,
  BOrchestrator,
  BPopover,
  BProgress,
  BRow,
  BSpinner,
  // BTable is generic over its item type, which Component cannot express
  BTable: BTable as Component,
  BTooltip,
};

export const directives: Record<string, Directive> = { BModal: vBModal, BTooltip: vBTooltip };

/**
 * Installs BootstrapVueNext: its plugin, the components and directives above, and the
 * this.$modal helpers that stand in for BootstrapVue's this.$bvModal.
 * Confirm boxes need a b-orchestrator in the rendered tree; App.vue has one.
 */
export function registerBootstrap(app: App): void {
  app.use(createBootstrap());
  app.config.globalProperties.$modal = createModalHelpers(app);
  for (const [name, component] of Object.entries(components)) {
    app.component(name, component);
  }
  for (const [name, directive] of Object.entries(directives)) {
    app.directive(name, directive);
  }
}
