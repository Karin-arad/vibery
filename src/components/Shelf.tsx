import type { AppCard as AppCardData } from '@/lib/catalog/search';
import { categoryLabel, type Category } from '@/lib/catalog/categories';
import { AppCard } from './AppCard';

/** Responsive app grid: 1 column under 560px, 2 to 900, 3 to 1200, 4 above. */
export function Shelf({ apps, categories, trimToRows = false }: { apps: AppCardData[]; categories: Category[]; trimToRows?: boolean }) {
  return (
    <div
      className={`grid grid-cols-1 gap-5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 ${
        trimToRows ? 'md:max-lg:[&>*:nth-child(n+4)]:hidden' : ''
      }`}
    >
      {apps.map((app) => (
        <AppCard key={app.slug} app={app} categoryLabel={categoryLabel(categories, app.category)} />
      ))}
    </div>
  );
}
