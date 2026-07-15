import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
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

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://api.sheanswers.com').replace(/\/+$/, '');
const DEFAULT_RESTAURANT_SLUG = process.env.EXPO_PUBLIC_RESTAURANT_SLUG?.trim() || '';
const SESSION_KEY = 'restaurant-admin-order-session-v1';

type Screen = 'menu' | 'create-order' | 'history' | 'edit-menu';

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

type MenuItem = {
  id?: number;
  documentId: string;
  name: string;
  description?: string | null;
  basePrice: number | string;
  isAvailable?: boolean;
  category?: { name?: string | null } | null;
  variants?: Array<{ documentId: string; name: string; priceDelta?: number | string | null }>;
};

type CartLine = {
  menuItem: MenuItem;
  quantity: number;
  notes: string;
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
  preOrderItems?: Array<{ quantity: number; menuItem?: { name?: string | null; basePrice?: number | string | null } | null }>;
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
      value.forEach((item, index) => {
        parts.push(toQuery({ [index]: item }, fullKey));
      });
    } else if (typeof value === 'object') {
      parts.push(toQuery(value as Record<string, unknown>, fullKey));
    } else {
      parts.push(`${encodeURIComponent(fullKey)}=${encodeURIComponent(String(value))}`);
    }
  }
  return parts.filter(Boolean).join('&');
}

async function apiFetch<T>(path: string, options: { method?: string; body?: unknown; token?: string; query?: Record<string, unknown>; noAuth?: boolean } = {}): Promise<T> {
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

function totalCart(cart: CartLine[]) {
  return cart.reduce((sum, line) => sum + Number(line.menuItem.basePrice ?? 0) * line.quantity, 0);
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(SESSION_KEY)
      .then((raw) => {
        if (raw) setSession(JSON.parse(raw));
      })
      .finally(() => setBooting(false));
  }, []);

  const saveSession = useCallback(async (next: Session | null) => {
    setSession(next);
    if (next) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(SESSION_KEY);
  }, []);

  if (booting) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.center}>
          <ActivityIndicator color="#0f766e" />
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {session ? <AdminApp session={session} onLogout={() => saveSession(null)} /> : <LoginScreen onLogin={saveSession} />}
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
        restaurantsRes.data.find((r) => (DEFAULT_RESTAURANT_SLUG ? r.slug === DEFAULT_RESTAURANT_SLUG : true)) ?? restaurantsRes.data[0];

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
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboard}>
        <View style={styles.loginPanel}>
          <Text style={styles.brand}>Admin Orders</Text>
          <Text style={styles.muted}>Sign in with the restaurant admin account.</Text>
          <TextInput autoCapitalize="none" keyboardType="email-address" placeholder="Email" style={styles.input} value={identifier} onChangeText={setIdentifier} />
          <TextInput placeholder="Password" secureTextEntry style={styles.input} value={password} onChangeText={setPassword} />
          <PrimaryButton disabled={loading} label={loading ? 'Signing in...' : 'Login'} onPress={submit} />
          <Text style={styles.footnote}>API: {API_URL}</Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function AdminApp({ session, onLogout }: { session: Session; onLogout: () => void }) {
  const [screen, setScreen] = useState<Screen>('menu');

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{session.restaurant.name}</Text>
          <Text style={styles.muted}>{session.userEmail}</Text>
        </View>
        <Pressable onPress={onLogout} style={styles.smallButton}>
          <Text style={styles.smallButtonText}>Logout</Text>
        </Pressable>
      </View>

      {screen !== 'menu' && (
        <Pressable onPress={() => setScreen('menu')} style={styles.backButton}>
          <Text style={styles.backText}>Back to main menu</Text>
        </Pressable>
      )}

      {screen === 'menu' && <MainMenu onSelect={setScreen} />}
      {screen === 'create-order' && <CreateOrderScreen session={session} />}
      {screen === 'history' && <HistoryScreen session={session} />}
      {screen === 'edit-menu' && <EditMenuScreen session={session} />}
    </SafeAreaView>
  );
}

function MainMenu({ onSelect }: { onSelect: (screen: Screen) => void }) {
  return (
    <View style={styles.mainMenu}>
      <MenuButton title="Create order" subtitle="Send a new pickup order to the Sunmi receiver." onPress={() => onSelect('create-order')} />
      <MenuButton title="History" subtitle="See recent admin and customer orders." onPress={() => onSelect('history')} />
      <MenuButton title="Edit menu" subtitle="Change availability and prices." onPress={() => onSelect('edit-menu')} />
    </View>
  );
}

function CreateOrderScreen({ session }: { session: Session }) {
  const [menu, setMenu] = useState<MenuItem[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [guestName, setGuestName] = useState('Admin');
  const [guestPhone, setGuestPhone] = useState('0000000000');
  const [note, setNote] = useState('Created from admin app');
  const [asap, setAsap] = useState(true);
  const [date, setDate] = useState(() => todayParts().date);
  const [time, setTime] = useState(() => todayParts().time);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const currency = session.restaurant.currency ?? 'EUR';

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

  function addItem(item: MenuItem) {
    setCart((current) => {
      const existing = current.find((line) => line.menuItem.documentId === item.documentId);
      if (existing) return current.map((line) => (line.menuItem.documentId === item.documentId ? { ...line, quantity: line.quantity + 1 } : line));
      return [...current, { menuItem: item, quantity: 1, notes: '' }];
    });
  }

  function changeQty(documentId: string, delta: number) {
    setCart((current) =>
      current
        .map((line) => (line.menuItem.documentId === documentId ? { ...line, quantity: Math.max(0, line.quantity + delta) } : line))
        .filter((line) => line.quantity > 0),
    );
  }

  async function submitOrder() {
    if (cart.length === 0) {
      Alert.alert('Empty order', 'Add at least one item.');
      return;
    }
    if (!guestName.trim() || !guestPhone.trim()) {
      Alert.alert('Guest details', 'Name and phone are required by the order endpoint.');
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
          message: note.trim(),
          preOrderItems: cart.map((line) => ({
            menuItemDocumentId: line.menuItem.documentId,
            quantity: line.quantity,
            notes: line.notes,
            course: 'main',
          })),
        },
      });
      setCart([]);
      Alert.alert('Order sent', `The receiver should ring for order ${res.data.documentId}.`);
    } catch (error) {
      Alert.alert('Order failed', error instanceof Error ? error.message : 'Could not create order.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View style={styles.flex}>
      <View style={styles.formRow}>
        <TextInput placeholder="Guest name" style={[styles.input, styles.halfInput]} value={guestName} onChangeText={setGuestName} />
        <TextInput placeholder="Phone" keyboardType="phone-pad" style={[styles.input, styles.halfInput]} value={guestPhone} onChangeText={setGuestPhone} />
      </View>
      <TextInput placeholder="Order note" style={styles.input} value={note} onChangeText={setNote} />
      <View style={styles.segment}>
        <Pressable onPress={() => setAsap(true)} style={[styles.segmentButton, asap && styles.segmentButtonActive]}>
          <Text style={[styles.segmentText, asap && styles.segmentTextActive]}>ASAP</Text>
        </Pressable>
        <Pressable onPress={() => setAsap(false)} style={[styles.segmentButton, !asap && styles.segmentButtonActive]}>
          <Text style={[styles.segmentText, !asap && styles.segmentTextActive]}>Scheduled</Text>
        </Pressable>
      </View>
      {!asap && (
        <View style={styles.formRow}>
          <TextInput placeholder="YYYY-MM-DD" style={[styles.input, styles.halfInput]} value={date} onChangeText={setDate} />
          <TextInput placeholder="HH:MM" style={[styles.input, styles.halfInput]} value={time} onChangeText={setTime} />
        </View>
      )}

      <Text style={styles.sectionTitle}>Cart - {money(totalCart(cart), currency)}</Text>
      {cart.length === 0 ? (
        <Text style={styles.emptyText}>No items yet.</Text>
      ) : (
        <View style={styles.cartBox}>
          {cart.map((line) => (
            <View key={line.menuItem.documentId} style={styles.cartLine}>
              <View style={styles.flex}>
                <Text style={styles.itemTitle}>{line.menuItem.name}</Text>
                <Text style={styles.muted}>{money(Number(line.menuItem.basePrice) * line.quantity, currency)}</Text>
              </View>
              <QtyControl quantity={line.quantity} onMinus={() => changeQty(line.menuItem.documentId, -1)} onPlus={() => changeQty(line.menuItem.documentId, 1)} />
            </View>
          ))}
        </View>
      )}
      <PrimaryButton disabled={submitting || cart.length === 0} label={submitting ? 'Sending...' : 'Send order'} onPress={submitOrder} />

      <Text style={styles.sectionTitle}>Menu</Text>
      {loading ? (
        <ActivityIndicator color="#0f766e" />
      ) : (
        <FlatList
          data={menu}
          keyExtractor={(item) => item.documentId}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={loadMenu} />}
          renderItem={({ item }) => (
            <Pressable onPress={() => addItem(item)} style={styles.menuItem}>
              <View style={styles.flex}>
                <Text style={styles.itemTitle}>{item.name}</Text>
                {!!item.description && <Text style={styles.muted} numberOfLines={1}>{item.description}</Text>}
              </View>
              <Text style={styles.price}>{money(item.basePrice, currency)}</Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

function HistoryScreen({ session }: { session: Session }) {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const currency = session.restaurant.currency ?? 'EUR';

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ data: CustomerOrder[] }>('/api/customer-orders', {
        token: session.token,
        query: {
          filters: { restaurant: { documentId: { $eq: session.restaurant.documentId } } },
          populate: { guest: true, preOrderItems: { populate: { menuItem: true } } },
          sort: ['createdAt:desc'],
          pagination: { pageSize: 30 },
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

  return (
    <FlatList
      data={orders}
      keyExtractor={(item) => item.documentId}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadOrders} />}
      ListEmptyComponent={<Text style={styles.emptyText}>{loading ? 'Loading orders...' : 'No orders found.'}</Text>}
      renderItem={({ item }) => {
        const total = (item.preOrderItems ?? []).reduce((sum, line) => sum + Number(line.menuItem?.basePrice ?? 0) * Number(line.quantity ?? 1), 0);
        return (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.itemTitle}>{item.guest?.name ?? 'Guest'}</Text>
              <Text style={styles.badge}>{item.status}</Text>
            </View>
            <Text style={styles.muted}>{item.date} at {item.time} - {item.fulfillmentMethod ?? 'pickup'}</Text>
            <Text style={styles.price}>{money(total, currency)}</Text>
            {(item.preOrderItems ?? []).map((line, index) => (
              <Text key={`${item.documentId}-${index}`} style={styles.muted}>
                {line.quantity} x {line.menuItem?.name ?? 'Menu item'}
              </Text>
            ))}
          </View>
        );
      }}
    />
  );
}

function EditMenuScreen({ session }: { session: Session }) {
  const [items, setItems] = useState<MenuItem[]>([]);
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
          populate: { category: true },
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
    <FlatList
      data={items}
      keyExtractor={(item) => item.documentId}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={loadItems} />}
      ListEmptyComponent={<Text style={styles.emptyText}>{loading ? 'Loading menu...' : 'No menu items found.'}</Text>}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.itemTitle}>{item.name}</Text>
              <Text style={styles.muted}>{item.category?.name ?? 'Uncategorized'}</Text>
            </View>
            <Pressable
              disabled={savingId === item.documentId}
              onPress={() => saveItem(item, { isAvailable: !item.isAvailable })}
              style={[styles.toggle, item.isAvailable ? styles.toggleOn : styles.toggleOff]}
            >
              <Text style={styles.toggleText}>{item.isAvailable ? 'Available' : 'Hidden'}</Text>
            </Pressable>
          </View>
          <View style={styles.formRow}>
            <TextInput
              keyboardType="decimal-pad"
              style={[styles.input, styles.halfInput]}
              value={draftPrices[item.documentId] ?? String(item.basePrice ?? '')}
              onChangeText={(value) => setDraftPrices((current) => ({ ...current, [item.documentId]: value }))}
            />
            <PrimaryButton
              disabled={savingId === item.documentId}
              label={savingId === item.documentId ? 'Saving...' : `Save ${money(draftPrices[item.documentId] ?? item.basePrice, currency)}`}
              onPress={() => saveItem(item, { basePrice: Number(draftPrices[item.documentId] ?? item.basePrice) })}
            />
          </View>
        </View>
      )}
    />
  );
}

function MenuButton({ title, subtitle, onPress }: { title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.menuButton}>
      <Text style={styles.menuButtonTitle}>{title}</Text>
      <Text style={styles.muted}>{subtitle}</Text>
    </Pressable>
  );
}

function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} style={[styles.primaryButton, disabled && styles.disabledButton]}>
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

function QtyControl({ quantity, onMinus, onPlus }: { quantity: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.qty}>
      <Pressable onPress={onMinus} style={styles.qtyButton}><Text style={styles.qtyText}>-</Text></Pressable>
      <Text style={styles.qtyNumber}>{quantity}</Text>
      <Pressable onPress={onPlus} style={styles.qtyButton}><Text style={styles.qtyText}>+</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#f8fafc' },
  keyboard: { flex: 1, justifyContent: 'center', padding: 20 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f8fafc' },
  flex: { flex: 1 },
  loginPanel: { gap: 14 },
  brand: { fontSize: 34, fontWeight: '800', color: '#0f172a' },
  title: { fontSize: 22, fontWeight: '800', color: '#0f172a' },
  muted: { color: '#64748b', fontSize: 13 },
  footnote: { color: '#94a3b8', fontSize: 12 },
  header: { paddingHorizontal: 18, paddingVertical: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#e2e8f0' },
  mainMenu: { padding: 18, gap: 12 },
  menuButton: { backgroundColor: 'white', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 18, gap: 6 },
  menuButtonTitle: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  input: { minHeight: 48, backgroundColor: 'white', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 12, color: '#0f172a' },
  halfInput: { flex: 1 },
  formRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingTop: 10, alignItems: 'center' },
  primaryButton: { minHeight: 48, borderRadius: 8, backgroundColor: '#0f766e', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, margin: 14 },
  disabledButton: { opacity: 0.5 },
  primaryText: { color: 'white', fontWeight: '800' },
  smallButton: { borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  smallButtonText: { color: '#0f172a', fontWeight: '700' },
  backButton: { paddingHorizontal: 18, paddingVertical: 10 },
  backText: { color: '#0f766e', fontWeight: '800' },
  segment: { flexDirection: 'row', marginHorizontal: 14, marginTop: 10, padding: 3, borderRadius: 8, backgroundColor: '#e2e8f0' },
  segmentButton: { flex: 1, minHeight: 38, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  segmentButtonActive: { backgroundColor: 'white' },
  segmentText: { color: '#64748b', fontWeight: '800' },
  segmentTextActive: { color: '#0f172a' },
  sectionTitle: { color: '#0f172a', fontSize: 16, fontWeight: '800', paddingHorizontal: 14, paddingTop: 16, paddingBottom: 8 },
  emptyText: { color: '#64748b', padding: 18, textAlign: 'center' },
  cartBox: { marginHorizontal: 14, borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, backgroundColor: 'white' },
  cartLine: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, marginHorizontal: 14, marginBottom: 8, backgroundColor: 'white', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8 },
  itemTitle: { color: '#0f172a', fontSize: 16, fontWeight: '800' },
  price: { color: '#0f766e', fontWeight: '800' },
  qty: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 8 },
  qtyButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  qtyText: { fontSize: 20, fontWeight: '800', color: '#0f172a' },
  qtyNumber: { minWidth: 28, textAlign: 'center', fontWeight: '800', color: '#0f172a' },
  card: { backgroundColor: 'white', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 8, padding: 14, marginHorizontal: 14, marginBottom: 10, gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'center' },
  badge: { overflow: 'hidden', backgroundColor: '#ecfeff', color: '#0f766e', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, fontWeight: '800' },
  toggle: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 },
  toggleOn: { backgroundColor: '#dcfce7' },
  toggleOff: { backgroundColor: '#fee2e2' },
  toggleText: { color: '#0f172a', fontWeight: '800' },
});
