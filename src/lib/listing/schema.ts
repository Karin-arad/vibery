import { z } from "zod";

// Error messages are stable keys; the form layer translates them per locale.
// Base types carry an `error` so missing / wrong-typed input also yields a key
// instead of zod's default English message.
const str = () => z.string({ error: "required" });

export const httpsUrl = str()
  .trim()
  .max(2048, "tooLong")
  .refine(
    (v) => {
      try {
        return new URL(v).protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "httpsOnly" },
  );

const text = (max: number) =>
  str().trim().min(1, "required").max(max, "tooLong");

const emptyToUndefined = (v: unknown) =>
  typeof v === "string" && v.trim() === "" ? undefined : v;

const optionalText = (max: number) =>
  z.preprocess(emptyToUndefined, str().trim().max(max, "tooLong").optional());

const optionalHttpsUrl = z.preprocess(emptyToUndefined, httpsUrl.optional());

export const appListingSchema = z.object(
  {
    name: text(60),
    tagline: text(80),
    description: text(5000),
    category: text(60),
    tags: z.array(text(30), { error: "invalid" }).max(5, "tooMany").default([]),
    icon_path: text(500),
    screenshots: z
      .array(text(500), { error: "invalid" })
      .min(1, "tooFew")
      .max(6, "tooMany"),
    app_url: httpsUrl,
    price_type: z.enum(["free", "paid", "freemium"], { error: "invalid" }),
    price_text: optionalText(60),
    payment_url: optionalHttpsUrl,
    app_languages: z.array(text(1000), { error: "invalid" }).default([]),
    source_url: optionalHttpsUrl,
    content_lang: z.enum(["en", "he"], { error: "invalid" }),
  },
  { error: "invalid" },
);

export type AppListingInput = z.input<typeof appListingSchema>;
export type AppListing = z.output<typeof appListingSchema>;
