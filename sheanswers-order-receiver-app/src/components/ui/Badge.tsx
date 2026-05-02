import { Text, View } from 'react-native';
import { fonts, fontSize, radius } from '../../theme/tokens';

interface Props {
  label: string;
  bg: string;
  fg: string;
  size?: 'sm' | 'md';
}

export function Badge({ label, bg, fg, size = 'sm' }: Props) {
  const paddingV = size === 'sm' ? 4 : 6;
  const paddingH = size === 'sm' ? 10 : 12;
  const fs = size === 'sm' ? fontSize.xs : fontSize.sm;
  return (
    <View
      style={{
        backgroundColor: bg,
        paddingVertical: paddingV,
        paddingHorizontal: paddingH,
        borderRadius: 999,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color: fg, fontFamily: fonts.bodySemiBold, fontSize: fs }}>{label}</Text>
    </View>
  );
}
