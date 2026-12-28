import { expect, test, type Page } from "@playwright/test";

const origin = "http://localhost:42003";
const script =
  process.env.FOCUS_CHAT_TEST_ASSET || "dist/v0.3.3/focus-chat.min.js";
const overlay = '[data-ih-overlay="1"]';
const popupSelector = overlay + " .ih-popup";
const panelSelector = overlay + " .agent-panel";
const margin = 12;

async function arrange(
  page: Page,
  options: {
    width?: number;
    height?: number;
    anchorLeft?: number;
    anchorTop?: number;
    organization?: string;
    openPanel?: boolean;
    answer?: string;
    contactDetails?: unknown[];
  } = {},
) {
  const {
    width = 842,
    height = 578,
    anchorLeft = 139,
    anchorTop = 98,
    organization,
    openPanel = true,
    answer,
    contactDetails,
  } = options;
  await page.setViewportSize({ width, height });
  await page.route(origin + "/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/") {
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="height:1800px"><button id="trigger" style="position:absolute;left:${anchorLeft}px;top:${anchorTop}px;width:22px;height:18px;padding:0">?</button><focus-chat id="agent" agent_card_url="/agent-card.json" config='{"sourceTriggerSelector":"#trigger","title":"Preview Concierge"}'></focus-chat></body></html>`,
      });
    }
    if (pathname === "/agent-card.json") {
      return route.fulfill({
        json: {
          name: "Preview Concierge",
          description: "Controlled preview assistant.",
          url: origin + "/rpc",
          capabilities: {
            streaming: false,
            extensions: [
              {
                uri: "https://www.inhotel.io/agents/extensions/inhotel-metadata",
                params: {
                  assistant_interaction_profile_id: "preview-agent",
                  role: "Concierge",
                  ...(contactDetails !== undefined ? { contactDetails } : {}),
                  ...(organization
                    ? { organization: { name: organization } }
                    : {}),
                },
              },
            ],
          },
        },
      });
    }
    if (pathname === "/rpc" && answer) {
      const request = route.request().postDataJSON();
      return route.fulfill({
        json: {
          jsonrpc: "2.0",
          id: request.id,
          result: {
            kind: "message",
            role: "agent",
            messageId: "long-answer",
            parts: [{ kind: "text", text: answer }],
          },
        },
      });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/");
  await page.addScriptTag({ path: script });
  expect(
    await page.evaluate(() => (window as any).InhotelFocusChat?.version),
  ).toBe("0.3.3");
  await page.locator("#trigger").click();
  const popup = page.locator(popupSelector);
  await expect(popup).toBeVisible();
  const closedHeight = (await popup.boundingBox())!.height;
  const panel = page.locator(panelSelector);
  if (openPanel) {
    await popup.locator(".ih-avatar-btn").click();
    await expect(panel).toBeVisible();
  }
  return { popup, panel, closedHeight };
}

async function geometry(page: Page) {
  return page.locator(popupSelector).evaluate((popup) => {
    const panel = popup.getRootNode().querySelector(".agent-panel")!;
    const header = popup.querySelector(".ih-header")!;
    const input = popup.querySelector(".ih-input-area")!;
    return {
      popup: popup.getBoundingClientRect().toJSON(),
      panel: panel.getBoundingClientRect().toJSON(),
      header: header.getBoundingClientRect().toJSON(),
      input: input.getBoundingClientRect().toJSON(),
      width: window.innerWidth,
      height: window.visualViewport?.height || window.innerHeight,
    };
  });
}

async function expectSnapped(page: Page) {
  await expect(page.locator(panelSelector)).toHaveAttribute(
    "data-placement",
    "left",
  );
  await expect
    .poll(
      async () => {
        const { popup, panel, header, input, width, height } =
          await geometry(page);
        const overlap = Math.round(panel.width * 0.05);
        const left = Math.abs(panel.right - (popup.left + overlap));
        return Math.max(
          left,
          Math.abs(panel.top - header.bottom),
          margin - panel.left,
          panel.right - (width - margin),
          margin - panel.top,
          panel.bottom - (height - margin),
          panel.bottom - input.top,
        );
      },
      { timeout: 1500 },
    )
    .toBeLessThanOrEqual(1.5);
}

test("sidecar keeps the visual mask even without organization metadata", async ({
  page,
}) => {
  const { panel } = await arrange(page);
  const strip = panel.locator(".org-overlay");
  await expect(strip).toBeVisible();
  await expect(strip).toHaveAttribute("aria-hidden", "true");
  await expect(strip).toHaveText("");
  const styling = await panel.locator(".compact-header").evaluate((header) => {
    const name = header.querySelector(".display-overlay")!;
    const strip = header.querySelector(".org-overlay")!;
    const style = getComputedStyle(strip);
    return {
      gradient: style.backgroundImage,
      height: strip.getBoundingClientRect().height,
      shadow: getComputedStyle(name).textShadow,
      nameBottom: name.getBoundingClientRect().bottom,
      stripTop: strip.getBoundingClientRect().top,
    };
  });
  expect(styling.gradient).toContain("0.62");
  expect(styling.gradient).toContain("0.38");
  expect(styling.gradient).toContain("0.18");
  expect(styling.gradient).toContain("0.08");
  expect(styling.height).toBeGreaterThanOrEqual(20);
  expect(styling.shadow.match(/rgb\(255, 255, 255\)/g)).toHaveLength(8);
  expect(styling.stripTop - styling.nameBottom).toBeGreaterThanOrEqual(0);
});

test("sidecar shows organization and retains compact legacy hooks", async ({
  page,
}) => {
  const { popup, panel } = await arrange(page, { organization: "Demo Hotel" });
  await expect(panel.locator(".display-overlay")).toHaveText(
    "Preview Concierge",
  );
  await expect(panel.locator(".org-overlay")).toHaveText("Demo Hotel");
  await expect(panel.locator(".org-overlay")).not.toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await expect(
    panel.locator(".compact-card-root .compact-card .compact-header"),
  ).toHaveCount(1);
  await expect(panel.locator(".compact-body .role-only")).toHaveText(
    "Concierge",
  );
  await expect(panel.locator(".compact-body .desc")).toContainText(
    "Controlled preview",
  );
  expect(
    await popup.evaluate(
      (element) => !!(element as any)._hostEl && !!(element as any)._anchorRect,
    ),
  ).toBe(true);
});

test("sidecar is snapped inside the installer iframe viewport", async ({
  page,
}) => {
  const { popup } = await arrange(page);
  await expectSnapped(page);
  // Let the initial panel-open resize and positioning callbacks settle before
  // simulating a host that explicitly overrides the popup's coordinates.
  await page.evaluate(
    () => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }),
  );
  // At x=210 there is insufficient room to the left. Move the popup right
  // just far enough for the sidecar to fit against the viewport margin.
  await popup.evaluate((element) => {
    element.style.left = "210px";
  });
  await expectSnapped(page);
  await expect
    .poll(async () => (await geometry(page)).popup.left)
    .toBeCloseTo(240, 0);
  expect((await geometry(page)).panel.left).toBeCloseTo(margin, 0);
});

test("left sidecar moves as one pane and stops at the viewport boundary", async ({
  page,
}) => {
  const { popup } = await arrange(page, {
    width: 1200,
    height: 850,
    anchorLeft: 450,
    anchorTop: 250,
  });
  const before = await geometry(page);
  const spacer = (await popup.locator(".ih-header-spacer").boundingBox())!;
  await page.mouse.move(
    spacer.x + spacer.width / 2,
    spacer.y + spacer.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    spacer.x + spacer.width / 2 + 85,
    spacer.y + spacer.height / 2 - 30,
    { steps: 5 },
  );
  expect(await popup.evaluate((element) => (element as any)._isDragging)).toBe(
    true,
  );
  await expectSnapped(page);
  const during = await geometry(page);
  expect(during.popup.left - before.popup.left).toBeCloseTo(85, 0);
  expect(during.panel.left - before.panel.left).toBeCloseTo(85, 0);
  expect(during.panel.top - before.panel.top).toBeCloseTo(-30, 0);
  // Drag farther left than the combined widget can fit. The sidecar must
  // remain attached on the left and stop at the viewport margin.
  const pointerY = spacer.y + spacer.height / 2 - 30;
  await page.mouse.move(spacer.x + spacer.width / 2 - 300, pointerY, {
    steps: 10,
  });
  expect(await popup.evaluate((element) => (element as any)._isDragging)).toBe(
    true,
  );
  await expectSnapped(page);
  const boundary = await geometry(page);
  expect(boundary.panel.left).toBeCloseTo(margin, 0);
  expect(boundary.popup.left - boundary.panel.left).toBeCloseTo(
    before.popup.left - before.panel.left,
    0,
  );
  // Continuing beyond the boundary must not move either pane.
  await page.mouse.move(spacer.x + spacer.width / 2 - 450, pointerY, {
    steps: 5,
  });
  const held = await geometry(page);
  expect(held.popup.left).toBeCloseTo(boundary.popup.left, 0);
  expect(held.panel.left).toBeCloseTo(boundary.panel.left, 0);
  await page.mouse.up();
  await expectSnapped(page);
  const released = await geometry(page);
  expect(released.popup.left).toBeCloseTo(boundary.popup.left, 0);
  expect(released.panel.left).toBeCloseTo(margin, 0);
  expect(
    await popup.evaluate((element) => !!(element as any)._anchorRect._absolute),
  ).toBe(true);
});

test("opening at the left edge creates room on the left and clamps the combined widget at both edges", async ({
  page,
}) => {
  const { popup } = await arrange(page, {
    width: 1200,
    height: 850,
    anchorLeft: 450,
    anchorTop: 250,
  });
  // Move the closed chat to the left edge before expanding the sidecar.
  // The chat shifts just far enough to create room on the left.
  await popup.locator(".ih-avatar-btn").click();
  await expect(page.locator(panelSelector)).toHaveCount(0);
  const closedSpacer = (await popup.locator(".ih-header-spacer").boundingBox())!;
  const closedX = closedSpacer.x + closedSpacer.width / 2;
  const closedY = closedSpacer.y + closedSpacer.height / 2;
  await page.mouse.move(closedX, closedY);
  await page.mouse.down();
  await page.mouse.move(1, closedY, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => (await popup.boundingBox())!.x)
    .toBeCloseTo(margin, 0);
  await popup.locator(".ih-avatar-btn").click();
  await expect(page.locator(panelSelector)).toBeVisible();
  await expectSnapped(page);
  const start = await geometry(page);
  expect(start.panel.left).toBeCloseTo(margin, 0);
  expect(start.popup.left).toBeCloseTo(
    margin + start.panel.width - Math.round(start.panel.width * 0.05),
    0,
  );
  const spacer = (await popup.locator(".ih-header-spacer").boundingBox())!;
  const x = spacer.x + spacer.width / 2;
  const y = spacer.y + spacer.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(1198, y, { steps: 12 });
  await expectSnapped(page);
  const edge = await geometry(page);
  expect(edge.popup.right).toBeCloseTo(edge.width - margin, 0);
  expect(edge.panel.left - edge.popup.left).toBeCloseTo(
    start.panel.left - start.popup.left,
    0,
  );
  await page.mouse.up();
  await expectSnapped(page);
  expect((await geometry(page)).popup.right).toBeCloseTo(edge.width - margin, 0);

  // A later drag keeps the same relation as the panel reaches the left boundary.
  const moved = (await popup.locator(".ih-header-spacer").boundingBox())!;
  const movedX = moved.x + moved.width / 2;
  const movedY = moved.y + moved.height / 2;
  await page.mouse.move(movedX, movedY);
  await page.mouse.down();
  await page.mouse.move(1, movedY, { steps: 12 });
  await expectSnapped(page);
  expect((await geometry(page)).panel.left).toBeCloseTo(margin, 0);
  await page.mouse.up();
  await expectSnapped(page);
});

test("opening the sidecar near the bottom grows upward without flipping above the trigger", async ({
  page,
}) => {
  const { popup, panel } = await arrange(page, {
    width: 1200,
    height: 850,
    anchorLeft: 450,
    anchorTop: 600,
    openPanel: false,
  });
  await expect(popup).toHaveAttribute("data-pos", "bottom");
  const before = (await popup.boundingBox())!;
  const anchor = (await page.locator("#trigger").boundingBox())!;
  expect(before.y).toBeGreaterThan(anchor.y + anchor.height);
  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toBeVisible();
  await expect
    .poll(async () => (await geometry(page)).popup.bottom)
    .toBeCloseTo(850 - margin, 0);
  const expanded = await geometry(page);
  expect(expanded.popup.height).toBeGreaterThan(before.height);
  expect(expanded.popup.top).toBeCloseTo(850 - margin - expanded.popup.height, 0);
  expect(expanded.popup.left).toBeCloseTo(before.x, 0);
  await expect(popup).toHaveAttribute("data-pos", "bottom");
  await expectSnapped(page);
  // The resize observer must not flip the placement after the first layout.
  await page.evaluate(
    () => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    }),
  );
  expect((await geometry(page)).popup.bottom).toBeCloseTo(850 - margin, 0);
});

test("a long assistant response grows upward at the bottom without teleporting the chat", async ({
  page,
}) => {
  const answer = Array.from(
    { length: 18 },
    (_, i) => `Paragraph ${i + 1}: The hotel offers a welcoming restaurant and accommodations for guests. Please inquire about availability.`,
  ).join("\n\n");
  const { popup } = await arrange(page, {
    width: 1200,
    height: 850,
    anchorLeft: 450,
    anchorTop: 600,
    openPanel: false,
    answer,
  });
  await expect(popup).toHaveAttribute("data-pos", "bottom");
  const before = (await popup.boundingBox())!;
  await popup.locator("textarea").fill("What amenities are available?");
  await popup.locator(".ih-send").click();
  await expect(popup.locator(".ih-msg.assistant").last()).toContainText("Paragraph 18");
  await expect
    .poll(async () => {
      const box = (await popup.boundingBox())!;
      return box.y + box.height;
    })
    .toBeCloseTo(850 - margin, 0);
  const expanded = (await popup.boundingBox())!;
  expect(expanded.height).toBeGreaterThan(before.height);
  expect(expanded.y).toBeCloseTo(850 - margin - expanded.height, 0);
  expect(expanded.x).toBeCloseTo(before.x, 0);
  await expect(popup).toHaveAttribute("data-pos", "bottom");
  await expect(popup.locator(".ih-send")).toBeInViewport();
});

test("sidecar follows host alignment writes, scrolling, resize, and reopen", async ({
  page,
}) => {
  const { popup, panel } = await arrange(page, {
    width: 1200,
    height: 900,
    anchorLeft: 450,
    anchorTop: 250,
  });
  await expectSnapped(page);
  // A taller title/header changes the vertical seam without moving the host.
  await popup.locator(".ih-header").evaluate((element) => {
    element.style.paddingBlock = "14px";
  });
  await expect
    .poll(async () => (await geometry(page)).header.height)
    .toBeGreaterThan(50);
  await expectSnapped(page);
  await popup.locator(".ih-header").evaluate((element) => {
    element.style.paddingBlock = "";
  });
  await expectSnapped(page);
  const first = await geometry(page);
  await page.evaluate(() => window.scrollTo(0, 100));
  await expect
    .poll(async () => (await geometry(page)).popup.top)
    .toBeLessThan(first.popup.top);
  await expectSnapped(page);
  // GoVisit's external alignment adapter directly writes inline left/top.
  await popup.evaluate((element) => {
    element.style.left = "30px";
    element.style.top = "35px";
  });
  await expectSnapped(page);
  expect((await geometry(page)).popup.left).toBeCloseTo(240, 0);
  expect((await geometry(page)).panel.left).toBeCloseTo(margin, 0);
  expect((await geometry(page)).popup.top).toBeCloseTo(35, 0);

  await page.setViewportSize({ width: 390, height: 600 });
  await expect(panel).toHaveAttribute("data-placement", "overlay");
  await expect
    .poll(async () => {
      const { popup, panel, header, input, width, height } =
        await geometry(page);
      return Math.max(
        Math.abs(panel.left - popup.left),
        Math.abs(panel.right - popup.right),
        Math.abs(panel.top - header.bottom),
        panel.bottom - input.top,
        -panel.left,
        panel.right - width,
        panel.bottom - height,
      );
    })
    .toBeLessThanOrEqual(1.5);

  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toHaveCount(0);
  await expect
    .poll(async () => (await popup.boundingBox())!.height)
    .toBeCloseTo(600, 0);
  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toBeVisible();
  await expect
    .poll(async () => {
      const { popup, panel, header, input } = await geometry(page);
      return Math.max(
        Math.abs(panel.left - popup.left),
        Math.abs(panel.top - header.bottom),
        panel.bottom - input.top,
      );
    })
    .toBeLessThanOrEqual(1.5);
});

test("phone viewport fills the screen before and after sidecar toggles, and returns to a desktop popup", async ({ page }) => {
  const { popup, panel } = await arrange(page, { width: 390, height: 844, openPanel: false });
  const expectFullscreen = async (width: number, height: number) => {
    await expect.poll(async () => {
      const { x, y, width: w, height: h } = (await popup.boundingBox())!;
      return Math.max(Math.abs(x), Math.abs(y), Math.abs(w - width), Math.abs(h - height));
    }).toBeLessThanOrEqual(1);
  };
  await expectFullscreen(390, 844);
  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toHaveAttribute("data-placement", "overlay");
  await expectFullscreen(390, 844);
  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toHaveCount(0);
  await expectFullscreen(390, 844);
  await popup.evaluate((element) => { element.style.left = "24px"; element.style.top = "30px"; });
  await expectFullscreen(390, 844);
  await page.setViewportSize({ width: 1000, height: 844 });
  await expect.poll(async () => (await popup.boundingBox())!.width).toBeLessThan(600);
  await expect.poll(async () => (await popup.boundingBox())!.height).toBeLessThan(844);
  await popup.locator(".ih-avatar-btn").click();
  await expectSnapped(page);
});

test.describe("mobile sidecar dismissal", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("tapping exposed message body closes only the overlay sidecar", async ({ page }) => {
    const { popup, panel } = await arrange(page, { width: 390, height: 844 });
    await expect(panel).toHaveAttribute("data-placement", "overlay");
    await popup.locator("textarea").fill("My unfinished question");
    await panel.locator(".desc").tap();
    await expect(panel).toBeVisible();
    const { panel: card, input } = await geometry(page);
    expect(input.top - card.bottom).toBeGreaterThan(20);
    await page.touchscreen.tap(card.left + card.width / 2, (card.bottom + input.top) / 2);
    await expect(panel).toHaveCount(0);
    await expect(popup).toBeVisible();
    await expect(popup.locator("textarea")).toHaveValue("My unfinished question");
    await expect(popup.locator(".ih-avatar-btn")).toHaveAttribute("aria-expanded", "false");
    await popup.locator(".ih-avatar-btn").tap();
    await expect(panel).toBeVisible();
  });
});

test("clicking the desktop message body leaves the attached sidecar open", async ({ page }) => {
  const { popup, panel } = await arrange(page, { width: 1200, height: 850 });
  await expect(panel).toHaveAttribute("data-placement", "left");
  await popup.locator(".ih-body").click();
  await expect(panel).toBeVisible();
  await expect(popup).toBeVisible();
});

test.describe("landscape mobile fullscreen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
  test("short coarse-pointer screens use fullscreen", async ({ page }) => {
    const { popup, panel } = await arrange(page, { width: 844, height: 390 });
    await expect(panel).toHaveAttribute("data-placement", "overlay");
    await expect.poll(async () => {
      const box = await popup.boundingBox();
      const visual = await page.evaluate(() => ({ width: visualViewport!.width, height: visualViewport!.height, left: visualViewport!.offsetLeft, top: visualViewport!.offsetTop }));
      return Math.max(Math.abs(box!.x - visual.left), Math.abs(box!.y - visual.top), Math.abs(box!.width - visual.width), Math.abs(box!.height - visual.height));
    }).toBeLessThanOrEqual(1);
  });
});

test("short mobile viewport keeps the compact card scrollable and the composer accessible", async ({
  page,
}) => {
  const { popup, panel } = await arrange(page, {
    width: 320,
    height: 300,
    anchorLeft: 24,
    anchorTop: 20,
    organization: "Demo Hotel",
  });
  const box = await geometry(page);
  expect(Math.abs(box.panel.left - box.popup.left)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(box.panel.right - box.popup.right)).toBeLessThanOrEqual(1.5);
  expect(Math.abs(box.panel.top - box.header.bottom)).toBeLessThanOrEqual(1.5);
  expect(box.panel.bottom).toBeLessThanOrEqual(box.input.top + 1.5);
  expect(box.panel.bottom).toBeLessThanOrEqual(box.height + 1.5);
  expect(
    await panel.evaluate(
      (element) => element.scrollHeight > element.clientHeight,
    ),
  ).toBe(true);
  await expect(popup.locator(".ih-send")).toBeInViewport();
  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toHaveCount(0);
});

test("mobile keyboard uses the shifted visual viewport and restores the previous popup position", async ({
  page,
}) => {
  const { popup, panel } = await arrange(page, { width: 390, height: 844 });
  await expect(panel).toHaveAttribute("data-placement", "overlay");
  const initial = await geometry(page);
  await popup.locator("textarea").focus();
  // Mobile Chromium shrinks the visual viewport independently of the layout
  // viewport and may pan its origin while revealing the focused composer.
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      height: { configurable: true, value: 500 },
      offsetTop: { configurable: true, value: 40 },
    });
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
  });
  await expect
    .poll(async () => (await geometry(page)).popup.bottom)
    .toBeCloseTo(540, 0);
  const keyboard = await geometry(page);
  expect(keyboard.popup.top).toBeCloseTo(40, 0);
  expect(keyboard.popup.height).toBeCloseTo(500, 0);
  expect(keyboard.panel.top).toBeCloseTo(keyboard.header.bottom, 0);
  expect(keyboard.panel.bottom).toBeLessThanOrEqual(keyboard.input.top + 1);
  await expect(popup.locator(".ih-send")).toBeInViewport();

  // The browser can emit several intermediate measurements while the keyboard
  // closes. Keep restoring the original position until the viewport is full.
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      height: { configurable: true, value: 800 },
      offsetTop: { configurable: true, value: 10 },
    });
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect
    .poll(async () => (await geometry(page)).popup.bottom)
    .toBeCloseTo(810, 0);

  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, "height");
    Reflect.deleteProperty(viewport, "offsetTop");
    viewport.dispatchEvent(new Event("resize"));
    viewport.dispatchEvent(new Event("scroll"));
  });
  await expect
    .poll(async () => (await geometry(page)).popup.top)
    .toBeCloseTo(initial.popup.top, 0);
  await expect
    .poll(async () => (await geometry(page)).popup.bottom)
    .toBeCloseTo(initial.popup.bottom, 0);
});

test("fullscreen keeps the composer flush with the keyboard even when the fixed overlay moves", async ({ page }) => {
  const { popup } = await arrange(page, { width: 390, height: 844, openPanel: false });
  const composer = popup.locator("textarea");
  await expect(composer).toHaveCSS("font-size", "16px");
  await composer.focus();
  await page.evaluate(() => {
    const frame = document.querySelector<HTMLElement>('[data-ih-overlay="1"]')!;
    // Browser keyboard panning can move the containing fixed overlay.
    frame.style.setProperty("top", "-28px", "important");
    Object.defineProperties(window.visualViewport!, {
      height: { configurable: true, value: 420 },
      offsetTop: { configurable: true, value: 60 },
    });
    window.visualViewport!.dispatchEvent(new Event("scrollend"));
  });
  await expect.poll(async () => {
    const box = (await popup.boundingBox())!;
    const input = (await popup.locator(".ih-input-area").boundingBox())!;
    return Math.max(Math.abs(box.y - 60), Math.abs(box.y + box.height - 480),
      Math.abs(input.y + input.height - 480));
  }).toBeLessThanOrEqual(1);
});

test("fullscreen remeasures the keyboard boundary after a late viewport pan", async ({ page }) => {
  const { popup } = await arrange(page, { width: 390, height: 844, openPanel: false });
  await popup.locator("textarea").focus();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperties(viewport, {
      height: { configurable: true, value: 500 },
      offsetTop: { configurable: true, value: 0 },
    });
    viewport.dispatchEvent(new Event("resize"));
    // Safari can update offsetTop after the event, without firing another.
    setTimeout(() => {
      Object.defineProperty(viewport, "offsetTop", { configurable: true, value: 40 });
    }, 80);
  });
  const inputBottom = async () => {
    const input = (await popup.locator(".ih-input-area").boundingBox())!;
    return input.y + input.height;
  };
  await expect.poll(inputBottom, {timeout: 1500}).toBeCloseTo(540, 0);
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { configurable: true, value: 450 });
    viewport.dispatchEvent(new Event("resize"));
    setTimeout(() => {
      Object.defineProperty(viewport, "height", { configurable: true, value: 500 });
    }, 80);
  });
  await expect.poll(inputBottom, {timeout: 1500}).toBeCloseTo(540, 0);
  await popup.locator("textarea").blur();
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    setTimeout(() => {
      Reflect.deleteProperty(viewport, "height");
      Reflect.deleteProperty(viewport, "offsetTop");
    }, 80);
  });
  await expect.poll(inputBottom, {timeout: 1500}).toBeCloseTo(844, 0);
});

test("mobile layout-resizing keyboards dock the composer and restore it on dismissal", async ({
  page,
}) => {
  const { popup } = await arrange(page, {
    width: 390,
    height: 844,
    openPanel: false,
  });
  const initial = (await popup.boundingBox())!;
  await popup.locator("textarea").focus();
  await page.setViewportSize({ width: 390, height: 480 });
  await expect
    .poll(async () => {
      const box = (await popup.boundingBox())!;
      return box.y + box.height;
    })
    .toBeCloseTo(480, 0);
  await expect(popup.locator(".ih-send")).toBeInViewport();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect
    .poll(async () => {
      const box = (await popup.boundingBox())!;
      return box.y + box.height;
    })
    .toBeCloseTo(800, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => (await popup.boundingBox())!.y)
    .toBeCloseTo(initial.y, 0);
});

test("fullscreen chat temporarily requests layout resizing and restores the host viewport", async ({ page }) => {
  await arrange(page, { width: 390, height: 844, openPanel: false });
  const meta = page.locator('meta[name="viewport"]');
  await expect(meta).toHaveAttribute("content", "width=device-width, initial-scale=1, interactive-widget=resizes-content");
  const popup = page.locator(popupSelector);
  const surface = await popup.locator(".ih-input-area").evaluate(element => getComputedStyle(element).backgroundColor);
  expect(await popup.evaluate(element => getComputedStyle(element).boxShadow)).toContain(surface);
  await page.setViewportSize({ width: 800, height: 844 });
  await expect(meta).toHaveAttribute("content", "width=device-width,initial-scale=1");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(meta).toHaveAttribute("content", /interactive-widget=resizes-content/);
  await page.locator(popupSelector + " .ih-close").click();
  await expect(meta).toHaveAttribute("content", "width=device-width,initial-scale=1");
});

test("the information panel uses the inherited card phone and email", async ({ page }) => {
  const { panel } = await arrange(page, {contactDetails: [
    {phone_number: "+442079460958", owner_type: "organizational_unit"},
    {email_address: "reservations@hotel.example", owner_type: "assistant"},
    {phone_number: "not-a-phone"},
  ]});
  await expect(panel.locator('a[href="tel:+442079460958"]')).toHaveText("+442079460958");
  await expect(panel.locator('a[href="mailto:reservations@hotel.example"]')).toHaveText("reservations@hotel.example");
  await expect(panel.locator(".agent-contact-links a")).toHaveCount(2);
});
