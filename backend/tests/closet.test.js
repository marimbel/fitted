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
