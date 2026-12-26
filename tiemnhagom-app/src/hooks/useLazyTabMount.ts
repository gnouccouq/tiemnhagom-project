import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

/**
 * NativeTabs trên iOS mount đồng thời tất cả các tab ngay lúc mở app.
 * Hook này trì hoãn việc mount nội dung nặng của các tab phụ cho đến khi
 * người dùng thực sự chạm vào tab lần đầu tiên, sau đó giữ nguyên đã mount.
 */
export function useLazyTabMount(): boolean {
  const [hasMounted, setHasMounted] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setHasMounted(true);
    }, [])
  );

  return hasMounted;
}
