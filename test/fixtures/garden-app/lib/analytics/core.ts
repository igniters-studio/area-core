import { Mixpanel } from 'mixpanel-react-native';

const mixpanel = new Mixpanel('token', false);

/** The one wrapper: every event goes through here. */
export function trackEvent(name: string, properties?: Record<string, string | number | boolean>): void {
  mixpanel.track(name, properties);
}
