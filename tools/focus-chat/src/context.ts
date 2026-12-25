const containers = new Set([
  "DIV",
  "SECTION",
  "ARTICLE",
  "MAIN",
  "ASIDE",
  "NAV",
  "HEADER",
  "FOOTER",
]);
const limit = 10000;

export function normalizeSelector(input: unknown) {
  const raw = String(input ?? "").trim();
  const angle = raw.match(/^<\s*([a-z0-9-]+)\s*>$/i);
  return angle
    ? angle[1].toLowerCase()
    : /^[a-z0-9-]+$/i.test(raw)
      ? raw.toLowerCase()
      : raw;
}

export function findContext(start: Element, raw: unknown) {
  const target = normalizeSelector(raw);
  if (!target) return null;
  try {
    for (
      let ancestor: Element | null = start;
      ancestor;
      ancestor = ancestor.parentElement
    ) {
      const match = ancestor.matches(target)
        ? ancestor
        : ancestor.querySelector(target);
      if (!match) continue;
      let container = match.parentElement;
      while (container && !containers.has(container.tagName))
        container = container.parentElement;
      return {
        target,
        match,
        container: container || match.parentElement || ancestor,
      };
    }
  } catch {
    // Invalid customer selector cannot break the loader.
  }
  return null;
}

function boundedText(element: Element): string {
  const walker = document.createTreeWalker(
    element,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        const child = node as Element;
        if (
          child.matches(
            'script,style,noscript,template,focus-chat,[data-ih-overlay],input,textarea,select,[hidden],[aria-hidden="true"]',
          )
        )
          return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(child);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.opacity === "0"
        )
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_SKIP;
      },
    },
  );
  // Accumulate only a bounded prefix of visible page content, independently of
  // the overall page size. Element values and chat overlays are never copied.
  let text = "";
  while (text.length <= limit && walker.nextNode()) {
    const remaining = limit + 1 - text.length;
    text += " " + (walker.currentNode.textContent || "").slice(0, remaining);
  }
  text = text.replace(/\s+/g, " ").trim();
  return text.length > limit ||
    (walker.currentNode !== element && text.length >= limit)
    ? text.slice(0, limit - 1) + "…"
    : text;
}

export function sourceContextPart(anchor: Element, selector: unknown) {
  const context = findContext(anchor, selector);
  if (!context) return null;
  const { target, match, container } = context;
  return {
    kind: "data" as const,
    metadata: {
      purpose: "source_context",
      trust: "untrusted",
      source: "dom",
      schema: "web.source_context.v1",
    },
    data: {
      url: location.href,
      selector: container.id
        ? "#" + container.id
        : container.tagName.toLowerCase(),
      context_rule: {
        source: "source_context",
        target,
        matched_tag: match.tagName.toLowerCase(),
        parent_tag: container.tagName.toLowerCase(),
        search_method: "upward-contains",
        extraction_method: "parent",
      },
      text: boundedText(container),
    },
  };
}

export function sourceTrigger(
  anchor: Element,
  explicit: unknown,
  selector: unknown,
) {
  const label = String(explicit ?? "").trim();
  if (label) return label.slice(0, 512);
  const context = findContext(anchor, selector);
  const node = context?.match || anchor;
  return (
    ((node as HTMLElement).innerText || node.textContent || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 512) || "unknown"
  );
}

export function sourceChannel() {
  try {
    return window.top === window.self ? "web.page" : "web.embed";
  } catch {
    return "web.embed";
  }
}

export function stableContextKey(
  anchor: Element,
  selector: unknown,
  explicit: unknown,
) {
  const section = anchor.closest(".hotel-section") || anchor.parentElement;
  const legacy = section?.id || section?.getAttribute("data-section");
  if (explicit) return String(explicit).toLowerCase();
  const context = findContext(anchor, selector);
  if (
    !context ||
    (context.container === section && legacy) ||
    context.container === document.body ||
    context.container === document.documentElement
  )
    return legacy?.toLowerCase() || "default";
  if (context.container.id) return context.container.id.toLowerCase();
  // Same container yields the same storage key even when another trigger is used.
  const path: string[] = [];
  for (
    let node: Element | null = context.container;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const index = node.parentElement
      ? Array.from(node.parentElement.children).indexOf(node)
      : 0;
    path.unshift(node.tagName.toLowerCase() + "-" + index);
  }
  return (
    (legacy ? legacy.toLowerCase() + "__" : "") + "context_" + path.join("_")
  );
}
