import { useState } from 'react';
import { Linking, View } from 'react-native';
import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { useStaff } from '@/lib/staff';
import { useSession } from '@/lib/session';
import { API_URL } from '@/lib/api';
import { registerPush } from '@/lib/push';
import { sourceName, tel } from '@/lib/domain';
import { Button, Card, Chip, Chips, Empty, Gap, H2, ListRow, Muted, Screen, Section, useToast } from '@/ui';

export default function More() {
  const { state, me, can, refresh, refreshing } = useStaff();
  const { signOut } = useSession();
  const toast = useToast();
  const [ptype, setPtype] = useState('all');
  const partners = (state?.crm.partners || []).filter(p => p.active && (ptype === 'all' || p.type === ptype));
  const team = (state?.erp.users || []).filter(u => u.active && u.id !== me?.id);

  return (
    <>
      <Stack.Screen options={{ title: 'More' }} />
      <Screen onRefresh={() => refresh()} refreshing={refreshing}>
        <Card>
          <H2>{me?.name}</H2>
          <Muted>{me?.title || me?.role} · {me?.phone}</Muted>
        </Card>

        {can('crm') && (
          <Section title={`Partners · ${partners.length}`}>
            <Chips>{['all', 'architect', 'contractor', 'agent'].map(t => <Chip key={t} label={t === 'all' ? 'All' : sourceName(t).split(' /')[0]} on={ptype === t} onPress={() => setPtype(t)} />)}</Chips>
            <Gap h={8} />
            {partners.length ? <View style={{ backgroundColor: '#fff' }}>{partners.slice(0, 40).map((p, i) => (
              <ListRow key={p.id} last={i === Math.min(39, partners.length - 1)} title={p.name} sub={`${p.firm ? p.firm + ' · ' : ''}${p.stats.leads} leads · ${p.stats.won} won${p.owner ? ' · ' + p.owner : ''}`}
                right={p.phone ? <Button small title="Call" onPress={() => Linking.openURL(tel(p.phone))} /> : undefined} />
            ))}</View> : <Empty title="No partners here" />}
          </Section>
        )}

        <Section title="Team">
          <View style={{ backgroundColor: '#fff' }}>{team.map((u, i) => (
            <ListRow key={u.id} last={i === team.length - 1} title={u.name} sub={u.title || u.role} right={u.phone ? <Button small title="Call" onPress={() => Linking.openURL(tel(u.phone))} /> : undefined} />
          ))}</View>
        </Section>

        <Section title="App">
          <Button title="Turn on notifications" onPress={async () => { const t = await registerPush(); toast(t ? 'Notifications are on for this phone.' : 'Notifications are off. Allow them in your phone settings.', t ? 'ok' : 'error'); }} />
          <Gap h={8} />
          <Button title="Open the full website" onPress={() => WebBrowser.openBrowserAsync(API_URL)} />
          <Muted style={{ fontSize: 12.5, marginTop: 6 }}>Survey drawing, quotations, reports and settings are on the website.</Muted>
          <Gap h={16} />
          <Button kind="danger" title="Log out" onPress={signOut} />
          <Gap h={12} />
          <Muted style={{ fontSize: 12, textAlign: 'center' }}>Make My Space {Constants.expoConfig?.version} · {API_URL.replace('https://', '')}</Muted>
        </Section>
      </Screen>
    </>
  );
}
