import { trackEvent } from './core';

export type Origin = 'home_icon' | 'push';
export type Method = 'can' | 'hose';

/** Plays the role of app_opened. */
export const trackAppLaunched = (origin: Origin, firstLaunch: boolean) => trackEvent('app_launched', { origin, is_first_launch: firstLaunch });

/** The core action: a plant is watered. */
export const trackPlantWatered = (method: Method) => trackEvent('plant_watered', { method });

/** The app's own, with a name AREA's grammar refuses. */
export const trackAccountLogout = () => trackEvent('account_logout');
export const trackReminderSnoozed = (hours: number) => trackEvent('reminder_snoozed', { hours });

/** The app's own, with a compliant name and a boolean that is not. */
export const trackPlantListViewed = (sorted: boolean) => trackEvent('plant_list_viewed', { sorted });

/** The app's own, fully compliant. */
export const trackCareTipViewed = (topic: 'light' | 'soil') => trackEvent('care_tip_viewed', { topic });
