import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { X, Printer } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { colors, fonts, fontSize, radius } from '../theme/tokens';
import { printPreviewBus } from '../lib/printer/previewAdapter';
import type { Receipt } from '../lib/format/receipt';
import { Button } from './ui/Button';

export function ReceiptPreview() {
  const { t } = useTranslation();
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  useEffect(() => {
    return printPreviewBus.subscribe((r) => setReceipt(r));
  }, []);

  if (!receipt) return null;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => setReceipt(null)}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.7)',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
        }}
      >
        <View
          style={{
            backgroundColor: colors.bg.surface,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.border.default,
            width: '100%',
            maxWidth: 420,
            maxHeight: '85%',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              padding: 16,
              borderBottomWidth: 1,
              borderBottomColor: colors.border.subtle,
              gap: 10,
            }}
          >
            <Printer color={colors.accent.amber} size={20} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text.primary, fontFamily: fonts.bodySemiBold, fontSize: fontSize.base }}>
                {t('receiptPreview.title')}
              </Text>
              <Text style={{ color: colors.text.muted, fontFamily: fonts.body, fontSize: fontSize.xs }}>
                {receipt.title}
              </Text>
            </View>
            <Pressable onPress={() => setReceipt(null)} hitSlop={10}>
              <X color={colors.text.secondary} size={22} />
            </Pressable>
          </View>

          <ScrollView
            style={{ backgroundColor: '#fff' }}
            contentContainerStyle={{ padding: 16 }}
          >
            {receipt.logoUrl && (
              <View style={{ alignItems: 'center', marginBottom: 12 }}>
                <Image
                  source={{ uri: receipt.logoUrl }}
                  style={{ width: 160, height: 60 }}
                  resizeMode="contain"
                />
              </View>
            )}
            {receipt.fulfillmentBanner ? (
              <View style={{ alignItems: 'center', marginBottom: 14 }}>
                <Image
                  source={{ uri: `data:image/png;base64,${receipt.fulfillmentBanner.iconBase64}` }}
                  style={{ width: 36, height: 36, marginBottom: 3 }}
                  resizeMode="contain"
                />
                <Text
                  style={{
                    fontFamily: fonts.bodyBold,
                    fontSize: 20,
                    lineHeight: 24,
                    color: '#000',
                  }}
                >
                  {receipt.fulfillmentBanner.label}
                </Text>
              </View>
            ) : null}
            <View>
              {receipt.lines.map((line, i) => {
                const style = receipt.lineStyles?.[i];
                const qrsForLine = (receipt.qrCodes ?? []).filter((qr) => qr.afterLineIndex === i);
                return (
                  <View key={i}>
                    <Text
                      style={{
                        fontFamily: fonts.mono,
                        fontSize: style?.fontSize ? 17 : 13,
                        lineHeight: style?.fontSize ? 21 : 16,
                        fontWeight: style?.bold ? '700' : '400',
                        color: '#000',
                      }}
                    >
                      {line || ' '}
                    </Text>
                    {qrsForLine.map((qr, qrIdx) => (
                      <View
                        key={qrIdx}
                        style={{ alignItems: 'center', marginVertical: 8 }}
                      >
                        <QRCode value={qr.data} size={100} ecl="M" />
                        {qr.caption ? (
                          <Text
                            style={{
                              fontFamily: fonts.mono,
                              fontSize: 11,
                              color: '#000',
                              marginTop: 4,
                              textAlign: 'center',
                            }}
                          >
                            {qr.caption}
                          </Text>
                        ) : null}
                      </View>
                    ))}
                  </View>
                );
              })}
            </View>
          </ScrollView>

          <View
            style={{
              padding: 16,
              borderTopWidth: 1,
              borderTopColor: colors.border.subtle,
              flexDirection: 'row',
              gap: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Button variant="secondary" fullWidth onPress={() => setReceipt(null)}>
                {t('common.close')}
              </Button>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
