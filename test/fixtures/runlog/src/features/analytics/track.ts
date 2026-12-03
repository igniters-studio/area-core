import analytics from '@react-native-firebase/analytics';

export function trackEvent(name: string, params: Record<string, unknown>) {
  void analytics().logEvent(name, params);
}
