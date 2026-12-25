(function () {
    const AGENT_CARD_URL =
      "https://xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.agents.inhotel.io/.well-known/agent-card.json";

    // Any <a> whose href ends with this path will trigger Focus Chat
    const TARGET_SUFFIX = "/focus-chat";

    // Optional class for styling (added automatically)
    const TRIGGER_CLASS = "focus-chat-trigger";

    // Selector used by FocusChat to bind event listeners
    const TRIGGER_SELECTOR = 'a[href$="' + TARGET_SUFFIX + '"]';

    function isFocusChatLink(a) {
      const href = (a && a.getAttribute && a.getAttribute("href")) || "";
      if (!href) return false;
      try {
        const u = new URL(href, location.href);
        return u.pathname === TARGET_SUFFIX || u.pathname.endsWith(TARGET_SUFFIX);
      } catch {
        return href === TARGET_SUFFIX || href.endsWith(TARGET_SUFFIX);
      }
    }

    function markTriggers(root = document) {
      const links = root.querySelectorAll ? root.querySelectorAll("a[href]") : [];
      links.forEach((a) => {
        if (isFocusChatLink(a)) a.classList.add(TRIGGER_CLASS);
      });
    }

    function buildFocusChatConfig() {
      return {
        // Trigger handling
        sourceTriggerSelector: TRIGGER_SELECTOR,
        sourceContext: "body",
        sourceTrigger: "",
        stream: true,

        // UI content
        greeting: "👋 Hi! I’m your tour guide. How can I help you today?",

        // Colors
        headerColor: "#FFFFFF",
        headerBackgroundColor: "#626270",
        headerIconHoverBackgroundColor: "#43434d",
        assistantMessageColor: "#292929",
        assistantMessageBackgroundColor: "#FFFFFF",
        userMessageColor: "#FFFFFF",
        userMessageBackgroundColor: "#626270",
        sendButtonBackgroundColor: "#626270",
        sendButtonHoverBackgroundColor: "#43434d",
        brandingColor: "#626270"
      };
    }

    function ensureFocusChat() {
      if (document.querySelector("focus-chat")) return;
      const fc = document.createElement("focus-chat");
      fc.setAttribute("agent-card-url", AGENT_CARD_URL);
      fc.setAttribute("config", JSON.stringify(buildFocusChatConfig()));
      document.body.appendChild(fc);
    }

    function blockNavigationForTriggers() {
      if (window._FOCUS_CHAT_BLOCK_NAV_) return;
      window._FOCUS_CHAT_BLOCK_NAV_ = true;
      document.addEventListener(
        "click",
        (e) => {
          const a = e.target && e.target.closest && e.target.closest("a");
          if (!a) return;
          if (!isFocusChatLink(a)) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          a.removeAttribute("target");
          a.removeAttribute("rel");
        },
        true
      );
    }

    function init() {
      markTriggers();
      ensureFocusChat();

      const mo = new MutationObserver((muts) => {
        muts.forEach((m) => {
          m.addedNodes &&
            m.addedNodes.forEach((n) => {
              if (n && n.nodeType === 1) markTriggers(n);
            });
        });
      });

      mo.observe(document.documentElement, {
        childList: true,
        subtree: true
      });

      blockNavigationForTriggers();
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  })();
