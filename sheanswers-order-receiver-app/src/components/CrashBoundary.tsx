import { Component, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { captureBoundaryError } from '../lib/diagnostics/crashReporter';
import { colors, fonts, fontSize, spacing } from '../theme/tokens';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class CrashBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
  };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    captureBoundaryError(error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: spacing.xl,
          backgroundColor: colors.bg.base,
        }}
      >
        <Text
          style={{
            color: colors.text.primary,
            fontFamily: fonts.display,
            fontSize: fontSize.xl,
            marginBottom: spacing.sm,
            textAlign: 'center',
          }}
        >
          Something went wrong
        </Text>
        <Text
          style={{
            color: colors.text.secondary,
            fontFamily: fonts.body,
            fontSize: fontSize.sm,
            lineHeight: 22,
            textAlign: 'center',
          }}
        >
          The error was saved to local diagnostics. Reopen the app and check Settings to review the latest crash log.
        </Text>
      </View>
    );
  }
}
