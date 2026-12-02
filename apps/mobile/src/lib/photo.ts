/** Take or pick a photo and shrink it to a JPEG data URL the server accepts (under 400 KB of text). */
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { fetch as expoFetch } from 'expo/fetch';
import { API_URL, call } from './api';

async function shrink(uri: string): Promise<string> {
  for (const [width, compress] of [[1280, 0.55], [1024, 0.45], [800, 0.4]] as const) {
    const ref = await ImageManipulator.manipulate(uri).resize({ width }).renderAsync();
    const out = await ref.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
    const url = 'data:image/jpeg;base64,' + out.base64;
    if (url.length < 390000) return url;
  }
  throw new Error('That photo is too large. Try again closer to the subject.');
}

export async function takePhoto(source: 'camera' | 'library' = 'camera'): Promise<string | null> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(source === 'camera' ? 'Allow camera access in Settings to add a photo.' : 'Allow photo access in Settings to pick a photo.');
  const r = source === 'camera'
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
  if (r.canceled || !r.assets?.[0]) return null;
  return shrink(r.assets[0].uri);
}

/** Upload a photo (data URL from takePhoto) to the server's file store; returns the 'upload:…' reference. */
export async function uploadPhoto(dataUrl: string): Promise<string> {
  const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const slot = await call<{ ref: string; uploadUrl: string; method: string }>('POST', '/uploads', { contentType: 'image/jpeg', size: bytes.length });
  const url = slot.uploadUrl.startsWith('http') ? slot.uploadUrl : API_URL + slot.uploadUrl;
  const res = await expoFetch(url, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: bytes });
  if (!res.ok) throw new Error('The photo did not upload. Check your connection and try again.');
  return slot.ref;
}
