import React from "react";
import { createRoot, type Root } from "react-dom/client";
import { CacheProvider } from "@emotion/react";
import createCache from "@emotion/cache";
import { Popup } from "./Popup";
import type { FocusChatElement, FocusWindow } from "./index";
import type { loadAgent } from "./agent";
export { loadAgent } from "./agent";
import type { Settings } from "./config";
import type { FocusSession } from "./session";
import css from "./popup.css";
import { acquireKeyboardViewport } from "./keyboard-viewport";

const globals = window as FocusWindow;
const activePopups = (globals.__ihActivePopups ||= new Set());
type LegacyRect = DOMRect | (Partial<DOMRect> & { _absolute?: boolean });
type PopupElement = HTMLDivElement & {
  _hostEl?: HTMLElement;
  _anchorRect?: LegacyRect;
  _shadowContainer?: HTMLElement;
  _shadowRoot?: ShadowRoot;
  _isDragging?: boolean;
  _recentlyDragged?: boolean;
  _dontRepositionUntil?: number;
  _abort?: AbortController;
  _docClickHandler?: EventListener;
};
const overlayStyles =
  "position:fixed!important;inset:0!important;width:100%!important;height:100%!important;pointer-events:none!important;z-index:999999!important;background:transparent!important;border:none!important;margin:0!important;padding:0!important;";
function getStableRect(anchor: Element) {
  const rect = anchor.getBoundingClientRect();
  if (rect.width >= 1 || rect.height >= 1) return rect;
  return (
    anchor.closest(
      '.agent-chat-button,[role="button"],.cta,button,a,[data-inhotel-open]',
    ) ||
    anchor.parentElement ||
    document.body
  ).getBoundingClientRect();
}
const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(Math.max(min, max), value));
const VIEWPORT_MARGIN = 12;
const DEFAULT_PANEL_WIDTH = 240;
const MAX_PANEL_HEIGHT = 360;
const FULLSCREEN_QUERY = "(max-width: 480px), (max-height: 480px) and (pointer: coarse)";

export class Overlay {
  readonly container = document.createElement("div");
  readonly shadow: ShadowRoot;
  readonly root: Root;
  readonly cleanup: (() => void)[] = [];
  popup: PopupElement | null = null;
  send?: (text: string) => Promise<void>;
  clear?: () => void;
  frame = 0;
  dragTimer = 0;
  dragRect: LegacyRect | null = null;
  lastAnchor: LegacyRect | null = null;
  keyboardBaseline = { width: window.innerWidth, height: window.innerHeight };
  keyboardRestoreTop: number | null = null;
  closed = false;
  releaseKeyboardViewport: (() => void) | null = null;

  constructor(
    readonly host: FocusChatElement,
    readonly anchor: Element,
    readonly control: AbortController,
    readonly onClosed: (overlay: Overlay) => void,
  ) {
    this.container.setAttribute("data-ih-overlay", "1");
    this.container.style.cssText = overlayStyles;
    this.shadow = this.container.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = css;
    this.shadow.append(style);
    const mount = document.createElement("div");
    mount.style.display = "contents";
    this.shadow.append(mount);
    document.body.append(this.container);
    this.root = createRoot(mount);
    const outside = (event: Event) => {
      if (this.popup?._isDragging || this.popup?._recentlyDragged) return;
      const path = event.composedPath();
      if (
        !path.includes(this.container) &&
        !path.includes(this.anchor) &&
        !path.includes(this.host)
      )
        this.close();
    };
    let settleTimer: number | null = null;
    let settleUntil = 0;
    // Keyboard animations can settle their viewport measurements after the
    // resize/scroll event has already fired. Sample through the transition.
    const isFullscreen = () => window.matchMedia(FULLSCREEN_QUERY).matches;
    const settle = () => {
      settleTimer = null;
      if (this.closed || !isFullscreen()) return;
      this.schedule();
      if (Date.now() < settleUntil) settleTimer = window.setTimeout(settle, 80);
    };
    const onViewportChange = () => {
      this.schedule();
      if (!isFullscreen()) return;
      settleUntil = Date.now() + 1000;
      if (settleTimer === null) settleTimer = window.setTimeout(settle, 80);
    };
    document.addEventListener("click", outside);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("orientationchange", onViewportChange);
    window.addEventListener("scroll", onViewportChange, {
      passive: true,
      capture: true,
    });
    window.visualViewport?.addEventListener("resize", onViewportChange);
    window.visualViewport?.addEventListener("scroll", onViewportChange);
    window.visualViewport?.addEventListener("scrollend", onViewportChange);
    this.shadow.addEventListener("focusin", onViewportChange);
    this.shadow.addEventListener("focusout", onViewportChange);
    this.cleanup.push(() => {
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      this.releaseKeyboardViewport?.();
      document.removeEventListener("click", outside);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("orientationchange", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
      window.visualViewport?.removeEventListener("resize", onViewportChange);
      window.visualViewport?.removeEventListener("scroll", onViewportChange);
      window.visualViewport?.removeEventListener("scrollend", onViewportChange);
      this.shadow.removeEventListener("focusin", onViewportChange);
      this.shadow.removeEventListener("focusout", onViewportChange);
    });
  }

  render(
    agent: Awaited<ReturnType<typeof loadAgent>>,
    settings: Settings,
    session: FocusSession,
  ) {
    const cache = createCache({
      key: "ih-focus",
      container: this.shadow as unknown as HTMLElement,
    });
    this.root.render(
      <CacheProvider value={cache}>
        <Popup
          agent={agent}
          settings={settings}
          session={session}
          anchor={this.anchor}
          signal={this.control.signal}
          close={() => this.close()}
          ready={(popup, send, clear) => this.ready(popup, send, clear)}
          layout={() => this.schedule()}
        />
      </CacheProvider>,
    );
  }

  ready(
    popup: PopupElement,
    send: (text: string) => Promise<void>,
    clear: () => void,
  ) {
    this.popup = popup;
    this.send = send;
    this.clear = clear;
    popup._hostEl = this.host;
    popup._shadowContainer = this.container;
    popup._shadowRoot = this.shadow;
    popup._abort = this.control;
    popup._isDragging = false;
    popup._recentlyDragged = false;
    popup._anchorRect = this.lastAnchor = getStableRect(this.anchor);
    globals.__ihOpenPopupHost = this.host;
    activePopups.add(popup);
    this.enableDrag(popup);
    this.position();
    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => this.schedule());
      observer.observe(popup, { box: "border-box" });
      const header = popup.querySelector(".ih-header");
      const input = popup.querySelector(".ih-input-area");
      if (header) observer.observe(header, { box: "border-box" });
      if (input) observer.observe(input, { box: "border-box" });
      if (this.anchor.isConnected)
        observer.observe(this.anchor, { box: "border-box" });
      this.cleanup.push(() => observer.disconnect());
    }
    // Place-page integrations can align the popup with a trigger by writing its
    // inline left/top. Follow those writes without resetting the popup anchor.
    if (typeof MutationObserver !== "undefined") {
      const observer = new MutationObserver(() => this.alignAgentPanel());
      observer.observe(popup, { attributes: true, attributeFilter: ["style"] });
      this.cleanup.push(() => observer.disconnect());
    }
  }

  schedule() {
    if (this.frame || this.closed) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.position();
    });
  }

  viewport() {
    const visual = window.visualViewport;
    const width = window.innerWidth;
    const height = visual?.height || window.innerHeight;
    const top = Math.max(0, visual?.offsetTop || 0);
    // Match Floating Chat’s phone and short, coarse-pointer landscape layouts.
    const fullscreen = window.matchMedia(FULLSCREEN_QUERY).matches;
    const bottom = top + height;
    if (Math.abs(width - this.keyboardBaseline.width) > 20)
      this.keyboardBaseline = { width, height: window.innerHeight };
    const composerFocused = this.shadow.activeElement?.matches("textarea");
    const mobile = width <= 600 || window.matchMedia("(pointer: coarse)").matches;
    // The keyboard may shrink only the visual viewport (and pan its origin),
    // or shrink the layout viewport as well. Track the undocked height for both.
    const wasDocked = this.keyboardRestoreTop !== null;
    const heightReduction =
      Math.max(window.innerHeight, this.keyboardBaseline.height) - height;
    // Use a smaller threshold during dismissal so intermediate viewport sizes
    // cannot discard the original popup position before the keyboard is gone.
    const keyboard = !!(
      mobile &&
      (composerFocused || wasDocked) &&
      Math.abs((visual?.scale || 1) - 1) < 0.05 &&
      (heightReduction > (wasDocked ? 2 : 80) || (wasDocked && top > 2))
    );
    if (!keyboard && this.keyboardRestoreTop === null)
      this.keyboardBaseline = { width, height: window.innerHeight };
    return {
      width,
      height,
      top,
      bottom,
      fullscreen,
      visualWidth: visual?.width || width,
      visualLeft: Math.max(0, visual?.offsetLeft || 0),
      keyboard,
      bottomMargin: keyboard ? 0 : VIEWPORT_MARGIN,
    };
  }

  fitFullscreen(popup: PopupElement, viewport: ReturnType<Overlay["viewport"]>) {
    if (!this.releaseKeyboardViewport) this.releaseKeyboardViewport = acquireKeyboardViewport(document);
    popup.dataset.fullscreen = "true";
    // Fullscreen is positioned within the fixed overlay. Account for any
    // movement of that overlay when the browser pans to the focused field.
    const origin = this.container.getBoundingClientRect();
    const dimensions = {
      left: viewport.visualLeft - origin.left + "px",
      top: viewport.top - origin.top + "px",
      width: viewport.visualWidth + "px",
      height: viewport.height + "px",
      maxHeight: viewport.height + "px",
      minHeight: "0px",
    };
    // External launchers can write inline placement; keep the fullscreen
    // geometry authoritative without creating a mutation-observer loop.
    for (const [property, value] of Object.entries(dimensions)) {
      const key = property as keyof typeof dimensions;
      if (popup.style[key] !== value) popup.style[key] = value;
    }
  }

  position() {
    const popup = this.popup;
    if (
      !popup ||
      this.closed ||
      popup._isDragging ||
      (popup._dontRepositionUntil || 0) > Date.now()
    )
      return;
    if (!this.anchor.isConnected) return this.close();
    const viewport = this.viewport();
    if (viewport.fullscreen) {
      this.keyboardRestoreTop = null;
      this.fitFullscreen(popup, viewport);
      this.alignAgentPanel();
      return;
    }
    this.releaseKeyboardViewport?.();
    this.releaseKeyboardViewport = null;
    const wasFullscreen = popup.dataset.fullscreen === "true";
    if (wasFullscreen) {
      delete popup.dataset.fullscreen;
      popup.style.height = "";
      popup.style.minHeight = "";
    }
    // The public compatibility field can be replaced by host integrations.
    const previousAnchor = this.lastAnchor;
    if (popup._anchorRect !== previousAnchor && popup._anchorRect)
      this.dragRect = popup._anchorRect;
    const rect = this.dragRect || getStableRect(this.anchor);
    popup._anchorRect = this.lastAnchor = rect;
    const sameAnchor =
      previousAnchor &&
      previousAnchor.left === rect.left &&
      previousAnchor.top === rect.top &&
      previousAnchor.right === rect.right &&
      previousAnchor.bottom === rect.bottom &&
      previousAnchor.width === rect.width &&
      previousAnchor.height === rect.height;
    const margin = VIEWPORT_MARGIN;
    const { width, height, top: viewportTop, bottom: viewportBottom, keyboard, bottomMargin } =
      viewport;
    const availableHeight = Math.max(0, height - margin - bottomMargin);
    const cssVars = getComputedStyle(
      this.host.hasAttribute("data-focus-chat-generated")
        ? this.anchor
        : this.host,
    );
    const popupWidth = Math.min(
      parseInt(cssVars.getPropertyValue("--max-popup-w")) || 420,
      width - margin * 2,
    );
    const panelWidth = Math.min(
      parseInt(cssVars.getPropertyValue("--agent-panel-w")) ||
        DEFAULT_PANEL_WIDTH,
      width - margin * 2,
    );
    popup.style.width = Math.max(0, popupWidth) + "px";
    popup.style.maxHeight = availableHeight + "px";
    // When the sidecar is open, provide room for its contents between the
    // actual header and composer, subject to the available viewport height.
    const panel = this.shadow.querySelector<HTMLElement>(".agent-panel");
    const header = popup.querySelector<HTMLElement>(".ih-header");
    const input = popup.querySelector<HTMLElement>(".ih-input-area");
    popup.style.minHeight = panel
      ? Math.min(
          MAX_PANEL_HEIGHT +
            (header?.offsetHeight || 0) +
            (input?.offsetHeight || 0),
          availableHeight,
        ) + "px"
      : "";
    const popupHeight = popup.offsetHeight;
    const top = rect.top || 0;
    const bottom = rect.bottom ?? top + (rect.height || 0);
    let desiredTop = bottom + 8;
    let desiredLeft = rect.left || 0;
    let position = "bottom";
    if (!wasFullscreen && sameAnchor && popup.dataset.pos) {
      // A layout update for the same launcher is a resize of the existing
      // chat, not a new launch. Keep its header in place and let the viewport
      // clamp move it upward only by the amount that would overflow.
      const current = popup.getBoundingClientRect();
      desiredLeft = current.left;
      desiredTop = current.top;
      position = (rect as { _absolute?: boolean })._absolute
        ? "bottom"
        : popup.dataset.pos;
    } else {
      if (
        viewportBottom - bottom < popupHeight + 16 &&
        top - viewportTop > popupHeight + 16 &&
        !(rect as { _absolute?: boolean })._absolute
      ) {
        desiredTop = top - popupHeight - 8;
        position = "top";
      }
      const right = rect.right ?? desiredLeft + (rect.width || 0);
      if (
        position === "bottom" &&
        viewportBottom - bottom < popupHeight + 16 &&
        top - viewportTop < popupHeight + 16 &&
        !(rect as { _absolute?: boolean })._absolute
      ) {
        if (width - right >= popupWidth + margin + 8) {
          desiredLeft = right + 8;
          desiredTop = top;
          position = "right";
        } else if ((rect.left || 0) >= popupWidth + margin + 8) {
          desiredLeft = (rect.left || 0) - popupWidth - 8;
          desiredTop = top;
          position = "left";
        }
      }
      if (
        (position === "bottom" || position === "top") &&
        !(rect as { _absolute?: boolean })._absolute &&
        width >= popupWidth + panelWidth + margin * 2
      )
        desiredLeft = Math.max(panelWidth + margin, desiredLeft);
    }
    if (keyboard) {
      this.keyboardRestoreTop ??= popup.getBoundingClientRect().top;
      desiredTop = viewportBottom - popupHeight;
    } else if (this.keyboardRestoreTop !== null) {
      desiredTop = this.keyboardRestoreTop;
      this.keyboardRestoreTop = null;
      this.keyboardBaseline = { width, height: window.innerHeight };
    }
    popup.style.left =
      clamp(desiredLeft, margin, width - popupWidth - margin) + "px";
    popup.style.top =
      clamp(
        desiredTop,
        viewportTop + margin,
        viewportBottom - popupHeight - bottomMargin,
      ) + "px";
    popup.dataset.pos = position;
    this.alignAgentPanel();
    if (!keyboard && (this.dragRect as { _absolute?: boolean } | null)?._absolute)
      this.rememberDraggedRect(popup);
  }

  alignAgentPanel() {
    const popup = this.popup;
    const panel = this.shadow.querySelector<HTMLElement>(".agent-panel");
    if (!popup || this.closed) return;
    const viewport = this.viewport();
    if (viewport.fullscreen) this.fitFullscreen(popup, viewport);
    if (!panel) return;

    const header = popup.querySelector<HTMLElement>(".ih-header");
    const input = popup.querySelector<HTMLElement>(".ih-input-area");
    if (!header || !input) return;

    const { width, top: viewportTop, bottom: viewportBottom, fullscreen, visualWidth, bottomMargin } = viewport;
    const margin = fullscreen ? 0 : VIEWPORT_MARGIN;
    const availableWidth = fullscreen ? visualWidth : Math.max(0, width - margin * 2);
    const cssVars = getComputedStyle(
      this.host.hasAttribute("data-focus-chat-generated")
        ? this.anchor
        : this.host,
    );
    const configuredWidth = parseInt(
      cssVars.getPropertyValue("--agent-panel-w"),
    );
    const requestedWidth =
      configuredWidth > 0 ? configuredWidth : DEFAULT_PANEL_WIDTH;
    let panelWidth = Math.min(requestedWidth, availableWidth);
    const overlap = Math.round(panelWidth * 0.05);
    let rect = popup.getBoundingClientRect();

    // The separate sidecar always extends to the left. When both panes fit,
    // reserve the sidecar's outer width before clamping the chat's position.
    // The same bounds apply when opening the sidecar and while dragging.
    const panelExtension = panelWidth - overlap;
    const placement =
      !fullscreen && rect.width + panelExtension <= availableWidth ? "left" : "overlay";
    const popupLeft = clamp(
      rect.left,
      placement === "left" ? margin + panelExtension : margin,
      width - rect.width - margin,
    );
    const popupTop = clamp(
      rect.top,
      viewportTop + margin,
      viewportBottom - rect.height - bottomMargin,
    );

    // The mutation observer also runs after our own positioning writes.
    // Avoid writing identical values so it settles after external alignment.
    if (!fullscreen) {
      if (Math.abs(popupLeft - rect.left) > 0.5)
        popup.style.left = popupLeft + "px";
      if (Math.abs(popupTop - rect.top) > 0.5) popup.style.top = popupTop + "px";
    }
    rect = popup.getBoundingClientRect();

    const panelTop = header.getBoundingClientRect().bottom;
    const panelHeight = Math.max(
      0,
      Math.min(
        MAX_PANEL_HEIGHT,
        input.getBoundingClientRect().top - panelTop,
        viewportBottom - (fullscreen ? 0 : bottomMargin) - panelTop,
      ),
    );
    let panelLeft = rect.left;
    if (placement === "left") {
      panelLeft = rect.left - panelExtension;
    } else {
      // A narrow viewport shares the message-body area with the agent panel.
      // Both the header toggle and the composer retain their own space.
      panelWidth = rect.width;
    }
    panel.style.width = panelWidth + "px";
    panel.style.height = panelHeight + "px";
    panel.style.left = panelLeft + "px";
    panel.style.top = panelTop + "px";
    panel.dataset.placement = placement;
  }

  rememberDraggedRect(popup: PopupElement) {
    const rect = popup.getBoundingClientRect();
    this.dragRect = {
      _absolute: true,
      left: rect.left,
      top: rect.top - 8,
      bottom: rect.top - 8,
      width: 0,
      height: 0,
    };
    popup._anchorRect = this.lastAnchor = this.dragRect;
  }

  enableDrag(popup: PopupElement) {
    const header = popup.querySelector<HTMLElement>(".ih-header");
    if (!header) return;
    let pointer: number | null = null;
    let startX = 0,
      startY = 0,
      left = 0,
      top = 0;
    const down = (event: PointerEvent) => {
      const viewport = this.viewport();
      if (viewport.fullscreen || event.button !== 0 || (event.target as Element)?.closest("button"))
        return;
      event.preventDefault();
      if (
        this.keyboardRestoreTop !== null &&
        viewport.top <= 2 &&
        window.innerHeight - viewport.height <= 2 &&
        this.keyboardBaseline.height - viewport.height <= 80
      ) {
        // An explicit new drag takes precedence if the browser has settled at
        // a slightly different height after dismissing its keyboard.
        this.keyboardRestoreTop = null;
        this.keyboardBaseline = {
          width: viewport.width,
          height: window.innerHeight,
        };
      }
      pointer = event.pointerId;
      startX = event.clientX;
      startY = event.clientY;
      const rect = popup.getBoundingClientRect();
      left = rect.left;
      top = rect.top;
      popup._isDragging = true;
      globals.__ihDraggingPopup = true;
      header.setPointerCapture?.(pointer);
    };
    const move = (event: PointerEvent) => {
      if (pointer !== event.pointerId) return;
      const x = clamp(
        left + event.clientX - startX,
        VIEWPORT_MARGIN,
        window.innerWidth - popup.offsetWidth - VIEWPORT_MARGIN,
      );
      const viewport = this.viewport();
      const y = clamp(
        top + event.clientY - startY,
        viewport.top + VIEWPORT_MARGIN,
        viewport.bottom - popup.offsetHeight - viewport.bottomMargin,
      );
      popup.style.left = x + "px";
      popup.style.top = y + "px";
      this.alignAgentPanel();
      this.rememberDraggedRect(popup);
    };
    const finish = (event: PointerEvent) => {
      if (pointer !== event.pointerId) return;
      pointer = null;
      popup._isDragging = false;
      globals.__ihDraggingPopup = false;
      popup._recentlyDragged = true;
      clearTimeout(this.dragTimer);
      this.dragTimer = window.setTimeout(() => {
        popup._recentlyDragged = false;
      }, 180);
      this.schedule();
    };
    header.addEventListener("pointerdown", down);
    header.addEventListener("pointermove", move);
    header.addEventListener("pointerup", finish);
    header.addEventListener("pointercancel", finish);
    this.cleanup.push(() => {
      header.removeEventListener("pointerdown", down);
      header.removeEventListener("pointermove", move);
      header.removeEventListener("pointerup", finish);
      header.removeEventListener("pointercancel", finish);
    });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.control.abort();
    this.cleanup.forEach((fn) => fn());
    cancelAnimationFrame(this.frame);
    clearTimeout(this.dragTimer);
    this.root.unmount();
    this.container.remove();
    if (this.popup) activePopups.delete(this.popup);
    this.onClosed(this);
  }
}
