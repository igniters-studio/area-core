import { useTracker } from 'acme-tracker';
import { Text } from 'react-native';

import { trackPaywallViewed, trackScreen } from '../lib/analytics';

export default function Settings() {
  const tracker = useTracker();
  trackScreen('settings');
  trackPaywallViewed('settings');
  tracker.track('settings_opened', { from: 'tab' });
  return <Text>Settings</Text>;
}
