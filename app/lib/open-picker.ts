// showPicker() throws unless the page has a live user gesture, and a click can arrive without one (programmatic focus, label re-dispatch).
export function openPicker(input: HTMLInputElement) {
  if (!navigator.userActivation?.isActive) return;
  try {
    input.showPicker?.();
  } catch {}
}
