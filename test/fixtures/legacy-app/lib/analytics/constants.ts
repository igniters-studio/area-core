export const CATEGORIES = {
  paywall: 'paywall',
  shoes: 'shoes',
} as const;

export const EVENTS = {
  app_opened: 'app_opened',
  paywall_viewed: 'paywall_viewed',
  shoe_added: 'shoe_added',
  shoe_retired: 'shoe_retired',
  screen_viewed: 'screen_viewed',
} as const;

export const SCREENS = ['home', 'settings', 'shoe_detail'] as const;

export enum Ev {
  Rated = 'app_rated',
}
