// app/(tabs)/products/_layout.tsx
// Stack con cho tab Danh mục để kích hoạt Stack.Toolbar.Menu (UIMenu Liquid Glass gốc 100% của iOS 26)
import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useThemeColor } from '../../../src/constants/theme';

export default function ProductsStackLayout() {
  const Colors = useThemeColor();
  return (
    <Stack
      screenOptions={{
        headerShown: Platform.OS === 'ios',
        headerTransparent: true,
        headerShadowVisible: false,
        headerTitle: '',
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}
