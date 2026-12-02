import { Stack } from 'expo-router';
import { CustomerDataProvider } from '@/lib/customer';
import { C, F } from '@/ui';

export default function CustomerLayout() {
  return (
    <CustomerDataProvider>
      <Stack screenOptions={{ headerStyle: { backgroundColor: C.bg }, headerShadowVisible: false, headerTintColor: C.ink, headerTitleStyle: { fontFamily: F.semibold, color: C.ink }, contentStyle: { backgroundColor: C.bg }, headerBackButtonDisplayMode: 'minimal' }} />
    </CustomerDataProvider>
  );
}
