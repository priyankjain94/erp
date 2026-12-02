import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { ago, first, fmtDate, fmtTime, inr, LEAD_STAGES, LEAD_TEMPLATES, leadStageName, LOST_REASONS, OPEN_STAGES, sourceName, tel, waLink, windowOpen } from '@/lib/domain';
import { Badge, Button, C, Card, Chip, Chips, Empty, F, Field, FormSheet, Gap, H2, Muted, PickerSheet, RowBetween, S, Screen, Section, Strong, T } from '@/ui';

const FOLLOW = [{ d: 0, l: 'Today' }, { d: 1, l: 'Tomorrow' }, { d: 3, l: 'In 3 days' }, { d: 7, l: 'In a week' }, { d: 14, l: 'In 2 weeks' }];

export default function LeadDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, act, refresh, refreshing } = useStaff();
  const lead = state?.crm.leads.find(l => l.id === id);
  const [logOpen, setLogOpen] = useState(false), [note, setNote] = useState(''), [called, setCalled] = useState(true), [fu, setFu] = useState<number | null>(1);
  const [lostOpen, setLostOpen] = useState(false), [text, setText] = useState(''), [allTl, setAllTl] = useState(false);
  const callPending = useRef(false);

  // after a call, ask how it went
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { if (s === 'active' && callPending.current) { callPending.current = false; setCalled(true); setNote(''); setFu(1); setLogOpen(true); } });
    return () => sub.remove();
  }, []);

  if (!lead) return <Screen><Stack.Screen options={{ title: 'Lead' }} /><Empty title="Lead not found" sub="It may have been removed. Pull down on Leads to refresh." /></Screen>;
  const open = windowOpen(lead.lastIn);
  const tplOk = (autoId: string, tpl: string) => state?.crm.autos.find(a => a.tpl === tpl || a.id === autoId)?.approved !== false;
  const move = (stage: string, reason = '') => act('POST', `/leads/${lead.id}/stage`, { stage, reason }, `${first(lead.name)} moved to ${leadStageName(stage)}`);
  const call = () => { callPending.current = true; Linking.openURL(tel(lead.phone)); };
  const saveLog = async () => {
    if (note.trim()) { const r = await act('POST', `/leads/${lead.id}/notes`, { text: note.trim(), called }); if (!r) return; }
    else if (called && lead.stage === 'new') await move('contacted');
    if (fu !== null) await act('PATCH', `/leads/${lead.id}`, { followUpDays: fu });
    setLogOpen(false);
  };
  const sendText = async () => { if (!text.trim()) return; const r = await act('POST', `/leads/${lead.id}/messages`, { text: text.trim() }); if (r) setText(''); };
  const tl = [...lead.timeline].reverse();

  return (
    <>
      <Stack.Screen options={{ title: first(lead.name) }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Card>
          <RowBetween><H2 style={{ flex: 1 }}>{lead.name}</H2><Badge label={leadStageName(lead.stage).toUpperCase()} strong={lead.stage === 'won'} /></RowBetween>
          <Muted style={{ marginTop: 4 }} >{lead.phone}</Muted>
          <Gap h={10} />
          <Info k="Source" v={`${sourceName(lead.source)}${lead.sub ? ' · ' + lead.sub : ''}`} />
          <Info k="Interested in" v={lead.interest || '—'} />
          {lead.area ? <Info k="Area" v={lead.area} /> : null}
          {lead.value ? <Info k="Budget / value" v={inr(lead.value)} /> : null}
          <Info k="Owner" v={lead.owner || '—'} />
          <Info k="Follow-up" v={lead.fu ? fmtDate(lead.fu) : 'None set'} />
          <Info k="Added" v={ago(lead.created)} />
          {lead.dup ? <Muted style={{ marginTop: 6, color: C.red }}>Same number as another lead. Check before calling.</Muted> : null}
          <Gap h={14} />
          <View style={{ flexDirection: 'row', gap: S.sm }}>
            <Button kind="primary" title="Call" onPress={call} style={{ flex: 1 }} />
            <Button title="Log call / note" onPress={() => { setCalled(false); setNote(''); setFu(null); setLogOpen(true); }} style={{ flex: 1 }} />
          </View>
        </Card>

        <Section title="Stage">
          <Chips>{LEAD_STAGES.map(st => <Chip key={st.id} label={st.name} on={lead.stage === st.id} onPress={() => st.id === lead.stage ? undefined : st.id === 'lost' ? setLostOpen(true) : move(st.id)} />)}</Chips>
          {lead.stage === 'won' ? <Muted style={{ marginTop: 8 }}>Won. Start the project from Projects, New project.</Muted> : null}
        </Section>

        {OPEN_STAGES.includes(lead.stage) && (
          <Section title="Next follow-up">
            <Chips>{FOLLOW.map(f => <Chip key={f.d} label={f.l} onPress={() => act('PATCH', `/leads/${lead.id}`, { followUpDays: f.d }, `Follow-up set: ${f.l.toLowerCase()}`)} />)}</Chips>
          </Section>
        )}

        <Section title="WhatsApp" right={<Muted style={{ fontSize: 12 }}>{open ? 'Chat open (24 h)' : 'Approved messages only'}</Muted>}>
          <Card style={{ padding: S.md }}>
            {lead.msgs.length === 0 ? <Muted>No messages yet.</Muted> : lead.msgs.slice(-12).map((m, i) => (
              <View key={i} style={[s.bubble, m.from === 'them' ? s.them : s.us]}>
                <T style={{ fontSize: 14.5 }}>{m.text || (m.tpl ? `Template: ${LEAD_TEMPLATES.find(t => t.id === m.tpl)?.name || 'message'}` : 'Message')}</T>
                <Muted style={{ fontSize: 11, marginTop: 2, textAlign: m.from === 'them' ? 'left' : 'right' }}>{fmtTime(m.t)}{m.from !== 'them' && m.status ? ' · ' + m.status : ''}</Muted>
              </View>
            ))}
            <Gap h={8} />
            {open ? (
              <View style={{ flexDirection: 'row', gap: S.sm, alignItems: 'flex-end' }}>
                <TextInput value={text} onChangeText={setText} placeholder="Message" placeholderTextColor={C.faint} multiline style={s.compose} />
                <Button kind="primary" small title="Send" busyTitle="…" onPress={sendText} disabled={!text.trim()} />
              </View>
            ) : (
              <>
                <Muted style={{ fontSize: 13, marginBottom: 8 }}>WhatsApp allows only approved messages until {first(lead.name)} replies.</Muted>
                <Chips scroll={false}>{LEAD_TEMPLATES.filter(t => tplOk(t.auto, t.id)).map(t => (
                  <Chip key={t.id} label={t.name} onPress={() => act('POST', `/leads/${lead.id}/messages`, { tpl: t.id }, `${t.name} sent to ${first(lead.name)}`)} />
                ))}</Chips>
              </>
            )}
            <Gap h={10} />
            <Button small kind="ghost" title="Open in WhatsApp on this phone" onPress={() => Linking.openURL(waLink(lead.phone))} />
          </Card>
        </Section>

        {lead.quotes.length > 0 && (
          <Section title="Quotations">
            <Card style={{ padding: 0 }}>{lead.quotes.map(qt => (
              <View key={qt.id} style={s.qrow}><Strong>R{qt.rev}</Strong><T>{inr(qt.total)}</T><Muted>{qt.status}</Muted></View>
            ))}</Card>
          </Section>
        )}

        <Section title="History">
          <Card>{(allTl ? tl : tl.slice(0, 8)).map((t, i) => (
            <View key={i} style={{ marginBottom: 10 }}><T style={{ fontSize: 14 }}>{t.text}</T><Muted style={{ fontSize: 12 }}>{fmtTime(t.t)}</Muted></View>
          ))}{tl.length > 8 && !allTl ? <Button small kind="ghost" title={`Show all ${tl.length}`} onPress={() => setAllTl(true)} /> : null}</Card>
        </Section>
      </Screen>

      <FormSheet visible={logOpen} title={called ? `How did the call with ${first(lead.name)} go?` : 'Add a note'} onClose={() => setLogOpen(false)}>
        <Chips scroll={false}><Chip label="I called" on={called} onPress={() => setCalled(true)} /><Chip label="Just a note" on={!called} onPress={() => setCalled(false)} /></Chips>
        <Gap />
        <Field label="Note" value={note} onChangeText={setNote} multiline placeholder="e.g. Wants handleless kitchen, site ready in March" />
        <Muted style={{ fontSize: 13, marginBottom: 6 }}>Next follow-up</Muted>
        <Chips scroll={false}>{FOLLOW.map(f => <Chip key={f.d} label={f.l} on={fu === f.d} onPress={() => setFu(f.d)} />)}<Chip label="No change" on={fu === null} onPress={() => setFu(null)} /></Chips>
        <Gap h={16} />
        <Button kind="primary" title="Save" onPress={saveLog} disabled={!note.trim() && fu === null && !called} />
        <Gap h={8} />
      </FormSheet>
      <PickerSheet visible={lostOpen} title="Why was it lost?" options={LOST_REASONS} labelOf={r => r} onPick={r => move('lost', r)} onClose={() => setLostOpen(false)} />
    </>
  );
}

const Info = ({ k, v }: { k: string; v: string }) => (
  <View style={{ flexDirection: 'row', paddingVertical: 3 }}><Muted style={{ width: 120, fontSize: 13.5 }}>{k}</Muted><T style={{ flex: 1, fontSize: 14.5 }}>{v}</T></View>
);
const s = StyleSheet.create({
  bubble: { maxWidth: '86%', padding: 10, marginBottom: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: C.line2 },
  them: { alignSelf: 'flex-start', backgroundColor: C.surface },
  us: { alignSelf: 'flex-end', backgroundColor: C.bg },
  compose: { flex: 1, borderWidth: 1, borderColor: C.line2, backgroundColor: C.surface, paddingHorizontal: 10, paddingVertical: 8, minHeight: 40, maxHeight: 120, fontFamily: F.regular, fontSize: 15, color: C.ink },
  qrow: { flexDirection: 'row', justifyContent: 'space-between', padding: S.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.line }
});
