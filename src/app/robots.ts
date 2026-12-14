import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

/** Preview and development deployments on Vercel are never indexed. */
export default function robots(): MetadataRoute.Robots {
  const env = process.env.VERCEL_ENV;
  if (env && env !== 'production') return { rules: { userAgent: '*', disallow: '/' } };
  return { rules: { userAgent: '*', allow: '/' }, sitemap: `${siteUrl()}/sitemap.xml` };
}
