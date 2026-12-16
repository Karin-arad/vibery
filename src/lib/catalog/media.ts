/**
 * Public URL of a file in the `app-media` storage bucket, or null when there is no path or the
 * path has an empty, `.` or `..` segment (or a backslash), which could resolve outside the bucket.
 * Each segment is percent-encoded, so `?`, `#` and `%` stay part of the file name.
 */
export function mediaUrl(path: string | null | undefined): string | null {
  if (!path || path.includes('\\')) return null;
  const segments = path.split('/');
  if (segments.some((s) => s === '' || s === '.' || s === '..')) return null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '');
  return `${base}/storage/v1/object/public/app-media/${segments.map(encodeURIComponent).join('/')}`;
}
