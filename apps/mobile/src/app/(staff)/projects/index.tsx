import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Project, useStaff } from '@/lib/staff';
import { inr, stageIdx, stageShort, STAGES } from '@/lib/domain';
import { C, Chip, Chips, Empty, F, Gap, Muted, Progress, S, Strong, T } from '@/ui';

export default function Projects() {
  const { state, me, can, refresh, refreshing } = useStaff();
  const [q, setQ] = useState(''), [filter, setFilter] = useState<'active' | 'mine' | 'done' | 'all'>('active');
  const rows = useMemo(() => (state?.erp.projects || []).map(p => {
    const its = (state?.erp.items || []).filter(i => i.projectId === p.id);
    const low = its.length ? its.reduce((a, i) => stageIdx(i.stage) < stageIdx(a) ? i.stage : a, 'closed') : 'survey';
    const prog = its.length ? its.reduce((a, i) => a + stageIdx(i.stage), 0) / (its.length * (STAGES.length - 1)) : 0;
    const mine = p.pm === me?.id || its.some(i => i.installer === me?.id || i.designer === me?.id) || p.survey?.assignee === me?.id;
    return { p, its, low, prog, mine, done: its.length > 0 && its.every(i => i.stage === 'closed') };
  }), [state, me]);
  const list = rows.filter(r => (filter === 'all' || (filter === 'done' ? r.done : filter === 'mine' ? r.mine && !r.done : !r.done))
    && (!q || `${r.p.code} ${r.p.customer} ${r.p.address} ${r.p.phone}`.toLowerCase().includes(q.toLowerCase())));

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        title: 'Projects', headerRight: can('assign') ? () => (
          <Pressable onPress={() => router.push('/projects/new')} hitSlop={10} style={s.add} accessibilityRole="button" accessibilityLabel="New project">
            <T style={{ fontFamily: F.semibold, color: C.onRed }}>+ New</T>
          </Pressable>
        ) : undefined
      }} />
      <FlatList data={list} keyExtractor={r => r.p.id} onRefresh={() => refresh()} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ padding: S.lg, paddingBottom: S.sm }}>
            <TextInput value={q} onChangeText={setQ} placeholder="Search client, code, address" placeholderTextColor={C.faint} style={s.search} clearButtonMode="while-editing" />
            <Gap h={10} />
            <Chips>
              <Chip label="Active" on={filter === 'active'} onPress={() => setFilter('active')} count={rows.filter(r => !r.done).length} />
              <Chip label="Mine" on={filter === 'mine'} onPress={() => setFilter('mine')} count={rows.filter(r => r.mine && !r.done).length} />
              <Chip label="Completed" on={filter === 'done'} onPress={() => setFilter('done')} count={rows.filter(r => r.done).length} />
              <Chip label="All" on={filter === 'all'} onPress={() => setFilter('all')} />
            </Chips>
          </View>
        }
        ListEmptyComponent={<View style={{ padding: S.lg }}><Empty title="No projects here" /></View>}
        renderItem={({ item: r }) => <ProjectRow p={r.p} low={r.low} prog={r.prog} count={r.its.length} money={can('money')} />}
      />
    </View>
  );
}
function ProjectRow({ p, low, prog, count, money }: { p: Project; low: string; prog: number; count: number; money: boolean }) {
  return (
    <Pressable onPress={() => router.push(`/projects/${p.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.soft }]} accessibilityRole="button">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Strong numberOfLines={1} style={{ flex: 1 }}>{p.customer}</Strong><Muted style={{ fontSize: 12.5 }}>{p.code}</Muted>
      </View>
      <Muted numberOfLines={1} style={{ fontSize: 13, marginTop: 2 }}>{count} item{count === 1 ? '' : 's'} · at {stageShort(low)}{money && p.value ? ' · ' + inr(p.value) : ''}{p.address ? ' · ' + p.address : ''}</Muted>
      <Gap h={8} /><Progress value={prog} />
    </Pressable>
  );
}
const s = StyleSheet.create({
  add: { backgroundColor: C.red, paddingHorizontal: 12, paddingVertical: 7 },
  search: { borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface, paddingHorizontal: 12, minHeight: 44, fontFamily: F.regular, fontSize: 15, color: C.ink },
  row: { paddingVertical: 14, paddingHorizontal: S.lg, backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line }
});
