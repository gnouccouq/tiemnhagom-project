// app/(tabs)/(home)/_layout.tsx
import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { useThemeColor } from '../../../src/constants/theme';

export default function HomeStackLayout() {
  const Colors = useThemeColor();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    >
      <Stack.Screen name="index" />
    </Stack>
  );
}
