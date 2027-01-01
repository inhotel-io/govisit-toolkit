import { addFocusChatScript } from "./asset";
import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";

const fixture = path.join("tests", "fixtures");
const origin = "http://localhost:42001";
const ids = { spa: "spa-fixture", restaurant: "restaurant-fixture" };
const card = (agent: keyof typeof ids) => ({
  name: agent === "spa" ? "Spa Assistant" : "Restaurant Assistant",
  url: origin + "/rpc/" + agent,
  provider: { organization: "Test Hotel", url: origin },
  capabilities: {
    streaming: agent === "spa",
    extensions: [
      {
        uri: "https://www.inhotel.io/agents/extensions/inhotel-metadata",
        params: { assistant_interaction_profile_id: ids[agent] },
      },
    ],
  },
});
async function arrange(page: Page, script: string) {
  const requests: any[] = [];
  await page.route(origin + "/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: await fs.readFile(path.join(fixture, "contextual.html"), "utf8"),
      });
    if (pathname.startsWith("/card/"))
      return route.fulfill({
        json: card(pathname.includes("spa") ? "spa" : "restaurant"),
      });
    if (pathname.startsWith("/rpc/")) {
      requests.push({
        ...route.request().postDataJSON(),
        accept: route.request().headers()["accept"],
      });
      if (pathname.endsWith("spa"))
        return route.fulfill({
          contentType: "text/event-stream",
          body: [
            {
              result: {
                kind: "task",
                contextId: "spa-context",
                status: { state: "submitted" },
              },
            },
            {
              result: {
                kind: "status-update",
                status: {
                  state: "working",
                  message: {
                    parts: [{ kind: "text", text: "Running the flow..." }],
                  },
                },
              },
            },
            ...(script.includes("dist/")
              ? [
                  {
                    result: {
                      kind: "artifact-update",
                      artifact: {
                        artifactId: "context",
                        name: "flow_context",
                        parts: [{ kind: "text", text: "internal context" }],
                      },
                    },
                  },
                  {
                    result: {
                      kind: "status-update",
                      status: {
                        state: "working",
                        message: {
                          role: "user",
                          parts: [{ kind: "text", text: "echoed guest input" }],
                        },
                      },
                    },
                  },
                ]
              : []),
            {
              result: {
                kind: "artifact-update",
                artifact: {
                  artifactId: "answer",
                  name: "result",
                  parts: [{ kind: "text", text: "**Spa answer**" }],
                },
              },
            },
            ...(script.includes("dist/")
              ? [
                  {
                    result: {
                      kind: "artifact-update",
                      artifact: {
                        artifactId: "debug",
                        name: "debug",
                        parts: [
                          { kind: "text", text: "internal debug context" },
                        ],
                      },
                    },
                  },
                ]
              : []),
            {
              result: {
                kind: "status-update",
                final: true,
                status: { state: "completed" },
              },
            },
          ]
            .map((value) => "data: " + JSON.stringify(value) + "\n\n")
            .join(""),
        });
      return route.fulfill({
        json: {
          result: {
            contextId: "dinner-context",
            response: { text: "Dinner answer" },
          },
        },
      });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/");
  await addFocusChatScript(page, script);
  return requests;
}

for (const [suite, script] of [
  ["legacy v0.2.0", path.join(fixture, "legacy-v0.2.0.js")],
  ["legacy latest", path.join(fixture, "legacy-latest.js")],
  ["candidate", "dist/v0.3.4/focus-chat.js"],
]) {
  test(
    suite + " contextual triggers and controlled transport",
    async ({ page }) => {
      const requests = await arrange(page, script);
      await expect(page.locator("#spa-chat .tip-btn")).toHaveCount(1);
      await page.locator("#spa-trigger").click();
      const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
      await expect(popup).toHaveCount(1);
      await expect(popup.locator(".ih-header")).toHaveCSS(
        "background-color",
        "rgb(36, 75, 103)",
      );
      await expect(popup.locator("textarea")).toHaveCSS(
        "color",
        "rgb(52, 35, 78)",
      );
      await expect(popup.locator(".greeting")).toHaveText("Welcome to the spa");
      await popup.locator("textarea").fill("What treatments?");
      await popup.locator(".ih-send").click();
      await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
        "Spa answer",
      );
      await expect(
        popup.locator(".ih-msg.assistant:not(.greeting)"),
      ).toHaveCount(1);
      expect(requests[0].accept).toContain("text/event-stream");
      expect(requests[0].params.metadata).toMatchObject({
        flowProfile: "focus-chat",
        sourceChannel: "web.page",
        sourceTrigger: "Ask about the spa",
      });
      expect(requests[0].params.message.parts[0]).toMatchObject({
        kind: "data",
        metadata: { trust: "untrusted", schema: "web.source_context.v1" },
        data: {
          selector: "#spa",
          text: expect.stringContaining("three treatment rooms"),
        },
      });
      expect(requests[0].params.message.parts[0].data.text).not.toContain(
        "open for dinner",
      );
      await popup.locator(".ih-close").click();
      await page.locator("#restaurant-trigger").click();
      await expect(popup.locator(".ih-title")).toHaveText("Dinner agent");
      await popup.locator("textarea").fill("When?");
      await popup.locator("textarea").press("Enter");
      await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
        "Dinner answer",
      );
      expect(requests[1].params.metadata.sourceChannel).toBe("web.page.test");
      expect(requests[1].accept).toContain("application/json");
      expect(requests[1].params.message.parts[0].data.text).toContain(
        "open for dinner",
      );
      await popup.locator(".ih-close").click();
      await page.locator("#spa-trigger").click();
      await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
        "Spa answer",
      );
      await popup.locator("textarea").fill("Next question");
      await popup.locator(".ih-send").click();
      await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
        "Spa answer",
      );
      await expect.poll(() => requests.length).toBe(3);
      expect(requests[2].params.message.contextId).toBe("spa-context");
      await popup.locator(".ih-clear-history").click();
      await expect(popup.locator(".ih-msg.user")).toHaveCount(0);
      expect(
        await page.evaluate(() =>
          sessionStorage.getItem("inhotel_contextId_spa-fixture_spa"),
        ),
      ).toBeNull();
    },
  );
}

test("legacy v0.1.0 custom tag and candidate legacy alias", async ({
  page,
}) => {
  for (const script of [
    path.join(fixture, "legacy-v0.1.0.js"),
    "dist/v0.3.4/focus-chat.js",
  ]) {
    await arrange(page, script);
    await page.route(origin + "/legacy*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: '<div id="legacy"><h2>Legacy room</h2><inhotel-agent id="old" card_url="/card/restaurant.json" config=\'{"title":"Old agent"}\'></inhotel-agent></div>',
      }),
    );
    await page.goto(origin + "/legacy");
    await addFocusChatScript(page, script);
    await expect(page.locator("#old .tip-btn").first()).toHaveCount(1);
    await page.locator("#old").evaluate((el) => (el as HTMLElement).click());
    const popup = page.locator(".ih-popup");
    await expect(popup.locator(".ih-title")).toHaveText("Old agent");
    await popup.locator("textarea").fill("Legacy question");
    await popup.locator(".ih-send").click();
    await expect(popup.locator(".ih-msg.assistant").last()).toContainText(
      "Dinner answer",
    );
    await popup.locator(".ih-close").click();
    await page.unroute(origin + "/legacy*");
  }
});

test("candidate Flexible multiple agents, URL launcher, dynamic hosts and explicit fallback", async ({
  page,
}) => {
  const requests = await arrange(page, "dist/v0.3.4/focus-chat.min.js");
  await page.evaluate(() => {
    (window as any).InhotelFocusChat.defaults = {
      agentCardUrl: "/card/restaurant.json",
      title: "Global title",
      sourceContext: "body",
    };
    document.body.innerHTML =
      '<article id="flexspa" style="--link-color:#7a3421"><h2>Flexible spa</h2><a href="/spa" data-focus-chat-trigger data-focus-chat-agent-card-url="/card/spa.json" data-focus-chat-config=\'{"title":"Spa Flexible","headerBackgroundColor":"var(--link-color)"}\' data-focus-chat-source-context="h2">Private spa</a></article><article id="flexrestaurant"><h2>Flexible restaurant</h2><a id="query-trigger" href="/reserve?launch=focus-chat">Reserve</a></article><a id="unrelated" href="/unrelated">Unrelated</a>';
  });
  // Loading the script again must not attach duplicate delegates or popups.
  await addFocusChatScript(page, "dist/v0.3.4/focus-chat.js");
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  await page.getByText("Private spa").click();
  await expect(popup).toHaveCount(1);
  await expect(popup.locator(".ih-title")).toHaveText("Spa Flexible");
  await expect(popup.locator(".ih-header")).toHaveCSS(
    "background-color",
    "rgb(122, 52, 33)",
  );
  await popup.locator(".ih-avatar-btn").click();
  await expect(page.locator(".agent-panel .display-overlay")).toHaveText(
    "Spa Assistant",
  );
  await popup.locator(".ih-avatar-btn").click();
  await expect(page.locator(".agent-panel")).toHaveCount(0);
  await expect(
    page.locator("focus-chat[data-focus-chat-generated]"),
  ).toHaveCount(1);
  await popup.locator("textarea").fill("Question");
  await popup.locator(".ih-send").click();
  await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
    "Spa answer",
  );
  expect(requests[0].params.message.parts[0].data.text).toContain(
    "Flexible spa",
  );
  await page.locator("#query-trigger").click();
  await expect(popup.locator(".ih-title")).toHaveText("Global title");
  await expect(popup.locator(".ih-msg.user")).toHaveCount(0);
  expect(
    await popup.evaluate(
      (el) =>
        !!(el as any)._hostEl &&
        !!(el as any)._anchorRect &&
        (el as any)._isDragging === false,
    ),
  ).toBe(true);
  await popup.locator(".ih-close").click();
  const prevented = await page.locator("#query-trigger").evaluate((el) => {
    let prevented = false;
    document.addEventListener(
      "click",
      (event) => {
        prevented = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    el.dispatchEvent(
      new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        ctrlKey: true,
      }),
    );
    return prevented;
  });
  expect(prevented).toBe(false);
  await expect(popup).toHaveCount(0);
  const unrelated = await page.locator("#unrelated").evaluate((el) => {
    let prevented = false;
    document.addEventListener(
      "click",
      (event) => {
        prevented = event.defaultPrevented;
        event.preventDefault();
      },
      { once: true },
    );
    el.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    return prevented;
  });
  expect(unrelated).toBe(false);
  await page.locator("#flexspa").evaluate((el) => el.remove());
  await expect(
    page.locator("focus-chat[data-focus-chat-generated]"),
  ).toHaveCount(1);
});

for (const [label, script] of [
  ["legacy v0.2.0", path.join(fixture, "legacy-v0.2.0.js")],
  ["candidate", "dist/v0.3.4/focus-chat.js"],
]) {
  test(
    label + " historical single-agent head-only fallback",
    async ({ page }) => {
      const requests = await arrange(page, script);
      await page.evaluate(() => {
        document.body.innerHTML =
          '<main><h1>Head-only hotel</h1><p>Hotel has a rooftop bar.</p><a href="https://www.inhotel.io/products/focus-chat" target="_blank">Ask the tour guide</a></main>';
      });
      // Exactly the published injected script, with only its placeholder agent
      // card changed to the loopback fixture.
      const snippet = (
        await fs.readFile(path.join(fixture, "head-fallback.js"), "utf8")
      ).replace(
        "https://xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.agents.inhotel.io/.well-known/agent-card.json",
        origin + "/card/spa.json",
      );
      await page.addScriptTag({ content: snippet });
      await page.getByText("Ask the tour guide").click();
      const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
      await expect(popup.locator(".greeting")).toHaveText(
        "👋 Hi! I’m your tour guide. How can I help you today?",
      );
      await popup.locator("textarea").fill("Tell me more");
      await popup.locator(".ih-send").click();
      await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
        "Spa answer",
      );
      expect(requests[0].params.message.parts[0].data.context_rule.target).toBe(
        "body",
      );
      expect(requests[0].params.message.parts[0].data.text).toContain(
        "Hotel has a rooftop bar",
      );
    },
  );
}

test("candidate programmatic opens, per-context sessions, viewport and cleanup", async ({
  page,
}) => {
  await arrange(page, "dist/v0.3.4/focus-chat.js");
  await page.evaluate(() => {
    document.body.innerHTML =
      '<div style="height:200px"></div><section><div><h2 class="scope">First room</h2><button id="one">First</button></div><div><h2 class="scope">Second room</h2><button id="two">Second</button></div><focus-chat id="dynamic" agentCardUrl="/card/spa.json" config=\'{"sourceTriggerSelector":"#one,#two","sourceContext":".scope"}\'></focus-chat></section><div style="height:2000px"></div>';
  });
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  await page.locator("#dynamic").evaluate((el) => (el as any).openChat());
  await expect(popup).toHaveCount(1);
  await page
    .locator("#dynamic")
    .evaluate((el) => (el as any).sendMessage("First question"));
  await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
    "Spa answer",
  );
  await popup.locator(".ih-close").click();
  await page.locator("#two").click();
  await expect(popup).toHaveCount(1);
  await expect(popup.locator(".ih-title")).toHaveText("Ask Spa Assistant");
  await expect(popup.locator(".ih-msg.user")).toHaveCount(0);
  const topBefore = (await popup.boundingBox())!.y;
  await page.evaluate(() => scrollBy(0, 100));
  await expect
    .poll(async () => (await popup.boundingBox())!.y)
    .toBeLessThan(topBefore);
  const header = (await popup.locator(".ih-header").boundingBox())!;
  await page.mouse.move(
    header.x + header.width / 2,
    header.y + header.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    header.x + header.width / 2 + 45,
    header.y + header.height / 2 + 65,
    { steps: 4 },
  );
  await page.mouse.up();
  expect(await popup.evaluate((el) => (el as any)._anchorRect._absolute)).toBe(
    true,
  );
  await page.setViewportSize({ width: 360, height: 580 });
  await expect
    .poll(
      async () =>
        (await popup.boundingBox())!.x + (await popup.boundingBox())!.width,
    )
    .toBeLessThanOrEqual(360);
  await page.locator("#dynamic").evaluate((el) => el.remove());
  await expect(popup).toHaveCount(0);
});

test("candidate dynamic placeholder and mixed-version integration", async ({
  page,
}) => {
  await arrange(page, "dist/v0.3.4/focus-chat.min.js");
  await page.addScriptTag({ path: path.join(fixture, "legacy-v0.2.0.js") });
  await page.addScriptTag({ path: path.join(fixture, "legacy-v0.1.0.js") });
  await page.evaluate(() => {
    document.body.innerHTML = Array.from(
      { length: 10 },
      (_, i) =>
        '<article id="property-' +
        i +
        '"><h2>Property ' +
        i +
        '</h2><button id="property-trigger-' +
        i +
        '">Ask</button><div data-focus-chat="/card/restaurant.json"> </div></article>',
    ).join("");
    for (const [index, placeholder] of Array.from(
      document.querySelectorAll("[data-focus-chat]"),
    ).entries()) {
      const host = document.createElement("focus-chat");
      host.setAttribute(
        "agentCardUrl",
        placeholder.getAttribute("data-focus-chat")!,
      );
      host.setAttribute(
        "config",
        JSON.stringify({
          sourceTriggerSelector: "#property-trigger-" + index,
          title: "Property " + index,
        }),
      );
      placeholder.replaceWith(host);
    }
    for (let i = 0; i < 3; i++) {
      const section = document.createElement("section");
      section.id = "amenity-" + i;
      section.innerHTML =
        '<button id="amenity-trigger-' + i + '">Amenity ' + i + "</button>";
      const host = document.createElement("focus-chat");
      host.setAttribute("agent_card_url", "/card/spa.json");
      host.setAttribute(
        "config",
        JSON.stringify({
          source_trigger_selector: "#amenity-trigger-" + i,
          title: "Amenity agent " + i,
        }),
      );
      section.append(host);
      document.body.append(section);
    }
  });
  await expect(page.locator("focus-chat")).toHaveCount(13);
  await page.locator("#property-trigger-4").click();
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  await expect(popup.locator(".ih-title")).toHaveText("Property 4");
  await page.locator("#amenity-trigger-2").click();
  await expect(popup.locator(".ih-title")).toHaveText("Amenity agent 2");
  await expect(popup).toHaveCount(1);
  await popup.locator(".ih-close").click();
  await expect(popup).toHaveCount(0);
});

test("candidate card/config precedence, malformed card and bounded source context", async ({
  page,
}) => {
  const requests = await arrange(page, "dist/v0.3.4/focus-chat.js");
  await page.evaluate(() => {
    (window as any).InhotelSettings = {
      getFlat: () => ({
        title: "Prefetched",
        header_background_color: "#116600",
        inputColor: "#991122",
      }),
    };
    document.body.innerHTML =
      '<article id="long"><h2>Long context</h2><script>window.secret = "do-not-send"</script><textarea>private input</textarea><p id="content"></p><button id="explicit">Ask</button><focus-chat id="bounded" agent-card-url=" /card/spa.json " config=\'{"source_context":"h2","source_trigger_selector":"#explicit","title":"Explicit","chat_header_background_color":"#173681","chat_input_background_color":"#eeeeee","input_color":"#010203"}\'></focus-chat></article><button id="bad">Bad</button><focus-chat id="broken" agent-card-url="javascript:alert(1)" config=\'{"sourceTriggerSelector":"#bad"}\'></focus-chat>';
    document.querySelector("#content")!.textContent = "x".repeat(12000);
  });
  await page.locator("#explicit").click();
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  await expect(popup.locator(".ih-title")).toHaveText("Explicit");
  await expect(popup.locator(".ih-header")).toHaveCSS(
    "background-color",
    "rgb(23, 54, 129)",
  );
  await expect(popup.locator("textarea")).toHaveCSS("color", "rgb(1, 2, 3)");
  await expect(popup.locator("textarea")).toHaveCSS(
    "background-color",
    "rgb(238, 238, 238)",
  );
  await popup.locator("textarea").fill("Question");
  await popup.locator(".ih-send").click();
  await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
    "Spa answer",
  );
  const context = requests[0].params.message.parts[0].data.text;
  expect(context.length).toBeLessThanOrEqual(10000);
  expect(context).not.toContain("do-not-send");
  expect(context).not.toContain("private input");
  await page.locator("#bad").click();
  await expect(popup.getByRole("alert")).toHaveText(
    "Provide a valid agent card URL.",
  );
  await expect(popup.locator(".ih-send")).toBeDisabled();
});

test("candidate restores anonymous single-embed legacy storage and handles recoverable RPC failure", async ({
  page,
}) => {
  const requests = await arrange(page, "dist/v0.3.4/focus-chat.js");
  await page.evaluate(() => {
    document.body.innerHTML =
      '<article><h2>Anonymous legacy</h2><button id="single">Ask</button><focus-chat agent-card-url="/card/restaurant.json" config=\'{"sourceTriggerSelector":"#single","sourceContext":"h2"}\'></focus-chat></article>';
    sessionStorage.setItem(
      "inhotel_history_restaurant-fixture_default",
      JSON.stringify([
        {
          role: "assistant",
          content: "Previously saved answer",
          timestamp: "2026-12-01T00:00:00Z",
        },
      ]),
    );
    sessionStorage.setItem(
      "inhotel_contextId_restaurant-fixture_default",
      "legacy-context-id",
    );
  });
  let failed = false;
  await page.route(origin + "/rpc/restaurant", async (route) => {
    if (!failed) {
      failed = true;
      await route.fulfill({ status: 503, json: { error: "Temporary outage" } });
    } else {
      await route.fallback();
    }
  });
  await page.locator("#single").click();
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
    "Previously saved answer",
  );
  await popup.locator("textarea").fill("Try once");
  await popup.locator(".ih-send").click();
  await expect(popup.getByRole("alert")).toHaveText(
    "Unable to get a response. Please try again.",
  );
  await popup.locator("textarea").fill("Try again");
  await popup.locator(".ih-send").click();
  await expect(popup.locator(".ih-msg.assistant").last()).toHaveText(
    "Dinner answer",
  );
  expect(requests[0].params.message.contextId).toBe("legacy-context-id");
  await popup.locator(".ih-clear-history").click();
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("inhotel_history_restaurant-fixture_default"),
    ),
  ).toBeNull();
  expect(
    await page.evaluate(() =>
      sessionStorage.getItem("inhotel_contextId_restaurant-fixture_default"),
    ),
  ).toBeNull();
});

test("candidate shared Send button and native Markdown rendering", async ({
  page,
}) => {
  await arrange(page, "dist/v0.3.4/focus-chat.js");
  const answer = [
    "**Guest details** 👋 [Amenities](https://example.com/amenities)",
    "- [x] Breakfast available",
    "",
    "| Facility | Open |",
    "| --- | --- |",
    "| Pool | Yes |",
    "",
    "```json",
    '{"available": true}',
    "```",
    "",
    '<img src=x onerror="window.focusUnsafe = true">',
  ].join("\n");
  await page.route(origin + "/rpc/restaurant", (route) =>
    route.fulfill({
      json: {
        result: {
          contextId: "shared-markdown",
          response: { text: answer },
        },
      },
    }),
  );
  await page.locator("#restaurant-trigger").click();
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  const send = popup.getByRole("button", { name: "Send" });
  await expect(send).toHaveClass("ih-send");
  await expect(send).toHaveAttribute("type", "button");
  await expect(send.locator("svg")).toHaveCSS("fill", "rgb(255, 255, 255)");
  await popup.locator("textarea").fill("Show Markdown");
  await send.click();
  const message = popup.locator(".ih-msg.assistant:not(.greeting)").last();
  await expect(message.locator("strong")).toHaveText("Guest details");
  await expect(message).toContainText("👋");
  await expect(
    message.getByRole("link", { name: "Amenities" }),
  ).toHaveAttribute("target", "_blank");
  await expect(message.locator("input[type=checkbox]")).toBeChecked();
  await expect(message.locator("table")).toContainText("Pool");
  await expect(message.locator("pre code")).toContainText('"available": true');
  await expect(message.locator("img[onerror]")).toHaveCount(0);
  expect(
    await page.evaluate(() => (window as any).focusUnsafe),
  ).toBeUndefined();
});


test("runtime loads only on first chat interaction and is shared across opens", async ({ page }) => {
  const runtimeRequests: string[] = [];
  page.on("request", request => {
    if (request.url().includes("focus-chat-runtime-v0.3.4.min.js")) runtimeRequests.push(request.url());
  });
  await arrange(page, "dist/v0.3.4/focus-chat.min.js");
  await expect(page.locator("#spa-chat .tip-btn")).toHaveCount(1);
  expect(runtimeRequests).toHaveLength(0);
  await page.locator("#spa-trigger").click();
  const popup = page.locator('[data-ih-overlay="1"] .ih-popup');
  await expect(popup).toHaveCount(1);
  expect(runtimeRequests).toHaveLength(1);
  await popup.locator(".ih-close").click();
  await page.locator("#spa-trigger").click();
  await expect(popup).toHaveCount(1);
  expect(runtimeRequests).toHaveLength(1);
});

test("a failed lazy runtime load can be retried by the next interaction", async ({ page }) => {
  await arrange(page, "dist/v0.3.4/focus-chat.min.js");
  let attempts = 0;
  await page.route("**/focus-chat-runtime-v0.3.4.min.js", route => {
    attempts++;
    if (attempts === 1) return route.abort();
    return route.fallback();
  });
  await page.locator("#spa-trigger").click();
  await expect.poll(async () => page.locator("#spa-chat").evaluate((element: any) => element.__ihOpening)).toBe(false);
  await expect(page.locator('[data-ih-overlay="1"]')).toHaveCount(0);
  await page.locator("#spa-trigger").click();
  await expect(page.locator('[data-ih-overlay="1"] .ih-popup')).toHaveCount(1);
  expect(attempts).toBe(2);
});

test("latest launcher requests its own immutable patch runtime", async ({ page }) => {
  await arrange(page, path.join(fixture, "legacy-v0.1.0.js"));
  // A clean document is needed so the historical element registration does not
  // take ownership before the candidate launcher initializes.
  await page.goto(origin + "/");
  await page.route(origin + "/focus-chat/latest/focus-chat.min.js", route =>
    route.fulfill({ path: "dist/v0.3.4/focus-chat.min.js", contentType: "application/javascript" }));
  const runtime = origin + "/focus-chat/v0.3.4/focus-chat-runtime-v0.3.4.min.js";
  await page.route(runtime, route =>
    route.fulfill({ path: "dist/v0.3.4/focus-chat-runtime-v0.3.4.min.js", contentType: "application/javascript" }));
  const requests: string[] = [];
  page.on("request", request => { if (request.url().includes("focus-chat-runtime")) requests.push(request.url()); });
  await page.addScriptTag({ url: origin + "/focus-chat/latest/focus-chat.min.js" });
  expect(requests).toHaveLength(0);
  await page.locator("#spa-trigger").click();
  await expect(page.locator('[data-ih-overlay="1"] .ih-popup')).toHaveCount(1);
  expect(requests).toEqual([runtime]);
});
