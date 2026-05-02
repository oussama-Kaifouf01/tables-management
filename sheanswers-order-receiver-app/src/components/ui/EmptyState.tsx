import { Text, View } from 'react-native';
import { colors, fonts, fontSize } from '../../theme/tokens';

interface Props {
  icon?: React.ReactNode;
  title: string;
  description?: string;
}

export function EmptyState({ icon, title, description }: Props) {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        paddingVertical: 64,
      }}
    >
      {icon && <View style={{ marginBottom: 16, opacity: 0.7 }}>{icon}</View>}
      <Text
        style={{
          color: colors.text.primary,
          fontFamily: fonts.display,
          fontSize: fontSize.lg,
          marginBottom: 6,
          textAlign: 'center',
        }}
      >
        {title}
      </Text>
      {description && (
        <Text
          style={{
            color: colors.text.secondary,
            fontFamily: fonts.body,
            fontSize: fontSize.sm,
            textAlign: 'center',
            lineHeight: 20,
          }}
        >
          {description}
        </Text>
      )}
    </View>
  );
}
