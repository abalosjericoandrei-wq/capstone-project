const selector = 'form[data-admin-edit]';
const baselines = new WeakMap<HTMLFormElement, string>();

function snapshot(form: HTMLFormElement) {
  return JSON.stringify(Array.from(form.querySelectorAll(
    'input, select, textarea, [role="switch"], [role="checkbox"], [contenteditable="true"], [data-admin-edit-value]',
  )).flatMap<unknown>((field) => {
    if (field instanceof HTMLInputElement) {
      if (['submit', 'reset', 'button', 'image'].includes(field.type)) return [];
      if (field.type === 'file') return [Array.from(field.files ?? [], (file) => [file.name, file.size, file.lastModified])];
      if (field.type === 'checkbox' || field.type === 'radio') return [field.checked];
      return [field.value];
    }
    if (field instanceof HTMLSelectElement) return [Array.from(field.selectedOptions, (option) => option.value)];
    if (field instanceof HTMLTextAreaElement) return [field.value];
    return [field.getAttribute('data-admin-edit-value') ?? field.getAttribute('aria-checked') ?? field.textContent];
  }));
}

export function rememberAdminEditForm(target: EventTarget | null) {
  const form = target instanceof Element ? target.closest<HTMLFormElement>(selector) : null;
  if (form && !baselines.has(form)) baselines.set(form, snapshot(form));
}

export function getDirtyAdminForms(container?: Element) {
  const forms = container instanceof HTMLFormElement
    ? [container]
    : Array.from((container ?? document).querySelectorAll<HTMLFormElement>(selector));
  return forms.filter((form) => {
    const initial = baselines.get(form);
    return initial !== undefined && snapshot(form) !== initial;
  });
}

export function markAdminFormSaved(form: HTMLFormElement | null) {
  if (form) baselines.delete(form);
}

export function prepareAdminFormSave(form: HTMLFormElement | null) {
  const submitted = form ? snapshot(form) : '';
  return () => {
    if (!form || !baselines.has(form)) return;
    if (snapshot(form) === submitted) markAdminFormSaved(form);
    else baselines.set(form, submitted);
  };
}

export function requestAdminDialogClose(dialog: HTMLDialogElement | null, close: () => void) {
  if (dialog && !dialog.dispatchEvent(new CustomEvent('admin-edit-close', {
    bubbles: true, cancelable: true, detail: close,
  }))) return;
  close();
}