import { Alert, Linking, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'tng_last_store_review_prompt_ms';
const COOLDOWN_MS = 60 * 24 * 60 * 60 * 1000; // 60 ngày nhắc tối đa 1 lần

// Cập nhật APPLE_APP_ID khi có link App Store chính thức
const IOS_STORE_URL = 'https://apps.apple.com/vn/developer/tiem-nha-gom';
const ANDROID_STORE_URL = 'https://play.google.com/store/apps/details?id=vn.tiemnhagom.app';

export async function promptStoreReviewIfEligible(): Promise<void> {
  try {
    const rawLast = await AsyncStorage.getItem(STORAGE_KEY);
    const lastMs = rawLast ? Number(rawLast) : 0;
    if (lastMs && Date.now() - lastMs < COOLDOWN_MS) {
      return;
    }

    await AsyncStorage.setItem(STORAGE_KEY, String(Date.now()));

    Alert.alert(
      'Bạn có hài lòng với Tiệm Nhà Gốm? ✨',
      'Nếu bạn thích trải nghiệm mua gốm trên ứng dụng, hãy dành 5 giây đánh giá 5 sao để tiếp thêm động lực cho Tiệm nhé!',
      [
        { text: 'Để sau', style: 'cancel' },
        {
          text: 'Đánh giá ngay',
          onPress: () => {
            const url = Platform.OS === 'ios' ? IOS_STORE_URL : ANDROID_STORE_URL;
            Linking.openURL(url).catch(() => {});
          },
        },
      ]
    );
  } catch {
    // Bỏ qua lỗi không nghiêm trọng
  }
}
