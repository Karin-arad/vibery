import { Icon } from './Icon';
import { buttonPrimary } from './ui';

/** Opens the app through /go/<slug>, which counts the open and redirects to the app. */
export function OpenButton({ slug, label, className = '' }: { slug: string; label: string; className?: string }) {
  return (
    <a href={`/go/${slug}`} rel="nofollow" className={`${buttonPrimary} w-full ${className}`}>
      <Icon name="external" />
      <span dir="auto">{label}</span>
    </a>
  );
}
