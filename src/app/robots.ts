import type { MetadataRoute } from 'next';
import { siteUrl } from '@/lib/site';

/** Preview and development deployments on Vercel are never indexed. */
export default function robots(): MetadataRoute.Robots {
  const env = process.env.VERCEL_ENV;
  if (env && env !== 'production') return { rules: { userAgent: '*', disallow: '/' } };
  // /go/<slug> only counts an open and redirects; crawlers should not count or follow it.
  return { rules: { userAgent: '*', allow: '/', disallow: '/go/' }, sitemap: `${siteUrl()}/sitemap.xml` };
}
