import {
  Bot,
  CalendarClock,
  Check,
  Clock,
  Euro,
  Info,
  MessageCircle,
  Send,
  SlidersHorizontal,
  UtensilsCrossed,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import Markdown from 'react-native-markdown-display';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'https://api.sheanswers.com').replace(/\/+$/, '');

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
};

const fonts = {
  body: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semi: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
};

type Session = {
  token: string;
  restaurant: { name: string; slug: string; currency?: string | null };
};

type AssistantToolResult = { name: string; result: unknown };
type AssistantMessage = { id: string; role: 'user' | 'assistant'; content: string; toolResults?: AssistantToolResult[] };
type AssistantResponse = { data: { message: string; toolResults?: AssistantToolResult[] } };
type AssistantModal =
  | { type: 'slot'; payload: any; slot: string; asap?: boolean }
  | { type: 'menuItem'; item: any }
  | { type: 'settings'; settings: any }
  | null;

function normalizeDeliveryPricing(flatFee: unknown, chargePerKm: unknown) {
  const deliveryFlatFee = Math.max(0, Number(flatFee ?? 0) || 0);
  const deliveryChargePerKm = deliveryFlatFee > 0
    ? 0
    : Math.max(0, Number(chargePerKm ?? 0) || 0);

  return { deliveryFlatFee, deliveryChargePerKm };
}

const QUICK_PROMPTS = [
  { label: 'Tonight', prompt: 'Check pickup availability for tonight and tell me if ASAP is available.' },
  { label: 'Settings', prompt: 'Show my current ASAP, pickup, scheduled pickup, and delivery order settings.' },
  { label: 'Menu', prompt: 'Show me menu items that include pizza, with prices and availability.' },
  { label: 'Order', prompt: 'Help me create a pickup order. Ask me for customer name, phone, items, and confirmation before creating it.' },
];

function toQuery(params: Record<string, unknown>, prefix?: string): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    const fullKey = prefix ? `${prefix}[${key}]` : key;
    if (Array.isArray(value)) value.forEach((item, index) => parts.push(toQuery({ [index]: item }, fullKey)));
    else if (typeof value === 'object') parts.push(toQuery(value as Record<string, unknown>, fullKey));
    else parts.push(`${encodeURIComponent(fullKey)}=${encodeURIComponent(String(value))}`);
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
  if (!res.ok) throw new Error(json?.error?.message ?? json?.message ?? `${res.status} ${res.statusText}`);
  return json as T;
}

function money(value: unknown, currency = 'EUR') {
  const amount = Number(value ?? 0);
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return `${(Number.isFinite(amount) ? amount : 0).toFixed(2)} ${currency}`;
  }
}

function messageId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function toolData(tool: AssistantToolResult) {
  const value: any = tool.result;
  return value?.result ?? value;
}

function hasWrite(tools: AssistantToolResult[] = []) {
  return tools.some((tool) => ['update_menu_item', 'create_customer_order', 'update_order_settings'].includes(tool.name));
}

export function AssistantWidget({ session }: { session: Session }) {
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const [messages, setMessages] = useState<AssistantMessage[]>([
    { id: 'welcome', role: 'assistant', content: 'Ask about availability, menu items, order settings, or creating orders. I will show action cards when there is something useful to tap.' },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedModal, setSelectedModal] = useState<AssistantModal>(null);
  const [settingsDraft, setSettingsDraft] = useState<Record<string, any>>({});
  const [priceDraft, setPriceDraft] = useState('');
  const listRef = useRef<ScrollView | null>(null);
  const armTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currency = session.restaurant.currency ?? 'EUR';

  const history = useMemo(
    () => messages.filter((message) => message.id !== 'welcome').map(({ role, content }) => ({ role, content })),
    [messages],
  );

  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    return () => clearTimeout(id);
  }, [messages, sending, open]);

  useEffect(() => () => {
    if (armTimeoutRef.current) clearTimeout(armTimeoutRef.current);
  }, []);

  function handleHandlePress() {
    if (open) return;
    if (armed) {
      if (armTimeoutRef.current) clearTimeout(armTimeoutRef.current);
      armTimeoutRef.current = null;
      setArmed(false);
      setOpen(true);
      return;
    }

    setArmed(true);
    if (armTimeoutRef.current) clearTimeout(armTimeoutRef.current);
    armTimeoutRef.current = setTimeout(() => {
      setArmed(false);
      armTimeoutRef.current = null;
    }, 1200);
  }

  function closePanel() {
    setOpen(false);
    setArmed(false);
    if (armTimeoutRef.current) {
      clearTimeout(armTimeoutRef.current);
      armTimeoutRef.current = null;
    }
  }

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const nextHistory = [...history, { role: 'user' as const, content: trimmed }];
    setMessages((current) => [...current, { id: messageId(), role: 'user', content: trimmed }]);
    setInput('');
    setSending(true);

    try {
      const res = await apiFetch<AssistantResponse>('/api/assistant/chat', {
        method: 'POST',
        token: session.token,
        body: { messages: nextHistory },
      });
      setMessages((current) => [
        ...current,
        {
          id: messageId(),
          role: 'assistant',
          content: res.data.message || 'Done.',
          toolResults: res.data.toolResults ?? [],
        },
      ]);
      if (hasWrite(res.data.toolResults)) Alert.alert('Assistant', 'Action completed.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Assistant request failed.';
      Alert.alert('Assistant error', message);
      setMessages((current) => [...current, { id: messageId(), role: 'assistant', content: `I could not complete that request: ${message}` }]);
    } finally {
      setSending(false);
    }
  }

  function openSettings(settings: any) {
    setSettingsDraft({
      acceptAsapOrders: settings.acceptAsapOrders === true,
      allowCollectionOrders: settings.allowCollectionOrders === true,
      allowScheduledCollectionOrders: settings.allowScheduledCollectionOrders !== false,
      deliveryFlatFee: Number(settings.deliveryFlatFee ?? 0) || 0,
      deliveryChargePerKm: Number(settings.deliveryChargePerKm ?? 0) || 0,
    });
    setSelectedModal({ type: 'settings', settings });
  }

  function saveSettings() {
    const deliveryPricing = normalizeDeliveryPricing(settingsDraft.deliveryFlatFee, settingsDraft.deliveryChargePerKm);
    const payload = {
      acceptAsapOrders: settingsDraft.acceptAsapOrders === true,
      allowCollectionOrders: settingsDraft.allowCollectionOrders === true,
      allowScheduledCollectionOrders: settingsDraft.allowScheduledCollectionOrders === true,
      deliveryFlatFee: deliveryPricing.deliveryFlatFee,
      deliveryChargePerKm: deliveryPricing.deliveryChargePerKm,
    };
    setSelectedModal(null);
    void sendMessage(
      `I confirm this exact order settings change. Call update_order_settings with confirmed=true, acceptAsapOrders=${payload.acceptAsapOrders}, allowCollectionOrders=${payload.allowCollectionOrders}, allowScheduledCollectionOrders=${payload.allowScheduledCollectionOrders}, deliveryFlatFee=${payload.deliveryFlatFee}, deliveryChargePerKm=${payload.deliveryChargePerKm}. Do not ask for another confirmation.`,
    );
  }

  function openMenuItem(item: any) {
    setPriceDraft(String(Number(item.basePrice ?? 0) || 0));
    setSelectedModal({ type: 'menuItem', item });
  }

  return (
    <>
      {open ? (
        <View style={styles.panel}>
          <View style={styles.header}>
            <View style={styles.iconBox}><Bot color={colors.amber} size={20} /></View>
            <View style={styles.flex}>
              <Text style={styles.title}>Assistant</Text>
              <Text style={styles.meta}>Availability, menu, orders</Text>
            </View>
            <Pressable onPress={closePanel} style={styles.iconButton}><X color={colors.secondary} size={18} /></Pressable>
          </View>

          <ScrollView ref={listRef} style={styles.messages} contentContainerStyle={styles.messagesContent} keyboardShouldPersistTaps="handled">
            {messages.map((message) => (
              <View key={message.id} style={[styles.messageWrap, message.role === 'user' && styles.messageWrapUser]}>
                {message.role === 'assistant' ? <View style={styles.tinyIcon}><Bot color={colors.amber} size={14} /></View> : null}
                <View style={[styles.bubble, message.role === 'user' ? styles.userBubble : styles.botBubble]}>
                  {message.role === 'assistant' ? (
                    <Markdown style={markdownStyles}>{message.content}</Markdown>
                  ) : (
                    <Text style={[styles.bubbleText, styles.userBubbleText]}>{message.content}</Text>
                  )}
                  {message.role === 'assistant' && message.toolResults?.length ? (
                    <ToolCards
                      tools={message.toolResults}
                      currency={currency}
                      onSlot={(payload, slot, asap) => setSelectedModal({ type: 'slot', payload, slot, asap })}
                      onMenuItem={openMenuItem}
                      onSettings={openSettings}
                      onSend={sendMessage}
                    />
                  ) : null}
                </View>
              </View>
            ))}
            {sending ? (
              <View style={styles.thinking}>
                <ActivityIndicator color={colors.amber} />
                <Text style={styles.meta}>Thinking...</Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.promptRow}>
            {QUICK_PROMPTS.map((prompt) => (
              <Pressable key={prompt.label} disabled={sending} onPress={() => sendMessage(prompt.prompt)} style={styles.promptChip}>
                <Text style={styles.promptText}>{prompt.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.inputRow}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask the assistant..."
              placeholderTextColor={colors.muted}
              multiline
              style={styles.input}
            />
            <Pressable disabled={!input.trim() || sending} onPress={() => sendMessage(input)} style={[styles.send, (!input.trim() || sending) && styles.disabled]}>
              <Send color={colors.bg} size={18} />
            </Pressable>
          </View>
        </View>
      ) : null}

      {!open ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Assistant. Tap twice to open."
          onPress={handleHandlePress}
          style={[styles.sideHandle, armed && styles.sideHandleArmed]}
        >
          <MessageCircle color={armed ? colors.bg : colors.amber} size={19} />
          <Text style={[styles.sideHandleText, armed && styles.sideHandleTextArmed]}>{armed ? 'Again' : 'AI'}</Text>
        </Pressable>
      ) : null}

      <ActionModal
        selected={selectedModal}
        currency={currency}
        settingsDraft={settingsDraft}
        priceDraft={priceDraft}
        setSettingsDraft={setSettingsDraft}
        setPriceDraft={setPriceDraft}
        onClose={() => setSelectedModal(null)}
        onSaveSettings={saveSettings}
        onSend={sendMessage}
      />
    </>
  );
}

function ToolCards({
  tools,
  currency,
  onSlot,
  onMenuItem,
  onSettings,
  onSend,
}: {
  tools: AssistantToolResult[];
  currency: string;
  onSlot: (payload: any, slot: string, asap?: boolean) => void;
  onMenuItem: (item: any) => void;
  onSettings: (settings: any) => void;
  onSend: (message: string) => void;
}) {
  return (
    <View style={styles.cardStack}>
      {tools.map((tool, index) => {
        const data = toolData(tool);
        if (tool.name === 'check_order_availability') return <OrderAvailabilityCard key={`${tool.name}-${index}`} data={data} onSlot={onSlot} />;
        if (tool.name === 'check_availability') return <BookingAvailabilityCard key={`${tool.name}-${index}`} data={data} onSlot={onSlot} />;
        if (tool.name === 'list_menu_items' && Array.isArray(data)) return <MenuCard key={`${tool.name}-${index}`} items={data} currency={currency} onMenuItem={onMenuItem} onSend={onSend} />;
        if (tool.name === 'get_restaurant_status' || tool.name === 'update_order_settings') return <SettingsCard key={`${tool.name}-${index}`} settings={data} currency={currency} onSettings={onSettings} onSend={onSend} />;
        if (tool.name === 'update_menu_item' || tool.name === 'create_customer_order') return <SuccessCard key={`${tool.name}-${index}`} tool={tool.name} data={data} />;
        return null;
      })}
    </View>
  );
}

function OrderAvailabilityCard({ data, onSlot }: { data: any; onSlot: (payload: any, slot: string, asap?: boolean) => void }) {
  const slots: string[] = Array.isArray(data?.slots) ? data.slots : [];
  const fulfillment = data?.fulfillmentMethod === 'delivery' ? 'Delivery' : 'Pickup';
  return (
    <View style={styles.actionCard}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>{fulfillment} slots</Text>
          <Text style={styles.meta}>{data?.date ?? 'Selected date'}</Text>
        </View>
        <CalendarClock color={colors.amber} size={18} />
      </View>
      {data?.asapAvailable ? (
        <Pressable onPress={() => onSlot(data, data.asapSlot ?? 'ASAP', true)} style={styles.asapButton}>
          <Text style={styles.asapText}>ASAP available</Text>
          <Text style={styles.asapText}>{data.asapSlot ?? 'Now'}</Text>
        </Pressable>
      ) : null}
      <View style={styles.slotGrid}>
        {slots.slice(0, 12).map((slot) => (
          <Pressable key={slot} onPress={() => onSlot(data, slot)} style={styles.slotChip}>
            <Text style={styles.slotText}>{slot}</Text>
          </Pressable>
        ))}
      </View>
      {slots.length === 0 && !data?.asapAvailable ? <Text style={styles.meta}>No slots found.</Text> : null}
    </View>
  );
}

function BookingAvailabilityCard({ data, onSlot }: { data: any; onSlot: (payload: any, slot: string) => void }) {
  const slots: any[] = Array.isArray(data?.availableSlots) ? data.availableSlots : [];
  return (
    <View style={styles.actionCard}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Booking slots</Text>
          <Text style={styles.meta}>{data?.date ?? 'Selected date'}</Text>
        </View>
        <Clock color={colors.amber} size={18} />
      </View>
      <View style={styles.slotGrid}>
        {slots.slice(0, 12).map((slot) => (
          <Pressable key={slot.time ?? JSON.stringify(slot)} onPress={() => onSlot(data, slot.time)} style={styles.slotChip}>
            <Text style={styles.slotText}>{slot.time}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function MenuCard({ items, currency, onMenuItem, onSend }: { items: any[]; currency: string; onMenuItem: (item: any) => void; onSend: (message: string) => void }) {
  return (
    <View style={styles.actionCard}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardTitle}>Menu results</Text>
        <UtensilsCrossed color={colors.amber} size={18} />
      </View>
      {items.slice(0, 6).map((item) => (
        <Pressable key={item.documentId} onPress={() => onMenuItem(item)} style={styles.menuRow}>
          <View style={styles.flex}>
            <Text style={styles.menuTitle}>{item.name}</Text>
            <Text style={styles.meta}>{item.category ?? 'Uncategorized'} - {item.isAvailable ? 'available' : 'hidden'}</Text>
          </View>
          <Text style={styles.price}>{money(item.basePrice, currency)}</Text>
        </Pressable>
      ))}
      <SmallButton label="Start order from these" onPress={() => onSend('Help me create an order from these menu items. Ask for customer name, phone, quantities, notes, and confirmation before creating it.')} />
    </View>
  );
}

function SettingsCard({ settings, currency, onSettings, onSend }: { settings: any; currency: string; onSettings: (settings: any) => void; onSend: (message: string) => void }) {
  const deliveryFlatFee = Number(settings?.deliveryFlatFee ?? 0) || 0;
  const deliveryChargePerKm = Number(settings?.deliveryChargePerKm ?? 0) || 0;
  return (
    <View style={styles.actionCard}>
      <View style={styles.rowBetween}>
        <View style={styles.flex}>
          <Text style={styles.cardTitle}>Order settings</Text>
          <Text style={styles.meta}>{settings?.restaurantName ?? 'Restaurant'}</Text>
        </View>
        <SlidersHorizontal color={colors.amber} size={18} />
      </View>
      <SettingRow label="ASAP" enabled={settings?.acceptAsapOrders === true} />
      <SettingRow label="Pickup" enabled={settings?.allowCollectionOrders === true} />
      <SettingRow label="Scheduled pickup" enabled={settings?.allowScheduledCollectionOrders !== false} />
      <SettingRow
        label="Delivery pricing"
        enabled={deliveryFlatFee > 0 || deliveryChargePerKm > 0}
        detail={deliveryFlatFee > 0 ? money(deliveryFlatFee, currency) : deliveryChargePerKm > 0 ? `${money(deliveryChargePerKm, currency)}/km` : 'No fee'}
      />
      <View style={styles.buttonRow}>
        <SmallButton label="Edit settings" onPress={() => onSettings(settings)} />
        <SmallButton label="Check slots" onPress={() => onSend('Check pickup and delivery order availability for today.')} />
      </View>
    </View>
  );
}

function SettingRow({ label, enabled, detail }: { label: string; enabled: boolean; detail?: string }) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.flex}>
        <Text style={styles.menuTitle}>{label}</Text>
        {detail ? <Text style={styles.meta}>{detail}</Text> : null}
      </View>
      <Text style={[styles.toggleText, enabled ? styles.toggleOn : styles.toggleOff]}>{enabled ? 'On' : 'Off'}</Text>
    </View>
  );
}

function SuccessCard({ tool, data }: { tool: string; data: any }) {
  return (
    <View style={styles.actionCard}>
      <View style={styles.rowStart}>
        <Check color={colors.green} size={18} />
        <Text style={styles.cardTitle}>
          {tool === 'create_customer_order'
            ? `Order created${data?.documentId ? ` ${data.documentId}` : ''}`
            : tool === 'update_order_settings'
              ? 'Order settings updated'
              : 'Menu item updated'}
        </Text>
      </View>
    </View>
  );
}

function ActionModal({
  selected,
  currency,
  settingsDraft,
  priceDraft,
  setSettingsDraft,
  setPriceDraft,
  onClose,
  onSaveSettings,
  onSend,
}: {
  selected: AssistantModal;
  currency: string;
  settingsDraft: Record<string, any>;
  priceDraft: string;
  setSettingsDraft: (value: Record<string, any>) => void;
  setPriceDraft: (value: string) => void;
  onClose: () => void;
  onSaveSettings: () => void;
  onSend: (message: string) => void;
}) {
  if (!selected) return null;

  if (selected.type === 'slot') {
    const fulfillment = selected.payload?.fulfillmentMethod === 'delivery' ? 'delivery' : 'pickup';
    return (
      <Modal visible transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.modalTitle}>{selected.asap ? 'ASAP order' : `${selected.slot} ${fulfillment}`}</Text>
                <Text style={styles.meta}>{selected.payload?.date ?? ''}</Text>
              </View>
              <SmallButton label="Close" onPress={onClose} />
            </View>
            <PrimarySmallButton
              label="Build order"
              onPress={() => {
                onClose();
                onSend(
                  selected.asap
                    ? `Help me build an ASAP ${fulfillment} order. Ask for customer name, phone, items, and confirmation before creating it.`
                    : `Help me build a scheduled ${fulfillment} order for ${selected.payload?.date} at ${selected.slot}. Ask for customer name, phone, items, and confirmation before creating it.`,
                );
              }}
            />
          </View>
        </View>
      </Modal>
    );
  }

  if (selected.type === 'menuItem') {
    const item = selected.item;
    return (
      <Modal visible transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.modalTitle}>{item.name}</Text>
                <Text style={styles.meta}>{item.isAvailable ? 'Available' : 'Hidden'} - {money(item.basePrice, currency)}</Text>
              </View>
              <SmallButton label="Close" onPress={onClose} />
            </View>
            {item.description ? <Text style={styles.meta}>{item.description}</Text> : null}
            <View style={styles.priceEditor}>
              <View style={styles.flex}>
                <Text style={styles.inputLabel}>Price</Text>
                <TextInput value={priceDraft} onChangeText={setPriceDraft} keyboardType="decimal-pad" style={styles.textInput} />
              </View>
              <PrimarySmallButton
                label="Save"
                onPress={() => {
                  onClose();
                  onSend(`I confirm: call update_menu_item with confirmed=true, menuItemDocumentId=${item.documentId}, basePrice=${Number(priceDraft) || 0}. Do not ask for another confirmation.`);
                }}
              />
            </View>
            <View style={styles.buttonRow}>
              <SmallButton
                label={item.isAvailable ? 'Disable item' : 'Enable item'}
                onPress={() => {
                  onClose();
                  onSend(`I confirm: call update_menu_item with confirmed=true, menuItemDocumentId=${item.documentId}, isAvailable=${!item.isAvailable}. Do not ask for another confirmation.`);
                }}
              />
              <SmallButton
                label="Add to order"
                onPress={() => {
                  onClose();
                  onSend(`Add ${item.name} to a new pickup order. Ask for quantity, customer name, phone, and confirmation before creating it.`);
                }}
              />
            </View>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.modalTitle}>Order settings</Text>
              <Text style={styles.meta}>Change online ordering switches</Text>
            </View>
            <SmallButton label="Close" onPress={onClose} />
          </View>
          <View style={styles.rowStart}>
            <Info color={colors.amber} size={16} />
            <Text style={[styles.meta, styles.flex]}>These update the same customer-page settings used by online orders.</Text>
          </View>
          {[
            ['acceptAsapOrders', 'ASAP orders'],
            ['allowCollectionOrders', 'Pickup orders'],
            ['allowScheduledCollectionOrders', 'Scheduled pickup'],
          ].map(([key, label]) => (
            <Pressable key={key} onPress={() => setSettingsDraft({ ...settingsDraft, [key]: !settingsDraft[key] })} style={styles.settingRow}>
              <Text style={styles.menuTitle}>{label}</Text>
              <Text style={[styles.toggleText, settingsDraft[key] ? styles.toggleOn : styles.toggleOff]}>{settingsDraft[key] ? 'On' : 'Off'}</Text>
            </Pressable>
          ))}
          <View style={styles.twoCol}>
            <View style={styles.flex}>
              <Text style={styles.inputLabel}>Flat delivery fee</Text>
              <TextInput
                value={String(settingsDraft.deliveryFlatFee ?? 0)}
                onChangeText={(value) => setSettingsDraft({
                  ...settingsDraft,
                  deliveryFlatFee: value,
                  deliveryChargePerKm: Number(value) > 0 ? 0 : settingsDraft.deliveryChargePerKm,
                })}
                keyboardType="decimal-pad"
                style={styles.textInput}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.inputLabel}>Per-km fee</Text>
              <TextInput
                value={String(settingsDraft.deliveryChargePerKm ?? 0)}
                onChangeText={(value) => setSettingsDraft({
                  ...settingsDraft,
                  deliveryFlatFee: Number(value) > 0 ? 0 : settingsDraft.deliveryFlatFee,
                  deliveryChargePerKm: value,
                })}
                keyboardType="decimal-pad"
                style={styles.textInput}
              />
            </View>
          </View>
          <View style={styles.buttonRow}>
            <PrimarySmallButton label="Save settings" onPress={onSaveSettings} icon={<Euro color={colors.bg} size={16} />} />
            <SmallButton label="Clear delivery fee" onPress={() => setSettingsDraft({ ...settingsDraft, deliveryFlatFee: 0, deliveryChargePerKm: 0 })} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

function SmallButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.smallButton}>
      <Text style={styles.smallButtonText}>{label}</Text>
    </Pressable>
  );
}

function PrimarySmallButton({ label, onPress, icon }: { label: string; onPress: () => void; icon?: React.ReactNode }) {
  return (
    <Pressable onPress={onPress} style={styles.primaryButton}>
      <Text style={styles.primaryButtonText}>{label}</Text>
      {icon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sideHandle: { position: 'absolute', right: 0, top: '44%', width: 42, minHeight: 94, borderTopLeftRadius: 16, borderBottomLeftRadius: 16, backgroundColor: colors.bg, borderWidth: 1, borderRightWidth: 0, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', gap: 7, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: -4, height: 6 }, elevation: 8, zIndex: 30 },
  sideHandleArmed: { backgroundColor: colors.amber, borderColor: colors.amber },
  sideHandleText: { color: colors.amber, fontFamily: fonts.bold, fontSize: 11 },
  sideHandleTextArmed: { color: colors.bg, fontSize: 10 },
  panel: { position: 'absolute', top: 88, left: 10, right: 10, bottom: 14, maxHeight: 680, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 18, overflow: 'hidden', zIndex: 29, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 18, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  header: { minHeight: 62, borderBottomWidth: 1, borderBottomColor: colors.border, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBox: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.amberDim, alignItems: 'center', justifyContent: 'center' },
  tinyIcon: { width: 26, height: 26, borderRadius: 9, backgroundColor: colors.amberDim, alignItems: 'center', justifyContent: 'center', marginTop: 3 },
  iconButton: { width: 34, height: 34, borderRadius: 12, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: 15 },
  meta: { color: colors.secondary, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  messages: { flex: 1 },
  messagesContent: { padding: 12, gap: 10 },
  messageWrap: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  messageWrapUser: { justifyContent: 'flex-end' },
  bubble: { maxWidth: '86%', borderRadius: 16, padding: 11, gap: 10 },
  botBubble: { backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border },
  userBubble: { backgroundColor: colors.amber },
  bubbleText: { color: colors.text, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  userBubbleText: { color: colors.bg, fontFamily: fonts.medium },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 10 },
  promptRow: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingTop: 9, borderTopWidth: 1, borderTopColor: colors.border },
  promptChip: { flex: 1, minHeight: 34, borderRadius: 11, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  promptText: { color: colors.secondary, fontFamily: fonts.bold, fontSize: 11 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10 },
  input: { flex: 1, maxHeight: 92, minHeight: 42, borderRadius: 13, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 9, color: colors.text, fontFamily: fonts.body, fontSize: 13, textAlignVertical: 'top' },
  send: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.45 },
  cardStack: { gap: 8 },
  actionCard: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 14, padding: 12, gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  rowStart: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  cardTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 14 },
  price: { color: colors.amber, fontFamily: fonts.bold, fontSize: 14 },
  asapButton: { backgroundColor: colors.greenDim, borderWidth: 1, borderColor: 'rgba(122,158,126,0.35)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', justifyContent: 'space-between' },
  asapText: { color: colors.green, fontFamily: fonts.bold, fontSize: 12 },
  slotGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  slotChip: { minWidth: 66, height: 34, borderRadius: 11, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  slotText: { color: colors.text, fontFamily: fonts.bold, fontSize: 12 },
  menuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  menuTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 13 },
  settingRow: { minHeight: 46, borderRadius: 12, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  toggleText: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, fontFamily: fonts.bold, fontSize: 11 },
  toggleOn: { color: colors.green, backgroundColor: colors.greenDim },
  toggleOff: { color: colors.secondary, backgroundColor: colors.overlay },
  buttonRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  smallButton: { minHeight: 40, borderRadius: 12, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
  smallButtonText: { color: colors.text, fontFamily: fonts.bold, fontSize: 12 },
  primaryButton: { minHeight: 42, borderRadius: 12, backgroundColor: colors.amber, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
  primaryButtonText: { color: colors.bg, fontFamily: fonts.bold, fontSize: 12 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18, gap: 16, borderWidth: 1, borderColor: colors.border },
  modalTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 20 },
  priceEditor: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  textInput: { minHeight: 46, backgroundColor: colors.elevated, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, color: colors.text, fontFamily: fonts.body, fontSize: 14 },
  inputLabel: { color: colors.secondary, fontFamily: fonts.medium, fontSize: 11, marginBottom: 6 },
  twoCol: { flexDirection: 'row', gap: 12 },
});

const markdownStyles = StyleSheet.create({
  body: { color: colors.text, fontFamily: fonts.body, fontSize: 13, lineHeight: 19 },
  text: { color: colors.text, fontFamily: fonts.body },
  paragraph: { marginTop: 0, marginBottom: 8 },
  strong: { color: colors.text, fontFamily: fonts.bold },
  em: { color: colors.text, fontStyle: 'italic' },
  heading1: { color: colors.text, fontFamily: fonts.bold, fontSize: 18, marginBottom: 8 },
  heading2: { color: colors.text, fontFamily: fonts.bold, fontSize: 16, marginBottom: 7 },
  heading3: { color: colors.text, fontFamily: fonts.bold, fontSize: 14, marginBottom: 6 },
  bullet_list: { marginBottom: 8 },
  ordered_list: { marginBottom: 8 },
  list_item: { marginBottom: 3 },
  bullet_list_icon: { color: colors.amber },
  ordered_list_icon: { color: colors.amber, fontFamily: fonts.bold },
  link: { color: colors.amber, textDecorationLine: 'underline' },
  code_inline: { color: colors.amber, backgroundColor: colors.surface, borderRadius: 6, paddingHorizontal: 4, fontFamily: fonts.medium },
  fence: { color: colors.text, backgroundColor: colors.surface, borderRadius: 10, padding: 10, fontFamily: fonts.body },
  blockquote: { backgroundColor: colors.surface, borderLeftColor: colors.amber, borderLeftWidth: 3, paddingHorizontal: 10, paddingVertical: 6 },
  table: { borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 8, marginVertical: 8 },
  thead: { backgroundColor: colors.surface },
  th: { borderColor: colors.border, borderWidth: 1, padding: 6 },
  tr: { borderColor: colors.border, borderBottomWidth: 1 },
  td: { borderColor: colors.border, borderWidth: 1, padding: 6 },
});
