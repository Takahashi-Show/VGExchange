'use client';

import Link from 'next/link';
import { Activity, BarChart3, ShieldCheck, Sparkles } from 'lucide-react';
import Logo from '../ui/Logo';
import { useMarketStore } from '@/lib/store/market';
import { formatPrice, formatPct, shortSymbol } from '@/lib/format';

const FEATURES = [
  { icon: Activity, title: '真实公开市场行情', desc: 'OKX / Binance 公共行情源，WebSocket 实时推送，毫秒级跳动' },
  { icon: BarChart3, title: '现货 · 杠杆 · 永续合约', desc: '最高 20x 杠杆，逐仓/全仓、止盈止损、资金费与强平全流程' },
  { icon: ShieldCheck, title: '10 万 USDT 虚拟本金', desc: '注册即送，一键重置，所有盈亏均为虚拟记账，不涉及真实资金' },
];

export default function AuthShell({ children, mode }: { children: React.ReactNode; mode: 'login' | 'register' }) {
  const tickers = useMarketStore((s) => s.tickers);
  const showcase = ['BTC-USDT', 'ETH-USDT', 'SOL-USDT', 'DOGE-USDT', 'PEPE-USDT'].map((s) => tickers[s]).filter(Boolean);

  return (
    <div className="min-h-screen bg-bg flex">
      {/* Brand panel */}
      <aside className="hidden lg:flex w-[47%] max-w-[760px] relative overflow-hidden border-r border-line bg-panel flex-col justify-between p-10 xl:p-14">
        <div className="absolute inset-0 auth-grid-bg opacity-60" />
        <div className="absolute -top-40 -left-32 w-[560px] h-[560px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(252,213,53,0.16) 0%, transparent 65%)' }} />
        <div className="absolute bottom-[-180px] right-[-100px] w-[520px] h-[520px] rounded-full pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(76,154,255,0.10) 0%, transparent 65%)' }} />
        <div className="relative z-10">
          <Logo />
          <div className="mt-16 xl:mt-20">
            <div className="inline-flex items-center gap-2 h-7 px-3 rounded-full border border-accent/30 bg-accent/10 text-accent text-sm mb-6">
              <Sparkles size={13} /> 专业级模拟交易，零风险练习
            </div>
            <h1 className="text-[38px] xl:text-[46px] leading-[1.18] font-bold tracking-tight text-ink">
              像专业交易员一样，
              <br />
              在<span className="gold-text">真实行情</span>中
              <br />
              磨炼你的策略。
            </h1>
            <p className="mt-5 text-md text-muted leading-relaxed max-w-[460px]">
              VirtualGold Exchange 以 OKX 为蓝本打造。实时公开行情、完整下单与风控引擎，10 万 USDT 虚拟本金，让你在没有资金风险的环境里熟悉加密货币交易。
            </p>
          </div>
        </div>

        <div className="relative z-10 space-y-4 my-10">
          {FEATURES.map((f) => (
            <div key={f.title} className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-accent shrink-0">
                <f.icon size={17} />
              </div>
              <div>
                <div className="text-md font-semibold text-ink">{f.title}</div>
                <div className="text-sm text-muted mt-0.5 leading-relaxed">{f.desc}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="relative z-10">
          <div className="rounded-xl border border-line bg-panel2/80 backdrop-blur p-3.5">
            <div className="flex items-center justify-between mb-2 px-1">
              <span className="text-xs text-muted">实时市场 · Live Market</span>
              <span className="flex items-center gap-1.5 text-xs text-up"><span className="w-1.5 h-1.5 rounded-full bg-up animate-pulse" /> 实时</span>
            </div>
            <div className="grid grid-cols-5 gap-2">
              {showcase.length === 0
                ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-[52px]" />)
                : showcase.map((t) => (
                    <div key={t.symbol} className="rounded-lg bg-panel border border-line px-2.5 py-2">
                      <div className="text-xs text-muted">{shortSymbol(t.symbol)}</div>
                      <div className="text-sm font-semibold num mt-0.5 truncate">{formatPrice(t.last)}</div>
                      <div className={`text-xs num mt-0.5 ${t.changePct24h >= 0 ? 'text-up' : 'text-down'}`}>{formatPct(t.changePct24h)}</div>
                    </div>
                  ))}
            </div>
          </div>
          <p className="mt-4 text-xs text-muted2 leading-relaxed">
            VirtualGold Exchange 是一个模拟盘 / 纸面交易游戏。所有下单、撮合、盈亏与保证金均为虚拟记账，不涉及任何真实资金或真实交易所下单。
          </p>
        </div>
      </aside>

      {/* Form panel */}
      <section className="flex-1 min-h-screen flex flex-col">
        <div className="flex items-center justify-between px-5 sm:px-8 h-[64px] shrink-0">
          <div className="lg:hidden"><Logo /></div>
          <div className="flex-1" />
          <div className="text-sm text-muted">
            {mode === 'login' ? (
              <>还没有账户？<Link href="/register" className="text-accent font-medium hover:underline ml-1">立即注册</Link></>
            ) : (
              <>已有账户？<Link href="/login" className="text-accent font-medium hover:underline ml-1">立即登录</Link></>
            )}
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center px-5 sm:px-8 pb-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
        <div className="px-8 pb-5 text-center text-xs text-muted2">
          © 2026 VirtualGold Exchange · 模拟交易游戏，不构成任何投资建议
        </div>
      </section>
    </div>
  );
}
