import { describe, expect, it } from "vitest";
import { loginSchema, profileSchema, registerSchema, resetPasswordSchema, searchQuery, setActiveSchema, setRoleSchema } from "./accounts";

const valid = {
  fullName: "  Ana Reyes ",
  email: " Ana@Example.com ",
  password: "pickup-047",
  customerType: "student",
  mobile: "0917-000-0001",
  studentNo: " 2026-00001 ",
  consent: "on",
};

describe("registerSchema (§5.1)", () => {
  it("accepts a full sign-up and normalizes it", () => {
    expect(registerSchema.parse(valid)).toEqual({
      fullName: "Ana Reyes",
      email: "ana@example.com",
      password: "pickup-047",
      customerType: "student",
      mobile: "+639170000001",
      studentNo: "2026-00001",
      consent: "on",
    });
  });

  it("makes the mobile and student number optional", () => {
    const out = registerSchema.parse({ ...valid, mobile: "", studentNo: undefined });
    expect(out.mobile).toBeNull();
    expect(out.studentNo).toBeNull();
  });

  it("drops the student number for non-students", () => {
    expect(registerSchema.parse({ ...valid, customerType: "visitor" }).studentNo).toBeNull();
  });

  it("requires consent", () => {
    const result = registerSchema.safeParse({ ...valid, consent: undefined });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0])).toEqual(["consent"]);
  });

  it.each([
    ["fullName", "A"],
    ["email", "ana@"],
    ["password", "short"],
    ["customerType", "chef"],
    ["mobile", "12345"],
    ["studentNo", "no spaces!"],
  ])("rejects a bad %s", (field, value) => {
    const result = registerSchema.safeParse({ ...valid, [field]: value });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path[0]).toBe(field);
  });
});

describe("other account schemas", () => {
  it("login needs an email and a password", () => {
    expect(loginSchema.safeParse({ email: "ana@example.com", password: "" }).success).toBe(false);
    expect(loginSchema.parse({ email: "ANA@example.com", password: "x" }).email).toBe("ana@example.com");
  });

  it("reset needs the same password twice", () => {
    const result = resetPasswordSchema.safeParse({ password: "pickup-047", confirmPassword: "pickup-048" });
    expect(result.error?.issues[0].path).toEqual(["confirmPassword"]);
  });

  it("the profile has only name, mobile and student number", () => {
    expect(profileSchema.parse({ fullName: "Ana", mobile: "", studentNo: "", role: "admin" })).toEqual({
      fullName: "Ana",
      mobile: null,
      studentNo: null,
    });
  });

  it("role and active changes take a uuid and known values", () => {
    const id = "3f0c1a7e-0000-4000-8000-000000000001";
    expect(setRoleSchema.safeParse({ userId: id, role: "owner" }).success).toBe(false);
    expect(setRoleSchema.safeParse({ userId: "1", role: "staff" }).success).toBe(false);
    expect(setActiveSchema.parse({ userId: id, active: "false" })).toEqual({ userId: id, active: false });
  });

  it("search queries are trimmed and capped", () => {
    expect(searchQuery("  ana ")).toBe("ana");
    expect(searchQuery(["a", "b"])).toBe("");
    expect(searchQuery("x".repeat(150))).toHaveLength(100);
  });
});
