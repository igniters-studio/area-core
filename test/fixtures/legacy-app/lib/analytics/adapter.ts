import { trackEvent } from './core';

class Analytics {
  log(event: string, params?: Record<string, string | number>) {
    trackEvent(event, params);
  }
}

export const analytics = new Analytics();
