import { Linking, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { fmtDate, fmtTime, inr, inrFull, stageIdx, stageShort, STAGES, tel, typeName } from '@/lib/domain';
import { Badge, Button, Card, Empty, Gap, H2, ListRow, Muted, Progress, RowBetween, S, Screen, Section, Strong, T } from '@/ui';

export default function ProjectDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, can, userName, refresh, refreshing } = useStaff();
  const p = state?.erp.projects.find(x => x.id === id);
  if (!p) return <Screen><Stack.Screen options={{ title: 'Project' }} /><Empty title="Project not found" /></Screen>;
  const its = state!.erp.items.filter(i => i.projectId === p.id);
  const prog = its.length ? its.reduce((a, i) => a + stageIdx(i.stage), 0) / (its.length * (STAGES.length - 1)) : 0;
  const paid = p.payments.reduce((a, m) => a + m.paid, 0), due = p.payments.reduce((a, m) => a + m.amount, 0) - paid;
  const openTickets = p.service.filter(t => !['closed', 'resolved'].includes(t.status));

  return (
    <>
      <Stack.Screen options={{ title: p.code }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Card>
          <H2>{p.customer}</H2>
          <Muted style={{ marginTop: 2 }}>{p.address}</Muted>
          <Gap h={10} />
          <Row k="Project manager" v={userName(p.pm) || '—'} />
          <Row k="Handover target" v={fmtDate(p.target)} />
          <Row k="Survey" v={p.survey?.status === 'submitted' ? 'Done' : p.survey?.scheduled ? `${fmtTime(p.survey.scheduled)} · ${userName(p.survey.assignee) || 'unassigned'}` : 'Not booked'} />
          <Row k="Site ready" v={p.siteReady ? 'Yes' : 'Not yet'} />
          {can('money') && p.value ? <Row k="Order value" v={inrFull(p.value)} /> : null}
          <Gap h={12} /><Progress value={prog} /><Muted style={{ fontSize: 12, marginTop: 4 }}>{Math.round(prog * 100)}% of the way to handover</Muted>
          <Gap h={14} />
          <View style={{ flexDirection: 'row', gap: S.sm }}>
            <Button kind="primary" title="Call client" onPress={() => Linking.openURL(tel(p.phone))} style={{ flex: 1 }} />
            <Button title="Map" onPress={() => Linking.openURL('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.address))} style={{ flex: 1 }} />
          </View>
        </Card>

        <Section title={`Items · ${its.length}`}>
          {its.length ? <Card style={{ padding: 0 }}>{its.map((it, i) => (
            <ListRow key={it.id} last={i === its.length - 1} accent={!!it.waiting} title={`${typeName(it.type)} · ${it.roomName}`}
              sub={`${it.code} · ${stageShort(it.stage)}${it.waiting ? ' · waiting: ' + it.waiting : ''}${it.snags.some(s => s.status !== 'fixed') ? ' · open snags' : ''}`}
              right={<Badge label={stageShort(it.stage).toUpperCase()} />} onPress={() => router.push(`/projects/item/${it.id}`)} />
          ))}</Card> : <Empty title="No items yet" sub="Items are made from the scope after the survey." />}
        </Section>

        {can('money') && p.payments.length > 0 && (
          <Section title="Payments" right={<Muted style={{ fontSize: 12.5 }}>{due > 0 ? `${inr(due)} due` : 'All received'}</Muted>}>
            <Card style={{ padding: 0 }}>{p.payments.map((m, i) => (
              <ListRow key={m.id} last={i === p.payments.length - 1} title={m.label} sub={`${m.pct}% · ${inrFull(m.amount)}${m.paid && !m.received ? ` · ${inrFull(m.paid)} paid` : ''}`}
                right={<Badge label={m.received ? 'RECEIVED' : 'DUE'} strong={!m.received && !!m.gate} />} />
            ))}</Card>
          </Section>
        )}

        {openTickets.length > 0 && (
          <Section title={`Open service requests · ${openTickets.length}`}>
            <Card style={{ padding: 0 }}>{openTickets.map((t, i) => <ListRow key={t.id} last={i === openTickets.length - 1} title={`${t.no} · ${t.status}`} sub={t.text} />)}</Card>
          </Section>
        )}

        {p.docs.length > 0 && (
          <Section title="Documents">
            <Card style={{ padding: 0 }}>{p.docs.slice(0, 10).map((d, i) => (
              <ListRow key={d.id} last={i === Math.min(9, p.docs.length - 1)} title={d.title} sub={`${d.category} · ${fmtDate(d.at)}`} right={d.url ? 'Open' : undefined} onPress={d.url ? () => Linking.openURL(d.url!) : undefined} />
            ))}</Card>
          </Section>
        )}

        <Section title="Activity">
          <Card>{[...p.activity].reverse().slice(0, 10).map((a, i) => (
            <View key={i} style={{ marginBottom: 10 }}><T style={{ fontSize: 14 }}>{a.text}</T><Muted style={{ fontSize: 12 }}>{fmtTime(a.t)}</Muted></View>
          ))}{!p.activity.length ? <Muted>Nothing yet.</Muted> : null}</Card>
        </Section>
      </Screen>
    </>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => (
  <RowBetween style={{ paddingVertical: 3 }}><Muted style={{ fontSize: 13.5 }}>{k}</Muted><Strong style={{ fontSize: 14, maxWidth: '60%', textAlign: 'right' }}>{v}</Strong></RowBetween>
);
