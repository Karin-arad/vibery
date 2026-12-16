import { createHash } from 'node:crypto';

/** Daily-rotating anonymous visitor id: sha256 of ip, user agent, UTC day and a server secret. */
export function visitorHash(ip: string, userAgent: string, day: string, secret: string): string {
  return createHash('sha256').update(`${ip}|${userAgent}|${day}|${secret}`).digest('hex');
}
