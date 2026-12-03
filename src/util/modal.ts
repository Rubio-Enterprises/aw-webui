import { useModal, useToggle } from 'bootstrap-vue-next';
import { type App, effectScope } from 'vue';

// The methods a BootstrapVueNext modal (BModal) exposes through a template ref
export interface ModalRef {
  show(): void;
  hide(trigger?: string): void;
}

export interface ConfirmOptions {
  title?: string;
  okTitle?: string;
  okVariant?: 'primary' | 'danger';
  cancelTitle?: string;
  centered?: boolean;
}

// The app-wide modal helpers, available in components as this.$modal.
// They replace BootstrapVue's this.$bvModal, which BootstrapVueNext doesn't have.
export interface ModalHelpers {
  // Open or close the template modal with this id
  show(id: string): void;
  hide(id: string): void;
  // Ask a yes/no question in a small modal; resolves true only when OK is pressed
  msgBoxConfirm(message: string, options?: ConfirmOptions): Promise<boolean>;
}

export function createModalHelpers(app: App): ModalHelpers {
  // BootstrapVueNext's composables inject the registry installed by createBootstrap(),
  // so they run in the app's injection context rather than a component's setup().
  const toggle = (id: string) => app.runWithContext(() => useToggle(id));
  return {
    show(id) {
      toggle(id)
        .show()
        .catch(() => console.warn(`No modal with id ${id}`));
    },
    hide(id) {
      toggle(id)
        .hide()
        .catch(() => console.warn(`No modal with id ${id}`));
    },
    async msgBoxConfirm(message, options = {}) {
      // The scope owns the modal's cleanup, which useModal() registers with onScopeDispose
      const scope = effectScope(true);
      const controller = scope.run(() =>
        app.runWithContext(() =>
          useModal().create({
            body: message,
            size: 'sm',
            buttonSize: 'sm',
            okVariant: 'primary',
            ...options,
          }),
        ),
      );
      if (!controller) throw new Error('Could not create the confirm modal');
      try {
        const result = await controller.show();
        return result.ok === true;
      } finally {
        await controller.destroy();
        scope.stop();
      }
    },
  };
}
