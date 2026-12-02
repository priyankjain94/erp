import { useState } from 'react';
import { Image, Linking, Pressable, View } from 'react-native';
import { Stack } from 'expo-router';
import { useCustomer } from '@/lib/customer';
import { useSession } from '@/lib/session';
import { takePhoto, uploadPhoto } from '@/lib/photo';
import { CUSTOMER_STAGE, first, fmtDate, inrFull, stageIdx, STAGES, tel, TICKET_CATEGORIES, typeName } from '@/lib/domain';
import { Badge, Button, C, Card, Chip, Chips, Empty, Field, FormSheet, Gap, H1, ListRow, Loading, Muted, Progress, RowBetween, S, Screen, Section, Strong, T, useToast } from '@/ui';

export default function CustomerHome() {
  const { state, loading, refreshing, refresh, act, error } = useCustomer();
  const { signOut } = useSession();
  const toast = useToast();
  const [pid, setPid] = useState<string | null>(null);
  const [change, setChange] = useState<{ itemId: string; note: string } | null>(null);
  const [svc, setSvc] = useState<{ category: string; itemId: string | null; text: string; photo: string | null } | null>(null);
  const [rating, setRating] = useState(0), [comment, setComment] = useState('');
  if (!state) return loading ? <Loading /> : <Screen><Empty title="Could not load" sub={error} /><Gap /><Button title="Try again" onPress={() => refresh()} /></Screen>;
  const p = state.projects.find(x => x.id === pid) || state.projects[0];
  if (!p) return <Screen><Empty title="No project yet" /><Gap /><Button kind="danger" title="Log out" onPress={signOut} /></Screen>;
  const its = state.items.filter(i => i.projectId === p.id);
  const prog = its.length ? its.reduce((a, i) => a + stageIdx(i.stage), 0) / (its.length * (STAGES.length - 1)) : 0;
  const toApprove = its.filter(i => i.stage === 'drawing' && i.drawings.length && !i.drawings[i.drawings.length - 1].approved);
  const changes = (p.changes || []).filter(c => c.status === 'pending');
  const paid = p.payments.reduce((a, m) => a + m.paid, 0), total = p.payments.reduce((a, m) => a + m.amount, 0);
  const team = state.staff;
  const pm = team.find(u => u.id === p.pm);
  const tickets = state.tickets.filter(t => (t as any).projectId === p.id);
  const finished = its.length > 0 && its.every(i => ['handover', 'closed'].includes(i.stage));

  const sendSvc = async () => {
    if (!svc) return;
    let photo: string | null = null;
    if (svc.photo) { try { photo = await uploadPhoto(svc.photo); } catch (e) { toast(e instanceof Error ? e.message : 'Photo upload failed', 'error'); return; } }
    if (await act(`/customer/projects/${p.id}/service`, { category: svc.category, itemId: svc.itemId, text: svc.text.trim(), photo }, 'Request registered. We will call you soon.')) setSvc(null);
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Gap h={44} />
        <Muted>Make My Space</Muted>
        <H1>Hello {first(p.customer)}</H1>
        {state.projects.length > 1 ? <><Gap h={10} /><Chips>{state.projects.map(x => <Chip key={x.id} label={x.code} on={x.id === p.id} onPress={() => setPid(x.id)} />)}</Chips></> : null}
        <Gap h={16} />
        <Card>
          <RowBetween><Strong>Your interiors</Strong><Muted style={{ fontSize: 13 }}>handover by {fmtDate(p.target)}</Muted></RowBetween>
          <Gap h={10} /><Progress value={prog} /><Muted style={{ fontSize: 12, marginTop: 4 }}>{Math.round(prog * 100)}% done</Muted>
          <Gap h={8} />
          {its.map(i => <RowBetween key={i.id} style={{ paddingVertical: 5 }}><T style={{ fontSize: 14.5 }}>{typeName(i.type)} · {i.roomName}</T><Badge label={(CUSTOMER_STAGE[i.stage] || i.stage).toUpperCase()} /></RowBetween>)}
        </Card>

        {(toApprove.length > 0 || changes.length > 0) && (
          <Section title="Needs your approval">
            {toApprove.map(i => { const d = i.drawings[i.drawings.length - 1]; return (
              <Card key={i.id} style={{ marginBottom: S.sm }}>
                <Strong>{typeName(i.type)} · {i.roomName}</Strong>
                <Muted style={{ fontSize: 13 }}>Drawing {d.rev}{d.notes ? ' · ' + d.notes : ''}</Muted>
                <Gap h={10} />
                {d.url ? <Button title="View drawing" onPress={() => Linking.openURL(d.url!)} /> : null}
                <Gap h={8} />
                <View style={{ flexDirection: 'row', gap: S.sm }}>
                  <Button kind="primary" title="Approve" onPress={() => act(`/customer/items/${i.id}/approve`, {}, 'Approved. Production starts next.')} style={{ flex: 1 }} />
                  <Button title="Ask for changes" onPress={() => setChange({ itemId: i.id, note: '' })} style={{ flex: 1 }} />
                </View>
              </Card>
            ); })}
            {changes.map(c => (
              <Card key={c.id} style={{ marginBottom: S.sm }}>
                <Strong>Change: {c.desc}</Strong>
                <Muted style={{ fontSize: 13 }}>{c.amount ? `Extra ${inrFull(c.amount)}` : 'No extra cost'}{c.days ? ` · ${c.days} more days` : ''}</Muted>
                <Gap h={10} />
                <View style={{ flexDirection: 'row', gap: S.sm }}>
                  <Button kind="primary" title="Approve" onPress={() => act(`/customer/change-orders/${c.id}/decide`, { approve: true }, 'Change approved')} style={{ flex: 1 }} />
                  <Button title="Decline" onPress={() => act(`/customer/change-orders/${c.id}/decide`, { approve: false }, 'Change declined')} style={{ flex: 1 }} />
                </View>
              </Card>
            ))}
          </Section>
        )}

        {p.payments.length > 0 && (
          <Section title="Payments" right={<Muted style={{ fontSize: 12.5 }}>{inrFull(paid)} of {inrFull(total)} paid</Muted>}>
            <View style={{ backgroundColor: C.surface }}>{p.payments.map((m, i) => (
              <ListRow key={m.id} last={i === p.payments.length - 1} title={m.label} sub={`${m.pct}% · ${inrFull(m.amount)}`} right={<Badge label={m.received ? 'PAID' : 'DUE'} />} />
            ))}</View>
          </Section>
        )}

        <Section title="Your team">
          <View style={{ backgroundColor: C.surface }}>{team.map((u, i) => (
            <ListRow key={u.id} last={i === team.length - 1} title={u.name} sub={u.id === p.pm ? 'Project manager' : 'Installation'} right={<Button small title="Call" onPress={() => Linking.openURL(tel(u.phone))} />} />
          ))}{!team.length ? <ListRow title="Make My Space" sub="Your project manager will be assigned soon." /> : null}</View>
        </Section>

        <Section title="Service and help">
          {tickets.map(t => (
            <Card key={t.id} style={{ marginBottom: S.sm }}>
              <RowBetween><Strong>{t.no}</Strong><Badge label={((t as any).statusLabel || t.status).toUpperCase()} /></RowBetween>
              <T style={{ fontSize: 14, marginTop: 4 }}>{t.text}</T>
              {(t as any).visitDate ? <Muted style={{ fontSize: 13 }}>Visit on {fmtDate((t as any).visitDate)}{(t as any).technician ? ' · ' + (t as any).technician : ''}</Muted> : null}
              {(t as any).happyCode ? <Muted style={{ fontSize: 13, marginTop: 4 }}>Give this code to the technician only when the work is done: <Strong>{(t as any).happyCode}</Strong></Muted> : null}
              {t.status === 'closed' && !(t as any).rating ? <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>{[1, 2, 3, 4, 5].map(n => <Pressable key={n} onPress={() => act(`/customer/tickets/${t.id}/rate`, { rating: n }, 'Thanks for rating')} style={{ padding: 6 }} accessibilityLabel={`${n} stars`}><T style={{ fontSize: 22 }}>☆</T></Pressable>)}</View> : null}
            </Card>
          ))}
          <Button kind={toApprove.length ? 'secondary' : 'primary'} title="Raise a service request" onPress={() => setSvc({ category: 'service', itemId: null, text: '', photo: null })} />
          {pm ? <><Gap h={8} /><Button title={`Call ${first(pm.name)} (project manager)`} onPress={() => Linking.openURL(tel(pm.phone))} /></> : null}
        </Section>

        {finished && !p.feedback && (
          <Section title="How did we do?">
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>{[1, 2, 3, 4, 5].map(n => (
                <Pressable key={n} onPress={() => setRating(n)} accessibilityLabel={`${n} stars`} style={{ padding: 4 }}><T style={{ fontSize: 32, color: n <= rating ? C.red : C.faint }}>{n <= rating ? '★' : '☆'}</T></Pressable>
              ))}</View>
              <Gap />
              <Field label="Anything to tell us?" value={comment} onChangeText={setComment} multiline />
              <Button kind="primary" title="Send feedback" disabled={!rating} onPress={() => act(`/customer/projects/${p.id}/feedback`, { rating, comment: comment.trim() }, 'Thank you!')} />
            </Card>
          </Section>
        )}
        <Gap h={24} />
        <Button kind="ghost" title="Log out" onPress={signOut} />
      </Screen>

      <FormSheet visible={!!change} title="What should we change?" onClose={() => setChange(null)}>
        <Field label="Your changes" required value={change?.note || ''} onChangeText={t => setChange(c => c ? { ...c, note: t } : c)} multiline placeholder="e.g. Make the loft shutters full height" />
        <Button kind="primary" title="Send to designer" disabled={(change?.note.trim().length || 0) < 2} onPress={async () => { if (change && await act(`/customer/items/${change.itemId}/change-request`, { note: change.note.trim() }, 'Sent. The designer will update the drawing.')) setChange(null); }} />
        <Gap h={8} />
      </FormSheet>
      <FormSheet visible={!!svc} title="Service request" onClose={() => setSvc(null)}>
        <Chips scroll={false}>{TICKET_CATEGORIES.map(c => <Chip key={c.id} label={c.name} on={svc?.category === c.id} onPress={() => setSvc(s => s ? { ...s, category: c.id } : s)} />)}</Chips>
        <Gap />
        <Chips><Chip label="Whole home" on={!svc?.itemId} onPress={() => setSvc(s => s ? { ...s, itemId: null } : s)} />{its.map(i => <Chip key={i.id} label={`${typeName(i.type)} · ${i.roomName}`} on={svc?.itemId === i.id} onPress={() => setSvc(s => s ? { ...s, itemId: i.id } : s)} />)}</Chips>
        <Gap />
        <Field label="What happened?" required value={svc?.text || ''} onChangeText={t => setSvc(s => s ? { ...s, text: t } : s)} multiline />
        {svc?.photo ? <Image source={{ uri: svc.photo }} style={{ width: '100%', height: 160, marginBottom: 10 }} /> : null}
        <Button title={svc?.photo ? 'Retake photo' : 'Add a photo'} onPress={async () => { try { const u = await takePhoto(); if (u) setSvc(s => s ? { ...s, photo: u } : s); } catch (e) { toast(e instanceof Error ? e.message : 'No photo', 'error'); } }} />
        <Gap />
        <Button kind="primary" title="Send request" disabled={(svc?.text.trim().length || 0) < 3} onPress={sendSvc} />
        <Gap h={8} />
      </FormSheet>
    </>
  );
}
