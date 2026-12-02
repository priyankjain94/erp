import { useState } from 'react';
import { Image, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { takePhoto, uploadPhoto } from '@/lib/photo';
import { addDaysStr, BLOCK_REASONS, fmtDate, fmtTime } from '@/lib/domain';
import { Badge, Button, C, Card, Chip, Chips, Empty, Field, FormSheet, Gap, H2, Muted, PickerSheet, RowBetween, S, Screen, Section, Strong, T, useToast } from '@/ui';

const EV: Record<string, string> = { assigned: 'Assigned', seen: 'Seen', started: 'Started', done: 'Marked done', blocked: 'Blocked', unblocked: 'Unblocked', handover: 'Handed over', extend: 'Asked for more time', extend_ok: 'More time approved', extend_no: 'More time declined', deadline: 'Deadline changed', verified: 'Checked and closed', reminded: 'Reminder sent' };

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, me, can, act, userName, refresh, refreshing } = useStaff();
  const toast = useToast();
  const t = state?.erp.tasks.find(x => x.id === id);
  const [sheet, setSheet] = useState<'' | 'done' | 'block' | 'extend' | 'handover'>(''), [note, setNote] = useState(''), [photo, setPhoto] = useState<string | null>(null);
  const [reason, setReason] = useState(BLOCK_REASONS[0]), [date, setDate] = useState(addDaysStr(2)), [pickTo, setPickTo] = useState(false);
  if (!t) return <Screen><Stack.Screen options={{ title: 'Task' }} /><Empty title="Task not found" sub="It may be closed or reassigned." /></Screen>;
  const mine = t.assignee === me?.id, manager = t.assigner === me?.id || can('tasksAll');
  const p = t.projectId ? state!.erp.projects.find(x => x.id === t.projectId) : undefined;
  const run = (action: string, data: object = {}, ok?: string) => act('POST', `/tasks/${t.id}/${action}`, data, ok);
  const finish = async () => {
    let file: string | undefined;
    if (t.proof === 'photo') { if (!photo) { toast('Take a photo first.', 'error'); return; } try { file = await uploadPhoto(photo); } catch (e) { toast(e instanceof Error ? e.message : 'Upload failed', 'error'); return; } }
    const r = await run('done', { note: note.trim(), file }, 'Done. Nice work.');
    if (r) { setSheet(''); router.back(); }
  };
  const users = (state?.erp.users || []).filter(u => u.active && u.id !== t.assignee);

  return (
    <>
      <Stack.Screen options={{ title: 'Task' }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Card>
          <RowBetween style={{ alignItems: 'flex-start' }}>
            <H2 style={{ flex: 1, marginRight: 8 }}>{t.title}</H2>
            <Badge label={t.status === 'progress' ? 'STARTED' : t.status.toUpperCase()} strong={t.priority === 'urgent' && t.status !== 'done'} />
          </RowBetween>
          <Gap h={8} />
          <Muted>Due {fmtDate(t.deadline)}{t.deadline < addDaysStr(0) && t.status !== 'done' ? ' · overdue' : ''}</Muted>
          <Muted>From {userName(t.assigner) || '—'} to {userName(t.assignee) || '—'}</Muted>
          {p ? <Muted>Project: {p.customer} ({p.code})</Muted> : null}
          {t.proof ? <Muted>Needs {t.proof === 'photo' ? 'a photo' : t.proof === 'file' ? 'a file' : 'a comment'} to finish</Muted> : null}
          {t.status === 'blocked' ? <T style={{ color: C.red, marginTop: 6 }}>Blocked: {t.blockedReason}</T> : null}
          {t.ext ? <T style={{ marginTop: 6 }}>Asked to move the deadline to {fmtDate(t.ext.date)}: {t.ext.reason}</T> : null}
        </Card>

        {t.status !== 'done' && (mine || manager) && (
          <Section title="Update">
            {t.status === 'todo' && mine ? <><Button title="Start" onPress={() => run('start', {}, 'Started')} /><Gap h={8} /></> : null}
            {t.status === 'blocked' ? <Button kind="primary" title="Unblock" onPress={() => run('unblock', {}, 'Unblocked')} />
              : <Button kind="primary" title="Mark done" onPress={() => { setNote(''); setPhoto(null); setSheet('done'); }} />}
            <Gap h={8} />
            <View style={{ flexDirection: 'row', gap: S.sm }}>
              {t.status !== 'blocked' ? <Button title="I'm blocked" onPress={() => setSheet('block')} style={{ flex: 1 }} /> : null}
              {mine ? <Button title="Need more time" onPress={() => { setNote(''); setSheet('extend'); }} style={{ flex: 1 }} /> : null}
            </View>
            <Gap h={8} />
            <Button kind="ghost" title="Hand over to someone else" onPress={() => { setNote(''); setPickTo(true); }} />
            {manager && t.ext ? (<><Gap h={8} /><View style={{ flexDirection: 'row', gap: S.sm }}>
              <Button title="Approve new date" onPress={() => run('extend_ok', {}, 'New date approved')} style={{ flex: 1 }} />
              <Button title="Decline" onPress={() => run('extend_no', {}, 'Declined')} style={{ flex: 1 }} />
            </View></>) : null}
          </Section>
        )}
        {t.status === 'done' && t.verify && manager && <Section title="Check"><Button kind="primary" title="Checked, close it" onPress={() => run('verify', {}, 'Closed')} /></Section>}

        <Section title="History">
          <Card>{[...t.events].reverse().map((e, i) => (
            <View key={i} style={{ marginBottom: 8 }}><Strong style={{ fontSize: 14 }}>{EV[e.e] || e.e} · {userName(e.by)}</Strong>{e.note ? <T style={{ fontSize: 14 }}>{e.note}</T> : null}<Muted style={{ fontSize: 12 }}>{fmtTime(e.t)}</Muted></View>
          ))}</Card>
        </Section>
      </Screen>

      <FormSheet visible={sheet === 'done'} title="Mark done" onClose={() => setSheet('')}>
        <Field label={t.proof === 'comment' ? 'Comment' : 'Note (optional)'} required={t.proof === 'comment'} value={note} onChangeText={setNote} multiline />
        {t.proof === 'photo' ? (<>
          {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: 180, marginBottom: 10 }} /> : null}
          <Button title={photo ? 'Retake photo' : 'Take photo'} onPress={async () => { try { const u = await takePhoto(); if (u) setPhoto(u); } catch (e) { toast(e instanceof Error ? e.message : 'No photo', 'error'); } }} />
          <Gap />
        </>) : null}
        {t.proof === 'file' ? <Muted style={{ marginBottom: 10 }}>This task needs a file. Attach it from the website.</Muted> : null}
        <Button kind="primary" title="Mark done" onPress={finish} disabled={t.proof === 'file' || (t.proof === 'comment' && !note.trim()) || (t.proof === 'photo' && !photo)} />
        <Gap h={8} />
      </FormSheet>
      <FormSheet visible={sheet === 'block'} title="What's stopping you?" onClose={() => setSheet('')}>
        <Chips scroll={false}>{BLOCK_REASONS.map(r => <Chip key={r} label={r} on={reason === r} onPress={() => setReason(r)} />)}</Chips>
        <Gap />
        <Field label="Details" value={note} onChangeText={setNote} multiline placeholder="Who or what are you waiting for?" />
        <Button kind="primary" title="Mark blocked" onPress={async () => { const r = await run('block', { reason: note.trim() ? `${reason}: ${note.trim()}` : reason, on: reason, followUp: addDaysStr(2) }, 'Marked blocked. Your manager is told.'); if (r) setSheet(''); }} />
        <Gap h={8} />
      </FormSheet>
      <FormSheet visible={sheet === 'extend'} title="Ask for more time" onClose={() => setSheet('')}>
        <Muted style={{ marginBottom: 6 }}>New date</Muted>
        <Chips scroll={false}>{[1, 2, 3, 5, 7].map(d => <Chip key={d} label={fmtDate(addDaysStr(d))} on={date === addDaysStr(d)} onPress={() => setDate(addDaysStr(d))} />)}</Chips>
        <Gap />
        <Field label="Why?" required value={note} onChangeText={setNote} multiline />
        <Button kind="primary" title="Send request" disabled={note.trim().length < 3} onPress={async () => { const r = await run('extend', { date, reason: note.trim() }, 'Request sent'); if (r) setSheet(''); }} />
        <Gap h={8} />
      </FormSheet>
      <PickerSheet visible={pickTo} title="Hand over to" options={users} labelOf={u => `${u.name} · ${u.title || u.role}`} onPick={u => run('handover', { to: u.id, note: '' }, `Handed over to ${u.name}`)} onClose={() => setPickTo(false)} />
    </>
  );
}
