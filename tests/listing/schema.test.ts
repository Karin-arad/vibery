import { describe, it, expect } from "vitest";
import { appListingSchema, httpsUrl } from "@/lib/listing/schema";

const valid = {
  name: "Smart Writer",
  tagline: "Write faster with AI",
  description: "A longer description of the app.",
  category: "writing",
  tags: ["ai", "writing"],
  icon_path: "u1/icon.png",
  screenshots: ["u1/s1.png"],
  app_url: "https://a.com/x",
  price_type: "free" as const,
  app_languages: ["en", "he"],
  content_lang: "en" as const,
};

const issueMessages = (input: unknown) => {
  const r = appListingSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe("appListingSchema", () => {
  it("accepts a full valid listing", () => {
    const r = appListingSchema.safeParse({
      ...valid,
      price_type: "paid",
      price_text: "$5/mo",
      payment_url: "https://pay.example.com",
      source_url: "https://github.com/a/b",
    });
    expect(r.success).toBe(true);
  });

  it("dedupes tags and app languages before counting them", () => {
    const r = appListingSchema.parse({
      ...valid,
      tags: ["ai", " ai", "a", "b", "c", "d"],
      app_languages: ["en", "en", "he"],
    });
    expect(r.tags).toEqual(["ai", "a", "b", "c", "d"]);
    expect(r.app_languages).toEqual(["en", "he"]);
  });

  it("accepts only the form's app languages", () => {
    expect(appListingSchema.safeParse({ ...valid, app_languages: ["en", "ar", "ru", "es", "fr", "de", "he"] }).success).toBe(true);
    expect(issueMessages({ ...valid, app_languages: ["xx"] })).toEqual(["invalid"]);
  });

  it("trims strings", () => {
    const r = appListingSchema.parse({ ...valid, name: "  Hi  " });
    expect(r.name).toBe("Hi");
  });

  it("enforces tagline max 80", () => {
    expect(
      appListingSchema.safeParse({ ...valid, tagline: "a".repeat(80) }).success,
    ).toBe(true);
    expect(issueMessages({ ...valid, tagline: "a".repeat(81) })).toContain(
      "tooLong",
    );
  });

  it("enforces name max 60 and required", () => {
    expect(
      appListingSchema.safeParse({ ...valid, name: "a".repeat(60) }).success,
    ).toBe(true);
    expect(
      appListingSchema.safeParse({ ...valid, name: "a".repeat(61) }).success,
    ).toBe(false);
    expect(issueMessages({ ...valid, name: "   " })).toContain("required");
  });

  it("requires description, max 5000", () => {
    expect(issueMessages({ ...valid, description: "" })).toContain("required");
    expect(
      appListingSchema.safeParse({ ...valid, description: "a".repeat(5000) })
        .success,
    ).toBe(true);
    expect(
      appListingSchema.safeParse({ ...valid, description: "a".repeat(5001) })
        .success,
    ).toBe(false);
  });

  it("screenshots 1..6", () => {
    const shots = (n: number) =>
      Array.from({ length: n }, (_, i) => `u1/s${i}.png`);
    expect(issueMessages({ ...valid, screenshots: shots(0) })).toContain(
      "tooFew",
    );
    expect(
      appListingSchema.safeParse({ ...valid, screenshots: shots(1) }).success,
    ).toBe(true);
    expect(
      appListingSchema.safeParse({ ...valid, screenshots: shots(6) }).success,
    ).toBe(true);
    expect(issueMessages({ ...valid, screenshots: shots(7) })).toContain(
      "tooMany",
    );
  });

  it("tags max 5", () => {
    expect(
      appListingSchema.safeParse({ ...valid, tags: ["a", "b", "c", "d", "e"] })
        .success,
    ).toBe(true);
    expect(
      issueMessages({ ...valid, tags: ["a", "b", "c", "d", "e", "f"] }),
    ).toContain("tooMany");
  });

  it("tags and app_languages are optional and default to []", () => {
    const { tags: _t, app_languages: _a, ...rest } = valid;
    const r = appListingSchema.safeParse(rest);
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.tags).toEqual([]);
      expect(r.data.app_languages).toEqual([]);
    }
  });

  it("treats empty price_text as absent", () => {
    const r = appListingSchema.parse({ ...valid, price_text: "" });
    expect(r.price_text).toBeUndefined();
  });

  it("caps URL length at 2048", () => {
    const long = "https://a.com/" + "x".repeat(2048);
    expect(issueMessages({ ...valid, app_url: long })).toContain("tooLong");
    expect(issueMessages({ ...valid, payment_url: long })).toContain("tooLong");
    expect(issueMessages({ ...valid, source_url: long })).toContain("tooLong");
  });

  it("only emits stable error keys for missing or wrong-typed input", () => {
    const keys = new Set([
      "required",
      "tooLong",
      "tooMany",
      "tooFew",
      "httpsOnly",
      "invalid",
    ]);
    const inputs: unknown[] = [
      {},
      null,
      {
        name: 1,
        tagline: [],
        tags: "x",
        screenshots: "x",
        app_url: 5,
        price_type: 3,
        content_lang: null,
        payment_url: 7,
        price_text: 9,
      },
    ];
    for (const input of inputs) {
      const msgs = issueMessages(input);
      expect(msgs.length).toBeGreaterThan(0);
      for (const m of msgs) expect(keys.has(m), m).toBe(true);
    }
  });

  it.each([
    "http://a.com",
    "javascript:alert(1)",
    "data:text/html,x",
    "not a url",
  ])("rejects app_url %s", (u) => {
    const r = appListingSchema.safeParse({ ...valid, app_url: u });
    expect(r.success).toBe(false);
    expect(issueMessages({ ...valid, app_url: u })).toContain("httpsOnly");
  });

  it("accepts https app_url", () => {
    expect(
      appListingSchema.safeParse({ ...valid, app_url: "https://a.com/x" })
        .success,
    ).toBe(true);
  });

  it("validates price_type and optional price_text", () => {
    expect(
      appListingSchema.safeParse({ ...valid, price_type: "cheap" }).success,
    ).toBe(false);
    expect(
      appListingSchema.safeParse({
        ...valid,
        price_type: "free",
        price_text: undefined,
      }).success,
    ).toBe(true);
    for (const p of ["free", "paid", "freemium"])
      expect(
        appListingSchema.safeParse({ ...valid, price_type: p }).success,
      ).toBe(true);
  });

  it("validates content_lang", () => {
    expect(
      appListingSchema.safeParse({ ...valid, content_lang: "fr" }).success,
    ).toBe(false);
  });

  it("payment_url and source_url must be https when given", () => {
    expect(
      appListingSchema.safeParse({ ...valid, payment_url: "http://p.com" })
        .success,
    ).toBe(false);
    expect(
      appListingSchema.safeParse({ ...valid, source_url: "ftp://p.com" })
        .success,
    ).toBe(false);
  });
});

describe("httpsUrl", () => {
  it("parses https only", () => {
    expect(httpsUrl.safeParse("https://a.com").success).toBe(true);
    expect(httpsUrl.safeParse("http://a.com").success).toBe(false);
  });
});
