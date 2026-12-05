// Shared by the browser and the API.

export const END_DATE = '2027-03-12';
export const NEVER = 'never';
export const ANSWERS = { 'P=NP': 'P = NP', 'P!=NP': 'P ≠ NP' };
export const BET_PRICE = 5; // dollars per bet

const MS_PER_DAY = 86400000;

export const toDay = (iso) =>
  Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / MS_PER_DAY;
export const fromDay = (n) => new Date(n * MS_PER_DAY).toISOString().slice(0, 10);
export const isIsoDate = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDay(toDay(s)) === s;
