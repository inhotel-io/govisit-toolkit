export async function copyContactText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Older embed scripts may not delegate clipboard-write to the iframe.
  }

  // Copy during the user gesture even in embeds without the Clipboard API.
  const previousFocus = document.activeElement as HTMLElement;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  try {
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    textarea.remove();
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus({preventScroll: true});
    }
  }
}
