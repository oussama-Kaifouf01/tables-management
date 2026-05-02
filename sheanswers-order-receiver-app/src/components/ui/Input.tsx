import { useState } from 'react';
import { Text, TextInput, View, type TextInputProps, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, fontSize, radius } from '../../theme/tokens';

interface Props extends TextInputProps {
  label?: string;
  error?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

export function Input({ label, error, containerStyle, ...rest }: Props) {
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? colors.accent.red
    : focused
      ? colors.accent.amber
      : colors.border.default;

  return (
    <View style={containerStyle}>
      {label && (
        <Text
          style={{
            color: colors.text.secondary,
            fontSize: fontSize.xs,
            fontFamily: fonts.bodyMedium,
            marginBottom: 6,
            letterSpacing: 0.3,
          }}
        >
          {label}
        </Text>
      )}
      <TextInput
        placeholderTextColor={colors.text.muted}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[
          {
            backgroundColor: colors.bg.elevated,
            color: colors.text.primary,
            borderWidth: 1,
            borderColor,
            borderRadius: radius.md,
            paddingHorizontal: 14,
            height: 46,
            fontFamily: fonts.body,
            fontSize: fontSize.base,
          },
          rest.style,
        ]}
        {...rest}
      />
      {error && (
        <Text
          style={{
            color: colors.accent.red,
            fontSize: fontSize.xs,
            fontFamily: fonts.body,
            marginTop: 4,
          }}
        >
          {error}
        </Text>
      )}
    </View>
  );
}
