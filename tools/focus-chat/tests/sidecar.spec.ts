import { expect, test, type Page } from "@playwright/test";

const origin = "http://localhost:42003";
const script =
  process.env.FOCUS_CHAT_TEST_ASSET || "dist/v0.3.0/focus-chat.min.js";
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
  } = {},
) {
  const {
    width = 842,
    height = 578,
    anchorLeft = 139,
    anchorTop = 98,
    organization,
  } = options;
  await page.setViewportSize({ width, height });
  await page.route(origin + "/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/") {
      return route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html><body style="height:1800px"><button id="trigger" style="position:absolute;left:${anchorLeft}px;top:${anchorTop}px;width:22px;height:18px;padding:0">?</button><focus-chat id="agent" agent_card_url="/agent-card.json" config='{"sourceTriggerSelector":"#trigger","title":"Preview Concierge"}'></focus-chat></body></html>`,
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
    return route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/");
  await page.addScriptTag({ path: script });
  expect(
    await page.evaluate(() => (window as any).InhotelFocusChat?.version),
  ).toBe("0.3.0");
  await page.locator("#trigger").click();
  const popup = page.locator(popupSelector);
  await expect(popup).toBeVisible();
  const closedHeight = (await popup.boundingBox())!.height;
  await popup.locator(".ih-avatar-btn").click();
  const panel = page.locator(panelSelector);
  await expect(panel).toBeVisible();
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

async function expectSnapped(page: Page, side?: "left" | "right") {
  await expect
    .poll(
      async () => {
        const { popup, panel, header, input, width, height } =
          await geometry(page);
        const overlap = Math.round(panel.width * 0.05);
        const left = Math.abs(panel.right - (popup.left + overlap));
        const right = Math.abs(panel.left - (popup.right - overlap));
        return Math.max(
          side === "left"
            ? left
            : side === "right"
              ? right
              : Math.min(left, right),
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
  // At x=210 neither side fits without a small translation. Keep the two
  // panes snapped with the smallest adjustment to the externally chosen x.
  await popup.evaluate((element) => {
    element.style.left = "210px";
  });
  await expectSnapped(page, "right");
  expect((await geometry(page)).popup.left).toBeCloseTo(182, 0);
});

test("sidecar tracks pointer movement before pointer release", async ({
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
  await expectSnapped(page, "left");
  const during = await geometry(page);
  expect(during.popup.left - before.popup.left).toBeCloseTo(85, 0);
  expect(during.panel.left - before.panel.left).toBeCloseTo(85, 0);
  expect(during.panel.top - before.panel.top).toBeCloseTo(-30, 0);
  // Cross to the opposite side while still holding the drag pointer.
  await page.mouse.move(
    spacer.x + spacer.width / 2 - 300,
    spacer.y + spacer.height / 2 - 30,
    { steps: 10 },
  );
  expect(await popup.evaluate((element) => (element as any)._isDragging)).toBe(
    true,
  );
  await expectSnapped(page, "right");
  await page.mouse.up();
  await expectSnapped(page, "right");
  expect(
    await popup.evaluate((element) => !!(element as any)._anchorRect._absolute),
  ).toBe(true);
});

test("sidecar follows host alignment writes, scrolling, resize, and reopen", async ({
  page,
}) => {
  const { popup, panel, closedHeight } = await arrange(page, {
    width: 1200,
    height: 900,
    anchorLeft: 450,
    anchorTop: 250,
  });
  await expectSnapped(page, "left");
  // A taller title/header changes the vertical seam without moving the host.
  await popup.locator(".ih-header").evaluate((element) => {
    element.style.paddingBlock = "14px";
  });
  await expect
    .poll(async () => (await geometry(page)).header.height)
    .toBeGreaterThan(50);
  await expectSnapped(page, "left");
  await popup.locator(".ih-header").evaluate((element) => {
    element.style.paddingBlock = "";
  });
  await expectSnapped(page, "left");
  const first = await geometry(page);
  await page.evaluate(() => window.scrollTo(0, 100));
  await expect
    .poll(async () => (await geometry(page)).popup.top)
    .toBeLessThan(first.popup.top);
  await expectSnapped(page, "left");
  // GoVisit's external alignment adapter directly writes inline left/top.
  await popup.evaluate((element) => {
    element.style.left = "30px";
    element.style.top = "35px";
  });
  await expectSnapped(page, "right");
  expect((await geometry(page)).popup.left).toBeCloseTo(30, 0);
  expect((await geometry(page)).popup.top).toBeCloseTo(35, 0);

  await page.setViewportSize({ width: 390, height: 600 });
  await expect
    .poll(async () => {
      const { popup, panel, header, input, width, height } =
        await geometry(page);
      return Math.max(
        Math.abs(panel.left - popup.left),
        Math.abs(panel.right - popup.right),
        Math.abs(panel.top - header.bottom),
        panel.bottom - input.top,
        margin - panel.left,
        panel.right - (width - margin),
        panel.bottom - (height - margin),
      );
    })
    .toBeLessThanOrEqual(1.5);

  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toHaveCount(0);
  await expect
    .poll(async () => (await popup.boundingBox())!.height)
    .toBeLessThanOrEqual(closedHeight + 10);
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
  expect(box.panel.bottom).toBeLessThanOrEqual(box.height - margin + 1.5);
  expect(
    await panel.evaluate(
      (element) => element.scrollHeight > element.clientHeight,
    ),
  ).toBe(true);
  await expect(popup.locator(".ih-send")).toBeInViewport();
  await popup.locator(".ih-avatar-btn").click();
  await expect(panel).toHaveCount(0);
});
