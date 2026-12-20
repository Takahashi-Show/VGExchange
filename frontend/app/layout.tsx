import type { Metadata, Viewport } from 'next';
import './globals.css';
import Providers from '@/components/Providers';
import HeaderWrapper from '@/components/layout/HeaderWrapper';

export const metadata: Metadata = {
  title: 'VirtualGold Exchange — 专业级虚拟货币模拟交易所',
  description: 'VirtualGold Exchange 是一个 OKX 风格的加密货币模拟交易平台，实时行情、现货、杠杆与永续合约，10 万 USDT 虚拟本金，零风险体验真实交易。',
  keywords: ['虚拟货币', '模拟交易', '加密货币', '合约', '杠杆', 'OKX', 'Bitcoin'],
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0a0a0b',
};

const themeScript = `
(function(){
  try {
    var p = JSON.parse(localStorage.getItem('vg_prefs') || '{}');
    var theme = p.theme || 'dark';
    if (theme === 'system') {
      theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    var d = document.documentElement;
    d.setAttribute('data-theme', theme);
    d.setAttribute('data-kline', p.kline_color || 'green_up');
    d.setAttribute('data-density', p.density || 'comfortable');
    d.style.colorScheme = theme;
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" data-theme="dark" data-kline="green_up" data-density="comfortable" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <Providers>
          <HeaderWrapper>{children}</HeaderWrapper>
        </Providers>
      </body>
    </html>
  );
}
