import { trackEvent } from './core';
import { CATEGORIES, EVENTS } from './constants';
import type { PaywallSource, Screen } from './types';

export function trackPaywallViewed(source: PaywallSource): void {
  trackEvent(EVENTS.paywall_viewed, { category: CATEGORIES.paywall, source });
}

export function trackShoeAdded(brand: string, isFirst: boolean): void {
  trackEvent(EVENTS.shoe_added, { category: CATEGORIES.shoes, brand, is_first: isFirst });
}

/** Defined, never called by the app: only its test calls it. */
export function trackShoeRetired(mileage: number): void {
  trackEvent(EVENTS.shoe_retired, { category: CATEGORIES.shoes, mileage });
}

export function trackScreen(screen: Screen): void {
  trackEvent(EVENTS.screen_viewed, { screen_name: screen });
}

/** A computed name: listed as unresolved, never guessed. */
export function trackExperiment(variant: string): void {
  trackEvent(`experiment_${variant}`);
}
