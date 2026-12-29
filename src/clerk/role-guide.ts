import type { RoleName } from '../sim/types';

/** What each role is responsible for, like a README for each service. It says nothing about what can go wrong. */
export const ROLE_GUIDE: Record<RoleName, string> = {
  host: 'Greets guests and seats them at a free table.',
  waiter: 'Types orders into a terminal, collects food from the pass when a pager buzzes, and brings it to the table.',
  bartender: 'Makes the drinks.',
  busser: 'Clears tables, takes used dishes to be washed, and puts clean plates away on the shelves.',
  grill: 'Cooks steaks, fish and other grilled items.',
  saute: 'Cooks sides, sauces, soups and risotto on the burners.',
  fry: 'Cooks fried items.',
  'cold-station': 'Makes salads and other cold items.',
  pastry: 'Makes desserts.',
  'prep-cook': 'Prepares ingredients before they are needed, including the seasoning mixes the stations use.',
  dishwasher: 'Runs the washers that clean plates and glasses.',
  expediter: 'Checks that every part of a course is on the pass, then calls the waiter.',
  purchasing: 'Chooses suppliers and orders ingredients.',
  maintenance: 'Keeps equipment working, such as the heat lamp, burners, pagers and fridges.',
  'order-system': 'The software behind the terminals. Sends each station its tickets and tells it when to start cooking.',
};
