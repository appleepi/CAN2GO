/** The secret-in-bundle scanner (scripts/security/secret-scan.mjs), plan §12. */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { RULES, scan, valueRule } from "../../scripts/security/secret-scan.mjs";

type Finding = { file: string; rule: string };
const dir = mkdtempSync(path.join(tmpdir(), "can2go-scan-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function write(name: string, text: string) {
  const file = path.join(dir, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  return file;
}

// A fake legacy service_role JWT (header.payload.signature; payload {"role":"service_role"}).
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const fakeJwt = (payload: object) => `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.c2lnbmF0dXJl`;

describe("secret scanner", () => {
  it("passes clean client code", () => {
    write("clean/chunk.js", 'const url="https://abc.supabase.co";const key="sb_publishable_abc123";');
    const r = scan([path.join(dir, "clean")], RULES);
    expect(r.files).toBe(1);
    expect(r.findings).toEqual([]);
  });

  it("finds a secret key, the env name, a service_role JWT at any alignment, and the configured value", () => {
    write("bad/a.js", 'x="sb_secret_abcdefghijklmnop"');
    write("bad/b.js", "process.env.SUPABASE_SECRET_KEY");
    write("bad/c.js", `k="${fakeJwt({ role: "service_role" })}"`);
    write("bad/d.js", `k="${fakeJwt({ iss: "supabase", role: "service_role" })}"`);
    write("bad/e.js", `k="${fakeJwt({ ab: 1, role: "service_role", x: 2 })}"`);
    write("bad/f.html", "<p>my-very-long-custom-secret-value</p>");
    write("bad/anon.js", `k="${fakeJwt({ role: "anon" })}"`);
    const rules = [...RULES, valueRule("my-very-long-custom-secret-value")];
    const found = (scan([path.join(dir, "bad")], rules).findings as Finding[]).map((f) => `${path.basename(f.file)}: ${f.rule}`).sort();
    expect(found).toEqual([
      "a.js: Supabase secret key (sb_secret_…)",
      "b.js: the name SUPABASE_SECRET_KEY",
      "c.js: a service_role JWT",
      "d.js: a service_role JWT",
      "e.js: a service_role JWT",
      "f.html: the value of SUPABASE_SECRET_KEY",
    ]);
  });

  it("ignores placeholder and short values", () => {
    expect(valueRule("placeholder-secret-key-for-tests")).toBeNull();
    expect(valueRule("short")).toBeNull();
    expect(valueRule(undefined)).toBeNull();
  });
});
