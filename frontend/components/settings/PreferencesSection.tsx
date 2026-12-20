'use client';

import { ReactNode } from 'react';
import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import { SectionHeader, SettingCard } from './common';
import { Toggle } from '../ui/Bits';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { DEFAULT_PREFS, usePrefsStore } from '@/lib/store/prefs';
import { toast } from '@/lib/store/toast';
import type { Preferences, User } from '@/lib/types';

function Seg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-panel2 p-1 gap-0.5 flex-wrap">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`h-8 px-3.5 rounded-md text-sm transition-all inline-flex items-center gap-1.5 ${value === o.value ? 'bg-panel3 text-ink font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Row({ title, desc, children }: { title: string; desc: string; children: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4">
      <div className="min-w-0">
        <div className="text-md font-medium text-ink">{title}</div>
        <div className="text-xs text-muted mt-0.5 leading-relaxed">{desc}</div>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export default function PreferencesSection() {
  const user = useAuthStore((s) => s.user) as User;
  const setUser = useAuthStore((s) => s.setUser);
  const prefs = usePrefsStore((s) => s.prefs);
  const setLocalPrefs = usePrefsStore((s) => s.setPrefs);

  const update = async (patch: Partial<Preferences>, message: string) => {
    const prev = usePrefsStore.getState().prefs;
    setLocalPrefs(patch);
    try {
      const res = await api<{ message: string; preferences: Preferences; user?: User }>('/settings/preferences', { method: 'PUT', body: { preferences: patch } });
      setUser({ ...user, ...(res.user || {}), preferences: res.preferences || res.user?.preferences || { ...user.preferences, ...patch } });
      toast.success(message);
    } catch (e) {
      setLocalPrefs(prev);
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  const notif = prefs.notifications;

  return (
    <div>
      <SectionHeader
        title="偏好设置"
        desc="个性化您的交易界面与下单习惯，所有修改即时生效并自动同步到您的账户。"
        action={<button className="btn btn-outline btn-sm h-8" onClick={() => update(DEFAULT_PREFS, '已恢复默认偏好设置')}><RotateCcw size={13} /> 恢复默认</button>}
      />

      <div className="grid grid-cols-1 2xl:grid-cols-[1fr_300px] gap-4 items-start">
        <div className="space-y-4">
          <SettingCard title="外观与显示">
            <div className="divide-y divide-line">
              <Row title="主题模式" desc="选择深色、浅色或跟随系统外观，立即应用到全站">
                <Seg
                  value={prefs.theme}
                  onChange={(v) => update({ theme: v }, `主题已切换为「${v === 'dark' ? '深色' : v === 'light' ? '浅色' : '跟随系统'}」`)}
                  options={[
                    { value: 'dark', label: <><Moon size={13} /> 深色</> },
                    { value: 'light', label: <><Sun size={13} /> 浅色</> },
                    { value: 'system', label: <><Monitor size={13} /> 跟随系统</> },
                  ]}
                />
              </Row>
              <Row title="界面语言" desc="选择您偏好的界面语言（模拟偏好项）">
                <Seg
                  value={prefs.language}
                  onChange={(v) => update({ language: v }, '语言偏好已保存')}
                  options={[{ value: 'zh-CN', label: '简体中文' }, { value: 'en-US', label: 'English' }]}
                />
              </Row>
              <Row title="计价货币" desc="用于资产估值与部分金额展示的计价单位偏好">
                <Seg
                  value={prefs.quote_currency}
                  onChange={(v) => update({ quote_currency: v }, `计价货币已设置为 ${v}`)}
                  options={[{ value: 'USDT', label: 'USDT' }, { value: 'USD', label: 'USD' }, { value: 'CNY', label: 'CNY' }]}
                />
              </Row>
              <Row title="K 线颜色偏好" desc="选择涨跌颜色方案，将同步应用到 K 线图、盘口、行情列表与盈亏颜色">
                <div className="flex gap-2">
                  {([
                    { v: 'green_up' as const, label: '涨绿跌红', up: '#00c076', down: '#f6465d' },
                    { v: 'red_up' as const, label: '涨红跌绿', up: '#f6465d', down: '#00c076' },
                  ]).map((o) => (
                    <button
                      key={o.v}
                      onClick={() => update({ kline_color: o.v }, `K 线颜色已切换为「${o.label}」`)}
                      className={`h-9 px-3 rounded-lg border text-sm inline-flex items-center gap-2 transition-all ${prefs.kline_color === o.v ? 'border-accent bg-accent/10 text-ink font-medium' : 'border-line text-muted hover:text-ink bg-panel2'}`}
                    >
                      <span className="flex items-end gap-0.5 h-4">
                        <span className="w-1.5 h-3 rounded-sm" style={{ background: o.up }} />
                        <span className="w-1.5 h-4 rounded-sm" style={{ background: o.up }} />
                        <span className="w-1.5 h-2.5 rounded-sm" style={{ background: o.down }} />
                        <span className="w-1.5 h-3.5 rounded-sm" style={{ background: o.down }} />
                      </span>
                      {o.label}
                      {prefs.kline_color === o.v && <Check size={13} className="text-accent" />}
                    </button>
                  ))}
                </div>
              </Row>
              <Row title="界面密度" desc="紧凑模式会减小表格行高，在同一屏内展示更多数据">
                <Seg
                  value={prefs.density}
                  onChange={(v) => update({ density: v }, `界面密度已切换为「${v === 'compact' ? '紧凑' : '舒适'}」`)}
                  options={[{ value: 'comfortable', label: '舒适' }, { value: 'compact', label: '紧凑' }]}
                />
              </Row>
            </div>
          </SettingCard>

          <SettingCard title="交易与下单">
            <div className="divide-y divide-line">
              <Row title="下单二次确认" desc="开启后，点击买入/卖出将先弹出确认窗口，核对价格、数量、保证金与强平价后再提交，防止误触">
                <Toggle checked={prefs.order_confirm} onChange={(v) => update({ order_confirm: v }, v ? '下单二次确认已开启' : '下单二次确认已关闭')} />
              </Row>
              <Row title="默认杠杆倍数" desc="打开杠杆或合约下单面板时默认选中的杠杆倍数（不超过交易对上限）">
                <div className="flex gap-1.5 flex-wrap">
                  {[1, 2, 3, 5, 10, 20].map((lv) => (
                    <button
                      key={lv}
                      onClick={() => update({ default_leverage: lv }, `默认杠杆已设置为 ${lv}x`)}
                      className={`h-8 min-w-[42px] px-2.5 rounded-md text-sm num transition-colors ${prefs.default_leverage === lv ? 'bg-accent text-accent-ink font-semibold' : 'bg-panel2 border border-line text-muted hover:text-ink'}`}
                    >
                      {lv}x
                    </button>
                  ))}
                </div>
              </Row>
              <Row title="默认下单类型" desc="打开交易页面时默认选中的委托方式">
                <Seg
                  value={prefs.default_order_type}
                  onChange={(v) => update({ default_order_type: v }, `默认下单类型已设置为「${v === 'limit' ? '限价' : '市价'}」`)}
                  options={[{ value: 'limit', label: '限价委托' }, { value: 'market', label: '市价委托' }]}
                />
              </Row>
            </div>
          </SettingCard>
        </div>

        {/* live preview */}
        <div className="panel p-4 2xl:sticky 2xl:top-[102px]">
          <div className="text-md font-semibold mb-3">实时效果预览</div>
          <div className="rounded-lg border border-line bg-panel2 p-3">
            <div className="flex items-center justify-between mb-2 text-xs text-muted">
              <span>BTC/USDT · 15m</span>
              <span className="flex items-center gap-2"><span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--up)' }} /> 涨</span>
            </div>
            <div className="flex items-end gap-1.5 h-[96px] px-1">
              {[
                { h: 34, up: true }, { h: 46, up: true }, { h: 28, up: false }, { h: 52, up: true }, { h: 38, up: false },
                { h: 62, up: true }, { h: 48, up: false }, { h: 74, up: true }, { h: 58, up: false }, { h: 82, up: true },
              ].map((c, i) => (
                <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                  <span className="w-[2px] flex-none" style={{ height: 14, background: c.up ? 'var(--up)' : 'var(--down)' }} />
                  <span className="w-full rounded-sm" style={{ height: c.h, background: c.up ? 'var(--up)' : 'var(--down)', opacity: 0.9 }} />
                  <span className="w-[2px] flex-none" style={{ height: 8, background: c.up ? 'var(--up)' : 'var(--down)' }} />
                </div>
              ))}
            </div>
          </div>
          <div className="mt-3 space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted">主题</span><span>{prefs.theme === 'dark' ? '深色' : prefs.theme === 'light' ? '浅色' : '跟随系统'}</span></div>
            <div className="flex justify-between"><span className="text-muted">语言</span><span>{prefs.language === 'zh-CN' ? '简体中文' : 'English'}</span></div>
            <div className="flex justify-between"><span className="text-muted">计价货币</span><span>{prefs.quote_currency}</span></div>
            <div className="flex justify-between"><span className="text-muted">K 线颜色</span><span>{prefs.kline_color === 'green_up' ? '涨绿跌红' : '涨红跌绿'}</span></div>
            <div className="flex justify-between"><span className="text-muted">下单确认</span><span>{prefs.order_confirm ? '开启' : '关闭'}</span></div>
            <div className="flex justify-between"><span className="text-muted">默认杠杆</span><span>{prefs.default_leverage}x</span></div>
            <div className="flex justify-between"><span className="text-muted">默认委托</span><span>{prefs.default_order_type === 'limit' ? '限价' : '市价'}</span></div>
            <div className="flex justify-between"><span className="text-muted">界面密度</span><span>{prefs.density === 'compact' ? '紧凑' : '舒适'}</span></div>
            <div className="flex justify-between"><span className="text-muted">通知渠道</span><span>{notif.channels.email ? '邮件' : ''}{notif.channels.email && notif.channels.inapp ? ' + ' : ''}{notif.channels.inapp ? '站内信' : ''}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
