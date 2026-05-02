import { Pressable, View } from 'react-native';
import { colors } from '../../theme/tokens';

interface Props {
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}

export function Switch({ value, onChange, disabled }: Props) {
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onChange(!value)}
      hitSlop={8}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <View
        style={{
          width: 46,
          height: 26,
          borderRadius: 13,
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: colors.border.default,
          backgroundColor: value ? colors.accent.amber : colors.bg.overlay,
        }}
      >
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: value ? colors.bg.surface : '#ffffff',
            transform: [{ translateX: value ? 22 : 2 }],
          }}
        />
      </View>
    </Pressable>
  );
}
