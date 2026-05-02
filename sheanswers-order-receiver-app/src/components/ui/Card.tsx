import { View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../../theme/tokens';

interface Props {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  padding?: number;
  elevated?: boolean;
}

export function Card({ children, style, padding = 16, elevated }: Props) {
  return (
    <View
      style={[
        {
          backgroundColor: elevated ? colors.bg.elevated : colors.bg.surface,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.border.subtle,
          padding,
          shadowColor: '#000000',
          shadowOpacity: 0.1,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 2,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}
