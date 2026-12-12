import test from "node:test";
import assert from "node:assert/strict";
import { watchRecruiterChanges } from "../realtime/watchRecruiterChanges.js";

test("an interrupted change stream suspends delivery and requires clients to resync once restored",
  { timeout: 8000 }, async t => {
    const restored = Promise.withResolvers();
    const pending = Promise.withResolvers();
    let attempts = 0;
    const db = {
      watch() {
        const first = ++attempts === 1;
        return {
          async tryNext() { return null; },
          async *[Symbol.asyncIterator]() {
            if (first) throw new Error("stream disconnected");
            await pending.promise;
          },
          async close() { if (!first) pending.resolve(); },
        };
      },
    };
    const states = [];
    t.mock.method(console, "error", () => {});
    const stop = await watchRecruiterChanges(db, {
      availability(value) {
        states.push(value);
        if (value && attempts === 2) restored.resolve();
      },
    });
    t.after(stop);
    await restored.promise;
    assert.deepEqual(states, [true, false, true]);
  });
