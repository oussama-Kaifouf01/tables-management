import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Server, UtensilsCrossed } from 'lucide-react-native';
import { Screen } from '../components/ui/Screen';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { colors, fonts, fontSize, radius, spacing } from '../theme/tokens';
import { useLogin } from '../lib/hooks/useAuth';
import { getApiUrl } from '../lib/api/client';

const schema = z.object({
  identifier: z.string().min(1, 'Email is required'),
  password: z.string().min(1, 'Password is required'),
});

type FormValues = z.infer<typeof schema>;

export function LoginScreen() {
  const { login, isLoading, error } = useLogin();
  const [showPassword, setShowPassword] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: '', password: '' },
  });

  const onSubmit = async (data: FormValues) => {
    try {
      await login(data.identifier, data.password);
    } catch {
      // surfaced via `error`
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            padding: spacing.lg,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={{
              backgroundColor: colors.bg.surface,
              borderRadius: radius.xl,
              borderWidth: 1,
              borderColor: colors.border.subtle,
              padding: spacing.xl,
            }}
          >
            <View style={{ alignItems: 'center', marginBottom: spacing.xl }}>
              <View
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: radius.lg,
                  backgroundColor: colors.accent.amberDim,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: spacing.md,
                }}
              >
                <UtensilsCrossed color={colors.accent.amber} size={28} />
              </View>
              <Text
                style={{
                  color: colors.text.primary,
                  fontFamily: fonts.display,
                  fontSize: fontSize['2xl'],
                  marginBottom: 4,
                }}
              >
                SheAnswers Receiver
              </Text>
              <Text
                style={{
                  color: colors.text.secondary,
                  fontFamily: fonts.body,
                  fontSize: fontSize.sm,
                  textAlign: 'center',
                }}
              >
                Sign in to receive bookings & orders
              </Text>
            </View>

            <View style={{ gap: spacing.md }}>
              <Controller
                control={control}
                name="identifier"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Email"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder="you@restaurant.com"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    error={errors.identifier?.message}
                    editable={!isLoading}
                  />
                )}
              />

              <Controller
                control={control}
                name="password"
                render={({ field: { value, onChange, onBlur } }) => (
                  <View>
                    <Input
                      label="Password"
                      placeholder="Your password"
                      secureTextEntry={!showPassword}
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.password?.message}
                      editable={!isLoading}
                    />
                    <Pressable
                      onPress={() => setShowPassword((v) => !v)}
                      hitSlop={10}
                      style={{
                        position: 'absolute',
                        right: 14,
                        top: 36,
                        padding: 4,
                      }}
                    >
                      {showPassword ? (
                        <EyeOff color={colors.text.muted} size={18} />
                      ) : (
                        <Eye color={colors.text.muted} size={18} />
                      )}
                    </Pressable>
                  </View>
                )}
              />

              {error && (
                <View
                  style={{
                    backgroundColor: colors.accent.redDim,
                    borderRadius: radius.sm,
                    padding: 10,
                  }}
                >
                  <Text
                    style={{
                      color: colors.accent.red,
                      fontFamily: fonts.body,
                      fontSize: fontSize.xs,
                    }}
                  >
                    {error}
                  </Text>
                </View>
              )}

              <Button onPress={handleSubmit(onSubmit)} loading={isLoading} size="lg" fullWidth>
                Sign in
              </Button>

              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: spacing.sm,
                  padding: spacing.sm,
                  borderRadius: radius.md,
                  backgroundColor: colors.bg.elevated,
                  borderWidth: 1,
                  borderColor: colors.border.subtle,
                }}
              >
                <Server color={colors.text.muted} size={14} />
                <Text
                  style={{
                    color: colors.text.muted,
                    fontFamily: fonts.body,
                    fontSize: fontSize.xs,
                    flex: 1,
                  }}
                >
                  Server: {getApiUrl()}
                </Text>
              </View>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
