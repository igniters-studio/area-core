import type { SCREENS } from './constants';

export type PaywallSource = 'onboarding' | 'settings';
export type Screen = (typeof SCREENS)[number];
