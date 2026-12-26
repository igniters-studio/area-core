import { Pressable, Text } from 'react-native';

import { trackAppLaunched, trackCareTipViewed, trackPlantListViewed, trackPlantWatered } from '../lib/analytics';

export default function Garden({ fromPush, isFirst, sorted }: { fromPush: boolean; isFirst: boolean; sorted: boolean }) {
  trackAppLaunched(fromPush ? 'push' : 'home_icon', isFirst);
  trackPlantListViewed(sorted);
  return (
    <Pressable onPress={() => trackPlantWatered('can')} onLongPress={() => trackCareTipViewed('soil')}>
      <Text>Water</Text>
    </Pressable>
  );
}
