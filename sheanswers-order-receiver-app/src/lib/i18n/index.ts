import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, Platform } from 'react-native';
import en from './locales/en.json';
import fr from './locales/fr.json';
import ar from './locales/ar.json';
import es from './locales/es.json';

export type SupportedLanguage = 'en' | 'fr' | 'ar' | 'es';

export const SUPPORTED_LANGUAGES: SupportedLanguage[] = ['en', 'fr', 'ar', 'es'];
const RTL_LANGUAGES: SupportedLanguage[] = ['ar'];

export function isRTL(lang: SupportedLanguage): boolean {
  return RTL_LANGUAGES.includes(lang);
}

function detectDeviceLanguage(): SupportedLanguage {
  // Lazy-require so the JS bundle can still load even if the
  // expo-localization native module hasn't been built into the dev client yet.
  // After you rebuild the dev client (npx expo run:android --device),
  // the device locale will be picked up automatically.
  try {
    const ExpoLocalization = require('expo-localization');
    const code = ExpoLocalization?.getLocales?.()[0]?.languageCode?.toLowerCase();
    if (code && (SUPPORTED_LANGUAGES as string[]).includes(code)) {
      return code as SupportedLanguage;
    }
  } catch {
    // Native module missing — fall back to English.
  }
  return 'en';
}

export function applyRTL(lang: SupportedLanguage) {
  const shouldBeRTL = isRTL(lang);
  if (I18nManager.isRTL !== shouldBeRTL) {
    I18nManager.allowRTL(shouldBeRTL);
    I18nManager.forceRTL(shouldBeRTL);
    // A reload is required to fully apply RTL on Android.
    if (Platform.OS === 'android') {
      // Lazy-import to avoid a hard dependency at module init time.
      try {
        const Updates = require('expo-updates');
        if (typeof Updates?.reloadAsync === 'function') {
          Updates.reloadAsync();
        }
      } catch {
        // expo-updates not installed — caller should prompt user to restart.
      }
    }
  }
}

export async function initI18n(initialLanguage?: SupportedLanguage) {
  const lng = initialLanguage ?? detectDeviceLanguage();

  await i18n.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      fr: { translation: fr },
      ar: { translation: ar },
      es: { translation: es },
    },
    lng,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
    compatibilityJSON: 'v4',
  });

  return i18n;
}

export async function changeLanguage(lang: SupportedLanguage) {
  await i18n.changeLanguage(lang);
  applyRTL(lang);
}

export default i18n;
