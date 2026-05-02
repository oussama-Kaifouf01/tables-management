import { View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useSettingsStore } from '../../lib/store/settingsStore';
import { colors } from '../../theme/tokens';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  /**
   * Which sides should consume safe-area insets.
   *  - Screens inside the tab navigator use ['top'] so the tab bar
   *    handles the bottom inset itself.
   *  - Standalone screens (default) use ['top', 'bottom'] so content and
   *    footers never sit under the Android system nav bar.
   */
  edges?: readonly Edge[];
}

export function Screen({ children, style, padding = 0, edges = ['top', 'bottom'] }: Props) {
  const themeMode = useSettingsStore((s) => s.themeMode);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg.base }} edges={edges}>
      <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
      <View style={[{ flex: 1, padding, backgroundColor: colors.bg.base }, style]}>{children}</View>
    </SafeAreaView>
  );
}
