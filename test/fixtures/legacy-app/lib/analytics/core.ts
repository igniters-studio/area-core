import { Mixpanel } from 'mixpanel-react-native';

let instance: Promise<Mixpanel | null> | null = null;

function getInstance(): Promise<Mixpanel | null> {
  instance ??= Promise.resolve(new Mixpanel('token', false));
  return instance;
}

/** The one wrapper: every event goes through here. */
export function trackEvent(name: string, properties?: Record<string, string | number | boolean | undefined>): void {
  getInstance().then((mixpanel) => {
    mixpanel?.track(name, properties as Record<string, unknown> | undefined);
  });
}
