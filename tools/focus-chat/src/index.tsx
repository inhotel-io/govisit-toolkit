import { version } from "../package.json";
import {
  canonicalize,
  elementConfig,
  getAttributeValue,
  getConfigValue,
  readJson,
  triggerConfig,
  effectiveConfig,
  type Settings,
} from "./config";
import { resolveCardUrl, inboxId } from "./agent-url";
import { normalizeSelector, stableContextKey } from "./context";
import { FocusSession } from "./session";
import { loadChatRuntime } from "./runtime-loader";
import type { Overlay } from "./overlay";

type FocusGlobal = {
  defaults?: Settings;
  getAttributeValue?: typeof getAttributeValue;
  getConfigValue?: typeof getConfigValue;
  version?: string;
};
export type FocusWindow = Window &
  typeof globalThis & {
    InhotelFocusChat?: FocusGlobal;
    InhotelAgentOptions?: {
      delegateDepth?: number;
      delegateDescendants?: boolean;
    };
    InhotelSettings?: { getFlat: (id: string) => Settings | null };
    __ihActivePopups?: Set<HTMLElement>;
    __ihOpenPopupHost?: HTMLElement | null;
    __ihDraggingPopup?: boolean;
    __ihFocusChatReactInstalled?: boolean;
    resetFocusChats?: () => void;
  };
const globals = window as FocusWindow;
const hostStyles =
  ":host{all:initial;contain:layout paint size style;display:inline-block;width:1px;height:1px;background:transparent;border:0;padding:0;margin:0;pointer-events:auto}:host([hidden]){display:none}";
const hosts = new Set<FocusChatElement>();
const generated = new Map<Element, FocusChatElement>();
const activePopups = (globals.__ihActivePopups ||= new Set());
let active: Overlay | null = null;
let pending: {
  host: FocusChatElement;
  anchor: Element;
  abort: AbortController;
} | null = null;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(Math.max(min, max), value));

function match(path: EventTarget[], selector: string): Element | null {
  if (!selector) return null;
  try {
    for (const node of path) {
      if (node instanceof Element && node.matches(selector)) return node;
    }
  } catch {
    /* invalid legacy selector */
  }
  return null;
}

function globalDefaults() {
  return canonicalize(globals.InhotelFocusChat?.defaults || {});
}
function hostSettings(host: FocusChatElement) {
  const config = { ...globalDefaults(), ...elementConfig(host) };
  const url = resolveCardUrl(host.agentCardUrl || config.agent_card_url);
  let prefetched: Settings = {};
  try {
    const id = url && inboxId(url);
    if (id)
      prefetched = canonicalize(globals.InhotelSettings?.getFlat?.(id) || {});
  } catch {
    /* optional host provider */
  }
  return { ...prefetched, ...config };
}

function sessionKeyFor(
  host: FocusChatElement,
  anchor: Element,
  settings: Settings,
  cardUrl: string | null,
) {
  const key = stableContextKey(
    anchor,
    settings.source_context,
    settings.context_key,
  );
  if (settings.context_key || host.hasAttribute("data-focus-chat-generated"))
    return key;
  // A single direct embed with one trigger can retain the old anonymous
  // session key. Independently contextual triggers of the same card use
  // scoped keys so their conversations cannot overwrite one another.
  const section = anchor.closest(".hotel-section") || anchor.parentElement;
  const legacyKey = (
    section?.id ||
    section?.getAttribute("data-section") ||
    "default"
  ).toLowerCase();
  const sameCard = Array.from(hosts).filter(
    (candidate) =>
      !candidate.hasAttribute("data-focus-chat-generated") &&
      resolveCardUrl(
        candidate.agentCardUrl || hostSettings(candidate).agent_card_url,
      ) === cardUrl,
  );
  let count = 1;
  try {
    const selector = normalizeSelector(settings.source_trigger_selector);
    if (selector) count = document.querySelectorAll(selector).length;
  } catch {
    /* malformed selector */
  }
  return sameCard.length === 1 && count <= 1 ? legacyKey : key;
}

export class FocusChatElement extends HTMLElement {
  __ihOpening = false;
  __ihDelegating = false;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = hostStyles;
    shadow.append(style);
    const tip = document.createElement("button");
    tip.type = "button";
    tip.className = "tip-btn";
    tip.style.display = "none";
    tip.addEventListener("click", (event) => {
      event.stopPropagation();
      void this.openChat();
    });
    shadow.append(tip);
    this.addEventListener("click", (event) => {
      if (event.defaultPrevented) return;
      event.preventDefault();
      void this.openChat();
    });
  }

  connectedCallback() {
    hosts.add(this);
    // v0.1 registered inhotel-agent and exposed a light-DOM hidden tip button.
    if (
      this.localName === "inhotel-agent" &&
      !this.querySelector("button.tip-btn")
    ) {
      const tip = document.createElement("button");
      tip.type = "button";
      tip.className = "tip-btn";
      tip.style.display = "none";
      this.append(tip);
    }
  }
  disconnectedCallback() {
    hosts.delete(this);
    this.closeChat();
  }

  get agentCardUrl() {
    return (
      getAttributeValue(this, "agent_card_url") ||
      getAttributeValue(this, "card_url") ||
      ""
    );
  }
  set agentCardUrl(url: string) {
    this.setAttribute("agent_card_url", url);
  }
  get config() {
    return elementConfig(this);
  }
  set config(value: Settings) {
    this.setAttribute("config", JSON.stringify(value));
  }

  openChat(anchor?: Element) {
    const selector = normalizeSelector(
      hostSettings(this).source_trigger_selector,
    );
    let target = anchor;
    if (!target && selector) {
      try {
        target = document.querySelector(selector) || undefined;
      } catch {
        /* invalid selector */
      }
    }
    return this.__openFromTrigger(target || this);
  }
  closeChat() {
    if (pending?.host === this) {
      pending.abort.abort();
      pending = null;
    }
    if (active?.host === this) active.close();
  }
  reload() {
    this.closeChat();
    return this.openChat();
  }
  async sendMessage(text: string) {
    if (active?.host !== this) await this.openChat();
    // Mount commit is asynchronous. Poll only the next few frames, with an
    // upper bound for disconnected hosts and failed opens.
    for (
      let count = 0;
      count < 15 && active?.host === this && !active.send;
      count++
    )
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => resolve()),
      );
    if (active?.host === this) await active.send?.(text);
  }
  clearChat() {
    if (active?.host === this) active.clear?.();
  }

  async __openFromTrigger(anchor: Element) {
    if (pending?.host === this && pending.anchor === anchor) return;
    this.__ihOpening = true;
    pending?.abort.abort();
    active?.close();
    const control = new AbortController();
    pending = { host: this, anchor, abort: control };
    const explicit = { ...globalDefaults(), ...elementConfig(this) };
    const cardUrl = resolveCardUrl(
      this.agentCardUrl || explicit.agent_card_url,
    );
    const cardControl = new AbortController();
    const cancelCard = () => cardControl.abort();
    control.signal.addEventListener("abort", cancelCard, { once: true });
    let timer: number | undefined;
    const styleSource = this.hasAttribute("data-focus-chat-generated")
      ? anchor
      : this;
    let agent, runtime;
    try {
      runtime = await loadChatRuntime();
      if (control.signal.aborted) return;
      timer = window.setTimeout(cancelCard, 15000);
      agent = await runtime.loadAgent(cardUrl, cardControl.signal, styleSource);
    } catch (error) {
      if (pending?.abort === control) pending = null;
      control.abort();
      console.error("Focus Chat could not load. Try opening it again.", error);
      return;
    } finally {
      window.clearTimeout(timer);
      control.signal.removeEventListener("abort", cancelCard);
      this.__ihOpening = false;
    }
    if (
      pending?.abort !== control ||
      control.signal.aborted ||
      !this.isConnected ||
      !anchor.isConnected
    )
      return;
    pending = null;
    let prefetched: Settings = {};
    try {
      prefetched = globals.InhotelSettings?.getFlat?.(agent.inboxId) || {};
    } catch {
      /* optional host provider */
    }
    const settings = effectiveConfig(
      agent.settings,
      prefetched,
      explicit,
      styleSource,
    );
    const session = new FocusSession(
      agent.id,
      sessionKeyFor(this, anchor, settings, cardUrl),
    );
    anchor.classList.add("agent-chat-button");
    active = new runtime.Overlay(this, anchor, control, (closed) => {
      if (active === closed) {
        active = null;
        globals.__ihOpenPopupHost = null;
        globals.__ihDraggingPopup = false;
      }
    });
    active.render(agent, settings, session);
  }
}

function modified(event: MouseEvent) {
  return (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  );
}

function launchInfo(el: Element) {
  const marked =
    el.hasAttribute("data-focus-chat-trigger") ||
    el.hasAttribute("data-focus-chat-launch");
  let url: URL | null = null;
  if (el.localName === "a") {
    try {
      url = new URL(el.getAttribute("href") || "", document.baseURI);
    } catch {
      /* malformed URL */
    }
  }
  const query = url?.searchParams;
  const launch =
    query?.get("launch") === "focus-chat" || query?.get("focus-chat") === "1";
  if (!marked && !launch) return null;
  const settings = {
    ...globalDefaults(),
    ...(launch && query?.get("agent-card-url")
      ? { agent_card_url: query.get("agent-card-url") }
      : {}),
    ...triggerConfig(el),
  };
  return resolveCardUrl(settings.agent_card_url) ? settings : null;
}

function generatedHost(trigger: Element, settings: Settings) {
  let host = generated.get(trigger);
  if (!host?.isConnected) {
    host = document.createElement("focus-chat") as FocusChatElement;
    host.hidden = true;
    host.setAttribute("data-focus-chat-generated", "1");
    document.body.append(host);
    generated.set(trigger, host);
  }
  host.agentCardUrl = String(settings.agent_card_url || "");
  host.config = settings;
  return host;
}

function handleClick(event: MouseEvent) {
  if (modified(event) || event.defaultPrevented) return;
  const path = event.composedPath();
  if (active && path.includes(active.container)) return;
  // Old head injection installs a document-level navigation blocker.
  // Window capture runs even when that blocker was registered earlier.
  for (const host of hosts) {
    if (!host.isConnected || host.hasAttribute("data-focus-chat-generated"))
      continue;
    const trigger = match(
      path,
      normalizeSelector(hostSettings(host).source_trigger_selector),
    );
    if (trigger) {
      event.preventDefault();
      void host.__openFromTrigger(trigger);
      return;
    }
  }
  for (const el of path) {
    if (!(el instanceof Element)) continue;
    const settings = launchInfo(el);
    if (settings) {
      event.preventDefault();
      void generatedHost(el, settings).__openFromTrigger(el);
      return;
    }
  }
  // Keep the v0.1 adjacent legacy assistant markup usable with the new loader.
  const origin = path.find((node) => node instanceof Element) as
    | Element
    | undefined;
  if (!origin || origin.closest("inhotel-agent,focus-chat")) return;
  const legacyOptions = globals.InhotelAgentOptions;
  const depth = Number.isFinite(Number(legacyOptions?.delegateDepth))
    ? clamp(Number(legacyOptions?.delegateDepth), 0, 4)
    : 1;
  const legacySelector = 'inhotel-agent:not([data-delegate-ignore="1"])';
  const selector = legacyOptions?.delegateDescendants
    ? legacySelector
    : ":scope > " + legacySelector;
  for (
    let node: Element | null = origin, level = 0;
    node && level <= depth;
    node = node.parentElement, level++
  ) {
    const adjacent =
      node.querySelector(selector) ||
      node.parentElement?.querySelector(selector);
    if (adjacent instanceof FocusChatElement && adjacent.isConnected) {
      event.preventDefault();
      void adjacent.__openFromTrigger(origin);
      return;
    }
  }
}

function upgradeLegacyAgents(root: ParentNode) {
  root
    .querySelectorAll<Element>(
      "agent[card_url],agent[card-url],agent[cardurl],agent[agent_card_url],agent[agent-card-url],agent[agentcardurl]",
    )
    .forEach((agent) => {
      const replacement = document.createElement("inhotel-agent");
      for (const attr of agent.attributes)
        replacement.setAttribute(attr.name, attr.value);
      replacement.append(...Array.from(agent.childNodes));
      agent.replaceWith(replacement);
    });
}

function install() {
  if (globals.__ihFocusChatReactInstalled || customElements.get("focus-chat"))
    return;
  globals.__ihFocusChatReactInstalled = true;
  globals.InhotelFocusChat ||= {};
  Object.assign(globals.InhotelFocusChat, {
    getAttributeValue,
    getConfigValue,
    version,
  });
  // Optional data-config on the single loader can point to JSON in the head.
  const loader = document.currentScript;
  if (loader) {
    const fromLoader = readJson(loader.getAttribute("data-config"));
    const loaderCard = loader.getAttribute("data-agent-card-url");
    globals.InhotelFocusChat.defaults = {
      ...canonicalize(fromLoader),
      ...(loaderCard ? { agent_card_url: loaderCard } : {}),
      ...globalDefaults(),
    };
  }
  customElements.define("focus-chat", FocusChatElement);
  if (!customElements.get("inhotel-agent"))
    customElements.define("inhotel-agent", class extends FocusChatElement {});
  window.addEventListener("click", handleClick, true);
  const observer = new MutationObserver(() => {
    for (const [trigger, host] of generated) {
      if (!trigger.isConnected) {
        host.remove();
        generated.delete(trigger);
      }
    }
    upgradeLegacyAgents(document);
    if (active && (!active.container.isConnected || !active.anchor.isConnected))
      active.close();
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  upgradeLegacyAgents(document);
  globals.resetFocusChats = () => {
    pending?.abort.abort();
    pending = null;
    active?.close();
    for (const host of hosts) {
      host.__ihOpening = false;
      host.__ihDelegating = false;
    }
    for (const popup of activePopups)
      popup.closest('[data-ih-overlay="1"]')?.remove();
    activePopups.clear();
    globals.__ihOpenPopupHost = null;
    globals.__ihDraggingPopup = false;
  };
}

install();
