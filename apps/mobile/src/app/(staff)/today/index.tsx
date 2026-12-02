import { useMemo } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { ago, daysUntil, first, fmtDate, OPEN_STAGES, stageShort, tel, today, typeName } from '@/lib/domain';
import { Badge, Button, C, Card, Empty, F, Gap, H1, ListRow, Muted, Screen, Section, S, Strong, T } from '@/ui';

function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

export default function Today() {
  const { state, me, can, refresh, refreshing } = useStaff();
  const d = useMemo(() => {
    if (!state || !me) return null;
    const t = today();
    const mine = (owner: string) => owner === me.name;
    const leads = state.crm.leads;
    const calls = leads.filter(l => mine(l.owner) && OPEN_STAGES.includes(l.stage) && (!l.fu || l.fu <= t)).sort((a, b) => (a.fu || '').localeCompare(b.fu || ''));
    const waiting = leads.filter(l => mine(l.owner) && l.msgs.length && l.msgs[l.msgs.length - 1].from === 'them').sort((a, b) => (b.lastIn || 0) - (a.lastIn || 0));
    const tasks = state.erp.tasks.filter(x => x.assignee === me.id && x.status !== 'done' && x.deadline <= t).sort((a, b) => a.deadline.localeCompare(b.deadline));
    const installs = state.erp.items.filter(i => i.installer === me.id && ['dispatch', 'install'].includes(i.stage));
    const newToday = leads.filter(l => new Date(l.created).toDateString() === new Date().toDateString()).length;
    const openLeads = leads.filter(l => OPEN_STAGES.includes(l.stage)).length;
    const active = state.erp.projects.filter(p => state.erp.items.some(i => i.projectId === p.id && i.stage !== 'closed')).length;
    return { calls, waiting, tasks, installs, newToday, openLeads, active };
  }, [state, me]);
  if (!d || !me) return null;
  const project = (id: string) => state!.erp.projects.find(p => p.id === id);

  return (
    <>
      <Stack.Screen options={{ title: 'Today', headerShown: false }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Gap h={44} />
        <Muted>{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</Muted>
        <H1>{greeting()}, {first(me.name)}</H1>
        <Gap h={16} />
        <View style={s.tiles}>
          <Tile n={d.tasks.length} label="Tasks due" onPress={() => router.navigate('/tasks')} />
          {can('crm') ? <Tile n={d.calls.length} label="Calls due" onPress={() => router.navigate('/leads')} /> : null}
          {can('crm') ? <Tile n={d.waiting.length} label="Chats waiting" onPress={() => router.navigate({ pathname: '/leads', params: { view: 'inbox' } })} /> : <Tile n={d.installs.length} label="Installs" />}
        </View>

        {can('crm') && (
          <Section title={`Calls due · ${d.calls.length}`}>
            {d.calls.length ? <Card style={{ padding: 0 }}>{d.calls.slice(0, 8).map((l, i, a) => (
              <ListRow key={l.id} last={i === a.length - 1} accent={!!l.fu && l.fu < today()} title={l.name}
                sub={`${l.interest || 'Interiors'}${l.area ? ' · ' + l.area : ''} · ${l.fu && l.fu < today() ? `overdue ${-daysUntil(l.fu)} d` : 'today'}`}
                onPress={() => router.navigate(`/leads/${l.id}`)}
                right={<Button small title="Call" onPress={() => Linking.openURL(tel(l.phone))} />} />
            ))}</Card> : <Empty title="No calls due" sub="Leads with a follow-up today show here." />}
            {d.calls.length > 8 ? <Muted style={{ marginTop: 6 }}>+{d.calls.length - 8} more in Leads</Muted> : null}
          </Section>
        )}

        {can('crm') && d.waiting.length > 0 && (
          <Section title={`Waiting for your reply · ${d.waiting.length}`}>
            <Card style={{ padding: 0 }}>{d.waiting.slice(0, 6).map((l, i, a) => (
              <ListRow key={l.id} last={i === a.length - 1} title={l.name} sub={l.msgs[l.msgs.length - 1].text || 'Sent a message'} right={ago(l.lastIn)} onPress={() => router.navigate(`/leads/${l.id}`)} />
            ))}</Card>
          </Section>
        )}

        <Section title={`Your tasks · ${d.tasks.length}`}>
          {d.tasks.length ? <Card style={{ padding: 0 }}>{d.tasks.slice(0, 8).map((x, i, a) => (
            <ListRow key={x.id} last={i === a.length - 1} accent={x.deadline < today() || x.priority === 'urgent'} title={x.title}
              sub={`${x.deadline < today() ? 'Overdue since ' + fmtDate(x.deadline) : 'Due today'}${x.projectId ? ' · ' + (project(x.projectId)?.customer || '') : ''}`}
              right={x.status === 'blocked' ? <Badge label="BLOCKED" /> : x.priority === 'urgent' ? <Badge label="URGENT" strong /> : undefined}
              onPress={() => router.navigate(`/tasks/${x.id}`)} />
          ))}</Card> : <Empty title="Nothing due today" sub="Nice. New tasks show here as they come in." />}
        </Section>

        {d.installs.length > 0 && (
          <Section title={`Your installations · ${d.installs.length}`}>
            <Card style={{ padding: 0 }}>{d.installs.map((it, i, a) => (
              <ListRow key={it.id} last={i === a.length - 1} title={`${typeName(it.type)} · ${it.roomName}`} sub={`${project(it.projectId)?.customer || ''} · ${stageShort(it.stage)}`} onPress={() => router.navigate(`/projects/item/${it.id}`)} />
            ))}</Card>
          </Section>
        )}

        {(can('admin') || can('assign')) && (
          <Section title="The business">
            <Card>
              <View style={s.stats}>
                <Stat n={d.newToday} label="New leads today" /><Stat n={d.openLeads} label="Open leads" /><Stat n={d.active} label="Active projects" />
              </View>
            </Card>
          </Section>
        )}
      </Screen>
    </>
  );
}

function Tile({ n, label, onPress }: { n: number; label: string; onPress?: () => void }) {
  return (
    <Pressable style={({ pressed }) => [s.tile, pressed && { opacity: 0.7 }]} onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={`${n} ${label}`}>
      <T style={{ fontFamily: F.light, fontSize: 32, lineHeight: 38, color: n ? C.ink : C.faint }}>{n}</T>
      <Muted style={{ fontSize: 12.5 }}>{label}</Muted>
    </Pressable>
  );
}
const Stat = ({ n, label }: { n: number; label: string }) => (
  <View style={{ flex: 1 }}><Strong style={{ fontSize: 22, lineHeight: 28 }}>{n}</Strong><Muted style={{ fontSize: 12 }}>{label}</Muted></View>
);
const s = StyleSheet.create({
  tiles: { flexDirection: 'row', gap: S.sm },
  tile: { flex: 1, backgroundColor: C.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2, padding: S.md },
  stats: { flexDirection: 'row', gap: S.md }
});
