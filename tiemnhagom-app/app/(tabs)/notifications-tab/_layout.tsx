// app/(tabs)/notifications-tab/_layout.tsx
import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useThemeColor } from '../../../src/constants/theme';

export default function NotificationsTabStackLayout() {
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
