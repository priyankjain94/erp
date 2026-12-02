import { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleProp, StyleSheet,
  Text as RNText, TextInput, TextInputProps, TextStyle, View, ViewStyle
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { C, F, S } from './theme';

export { C, F, S };

/* ---------- text ---------- */
type TP = { children?: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; selectable?: boolean };
export const T = ({ children, style, numberOfLines, selectable }: TP) => <RNText selectable={selectable} numberOfLines={numberOfLines} style={[st.t, style]}>{children}</RNText>;
export const Muted = ({ children, style, numberOfLines }: TP) => <RNText numberOfLines={numberOfLines} style={[st.t, st.muted, style]}>{children}</RNText>;
export const Strong = ({ children, style, numberOfLines }: TP) => <RNText numberOfLines={numberOfLines} style={[st.t, st.strong, style]}>{children}</RNText>;
export const H1 = ({ children, style }: TP) => <RNText style={[st.h1, style]}>{children}</RNText>;
export const H2 = ({ children, style }: TP) => <RNText style={[st.h2, style]}>{children}</RNText>;
/** SemiBold uppercase kicker with the red bar (brand book). */
export const Kicker = ({ children, style }: TP) => (
  <View style={st.kickerRow}><View style={st.kickerBar} /><RNText style={[st.kicker, style]}>{children}</RNText></View>
);

/* ---------- layout ---------- */
export function Screen({ children, onRefresh, refreshing = false, pad = true, footer }: { children: ReactNode; onRefresh?: () => void; refreshing?: boolean; pad?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        style={{ flex: 1 }} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: pad ? S.lg : 0, paddingBottom: (footer ? 96 : 32) + insets.bottom }}
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.ink} colors={[C.red]} /> : undefined}>
        {children}
      </ScrollView>
      {footer ? <View style={[st.footer, { paddingBottom: S.md + insets.bottom }]}>{footer}</View> : null}
    </KeyboardAvoidingView>
  );
}
export const Card = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[st.card, style]}>{children}</View>;
export const Gap = ({ h = S.md }: { h?: number }) => <View style={{ height: h }} />;
export const RowBetween = ({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[st.between, style]}>{children}</View>;
export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return <View style={{ marginTop: S.xl }}><RowBetween style={{ marginBottom: S.sm }}><Kicker>{title}</Kicker>{right}</RowBetween>{children}</View>;
}

/** A tappable list row: title, a line under it, something on the right. */
export function ListRow({ title, sub, right, onPress, accent, last }: { title: string; sub?: string; right?: ReactNode; onPress?: () => void; accent?: boolean; last?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [st.row, last && { borderBottomWidth: 0 }, pressed && { backgroundColor: C.soft }]} accessibilityRole={onPress ? 'button' : undefined}>
      {accent ? <View style={st.rowAccent} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Strong numberOfLines={1}>{title}</Strong>
        {sub ? <Muted numberOfLines={2} style={{ marginTop: 2, fontSize: 13 }}>{sub}</Muted> : null}
      </View>
      {typeof right === 'string' ? <Muted style={{ fontSize: 13, marginLeft: S.sm }}>{right}</Muted> : right}
    </Pressable>
  );
}

/* ---------- controls ---------- */
type BtnKind = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ title, onPress, kind = 'secondary', busy, busyTitle, disabled, small, style, icon }: { title: string; onPress?: () => void | Promise<unknown>; kind?: BtnKind; busy?: boolean; busyTitle?: string; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; icon?: ReactNode }) {
  const [running, setRunning] = useState(false);
  const isBusy = busy || running;
  const press = async () => {
    if (!onPress || isBusy || disabled) return;
    Haptics.selectionAsync().catch(() => {});
    const r = onPress();
    if (r && typeof (r as Promise<unknown>).then === 'function') { setRunning(true); try { await r; } finally { setRunning(false); } }
  };
  const k = kind === 'primary' ? st.btnPrimary : kind === 'danger' ? st.btnDanger : kind === 'ghost' ? st.btnGhost : st.btnSecondary;
  const color = kind === 'primary' ? C.onRed : kind === 'danger' ? C.red : C.ink;
  return (
    <Pressable onPress={press} disabled={disabled || isBusy} accessibilityRole="button" accessibilityState={{ disabled: !!(disabled || isBusy), busy: isBusy }}
      style={({ pressed }) => [st.btn, small && st.btnSmall, k, (disabled || isBusy) && { opacity: 0.55 }, pressed && { opacity: 0.8 }, style]}>
      {isBusy ? <ActivityIndicator size="small" color={color} style={{ marginRight: 8 }} /> : icon ? <View style={{ marginRight: 6 }}>{icon}</View> : null}
      <RNText style={[st.btnText, small && { fontSize: 13 }, { color }]}>{isBusy ? (busyTitle || 'Saving…') : title}</RNText>
    </Pressable>
  );
}
export function Chip({ label, on, onPress, count }: { label: string; on?: boolean; onPress?: () => void; count?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={[st.chip, on && st.chipOn]}>
      <RNText style={[st.chipText, on && { color: C.surface }]}>{label}{count !== undefined ? `  ${count}` : ''}</RNText>
    </Pressable>
  );
}
export function Chips({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  if (!scroll) return <View style={[st.chips, { flexWrap: 'wrap' }]}>{children}</View>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.chips}>{children}</ScrollView>;
}
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <View style={st.seg}>
      {options.map(o => (
        <Pressable key={o.id} onPress={() => onChange(o.id)} style={[st.segItem, value === o.id && st.segOn]} accessibilityRole="tab" accessibilityState={{ selected: value === o.id }}>
          <RNText style={[st.segText, value === o.id && { color: C.surface }]}>{o.label}</RNText>
        </Pressable>
      ))}
    </View>
  );
}
export function Field({ label, error, hint, required, ...p }: TextInputProps & { label: string; error?: string; hint?: string; required?: boolean }) {
  return (
    <View style={{ marginBottom: S.md }}>
      <RNText style={st.label}>{label}{required ? <RNText style={{ color: C.red }}> *</RNText> : null}</RNText>
      <TextInput placeholderTextColor={C.faint} accessibilityLabel={label} {...p} style={[st.input, p.multiline && { minHeight: 84, textAlignVertical: 'top', paddingTop: 10 }, !!error && { borderColor: C.red }, p.style]} />
      {error ? <RNText style={st.err}>{error}</RNText> : hint ? <Muted style={{ fontSize: 12, marginTop: 4 }}>{hint}</Muted> : null}
    </View>
  );
}
export const FieldLabel = ({ children, required }: { children: ReactNode; required?: boolean }) => <RNText style={st.label}>{children}{required ? <RNText style={{ color: C.red }}> *</RNText> : null}</RNText>;
export const Badge = ({ label, strong }: { label: string; strong?: boolean }) => (
  <View style={[st.badge, strong && { backgroundColor: C.red, borderColor: C.red }]}><RNText style={[st.badgeText, strong && { color: C.onRed }]}>{label}</RNText></View>
);
export function Empty({ title, sub }: { title: string; sub?: string }) {
  return <View style={st.empty}><Strong style={{ textAlign: 'center' }}>{title}</Strong>{sub ? <Muted style={{ textAlign: 'center', marginTop: 4 }}>{sub}</Muted> : null}</View>;
}
export const Loading = ({ label = 'Loading…' }: { label?: string }) => (
  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, padding: S.xl }}><ActivityIndicator color={C.red} /><Muted style={{ marginTop: S.md }}>{label}</Muted></View>
);
export const Progress = ({ value }: { value: number }) => (
  <View style={st.bar}><View style={[st.barFill, { width: `${Math.max(0, Math.min(1, value)) * 100}%` }]} /></View>
);

/** A bottom sheet with a list of choices. */
export function PickerSheet<T>({ visible, title, options, onPick, onClose, labelOf, selected }: { visible: boolean; title: string; options: T[]; onPick: (o: T) => void; onClose: () => void; labelOf: (o: T) => string; selected?: (o: T) => boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close" />
      <View style={[st.sheet, { paddingBottom: S.lg + insets.bottom }]}>
        <Kicker>{title}</Kicker>
        <ScrollView style={{ maxHeight: 420, marginTop: S.sm }}>
          {options.map((o, i) => (
            <Pressable key={i} onPress={() => { onPick(o); onClose(); }} style={({ pressed }) => [st.sheetRow, pressed && { backgroundColor: C.soft }]}>
              <RNText style={[st.t, selected?.(o) && { fontFamily: F.semibold }]}>{labelOf(o)}</RNText>
              {selected?.(o) ? <View style={st.dot} /> : null}
            </Pressable>
          ))}
        </ScrollView>
        <Button title="Cancel" kind="ghost" onPress={onClose} style={{ marginTop: S.sm }} />
      </View>
    </Modal>
  );
}
/** A bottom sheet holding a small form. */
export function FormSheet({ visible, title, children, onClose }: { visible: boolean; title: string; children: ReactNode; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={st.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={[st.sheet, { paddingBottom: S.lg + insets.bottom }]}>
          <Kicker>{title}</Kicker>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ marginTop: S.md, maxHeight: 520 }}>{children}</ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---------- toast ---------- */
const ToastCtx = createContext<(msg: string, kind?: 'ok' | 'error') => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const show = useCallback((text: string, kind: 'ok' | 'error' = 'ok') => {
    if (timer.current) clearTimeout(timer.current);
    setMsg({ text, kind });
    if (kind === 'error') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    timer.current = setTimeout(() => setMsg(null), kind === 'error' ? 5000 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? (
        <Pressable onPress={() => setMsg(null)} style={[st.toast, { top: insets.top + 8 }, msg.kind === 'error' && { borderLeftColor: C.red }]} accessibilityRole="alert">
          <RNText style={[st.t, { color: C.surface }]}>{msg.text}</RNText>
        </Pressable>
      ) : null}
    </ToastCtx.Provider>
  );
}

const st = StyleSheet.create({
  t: { fontFamily: F.regular, fontSize: 15, lineHeight: 21, color: C.ink },
  muted: { color: C.muted },
  strong: { fontFamily: F.semibold },
  h1: { fontFamily: F.light, fontSize: 28, lineHeight: 34, color: C.ink, letterSpacing: -0.3 },
  h2: { fontFamily: F.semibold, fontSize: 18, lineHeight: 24, color: C.ink },
  kickerRow: { flexDirection: 'row', alignItems: 'center' },
  kickerBar: { width: 3, height: 12, backgroundColor: C.red, marginRight: 8 },
  kicker: { fontFamily: F.semibold, fontSize: 11.5, letterSpacing: 1.1, color: C.ink, textTransform: 'uppercase' },
  card: { backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2, padding: S.lg },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: S.lg, backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, minHeight: 56 },
  rowAccent: { width: 3, alignSelf: 'stretch', backgroundColor: C.red, marginLeft: -S.lg, marginRight: S.lg - 3 },
  btn: { minHeight: 48, paddingHorizontal: S.lg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', borderWidth: 1 },
  btnSmall: { minHeight: 38, paddingHorizontal: S.md },
  btnPrimary: { backgroundColor: C.red, borderColor: C.red },
  btnSecondary: { backgroundColor: C.surface, borderColor: C.ink },
  btnGhost: { backgroundColor: 'transparent', borderColor: 'transparent' },
  btnDanger: { backgroundColor: C.surface, borderColor: C.red },
  btnText: { fontFamily: F.semibold, fontSize: 15 },
  chips: { flexDirection: 'row', gap: S.sm, paddingVertical: 2 },
  chip: { borderWidth: 1, borderColor: C.line2, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: C.surface },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipText: { fontFamily: F.medium, fontSize: 13, color: C.ink },
  seg: { flexDirection: 'row', borderWidth: 1, borderColor: C.ink },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 9, backgroundColor: C.surface },
  segOn: { backgroundColor: C.ink },
  segText: { fontFamily: F.semibold, fontSize: 13, color: C.ink },
  label: { fontFamily: F.medium, fontSize: 13, color: C.ink2, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface, paddingHorizontal: 12, minHeight: 48, fontFamily: F.regular, fontSize: 16, color: C.ink },
  err: { fontFamily: F.regular, fontSize: 12.5, color: C.red, marginTop: 4 },
  badge: { borderWidth: 1, borderColor: C.line2, paddingHorizontal: 7, paddingVertical: 2, alignSelf: 'flex-start' },
  badgeText: { fontFamily: F.semibold, fontSize: 11, color: C.ink, letterSpacing: 0.3 },
  empty: { padding: S.xl, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2, backgroundColor: C.surface },
  bar: { height: 4, backgroundColor: C.line, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: C.ink },
  scrim: { flex: 1, backgroundColor: '#00000059' },
  sheet: { backgroundColor: C.bg, padding: S.lg, borderTopWidth: 3, borderTopColor: C.red },
  sheetRow: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  dot: { width: 8, height: 8, backgroundColor: C.red },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: S.lg, paddingTop: S.md, backgroundColor: C.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line2 },
  toast: { position: 'absolute', left: 12, right: 12, backgroundColor: C.ink, padding: 14, borderLeftWidth: 4, borderLeftColor: C.surface, zIndex: 999, elevation: 8 }
});
