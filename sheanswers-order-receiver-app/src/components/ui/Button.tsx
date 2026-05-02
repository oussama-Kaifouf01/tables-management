import { Pressable, Text, View, ActivityIndicator, type StyleProp, type ViewStyle, type PressableProps } from 'react-native';
import { colors, radius, fonts, fontSize } from '../../theme/tokens';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'info' | 'violet';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface Props extends Omit<PressableProps, 'children' | 'style'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

const SIZE_PROPS: Record<ButtonSize, { height: number; paddingH: number; fontSize: number }> = {
  sm: { height: 38, paddingH: 14, fontSize: fontSize.xs },
  md: { height: 46, paddingH: 18, fontSize: fontSize.sm },
  lg: { height: 54, paddingH: 24, fontSize: fontSize.base },
};

function getColors(variant: ButtonVariant, pressed: boolean) {
  switch (variant) {
    case 'primary':
      return { bg: pressed ? '#d09a30' : colors.accent.amber, fg: colors.bg.surface, border: 'transparent' };
    case 'secondary':
      return {
        bg: pressed ? colors.bg.overlay : colors.bg.elevated,
        fg: colors.text.primary,
        border: pressed ? colors.border.strong : colors.border.default,
      };
    case 'ghost':
      return {
        bg: pressed ? colors.bg.elevated : 'transparent',
        fg: pressed ? colors.text.primary : colors.text.secondary,
        border: 'transparent',
      };
    case 'danger':
      return {
        bg: pressed ? 'rgba(192,97,74,0.25)' : colors.accent.redDim,
        fg: colors.accent.red,
        border: 'transparent',
      };
    case 'success':
      return {
        bg: pressed ? '#547b58' : colors.accent.green,
        fg: colors.bg.surface,
        border: 'transparent',
      };
    case 'info':
      return {
        bg: pressed ? '#446f9e' : colors.accent.blue,
        fg: colors.bg.surface,
        border: 'transparent',
      };
    case 'violet':
      return {
        bg: pressed ? '#7158b7' : colors.accent.violet,
        fg: colors.bg.surface,
        border: 'transparent',
      };
  }
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  fullWidth,
  children,
  style,
  ...rest
}: Props) {
  const sp = SIZE_PROPS[size];
  return (
    <Pressable
      disabled={disabled || loading}
      style={({ pressed }) => {
        const c = getColors(variant, pressed);
        return [
          {
            height: sp.height,
            paddingHorizontal: sp.paddingH,
            borderRadius: radius.md,
            backgroundColor: c.bg,
            borderWidth: 1,
            borderColor: c.border,
            alignItems: 'center',
            justifyContent: 'center',
            flexDirection: 'row',
            opacity: disabled ? 0.5 : 1,
            alignSelf: fullWidth ? 'stretch' : 'auto',
            shadowColor:
              variant === 'primary'
                ? colors.accent.amber
                : variant === 'success'
                  ? colors.accent.green
                  : variant === 'info'
                    ? colors.accent.blue
                    : variant === 'violet'
                      ? colors.accent.violet
                      : '#000000',
            shadowOpacity: variant === 'primary' || variant === 'success' || variant === 'info' || variant === 'violet' ? 0.1 : 0,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: 4 },
            elevation: variant === 'primary' || variant === 'success' || variant === 'info' || variant === 'violet' ? 2 : 0,
          } as ViewStyle,
          style,
        ];
      }}
      {...rest}
    >
      {({ pressed }) => {
        const c = getColors(variant, pressed);
        return (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {loading && <ActivityIndicator size="small" color={c.fg} />}
            <Text
              style={{
                color: c.fg,
                fontFamily: fonts.bodySemiBold,
                fontSize: sp.fontSize,
                letterSpacing: 0.2,
              }}
            >
              {children}
            </Text>
          </View>
        );
      }}
    </Pressable>
  );
}
