import { z } from 'zod';

// Error messages are stable keys; the form layer translates them per locale.
export const httpsUrl = z
  .string()
  .trim()
  .refine(
    (v) => {
      try {
        return new URL(v).protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'httpsOnly' },
  );

const text = (max: number) =>
  z.string().trim().min(1, 'required').max(max, 'tooLong');

const optionalText = (max: number) =>
  z.string().trim().max(max, 'tooLong').optional();

const optionalHttpsUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
  httpsUrl.optional(),
);

export const appListingSchema = z.object({
  name: text(60),
  tagline: text(80),
  description: text(5000),
  category: text(60),
  tags: z.array(z.string().trim().min(1, 'required').max(30, 'tooLong')).max(5, 'tooMany'),
  icon_path: text(500),
  screenshots: z
    .array(z.string().trim().min(1, 'required').max(500, 'tooLong'))
    .min(1, 'tooFew')
    .max(6, 'tooMany'),
  app_url: httpsUrl,
  price_type: z.enum(['free', 'paid', 'freemium'], { error: 'invalid' }),
  price_text: optionalText(60),
  payment_url: optionalHttpsUrl,
  app_languages: z.array(z.string().trim().min(1, 'required')),
  source_url: optionalHttpsUrl,
  content_lang: z.enum(['en', 'he'], { error: 'invalid' }),
});

export type AppListingInput = z.infer<typeof appListingSchema>;
