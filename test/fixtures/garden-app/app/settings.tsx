import { Pressable, Text } from 'react-native';

import { trackAccountLogout, trackReminderSnoozed } from '../lib/analytics';

export default function Settings() {
  return (
    <Pressable onPress={() => trackAccountLogout()} onLongPress={() => trackReminderSnoozed(4)}>
      <Text>Log out</Text>
    </Pressable>
  );
}
