import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Audience, requestOtp } from '@/lib/api';
import { useSession } from '@/lib/session';
import { digits } from '@/lib/domain';
import { Button, C, F, Field, Gap, H1, Kicker, Muted, Screen, Segmented, T } from '@/ui';

export default function SignIn() {
  const { signIn } = useSession();
  const insets = useSafeAreaInsets();
  const [aud, setAud] = useState<Audience>('staff');
  const [phone, setPhone] = useState(''), [code, setCode] = useState('');
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [name, setName] = useState(''), [dev, setDev] = useState(''), [err, setErr] = useState('');
  const ten = digits(phone).slice(-10);

  const send = async () => {
    setErr('');
    if (ten.length !== 10) { setErr('Enter your 10-digit mobile number.'); return; }
    try {
      const r: any = await requestOtp(ten, aud);
      setName(r.name || ''); setDev(r.devCode || ''); setStep('code'); setCode('');
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not send the code.'); }
  };
  const verify = async () => {
    setErr('');
    if (!/^\d{4,8}$/.test(code)) { setErr('Enter the code from WhatsApp.'); return; }
    try { await signIn(ten, aud, code); } catch (e) { setErr(e instanceof Error ? e.message : 'That code did not work.'); }
  };

  return (
    <Screen>
      <View style={{ paddingTop: insets.top + 24 }}>
        <Image source={require('@/assets/images/icon.png')} style={{ width: 56, height: 56 }} accessibilityLabel="Make My Space" />
        <Gap h={24} />
        <Kicker>Make My Space</Kicker>
        <Gap h={8} />
        <H1>{step === 'phone' ? 'Log in with your mobile number' : `Enter the code${name ? ', ' + name.split(' ')[0] : ''}`}</H1>
        <Gap h={8} />
        <Muted>{step === 'phone' ? 'We send a login code on WhatsApp. No password needed.' : `Sent on WhatsApp to +91 ${ten.slice(0, 5)} ${ten.slice(5)}.`}</Muted>
        <Gap h={24} />
        {step === 'phone' ? (
          <>
            <Segmented value={aud} onChange={setAud} options={[{ id: 'staff', label: 'Team member' }, { id: 'customer', label: 'Customer' }]} />
            <Gap h={16} />
            <Field label="Mobile number" required value={phone} onChangeText={setPhone} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel"
              placeholder="10-digit mobile" maxLength={14} returnKeyType="send" onSubmitEditing={send} error={err} />
            <Button kind="primary" title="Send code on WhatsApp" busyTitle="Sending…" onPress={send} />
          </>
        ) : (
          <>
            {dev ? <View style={s.dev}><T style={{ fontFamily: F.semibold }}>Demo code: {dev}</T><Muted style={{ fontSize: 12 }}>Shown only while WhatsApp is not connected.</Muted></View> : null}
            <Field autoFocus label="Login code" required value={code} onChangeText={t => setCode(digits(t).slice(0, 8))} keyboardType="number-pad"
              textContentType="oneTimeCode" autoComplete="sms-otp" placeholder="6 digits" maxLength={8} returnKeyType="done" onSubmitEditing={verify} error={err} />
            <Button kind="primary" title="Log in" busyTitle="Checking…" onPress={verify} />
            <Gap h={8} />
            <Pressable onPress={() => { setStep('phone'); setErr(''); }} style={{ padding: 12, alignItems: 'center' }} accessibilityRole="button">
              <T style={{ textDecorationLine: 'underline' }}>Change number or send again</T>
            </Pressable>
          </>
        )}
      </View>
    </Screen>
  );
}
const s = StyleSheet.create({ dev: { backgroundColor: C.surface, borderLeftWidth: 3, borderLeftColor: C.red, padding: 12, marginBottom: 16 } });
