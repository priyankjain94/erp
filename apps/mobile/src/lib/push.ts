/** Push notifications: ask once after login, register the Expo push token with our server. */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { call } from './api';

let token: string | null = null;

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false })
});

export async function registerPush(): Promise<string | null> {
  try {
    if (!Device.isDevice) return null;
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'Make My Space', importance: AndroidImportance.HIGH, lightColor: '#F40009' });
    const cur = await Notifications.getPermissionsAsync();
    const granted = cur.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return null;
    const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? (Constants as any).easConfig?.projectId;
    if (!projectId) return null; // set by `eas init`; until then the app works without push
    token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await call('POST', '/push/register', { token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
    return token;
  } catch { return null; }
}
export async function unregisterPush() {
  if (!token) return;
  try { await call('POST', '/push/unregister', { token }); } catch { /* ignore */ }
  token = null;
}
