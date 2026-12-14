import { z } from "zod";

// Error messages are stable keys; the form layer translates them per locale.
// Base types carry an `error` so missing / wrong-typed input also yields a key
// instead of zod's default English message.
/** A canonical UUID (row ids in URLs and action arguments). */
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

/** Trims string items and drops repeats (first one wins) before the array is validated. */
const uniqueTrimmed = (v: unknown) =>
  Array.isArray(v) ? [...new Set(v.map((x) => (typeof x === "string" ? x.trim() : x)))] : v;

/** The languages the listing form offers for "Languages the app supports" (the DB checks the same list). */
export const APP_LANGUAGES = ["en", "he", "ar", "ru", "es", "fr", "de"] as const;

export const appListingSchema = z.object(
  {
    name: text(60),
    tagline: text(80),
    description: text(5000),
    category: text(60),
    tags: z.preprocess(uniqueTrimmed, z.array(text(30), { error: "invalid" }).max(5, "tooMany").default([])),
    icon_path: text(500),
    screenshots: z
      .array(text(500), { error: "invalid" })
      .min(1, "tooFew")
      .max(6, "tooMany"),
    app_url: httpsUrl,
    price_type: z.enum(["free", "paid", "freemium"], { error: "invalid" }),
    price_text: optionalText(60),
    payment_url: optionalHttpsUrl,
    app_languages: z.preprocess(
      uniqueTrimmed,
      z.array(z.enum(APP_LANGUAGES, { error: "invalid" }), { error: "invalid" }).max(APP_LANGUAGES.length, "tooMany").default([]),
    ),
    source_url: optionalHttpsUrl,
    content_lang: z.enum(["en", "he"], { error: "invalid" }),
  },
  { error: "invalid" },
);

export type AppListingInput = z.input<typeof appListingSchema>;
export type AppListing = z.output<typeof appListingSchema>;

/** The optional second-language version of a listing's text. */
export const translationSchema = z.object(
  {
    name: text(60),
    tagline: text(80),
    description: z.preprocess((v) => (v == null ? '' : v), str().trim().max(5000, "tooLong")),
  },
  { error: "invalid" },
);

export type TranslationInput = { name: string; tagline: string; description?: string | null };

/** Builder profile. Empty link rows are dropped before validation. */
export const profileSchema = z.object(
  {
    display_name: text(60),
    bio: z.preprocess((v) => (v == null ? '' : v), str().trim().max(300, "tooLong")),
    links: z.preprocess(
      (v) => (Array.isArray(v) ? v.filter((l) => !(typeof l === "string" && l.trim() === "")) : v),
      z.array(httpsUrl, { error: "invalid" }).max(5, "tooMany"),
    ),
  },
  { error: "invalid" },
);

export type ProfileInput = { display_name: string; bio?: string | null; links?: string[] };

/** Stable error keys produced by the schemas and actions; the UI translates them. */
export type ErrorKey =
  | "required" | "tooLong" | "tooMany" | "tooFew" | "httpsOnly" | "invalid"
  | "signedOut" | "notFound" | "sameLanguage" | "saveFailed";

/** Field (or `form`) → error key. Array fields report under the field name, except `links.<i>`. */
export type FieldErrors = Partial<Record<string, ErrorKey>>;

/** Collapses zod issues into one key per field (first issue wins). */
export function fieldErrors(issues: { path: PropertyKey[]; message: string }[], keepIndex: string[] = []): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of issues) {
    const [field, index] = issue.path;
    const key =
      field === undefined
        ? "form"
        : keepIndex.includes(String(field)) && typeof index === "number"
          ? `${String(field)}.${index}`
          : String(field);
    out[key] ??= issue.message as ErrorKey;
  }
  return out;
}
