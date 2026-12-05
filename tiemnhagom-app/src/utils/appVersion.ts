import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import * as Updates from 'expo-updates';
import { Platform } from 'react-native';
import { CHANGELOG_HISTORY } from '../constants/changelog';

/**
 * Format ngày từ Timestamp/Date hoặc chuỗi ISO sang YYYYMMDD
 */
function formatDateToYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

/**
 * Đọc embedded app.config gốc được đóng gói sẵn trong file AAB/IPA từ Store
 * (không bị ghi đè bởi manifest của bản OTA).
 */
function getEmbeddedStoreManifest(): any {
  try {
    const ExponentConstants = requireOptionalNativeModule<any>('ExponentConstants');
    if (ExponentConstants?.manifest) {
      return typeof ExponentConstants.manifest === 'string'
        ? JSON.parse(ExponentConstants.manifest)
        : ExponentConstants.manifest;
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Lấy version gốc từ bản build cài đặt trên Store (Google Play / App Store),
 * tuyệt đối không bị ghi đè bởi version trong manifest OTA.
 */
export function getNativeStoreVersion(): string {
  if (!__DEV__) {
    // 1. Đọc trực tiếp Android PackageInfo.versionName / iOS CFBundleShortVersionString
    try {
      const ExpoApplication = requireOptionalNativeModule<any>('ExpoApplication');
      if (ExpoApplication?.nativeApplicationVersion) {
        return String(ExpoApplication.nativeApplicationVersion).trim();
      }
    } catch {
      // ignore
    }

    // 2. Đọc embedded app.json gốc của file AAB/IPA (không bị OTA ghi đè)
    const embedded = getEmbeddedStoreManifest();
    if (embedded?.version) {
      return String(embedded.version).trim();
    }
  }

  return Constants.expoConfig?.version || '1.0.0';
}

/**
 * Lấy version hiển thị của ứng dụng (ưu tiên bản gốc từ Store)
 */
export function getAppVersion(): string {
  return getNativeStoreVersion();
}

/**
 * Lấy buildNumber (iOS) hoặc versionCode (Android) gốc của bản cài đặt
 */
export function getAppBuildNumber(): string {
  if (!__DEV__) {
    try {
      const ExpoApplication = requireOptionalNativeModule<any>('ExpoApplication');
      if (ExpoApplication?.nativeBuildVersion) {
        return String(ExpoApplication.nativeBuildVersion);
      }
    } catch {
      // ignore
    }

    const embedded = getEmbeddedStoreManifest();
    if (Platform.OS === 'ios' && embedded?.ios?.buildNumber) {
      return String(embedded.ios.buildNumber);
    }
    if (Platform.OS === 'android' && embedded?.android?.versionCode) {
      return String(embedded.android.versionCode);
    }
  }
  if (Platform.OS === 'ios') {
    return Constants.expoConfig?.ios?.buildNumber || '1';
  }
  return String(Constants.expoConfig?.android?.versionCode || 1);
}

/**
 * Phiên bản OTA mặc định cho bản build hiện tại — đồng bộ trực tiếp từ bản phát hành mới nhất trong CHANGELOG_HISTORY
 */
export const CURRENT_OTA_RELEASE = CHANGELOG_HISTORY[0]?.otaVersion || '20261203.05';

/**
 * Lấy thông tin phiên bản OTA (Over-The-Air) hiện tại
 * - Nếu app đang chạy bản cập nhật OTA: trả về mã CURRENT_OTA_RELEASE
 * - Fallback theo ngày phát hành OTA hoặc updateId nếu có
 */
export function getOtaVersion(): string {
  try {
    if (CURRENT_OTA_RELEASE) {
      return CURRENT_OTA_RELEASE;
    }
    if (Updates.createdAt) {
      return formatDateToYYYYMMDD(new Date(Updates.createdAt));
    }
    if (Updates.updateId) {
      return Updates.updateId.slice(0, 8);
    }
    return '1.0.0';
  } catch {
    return CURRENT_OTA_RELEASE || '1.0.0';
  }
}

export interface OtaDetails {
  otaVersion: string;
  updateId: string | null;
  createdAt: string | null;
  channel: string;
  runtimeVersion: string;
  isEmbeddedLaunch: boolean;
  isEnabled: boolean;
}

/**
 * Trả về thông tin chi tiết về phiên bản OTA & Kênh cập nhật EAS
 */
export function getOtaDetails(): OtaDetails {
  return {
    otaVersion: CURRENT_OTA_RELEASE,
    updateId: Updates.updateId || null,
    createdAt: Updates.createdAt ? formatDateToYYYYMMDD(new Date(Updates.createdAt)) : null,
    channel: Updates.channel || 'production',
    runtimeVersion: typeof Updates.runtimeVersion === 'string' ? Updates.runtimeVersion : (Constants.expoConfig?.version || '1.0.1'),
    isEmbeddedLaunch: Boolean(Updates.isEmbeddedLaunch),
    isEnabled: Boolean(Updates.isEnabled),
  };
}

/**
 * Trả về chuỗi version đầy đủ: `1.0.1 (2) - 20261018.01`
 * (Version chính - Build number - Version OTA)
 */
export function getFullAppVersionString(): string {
  const version = getAppVersion();
  const build = getAppBuildNumber();
  const ota = getOtaVersion();
  return `${version} (${build}) - ${ota}`;
}
