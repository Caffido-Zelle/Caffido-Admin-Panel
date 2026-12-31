import { CakeSlice, Coffee, Cookie, Croissant, CupSoda, IceCreamCone, Sandwich } from 'lucide-react';
import { API_URL } from '@/lib/api';
import { photoFor } from '@/lib/images';

const ICONS: Record<string, typeof Coffee> = {
  'mini-croissants': Croissant,
  wraps: Sandwich,
  'bagel-sandwiches': Sandwich,
  'pita-sandwiches': Sandwich,
  'bread-sandwiches': Sandwich,
  desserts: CakeSlice,
  'mini-pancakes': Cookie,
  'brownie-delights': CakeSlice,
  'dessert-cups': CupSoda,
  'ice-cream': IceCreamCone,
};

/** Uploaded photo if there is one, else the built-in photo, else a drawn icon for the category. */
export function ProductThumb({ slug, imageKey, imageUrl, categoryKey, name, className = 'size-11' }: { slug: string; imageKey: string | null; imageUrl: string | null; categoryKey: string; name: string; className?: string }) {
  const src = imageUrl ? `${API_URL}${imageUrl}` : photoFor(slug, imageKey);
  const Icon = ICONS[categoryKey] ?? Coffee;
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-lg bg-sunk ${className}`}>
      {src ? <img src={src} alt={name} loading="lazy" className={`h-full w-full ${imageUrl ? 'object-cover' : 'object-contain p-0.5'}`} /> : <Icon aria-hidden size={20} strokeWidth={1.4} className="text-caramel" />}
    </span>
  );
}
