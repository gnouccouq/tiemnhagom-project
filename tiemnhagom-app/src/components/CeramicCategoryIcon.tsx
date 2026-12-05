import React from 'react';
import Svg, { Path, Circle, Rect, Ellipse, G, Defs, Mask } from 'react-native-svg';

export type CeramicCategoryKey =
  | 'dining'
  | 'teatime'
  | 'homedecor'
  | 'kitchenware'
  | 'lifestyle'
  | 'valuepacks';

export function resolveCeramicCategoryKey(idOrName?: string): CeramicCategoryKey | null {
  if (!idOrName) return null;
  const s = idOrName.toLowerCase().trim();
  if (s.includes('dining') || s.includes('bàn ăn') || s.includes('tô') || s.includes('đĩa')) {
    return 'dining';
  }
  if (s.includes('teatime') || s.includes('drink') || s.includes('trà') || s.includes('cà phê')) {
    return 'teatime';
  }
  if (s.includes('home') || s.includes('decor') || s.includes('bình') || s.includes('trang trí')) {
    return 'homedecor';
  }
  if (s.includes('kitchen') || s.includes('bếp') || s.includes('nồi')) {
    return 'kitchenware';
  }
  if (s.includes('lifestyle') || s.includes('phong cách') || s.includes('túi')) {
    return 'lifestyle';
  }
  if (s.includes('value') || s.includes('pack') || s.includes('combo') || s.includes('quà')) {
    return 'valuepacks';
  }
  return null;
}

interface CeramicCategoryIconProps {
  categoryKey: CeramicCategoryKey;
  size?: number;
  color?: string;
}

/**
 * Bộ 6 icon danh mục cha kiểu đặc (filled) vẽ từ bộ hình gốc trên Firestore,
 * đồng bộ phong cách thủ công với icon Điểm Gốm (icon_ceramic_point.png).
 */
export const CeramicCategoryIcon: React.FC<CeramicCategoryIconProps> = ({
  categoryKey,
  size = 30,
  color = '#7C5332',
}) => {
  switch (categoryKey) {
    // 1. Dining Decor: Đĩa gốm tròn + đôi đũa & gác đũa
    case 'dining':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
          <Defs>
            <Mask id="diningPlateMask">
              <Rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
              {/* Vòng lòng đĩa âm bản nét mềm */}
              <Path
                d="M11.8 18.2 A9.4 9.4 0 1 1 10.6 28.5"
                stroke="#000000"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
              />
              <Path
                d="M14.2 33.4 A9.4 9.4 0 0 0 24.4 31.8"
                stroke="#000000"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
              />
            </Mask>
          </Defs>
          {/* Đĩa gốm đặc */}
          <Circle cx="18.2" cy="25.2" r="14.2" fill={color} mask="url(#diningPlateMask)" />
          {/* Đôi đũa đặt nghiêng nhẹ */}
          <Path
            d="M34.4 8.5 C34.2 7.2 36.2 6.8 36.6 8.1 L41.5 39.8 C41.7 41.0 39.9 41.3 39.6 40.1 L34.4 8.5 Z"
            fill={color}
          />
          <Path
            d="M39.5 7.4 C39.5 6.1 41.6 6.1 41.7 7.4 L42.3 39.6 C42.3 40.8 40.5 40.8 40.4 39.6 L39.5 7.4 Z"
            fill={color}
          />
          {/* Gác đũa ngang */}
          <Rect x="34.2" y="33.2" width="11.2" height="3.8" rx="1.9" fill={color} />
        </Svg>
      );

    // 2. Teatime & Drinks: Ấm trà tròn + tách trà nhỏ phía trước
    case 'teatime':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
          <Defs>
            <Mask id="teapotMask">
              <Rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
              {/* Đường rãnh nắp ấm */}
              <Path
                d="M17.2 17.6 Q26 19.6 34.8 17.6"
                stroke="#000000"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
              />
              {/* Lỗ quai ấm */}
              <Path
                d="M36.5 21.5 C40.8 21.2 41.4 28.8 36.6 29.8 Z"
                fill="#000000"
              />
              {/* Viền tách tách trà khỏi thân ấm */}
              <Path
                d="M4.2 29.8 C4.2 26.8 19.2 26.8 19.2 29.8 L18.2 35.8 C17.6 39.4 15.2 41.2 11.7 41.2 C8.2 41.2 5.8 39.4 5.2 35.8 Z"
                fill="#000000"
                stroke="#000000"
                strokeWidth="3.2"
              />
            </Mask>
          </Defs>
          <G mask="url(#teapotMask)">
            {/* Núm nắp ấm */}
            <Circle cx="26" cy="9.8" r="2.8" fill={color} />
            {/* Nắp ấm vòm */}
            <Path d="M17.5 17.2 C19 12.6 33 12.6 34.5 17.2 Z" fill={color} />
            {/* Thân ấm trà tròn mộc */}
            <Path
              d="M16.2 17.8 C11.8 21.2 11.2 31.2 16.4 35.8 C20.4 38.8 31.6 38.8 35.6 35.4 C40.4 31.2 39.8 21.2 35.4 17.8 Z"
              fill={color}
            />
            {/* Vòi ấm cong bên trái */}
            <Path
              d="M14.6 21.4 C11.4 20.6 9.8 17.6 8.2 16.8 C6.8 16.2 5.2 17.4 6.2 18.8 C7.8 21.2 8.2 25.4 11.2 28.4 L15.2 27.2 Z"
              fill={color}
            />
            {/* Quai cầm ấm bên phải */}
            <Path
              d="M35.2 19.2 C43.2 17.8 45.2 31.4 35.4 32.8 L34.8 29.6 C40.8 28.8 39.8 21.6 35.2 22.4 Z"
              fill={color}
            />
          </G>
          {/* Tách trà nhỏ phía trước bên trái */}
          <Path
            d="M5.4 30.2 C5.4 28.4 18.0 28.4 18.0 30.2 L17.2 35.4 C16.6 38.4 14.6 39.8 11.7 39.8 C8.8 39.8 6.8 38.4 6.2 35.4 Z"
            fill={color}
          />
          {/* Miệng tách âm bản nhẹ tạo chiều sâu */}
          <Ellipse cx="11.7" cy="30.2" rx="4.7" ry="1.2" fill="#FFFFFF" fillOpacity={0.35} />
          {/* Đế tách */}
          <Rect x="8.8" y="40.0" width="5.8" height="2.0" rx="1" fill={color} />
        </Svg>
      );

    // 3. Home Decor: Bình gốm cổ loe + cành 3 lá
    case 'homedecor':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
          <Defs>
            <Mask id="vaseMask">
              <Rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
              {/* Vệt sáng cong bên thân bình giống hình gốc */}
              <Path
                d="M20.2 27.6 C17.6 31.2 17.6 36.2 19.8 39.4"
                stroke="#000000"
                strokeWidth="2.1"
                strokeLinecap="round"
                fill="none"
              />
            </Mask>
          </Defs>
          {/* Cành & 3 chiếc lá vươn lên */}
          <Path
            d="M24 20.5 C24.2 16.8 25.2 13.8 26.8 11.2"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <Path
            d="M24.2 17.4 C22.5 16.0 21.0 14.8 19.8 13.8"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <Path
            d="M24.8 17.8 C27.0 16.6 29.0 15.6 30.6 14.8"
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          {/* Lá trái */}
          <Path
            d="M21.2 15.2 C16.2 14.8 13.8 11.2 14.2 8.2 C17.6 8.2 21.0 11.2 21.2 15.2 Z"
            fill={color}
          />
          {/* Lá đỉnh */}
          <Path
            d="M26.6 12.4 C24.6 8.6 26.2 4.6 29.2 3.4 C30.8 6.8 29.8 10.6 26.6 12.4 Z"
            fill={color}
          />
          {/* Lá phải */}
          <Path
            d="M28.4 16.2 C29.8 12.2 33.4 10.4 36.6 11.4 C35.6 14.8 32.2 17.0 28.4 16.2 Z"
            fill={color}
          />
          {/* Bình gốm cổ loe đặc */}
          <Path
            d="M19.4 20.2 C18.2 20.2 17.8 21.6 18.8 22.8 C19.8 24.0 19.4 25.4 17.6 26.8 C13.6 29.8 13.2 36.2 16.8 41.2 C18.0 42.8 20.8 43.6 24.0 43.6 C27.2 43.6 30.0 42.8 31.2 41.2 C34.8 36.2 34.4 29.8 30.4 26.8 C28.6 25.4 28.2 24.0 29.2 22.8 C30.2 21.6 29.8 20.2 28.6 20.2 Z"
            fill={color}
            mask="url(#vaseMask)"
          />
        </Svg>
      );

    // 4. Kitchenware: Nồi gốm hai quai có nắp núm tròn
    case 'kitchenware':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
          <Defs>
            <Mask id="potMask">
              <Rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
              {/* Đường rãnh tách nắp và thân nồi */}
              <Path
                d="M8.6 21.2 Q24 24.4 39.4 21.2"
                stroke="#000000"
                strokeWidth="2.3"
                strokeLinecap="round"
                fill="none"
              />
            </Mask>
          </Defs>
          {/* Núm nắp nồi */}
          <Ellipse cx="24" cy="11.2" rx="3.4" ry="2.6" fill={color} />
          <G mask="url(#potMask)">
            {/* Nắp nồi vòm */}
            <Path
              d="M9.6 20.8 C12.2 14.2 35.8 14.2 38.4 20.8 Z"
              fill={color}
            />
            {/* Thân nồi gốm */}
            <Path
              d="M9.4 21.6 L11.4 35.2 C12.0 38.8 16.8 40.4 24.0 40.4 C31.2 40.4 36.0 38.8 36.6 35.2 L38.6 21.6 Z"
              fill={color}
            />
          </G>
          {/* Quai trái */}
          <Path
            d="M10.2 22.0 C4.8 20.8 4.4 27.6 10.6 27.2"
            stroke={color}
            strokeWidth="3.0"
            strokeLinecap="round"
            fill="none"
          />
          {/* Quai phải */}
          <Path
            d="M37.8 22.0 C43.2 20.8 43.6 27.6 37.4 27.2"
            stroke={color}
            strokeWidth="3.0"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    // 5. Lifestyle: Túi tote quai đôi mộc mạc
    case 'lifestyle':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
          <Defs>
            <Mask id="toteMask">
              <Rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
              {/* Đường viền miệng túi âm bản mảnh */}
              <Path
                d="M15.8 22.6 Q24 23.8 32.2 22.6"
                stroke="#000000"
                strokeWidth="1.8"
                strokeLinecap="round"
                fill="none"
              />
            </Mask>
          </Defs>
          {/* Quai túi vòm đôi */}
          <Path
            d="M17.2 20.2 C18.2 10.8 21.0 7.2 24.0 7.2 C27.0 7.2 29.8 10.8 30.8 20.2"
            stroke={color}
            strokeWidth="3.3"
            strokeLinecap="round"
            fill="none"
          />
          {/* Thân túi tote đặc bo mềm */}
          <Path
            d="M11.6 18.8 L36.4 18.8 C38.0 18.8 39.0 20.2 38.6 21.8 L36.4 34.4 C35.6 39.2 31.6 41.8 24.0 41.8 C16.4 41.8 12.4 39.2 11.6 34.4 L9.4 21.8 C9.0 20.2 10.0 18.8 11.6 18.8 Z"
            fill={color}
            mask="url(#toteMask)"
          />
        </Svg>
      );

    // 6. Value Packs: Hộp quà thắt nơ
    case 'valuepacks':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
          <Defs>
            <Mask id="giftMask">
              <Rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
              {/* Khe ngang tách nắp hộp */}
              <Rect x="7.5" y="23.4" width="33" height="2.2" fill="#000000" />
              {/* Dây ruy-băng dọc */}
              <Rect x="22.1" y="16.4" width="3.8" height="25.6" fill="#000000" />
            </Mask>
          </Defs>
          {/* Nơ quà 2 cánh mềm phía trên */}
          <Path
            d="M23.6 16.4 C18.2 16.6 14.0 13.8 15.2 10.2 C16.4 6.8 21.8 9.0 23.8 15.2 Z"
            fill={color}
          />
          <Path
            d="M24.4 16.4 C29.8 16.6 34.0 13.8 32.8 10.2 C31.6 6.8 26.2 9.0 24.2 15.2 Z"
            fill={color}
          />
          <Circle cx="24" cy="15.6" r="2.2" fill={color} />
          {/* Nắp hộp + thân hộp quà */}
          <G mask="url(#giftMask)">
            <Rect x="8.2" y="17.0" width="31.6" height="7.4" rx="2.6" fill={color} />
            <Path
              d="M10.2 24.4 L37.8 24.4 L37.2 37.6 C37.0 39.8 35.4 41.2 33.2 41.2 L14.8 41.2 C12.6 41.2 11.0 39.8 10.8 37.6 Z"
              fill={color}
            />
          </G>
        </Svg>
      );
  }
};
