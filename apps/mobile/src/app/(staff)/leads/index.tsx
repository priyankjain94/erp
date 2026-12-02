import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Lead, useStaff } from '@/lib/staff';
import { ago, fmtDate, inr, LEAD_STAGES, leadStageName, OPEN_STAGES, today } from '@/lib/domain';
import { Badge, C, Chip, Chips, Empty, F, Gap, Muted, S, Segmented, Strong, T } from '@/ui';

type View_ = 'leads' | 'inbox';

export default function Leads() {
  const { state, me, refresh, refreshing } = useStaff();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<View_>(params.view === 'inbox' ? 'inbox' : 'leads');
  const [q, setQ] = useState(''), [stage, setStage] = useState<string>('open'), [mine, setMine] = useState(true);
  const base = useMemo(() => (state?.crm.leads || []).filter(l => (!mine || l.owner === me?.name) && (!q || `${l.name} ${l.phone} ${l.area} ${l.interest}`.toLowerCase().includes(q.toLowerCase()))), [state, mine, me, q]);
  const counts = useMemo(() => { const c: Record<string, number> = { open: 0 }; for (const l of base) { c[l.stage] = (c[l.stage] || 0) + 1; if (OPEN_STAGES.includes(l.stage)) c.open++; } return c; }, [base]);
  const list = useMemo(() => {
    if (view === 'inbox') return base.filter(l => l.msgs.length).sort((a, b) => b.msgs[b.msgs.length - 1].t - a.msgs[a.msgs.length - 1].t);
    const f = base.filter(l => stage === 'open' ? OPEN_STAGES.includes(l.stage) : l.stage === stage);
    return f.sort((a, b) => (a.fu || '9999').localeCompare(b.fu || '9999') || b.created - a.created);
  }, [base, view, stage]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        title: 'Leads', headerRight: () => (
          <Pressable onPress={() => router.push('/leads/new')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Add lead" style={s.add}>
            <T style={{ fontFamily: F.semibold, color: C.onRed }}>+ Add lead</T>
          </Pressable>
        )
      }} />
      <FlatList
        data={list} keyExtractor={l => l.id} onRefresh={() => refresh()} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ padding: S.lg, paddingBottom: S.sm }}>
            <Segmented value={view} onChange={setView} options={[{ id: 'leads', label: 'Leads' }, { id: 'inbox', label: 'WhatsApp inbox' }]} />
            <Gap h={12} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search name, number, area" placeholderTextColor={C.faint} style={s.search} clearButtonMode="while-editing" returnKeyType="search" />
            <Gap h={10} />
            <Chips>
              <Chip label="Mine" on={mine} onPress={() => setMine(true)} /><Chip label="Everyone's" on={!mine} onPress={() => setMine(false)} />
              {view === 'leads' && <View style={{ width: 1, backgroundColor: C.line2, marginHorizontal: 2 }} />}
              {view === 'leads' && <Chip label="All open" count={counts.open || 0} on={stage === 'open'} onPress={() => setStage('open')} />}
              {view === 'leads' && LEAD_STAGES.map(st => <Chip key={st.id} label={st.name} count={counts[st.id] || 0} on={stage === st.id} onPress={() => setStage(st.id)} />)}
            </Chips>
          </View>
        }
        ListEmptyComponent={<View style={{ padding: S.lg }}><Empty title={view === 'inbox' ? 'No WhatsApp conversations' : 'No leads here'} sub={mine ? "Showing only your leads. Tap Everyone's to see all." : undefined} /></View>}
        renderItem={({ item }) => view === 'inbox' ? <InboxRow l={item} /> : <LeadRow l={item} />}
      />
    </View>
  );
}

function LeadRow({ l }: { l: Lead }) {
  const overdue = !!l.fu && l.fu < today() && OPEN_STAGES.includes(l.stage);
  return (
    <Pressable onPress={() => router.push(`/leads/${l.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.soft }]} accessibilityRole="button">
      {overdue ? <View style={s.accent} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Strong numberOfLines={1} style={{ flexShrink: 1 }}>{l.name}</Strong>
          {l.dup ? <Badge label="SAME NUMBER" /> : null}
        </View>
        <Muted numberOfLines={1} style={{ fontSize: 13, marginTop: 2 }}>{leadStageName(l.stage)} · {l.interest || 'Interiors'}{l.area ? ' · ' + l.area : ''}{l.value ? ' · ' + inr(l.value) : ''}</Muted>
      </View>
      <Muted style={{ fontSize: 12.5, marginLeft: 8, color: overdue ? C.red : C.muted }}>{l.fu && OPEN_STAGES.includes(l.stage) ? (overdue ? 'Overdue' : fmtDate(l.fu)) : ago(l.created)}</Muted>
    </Pressable>
  );
}
function InboxRow({ l }: { l: Lead }) {
  const m = l.msgs[l.msgs.length - 1], theirs = m.from === 'them';
  return (
    <Pressable onPress={() => router.push(`/leads/${l.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.soft }]} accessibilityRole="button">
      {theirs ? <View style={s.dot} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Strong numberOfLines={1}>{l.name}</Strong>
        <Muted numberOfLines={1} style={{ fontSize: 13, marginTop: 2, color: theirs ? C.ink : C.muted }}>{theirs ? '' : 'You: '}{m.text || (m.tpl ? 'Template message' : 'Message')}</Muted>
      </View>
      <Muted style={{ fontSize: 12.5, marginLeft: 8 }}>{ago(m.t)}</Muted>
    </Pressable>
  );
}
const s = StyleSheet.create({
  add: { backgroundColor: C.red, paddingHorizontal: 12, paddingVertical: 7 },
  search: { borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface, paddingHorizontal: 12, minHeight: 44, fontFamily: F.regular, fontSize: 15, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, paddingHorizontal: S.lg, backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, minHeight: 62 },
  accent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: C.red },
  dot: { width: 8, height: 8, backgroundColor: C.red, marginRight: 10 }
});
