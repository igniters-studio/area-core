import { Pressable, Text } from 'react-native';

import { Ev } from '@/lib/analytics/constants';
import { analytics, trackEvent, trackExperiment, trackPaywallViewed, trackShoeAdded } from '@/lib/analytics';

export default function Home({ isFirst }: { isFirst: boolean }) {
  trackEvent(isFirst ? 'first_run' : 'app_opened', { ...(isFirst ? { cohort: 'new' } : {}) });
  trackExperiment('b');
  return (
    <Pressable
      onPress={() => {
        trackShoeAdded('acme', true);
        trackPaywallViewed('onboarding');
        analytics.log(Ev.Rated, { stars: 5 });
      }}
    >
      <Text>Home</Text>
    </Pressable>
  );
}
