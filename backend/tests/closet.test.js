import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeCloset } from "../routes/closet.js";

test("sanitizeCloset keeps known fields and drops junk", () => {
  const out = sanitizeCloset({
    ids: ["p01", 42, "insp-fall-abc"],
    items: { a: { id: "insp-fall-abc", name: "Fall Tops", price: "85", image: "https://x/i.jpg", evil: "<script>" }, b: null },
  });
  assert.deepEqual(out.ids, ["p01", "insp-fall-abc"]);
  assert.deepEqual(out.items["insp-fall-abc"], { id: "insp-fall-abc", name: "Fall Tops", category: "", price: 85, image: "https://x/i.jpg" });
});

test("sanitizeCloset keeps named boards with their item and look ids", async () => {
  const { sanitizeCloset } = await import("../routes/closet.js");
  const out = sanitizeCloset({
    ids: ["p01"],
    boards: [
      { id: "b1", name: "  Work Clothes ", itemIds: ["p01", 5], lookIds: ["L1"] },
      { id: "b2", name: "   " },
      "junk",
    ],
  });
  assert.deepEqual(out.boards, [{ id: "b1", name: "Work Clothes", itemIds: ["p01"], lookIds: ["L1"] }]);
});
