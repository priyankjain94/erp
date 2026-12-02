import { useState } from 'react';
import { Image, Linking, StyleSheet, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { takePhoto } from '@/lib/photo';
import { CHECKLIST, fmtDate, fmtTime, PAUSE_REASONS, SNAG_TYPES, stageIdx, stageName, stageShort, STAGES, typeName } from '@/lib/domain';
import { Badge, Button, C, Card, Chip, Chips, Empty, Field, FormSheet, Gap, H2, ListRow, Muted, PickerSheet, RowBetween, S, Screen, Section, Strong, T, useToast } from '@/ui';

export default function ItemDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, me, can, act, userName, refresh, refreshing } = useStaff();
  const toast = useToast();
  const it = state?.erp.items.find(x => x.id === id);
  const [pauseOpen, setPauseOpen] = useState(false), [snagOpen, setSnagOpen] = useState(false), [doneOpen, setDoneOpen] = useState(false), [backOpen, setBackOpen] = useState(false);
  const [snag, setSnag] = useState({ type: SNAG_TYPES[0], part: '', note: '', photo: null as string | null });
  const [check, setCheck] = useState<Record<string, boolean>>({}), [after, setAfter] = useState<string | null>(null), [otpSent, setOtpSent] = useState<{ customer: string; devCode?: string } | null>(null), [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  if (!it) return <Screen><Stack.Screen options={{ title: 'Item' }} /><Empty title="Item not found" /></Screen>;
  const p = state!.erp.projects.find(x => x.id === it.projectId);
  const working = it.sessions.some(s => !s.end);
  const installer = it.installer === me?.id || can('install');
  const canMove = can('edit') || can('ops') || it.owner === me?.id;
  const idx = stageIdx(it.stage);
  const photo = async (set: (u: string) => void, src: 'camera' | 'library' = 'camera') => { try { const u = await takePhoto(src); if (u) set(u); } catch (e) { toast(e instanceof Error ? e.message : 'Could not get the photo.', 'error'); } };

  const next = () => act('POST', `/items/${it.id}/transition`, { direction: 'next' }, `${it.code} moved to ${stageShort(STAGES[idx + 1]?.id || it.stage)}`);
  const saveSnag = async () => { const r = await act('POST', `/items/${it.id}/snags`, snag, 'Snag added. The team is notified.'); if (r) { setSnagOpen(false); setSnag({ type: SNAG_TYPES[0], part: '', note: '', photo: null }); } };
  const askOtp = async () => { const r: any = await act('POST', `/items/${it.id}/complete/request-otp`, { checklist: check, photo: after }, 'Code sent to the customer on WhatsApp'); if (r) setOtpSent({ customer: r.customer, devCode: r.devCode }); };
  const verify = async () => { const r = await act('POST', `/items/${it.id}/complete/verify`, { code }, 'Signed off. Installation complete.'); if (r) { setDoneOpen(false); setOtpSent(null); setCode(''); } };

  return (
    <>
      <Stack.Screen options={{ title: it.code }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Card>
          <H2>{typeName(it.type)} · {it.roomName}</H2>
          <Muted style={{ marginTop: 2 }}>{p?.customer} · {p?.code}{it.desc ? ' · ' + it.desc : ''}</Muted>
          <Gap h={12} />
          <View style={s.steps}>{STAGES.slice(0, -1).map((st, i) => <View key={st.id} style={[s.step, i < idx && { backgroundColor: C.ink }, i === idx && { backgroundColor: C.red }]} />)}</View>
          <Gap h={8} />
          <RowBetween><Strong>{stageName(it.stage)}</Strong><Muted style={{ fontSize: 13 }}>{it.target ? 'target ' + fmtDate(it.target) : ''}</Muted></RowBetween>
          <Muted style={{ fontSize: 13, marginTop: 2 }}>Owner: {userName(it.owner) || '—'}{it.installer ? ' · Installer: ' + userName(it.installer) : ''}</Muted>
          {it.waiting ? <Muted style={{ fontSize: 13, marginTop: 4, color: C.red }}>Waiting: {it.waiting}</Muted> : null}
          {canMove && it.stage !== 'closed' ? (
            <View style={{ flexDirection: 'row', gap: S.sm, marginTop: 14 }}>
              <Button kind="primary" title={`Move to ${stageShort(STAGES[idx + 1]?.id || '')}`} busyTitle="Checking…" onPress={next} style={{ flex: 2 }} />
              {idx > 0 ? <Button title="Back" onPress={() => { setReason(''); setBackOpen(true); }} style={{ flex: 1 }} /> : null}
            </View>
          ) : null}
        </Card>

        {installer && ['dispatch', 'install'].includes(it.stage) && (
          <Section title="Installation">
            <Card>
              {it.stage === 'install' && !it.installDone ? (
                <>
                  <Muted style={{ marginBottom: 10 }}>{working ? 'Work timer running.' : `${it.sessions.length ? 'Paused.' : 'Not started.'} Start the timer when you begin at site.`}</Muted>
                  <View style={{ flexDirection: 'row', gap: S.sm }}>
                    {working ? <Button title="Pause work" onPress={() => setPauseOpen(true)} style={{ flex: 1 }} /> : <Button kind="primary" title={it.sessions.length ? 'Resume work' : 'Start work'} onPress={() => act('POST', `/items/${it.id}/work/start`, {}, 'Work started')} style={{ flex: 1 }} />}
                    <Button title="Add snag" onPress={() => setSnagOpen(true)} style={{ flex: 1 }} />
                  </View>
                  <Gap h={8} />
                  <Button title="Finish and get customer sign-off" onPress={() => { setCheck({}); setAfter(null); setOtpSent(null); setDoneOpen(true); }} />
                </>
              ) : it.installDone ? <T>Installed{it.signedOff ? ' and signed off by the customer' : ''}.</T> : <Muted>Starts when the material is delivered and the site is ready.</Muted>}
            </Card>
          </Section>
        )}

        {it.boxes.length > 0 && (
          <Section title={`Boxes · ${it.boxes.filter(b => b.got).length}/${it.boxes.length} received`}>
            <Card style={{ padding: 0 }}>{it.boxes.map((b, i) => (
              <ListRow key={b.n} last={i === it.boxes.length - 1} title={`${b.n}. ${b.label}`} right={<Badge label={b.got ? 'RECEIVED' : 'NOT YET'} />}
                onPress={installer ? () => act('POST', `/items/${it.id}/boxes/${b.n}`, { got: !b.got }) : undefined} />
            ))}</Card>
          </Section>
        )}

        {it.snags.length > 0 && (
          <Section title={`Snags · ${it.snags.filter(x => x.status !== 'fixed').length} open`}>
            <Card style={{ padding: 0 }}>{it.snags.map((x, i) => <ListRow key={x.id} last={i === it.snags.length - 1} title={`${x.type} · ${x.part}`} sub={x.note || fmtDate(x.at)} right={<Badge label={x.status.toUpperCase()} strong={x.status === 'open'} />} onPress={x.photo ? () => Linking.openURL(x.photo!) : undefined} />)}</Card>
          </Section>
        )}

        {it.drawings.length > 0 && (
          <Section title="Drawings">
            <Card style={{ padding: 0 }}>{[...it.drawings].reverse().map((d, i) => (
              <ListRow key={d.rev + i} last={i === it.drawings.length - 1} title={`Drawing ${d.rev}`} sub={`${fmtDate(d.at)}${d.approved ? ' · approved by client' : ''}`} right={d.url ? 'Open' : undefined} onPress={d.url ? () => Linking.openURL(d.url!) : undefined} />
            ))}</Card>
          </Section>
        )}

        {it.sessions.length > 0 && (
          <Section title="Work log">
            <Card>{it.sessions.map((x, i) => <Muted key={i} style={{ fontSize: 13, marginBottom: 4 }}>{fmtTime(x.start)} → {x.end ? fmtTime(x.end) : 'now'}{x.reason ? ' · ' + x.reason : ''}</Muted>)}</Card>
          </Section>
        )}
        <Gap h={8} />
        {p ? <Button kind="ghost" title={`Open project ${p.code}`} onPress={() => router.push(`/projects/${p.id}`)} /> : null}
      </Screen>

      <PickerSheet visible={pauseOpen} title="Why are you pausing?" options={PAUSE_REASONS} labelOf={r => r} onPick={r => act('POST', `/items/${it.id}/work/pause`, { reason: r }, 'Work paused')} onClose={() => setPauseOpen(false)} />

      <FormSheet visible={backOpen} title="Send back a stage" onClose={() => setBackOpen(false)}>
        <Field label="Reason" required value={reason} onChangeText={setReason} multiline placeholder="What needs redoing?" />
        <Button kind="primary" title={`Back to ${stageShort(STAGES[idx - 1]?.id || '')}`} disabled={reason.trim().length < 3}
          onPress={async () => { const r = await act('POST', `/items/${it.id}/transition`, { direction: 'back', reason: reason.trim() }, 'Moved back'); if (r) setBackOpen(false); }} />
        <Gap h={8} />
      </FormSheet>

      <FormSheet visible={snagOpen} title="Add a snag" onClose={() => setSnagOpen(false)}>
        <Chips scroll={false}>{SNAG_TYPES.map(t => <Chip key={t} label={t} on={snag.type === t} onPress={() => setSnag(x => ({ ...x, type: t }))} />)}</Chips>
        <Gap />
        <Field label="Which part?" required value={snag.part} onChangeText={t => setSnag(x => ({ ...x, part: t }))} placeholder="e.g. Left shutter, top hinge" />
        <Field label="Details" value={snag.note} onChangeText={t => setSnag(x => ({ ...x, note: t }))} multiline />
        {snag.photo ? <Image source={{ uri: snag.photo }} style={s.photo} /> : null}
        <View style={{ flexDirection: 'row', gap: S.sm }}>
          <Button title={snag.photo ? 'Retake photo' : 'Take photo'} onPress={() => photo(u => setSnag(x => ({ ...x, photo: u })))} style={{ flex: 1 }} />
          <Button title="From gallery" onPress={() => photo(u => setSnag(x => ({ ...x, photo: u })), 'library')} style={{ flex: 1 }} />
        </View>
        <Gap />
        <Button kind="primary" title="Add snag" onPress={saveSnag} disabled={!snag.part.trim()} />
        <Gap h={8} />
      </FormSheet>

      <FormSheet visible={doneOpen} title="Finish installation" onClose={() => setDoneOpen(false)}>
        {!otpSent ? (
          <>
            <Muted style={{ marginBottom: 8 }}>Tick every check, add an after photo, then the customer gets a code on WhatsApp.</Muted>
            {CHECKLIST.map(c => <Chip key={c} label={(check[c] ? '✓ ' : '') + c} on={!!check[c]} onPress={() => setCheck(x => ({ ...x, [c]: !x[c] }))} />).map((el, i) => <View key={i} style={{ marginBottom: 6 }}>{el}</View>)}
            <Gap h={6} />
            {after ? <Image source={{ uri: after }} style={s.photo} /> : null}
            <Button title={after ? 'Retake after photo' : 'Take after photo'} onPress={() => photo(setAfter)} />
            <Gap />
            <Button kind="primary" title="Send sign-off code to customer" busyTitle="Sending…" onPress={askOtp} disabled={!CHECKLIST.every(c => check[c]) || !after} />
          </>
        ) : (
          <>
            <T>Ask {otpSent.customer} for the code they got on WhatsApp.</T>
            {otpSent.devCode ? <Muted style={{ marginTop: 4 }}>Demo code: {otpSent.devCode}</Muted> : null}
            <Gap />
            <Field label="Customer's code" required value={code} onChangeText={t => setCode(t.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" textContentType="oneTimeCode" />
            <Button kind="primary" title="Confirm sign-off" busyTitle="Checking…" onPress={verify} disabled={code.length < 4} />
          </>
        )}
        <Gap h={8} />
      </FormSheet>
    </>
  );
}
const s = StyleSheet.create({
  steps: { flexDirection: 'row', gap: 3 },
  step: { flex: 1, height: 5, backgroundColor: C.line },
  photo: { width: '100%', height: 180, marginBottom: 10, backgroundColor: C.soft }
});
