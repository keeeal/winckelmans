import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
try {
  const browser = await chromium.launch();
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(5000);
    const errors = [];
    p.on("pageerror", (error) => errors.push(error));
    await p.goto(server.resolvedUrls.local[0]);
    for (const check of [
      checkLegend,
      checkSelection,
      checkRectangleSelection,
      checkDesigns,
      checkLines,
      checkRectangle,
      checkBlockedRectangle,
      checkEnclosedPlacement,
      checkCutting,
      checkLargeDesign,
    ]) {
      await p.locator("canvas").waitFor();
      await check(p);
      if (errors.length) throw new AggregateError(errors, check.name);
      if (check !== checkLargeDesign) await p.reload();
    }
  } finally {
    await browser.close();
  }
} finally {
  server.httpServer.close();
}

async function checkDesigns(p) {
  const open = p.getByRole("button", { name: "Designs", exact: true });
  await open.click();
  const gallery = p.getByRole("dialog", { name: "Designs" });
  const images = gallery.locator("img");
  await images.first().waitFor();
  if ((await images.count()) !== 57)
    throw new Error("Incomplete pattern gallery");
  await images.evaluateAll((nodes) =>
    Promise.all(nodes.map((node) => node.decode())),
  );
  await images.first().click();
  await gallery.waitFor({ state: "hidden" });
  await p.getByText(/^[1-9]\d* tiles$/).waitFor();
  await open.click();
  await gallery.getByRole("button", { name: "Close designs" }).click();
  await open.click();
  await p.keyboard.press("Escape");
  await gallery.waitFor({ state: "hidden" });
  await p.getByText(/^[1-9]\d* tiles$/).waitFor();
}

async function checkLines(p) {
  await p.getByRole("button", { name: "Line", exact: true }).click();
  await p.mouse.click(540, 250);
  await p.mouse.move(860, 258);
  await p.keyboard.down("Shift");
  await p.mouse.wheel(0, 120);
  await p.mouse.click(860, 258);
  await p.keyboard.up("Shift");
  await p.mouse.click(860, 490);
  await p.getByText("2 lines", { exact: true }).waitFor();
  await p.keyboard.press("Enter");
  const black = async (x, y) =>
    p.locator("canvas").evaluate(
      (c, [x, y]) => {
        const rect = c.getBoundingClientRect();
        const pixel = c
          .getContext("2d")
          .getImageData(x - rect.left, y - rect.top, 1, 1).data;
        return (
          pixel[3] === 255 && pixel[0] === 0 && pixel[1] === 0 && pixel[2] === 0
        );
      },
      [x, y],
    );
  await p.mouse.move(900, 510);
  if (
    !(await black(610, 250)) ||
    !(await black(860, 430)) ||
    (await black(880, 500))
  )
    throw Error("Open boundary segments incorrect");
  await p.keyboard.press("Escape");
  await p.mouse.click(610, 250);
  await p.keyboard.press("Delete");
  await p.getByText("1 line", { exact: true }).waitFor();
  await p.keyboard.press("Control+z");
  await p.getByText("2 lines", { exact: true }).waitFor();
  await p.keyboard.press("Control+Shift+z");
  await p.getByText("1 line", { exact: true }).waitFor();
  // The remaining vertical boundary is at x=860. The square is 80 px wide.
  await p.getByTitle("Place tile").click();
  await p.mouse.click(860, 370);
  await p.getByText("0 tiles", { exact: true }).waitFor();
  await p.mouse.move(780, 370);
  await p.mouse.click(840, 370);
  await p.getByText("1 tile", { exact: true }).waitFor();
  await p.mouse.move(950, 370);
  const alpha = await p.locator("canvas").evaluate((c) => {
    const r = c.getBoundingClientRect();
    return c.getContext("2d").getImageData(870 - r.left, 380 - r.top, 1, 1)
      .data[3];
  });
  if (alpha === 255) throw Error("Tile extends through boundary");
  await p.getByRole("button", { name: "Line", exact: true }).click();
  await p.mouse.click(710, 370);
  await p.mouse.click(900, 370);
  await p.getByText("1 line", { exact: true }).waitFor();
}

async function checkRectangle(p) {
  // Verify all dimensions during the preview with saved measurements off.
  await p.getByTitle("Show boundary lengths").click();
  await p.getByText("Rectangle", { exact: true }).click();
  await p.mouse.click(540, 250);
  await p.mouse.move(860, 490);
  const labels = await p.locator("canvas").evaluate((el) => {
    const ctx = el.getContext("2d"),
      texts = [];
    const original = ctx.fillText;
    ctx.fillText = function (t, ...args) {
      texts.push(t);
      original.call(this, t, ...args);
    };
    el.dispatchEvent(
      new PointerEvent("pointermove", { clientX: 860, clientY: 490 }),
    );
    ctx.fillText = original;
    return texts;
  });
  if (
    labels.filter((t) => t === "200 mm").length !== 2 ||
    labels.filter((t) => t === "150 mm").length !== 2
  )
    throw Error("Missing rectangle dimensions " + labels);
  await p.mouse.wheel(0, 100);
  await p.mouse.move(860, 490);
  await p.keyboard.down("Shift");
  await p.mouse.wheel(0, 100);
  await p.mouse.click(860, 490);
  await p.keyboard.up("Shift");
  await p.getByText("4 lines", { exact: true }).waitFor();
  await p.keyboard.press("Escape");
  // The rotated first side goes through this location at 15 degrees.
  await p.mouse.click(700, 293);
  await p.keyboard.press("Delete");
  await p.getByText("3 lines", { exact: true }).waitFor();
  await p.keyboard.press("Control+z");
  await p.getByText("4 lines", { exact: true }).waitFor();
  await p.keyboard.press("Control+z");
  await p.getByText("0 lines", { exact: true }).waitFor();
  await p.keyboard.press("Control+Shift+z");
  await p.getByText("4 lines", { exact: true }).waitFor();
}

async function checkBlockedRectangle(p) {
  await p.mouse.click(720, 400);
  await p.getByText("Rectangle", { exact: true }).click();
  await p.mouse.click(540, 400);
  await p.mouse.click(860, 590);
  await p.getByText("0 lines", { exact: true }).waitFor();
  await p.mouse.click(540, 590);
  await p.getByText("0 lines", { exact: true }).waitFor();
}

async function checkEnclosedPlacement(p) {
  // Surround one empty square, approach through a wall and fill the pocket.
  const cursor = () =>
    p.locator("canvas").evaluate((c) => getComputedStyle(c).cursor);
  for (const [x, y] of [
    [640, 320],
    [720, 320],
    [800, 320],
    [800, 400],
    [800, 480],
    [720, 480],
    [640, 480],
    [640, 400],
  ]) {
    await p.mouse.click(x, y);
  }
  await p.getByText("8 tiles", { exact: true }).waitFor();
  await p.mouse.move(540, 400);
  if ((await cursor()) !== "none")
    throw Error("unexpected crosshair in free space");
  await p.mouse.move(640, 400, { steps: 10 });
  if ((await cursor()) !== "crosshair")
    throw Error("missing blocked crosshair");
  await p.mouse.down();
  await p.mouse.up();
  await p.getByText("9 tiles", { exact: true }).waitFor();
  const placed = await p.locator("canvas").evaluate((c) => {
    const r = c.getBoundingClientRect();
    return c.getContext("2d").getImageData(560 - r.left, 420 - r.top, 1, 1)
      .data[3];
  });
  if (placed !== 255)
    throw Error("Detached preview was not placed beside the wall");
  await p.mouse.move(718, 401);
  if ((await cursor()) !== "none") throw Error("preview did not enter pocket");
  await p.mouse.click(718, 401);
  await p.getByText("10 tiles", { exact: true }).waitFor();
}

async function checkCutting(p) {
  await p.mouse.click(720, 400);
  await p.getByText("1 tile", { exact: true }).waitFor();
  await p.getByText("Cut tile", { exact: true }).click();
  await p.locator(".workspace").evaluate((el) => {
    for (let i = 0; i < 8; i++)
      el.dispatchEvent(new WheelEvent("wheel", { deltaY: 10, bubbles: true }));
  });
  const angle = p.getByLabel("Angle °");
  await p.locator('.fields input[value="1"]').waitFor();
  if ((await angle.inputValue()) !== "1") throw Error("Wheel burst overshot");
  await p.locator(".workspace").evaluate(async (el) => {
    for (let i = 0; i < 5; i++) {
      el.dispatchEvent(
        new WheelEvent("wheel", { deltaY: 10, shiftKey: true, bubbles: true }),
      );
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  });
  if ((await angle.inputValue()) !== "15")
    throw Error("Shift-scroll burst overshot");
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.press("Shift+ArrowRight");
  if ((await angle.inputValue()) !== "15")
    throw Error("Coarse rotation failed");
  await p.keyboard.press("Shift+ArrowLeft");
  await p.keyboard.press("ArrowLeft");
  if ((await angle.inputValue()) !== "179")
    throw Error("Fine rotation wrap failed");
  await p.keyboard.press("Shift+ArrowRight");
  if ((await angle.inputValue()) !== "0") throw Error("Fine rotation failed");
  let r = await p.locator(".workspace").boundingBox();
  for (let i = 0; i < 3; i++) await p.keyboard.press("Shift+ArrowRight");
  const cx = r.x + r.width / 2,
    cy = r.y + r.height / 2;
  await p.mouse.move(cx, cy + 6);
  await p.locator(".workspace circle").nth(1).waitFor();
  await p.mouse.move(cx, cy + 20);
  await p.locator(".workspace circle").first().waitFor({ state: "detached" });
  await p.keyboard.press("Control");
  const sides = p.locator('[data-measure="Edge length"] input');
  const lengthsBefore = await sides.evaluateAll((inputs) =>
    inputs.map((el) => Number(el.value)),
  );
  if (lengthsBefore.length !== 4) throw Error("Missing diagonal side inputs");
  const short = sides.nth(lengthsBefore.indexOf(Math.min(...lengthsBefore)));
  await short.fill("0");
  await short.press("Enter");
  await p.locator(".workspace circle").nth(1).waitFor();
  if (await sides.count()) throw Error("Collapsed sides still present");
  await p.mouse.click(cx + 60, cy + 6);
  await p.getByText("Choose the piece to keep").waitFor();
  for (const path of await p.locator(".workspace > path").all()) {
    if ((await path.getAttribute("d")).split("L").length !== 4)
      throw Error("Diagonal did not snap through both vertices");
  }
  await p.getByTitle("Reset", { exact: true }).click();
  await p.mouse.move(cx, cy);
  await p.getByTitle("Lock line", { exact: true }).click();
  const editable = p.locator(".edgeInput input");
  if (
    (await editable.count()) !== 4 ||
    (await p.locator("[data-measure]").count()) !== 7
  )
    throw Error("Incorrect square dimensions");
  await editable.first().fill("60");
  await editable.first().press("Enter");
  await p.getByRole("alert").waitFor();
  if ((await editable.first().inputValue()) !== "25.00")
    throw Error("Invalid edge length changed cut");
  await editable.first().fill("15");
  await editable.first().press("Enter");
  const lengths = await editable.evaluateAll((inputs) =>
    inputs
      .map((i) => i.value)
      .sort()
      .join(","),
  );
  if (lengths !== "15.00,15.00,35.00,35.00")
    throw Error("Edge entry failed: " + lengths);
  await p.getByTitle("Reset", { exact: true }).click();

  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await p.getByText("Choose the piece to keep").waitFor();
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2 - 40);
  // A horizontal bisection leaves a centred 400 x 200 rectangle.
  // At 45 degrees, aim a few pixels off the new left-bottom corner.
  const pixelScale = Math.min(r.width, r.height) / 620;
  const aim = () => p.mouse.move(cx - 100 * pixelScale, cy + 4);
  for (let i = 0; i < 3; i++) await p.keyboard.press("Shift+ArrowLeft");
  await aim();
  const ring = p.locator(".workspace circle");
  await ring.waitFor();
  if (Number(await ring.getAttribute("cy")) !== 100)
    throw Error("Missing new cut vertex");
  await p.mouse.click(cx - 100 * pixelScale, cy + 4);
  await p.getByText("Choose the piece to keep").waitFor();
  await p.mouse.click(cx, cy + 20);
  await p.getByTitle("Undo cut").click();
  await aim();
  await ring.waitFor();
  await p.getByTitle("Undo cut").click();
  await aim();
  await ring.waitFor({ state: "detached" });
  await p.keyboard.press("Control+Shift+z");
  await aim();
  await ring.waitFor();
  await p.getByText("Add custom tile").click();
  await p.getByTitle("Custom 1").waitFor();
  await p.mouse.click(920, 400);
  await p.getByText("2 tiles", { exact: true }).waitFor();
  await p.keyboard.press("Control+z");
  await p.getByText("1 tile", { exact: true }).waitFor();
  await p.getByTitle("Square", { exact: true }).click();
  await p.getByText("Cut tile", { exact: true }).click();
  await p.keyboard.press("Control");
  await p.getByTitle("Unlock line").waitFor();
  await p.getByRole("button", { name: "Perpendicular" }).click();
  await p.getByLabel("A mm").fill("4");
  await p.keyboard.press("Enter");
  const aField = p.locator(".workspace").getByLabel("A mm");
  const bField = p.locator(".workspace").getByLabel("B mm");
  if ((await bField.inputValue()) !== "8.50") throw Error("A did not update B");
  await bField.fill("7.25");
  await bField.press("Enter");
  if ((await aField.inputValue()) !== "5.25") throw Error("B did not update A");
  await aField.fill("14");
  await aField.press("Enter");
  await p.getByRole("alert").waitFor();
  if ((await aField.inputValue()) !== "5.25")
    throw Error("Out-of-range input moved cut");
  await bField.fill("8.5");
  await bField.press("Enter");
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await p.getByText("Choose the piece to keep").waitFor();
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2 + 40);
  await p.getByText("Add custom tile").click();
  await p.getByTitle("Custom 2").waitFor();
  await p.getByTitle("Round", { exact: true }).click();
  await p.getByText("Cut tile", { exact: true }).click();
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
  await p.getByText("Choose the piece to keep").waitFor();
  await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2 + 35);
  await p.getByText("Add custom tile").click();
  await p
    .getByTitle("Custom 3")
    .locator("path[d*=A9]")
    .waitFor({ state: "attached" });
  await p.mouse.click(950, 350);
  await p.getByText("2 tiles", { exact: true }).waitFor();
}

async function checkLargeDesign(p) {
  if (await p.getByTitle("Custom 1").count())
    throw Error("Custom brush survived reload");
  await p.getByRole("button", { name: "12", exact: true }).click();
  const ms = await p.locator("canvas").evaluate((c) => {
    const start = performance.now();
    for (let j = 0; j < 25; j++)
      for (let i = 0; i < 40; i++) {
        let e = {
          clientX: 350 + 20 * (j % 2 ? 39 - i : i),
          clientY: 160 + 20 * j,
          button: 0,
        };
        c.dispatchEvent(new PointerEvent("pointermove", e));
        c.dispatchEvent(new PointerEvent("pointerdown", e));
      }
    return performance.now() - start;
  });
  await p.getByText("1000 tiles", { exact: true }).waitFor();
  console.log("1000 simulated placements in", Math.round(ms), "ms");
}

async function checkSelection(p) {
  const select = async () => {
    await p.getByTitle("Select (Esc)").click();
    await p.mouse.click(700, 350);
    await p.locator('.shapes .active[title="Square"]').waitFor();
    await p
      .locator(".sizes button.active")
      .filter({ hasText: /^50$/ })
      .waitFor();
  };
  await p.getByText("Decorated", { exact: true }).click();
  await p.locator(".swatches button").first().click();
  await p.mouse.click(700, 350);
  await p.getByTitle("Octagon").click();
  await select();
  await p.locator(".swatches.decorated .chosen").waitFor();
  await p.getByText("Plain", { exact: true }).click();
  await p.getByTitle("Red · ROU").click();
  await p.getByTitle("Undo").click();
  await p.locator(".swatches.decorated .chosen").waitFor();
  await p.getByTitle("Redo").click();
  const red = p.locator('.swatches .chosen[title="Red · ROU"]');
  await red.waitFor();
  await p.locator(".sizes").getByText("100", { exact: true }).click();
  await p.getByTitle("Octagon").click();
  await p.getByTitle("Black · Noi").click();
  await select();
  await red.waitFor();
  await p.getByText("1 tile", { exact: true }).waitFor();
}

async function checkLegend(p) {
  const legend = p.getByRole("group", { name: "Design colours" });
  const red = legend.locator('[title*="ROU"]');
  const black = legend.locator('[title*="Noi"]');
  await p.getByTitle("Red · ROU", { exact: true }).click();
  await p.mouse.click(600, 350);
  await p.mouse.click(800, 350);
  await p.getByTitle("Black · Noi", { exact: true }).click();
  await p.mouse.click(1000, 350);
  await black.waitFor();
  await p.getByTitle("Toggle library").click();
  await red.click();
  await p.locator('.swatches .chosen[title="Red · ROU"]').waitFor();
  await p.getByTitle("Black · Noi", { exact: true }).click();
  await red.waitFor({ state: "detached" });
  await legend.locator('[title*="3 tiles"]').waitFor();
  await p.getByTitle("Undo").click();
  await legend.locator('[title*="2 tiles"]').waitFor();
  await red.click();
  await p.keyboard.press("Escape");
  await p.getByTitle("Black · Noi", { exact: true }).click();
  await red.waitFor();
  await red.click();
  await p.getByText("Decorated", { exact: true }).click();
  await p.locator(".swatches button").first().click();
  await red.waitFor({ state: "detached" });
  await legend.locator('[title*="ENC"]').click();
  await p.locator(".swatches.decorated .chosen").waitFor();
  await p.getByText("Speckled", { exact: true }).click();
  await p.locator(".swatches button").first().click();
  await legend.locator('[title*="2 tiles"]').click();
  await p.locator(".swatches .chosen").waitFor();
}

async function checkRectangleSelection(p) {
  const drag = async (x, y, u, v) => {
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(u, v, { steps: 5 });
    await p.mouse.up();
  };
  await p.mouse.click(600, 350);
  await p.mouse.click(800, 350);
  await p.getByTitle("Round", { exact: true }).click();
  await p.mouse.click(950, 350);
  await p.keyboard.press("Escape");
  // The strip crosses the interiors of both squares without including a vertex.
  await drag(765, 355, 635, 345);
  await p.getByText("2 selected", { exact: true }).waitFor();
  await p.getByTitle("Red · ROU", { exact: true }).click();
  const red = p.locator('.legend [title*="ROU"][title*="2 tiles"]');
  await red.waitFor();
  await p.getByTitle("Undo").click();
  await red.waitFor({ state: "detached" });
  await p.getByTitle("Redo").click();
  await red.waitFor();
  await p.keyboard.press("Delete");
  await p.getByText("1 tile", { exact: true }).waitFor();
  await p.getByTitle("Undo").click();
  await p.getByText("3 tiles", { exact: true }).waitFor();
  // Stay outside the disc but overlap its bounding box.
  await drag(910, 310, 938, 338);
  if (await p.getByTitle("Delete").isEnabled())
    throw new Error("Selected outside the circle");
  await drag(920, 348, 937, 352);
  await p.locator('.shapes .active[title="Round"]').waitFor();
  if (!(await p.getByTitle("Delete").isEnabled()))
    throw new Error("Missed curved edge");
  await p.getByTitle("Rotate canvas 90° clockwise").click();
  const { x, y, width, height } = await p.locator("canvas").boundingBox();
  const cx = x + width / 2,
    cy = y + height / 2;
  await drag(cx + cy - 355, cy + 635 - cx, cx + cy - 345, cy + 765 - cx);
  await p.getByText("2 selected", { exact: true }).waitFor();
  await p.keyboard.press("Escape");
  if (await p.getByTitle("Delete").isEnabled())
    throw new Error("Selection not cleared");
}
