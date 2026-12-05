// src/components/CeramicPointIcon.tsx
// Biểu tượng Điểm Gốm dạng bình gốm đặc (đồng bộ logo Tiệm Nhà Gốm)
import React from 'react';
import { StyleProp } from 'react-native';
import { Image, ImageStyle } from 'expo-image';

const VASE_ICON_SOURCE = require('../../assets/icons/tabler/tabler_category_logo_filled.png');

interface CeramicPointIconProps {
  size?: number;
  color?: string;
  style?: StyleProp<ImageStyle>;
}

export const CeramicPointIcon: React.FC<CeramicPointIconProps> = ({
  size = 18,
  color = '#9C7156',
  style,
}) => {
  return (
    <Image
      source={VASE_ICON_SOURCE}
      style={[{ width: size, height: size }, style]}
      tintColor={color}
      contentFit="contain"
      transition={0}
    />
  );
};
