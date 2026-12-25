import { requestMeasure, requestMutation } from '../lib/fasterdom/fasterdom';

// The browser does not expose the top layer order, and it can differ from the document order
const openedDialogs = new Set<HTMLDialogElement>();

export function showModalDialog(dialog: HTMLDialogElement) {
  openedDialogs.forEach((openedDialog) => {
    if (!openedDialog.open) openedDialogs.delete(openedDialog);
  });
  openedDialogs.delete(dialog);
  openedDialogs.add(dialog);

  dialog.showModal();
}

// An element entering fullscreen covers the dialogs opened before it, while they keep the focus and accept keys.
// Reopening moves them back to the top.
export function raiseModalDialogs() {
  const focusedElement = document.activeElement;

  requestMutation(() => {
    openedDialogs.forEach((dialog) => {
      if (!dialog.matches(':modal')) return;
      dialog.close();
      dialog.showModal();
    });

    if (!(focusedElement instanceof HTMLElement) || !focusedElement.closest('dialog')) return;

    requestMeasure(() => {
      if (document.activeElement === focusedElement) return;

      // Firefox does not move focus out of a frame until the frame is blurred
      (document.activeElement as HTMLElement | undefined)?.blur();
      focusedElement.focus();
    });
  });
}
