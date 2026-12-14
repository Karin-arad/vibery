const BOT_PATTERN =
  /bot|crawl|spider|slurp|curl|wget|python-requests|httpclient|headless|facebookexternalhit|preview|monitor|lighthouse/i;

/** True for empty user agents and well-known crawlers/HTTP clients. */
export function isBot(userAgent: string): boolean {
  const ua = userAgent.trim();
  return ua === '' || BOT_PATTERN.test(ua);
}
