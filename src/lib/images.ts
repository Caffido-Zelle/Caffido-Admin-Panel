/** Product photo by item, falling back to its category. Items without a photo get an illustrated tile. */
export const photoFor = (slug: string, imageKey: string | null): string | null => {
  const s = slug;
  const pick = (k: string) => `/menu/${k}.webp`;
  if (s.includes('matcha')) return pick(s.includes('mango') ? 'matcha-mango' : 'matcha');
  if (s.includes('hot-chocolate')) return pick('hot-choc');
  if (s.endsWith('-frappe')) {
    if (s.includes('mocha') || s.includes('choco')) return pick('frap-choc');
    if (s.includes('lotus')) return pick('frap-lotus');
    if (s.includes('vanilla')) return pick('frap-vanilla');
    return pick('frap-caramel');
  }
  if (s.endsWith('-shake')) {
    if (s.includes('strawberry')) return pick('frap-straw');
    if (s.includes('lotus')) return pick('frap-lotus');
    if (s.includes('oreo') || s.includes('brownie')) return pick('frap-cookie');
    return pick('frap-choc');
  }
  if (s.includes('chiller') || s.includes('iced-tea')) {
    if (s.includes('passion')) return pick('chill-passion');
    if (s.includes('peach')) return pick('chill-peach');
    if (s.includes('blue')) return pick('chill-blue');
    return pick('chill-red');
  }
  if (s.startsWith('iced-') || s === 'classic-cold-coffee') {
    if (s.includes('americano')) return pick('iced-americano');
    if (s.includes('caramel') || s.includes('lotus') || s.includes('peanut')) return pick('iced-caramel');
    if (s.includes('mocha')) return pick('iced-mocha');
    return pick('iced-latte');
  }
  if (s === 'espresso' || s === 'americano' || s === 'mocha') return pick('hot-dark');
  if (s.includes('pita')) return pick('pita');
  if (imageKey === 'hot-latte') return pick('hot-latte');
  return null;
};

/** Emoji-free illustration label for items without a photo yet. */
export const tileIconFor = (categoryKey: string): string =>
  ({
    'mini-croissants': 'croissant',
    wraps: 'wrap',
    'bagel-sandwiches': 'bagel',
    'bread-sandwiches': 'sandwich',
    desserts: 'brownie',
    'mini-pancakes': 'pancakes',
    'brownie-delights': 'brownie',
    'dessert-cups': 'cup',
    'ice-cream': 'icecream',
  })[categoryKey] ?? 'cup';
