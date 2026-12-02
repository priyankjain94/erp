import { NativeTabs } from 'expo-router/native-tabs';
import { View } from 'react-native';
import { StaffDataProvider, useStaff } from '@/lib/staff';
import { useSession } from '@/lib/session';
import { Button, C, Empty, Gap, Loading } from '@/ui';
import { today } from '@/lib/domain';

function Tabs() {
  const { state, loading, error, refresh, can, me } = useStaff();
  const { signOut } = useSession();
  if (!state) {
    if (loading) return <Loading label="Loading your work…" />;
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: C.bg }}>
        <Empty title="Could not load" sub={error || 'Check your internet connection.'} />
        <Gap /><Button kind="primary" title="Try again" onPress={() => refresh()} /><Gap h={8} /><Button kind="ghost" title="Log out" onPress={signOut} />
      </View>
    );
  }
  const crm = can('crm'), projects = can('projects') || can('install') || can('ops') || can('survey');
  const myOpen = state.erp.tasks.filter(t => t.assignee === me?.id && t.status !== 'done' && t.deadline <= today()).length;
  return (
    <NativeTabs backgroundColor={C.surface} indicatorColor={C.soft} labelStyle={{ selected: { color: C.ink } }} iconColor={{ default: C.muted, selected: C.red }}>
      <NativeTabs.Trigger name="today">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'sun.max', selected: 'sun.max.fill' }} md="today" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="leads" hidden={!crm}>
        <NativeTabs.Trigger.Label>Leads</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.2', selected: 'person.2.fill' }} md="groups" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="projects" hidden={!projects}>
        <NativeTabs.Trigger.Label>Projects</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'folder', selected: 'folder.fill' }} md="folder" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tasks">
        <NativeTabs.Trigger.Label>Tasks</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'checklist', selected: 'checklist' }} md="task_alt" />
        {myOpen ? <NativeTabs.Trigger.Badge>{myOpen > 9 ? '9+' : String(myOpen)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="ellipsis.circle" md="more_horiz" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

export default function StaffLayout() {
  return <StaffDataProvider><Tabs /></StaffDataProvider>;
}
