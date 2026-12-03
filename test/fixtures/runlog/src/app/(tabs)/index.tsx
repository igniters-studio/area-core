import { Pressable, Text } from 'react-native';

import { trackEvent } from '../../features/analytics/track';

export default function Home() {
  return (
    <Pressable onPress={() => trackEvent('workout_saved', { workout_kind: 'run' })}>
      <Text>Log a run</Text>
    </Pressable>
  );
}
