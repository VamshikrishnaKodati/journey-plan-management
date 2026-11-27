import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  api,
  errorMessage,
  money,
  newOperationId,
  tokenStore,
} from "./src/api";
import type {
  DirectoryCustomer,
  Plan,
  Stop,
  StopStatus,
  Today,
  User,
} from "./src/api";

const CACHE_KEY = "journey.today.v1";
const C = {
  green: "#185d46",
  greenDark: "#124635",
  greenSoft: "#e7f3ec",
  bg: "#f7f8f8",
  card: "#ffffff",
  text: "#182720",
  muted: "#52645b",
  line: "#dce3df",
  amber: "#8a5a00",
  amberSoft: "#fff4d6",
  red: "#a22b2b",
  redSoft: "#fdecec",
  blue: "#1d4e89",
  blueSoft: "#e8f1fb",
};

const STATUS: Record<
  StopStatus,
  { label: string; color: string; background: string }
> = {
  pending: { label: "Pending", color: C.amber, background: C.amberSoft },
  visited: { label: "Visited", color: C.green, background: C.greenSoft },
  missed: { label: "Missed", color: C.red, background: C.redSoft },
  zero_sales: { label: "Zero sales", color: C.blue, background: C.blueSoft },
};

type Route =
  | { name: "login" }
  | { name: "today" }
  | { name: "stop"; stop: Stop }
  | { name: "admin" };

type StopSection = { plan: Plan | null; title: string; data: Stop[] };

function formatDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function formatTime(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  });
}

function StatusPill({ status }: { status: StopStatus }) {
  const meta = STATUS[status] || STATUS.pending;
  return (
    <View style={[styles.pill, { backgroundColor: meta.background }]}>
      <Text style={[styles.pillText, { color: meta.color }]}>{meta.label}</Text>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Shell />
      <StatusBar style="dark" />
    </SafeAreaProvider>
  );
}

function Shell() {
  const [booting, setBooting] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [route, setRoute] = useState<Route>({ name: "login" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await tokenStore.get();
      if (!saved) {
        if (!cancelled) setBooting(false);
        return;
      }
      try {
        const me = await api.me(saved);
        if (cancelled) return;
        setToken(saved);
        setUser(me);
        setRoute(me.role === "admin" ? { name: "admin" } : { name: "today" });
      } catch {
        await tokenStore.clear();
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (route.name === "stop") {
          setRoute({ name: "today" });
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [route.name]);

  async function login(username: string, password: string) {
    const result = await api.login(username, password);
    await tokenStore.set(result.token);
    setToken(result.token);
    setUser(result.user);
    setRoute(
      result.user.role === "admin" ? { name: "admin" } : { name: "today" },
    );
  }

  async function logout() {
    if (token) {
      try {
        await api.logout(token);
      } catch {}
    }
    await tokenStore.clear();
    setToken(null);
    setUser(null);
    setRoute({ name: "login" });
  }

  if (booting)
    return (
      <SafeAreaView style={styles.centered}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>JP</Text>
        </View>
        <ActivityIndicator color={C.green} style={{ marginTop: 20 }} />
      </SafeAreaView>
    );

  if (route.name === "login" || !token || !user)
    return <LoginScreen onLogin={login} />;

  if (route.name === "admin")
    return <AdminScreen user={user} onLogout={logout} />;

  if (route.name === "stop")
    return (
      <StopScreen
        token={token}
        stop={route.stop}
        onBack={() => setRoute({ name: "today" })}
      />
    );

  return (
    <TodayScreen
      token={token}
      user={user}
      onLogout={logout}
      onOpenStop={(stop) => setRoute({ name: "stop", stop })}
    />
  );
}

function LoginScreen({
  onLogin,
}: {
  onLogin: (username: string, password: string) => Promise<void>;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onLogin(username.trim(), password);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.loginContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brandMark}>
            <Text style={styles.brandMarkText}>JP</Text>
          </View>
          <Text style={styles.loginTitle}>Journey Plan</Text>
          <Text style={styles.loginSubtitle}>
            Van sales field companion. Plan the day, visit every customer, and
            capture orders.
          </Text>
          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <View style={styles.field}>
            <Text style={styles.label}>Username</Text>
            <TextInput
              style={styles.input}
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="username"
              placeholder="vansales_test01"
              placeholderTextColor="#8a9a91"
            />
          </View>
          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <TextInput
              style={styles.input}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              textContentType="password"
              placeholder="Your password"
              placeholderTextColor="#8a9a91"
              onSubmitEditing={submit}
            />
          </View>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
              busy && styles.disabled,
            ]}
            onPress={submit}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Sign in"
          >
            {busy ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>Sign in</Text>
            )}
          </Pressable>
          <View style={styles.demoHint}>
            <Text style={styles.demoHintTitle}>Demo account</Text>
            <Text style={styles.demoHintText}>
              vansales_test01 · JourneyDemo!2026
            </Text>
          </View>
          <Text style={styles.serverHint}>Server: {api.url}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function TodayScreen({
  token,
  user,
  onLogout,
  onOpenStop,
}: {
  token: string;
  user: User;
  onLogout: () => void;
  onOpenStop: (stop: Stop) => void;
}) {
  const [data, setData] = useState<Today | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [unplannedOpen, setUnplannedOpen] = useState(false);

  const load = useCallback(
    async (mode: "initial" | "refresh" | "silent") => {
      if (mode === "initial") setLoading(true);
      if (mode === "refresh") setRefreshing(true);
      try {
        const fresh = await api.today(token);
        setData(fresh);
        setError(null);
        setOffline(false);
        setCachedAt(null);
        await AsyncStorage.setItem(
          CACHE_KEY,
          JSON.stringify({ data: fresh, savedAt: new Date().toISOString() }),
        );
      } catch (failure) {
        const cached = await AsyncStorage.getItem(CACHE_KEY);
        if (cached) {
          try {
            const parsed = JSON.parse(cached) as {
              data: Today;
              savedAt: string;
            };
            setData(parsed.data);
            setOffline(true);
            setCachedAt(parsed.savedAt);
          } catch {
            setError(errorMessage(failure));
          }
        } else {
          setError(errorMessage(failure));
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );

  useEffect(() => {
    void load("initial");
  }, [load]);

  const plans = useMemo(() => data?.plans ?? [], [data]);

  const counts = useMemo(() => {
    const stops = data?.stops || [];
    return {
      total: stops.length,
      done: stops.filter(
        (stop) => stop.status === "visited" || stop.status === "zero_sales",
      ).length,
      pending: stops.filter((stop) => stop.status === "pending").length,
      missed: stops.filter((stop) => stop.status === "missed").length,
    };
  }, [data]);

  const sections = useMemo<StopSection[]>(() => {
    if (!data) return [];
    const plans: StopSection[] = data.plans
      .map((plan) => ({
        plan,
        title: plan.name,
        data: data.stops.filter((stop) => stop.plan_id === plan.id),
      }))
      .filter((section) => section.data.length > 0);
    const orphaned = data.stops.filter(
      (stop) => !data.plans.some((plan) => plan.id === stop.plan_id),
    );
    if (orphaned.length)
      plans.push({ plan: null, title: "Other visits", data: orphaned });
    return plans;
  }, [data]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <View style={styles.topIdentity}>
          <View style={styles.smallBrand}>
            <Text style={styles.smallBrandText}>JP</Text>
          </View>
          <View>
            <Text style={styles.greeting}>Hello, {user.name.split(" ")[0]}</Text>
            <Text style={styles.topMeta}>{user.username}</Text>
          </View>
        </View>
        <Pressable
          onPress={onLogout}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
        >
          <Text style={styles.textButtonLabel}>Sign out</Text>
        </Pressable>
      </View>

      <SectionList<Stop, StopSection>
        sections={sections}
        keyExtractor={(item) => String(item.id)}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void load("refresh")}
            colors={[C.green]}
            tintColor={C.green}
          />
        }
        ListHeaderComponent={
          <View>
            <Text style={styles.pageTitle}>Today&apos;s journey</Text>
            <Text style={styles.pageSubtitle}>
              {data ? formatDate(data.date) : "Loading your route"}
            </Text>
            <View style={styles.counts}>
              <Count label="Stops" value={counts.total} />
              <Count label="Done" value={counts.done} />
              <Count label="Pending" value={counts.pending} />
              <Count label="Missed" value={counts.missed} />
            </View>
            {offline ? (
              <View style={styles.offlineBanner}>
                <View style={styles.flex}>
                  <Text style={styles.offlineTitle}>Offline snapshot</Text>
                  <Text style={styles.offlineText}>
                    Showing the last saved route
                    {cachedAt ? ` from ${formatTime(cachedAt)}` : ""}. Reconnect
                    to save visits.
                  </Text>
                </View>
                <Pressable
                  onPress={() => void load("refresh")}
                  accessibilityRole="button"
                  accessibilityLabel="Retry connection"
                  style={styles.smallButton}
                >
                  <Text style={styles.smallButtonText}>Retry</Text>
                </Pressable>
              </View>
            ) : error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
                <Pressable
                  onPress={() => void load("refresh")}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading today's journey"
                  style={styles.smallButton}
                >
                  <Text style={styles.smallButtonText}>Retry</Text>
                </Pressable>
              </View>
            ) : null}
            <Pressable
              onPress={() => setUnplannedOpen(true)}
              disabled={!data?.plans.length}
              accessibilityRole="button"
              accessibilityLabel="Add an unplanned customer"
              style={({ pressed }) => [
                styles.secondaryButton,
                pressed && styles.pressed,
                !data?.plans.length && styles.disabled,
              ]}
            >
              <Text style={styles.secondaryButtonText}>
                + Add unplanned customer
              </Text>
            </Pressable>
            {sections.length ? (
              <Text style={styles.sectionHint}>
                Tap a customer to record the visit and order.
              </Text>
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            <Text style={styles.sectionCount}>
              {section.data.length}{" "}
              {section.data.length === 1 ? "customer" : "customers"}
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <StopRow stop={item} onPress={() => onOpenStop(item)} />
        )}
        ListEmptyComponent={
          loading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator color={C.green} />
              <Text style={styles.mutedText}>Loading today&apos;s plan…</Text>
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No visits assigned today</Text>
              <Text style={styles.mutedText}>
                Your administrator can activate a journey plan or assign a
                route. Pull down to refresh.
              </Text>
            </View>
          )
        }
      />

      <UnplannedModal
        visible={unplannedOpen}
        token={token}
        plans={plans}
        onClose={() => setUnplannedOpen(false)}
        onAdded={() => {
          setUnplannedOpen(false);
          void load("silent");
        }}
      />
    </SafeAreaView>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.count}>
      <Text style={styles.countValue}>{value}</Text>
      <Text style={styles.countLabel}>{label}</Text>
    </View>
  );
}

function StopRow({ stop, onPress }: { stop: Stop; onPress: () => void }) {
  const place = [stop.town, stop.zone].filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${stop.name}, ${STATUS[stop.status]?.label || "Pending"}`}
      style={({ pressed }) => [styles.stopCard, pressed && styles.pressed]}
    >
      <View style={styles.stopIndex}>
        <Text style={styles.stopIndexText}>
          {stop.unplanned ? "+" : stop.position + 1}
        </Text>
      </View>
      <View style={styles.flex}>
        <View style={styles.rowBetween}>
          <Text style={styles.stopName} numberOfLines={1}>
            {stop.name}
          </Text>
          <StatusPill status={stop.status} />
        </View>
        <Text style={styles.stopMeta} numberOfLines={1}>
          {stop.code}
          {place ? ` · ${place}` : ""}
        </Text>
        <Text style={styles.stopAddress} numberOfLines={1}>
          {stop.address}
        </Text>
        {stop.notes ? (
          <Text style={styles.stopNote} numberOfLines={1}>
            Note: {stop.notes}
          </Text>
        ) : null}
      </View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
}

function UnplannedModal({
  visible,
  token,
  plans,
  onClose,
  onAdded,
}: {
  visible: boolean;
  token: string;
  plans: Plan[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [customers, setCustomers] = useState<DirectoryCustomer[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [planId, setPlanId] = useState<number | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);

  useEffect(() => {
    if (!visible) return;
    setSearch("");
    setError(null);
    setPlanId(plans[0]?.id ?? null);
    setLoading(true);
    api
      .directory(token)
      .then(setCustomers)
      .catch((failure) => setError(errorMessage(failure)))
      .finally(() => setLoading(false));
  }, [visible, token, plans]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return customers;
    return customers.filter((customer) =>
      `${customer.name} ${customer.code} ${customer.address} ${customer.zone}`
        .toLowerCase()
        .includes(query),
    );
  }, [customers, search]);

  async function add(customer: DirectoryCustomer) {
    if (!planId) return;
    setAddingId(customer.id);
    setError(null);
    try {
      await api.addUnplanned(token, planId, customer.id);
      onAdded();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setAddingId(null);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safe}>
        <View style={styles.modalHeader}>
          <View style={styles.flex}>
            <Text style={styles.modalTitle}>Add unplanned customer</Text>
            <Text style={styles.topMeta}>From today&apos;s route company</Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
          >
            <Text style={styles.textButtonLabel}>Close</Text>
          </Pressable>
        </View>
        {plans.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.planPicker}
          >
            {plans.map((plan) => (
              <Pressable
                key={plan.id}
                onPress={() => setPlanId(plan.id)}
                style={[
                  styles.planChip,
                  planId === plan.id && styles.planChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.planChipText,
                    planId === plan.id && styles.planChipTextActive,
                  ]}
                >
                  {plan.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.modalBody}>
          <TextInput
            style={styles.input}
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, code, address, or zone"
            placeholderTextColor="#8a9a91"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}
          <FlatList
            data={filtered}
            keyExtractor={(item) => String(item.id)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.modalList}
            ListEmptyComponent={
              loading ? (
                <View style={styles.loadingBlock}>
                  <ActivityIndicator color={C.green} />
                  <Text style={styles.mutedText}>Finding customers…</Text>
                </View>
              ) : (
                <Text style={styles.mutedText}>
                  No unplanned customers are available for this route.
                </Text>
              )
            }
            renderItem={({ item }) => (
              <View style={styles.directoryRow}>
                <View style={styles.flex}>
                  <Text style={styles.directoryName}>{item.name}</Text>
                  <Text style={styles.stopMeta}>
                    {item.code}
                    {item.zone ? ` · ${item.zone}` : ""}
                  </Text>
                  <Text style={styles.stopAddress} numberOfLines={1}>
                    {item.address}
                  </Text>
                </View>
                <Pressable
                  onPress={() => void add(item)}
                  disabled={addingId !== null || !planId}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${item.name}`}
                  style={({ pressed }) => [
                    styles.addButton,
                    pressed && styles.pressed,
                    (addingId !== null || !planId) && styles.disabled,
                  ]}
                >
                  {addingId === item.id ? (
                    <ActivityIndicator color={C.green} size="small" />
                  ) : (
                    <Text style={styles.addButtonText}>Add</Text>
                  )}
                </Pressable>
              </View>
            )}
          />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function StopScreen({
  token,
  stop,
  onBack,
}: {
  token: string;
  stop: Stop;
  onBack: () => void;
}) {
  const [current, setCurrent] = useState(stop);
  const [status, setStatus] = useState<StopStatus>(stop.status);
  const [notes, setNotes] = useState(stop.notes || "");
  const [addOrder, setAddOrder] = useState(false);
  const [description, setDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operationId = useRef(newOperationId());

  useEffect(() => {
    if (status === "pending" || status === "missed") setAddOrder(false);
  }, [status]);

  const total = useMemo(() => {
    const qty = Number(quantity);
    const price = Number(unitPrice);
    if (!Number.isFinite(qty) || !Number.isFinite(price) || price <= 0)
      return null;
    return `₹${(qty * price).toFixed(2)}`;
  }, [quantity, unitPrice]);

  function validate() {
    if (addOrder) {
      if (!description.trim()) return "Enter the order item.";
      const qty = Number(quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 10000)
        return "Quantity must be a whole number from 1 to 10,000.";
      if (!/^\d{1,7}(\.\d{1,2})?$/.test(unitPrice.trim()))
        return "Enter a price like 250 or 249.50.";
    }
    return null;
  }

  async function save() {
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const result = await api.saveStop(token, current.id, {
        operationId: operationId.current,
        version: current.version,
        status,
        notes: notes.trim(),
        ...(addOrder
          ? {
              order: {
                description: description.trim(),
                quantity: Number(quantity),
                unitPrice: unitPrice.trim(),
              },
            }
          : {}),
      });
      setCurrent((value) => ({
        ...value,
        status,
        notes: notes.trim(),
        version: result.version,
      }));
      operationId.current = newOperationId();
      Alert.alert(
        "Visit saved",
        `${current.name} · ${STATUS[status].label}`,
        [{ text: "Back to journey", onPress: onBack }],
      );
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  function call() {
    Linking.openURL(`tel:${current.phone}`).catch(() =>
      setError("This device cannot start a call."),
    );
  }

  function map() {
    if (current.latitude == null || current.longitude == null) return;
    Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${current.latitude},${current.longitude}`,
    ).catch(() => setError("This device cannot open a map."));
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to today's journey"
          style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
        >
          <Text style={styles.textButtonLabel}>‹ Back</Text>
        </Pressable>
        <Text style={styles.topMeta}>Visit · v{current.version}</Text>
        <Pressable
          onPress={() => void save()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel="Save visit"
          style={({ pressed }) => [
            styles.saveButton,
            pressed && styles.pressed,
            saving && styles.disabled,
          ]}
        >
          {saving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.saveButtonText}>Save</Text>
          )}
        </Pressable>
      </View>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.stopContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.customerCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.customerName}>{current.name}</Text>
              <StatusPill status={status} />
            </View>
            <Text style={styles.stopMeta}>
              {current.code}
              {current.town ? ` · ${current.town}` : ""}
              {current.zone ? ` · ${current.zone}` : ""}
            </Text>
            <Text style={styles.customerAddress}>{current.address}</Text>
            <View style={styles.actionRow}>
              <Pressable
                onPress={call}
                accessibilityRole="button"
                accessibilityLabel={`Call ${current.phone}`}
                style={({ pressed }) => [
                  styles.contactButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.contactButtonText}>Call {current.phone}</Text>
              </Pressable>
              {current.latitude != null && current.longitude != null ? (
                <Pressable
                  onPress={map}
                  accessibilityRole="button"
                  accessibilityLabel="Open customer location"
                  style={({ pressed }) => [
                    styles.contactButton,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.contactButtonText}>Map</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <View style={styles.infoCard}>
            <Info label="Plan" value={current.plan_name} />
            <Info label="Stockist" value={current.stockist_name || "—"} />
            <Info
              label="Last order"
              value={
                current.last_order_cents == null
                  ? "—"
                  : `${money(current.last_order_cents)}${
                      current.last_order_at
                        ? ` · ${formatDate(current.last_order_at.slice(0, 10))}`
                        : ""
                    }`
              }
            />
            <Info
              label="Average order"
              value={money(current.average_order_cents)}
            />
          </View>

          {error ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={styles.formTitle}>Visit outcome</Text>
          <View style={styles.statusGrid}>
            {(Object.keys(STATUS) as StopStatus[]).map((value) => {
              const meta = STATUS[value];
              const active = status === value;
              return (
                <Pressable
                  key={value}
                  onPress={() => setStatus(value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={meta.label}
                  style={[
                    styles.statusChoice,
                    active && {
                      borderColor: meta.color,
                      backgroundColor: meta.background,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusChoiceText,
                      active && { color: meta.color },
                    ]}
                  >
                    {meta.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.formTitle}>Notes</Text>
          <TextInput
            style={[styles.input, styles.notesInput]}
            value={notes}
            onChangeText={setNotes}
            placeholder="Stock feedback, shelf issues, follow-up…"
            placeholderTextColor="#8a9a91"
            multiline
            maxLength={2000}
            textAlignVertical="top"
          />
          <Text style={styles.counter}>{notes.length}/2000</Text>

          {status === "visited" || status === "zero_sales" ? (
            <View style={styles.orderCard}>
              <Pressable
                onPress={() => setAddOrder((value) => !value)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: addOrder }}
                accessibilityLabel="Add an order"
                style={styles.checkRow}
              >
                <View style={[styles.checkbox, addOrder && styles.checkboxOn]}>
                  {addOrder ? <Text style={styles.checkmark}>✓</Text> : null}
                </View>
                <View style={styles.flex}>
                  <Text style={styles.formTitle}>Add an order</Text>
                  <Text style={styles.mutedText}>
                    Record a line item for this visit.
                  </Text>
                </View>
              </Pressable>
              {addOrder ? (
                <View style={styles.orderFields}>
                  <View style={styles.field}>
                    <Text style={styles.label}>Item</Text>
                    <TextInput
                      style={styles.input}
                      value={description}
                      onChangeText={setDescription}
                      placeholder="e.g. Sunflower oil 1 L"
                      placeholderTextColor="#8a9a91"
                      maxLength={150}
                    />
                  </View>
                  <View style={styles.inlineFields}>
                    <View style={[styles.field, styles.flex]}>
                      <Text style={styles.label}>Quantity</Text>
                      <TextInput
                        style={styles.input}
                        value={quantity}
                        onChangeText={setQuantity}
                        keyboardType="number-pad"
                        maxLength={5}
                      />
                    </View>
                    <View style={[styles.field, styles.flex]}>
                      <Text style={styles.label}>Unit price (₹)</Text>
                      <TextInput
                        style={styles.input}
                        value={unitPrice}
                        onChangeText={setUnitPrice}
                        keyboardType="decimal-pad"
                        placeholder="250.00"
                        placeholderTextColor="#8a9a91"
                        maxLength={10}
                      />
                    </View>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={styles.label}>Line total</Text>
                    <Text style={styles.total}>{total || "—"}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          <Pressable
            onPress={() => void save()}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Save visit"
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.pressed,
              saving && styles.disabled,
            ]}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>Save visit</Text>
            )}
          </Pressable>
          <Text style={styles.saveHint}>
            Saves the outcome, notes, and optional order for {current.name}.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function AdminScreen({ user, onLogout }: { user: User; onLogout: () => void }) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.centered}>
        <View style={styles.brandMark}>
          <Text style={styles.brandMarkText}>JP</Text>
        </View>
        <Text style={styles.pageTitle}>Administrator account</Text>
        <Text style={[styles.mutedText, styles.adminText]}>
          Hello {user.name}. The mobile companion is built for van sales visits.
          Use the web dashboard for planning, routes, customers, and reports.
        </Text>
        <Text style={styles.serverHint}>{api.url}</Text>
        <Pressable
          onPress={onLogout}
          accessibilityRole="button"
          accessibilityLabel="Sign out"
          style={({ pressed }) => [
            styles.primaryButton,
            styles.adminButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.primaryButtonText}>Sign out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  flex: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loginContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  brandMark: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  brandMarkText: { color: "#fff", fontSize: 24, fontWeight: "700" },
  smallBrand: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
  },
  smallBrandText: { color: "#fff", fontSize: 15, fontWeight: "700" },
  loginTitle: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "700",
    color: C.text,
    marginTop: 24,
  },
  loginSubtitle: {
    fontSize: 16,
    lineHeight: 24,
    color: C.muted,
    marginTop: 8,
    marginBottom: 28,
    maxWidth: 420,
  },
  field: { marginBottom: 16 },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: C.text,
    marginBottom: 6,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 10,
    backgroundColor: C.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: C.text,
  },
  notesInput: { minHeight: 112, paddingTop: 12 },
  primaryButton: {
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    marginTop: 8,
  },
  primaryButtonText: { color: "#fff", fontSize: 16, fontWeight: "600" },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.green,
    backgroundColor: C.card,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 20,
    paddingHorizontal: 16,
  },
  secondaryButtonText: { color: C.green, fontSize: 15, fontWeight: "600" },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.5 },
  demoHint: {
    marginTop: 28,
    padding: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.card,
  },
  demoHintTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: C.green,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  demoHintText: { fontSize: 14, color: C.muted, marginTop: 4 },
  serverHint: {
    fontSize: 11,
    color: "#7b8b82",
    marginTop: 20,
    textAlign: "center",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.redSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#f0c4c4",
    padding: 12,
    marginBottom: 16,
  },
  errorText: { flex: 1, color: C.red, fontSize: 14, lineHeight: 20 },
  offlineBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.amberSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#efdcaa",
    padding: 12,
    marginTop: 16,
  },
  offlineTitle: { fontSize: 14, fontWeight: "700", color: C.amber },
  offlineText: { fontSize: 13, color: C.amber, marginTop: 2, lineHeight: 18 },
  smallButton: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#d9c07e",
    alignItems: "center",
    justifyContent: "center",
  },
  smallButtonText: { fontSize: 13, fontWeight: "600", color: C.amber },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: C.card,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
    gap: 12,
  },
  topIdentity: { flexDirection: "row", alignItems: "center", gap: 10 },
  greeting: { fontSize: 15, fontWeight: "700", color: C.text },
  topMeta: { fontSize: 12, color: C.muted },
  textButton: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  textButtonLabel: { color: C.green, fontSize: 15, fontWeight: "600" },
  listContent: { padding: 16, paddingBottom: 40 },
  pageTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    color: C.text,
    marginTop: 8,
  },
  pageSubtitle: { fontSize: 15, color: C.muted, marginTop: 4 },
  counts: {
    flexDirection: "row",
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    marginTop: 20,
    paddingVertical: 14,
  },
  count: { flex: 1, alignItems: "center" },
  countValue: {
    fontSize: 24,
    fontWeight: "700",
    color: C.green,
    fontVariant: ["tabular-nums"],
  },
  countLabel: { fontSize: 12, color: C.muted, marginTop: 2 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginTop: 26,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 17, fontWeight: "700", color: C.text },
  sectionCount: { fontSize: 12, color: C.muted },
  sectionHint: { fontSize: 13, color: C.muted, marginTop: 12 },
  stopCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  stopIndex: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: C.greenSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  stopIndexText: { color: C.green, fontWeight: "700", fontSize: 15 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  stopName: { flex: 1, fontSize: 16, fontWeight: "700", color: C.text },
  stopMeta: { fontSize: 12, color: C.muted, marginTop: 3 },
  stopAddress: { fontSize: 13, color: C.muted, marginTop: 3 },
  stopNote: { fontSize: 12, color: C.green, marginTop: 4 },
  chevron: { fontSize: 24, color: "#8a9a91", marginLeft: 2 },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  pillText: { fontSize: 11, fontWeight: "700" },
  loadingBlock: { alignItems: "center", paddingVertical: 40, gap: 10 },
  mutedText: { fontSize: 14, color: C.muted, lineHeight: 21 },
  emptyCard: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 20,
    marginTop: 20,
    gap: 6,
  },
  emptyTitle: { fontSize: 16, fontWeight: "700", color: C.text },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
    backgroundColor: C.card,
    gap: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: "700", color: C.text },
  planPicker: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  planChip: {
    minHeight: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.card,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  planChipActive: { backgroundColor: C.green, borderColor: C.green },
  planChipText: { fontSize: 13, color: C.text, fontWeight: "600" },
  planChipTextActive: { color: "#fff" },
  modalBody: { flex: 1, padding: 16 },
  modalList: { paddingTop: 12, paddingBottom: 40 },
  directoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  directoryName: { fontSize: 15, fontWeight: "700", color: C.text },
  addButton: {
    minWidth: 60,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: C.greenSoft,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  addButtonText: { color: C.green, fontWeight: "700", fontSize: 14 },
  saveButton: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: C.green,
    alignItems: "center",
    justifyContent: "center",
  },
  saveButtonText: { color: "#fff", fontWeight: "700", fontSize: 14 },
  stopContent: { padding: 16, paddingBottom: 48 },
  customerCard: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 16,
  },
  customerName: { flex: 1, fontSize: 22, fontWeight: "700", color: C.text },
  customerAddress: {
    fontSize: 14,
    color: C.muted,
    lineHeight: 21,
    marginTop: 8,
  },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 14, flexWrap: "wrap" },
  contactButton: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.line,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: C.bg,
  },
  contactButtonText: { color: C.green, fontSize: 14, fontWeight: "600" },
  infoCard: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 16,
    marginTop: 14,
    gap: 10,
  },
  infoRow: { flexDirection: "row", gap: 12 },
  infoLabel: { width: 110, fontSize: 13, color: C.muted },
  infoValue: { flex: 1, fontSize: 13, color: C.text, fontWeight: "600" },
  formTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: C.text,
    marginTop: 20,
    marginBottom: 8,
  },
  statusGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  statusChoice: {
    flexBasis: "48%",
    flexGrow: 1,
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.card,
    alignItems: "center",
    justifyContent: "center",
  },
  statusChoiceText: { fontSize: 14, fontWeight: "600", color: C.muted },
  counter: {
    fontSize: 11,
    color: "#7b8b82",
    textAlign: "right",
    marginTop: 4,
  },
  orderCard: {
    backgroundColor: C.card,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 12,
    padding: 16,
    marginTop: 18,
  },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxOn: { backgroundColor: C.green, borderColor: C.green },
  checkmark: { color: "#fff", fontSize: 15, fontWeight: "700" },
  orderFields: { marginTop: 8 },
  inlineFields: { flexDirection: "row", gap: 12 },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  total: { fontSize: 18, fontWeight: "700", color: C.green },
  saveHint: {
    fontSize: 12,
    color: C.muted,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 18,
  },
  adminText: { textAlign: "center", marginTop: 12, maxWidth: 420 },
  adminButton: { alignSelf: "stretch", marginTop: 24 },
});
