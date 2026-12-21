export const settingsCategories = ['business','checkout','payments','operations','storefront','policies','integrations'] as const;
export type SettingsCategory = typeof settingsCategories[number];
export function settingsCategory(value:string|null):SettingsCategory {
  return settingsCategories.find(category=>category===value) ?? 'business';
}
