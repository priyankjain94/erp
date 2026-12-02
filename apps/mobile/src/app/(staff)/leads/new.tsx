import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { digits, first, inr, INTERESTS, SOURCES } from '@/lib/domain';
import { Button, C, Chip, Chips, Field, FieldLabel, Gap, Muted, PickerSheet, Screen, S, T } from '@/ui';

const FOLLOW = [{ d: 0, l: 'Today' }, { d: 1, l: 'Tomorrow' }, { d: 3, l: 'In 3 days' }, { d: 7, l: 'In a week' }];

export default function NewLead() {
  const { state, me, act, can } = useStaff();
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [source, setSource] = useState<string>('walkin');
  const [ref, setRef] = useState<string | null>(null), [sub, setSub] = useState(''), [interests, setInterests] = useState<string[]>([]);
  const [value, setValue] = useState(''), [area, setArea] = useState(''), [note, setNote] = useState(''), [fu, setFu] = useState(0);
  const [owner, setOwner] = useState(me?.name || ''), [pick, setPick] = useState<'' | 'ref' | 'owner'>(''), [tried, setTried] = useState(false);
  const src = SOURCES.find(s => s.id === source)!;
  const ten = digits(phone).slice(-10);
  const dup = useMemo(() => ten.length === 10 ? state?.crm.leads.find(l => digits(l.phone).endsWith(ten)) : undefined, [ten, state]);
  const partners = (state?.crm.partners || []).filter(p => p.active && p.type === source);
  const referrers = (state?.crm.leads || []).filter(l => l.stage === 'won');
  const owners = (state?.erp.users || []).filter(u => u.active && (['admin', 'ops_head', 'sales'].includes(u.role) || state?.erp.roles?.[u.role]?.crm));
  const refName = src.family === 'partner' ? partners.find(p => p.id === ref)?.name : src.family === 'referral' ? referrers.find(l => l.id === ref)?.name : '';
  const errs = { name: name.trim().length < 2 ? "Enter the client's name." : '', phone: ten.length !== 10 ? 'Enter a 10-digit mobile number.' : '', ref: src.family !== 'direct' && !ref ? (src.family === 'partner' ? 'Pick the partner who referred.' : 'Pick the client who referred.') : '' };
  const ok = !errs.name && !errs.phone && !errs.ref;
  const v = Number(digits(value));

  const save = async () => {
    setTried(true); if (!ok) return;
    const r = await act<{ id: string; dup?: boolean }>('POST', '/leads', {
      name: name.trim(), phone: ten, source, sub: sub.trim(), ref: ref || null, showroom: source === 'walkin' ? sub.trim() : '',
      interest: interests.join(', '), value: v || 0, area: area.trim(), owner: owner || undefined
    }, x => `${first(name)} added${x?.dup ? ' (same number as another lead)' : ''}`);
    if (!r?.id) return;
    if (note.trim()) await act('POST', `/leads/${r.id}/notes`, { text: note.trim(), called: false });
    if (fu !== 0) await act('PATCH', `/leads/${r.id}`, { followUpDays: fu });
    router.replace(`/leads/${r.id}`);
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Add lead', presentation: 'modal' }} />
      <Screen footer={<Button kind="primary" title="Add lead" busyTitle="Saving…" onPress={save} />}>
        <Field label="Client name" required value={name} onChangeText={setName} placeholder="e.g. Rohit Agrawal" autoCapitalize="words" error={tried ? errs.name : ''} />
        <Field label="WhatsApp number" required value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="10-digit mobile" maxLength={14}
          error={tried ? errs.phone : ''} hint={dup ? `Same number as ${dup.name} (${dup.owner || 'unassigned'}). It will be flagged.` : undefined} />
        {dup ? <Button small title={`Open ${first(dup.name)} instead`} onPress={() => router.replace(`/leads/${dup.id}`)} style={{ marginTop: -6, marginBottom: S.md }} /> : null}

        <FieldLabel required>Where did they come from?</FieldLabel>
        <Chips scroll={false}>{SOURCES.map(s => <Chip key={s.id} label={s.name} on={source === s.id} onPress={() => { setSource(s.id); setRef(null); setSub(''); }} />)}</Chips>
        <Gap />
        {src.family !== 'direct' ? (
          <View style={{ marginBottom: S.md }}>
            <FieldLabel required>{src.family === 'partner' ? 'Partner' : 'Referred by'}</FieldLabel>
            <Button title={refName || (src.family === 'partner' ? `Pick ${src.name.toLowerCase()}` : 'Pick a past client')} onPress={() => setPick('ref')} style={{ justifyContent: 'flex-start' }} />
            {tried && errs.ref ? <T style={{ color: C.red, fontSize: 12.5, marginTop: 4 }}>{errs.ref}</T> : null}
            {src.family === 'partner' && !partners.length ? <Muted style={{ fontSize: 12.5, marginTop: 4 }}>No active partners of this type yet. Add them on the website under Partners.</Muted> : null}
          </View>
        ) : (
          <Field label={source === 'walkin' ? 'Showroom' : source === 'online' ? 'Campaign or website' : 'Note on source'} value={sub} onChangeText={setSub} placeholder={source === 'walkin' ? 'e.g. Shankar Nagar showroom' : 'Optional'} />
        )}

        <FieldLabel>Interested in</FieldLabel>
        <Chips scroll={false}>{INTERESTS.map(i => <Chip key={i} label={i} on={interests.includes(i)} onPress={() => setInterests(x => x.includes(i) ? x.filter(y => y !== i) : [...x, i])} />)}</Chips>
        <Gap />
        <Field label="Budget (₹)" value={value} onChangeText={t => setValue(digits(t))} keyboardType="number-pad" placeholder="e.g. 450000" hint={v ? inr(v) : undefined} />
        <Field label="Area / location" value={area} onChangeText={setArea} placeholder="e.g. Avanti Vihar" />
        <Field label="Notes from the first conversation" value={note} onChangeText={setNote} multiline placeholder="e.g. Handleless kitchen, moving in March" />

        <FieldLabel>When to call back?</FieldLabel>
        <Chips scroll={false}>{FOLLOW.map(f => <Chip key={f.d} label={f.l} on={fu === f.d} onPress={() => setFu(f.d)} />)}</Chips>
        <Gap />
        {can('assign') || can('admin') ? (
          <View style={{ marginBottom: S.md }}>
            <FieldLabel>Salesperson</FieldLabel>
            <Button title={owner || 'Assign automatically'} onPress={() => setPick('owner')} style={{ justifyContent: 'flex-start' }} />
          </View>
        ) : null}
      </Screen>
      <PickerSheet visible={pick === 'ref'} title={src.family === 'partner' ? 'Partner' : 'Referred by'} onClose={() => setPick('')}
        options={src.family === 'partner' ? partners.map(p => ({ id: p.id, label: `${p.name}${p.firm ? ' · ' + p.firm : ''}` })) : referrers.map(l => ({ id: l.id, label: l.name }))}
        labelOf={o => o.label} selected={o => o.id === ref} onPick={o => setRef(o.id)} />
      <PickerSheet visible={pick === 'owner'} title="Salesperson" onClose={() => setPick('')} options={owners} labelOf={u => u.name} selected={u => u.name === owner} onPick={u => setOwner(u.name)} />
    </>
  );
}
