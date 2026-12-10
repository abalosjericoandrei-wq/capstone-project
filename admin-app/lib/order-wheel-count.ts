export function resolveWheelCountFromSubcategory(subcategory: string | null | undefined): '2' | '3' | '4' | '' {
  const count = subcategory?.match(/^\s*([234])\s*wheels?\s*$/i)?.[1];
  return count === '2' || count === '3' || count === '4' ? count : '';
}
