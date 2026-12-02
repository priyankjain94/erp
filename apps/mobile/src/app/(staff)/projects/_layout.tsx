import { Stack } from 'expo-router';
import { C, F } from '@/ui';

export default function TabStack() {
  return (
    <Stack screenOptions={{
      headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, headerTintColor: C.ink,
      headerTitleStyle: { fontFamily: F.semibold, fontSize: 17, color: C.ink }, headerLargeTitleStyle: { fontFamily: F.light, color: C.ink },
      headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: C.bg }
    }} />
  );
}
