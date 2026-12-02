import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { addDaysStr, digits, fmtDate, inr, ITEM_TYPES, typeName } from '@/lib/domain';
import { Button, C, Card, Chip, Chips, Field, FieldLabel, Gap, Muted, PickerSheet, S, Screen, Strong, T } from '@/ui';

const ROOMS = ['Kitchen', 'Master bedroom', 'Bedroom 2', 'Bedroom 3', 'Living room', 'Dining', 'Kids room', 'Study', 'Guest room', 'Utility'];
const ROOM_DEFAULT: Record<string, string> = { Kitchen: 'KT', 'Living room': 'TV', Dining: 'CU', Study: 'ST', Utility: 'OT' };

export default function NewProject() {
  const { state, me, act } = useStaff();
  const won = (state?.crm.leads || []).filter(l => l.stage === 'won' && !(state?.erp.projects || []).some(p => p.leadId === l.id));
  const [leadId, setLeadId] = useState<string | null>(null);
  const lead = won.find(l => l.id === leadId);
  const [customer, setCustomer] = useState(''), [phone, setPhone] = useState(''), [address, setAddress] = useState(''), [value, setValue] = useState('');
  const [pm, setPm] = useState(me?.id || ''), [survey, setSurvey] = useState(addDaysStr(1)), [days, setDays] = useState(45), [advance, setAdvance] = useState(false);
  const [room, setRoom] = useState('Kitchen'), [lines, setLines] = useState<{ room: string; type: string }[]>([]);
  const [pick, setPick] = useState<'' | 'lead' | 'pm'>('');
  const pms = (state?.erp.users || []).filter(u => u.active && ['admin', 'ops_head', 'pm'].includes(u.role));
  const v = Number(digits(value)) || lead?.value || 0;
  const missing = useMemo(() => {
    const m: string[] = [];
    if (!lead && customer.trim().length < 2) m.push("client's name");
    if (!lead && digits(phone).length < 10) m.push('mobile number');
    if (address.trim().length < 2) m.push('site address');
    if (!v) m.push('order value');
    if (!lines.length) m.push('at least one item in the scope');
    return m;
  }, [lead, customer, phone, address, v, lines]);
  const typeOrder = (r: string) => { const d = ROOM_DEFAULT[r] || (r.toLowerCase().includes('bed') || r.includes('room') ? 'WR' : 'OT'); return [d, ...Object.keys(ITEM_TYPES).filter(t => t !== d)]; };

  const create = async () => {
    if (missing.length) return;
    const r = await act<{ id?: string; projectId?: string }>('POST', '/projects', {
      leadId: lead?.id || null, customer: lead ? lead.name : customer.trim(), phone: lead ? lead.phone : digits(phone).slice(-10), address: address.trim(), value: v,
      pm, target: addDaysStr(days), surveyDate: survey, advance, scope: lines.map(l => ({ room: l.room, type: l.type }))
    }, 'Project created. Survey booked.');
    if (r) { const pid = (r as any).id || (r as any).projectId; router.replace(pid ? `/projects/${pid}` : '/projects'); }
  };

  return (
    <>
      <Stack.Screen options={{ title: 'New project', presentation: 'modal' }} />
      <Screen footer={<View>
        {missing.length ? <Muted style={{ fontSize: 12.5, marginBottom: 6 }}>Still needed: {missing.join(', ')}.</Muted> : null}
        <Button kind="primary" title="Create project" busyTitle="Creating…" onPress={create} disabled={!!missing.length} />
      </View>}>
        <FieldLabel>From a won lead</FieldLabel>
        <Button title={lead ? lead.name : won.length ? `Pick a won lead (${won.length})` : 'Direct order (no won lead)'} onPress={() => { if (won.length) setPick('lead'); }} style={{ justifyContent: 'flex-start' }} />
        {lead ? <Pressable onPress={() => setLeadId(null)} style={{ paddingVertical: 8 }}><T style={{ textDecorationLine: 'underline', fontSize: 13.5 }}>Use a direct order instead</T></Pressable> : <Gap />}
        {!lead ? (<>
          <Field label="Client name" required value={customer} onChangeText={setCustomer} autoCapitalize="words" />
          <Field label="Client mobile" required value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={14} />
        </>) : null}
        <Field label="Site address" required value={address} onChangeText={setAddress} multiline placeholder="Flat / house, society, area" />
        <Field label="Order value (₹)" required value={value} onChangeText={t => setValue(digits(t))} keyboardType="number-pad" placeholder={lead?.value ? String(lead.value) : 'e.g. 450000'} hint={v ? inr(v) + (lead && !value ? ' (from the lead)' : '') : undefined} />

        <FieldLabel>Advance</FieldLabel>
        <Chips scroll={false}><Chip label="Not received yet" on={!advance} onPress={() => setAdvance(false)} /><Chip label="Advance received" on={advance} onPress={() => setAdvance(true)} /></Chips>
        <Gap />
        <FieldLabel>Project manager</FieldLabel>
        <Button title={pms.find(u => u.id === pm)?.name || 'Pick'} onPress={() => setPick('pm')} style={{ justifyContent: 'flex-start' }} />
        <Gap />
        <FieldLabel>Site survey on</FieldLabel>
        <Chips>{[1, 2, 3, 5, 7].map(d => <Chip key={d} label={fmtDate(addDaysStr(d))} on={survey === addDaysStr(d)} onPress={() => setSurvey(addDaysStr(d))} />)}</Chips>
        <Gap />
        <FieldLabel>Handover target</FieldLabel>
        <Chips>{[30, 45, 60, 90].map(d => <Chip key={d} label={`${d} days · ${fmtDate(addDaysStr(d))}`} on={days === d} onPress={() => setDays(d)} />)}</Chips>

        <Gap h={20} />
        <FieldLabel required>Scope of work</FieldLabel>
        <Card style={{ padding: S.md }}>
          <Muted style={{ fontSize: 13, marginBottom: 6 }}>1. Room</Muted>
          <Chips>{ROOMS.map(r => <Chip key={r} label={r} on={room === r} onPress={() => setRoom(r)} />)}</Chips>
          <Muted style={{ fontSize: 13, marginVertical: 6 }}>2. Add what we make there</Muted>
          <Chips scroll={false}>{typeOrder(room).map(t => <Chip key={t} label={'+ ' + typeName(t)} onPress={() => setLines(x => [...x, { room, type: t }])} />)}</Chips>
          {lines.length ? <View style={{ marginTop: 12 }}>{lines.map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderTopWidth: 0.5, borderTopColor: C.line }}>
              <Strong style={{ fontSize: 14 }}>{typeName(l.type)} · {l.room}</Strong>
              <Pressable onPress={() => setLines(x => x.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Remove"><T style={{ color: C.red }}>Remove</T></Pressable>
            </View>
          ))}</View> : null}
        </Card>
      </Screen>
      <PickerSheet visible={pick === 'lead'} title="Won lead" options={won} labelOf={l => `${l.name}${l.value ? ' · ' + inr(l.value) : ''}`} selected={l => l.id === leadId} onPick={l => { setLeadId(l.id); if (!address && l.area) setAddress(l.area); }} onClose={() => setPick('')} />
      <PickerSheet visible={pick === 'pm'} title="Project manager" options={pms} labelOf={u => u.name} selected={u => u.id === pm} onPick={u => setPm(u.id)} onClose={() => setPick('')} />
    </>
  );
}
