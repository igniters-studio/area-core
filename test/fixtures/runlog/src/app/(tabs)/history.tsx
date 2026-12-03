import analytics from '@react-native-firebase/analytics';
import { Text } from 'react-native';

export default function History() {
  void analytics().logScreenView({ screen_name: 'history' });
  return <Text>History</Text>;
}
