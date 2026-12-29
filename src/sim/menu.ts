import type { Course, StationName } from './types';

export interface RecipePart {
  name: string;
  station: StationName;
  cookMinutes: number;
  hot: boolean;
  /** Ingredient delivery this part uses. */
  ingredient?: string;
  /** Something the prep cook makes in batches for several stations. */
  base?: string;
}

export interface Recipe {
  name: string;
  course: Course;
  parts: RecipePart[];
  notes?: string[];
}

const DONENESS = ['rare', 'medium rare', 'medium', 'well done'];

export const MENU: Recipe[] = [
  { name: 'house red', course: 'drinks', parts: [{ name: 'house red', station: 'bartender', cookMinutes: 1, hot: false }] },
  { name: 'gin sour', course: 'drinks', parts: [{ name: 'gin sour', station: 'bartender', cookMinutes: 3, hot: false }] },
  { name: 'lemonade', course: 'drinks', parts: [{ name: 'lemonade', station: 'bartender', cookMinutes: 1, hot: false }] },

  { name: 'tomato soup', course: 'starter', parts: [{ name: 'soup', station: 'saute', cookMinutes: 5, hot: true, ingredient: 'cream', base: 'seasoning mix' }] },
  { name: 'calamari', course: 'starter', parts: [{ name: 'calamari', station: 'fry', cookMinutes: 5, hot: true, ingredient: 'seafood' }] },
  { name: 'green salad', course: 'starter', parts: [{ name: 'salad', station: 'cold-station', cookMinutes: 4, hot: false, ingredient: 'greens' }], notes: ['dressing on the side', 'no nuts'] },

  {
    name: 'steak with pepper sauce', course: 'main', notes: DONENESS,
    parts: [
      { name: 'steak', station: 'grill', cookMinutes: 12, hot: true, ingredient: 'beef', base: 'seasoning mix' },
      { name: 'pepper sauce', station: 'saute', cookMinutes: 6, hot: true, ingredient: 'cream', base: 'seasoning mix' },
    ],
  },
  {
    name: 'burger and fries', course: 'main', notes: ['no onion', 'no cheese'],
    parts: [
      { name: 'burger', station: 'grill', cookMinutes: 9, hot: true, ingredient: 'beef' },
      { name: 'fries', station: 'fry', cookMinutes: 6, hot: true, ingredient: 'potatoes' },
    ],
  },
  {
    name: 'grilled salmon with greens', course: 'main', notes: ['sauce on the side'],
    parts: [
      { name: 'salmon', station: 'grill', cookMinutes: 8, hot: true, ingredient: 'seafood', base: 'seasoning mix' },
      { name: 'warm greens', station: 'saute', cookMinutes: 5, hot: true, ingredient: 'greens' },
    ],
  },
  {
    name: 'mushroom risotto', course: 'main', notes: ['no cheese'],
    parts: [{ name: 'risotto', station: 'saute', cookMinutes: 14, hot: true, ingredient: 'cream', base: 'seasoning mix' }],
  },

  { name: 'chocolate tart', course: 'dessert', parts: [{ name: 'tart', station: 'pastry', cookMinutes: 4, hot: false, ingredient: 'cream' }] },
  { name: 'ice cream', course: 'dessert', parts: [{ name: 'ice cream', station: 'pastry', cookMinutes: 2, hot: false, ingredient: 'cream' }] },
];

export const INGREDIENTS = ['beef', 'seafood', 'cream', 'greens', 'potatoes'];
export const BASES = ['seasoning mix'];
