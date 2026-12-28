// Chrome's visual-only keyboard resize can report a viewport that is shorter
// than the visible page by the height of a browser toolbar. Resize the layout
// viewport while a fullscreen chat is open and restore the host's setting.
const key = Symbol.for("inhotel.fullscreen-keyboard-viewport");
type Lease = { count: number; restore: () => void };

export function acquireKeyboardViewport(document: Document): () => void {
  const host = document as Document & { [key: symbol]: Lease | undefined };
  let lease = host[key];
  if (!lease) {
    const existing = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    const meta = existing || document.createElement("meta");
    const original = meta.getAttribute("content");
    const directives = (original || "").split(/[,;]/).map(value => value.trim())
      .filter(value => value && !/^interactive-widget\s*=/i.test(value));
    const content = [...directives, "interactive-widget=resizes-content"].join(", ");
    meta.name = "viewport";
    if (original !== content) meta.content = content;
    if (!existing) document.head.append(meta);
    lease = host[key] = {
      count: 0,
      restore: () => {
        // A host may update its viewport while the chat is open.
        if (meta.getAttribute("content") !== content) return;
        if (!existing) meta.remove();
        else if (original === null) meta.removeAttribute("content");
        else if (original !== content) meta.content = original;
      },
    };
  }
  const activeLease = lease;
  activeLease.count++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--activeLease.count === 0) {
      activeLease.restore();
      delete host[key];
    }
  };
}
