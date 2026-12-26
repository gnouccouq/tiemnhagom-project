import React from 'react';
import { View } from 'react-native';
import NotificationsScreen from '../../notifications';
import { useLazyTabMount } from '../../../src/hooks/useLazyTabMount';
import { useThemeColor } from '../../../src/constants/theme';

export default function NotificationsTab() {
  const mounted = useLazyTabMount();
  const Colors = useThemeColor();
  if (!mounted) {
    return <View style={{ flex: 1, backgroundColor: Colors.background }} />;
  }
  return <NotificationsScreen isTab={true} />;
}

