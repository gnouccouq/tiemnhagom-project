import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '../..');
const SCREENS_DIR = path.join(ROOT, 'Asset', 'images', 'app-screens');
const OUT_DIR = __dirname;
const TMP_DIR = path.join(OUT_DIR, '_html');

fs.mkdirSync(TMP_DIR, { recursive: true });

const CHROME_PATH = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
].find((p) => fs.existsSync(p));

if (!CHROME_PATH) {
  throw new Error('Could not find Chrome or Edge executable.');
}

const SLIDES = [
  {
    id: '01-home',
    image: 'screen-home.jpg',
    theme: 'dark-terracotta',
    eyebrow: 'TIỆM NHÀ GỐM · ỨNG DỤNG CHÍNH THỨC',
    titleLine1: 'Gốm sứ thủ công',
    titleLine2: 'cho tổ ấm tinh tế',
    subtitle: 'Khám phá không gian gốm tuyển chọn mỗi ngày',
    statusBarStyle: 'light',
    statusBarBg: '#3A0507',
    bottomSafeBg: '#F9F6F1',
    topInsetPx: 72,
    cropTopPct: 0,
    bezelColor: 'desert',
  },
  {
    id: '02-products',
    image: 'screen-products.jpg',
    theme: 'light-cream',
    eyebrow: '01 · KHÔNG GIAN TUYỂN CHỌN',
    titleLine1: '400+ mẫu gốm sứ',
    titleLine2: 'chia theo 6 không gian',
    subtitle: 'Lọc nhanh theo bộ sưu tập, giá & hàng mới về',
    statusBarStyle: 'dark',
    statusBarBg: '#F9F6F1',
    bottomSafeBg: '#F9F6F1',
    topInsetPx: 96,
    cropTopPct: 3.1,
    bezelColor: 'desert',
  },
  {
    id: '03-product-detail',
    image: 'screen-product-detail.jpg',
    theme: 'light-sand',
    eyebrow: '02 · MUA SẮM DỄ DÀNG',
    titleLine1: 'Chọn mẫu yêu thích',
    titleLine2: 'áp mã chỉ một chạm',
    subtitle: 'Hình ảnh sắc nét, tồn kho & ưu đãi minh bạch',
    statusBarStyle: 'dark',
    statusBarBg: '#FAF8F5',
    bottomSafeBg: '#FAF8F5',
    topInsetPx: 96,
    cropTopPct: 3.1,
    bezelColor: 'desert',
  },
  {
    id: '04-deals',
    image: 'screen-deals.jpg',
    theme: 'terracotta',
    eyebrow: '03 · ĐIỂM GỐM & QUÀ TẶNG',
    titleLine1: 'Điểm danh 7 ngày',
    titleLine2: 'nhận Điểm Gốm liền tay',
    subtitle: 'Săn Deal Hot mỗi ngày & đổi voucher trên app',
    statusBarStyle: 'dark',
    statusBarBg: '#FAF8F5',
    bottomSafeBg: '#FAF8F5',
    topInsetPx: 96,
    cropTopPct: 3.1,
    bezelColor: 'desert',
  },
  {
    id: '05-membership',
    image: 'screen-membership.jpg',
    theme: 'obsidian',
    eyebrow: '04 · GỐM-MEMBERSHIP',
    titleLine1: '4 hạng thẻ hội viên',
    titleLine2: 'ưu đãi đến 5% mọi đơn',
    subtitle: 'Miễn phí giao hàng & đặc quyền dịch vụ riêng',
    statusBarStyle: 'dark',
    statusBarBg: '#FAF8F5',
    bottomSafeBg: '#FAF8F5',
    topInsetPx: 96,
    cropTopPct: 3.1,
    bezelColor: 'natural',
  },
  {
    id: '06-profile',
    image: 'screen-profile.jpg',
    theme: 'light-cream',
    eyebrow: '05 · THẺ THÀNH VIÊN SỐ',
    titleLine1: 'Quét thẻ QR tại quầy',
    titleLine2: 'quản lý đơn hàng 24/7',
    subtitle: 'Đồng bộ Điểm Gốm, kho quà & lịch sử mua sắm',
    statusBarStyle: 'dark',
    statusBarBg: '#FAF8F5',
    bottomSafeBg: '#FAF8F5',
    topInsetPx: 96,
    cropTopPct: 3.1,
    bezelColor: 'desert',
  },
];

const THEMES = {
  'dark-terracotta': {
    bg: 'radial-gradient(120% 85% at 50% 0%, #4A2D20 0%, #241610 55%, #160D09 100%)',
    glow: 'rgba(232, 204, 178, 0.22)',
    eyebrowBg: 'rgba(232, 204, 178, 0.14)',
    eyebrowBorder: 'rgba(232, 204, 178, 0.28)',
    eyebrowColor: '#E8CCB2',
    titleColor: '#FFFDF9',
    accentColor: '#E8CCB2',
    subColor: 'rgba(255, 248, 240, 0.78)',
  },
  'light-cream': {
    bg: 'linear-gradient(180deg, #FCF9F5 0%, #F4EAE0 55%, #EBDCC9 100%)',
    glow: 'rgba(156, 113, 86, 0.16)',
    eyebrowBg: 'rgba(156, 113, 86, 0.11)',
    eyebrowBorder: 'rgba(156, 113, 86, 0.24)',
    eyebrowColor: '#7C5332',
    titleColor: '#231B15',
    accentColor: '#9C7156',
    subColor: '#6E6258',
  },
  'light-sand': {
    bg: 'linear-gradient(180deg, #F9F3EC 0%, #EFE2D2 58%, #E4D0BA 100%)',
    glow: 'rgba(156, 113, 86, 0.18)',
    eyebrowBg: 'rgba(124, 83, 50, 0.10)',
    eyebrowBorder: 'rgba(124, 83, 50, 0.22)',
    eyebrowColor: '#7C5332',
    titleColor: '#231B15',
    accentColor: '#8B5E42',
    subColor: '#665A50',
  },
  terracotta: {
    bg: 'radial-gradient(115% 85% at 50% 0%, #B28466 0%, #8A5F46 52%, #5C3D2B 100%)',
    glow: 'rgba(255, 236, 214, 0.25)',
    eyebrowBg: 'rgba(255, 255, 255, 0.16)',
    eyebrowBorder: 'rgba(255, 255, 255, 0.30)',
    eyebrowColor: '#FFF7EE',
    titleColor: '#FFFFFF',
    accentColor: '#FBE5CE',
    subColor: 'rgba(255, 247, 238, 0.86)',
  },
  obsidian: {
    bg: 'radial-gradient(120% 80% at 50% 0%, #342923 0%, #1B1613 55%, #0D0B0A 100%)',
    glow: 'rgba(232, 204, 178, 0.20)',
    eyebrowBg: 'rgba(232, 204, 178, 0.14)',
    eyebrowBorder: 'rgba(232, 204, 178, 0.26)',
    eyebrowColor: '#E8CCB2',
    titleColor: '#FFFFFF',
    accentColor: '#E8CCB2',
    subColor: 'rgba(245, 238, 230, 0.76)',
  },
};

function toBase64DataUrl(filePath) {
  const buf = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase().replace('.', '') || 'jpeg';
  const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
  return `data:${mime};base64,${buf.toString('base64')}`;
}

function buildHtml(slide) {
  const theme = THEMES[slide.theme];
  const imgDataUrl = toBase64DataUrl(path.join(SCREENS_DIR, slide.image));
  const statusColor = slide.statusBarStyle === 'light' ? '#FFFFFF' : '#111111';
  const isDesert = slide.bezelColor === 'desert';
  const frameOuterGrad = isDesert
    ? 'linear-gradient(145deg, #E2CEB8 0%, #B89D82 28%, #8F765E 55%, #C9B29B 82%, #A68B70 100%)'
    : 'linear-gradient(145deg, #E6E3DE 0%, #B7B3AC 30%, #8E8A84 58%, #CFCBC4 84%, #A19D96 100%)';

  const btnBg = isDesert
    ? 'linear-gradient(90deg, #967C63, #D2BC9F)'
    : 'linear-gradient(90deg, #8A8680, #CFCBC4)';

  const cropShift = slide.cropTopPct > 0 ? `transform: translateY(-${slide.cropTopPct}%); height: ${100 + slide.cropTopPct}%;` : 'height: 100%;';

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1320px;
    height: 2868px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .canvas {
    position: relative;
    width: 1320px;
    height: 2868px;
    background: ${theme.bg};
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: 122px;
    overflow: hidden;
  }
  .ambient-glow {
    position: absolute;
    width: 1260px;
    height: 1260px;
    border-radius: 50%;
    background: radial-gradient(circle, ${theme.glow} 0%, rgba(0,0,0,0) 68%);
    top: 520px;
    left: 30px;
    pointer-events: none;
  }
  .header-copy {
    position: relative;
    z-index: 2;
    width: 1140px;
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    padding: 14px 32px;
    border-radius: 999px;
    background: ${theme.eyebrowBg};
    border: 2px solid ${theme.eyebrowBorder};
    color: ${theme.eyebrowColor};
    font-size: 27px;
    font-weight: 700;
    letter-spacing: 3px;
    margin-bottom: 36px;
  }
  h1 {
    font-size: 92px;
    line-height: 1.12;
    font-weight: 800;
    letter-spacing: -2px;
    color: ${theme.titleColor};
    margin-bottom: 28px;
  }
  h1 .line2 {
    color: ${theme.accentColor};
  }
  .subtitle {
    font-size: 38px;
    line-height: 1.42;
    font-weight: 500;
    color: ${theme.subColor};
    max-width: 980px;
  }

  /* iPhone 17 Pro Mockup (Precision Titanium Frame + Ultra-thin Bezel) */
  .phone-stage {
    position: relative;
    z-index: 2;
    margin-top: 84px;
    width: 1020px;
    height: 2140px;
    display: flex;
    justify-content: center;
  }
  .iphone-17-pro {
    position: relative;
    width: 928px;
    height: 2120px;
    border-radius: 138px;
    padding: 13px;
    background: ${frameOuterGrad};
    box-shadow:
      0 70px 140px rgba(0, 0, 0, 0.36),
      0 24px 52px rgba(0, 0, 0, 0.22),
      inset 0 2px 3px rgba(255, 255, 255, 0.55),
      inset 0 -2px 4px rgba(0, 0, 0, 0.35);
  }
  /* Side hardware buttons */
  .btn-action {
    position: absolute;
    left: -7px;
    top: 340px;
    width: 7px;
    height: 76px;
    border-radius: 4px 0 0 4px;
    background: ${btnBg};
  }
  .btn-vol-up {
    position: absolute;
    left: -7px;
    top: 472px;
    width: 7px;
    height: 138px;
    border-radius: 4px 0 0 4px;
    background: ${btnBg};
  }
  .btn-vol-down {
    position: absolute;
    left: -7px;
    top: 642px;
    width: 7px;
    height: 138px;
    border-radius: 4px 0 0 4px;
    background: ${btnBg};
  }
  .btn-power {
    position: absolute;
    right: -7px;
    top: 520px;
    width: 7px;
    height: 196px;
    border-radius: 0 4px 4px 0;
    background: ${btnBg};
  }
  .btn-camera {
    position: absolute;
    right: -6px;
    top: 1320px;
    width: 6px;
    height: 140px;
    border-radius: 0 4px 4px 0;
    background: ${btnBg};
  }

  .bezel-black {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 126px;
    padding: 14px;
    background: #0D0D0F;
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.08);
  }
  .screen {
    position: relative;
    width: 100%;
    height: 100%;
    border-radius: 112px;
    overflow: hidden;
    background: ${slide.statusBarBg === 'transparent' ? '#140A08' : slide.statusBarBg};
  }
  .screen-img-wrap {
    position: absolute;
    top: ${slide.topInsetPx}px;
    left: 0;
    right: 0;
    bottom: 42px;
    overflow: hidden;
  }
  .screen-img {
    width: 100%;
    ${cropShift}
    object-fit: fill;
    display: block;
  }
  .ios-bottom-safe {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: 42px;
    background: ${slide.bottomSafeBg};
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10;
  }

  /* iOS Status Bar + Dynamic Island */
  .ios-status-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 112px;
    padding: 0 74px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: ${slide.statusBarBg};
    z-index: 10;
  }
  .ios-time {
    font-size: 36px;
    font-weight: 700;
    letter-spacing: -0.5px;
    color: ${statusColor};
    padding-top: 6px;
  }
  .dynamic-island {
    position: absolute;
    left: 50%;
    top: 26px;
    transform: translateX(-50%);
    width: 248px;
    height: 68px;
    border-radius: 34px;
    background: #050506;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding-right: 20px;
    box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.06);
  }
  .di-camera {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    background: radial-gradient(circle at 38% 35%, #2B3A67 0%, #101528 52%, #05060B 100%);
    box-shadow: inset 0 0 3px rgba(130, 175, 255, 0.45);
  }
  .ios-right-icons {
    display: flex;
    align-items: center;
    gap: 14px;
    padding-top: 6px;
  }

  /* iOS Home Indicator */
  .home-indicator {
    width: 310px;
    height: 11px;
    border-radius: 6px;
    background: rgba(20, 18, 16, 0.34);
    margin-top: 8px;
  }
</style>
</head>
<body>
  <div class="canvas">
    <div class="ambient-glow"></div>

    <div class="header-copy">
      <div class="eyebrow">${slide.eyebrow}</div>
      <h1>
        ${slide.titleLine1}<br />
        <span class="line2">${slide.titleLine2}</span>
      </h1>
      <p class="subtitle">${slide.subtitle}</p>
    </div>

    <div class="phone-stage">
      <div class="iphone-17-pro">
        <div class="btn-action"></div>
        <div class="btn-vol-up"></div>
        <div class="btn-vol-down"></div>
        <div class="btn-power"></div>
        <div class="btn-camera"></div>

        <div class="bezel-black">
          <div class="screen">
            <div class="screen-img-wrap">
              <img class="screen-img" src="${imgDataUrl}" alt="${slide.id}" />
            </div>

            <div class="ios-status-bar">
              <span class="ios-time">9:41</span>

              <div class="dynamic-island">
                <div class="di-camera"></div>
              </div>

              <div class="ios-right-icons">
                <!-- Cellular Signal -->
                <svg width="40" height="26" viewBox="0 0 20 13" fill="none">
                  <rect x="0.5" y="8.5" width="3" height="4" rx="1" fill="${statusColor}"/>
                  <rect x="5.5" y="6" width="3" height="6.5" rx="1" fill="${statusColor}"/>
                  <rect x="10.5" y="3.2" width="3" height="9.3" rx="1" fill="${statusColor}"/>
                  <rect x="15.5" y="0.5" width="3" height="12" rx="1" fill="${statusColor}"/>
                </svg>
                <!-- Wi-Fi -->
                <svg width="36" height="26" viewBox="0 0 18 13" fill="none">
                  <path d="M9 10.6C9.8 10.6 10.45 11.25 10.45 12.05C10.45 12.85 9.8 13.5 9 13.5C8.2 13.5 7.55 12.85 7.55 12.05C7.55 11.25 8.2 10.6 9 10.6Z" fill="${statusColor}"/>
                  <path d="M5.4 8.6C6.4 7.7 7.65 7.2 9 7.2C10.35 7.2 11.6 7.7 12.6 8.6" stroke="${statusColor}" stroke-width="1.8" stroke-linecap="round"/>
                  <path d="M2.8 5.9C4.5 4.35 6.65 3.5 9 3.5C11.35 3.5 13.5 4.35 15.2 5.9" stroke="${statusColor}" stroke-width="1.8" stroke-linecap="round"/>
                  <path d="M0.9 3.4C3.15 1.35 5.95 0.2 9 0.2C12.05 0.2 14.85 1.35 17.1 3.4" stroke="${statusColor}" stroke-width="1.8" stroke-linecap="round"/>
                </svg>
                <!-- Battery -->
                <svg width="56" height="26" viewBox="0 0 28 13" fill="none">
                  <rect x="1" y="1" width="22.5" height="11" rx="3.4" stroke="${statusColor}" stroke-opacity="0.45" stroke-width="1.4"/>
                  <rect x="3" y="3" width="18.5" height="7" rx="1.8" fill="${statusColor}"/>
                  <path d="M25.2 4.3V8.7C26.1 8.35 26.7 7.5 26.7 6.5C26.7 5.5 26.1 4.65 25.2 4.3Z" fill="${statusColor}" fill-opacity="0.5"/>
                </svg>
              </div>
            </div>

            <div class="ios-bottom-safe">
              <div class="home-indicator"></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

for (const slide of SLIDES) {
  const htmlPath = path.join(TMP_DIR, `${slide.id}.html`);
  const pngPath = path.join(OUT_DIR, `${slide.id}-iphone17pro.png`);
  fs.writeFileSync(htmlPath, buildHtml(slide), 'utf8');

  const fileUrl = `file:///${htmlPath.replace(/\\/g, '/')}`;
  execFileSync(
    CHROME_PATH,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-sandbox',
      '--window-size=1320,2868',
      '--force-device-scale-factor=1',
      `--screenshot=${pngPath}`,
      fileUrl,
    ],
    { stdio: 'pipe' }
  );
  console.log(`Generated ${path.basename(pngPath)}`);
}

// Clean up temporary HTML folder
fs.rmSync(TMP_DIR, { recursive: true, force: true });
console.log('All 6 iPhone 17 Pro App Store screenshots generated successfully!');
