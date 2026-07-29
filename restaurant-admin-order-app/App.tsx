import AsyncStorage from '@react-native-async-storage/async-storage';
import { PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  History,
  LogOut,
  Mic,
  Minus,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  UtensilsCrossed,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AssistantWidget } from './AssistantWidget';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://api.sheanswers.com').replace(/\/+$/, '');
const DEFAULT_RESTAURANT_SLUG = process.env.EXPO_PUBLIC_RESTAURANT_SLUG?.trim() || '';
const SESSION_KEY = 'restaurant-admin-order-session-v1';
const PREFERENCES_KEY = 'restaurant-admin-order-preferences-v1';
const KEYBOARD_BEHAVIOR = Platform.OS === 'ios' ? 'padding' : 'height';

const colors = {
  bg: '#0f0d0b',
  surface: '#1a1714',
  elevated: '#231f1b',
  overlay: '#2d2823',
  border: 'rgba(255,255,255,0.10)',
  borderStrong: 'rgba(255,255,255,0.18)',
  text: '#f0ebe4',
  secondary: '#a89e93',
  muted: '#6b6259',
  amber: '#e8a838',
  amberDim: 'rgba(232,168,56,0.15)',
  green: '#7a9e7e',
  greenDim: 'rgba(122,158,126,0.15)',
  red: '#c0614a',
  redDim: 'rgba(192,97,74,0.15)',
  blue: '#6b9fd4',
  blueDim: 'rgba(107,159,212,0.18)',
};

const fonts = {
  display: 'PlusJakartaSans_700Bold',
  body: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semi: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
};

const DEFAULT_PREFERENCES: AdminPreferences = {
  defaultGuestName: 'Walk-in guest',
  defaultGuestPhone: '0000000000',
};

type Screen = 'menu' | 'create-order' | 'history' | 'edit-menu' | 'settings';
type OrderStep = 1 | 2 | 3 | 4;
type MenuStage = 'categories' | 'items';

type Session = {
  token: string;
  userEmail: string;
  restaurant: Restaurant;
};

type Restaurant = {
  documentId: string;
  name: string;
  slug: string;
  currency?: string | null;
};

type AdminPreferences = {
  defaultGuestName: string;
  defaultGuestPhone: string;
};

type MenuVariant = {
  documentId: string;
  name: string;
  priceDelta?: number | string | null;
  isAvailable?: boolean | null;
};

type MenuModifier = {
  id?: number;
  documentId?: string;
  menuItemDocumentId?: string;
  name: string;
  priceDelta?: number | string | null;
  isAvailable?: boolean | null;
};

type SelectedOption = {
  name: string;
  group?: string;
  priceDelta?: number;
  quantity?: number;
  menuItemDocumentId?: string;
  notes?: string;
};

type MenuItem = {
  id?: number;
  documentId: string;
  name: string;
  description?: string | null;
  basePrice: number | string;
  isAvailable?: boolean;
  category?: { name?: string | null; documentId?: string | null } | null;
  variants?: MenuVariant[];
  modifiers?: MenuModifier[];
  orderRole?: 'standalone' | 'child_only';
  extraAppliesToCategories?: string[] | null;
  extraAppliesToItems?: string[] | null;
};

type CartLine = {
  id: string;
  menuItem: MenuItem;
  variant?: MenuVariant | null;
  selectedOptions: SelectedOption[];
  quantity: number;
  notes: string;
};

type OptionDraft =
  | { mode: 'add'; item: MenuItem }
  | { mode: 'edit'; line: CartLine }
  | null;

type ChoiceGroup = {
  title: string;
  options: SelectedOption[];
  required: boolean;
};

type CustomerOrder = {
  documentId: string;
  date: string;
  time: string;
  status: string;
  fulfillmentMethod?: 'pickup' | 'delivery';
  asap?: boolean;
  comment?: string | null;
  guest?: { name?: string | null; phone?: string | null };
  preOrderItems?: Array<{
    quantity: number;
    notes?: string | null;
    menuItem?: { name?: string | null; basePrice?: number | string | null } | null;
    variant?: { name?: string | null; priceDelta?: number | string | null } | null;
    selectedOptions?: SelectedOption[] | string | null;
  }>;
};

class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function toQuery(params: Record<string, unknown>, prefix?: string): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    const fullKey = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) {
      value.forEach((item, index) => parts.push(toQuery({ [index]: item }, fullKey)));
    } else if (typeof value === 'object') {
      parts.push(toQuery(value as Record<string, unknown>, fullKey));
    } else {
      parts.push(`${encodeURIComponent(fullKey)}=${encodeURIComponent(String(value))}`);
    }
  }
  return parts.filter(Boolean).join('&');
}

async function apiFetch<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string; query?: Record<string, unknown>; noAuth?: boolean } = {},
): Promise<T> {
  const query = options.query ? toQuery(options.query) : '';
  const res = await fetch(`${API_URL}${path}${query ? `?${query}` : ''}`, {
    method: options.method ?? 'GET',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.token && !options.noAuth ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    throw new ApiError(json?.error?.message ?? json?.message ?? `${res.status} ${res.statusText}`, res.status);
  }
  return json as T;
}

function money(value: number | string | null | undefined, currency = 'EUR') {
  const amount = Number(value ?? 0);
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

function todayParts() {
  const now = new Date();
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return { date, time };
}

function normalizePreferences(value: unknown): AdminPreferences {
  const raw = value && typeof value === 'object' ? value as Partial<AdminPreferences> : {};
  return {
    defaultGuestName: raw.defaultGuestName?.trim() || DEFAULT_PREFERENCES.defaultGuestName,
    defaultGuestPhone: raw.defaultGuestPhone?.trim() || DEFAULT_PREFERENCES.defaultGuestPhone,
  };
}

function selectedOptionTotal(selectedOptions: SelectedOption[] | unknown) {
  if (!Array.isArray(selectedOptions)) return 0;
  return selectedOptions.reduce((sum, option) => {
    const quantity = Math.max(1, Number((option as SelectedOption).quantity) || 1);
    const priceDelta = Number((option as SelectedOption).priceDelta ?? 0);
    return sum + (Number.isFinite(priceDelta) ? priceDelta * quantity : 0);
  }, 0);
}

function baseUnitPrice(line: CartLine) {
  return Number(line.menuItem.basePrice ?? 0) + Number(line.variant?.priceDelta ?? 0);
}

function unitPrice(line: CartLine) {
  return baseUnitPrice(line) + selectedOptionTotal(line.selectedOptions);
}

function totalCart(cart: CartLine[]) {
  return cart.reduce((sum, line) => sum + unitPrice(line) * line.quantity, 0);
}

function categoryName(item: MenuItem) {
  return item.category?.name?.trim() || 'Uncategorized';
}

function optionKey(option: SelectedOption | undefined) {
  if (!option) return '';
  return [
    option.group ?? '',
    option.name,
    option.menuItemDocumentId ?? '',
    Number(option.priceDelta ?? 0),
  ].join(':');
}

function cartLineId(item: MenuItem, variant?: MenuVariant | null, selectedOptions: SelectedOption[] = []) {
  const optionsKey = selectedOptions.map(optionKey).sort().join('|');
  return `${item.documentId}:${variant?.documentId ?? 'base'}:${optionsKey || 'no-options'}`;
}

function availableVariants(item: MenuItem) {
  return (item.variants ?? []).filter((variant) => variant.isAvailable !== false);
}

function availableModifiers(item: MenuItem) {
  return (item.modifiers ?? []).filter((modifier) => modifier.isAvailable !== false && modifier.name?.trim());
}

function splitOptionName(name: string) {
  const [maybeGroup, ...rest] = name.split(':');
  const optionName = rest.join(':').trim();
  return optionName ? { group: maybeGroup.trim(), name: optionName } : { group: undefined, name: name.trim() };
}

function modifierToSelectedOption(modifier: MenuModifier): SelectedOption {
  const parsed = splitOptionName(modifier.name);
  const priceDelta = Number(modifier.priceDelta ?? 0);
  return {
    name: parsed.name,
    ...(parsed.group ? { group: parsed.group } : {}),
    ...(Number.isFinite(priceDelta) && priceDelta !== 0 ? { priceDelta } : {}),
    ...(modifier.menuItemDocumentId ? { menuItemDocumentId: modifier.menuItemDocumentId } : {}),
  };
}

function groupedModifiers(item: MenuItem) {
  const groups = new Map<string, SelectedOption[]>();
  const extras: SelectedOption[] = [];
  for (const modifier of availableModifiers(item)) {
    const option = modifierToSelectedOption(modifier);
    if (option.group) groups.set(option.group, [...(groups.get(option.group) ?? []), option]);
    else extras.push(option);
  }
  return { groups: Array.from(groups.entries()).map(([title, options]) => ({ title, options })), extras };
}

function looksLikeRequiredUngroupedChoice(item: MenuItem, options: SelectedOption[]) {
  if (options.length <= 1) return false;
  const lowerName = item.name.toLowerCase();
  const dealLike = /\b(deal|meal|combo|bundle|for\s+\d+|double\s+up)\b/.test(lowerName);
  const allIncluded = options.every((option) => Number(option.priceDelta ?? 0) === 0);
  const mostlyChoices = options.filter((option) => !/^(add|extra|remove|no |without)\b/i.test(option.name.trim())).length >= Math.ceil(options.length * 0.8);
  return dealLike && allIncluded && mostlyChoices;
}

function choiceTitleForItem(item: MenuItem) {
  const lowerName = item.name.toLowerCase();
  if (lowerName.includes('pizza')) return 'Pizza';
  if (lowerName.includes('pasta')) return 'Pasta';
  return 'Choice';
}

function choiceConfig(item: MenuItem): { requiredGroups: ChoiceGroup[]; extras: SelectedOption[] } {
  const { groups, extras } = groupedModifiers(item);
  const requiredGroups = groups.map((group) => ({ ...group, required: true }));
  if (looksLikeRequiredUngroupedChoice(item, extras)) {
    return {
      requiredGroups: [...requiredGroups, { title: choiceTitleForItem(item), options: extras, required: true }],
      extras: [],
    };
  }
  return { requiredGroups, extras };
}

function sameChoice(a: SelectedOption, b: SelectedOption) {
  return a.name === b.name
    && (a.menuItemDocumentId ?? '') === (b.menuItemDocumentId ?? '')
    && Number(a.priceDelta ?? 0) === Number(b.priceDelta ?? 0);
}

function itemSupportsOptions(item: MenuItem) {
  const variants = availableVariants(item);
  const { requiredGroups, extras } = choiceConfig(item);
  return variants.length > 0 || requiredGroups.length > 0 || extras.length > 0;
}

function requiredChoiceError(item: MenuItem, selectedOptions: SelectedOption[]) {
  const { requiredGroups } = choiceConfig(item);
  for (const group of requiredGroups) {
    const selected = selectedOptions.filter((option) => (option.group === group.title || !option.group) && group.options.some((candidate) => sameChoice(candidate, option)));
    if (selected.length !== 1) return `${item.name} requires exactly one selection for ${group.title}.`;
  }
  return null;
}

function selectedOptionLabel(option: SelectedOption, currency: string) {
  const quantity = Math.max(1, Number(option.quantity) || 1);
  const priceDelta = Number(option.priceDelta ?? 0);
  const price = Number.isFinite(priceDelta) && priceDelta !== 0 ? ` ${priceDelta > 0 ? '+' : ''}${money(priceDelta * quantity, currency)}` : '';
  return `${option.group ? `${option.group}: ` : ''}${quantity > 1 ? `${quantity}x ` : ''}${option.name}${price}`;
}

function normalizeOrderSelectedOptions(input: SelectedOption[] | string | null | undefined): SelectedOption[] {
  if (typeof input === 'string' && input.trim()) {
    try {
      return normalizeOrderSelectedOptions(JSON.parse(input));
    } catch {
      return [];
    }
  }
  if (!Array.isArray(input)) return [];
  return input
    .map((option: any) => {
      const name = String(option?.name ?? option?.label ?? option?.menuItemName ?? '').trim();
      if (!name) return null;
      const quantity = Math.max(1, Number(option.quantity) || 1);
      const priceDelta = Number(option.priceDelta ?? 0);
      return {
        name,
        ...(quantity !== 1 ? { quantity } : {}),
        ...(typeof option.group === 'string' && option.group.trim() ? { group: option.group.trim() } : {}),
        ...(typeof option.menuItemDocumentId === 'string' && option.menuItemDocumentId.trim() ? { menuItemDocumentId: option.menuItemDocumentId.trim() } : {}),
        ...(Number.isFinite(priceDelta) && priceDelta !== 0 ? { priceDelta } : {}),
        ...(typeof option.notes === 'string' && option.notes.trim() ? { notes: option.notes.trim() } : {}),
      } satisfies SelectedOption;
    })
    .filter(Boolean) as SelectedOption[];
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [preferences, setPreferences] = useState<AdminPreferences>(DEFAULT_PREFERENCES);
  const [booting, setBooting] = useState(true);
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });

  useEffect(() => {
    Promise.all([AsyncStorage.getItem(SESSION_KEY), AsyncStorage.getItem(PREFERENCES_KEY)])
      .then(([rawSession, rawPreferences]) => {
        if (rawSession) setSession(JSON.parse(rawSession));
        if (rawPreferences) setPreferences(normalizePreferences(JSON.parse(rawPreferences)));
      })
      .finally(() => setBooting(false));
  }, []);

  const saveSession = useCallback(async (next: Session | null) => {
    setSession(next);
    if (next) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(SESSION_KEY);
  }, []);

  const savePreferences = useCallback(async (next: AdminPreferences) => {
    const normalized = normalizePreferences(next);
    setPreferences(normalized);
    await AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify(normalized));
  }, []);

  if (booting || (!fontsLoaded && !fontError)) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <ActivityIndicator color={colors.amber} />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {session ? (
        <AdminApp session={session} preferences={preferences} onSavePreferences={savePreferences} onLogout={() => saveSession(null)} />
      ) : (
        <LoginScreen onLogin={saveSession} />
      )}
    </SafeAreaProvider>
  );
}

function LoginScreen({ onLogin }: { onLogin: (session: Session) => Promise<void> }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit() {
    if (!identifier.trim() || !password) {
      Alert.alert('Missing login', 'Enter your email and password.');
      return;
    }

    setLoading(true);
    try {
      const auth = await apiFetch<{ jwt: string; user: { email?: string } }>('/api/auth/local', {
        method: 'POST',
        noAuth: true,
        body: { identifier: identifier.trim(), password },
      });
      const restaurantsRes = await apiFetch<{ data: Restaurant[] }>('/api/restaurants/me', { token: auth.jwt });
      const restaurant =
        restaurantsRes.data.find((row) => (DEFAULT_RESTAURANT_SLUG ? row.slug === DEFAULT_RESTAURANT_SLUG : true)) ?? restaurantsRes.data[0];

      if (!restaurant) throw new Error('No restaurant is linked to this admin account.');
      await onLogin({ token: auth.jwt, userEmail: auth.user.email ?? identifier.trim(), restaurant });
    } catch (error) {
      Alert.alert('Login failed', error instanceof Error ? error.message : 'Could not sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={KEYBOARD_BEHAVIOR} style={styles.keyboard}>
        <ScrollView contentContainerStyle={styles.loginContent} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
          <View style={styles.loginCard}>
            <View style={styles.logoBox}>
              <UtensilsCrossed color={colors.amber} size={30} />
            </View>
            <Text style={styles.loginTitle}>Admin Orders</Text>
            <Text style={styles.loginSubtitle}>Create collection orders for the kitchen receiver.</Text>
            <View style={styles.stack}>
              <Field label="Email" value={identifier} onChangeText={setIdentifier} autoCapitalize="none" keyboardType="email-address" />
              <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry />
              <PrimaryButton disabled={loading} label={loading ? 'Signing in...' : 'Login'} onPress={submit} />
              <Text style={styles.serverText}>Server: {API_URL}</Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AdminApp({
  session,
  preferences,
  onSavePreferences,
  onLogout,
}: {
  session: Session;
  preferences: AdminPreferences;
  onSavePreferences: (preferences: AdminPreferences) => Promise<void>;
  onLogout: () => void;
}) {
  const [screen, setScreen] = useState<Screen>('menu');

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView behavior={KEYBOARD_BEHAVIOR} style={styles.flex}>
        <View style={styles.appHeader}>
          <View style={styles.headerTitleWrap}>
            <Text style={styles.restaurantName}>{session.restaurant.name}</Text>
            <Text style={styles.headerMeta}>{screen === 'menu' ? 'Admin console' : screenTitle(screen)}</Text>
          </View>
          {screen === 'menu' ? (
            <IconButton label="Logout" icon={<LogOut color={colors.secondary} size={18} />} onPress={onLogout} />
          ) : (
            <IconButton label="Back" icon={<ArrowLeft color={colors.text} size={18} />} onPress={() => setScreen('menu')} />
          )}
        </View>

        {screen === 'menu' && <MainMenu onSelect={setScreen} />}
        {screen === 'create-order' && <CreateOrderScreen session={session} preferences={preferences} />}
        {screen === 'history' && <HistoryScreen session={session} />}
        {screen === 'edit-menu' && <EditMenuScreen session={session} />}
        {screen === 'settings' && <SettingsScreen preferences={preferences} onSave={onSavePreferences} />}
        <AssistantWidget session={session} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function screenTitle(screen: Screen) {
  if (screen === 'create-order') return 'Create order';
  if (screen === 'history') return 'Order history';
  if (screen === 'edit-menu') return 'Edit menu';
  if (screen === 'settings') return 'Settings';
  return 'Admin console';
}

function MainMenu({ onSelect }: { onSelect: (screen: Screen) => void }) {
  return (
    <ScrollView contentContainerStyle={styles.pageContent} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
      <View style={styles.heroBand}>
        <View style={styles.heroIcon}>
          <ShoppingBag color={colors.amber} size={28} />
        </View>
        <Text style={styles.heroTitle}>Take an order</Text>
        <Text style={styles.heroCopy}>A focused ordering flow for staff-created collection orders. Sent orders ring the Sunmi receiver.</Text>
        <PrimaryButton label="Create order" onPress={() => onSelect('create-order')} icon={<Plus color={colors.bg} size={18} />} />
      </View>

      <View style={styles.menuGrid}>
        <DashboardTile
          icon={<History color={colors.blue} size={22} />}
          title="History"
          subtitle="Recent customer and admin orders"
          onPress={() => onSelect('history')}
        />
        <DashboardTile
          icon={<Pencil color={colors.green} size={22} />}
          title="Edit menu"
          subtitle="Availability and quick price edits"
          onPress={() => onSelect('edit-menu')}
        />
        <DashboardTile
          icon={<Settings color={colors.amber} size={22} />}
          title="Settings"
          subtitle="Default customer details for quick orders"
          onPress={() => onSelect('settings')}
        />
      </View>
    </ScrollView>
  );
}

function SettingsScreen({ preferences, onSave }: { preferences: AdminPreferences; onSave: (preferences: AdminPreferences) => Promise<void> }) {
  const [defaultGuestName, setDefaultGuestName] = useState(preferences.defaultGuestName);
  const [defaultGuestPhone, setDefaultGuestPhone] = useState(preferences.defaultGuestPhone);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDefaultGuestName(preferences.defaultGuestName);
    setDefaultGuestPhone(preferences.defaultGuestPhone);
  }, [preferences.defaultGuestName, preferences.defaultGuestPhone]);

  async function save() {
    const next = normalizePreferences({ defaultGuestName, defaultGuestPhone });
    if (!next.defaultGuestName.trim() || !next.defaultGuestPhone.trim()) {
      Alert.alert('Missing defaults', 'Default customer name and phone are required.');
      return;
    }

    setSaving(true);
    try {
      await onSave(next);
      Alert.alert('Settings saved', 'New orders will start with these customer details.');
    } catch (error) {
      Alert.alert('Save failed', error instanceof Error ? error.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.pageContent} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
      <SectionIntro icon={<Settings color={colors.amber} size={20} />} title="Order defaults" body="Set the customer details used when staff start a new quick order." />
      <View style={styles.panel}>
        <Field label="Default customer name" value={defaultGuestName} onChangeText={setDefaultGuestName} />
        <Field label="Default phone" value={defaultGuestPhone} onChangeText={setDefaultGuestPhone} keyboardType="phone-pad" />
      </View>
      <PrimaryButton label={saving ? 'Saving...' : 'Save defaults'} disabled={saving} onPress={save} />
    </ScrollView>
  );
}

function CreateOrderScreen({ session, preferences }: { session: Session; preferences: AdminPreferences }) {
  const [step, setStep] = useState<OrderStep>(1);
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [query, setQuery] = useState('');
  const [menuStage, setMenuStage] = useState<MenuStage>('categories');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [optionDraft, setOptionDraft] = useState<OptionDraft>(null);
  const [guestName, setGuestName] = useState(preferences.defaultGuestName);
  const [guestPhone, setGuestPhone] = useState(preferences.defaultGuestPhone);
  const [orderNote, setOrderNote] = useState('');
  const [asap, setAsap] = useState(true);
  const [date, setDate] = useState(() => todayParts().date);
  const [time, setTime] = useState(() => todayParts().time);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const currency = session.restaurant.currency ?? 'EUR';
  const activeCart = useMemo(() => cart.filter((line) => line.quantity > 0), [cart]);

  const loadMenu = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ data: MenuItem[] }>('/api/public/menu', {
        noAuth: true,
        query: { slug: session.restaurant.slug },
      });
      setMenu(res.data ?? []);
    } catch (error) {
      Alert.alert('Menu failed', error instanceof Error ? error.message : 'Could not load menu.');
    } finally {
      setLoading(false);
    }
  }, [session.restaurant.slug]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    if (activeCart.length > 0 || step !== 1) return;
    setGuestName(preferences.defaultGuestName);
    setGuestPhone(preferences.defaultGuestPhone);
  }, [activeCart.length, preferences.defaultGuestName, preferences.defaultGuestPhone, step]);

  const orderableMenu = useMemo(() => menu.filter((item) => item.orderRole !== 'child_only'), [menu]);

  const groupedMenu = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const rows = orderableMenu.filter((item) => {
      if (selectedCategory !== 'All' && categoryName(item) !== selectedCategory) return false;
      if (!normalizedQuery) return true;
      return `${item.name} ${item.description ?? ''} ${categoryName(item)}`.toLowerCase().includes(normalizedQuery);
    });
    const groups = new Map<string, MenuItem[]>();
    for (const item of rows) {
      const key = categoryName(item);
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return Array.from(groups.entries()).map(([title, items]) => ({ title, items }));
  }, [orderableMenu, query, selectedCategory]);

  const itemQuantities = useMemo(() => {
    const quantities: Record<string, number> = {};
    for (const line of cart) {
      quantities[line.menuItem.documentId] = (quantities[line.menuItem.documentId] ?? 0) + line.quantity;
    }
    return quantities;
  }, [cart]);

  const categoryCards = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of orderableMenu) {
      const name = categoryName(item);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const cards = Array.from(counts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, count]) => ({
        name,
        count,
        quantity: activeCart.reduce((sum, line) => (categoryName(line.menuItem) === name ? sum + line.quantity : sum), 0),
      }));
    return [
      { name: 'All', count: orderableMenu.length, quantity: activeCart.reduce((sum, line) => sum + line.quantity, 0) },
      ...cards,
    ];
  }, [activeCart, orderableMenu]);

  function openCategory(category: string) {
    setSelectedCategory(category);
    setQuery('');
    setMenuStage('items');
  }

  function backToCategories() {
    setQuery('');
    setMenuStage('categories');
  }

  function addLine(item: MenuItem, variant?: MenuVariant | null, selectedOptions: SelectedOption[] = []) {
    const error = requiredChoiceError(item, selectedOptions);
    if (error) {
      Alert.alert('Choose required options', error);
      setOptionDraft({ mode: 'add', item });
      return;
    }
    const id = cartLineId(item, variant, selectedOptions);
    setCart((current) => {
      const existing = current.find((line) => line.id === id);
      if (existing) return current.map((line) => (line.id === id ? { ...line, quantity: line.quantity + 1 } : line));
      return [...current, { id, menuItem: item, variant: variant ?? null, selectedOptions, quantity: 1, notes: '' }];
    });
  }

  function startAdd(item: MenuItem) {
    const variants = availableVariants(item);
    const { requiredGroups } = choiceConfig(item);
    if (variants.length > 0 || requiredGroups.length > 0) setOptionDraft({ mode: 'add', item });
    else addLine(item, null, []);
  }

  function startCustomize(item: MenuItem) {
    const existingLine = [...cart].reverse().find((line) => line.menuItem.documentId === item.documentId && line.quantity > 0);
    if (existingLine) setOptionDraft({ mode: 'edit', line: existingLine });
    else setOptionDraft({ mode: 'add', item });
  }

  function decreaseItem(item: MenuItem) {
    setCart((current) => {
      const index = [...current].reverse().findIndex((line) => line.menuItem.documentId === item.documentId);
      if (index < 0) return current;
      const targetIndex = current.length - 1 - index;
      const target = current[targetIndex];
      if (!target) return current;
      if (target.quantity <= 1) return current.map((line, rowIndex) => (rowIndex === targetIndex ? { ...line, quantity: 0 } : line));
      return current.map((line, rowIndex) => (rowIndex === targetIndex ? { ...line, quantity: line.quantity - 1 } : line));
    });
  }

  function supportsOptions(item: MenuItem) {
    return itemSupportsOptions(item);
  }

  function optionsLabel(item: MenuItem, quantity = 0) {
    if (quantity > 0) return 'Edit';
    const { requiredGroups, extras } = choiceConfig(item);
    if (requiredGroups.length > 0) return 'Choose';
    return extras.length > 0 ? 'Extras' : 'Options';
  }

  function changeQty(id: string, delta: number) {
    setCart((current) => current.map((line) => (line.id === id ? { ...line, quantity: Math.max(0, line.quantity + delta) } : line)));
  }

  function updateLineNote(id: string, notes: string) {
    setCart((current) => current.map((line) => (line.id === id ? { ...line, notes } : line)));
  }

  function removeLine(id: string) {
    setCart((current) => current.filter((line) => line.id !== id));
  }

  function editLineOptions(id: string, variant: MenuVariant | null, selectedOptions: SelectedOption[]) {
    const currentLine = cart.find((line) => line.id === id);
    if (!currentLine) return;
    const error = requiredChoiceError(currentLine.menuItem, selectedOptions);
    if (error) {
      Alert.alert('Choose required options', error);
      return;
    }
    const nextId = cartLineId(currentLine.menuItem, variant, selectedOptions);
    setCart((current) => {
      const updatedLine = { ...currentLine, id: nextId, variant: variant ?? null, selectedOptions };
      const withoutCurrent = current.filter((line) => line.id !== id);
      const duplicate = withoutCurrent.find((line) => line.id === nextId);
      if (duplicate) {
        return withoutCurrent.map((line) => (
          line.id === nextId
            ? { ...line, quantity: line.quantity + updatedLine.quantity, notes: [line.notes, updatedLine.notes].filter(Boolean).join(' / ') }
            : line
        ));
      }
      return [...withoutCurrent, updatedLine];
    });
    setOptionDraft(null);
  }

  function cartValidationError() {
    for (const line of activeCart) {
      if (line.menuItem.orderRole === 'child_only') return `${line.menuItem.name} must be selected as an option under a parent item.`;
      const error = requiredChoiceError(line.menuItem, line.selectedOptions);
      if (error) return error;
    }
    return null;
  }

  function canContinue() {
    if (step === 1 || step === 2) return activeCart.length > 0;
    if (step === 3) return guestName.trim().length > 0 && guestPhone.trim().length > 0 && (asap || (date.trim().length > 0 && time.trim().length > 0));
    return activeCart.length > 0;
  }

  function nextStep() {
    if (!canContinue()) {
      Alert.alert('Missing details', step <= 2 ? 'Add at least one item.' : 'Complete customer and schedule details.');
      return;
    }
    const validationError = cartValidationError();
    if (validationError) {
      Alert.alert('Fix item options', validationError);
      setStep(1);
      return;
    }
    setStep((current) => Math.min(4, current + 1) as OrderStep);
  }

  async function submitOrder() {
    if (!canContinue()) return;
    const validationError = cartValidationError();
    if (validationError) {
      Alert.alert('Fix item options', validationError);
      return;
    }

    const now = todayParts();
    setSubmitting(true);
    try {
      const res = await apiFetch<{ data: { documentId: string } }>('/api/public/orders', {
        method: 'POST',
        noAuth: true,
        body: {
          restaurantSlug: session.restaurant.slug,
          acceptedTerms: true,
          bookingKind: 'order',
          source: 'admin_app',
          fulfillmentMethod: 'pickup',
          asap,
          date: asap ? now.date : date.trim(),
          time: asap ? now.time : time.trim(),
          people: 1,
          guestName: guestName.trim(),
          guestPhone: guestPhone.trim(),
          message: orderNote.trim() || 'Created from admin app',
          preOrderItems: activeCart.map((line) => ({
            menuItemDocumentId: line.menuItem.documentId,
            variantDocumentId: line.variant?.documentId,
            quantity: line.quantity,
            notes: line.notes.trim() || undefined,
            selectedOptions: line.selectedOptions,
            course: 'main',
          })),
        },
      });
      setCart([]);
      setStep(1);
      setMenuStage('categories');
      setQuery('');
      setOrderNote('');
      setGuestName(preferences.defaultGuestName);
      setGuestPhone(preferences.defaultGuestPhone);
      Alert.alert('Order sent', `The receiver should ring for order ${res.data.documentId}.`);
    } catch (error) {
      Alert.alert('Order failed', error instanceof Error ? error.message : 'Could not create order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.flex}>
      <StepHeader step={step} cartCount={cart.reduce((sum, line) => sum + line.quantity, 0)} total={money(totalCart(cart), currency)} />
      <View style={styles.flex}>
        {step === 1 && (
          <ScrollView
            contentContainerStyle={styles.pageContent}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            refreshControl={<RefreshControl refreshing={loading} onRefresh={loadMenu} tintColor={colors.amber} />}
          >
            {menuStage === 'categories' ? (
              <>
                <SectionIntro icon={<UtensilsCrossed color={colors.amber} size={20} />} title="1.1 Category" body="Pick a category first. You can come back here anytime." />
                {loading ? (
                  <ActivityIndicator color={colors.amber} style={{ marginTop: 24 }} />
                ) : categoryCards.length === 0 ? (
                  <EmptyState title="No categories found" body="Refresh the menu or check item availability." />
                ) : (
                  <View style={styles.categoryGrid}>
                    {categoryCards.map((category) => (
                      <CategoryCard key={category.name} category={category} onPress={() => openCategory(category.name)} />
                    ))}
                  </View>
                )}
              </>
            ) : (
              <>
                <View style={styles.menuSubHeader}>
                  <SecondaryButton label="Categories" onPress={backToCategories} />
                  <View style={styles.flex}>
                    <Text style={styles.groupTitle}>1.2 Menu items</Text>
                    <Text style={styles.itemTitle}>{selectedCategory === 'All' ? 'All categories' : selectedCategory}</Text>
                  </View>
                </View>
                <SearchBox value={query} onChangeText={setQuery} placeholder={`Search ${selectedCategory === 'All' ? 'menu' : selectedCategory}`} showVoiceButton />
                {loading ? (
                  <ActivityIndicator color={colors.amber} style={{ marginTop: 24 }} />
                ) : groupedMenu.length === 0 ? (
                  <EmptyState title="No items found" body="Try a different search or go back to categories." />
                ) : (
                  groupedMenu.map((group) => (
                    <View key={group.title} style={styles.groupBlock}>
                      {selectedCategory === 'All' ? <Text style={styles.groupTitle}>{group.title}</Text> : null}
                      {group.items.map((item) => (
                        <MenuItemRow
                          key={item.documentId}
                          item={item}
                          currency={currency}
                          quantity={itemQuantities[item.documentId] ?? 0}
                          optionsLabel={optionsLabel(item, itemQuantities[item.documentId] ?? 0)}
                          supportsOptions={supportsOptions(item)}
                          onAdd={() => startAdd(item)}
                          onMinus={() => decreaseItem(item)}
                          onCustomize={() => startCustomize(item)}
                        />
                      ))}
                    </View>
                  ))
                )}
              </>
            )}
          </ScrollView>
        )}

        {step === 2 && (
          <ScrollView contentContainerStyle={styles.pageContent} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
            <SectionIntro icon={<NotebookPen color={colors.amber} size={20} />} title="Cart" body="Adjust quantities fast. Tap the note icon only when an item needs instructions." />
            {cart.map((line) => (
              <CartNoteCard
                key={line.id}
                line={line}
                currency={currency}
                canEditOptions={itemSupportsOptions(line.menuItem)}
                onMinus={() => changeQty(line.id, -1)}
                onPlus={() => changeQty(line.id, 1)}
                onRemove={() => removeLine(line.id)}
                onEditOptions={() => setOptionDraft({ mode: 'edit', line })}
                onNote={(notes) => updateLineNote(line.id, notes)}
              />
            ))}
          </ScrollView>
        )}

        {step === 3 && (
          <ScrollView contentContainerStyle={styles.pageContent} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
            <SectionIntro icon={<CalendarClock color={colors.amber} size={20} />} title="Customer and timing" body="Use simple guest details so the order can be tracked." />
            <View style={styles.panel}>
              <Field label="Customer name" value={guestName} onChangeText={setGuestName} />
              <Field label="Phone" value={guestPhone} onChangeText={setGuestPhone} keyboardType="phone-pad" />
              <Field label="Whole order note" value={orderNote} onChangeText={setOrderNote} placeholder="Optional kitchen or pickup note" multiline inputStyle={styles.textArea} />
            </View>
            <View style={styles.segment}>
              <SegmentButton label="ASAP" active={asap} onPress={() => setAsap(true)} icon={<Clock color={asap ? colors.bg : colors.secondary} size={15} />} />
              <SegmentButton label="Scheduled" active={!asap} onPress={() => setAsap(false)} icon={<CalendarClock color={!asap ? colors.bg : colors.secondary} size={15} />} />
            </View>
            {!asap && (
              <View style={styles.twoCol}>
                <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" containerStyle={styles.col} />
                <Field label="Time" value={time} onChangeText={setTime} placeholder="HH:MM" containerStyle={styles.col} />
              </View>
            )}
          </ScrollView>
        )}

        {step === 4 && (
          <ScrollView contentContainerStyle={styles.pageContent} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled">
            <SectionIntro icon={<Check color={colors.green} size={20} />} title="Review order" body="Confirm the cart before sending it to the receiver." />
            <View style={styles.panel}>
              <ReviewRow label="Customer" value={`${guestName} - ${guestPhone}`} />
              <ReviewRow label="Timing" value={asap ? 'ASAP collection' : `${date} at ${time}`} />
              <ReviewRow label="Total" value={money(totalCart(cart), currency)} strong />
              {!!orderNote.trim() && <ReviewRow label="Order note" value={orderNote.trim()} />}
            </View>
            <View style={styles.groupBlock}>
              <Text style={styles.groupTitle}>Items</Text>
              {activeCart.map((line) => (
                <View key={line.id} style={styles.reviewItem}>
                  <View style={styles.flex}>
                    <Text style={styles.itemTitle}>{line.quantity} x {line.menuItem.name}{line.variant ? ` - ${line.variant.name}` : ''}</Text>
                    <OptionLines options={line.selectedOptions} currency={currency} />
                    {!!line.notes.trim() && <Text style={styles.noteText}>{line.notes.trim()}</Text>}
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.priceText}>{money(baseUnitPrice(line) * line.quantity, currency)}</Text>
                    {selectedOptionTotal(line.selectedOptions) > 0 ? (
                      <Text style={styles.optionPriceText}>+ {money(selectedOptionTotal(line.selectedOptions) * line.quantity, currency)}</Text>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </ScrollView>
        )}
      </View>

      <View style={styles.bottomBar}>
        {step > 1 ? <SecondaryButton label="Back" onPress={() => setStep((current) => Math.max(1, current - 1) as OrderStep)} /> : <Text style={styles.bottomHint}>{activeCart.length} active line{activeCart.length === 1 ? '' : 's'}</Text>}
        {step < 4 ? (
          <PrimaryButton label="Continue" disabled={!canContinue()} onPress={nextStep} icon={<ChevronRight color={colors.bg} size={18} />} />
        ) : (
          <PrimaryButton label={submitting ? 'Sending...' : 'Send order'} disabled={submitting || !canContinue()} onPress={submitOrder} icon={<ShoppingBag color={colors.bg} size={18} />} />
        )}
      </View>

      <ItemOptionsModal
        item={optionDraft?.mode === 'edit' ? optionDraft.line.menuItem : optionDraft?.item ?? null}
        currency={currency}
        initialVariant={optionDraft?.mode === 'edit' ? optionDraft.line.variant ?? null : null}
        initialSelectedOptions={optionDraft?.mode === 'edit' ? optionDraft.line.selectedOptions : []}
        submitLabel={optionDraft?.mode === 'edit' ? 'Save choices' : 'Add item'}
        onClose={() => setOptionDraft(null)}
        onAdd={(variant, selectedOptions) => {
          if (!optionDraft) return;
          if (optionDraft.mode === 'edit') editLineOptions(optionDraft.line.id, variant, selectedOptions);
          else addLine(optionDraft.item, variant, selectedOptions);
          setOptionDraft(null);
        }}
      />
    </View>
  );
}

function HistoryScreen({ session }: { session: Session }) {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const currency = session.restaurant.currency ?? 'EUR';

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ data: CustomerOrder[] }>('/api/customer-orders', {
        token: session.token,
        query: {
          filters: { restaurant: { documentId: { $eq: session.restaurant.documentId } } },
          populate: { guest: true, preOrderItems: { populate: { menuItem: true, variant: true } } },
          sort: ['createdAt:desc'],
          pagination: { pageSize: 40 },
        },
      });
      setOrders(res.data ?? []);
    } catch (error) {
      Alert.alert('History failed', error instanceof Error ? error.message : 'Could not load orders.');
    } finally {
      setLoading(false);
    }
  }, [session.restaurant.documentId, session.token]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const filtered = orders.filter((order) => {
    const haystack = `${order.guest?.name ?? ''} ${order.guest?.phone ?? ''} ${order.status}`.toLowerCase();
    return haystack.includes(query.trim().toLowerCase());
  });

  return (
    <View style={styles.flex}>
      <View style={styles.listHeader}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search customer or status" />
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.documentId}
        contentContainerStyle={styles.listContent}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadOrders} tintColor={colors.amber} />}
        ListEmptyComponent={<EmptyState title={loading ? 'Loading orders' : 'No orders found'} body="Recent orders will appear here." />}
        renderItem={({ item }) => {
          const total = (item.preOrderItems ?? []).reduce((sum, line) => {
            const options = normalizeOrderSelectedOptions(line.selectedOptions);
            const base = Number(line.menuItem?.basePrice ?? 0) + Number(line.variant?.priceDelta ?? 0);
            return sum + (base + selectedOptionTotal(options)) * Number(line.quantity ?? 1);
          }, 0);
          return (
            <View style={styles.orderCard}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <Text style={styles.itemTitle}>{item.guest?.name ?? 'Guest'}</Text>
                  <Text style={styles.metaText}>{item.date} at {item.time} - {item.fulfillmentMethod ?? 'pickup'}</Text>
                </View>
                <StatusPill status={item.status} />
              </View>
              <View style={styles.orderItems}>
                {(item.preOrderItems ?? []).slice(0, 4).map((line, index) => {
                  const options = normalizeOrderSelectedOptions(line.selectedOptions);
                  return (
                    <View key={`${item.documentId}-${index}`} style={{ gap: 2 }}>
                      <Text style={styles.metaText}>
                        {line.quantity} x {line.menuItem?.name ?? 'Menu item'}{line.variant?.name ? ` - ${line.variant.name}` : ''}
                      </Text>
                      <OptionLines options={options} currency={currency} />
                      {line.notes ? <Text style={styles.noteText}>{line.notes}</Text> : null}
                    </View>
                  );
                })}
              </View>
              <Text style={styles.priceText}>{money(total, currency)}</Text>
            </View>
          );
        }}
      />
    </View>
  );
}

function EditMenuScreen({ session }: { session: Session }) {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const currency = session.restaurant.currency ?? 'EUR';

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ data: MenuItem[] }>('/api/menu-items', {
        token: session.token,
        query: {
          filters: { restaurant: { documentId: { $eq: session.restaurant.documentId } }, deleted: { $ne: true } },
          populate: { category: true, modifiers: true },
          sort: ['sortOrder:asc', 'name:asc'],
          pagination: { pageSize: 200 },
        },
      });
      setItems(res.data ?? []);
      setDraftPrices(Object.fromEntries((res.data ?? []).map((item) => [item.documentId, String(item.basePrice ?? '')])));
    } catch (error) {
      Alert.alert('Menu failed', error instanceof Error ? error.message : 'Could not load editable menu.');
    } finally {
      setLoading(false);
    }
  }, [session.restaurant.documentId, session.token]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const categories = useMemo(() => ['All', ...Array.from(new Set(items.map(categoryName))).sort((a, b) => a.localeCompare(b))], [items]);
  const filtered = items.filter((item) => {
    if (selectedCategory !== 'All' && categoryName(item) !== selectedCategory) return false;
    if (!query.trim()) return true;
    return `${item.name} ${categoryName(item)}`.toLowerCase().includes(query.trim().toLowerCase());
  });

  async function saveItem(item: MenuItem, patch: Partial<MenuItem>) {
    setSavingId(item.documentId);
    try {
      const res = await apiFetch<{ data: MenuItem }>(`/api/menu-items/${item.documentId}`, {
        method: 'PUT',
        token: session.token,
        body: { data: patch },
      });
      setItems((current) => current.map((row) => (row.documentId === item.documentId ? { ...row, ...res.data } : row)));
    } catch (error) {
      Alert.alert('Save failed', error instanceof Error ? error.message : 'Could not update this menu item.');
    } finally {
      setSavingId(null);
    }
  }

  return (
    <View style={styles.flex}>
      <View style={styles.listHeader}>
        <SearchBox value={query} onChangeText={setQuery} placeholder="Search menu" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRowCompact}>
          {categories.map((category) => (
            <Chip key={category} label={category} active={selectedCategory === category} onPress={() => setSelectedCategory(category)} />
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.documentId}
        contentContainerStyle={styles.listContent}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={loadItems} tintColor={colors.amber} />}
        ListEmptyComponent={<EmptyState title={loading ? 'Loading menu' : 'No menu items'} body="Try another search or category." />}
        renderItem={({ item }) => (
          <View style={styles.editCard}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <View style={styles.rowStart}>
                  <Text style={styles.itemTitle}>{item.name}</Text>
                  {item.orderRole === 'child_only' ? <Text style={styles.extraOnlyBadge}>Extra only</Text> : null}
                </View>
                <Text style={styles.metaText}>
                  {categoryName(item)}
                  {availableModifiers(item).length > 0 ? ` - ${availableModifiers(item).length} extras` : ''}
                </Text>
              </View>
              <Pressable
                disabled={savingId === item.documentId}
                onPress={() => saveItem(item, { isAvailable: !item.isAvailable })}
                style={[styles.availabilityPill, item.isAvailable ? styles.available : styles.hidden]}
              >
                <Text style={styles.availabilityText}>{item.isAvailable ? 'Available' : 'Hidden'}</Text>
              </Pressable>
            </View>
            <View style={styles.priceEditor}>
              <Field
                label="Price"
                value={draftPrices[item.documentId] ?? String(item.basePrice ?? '')}
                onChangeText={(value) => setDraftPrices((current) => ({ ...current, [item.documentId]: value }))}
                keyboardType="decimal-pad"
                containerStyle={styles.flex}
              />
              <PrimaryButton
                label={savingId === item.documentId ? 'Saving' : 'Save'}
                disabled={savingId === item.documentId}
                onPress={() => saveItem(item, { basePrice: Number(draftPrices[item.documentId] ?? item.basePrice) })}
              />
            </View>
            <Text style={styles.metaText}>Current {money(item.basePrice, currency)}</Text>
          </View>
        )}
      />
    </View>
  );
}

function StepHeader({ step, cartCount, total }: { step: OrderStep; cartCount: number; total: string }) {
  const labels = ['Menu', 'Notes', 'Details', 'Review'];
  return (
    <View style={styles.stepWrap}>
      <View style={styles.stepTop}>
        <Text style={styles.stepTitle}>{labels[step - 1]}</Text>
        <Text style={styles.stepMeta}>{cartCount} items - {total}</Text>
      </View>
      <View style={styles.steps}>
        {labels.map((label, index) => {
          const active = step === index + 1;
          const done = step > index + 1;
          return (
            <View key={label} style={styles.stepItem}>
              <View style={[styles.stepDot, (active || done) && styles.stepDotActive]}>
                <Text style={[styles.stepNumber, (active || done) && styles.stepNumberActive]}>{done ? '✓' : index + 1}</Text>
              </View>
              <Text style={[styles.stepLabel, active && styles.stepLabelActive]}>{label}</Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ItemOptionsModal({
  item,
  currency,
  initialVariant,
  initialSelectedOptions,
  submitLabel,
  onClose,
  onAdd,
}: {
  item: MenuItem | null;
  currency: string;
  initialVariant?: MenuVariant | null;
  initialSelectedOptions?: SelectedOption[];
  submitLabel?: string;
  onClose: () => void;
  onAdd: (variant: MenuVariant | null, selectedOptions: SelectedOption[]) => void;
}) {
  const variants = item ? availableVariants(item) : [];
  const { requiredGroups, extras } = item ? choiceConfig(item) : { requiredGroups: [], extras: [] };
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [groupSelections, setGroupSelections] = useState<Record<string, SelectedOption>>({});
  const [extraSelections, setExtraSelections] = useState<SelectedOption[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!item) return;
    const initialOptions = initialSelectedOptions ?? [];
    setSelectedVariantId(initialVariant?.documentId ?? variants[0]?.documentId ?? null);
    setGroupSelections(Object.fromEntries(requiredGroups.flatMap((group) => {
      const selected = initialOptions.find((option) => group.options.some((candidate) => sameChoice(candidate, option)));
      return selected ? [[group.title, { ...selected, group: group.title }]] : [];
    })));
    setExtraSelections(initialOptions.filter((option) => extras.some((candidate) => sameChoice(candidate, option))));
    setExpandedGroups(Object.fromEntries(requiredGroups.map((group) => {
      const selected = initialOptions.some((option) => group.options.some((candidate) => sameChoice(candidate, option)));
      return [group.title, !selected];
    })));
  }, [item?.documentId, initialVariant?.documentId, JSON.stringify(initialSelectedOptions ?? [])]);

  const selectedVariant = variants.find((variant) => variant.documentId === selectedVariantId) ?? null;
  const selectedOptions = [...Object.values(groupSelections), ...extraSelections];
  const total = Number(item?.basePrice ?? 0) + Number(selectedVariant?.priceDelta ?? 0) + selectedOptionTotal(selectedOptions);
  const missingRequiredGroups = requiredGroups.filter((group) => !groupSelections[group.title]);
  const valid = missingRequiredGroups.length === 0;

  function selectRequiredOption(group: ChoiceGroup, option: SelectedOption) {
    setGroupSelections((current) => ({ ...current, [group.title]: { ...option, group: group.title } }));
    setExpandedGroups((current) => ({ ...current, [group.title]: false }));
  }

  function confirm() {
    if (!item) return;
    const error = requiredChoiceError(item, selectedOptions);
    if (error) {
      Alert.alert('Choose required options', error);
      return;
    }
    onAdd(selectedVariant, selectedOptions);
  }

  function toggleExtra(option: SelectedOption) {
    setExtraSelections((current) => {
      const key = optionKey(option);
      return current.some((entry) => optionKey(entry) === key)
        ? current.filter((entry) => optionKey(entry) !== key)
        : [...current, option];
    });
  }

  return (
    <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.modalTitle}>{item?.name}</Text>
              <Text style={styles.metaText}>Choose variants, toppings, and extras</Text>
            </View>
            <SecondaryButton label="Close" onPress={onClose} />
          </View>
          <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={styles.stack}>
            {variants.length > 0 ? (
              <View style={styles.optionGroup}>
                <Text style={styles.groupTitle}>Variant</Text>
                {variants.map((variant) => {
                  const active = selectedVariantId === variant.documentId;
                  const delta = Number(variant.priceDelta ?? 0);
                  return (
                    <Pressable key={variant.documentId} style={[styles.optionRow, active && styles.optionRowActive]} onPress={() => setSelectedVariantId(variant.documentId)}>
                      <View style={styles.flex}>
                        <Text style={styles.itemTitle}>{variant.name}</Text>
                        <Text style={styles.metaText}>{delta ? `${delta > 0 ? '+' : ''}${money(delta, currency)}` : 'No price change'}</Text>
                      </View>
                      {active ? <Check color={colors.amber} size={19} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {requiredGroups.map((group) => {
              const selected = groupSelections[group.title];
              const expanded = expandedGroups[group.title] !== false;
              return (
              <View key={group.title} style={styles.optionGroup}>
                <Pressable style={styles.choiceHeader} onPress={() => setExpandedGroups((current) => ({ ...current, [group.title]: !expanded }))}>
                  <View style={styles.flex}>
                    <Text style={styles.groupTitle}>{group.title}</Text>
                    <Text style={selected ? styles.choiceSummary : styles.choiceMissing}>{selected ? selected.name : 'Required'}</Text>
                  </View>
                  <Text style={styles.choiceToggle}>{expanded ? 'Hide' : 'Change'}</Text>
                </Pressable>
                {expanded ? (
                  <View style={styles.choiceList}>
                    {group.options.map((option) => {
                      const active = selected ? sameChoice(selected, option) : false;
                      return (
                        <Pressable key={`${group.title}-${optionKey(option)}`} style={[styles.optionRow, active && styles.optionRowActive]} onPress={() => selectRequiredOption(group, option)}>
                          <View style={styles.flex}>
                            <Text style={styles.itemTitle}>{option.name}</Text>
                            <Text style={styles.metaText}>{Number(option.priceDelta ?? 0) ? selectedOptionLabel(option, currency) : 'Required choice'}</Text>
                          </View>
                          {active ? <Check color={colors.amber} size={19} /> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}
              </View>
              );
            })}

            {extras.length > 0 ? (
              <View style={styles.optionGroup}>
                <Text style={styles.groupTitle}>Toppings and extras</Text>
                {extras.map((option) => {
                  const active = extraSelections.some((entry) => optionKey(entry) === optionKey(option));
                  return (
                    <Pressable key={optionKey(option)} style={[styles.optionRow, active && styles.optionRowActive]} onPress={() => toggleExtra(option)}>
                      <View style={styles.flex}>
                        <Text style={styles.itemTitle}>{option.name}</Text>
                        <Text style={styles.metaText}>{Number(option.priceDelta ?? 0) ? selectedOptionLabel(option, currency) : 'Included'}</Text>
                      </View>
                      {active ? <Check color={colors.amber} size={19} /> : <Plus color={colors.muted} size={18} />}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.metaText}>Line price</Text>
              <Text style={styles.priceText}>{money(total, currency)}</Text>
            </View>
            <PrimaryButton disabled={!valid} label={submitLabel ?? 'Add item'} onPress={confirm} icon={<Plus color={colors.bg} size={18} />} />
          </View>
          {!valid ? <Text style={styles.choiceMissing}>Choose {missingRequiredGroups.map((group) => group.title).join(', ')} to continue.</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

function MenuItemRow({
  item,
  currency,
  quantity,
  supportsOptions,
  optionsLabel,
  onAdd,
  onMinus,
  onCustomize,
}: {
  item: MenuItem;
  currency: string;
  quantity: number;
  supportsOptions: boolean;
  optionsLabel: string;
  onAdd: () => void;
  onMinus: () => void;
  onCustomize: () => void;
}) {
  const variants = availableVariants(item);
  const modifiers = availableModifiers(item);
  const empty = quantity <= 0;
  return (
    <View style={styles.itemCard}>
      <View style={styles.flex}>
        <View style={styles.rowStart}>
          <Text style={styles.itemTitle}>{item.name}</Text>
          <Text style={[styles.menuCounter, empty && styles.menuCounterEmpty]}>{quantity}</Text>
          {variants.length > 0 && <Text style={styles.variantBadge}>{variants.length} variants</Text>}
          {modifiers.length > 0 && <Text style={styles.extraBadge}>{modifiers.length} extras</Text>}
        </View>
        {!!item.description && <Text style={styles.itemDescription} numberOfLines={2}>{item.description}</Text>}
        <Text style={styles.priceText}>{money(item.basePrice, currency)}</Text>
      </View>
      <View style={styles.menuActions}>
        {supportsOptions ? (
          <Pressable style={styles.extrasButton} onPress={onCustomize}>
            <Text style={styles.extrasButtonText}>{optionsLabel}</Text>
          </Pressable>
        ) : null}
        <View style={styles.menuQty}>
          <Pressable disabled={empty} style={[styles.menuQtyButton, empty && styles.menuQtyButtonDisabled]} onPress={onMinus}>
            <Minus color={empty ? colors.muted : colors.text} size={16} />
          </Pressable>
          <Pressable style={[styles.menuQtyButton, styles.menuQtyButtonPlus]} onPress={onAdd}>
            <Plus color={colors.bg} size={16} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function CartNoteCard({
  line,
  currency,
  canEditOptions,
  onMinus,
  onPlus,
  onRemove,
  onEditOptions,
  onNote,
}: {
  line: CartLine;
  currency: string;
  canEditOptions: boolean;
  onMinus: () => void;
  onPlus: () => void;
  onRemove: () => void;
  onEditOptions: () => void;
  onNote: (notes: string) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(false);
  const hasNote = line.notes.trim().length > 0;
  const inactive = line.quantity <= 0;

  return (
    <View style={[styles.cartNoteCard, inactive && styles.cartNoteCardInactive]}>
      {inactive ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Remove item" onPress={onRemove} style={styles.cartRemoveButton}>
          <Text style={styles.cartRemoveText}>X</Text>
        </Pressable>
      ) : null}
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={[styles.itemTitle, inactive && styles.inactiveText]}>{line.menuItem.name}{line.variant ? ` - ${line.variant.name}` : ''}</Text>
          <OptionLines options={line.selectedOptions} currency={currency} />
          <Text style={[styles.priceText, inactive && styles.inactiveText]}>{money(unitPrice(line) * line.quantity, currency)}</Text>
        </View>
        <View style={styles.cartActionRail}>
          {canEditOptions ? (
            <Pressable onPress={onEditOptions} style={styles.editOptionsButton}>
              <Text style={styles.editOptionsText}>Edit</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setNoteOpen(!noteOpen)}
            style={[styles.noteIconButton, (noteOpen || hasNote) && styles.noteIconButtonActive]}
          >
            <NotebookPen color={noteOpen || hasNote ? colors.amber : colors.secondary} size={18} />
          </Pressable>
          <QtyControl quantity={line.quantity} onMinus={onMinus} onPlus={onPlus} />
        </View>
      </View>
      {!noteOpen && hasNote ? <Text style={styles.notePreviewText}>{line.notes.trim()}</Text> : null}
      {noteOpen ? (
        <TextInput
          value={line.notes}
          onChangeText={onNote}
          placeholder="Item note, e.g. less onions"
          placeholderTextColor={colors.muted}
          multiline
          autoFocus
          style={styles.lineNoteInput}
        />
      ) : null}
    </View>
  );
}

function OptionLines({ options, currency }: { options: SelectedOption[]; currency: string }) {
  if (options.length === 0) return null;
  return (
    <View style={styles.optionLines}>
      {options.map((option) => (
        <Text key={optionKey(option)} style={styles.optionLineText}>
          + {selectedOptionLabel(option, currency)}
        </Text>
      ))}
    </View>
  );
}

function DashboardTile({ icon, title, subtitle, onPress }: { icon: React.ReactNode; title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.dashboardTile}>
      <View style={styles.tileIcon}>{icon}</View>
      <View style={styles.flex}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={styles.metaText}>{subtitle}</Text>
      </View>
      <ChevronRight color={colors.muted} size={18} />
    </Pressable>
  );
}

function CategoryCard({ category, onPress }: { category: { name: string; count: number; quantity: number }; onPress: () => void }) {
  const hasItems = category.quantity > 0;
  return (
    <Pressable onPress={onPress} style={styles.categoryCard}>
      <View style={styles.categoryIcon}>
        <UtensilsCrossed color={hasItems ? colors.amber : colors.secondary} size={20} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.categoryTitle}>{category.name === 'All' ? 'All items' : category.name}</Text>
        <Text style={styles.metaText}>{category.count} menu item{category.count === 1 ? '' : 's'}</Text>
      </View>
      <View style={[styles.categoryCounter, hasItems && styles.categoryCounterActive]}>
        <Text style={[styles.categoryCounterText, hasItems && styles.categoryCounterTextActive]}>{category.quantity}</Text>
      </View>
    </Pressable>
  );
}

function Field({ label, containerStyle, inputStyle, ...props }: React.ComponentProps<typeof TextInput> & { label: string; containerStyle?: object; inputStyle?: object }) {
  return (
    <View style={containerStyle}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput placeholderTextColor={colors.muted} style={[styles.fieldInput, inputStyle]} {...props} />
    </View>
  );
}

function SearchBox({
  value,
  onChangeText,
  placeholder,
  showVoiceButton,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  showVoiceButton?: boolean;
}) {
  const inputRef = useRef<TextInput | null>(null);

  return (
    <View style={styles.searchBox}>
      <Search color={colors.muted} size={18} />
      <TextInput ref={inputRef} value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.muted} style={styles.searchInput} />
      {showVoiceButton ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Voice search" onPress={() => inputRef.current?.focus()} style={styles.searchIconButton}>
          <Mic color={colors.amber} size={17} />
        </Pressable>
      ) : null}
      <SlidersHorizontal color={colors.muted} size={17} />
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function SegmentButton({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={[styles.segmentButton, active && styles.segmentButtonActive]}>
      {icon}
      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
    </Pressable>
  );
}

function PrimaryButton({ label, onPress, disabled, icon }: { label: string; onPress: () => void; disabled?: boolean; icon?: React.ReactNode }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.primaryButton, disabled && styles.disabledButton]}>
      <Text style={styles.primaryText}>{label}</Text>
      {icon}
    </Pressable>
  );
}

function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.secondaryButton}>
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

function IconButton({ label, icon, onPress }: { label: string; icon: React.ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.iconButton}>
      {icon}
      <Text style={styles.iconButtonText}>{label}</Text>
    </Pressable>
  );
}

function QtyControl({ quantity, onMinus, onPlus }: { quantity: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.qty}>
      <Pressable onPress={onMinus} style={styles.qtyButton}><Minus color={colors.text} size={17} /></Pressable>
      <Text style={styles.qtyNumber}>{quantity}</Text>
      <Pressable onPress={onPlus} style={[styles.qtyButton, styles.qtyButtonPlus]}><Plus color={colors.bg} size={17} /></Pressable>
    </View>
  );
}

function SectionIntro({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <View style={styles.sectionIntro}>
      <View style={styles.sectionIntroIcon}>{icon}</View>
      <View style={styles.flex}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.metaText}>{body}</Text>
      </View>
    </View>
  );
}

function ReviewRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.reviewRow}>
      <Text style={styles.metaText}>{label}</Text>
      <Text style={[styles.reviewValue, strong && styles.reviewValueStrong]}>{value}</Text>
    </View>
  );
}

function StatusPill({ status }: { status: string }) {
  const good = status === 'approved' || status === 'arrived' || status === 'left';
  const bad = status === 'canceled' || status === 'no_show';
  return (
    <View style={[styles.statusPill, good ? styles.statusGood : bad ? styles.statusBad : styles.statusNeutral]}>
      <Text style={styles.statusText}>{status}</Text>
    </View>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.metaText}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  flex: { flex: 1 },
  keyboard: { flex: 1 },
  loginContent: { flexGrow: 1, justifyContent: 'center', padding: 18 },
  loginCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 24, padding: 22 },
  logoBox: { width: 58, height: 58, borderRadius: 16, backgroundColor: colors.amberDim, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  loginTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 30 },
  loginSubtitle: { color: colors.secondary, fontFamily: fonts.body, fontSize: 14, marginTop: 6, marginBottom: 20 },
  stack: { gap: 12 },
  serverText: { color: colors.muted, fontFamily: fonts.body, fontSize: 12, textAlign: 'center' },
  appHeader: { minHeight: 76, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.bg },
  headerTitleWrap: { flex: 1, paddingRight: 12 },
  restaurantName: { color: colors.text, fontFamily: fonts.display, fontSize: 20 },
  headerMeta: { color: colors.secondary, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
  pageContent: { padding: 16, gap: 14, paddingBottom: 112 },
  listContent: { padding: 16, paddingBottom: 96, gap: 12 },
  listHeader: { paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  heroBand: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 18, gap: 12 },
  heroIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: colors.amberDim, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 26 },
  heroCopy: { color: colors.secondary, fontFamily: fonts.body, fontSize: 14, lineHeight: 21 },
  menuGrid: { gap: 12 },
  dashboardTile: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  tileIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center' },
  tileTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  categoryGrid: { gap: 10 },
  categoryCard: { minHeight: 68, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  categoryIcon: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center' },
  categoryTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  categoryCounter: { minWidth: 34, height: 34, borderRadius: 17, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  categoryCounterActive: { backgroundColor: colors.amber },
  categoryCounterText: { color: colors.secondary, fontFamily: fonts.bold, fontSize: 12 },
  categoryCounterTextActive: { color: colors.bg },
  menuSubHeader: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepWrap: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: 16, paddingVertical: 12 },
  stepTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 },
  stepTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 19 },
  stepMeta: { color: colors.amber, fontFamily: fonts.semi, fontSize: 12 },
  steps: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  stepItem: { flex: 1, alignItems: 'center', gap: 5 },
  stepDot: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  stepDotActive: { backgroundColor: colors.amber, borderColor: colors.amber },
  stepNumber: { color: colors.secondary, fontFamily: fonts.bold, fontSize: 11 },
  stepNumberActive: { color: colors.bg },
  stepLabel: { color: colors.muted, fontFamily: fonts.medium, fontSize: 11 },
  stepLabelActive: { color: colors.text },
  searchBox: { height: 48, borderRadius: 14, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10 },
  searchInput: { flex: 1, color: colors.text, fontFamily: fonts.body, fontSize: 14 },
  searchIconButton: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.amberDim, alignItems: 'center', justifyContent: 'center' },
  chipRow: { gap: 8, paddingVertical: 2 },
  chipRowCompact: { gap: 8, paddingBottom: 2 },
  chip: { height: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: colors.amberDim, borderColor: colors.amber },
  chipText: { color: colors.secondary, fontFamily: fonts.semi, fontSize: 12 },
  chipTextActive: { color: colors.amber },
  groupBlock: { gap: 10 },
  groupTitle: { color: colors.secondary, fontFamily: fonts.bold, fontSize: 13, textTransform: 'uppercase', letterSpacing: 0.6 },
  itemCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  itemTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 15 },
  itemDescription: { color: colors.secondary, fontFamily: fonts.body, fontSize: 12, lineHeight: 18, marginTop: 4 },
  priceText: { color: colors.amber, fontFamily: fonts.bold, fontSize: 14, marginTop: 5 },
  menuCounter: { minWidth: 26, textAlign: 'center', color: colors.bg, backgroundColor: colors.amber, overflow: 'hidden', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, fontFamily: fonts.bold, fontSize: 11 },
  menuCounterEmpty: { color: colors.secondary, backgroundColor: colors.elevated },
  menuActions: { alignItems: 'flex-end', gap: 8 },
  menuQty: { flexDirection: 'row', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 12, overflow: 'hidden' },
  menuQtyButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.elevated },
  menuQtyButtonDisabled: { backgroundColor: colors.overlay, opacity: 0.45 },
  menuQtyButtonPlus: { backgroundColor: colors.amber },
  extrasButton: { minHeight: 34, borderRadius: 11, backgroundColor: colors.greenDim, borderWidth: 1, borderColor: 'rgba(122,158,126,0.35)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  extrasButtonText: { color: colors.green, fontFamily: fonts.bold, fontSize: 11 },
  rowStart: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  variantBadge: { color: colors.blue, backgroundColor: colors.blueDim, overflow: 'hidden', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, fontFamily: fonts.semi, fontSize: 10 },
  extraBadge: { color: colors.green, backgroundColor: colors.greenDim, overflow: 'hidden', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, fontFamily: fonts.semi, fontSize: 10 },
  extraOnlyBadge: { color: colors.amber, backgroundColor: colors.amberDim, overflow: 'hidden', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, fontFamily: fonts.semi, fontSize: 10 },
  sectionIntro: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, flexDirection: 'row', gap: 12 },
  sectionIntroIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.amberDim, alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
  metaText: { color: colors.secondary, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  noteText: { color: colors.amber, fontFamily: fonts.medium, fontSize: 12, marginTop: 4 },
  notePreviewText: { color: colors.amber, fontFamily: fonts.medium, fontSize: 12, lineHeight: 18 },
  optionLines: { gap: 2, marginTop: 4 },
  optionLineText: { color: colors.secondary, fontFamily: fonts.medium, fontSize: 12, lineHeight: 17 },
  optionPriceText: { color: colors.secondary, fontFamily: fonts.semi, fontSize: 11, marginTop: 2 },
  cartNoteCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 12 },
  cartNoteCardInactive: { backgroundColor: colors.elevated, borderColor: colors.borderStrong, opacity: 0.62 },
  cartRemoveButton: { position: 'absolute', top: 8, right: 8, zIndex: 2, width: 28, height: 28, borderRadius: 14, backgroundColor: colors.overlay, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  cartRemoveText: { color: colors.secondary, fontFamily: fonts.bold, fontSize: 12 },
  cartActionRail: { alignItems: 'flex-end', gap: 10 },
  editOptionsButton: { minHeight: 34, borderRadius: 11, backgroundColor: colors.greenDim, borderWidth: 1, borderColor: 'rgba(122,158,126,0.35)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  editOptionsText: { color: colors.green, fontFamily: fonts.bold, fontSize: 11 },
  noteIconButton: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  noteIconButtonActive: { backgroundColor: colors.amberDim, borderColor: colors.amber },
  lineNoteInput: { minHeight: 72, textAlignVertical: 'top', color: colors.text, fontFamily: fonts.body, fontSize: 14, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 },
  qty: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 12, overflow: 'hidden' },
  qtyButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.elevated },
  qtyButtonPlus: { backgroundColor: colors.amber },
  qtyNumber: { minWidth: 38, textAlign: 'center', color: colors.text, fontFamily: fonts.bold, fontSize: 15 },
  inactiveText: { color: colors.muted },
  panel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 12 },
  fieldLabel: { color: colors.secondary, fontFamily: fonts.medium, fontSize: 11, marginBottom: 6 },
  fieldInput: { minHeight: 46, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, color: colors.text, fontFamily: fonts.body, fontSize: 14 },
  textArea: { minHeight: 84, textAlignVertical: 'top', paddingTop: 12 },
  segment: { flexDirection: 'row', gap: 8 },
  segmentButton: { flex: 1, height: 46, borderRadius: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  segmentButtonActive: { backgroundColor: colors.amber, borderColor: colors.amber },
  segmentText: { color: colors.secondary, fontFamily: fonts.bold, fontSize: 13 },
  segmentTextActive: { color: colors.bg },
  twoCol: { flexDirection: 'row', gap: 12 },
  col: { flex: 1 },
  reviewRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 14, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  reviewValue: { color: colors.text, fontFamily: fonts.semi, fontSize: 13, flex: 1, textAlign: 'right' },
  reviewValueStrong: { color: colors.amber, fontFamily: fonts.bold },
  reviewItem: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 12 },
  bottomBar: { borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  bottomHint: { color: colors.secondary, fontFamily: fonts.semi, fontSize: 13, flex: 1 },
  primaryButton: { minHeight: 46 ,borderRadius: 12, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 18 },
  disabledButton: { opacity: 0.45 },
  primaryText: { color: colors.bg, fontFamily: fonts.bold, fontSize: 13 },
  secondaryButton: { minHeight: 44, borderRadius: 12, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  secondaryText: { color: colors.text, fontFamily: fonts.bold, fontSize: 13 },
  iconButton: { minHeight: 38, borderRadius: 12, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 },
  iconButtonText: { color: colors.secondary, fontFamily: fonts.semi, fontSize: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 16, borderWidth: 1, borderColor: colors.border },
  modalTitle: { color: colors.text, fontFamily: fonts.display, fontSize: 20 },
  optionGroup: { gap: 8 },
  choiceHeader: { minHeight: 52, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  choiceSummary: { color: colors.text, fontFamily: fonts.semi, fontSize: 13, marginTop: 2 },
  choiceMissing: { color: colors.red, fontFamily: fonts.semi, fontSize: 12, lineHeight: 18 },
  choiceToggle: { color: colors.amber, fontFamily: fonts.bold, fontSize: 12 },
  choiceList: { gap: 8 },
  optionRow: { backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  optionRowActive: { borderColor: colors.amber, backgroundColor: colors.amberDim },
  variantRow: { backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 10 },
  orderItems: { gap: 2 },
  statusPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  statusNeutral: { backgroundColor: colors.amberDim },
  statusGood: { backgroundColor: colors.greenDim },
  statusBad: { backgroundColor: colors.redDim },
  statusText: { color: colors.text, fontFamily: fonts.bold, fontSize: 11 },
  editCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 14, gap: 12 },
  availabilityPill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  available: { backgroundColor: colors.greenDim },
  hidden: { backgroundColor: colors.redDim },
  availabilityText: { color: colors.text, fontFamily: fonts.bold, fontSize: 11 },
  priceEditor: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 6 },
  emptyTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 16 },
});
