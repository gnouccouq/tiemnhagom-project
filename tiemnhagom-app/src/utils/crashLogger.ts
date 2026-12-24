import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../config/firebase';

let isGlobalHandlerInstalled = false;

export async function reportAppError(error: unknown, context = 'unknown'): Promise<void> {
  try {
    const errObj = error instanceof Error ? error : new Error(String(error || 'Unknown error'));
    const payload = {
      context,
      message: String(errObj.message || 'Unknown error').slice(0, 1000),
      name: String(errObj.name || 'Error').slice(0, 120),
      stack: String(errObj.stack || '').slice(0, 4000),
      platform: Platform.OS,
      osVersion: String(Platform.Version || ''),
      deviceName: Device.modelName || Device.deviceName || 'unknown',
      appVersion: Constants.expoConfig?.version || '1.0.2',
      userId: auth.currentUser?.uid || 'guest',
      createdAt: serverTimestamp(),
    };
    await addDoc(collection(db, 'app_crash_logs'), payload);
  } catch {
    // Tuyệt đối không để lỗi ghi log gây crash vòng lặp
  }
}

export function installGlobalErrorHandler(): void {
  if (isGlobalHandlerInstalled) return;
  isGlobalHandlerInstalled = true;

  const globalAny = global as any;
  const errorUtils = globalAny?.ErrorUtils;
  if (!errorUtils || typeof errorUtils.getGlobalHandler !== 'function' || typeof errorUtils.setGlobalHandler !== 'function') {
    return;
  }

  const defaultHandler = errorUtils.getGlobalHandler();
  errorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
    reportAppError(error, isFatal ? 'GlobalFatalError' : 'GlobalError').catch(() => {});
    if (typeof defaultHandler === 'function') {
      defaultHandler(error, isFatal);
    }
  });
}
