import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Task, useStaff } from '@/lib/staff';
import { fmtDate, today } from '@/lib/domain';
import { Badge, C, Chip, Chips, Empty, F, Muted, S, Segmented, Strong, T } from '@/ui';

export default function Tasks() {
  const { state, me, can, userName, refresh, refreshing } = useStaff();
  const [who, setWho] = useState<'mine' | 'given' | 'all'>('mine'), [show, setShow] = useState<'open' | 'done'>('open');
  const list = useMemo(() => (state?.erp.tasks || []).filter(t =>
    (who === 'mine' ? t.assignee === me?.id : who === 'given' ? t.assigner === me?.id && t.assignee !== me?.id : true) && (show === 'done' ? t.status === 'done' : t.status !== 'done'))
    .sort((a, b) => show === 'done' ? b.created - a.created : (a.priority === 'urgent' ? -1 : 0) - (b.priority === 'urgent' ? -1 : 0) || a.deadline.localeCompare(b.deadline)), [state, me, who, show]);
  const project = (id: string | null) => id ? state?.erp.projects.find(p => p.id === id) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{
        title: 'Tasks', headerRight: () => (
          <Pressable onPress={() => router.push('/tasks/new')} hitSlop={10} style={s.add} accessibilityRole="button" accessibilityLabel="New task">
            <T style={{ fontFamily: F.semibold, color: C.onRed }}>+ Task</T>
          </Pressable>
        )
      }} />
      <FlatList data={list} keyExtractor={t => t.id} onRefresh={() => refresh()} refreshing={refreshing} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={{ paddingBottom: 40 }}
        ListHeaderComponent={<View style={{ padding: S.lg, paddingBottom: S.sm }}>
          <Segmented value={who} onChange={setWho} options={[{ id: 'mine', label: 'For me' }, { id: 'given', label: 'Given by me' }, ...(can('tasksAll') ? [{ id: 'all' as const, label: 'Everyone' }] : [])]} />
          <View style={{ height: 10 }} />
          <Chips><Chip label="Open" on={show === 'open'} onPress={() => setShow('open')} /><Chip label="Done" on={show === 'done'} onPress={() => setShow('done')} /></Chips>
        </View>}
        ListEmptyComponent={<View style={{ padding: S.lg }}><Empty title={show === 'open' ? 'No open tasks' : 'Nothing done yet'} /></View>}
        renderItem={({ item }) => <TaskRow t={item} who={who === 'mine' ? userName(item.assigner) : userName(item.assignee)} label={who === 'mine' ? 'from' : 'to'} customer={project(item.projectId)?.customer} />}
      />
    </View>
  );
}
function TaskRow({ t, who, label, customer }: { t: Task; who: string; label: string; customer?: string }) {
  const late = t.status !== 'done' && t.deadline < today();
  return (
    <Pressable onPress={() => router.push(`/tasks/${t.id}`)} style={({ pressed }) => [s.row, pressed && { backgroundColor: C.soft }]} accessibilityRole="button">
      {late ? <View style={s.accent} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Strong numberOfLines={2}>{t.title}</Strong>
        <Muted numberOfLines={1} style={{ fontSize: 13, marginTop: 2 }}>{late ? 'Overdue · ' : ''}{fmtDate(t.deadline)} · {label} {who || '—'}{customer ? ' · ' + customer : ''}</Muted>
      </View>
      {t.status === 'blocked' ? <Badge label="BLOCKED" /> : t.priority === 'urgent' ? <Badge label="URGENT" strong /> : t.status === 'progress' ? <Badge label="STARTED" /> : null}
    </Pressable>
  );
}
const s = StyleSheet.create({
  add: { backgroundColor: C.red, paddingHorizontal: 12, paddingVertical: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 13, paddingHorizontal: S.lg, backgroundColor: C.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line, minHeight: 62 },
  accent: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: C.red }
});
