import { describe, expect, it } from "vitest";
import { z } from "@/lib/zod";
import { echoValues, formObject, invalid } from "./forms";

describe("form helpers", () => {
  it("formObject keeps strings and drops React's internal fields", () => {
    const fd = new FormData();
    fd.set("email", "ana@example.com");
    fd.set("$ACTION_ID_abc", "");
    fd.set("photo", new Blob(["x"]));
    expect(formObject(fd)).toEqual({ email: "ana@example.com" });
  });

  it("never echoes passwords back to the browser", () => {
    expect(echoValues({ email: "a@example.com", password: "secret123", confirmPassword: "secret123" })).toEqual({
      email: "a@example.com",
    });
  });

  it("invalid() gives the first message per field", () => {
    const schema = z.object({ name: z.string().min(2, "Too short.").max(3, "Too long.") });
    const parsed = schema.safeParse({ name: "a" });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const state = invalid(parsed.error, { name: "a", password: "x" });
      expect(state).toEqual({
        status: "error",
        message: "Check the highlighted fields.",
        fieldErrors: { name: "Too short." },
        values: { name: "a" },
      });
    }
  });
});
