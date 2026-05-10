import { memo, useCallback, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { colors, fonts, fontSize, radius } from '../../theme/tokens';

interface Props extends TextInputProps {
  label?: string;
  error?: string;
  containerStyle?: StyleProp<ViewStyle>;
}

function InputImpl({ label, error, containerStyle, onFocus, onBlur, style, ...rest }: Props) {
  const [focused, setFocused] = useState(false);

  const handleFocus = useCallback<NonNullable<TextInputProps['onFocus']>>(
    (e) => {
      setFocused(true);
      onFocus?.(e);
    },
    [onFocus],
  );

  const handleBlur = useCallback<NonNullable<TextInputProps['onBlur']>>(
    (e) => {
      setFocused(false);
      onBlur?.(e);
    },
    [onBlur],
  );

  const borderStyle = error ? styles.borderError : focused ? styles.borderFocused : styles.borderDefault;

  return (
    <View style={containerStyle}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        // Sensible defaults for low-end Android (SUNMI). The IME spends seconds
        // initialising the autocorrect dictionary on first focus when these are
        // on; callers can opt back in per-field if they really want them.
        autoCorrect={false}
        spellCheck={false}
        underlineColorAndroid="transparent"
        placeholderTextColor={colors.text.muted}
        {...rest}
        onFocus={handleFocus}
        onBlur={handleBlur}
        style={[styles.input, borderStyle, style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export const Input = memo(InputImpl);

const styles = StyleSheet.create({
  label: {
    color: colors.text.secondary,
    fontSize: fontSize.xs,
    fontFamily: fonts.bodyMedium,
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  input: {
    backgroundColor: colors.bg.elevated,
    color: colors.text.primary,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    height: 46,
    fontFamily: fonts.body,
    fontSize: fontSize.base,
  },
  borderDefault: { borderColor: colors.border.default },
  borderFocused: { borderColor: colors.accent.amber },
  borderError: { borderColor: colors.accent.red },
  error: {
    color: colors.accent.red,
    fontSize: fontSize.xs,
    fontFamily: fonts.body,
    marginTop: 4,
  },
});
