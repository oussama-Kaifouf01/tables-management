import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Radio } from 'lucide-react-native';
import { Card } from '../ui/Card';
import { Badge } from '../ui/Badge';
import { colors, fonts, fontSize, radius, spacing } from '../../theme/tokens';

interface QueueStat {
  label: string;
  value: string | number;
  tone?: 'default' | 'accent' | 'danger' | 'success';
}

interface QueueFilter {
  key: string;
  label: string;
  count: number;
}

interface Props {
  title: string;
  subtitle: string;
  socketConnected: boolean;
  stats: QueueStat[];
  filters: QueueFilter[];
  activeFilter: string;
  onFilterPress: (key: string) => void;
}

function getStatTone(tone: QueueStat['tone']) {
  switch (tone) {
    case 'accent':
      return { bg: colors.accent.amberDim, fg: colors.accent.amber };
    case 'danger':
      return { bg: colors.accent.redDim, fg: colors.accent.red };
    case 'success':
      return { bg: colors.accent.greenDim, fg: colors.accent.green };
    default:
      return { bg: colors.bg.elevated, fg: colors.text.primary };
  }
}

export function QueueHeader({
  title,
  subtitle,
  socketConnected,
  stats,
  filters,
  activeFilter,
  onFilterPress,
}: Props) {
  const { t } = useTranslation();
  return (
    <View style={{ marginBottom: spacing.lg, gap: spacing.md }}>
      <Card padding={spacing.lg}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: spacing.md,
            marginBottom: spacing.md,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                color: colors.text.primary,
                fontFamily: fonts.bodyBold,
                fontSize: 30,
                marginBottom: 4,
              }}
            >
              {title}
            </Text>
            <Text
              style={{
                color: colors.text.muted,
                fontFamily: fonts.bodyMedium,
                fontSize: fontSize.sm,
                lineHeight: 20,
              }}
            >
              {subtitle}
            </Text>
          </View>

          <Badge
            label={socketConnected ? t('bookings.header.live') : t('bookings.header.syncing')}
            bg={socketConnected ? colors.accent.greenDim : colors.accent.amberDim}
            fg={socketConnected ? colors.accent.green : colors.accent.amber}
            size="md"
          />
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Radio color={socketConnected ? colors.accent.green : colors.accent.amber} size={16} />
          <Text style={{ color: colors.text.secondary, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
            {socketConnected ? t('bookings.header.liveDetail') : t('bookings.header.syncingDetail')}
          </Text>
        </View>
      </Card>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {stats.map((stat) => {
          const tone = getStatTone(stat.tone);
          return (
            <View
              key={stat.label}
              style={{
                flex: 1,
                backgroundColor: tone.bg,
                borderRadius: radius.lg,
                paddingVertical: spacing.md,
                paddingHorizontal: spacing.md,
              }}
            >
              <Text
                style={{
                  color: tone.fg,
                  fontFamily: fonts.bodyBold,
                  fontSize: 26,
                  marginBottom: 2,
                }}
              >
                {stat.value}
              </Text>
              <Text style={{ color: colors.text.secondary, fontFamily: fonts.bodyMedium, fontSize: fontSize.xs }}>
                {stat.label}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {filters.map((filter) => {
          const active = filter.key === activeFilter;
          return (
            <Pressable
              key={filter.key}
              onPress={() => onFilterPress(filter.key)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                borderRadius: 999,
                paddingVertical: 12,
                paddingHorizontal: 16,
                backgroundColor: active ? colors.text.primary : colors.bg.surface,
                borderWidth: 1,
                borderColor: active ? colors.text.primary : colors.border.subtle,
              }}
            >
              <Text
                style={{
                  color: active ? colors.bg.surface : colors.text.secondary,
                  fontFamily: fonts.bodySemiBold,
                  fontSize: fontSize.base,
                }}
              >
                {filter.label}
              </Text>
              <View
                style={{
                  minWidth: 24,
                  height: 24,
                  borderRadius: 12,
                  paddingHorizontal: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active ? 'rgba(255,255,255,0.18)' : colors.bg.elevated,
                }}
              >
                <Text
                  style={{
                    color: active ? colors.bg.surface : colors.text.secondary,
                    fontFamily: fonts.bodySemiBold,
                    fontSize: fontSize.xs,
                  }}
                >
                  {filter.count}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
