import { useState } from 'react';
import { Stack, router } from 'expo-router';
import { useStaff } from '@/lib/staff';
import { addDaysStr, fmtDate } from '@/lib/domain';
import { Button, Chip, Chips, Field, FieldLabel, Gap, PickerSheet, Screen } from '@/ui';

export default function NewTask() {
  const { state, me, act } = useStaff();
  const [title, setTitle] = useState(''), [to, setTo] = useState(me?.id || ''), [due, setDue] = useState(addDaysStr(1)), [urgent, setUrgent] = useState(false);
  const [proof, setProof] = useState<'' | 'photo' | 'comment'>(''), [projectId, setProjectId] = useState<string | null>(null), [pick, setPick] = useState<'' | 'to' | 'project'>('');
  const users = (state?.erp.users || []).filter(u => u.active);
  const projects = state?.erp.projects || [];
  const save = async () => {
    const r = await act('POST', '/tasks', { title: title.trim(), assignee: to, deadline: due, priority: urgent ? 'urgent' : 'normal', proof, projectId }, `Task given to ${users.find(u => u.id === to)?.name || 'them'}`);
    if (r) router.back();
  };
  return (
    <>
      <Stack.Screen options={{ title: 'New task', presentation: 'modal' }} />
      <Screen footer={<Button kind="primary" title="Give task" onPress={save} disabled={title.trim().length < 2 || !to} />}>
        <Field label="What needs doing?" required value={title} onChangeText={setTitle} multiline placeholder="e.g. Collect payment cheque from Mr Sahu" />
        <FieldLabel required>Who</FieldLabel>
        <Button title={users.find(u => u.id === to)?.name || 'Pick'} onPress={() => setPick('to')} style={{ justifyContent: 'flex-start' }} />
        <Gap />
        <FieldLabel required>By when</FieldLabel>
        <Chips>{[0, 1, 2, 3, 7].map(d => <Chip key={d} label={fmtDate(addDaysStr(d))} on={due === addDaysStr(d)} onPress={() => setDue(addDaysStr(d))} />)}</Chips>
        <Gap />
        <FieldLabel>Priority</FieldLabel>
        <Chips scroll={false}><Chip label="Normal" on={!urgent} onPress={() => setUrgent(false)} /><Chip label="Urgent" on={urgent} onPress={() => setUrgent(true)} /></Chips>
        <Gap />
        <FieldLabel>Proof when done</FieldLabel>
        <Chips scroll={false}><Chip label="None" on={!proof} onPress={() => setProof('')} /><Chip label="Photo" on={proof === 'photo'} onPress={() => setProof('photo')} /><Chip label="Comment" on={proof === 'comment'} onPress={() => setProof('comment')} /></Chips>
        <Gap />
        <FieldLabel>Project (optional)</FieldLabel>
        <Button title={projects.find(p => p.id === projectId)?.customer || 'None'} onPress={() => setPick('project')} style={{ justifyContent: 'flex-start' }} />
      </Screen>
      <PickerSheet visible={pick === 'to'} title="Give to" options={users} labelOf={u => `${u.name}${u.id === me?.id ? ' (me)' : ''} · ${u.title || u.role}`} selected={u => u.id === to} onPick={u => setTo(u.id)} onClose={() => setPick('')} />
      <PickerSheet visible={pick === 'project'} title="Project" options={[{ id: null as string | null, customer: 'None', code: '' }, ...projects]} labelOf={p => p.code ? `${p.customer} · ${p.code}` : 'None'} selected={p => p.id === projectId} onPick={p => setProjectId(p.id)} onClose={() => setPick('')} />
    </>
  );
}
