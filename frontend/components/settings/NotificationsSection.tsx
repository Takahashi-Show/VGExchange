'use client';

import { ReactNode } from 'react';
import { Bell, BellRing, CreditCard, Mail, Megaphone, ReceiptText, ShieldAlert, TrendingUp } from 'lucide-react';
import { SectionHeader, SettingCard } from './common';
import { Toggle } from '../ui/Bits';
import { api, ApiError } from '@/lib/api';
import { useAuthStore } from '@/lib/store/auth';
import { usePrefsStore } from '@/lib/store/prefs';
import { toast } from '@/lib/store/toast';
import type { Preferences, User } from '@/lib/types';

type Notif = Preferences['notifications'];

function Row({ icon, title, desc, checked, onChange, disabled }: { icon: ReactNode; title: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-4 px-4 py-4 ${disabled ? 'opacity-50' : ''}`}>
      <div className="flex gap-3 min-w-0">
        <span className="w-9 h-9 rounded-lg bg-panel2 border border-line flex items-center justify-center text-accent shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className="text-md font-medium text-ink">{title}</div>
          <div className="text-xs text-muted mt-0.5 leading-relaxed">{desc}</div>
        </div>
      </div>
      <div className="pt-1 shrink-0">
        <Toggle checked={checked} onChange={onChange} disabled={disabled} />
      </div>
    </div>
  );
}

export default function NotificationsSection() {
  const user = useAuthStore((s) => s.user) as User;
  const setUser = useAuthStore((s) => s.setUser);
  const prefs = usePrefsStore((s) => s.prefs);
  const setLocalPrefs = usePrefsStore((s) => s.setPrefs);
  const notif = prefs.notifications;

  const update = async (patch: Partial<Notif>, message: string) => {
    const prev = usePrefsStore.getState().prefs;
    const merged: Notif = {
      ...prev.notifications,
      ...patch,
      channels: { ...prev.notifications.channels, ...(patch.channels || {}) },
    };
    setLocalPrefs({ notifications: merged });
    try {
      const res = await api<{ message: string; preferences: Preferences; user?: User }>('/settings/preferences', {
        method: 'PUT',
        body: { preferences: { notifications: merged } },
      });
      setUser({ ...user, ...(res.user || {}), preferences: res.preferences || res.user?.preferences || { ...user.preferences, notifications: merged } });
      toast.success(message);
    } catch (e) {
      setLocalPrefs(prev);
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  const channelsOff = !notif.channels.email && !notif.channels.inapp;
  const eventKeys: (keyof Omit<Notif, 'channels'>)[] = ['price_alert', 'order_fill', 'liquidation', 'funding', 'announcement'];
  const activeCount = eventKeys.filter((k) => notif[k]).length;

  return (
    <div>
      <SectionHeader
        title="通知设置"
        desc="选择您希望接收的消息类型与通知渠道。所有修改即时保存并同步到账户；本模拟盘的通知仅作站内展示与邮件模拟，不会发送真实短信。"
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4 items-start">
        <div className="space-y-4">
          <SettingCard title="通知渠道" desc="选择消息的接收方式，至少保留一个渠道">
            <div className="divide-y divide-line">
              <Row
                icon={<Mail size={16} />}
                title="邮件通知"
                desc={`发送到您的注册邮箱 ${user.email}`}
                checked={notif.channels.email}
                onChange={(v) => {
                  if (!v && !notif.channels.inapp) { toast.error('至少保留一个通知渠道'); return; }
                  update({ channels: { ...notif.channels, email: v } }, v ? '邮件通知已开启' : '邮件通知已关闭');
                }}
              />
              <Row
                icon={<Bell size={16} />}
                title="站内通知"
                desc="在网站顶部铃铛与消息中心内展示"
                checked={notif.channels.inapp}
                onChange={(v) => {
                  if (!v && !notif.channels.email) { toast.error('至少保留一个通知渠道'); return; }
                  update({ channels: { ...notif.channels, inapp: v } }, v ? '站内通知已开启' : '站内通知已关闭');
                }}
              />
            </div>
          </SettingCard>

          <SettingCard title="消息类型" desc={channelsOff ? '当前未开启任何通知渠道，以下消息将不会被接收' : '按需开启或关闭各类消息推送'}>
            <div className="divide-y divide-line">
              <Row
                icon={<TrendingUp size={16} />}
                title="价格预警"
                desc="当您关注的交易对触发预设价格条件时提醒"
                checked={notif.price_alert}
                onChange={(v) => update({ price_alert: v }, v ? '价格预警已开启' : '价格预警已关闭')}
              />
              <Row
                icon={<ReceiptText size={16} />}
                title="订单成交"
                desc="限价委托或市价订单成交后发送成交通知"
                checked={notif.order_fill}
                onChange={(v) => update({ order_fill: v }, v ? '成交通知已开启' : '成交通知已关闭')}
              />
              <Row
                icon={<ShieldAlert size={16} />}
                title="强平风险提醒"
                desc="账户保证金率过低、接近强平价或发生强制平仓时提醒"
                checked={notif.liquidation}
                onChange={(v) => update({ liquidation: v }, v ? '强平风险提醒已开启' : '强平风险提醒已关闭')}
              />
              <Row
                icon={<CreditCard size={16} />}
                title="资金费结算"
                desc="永续合约资金费结算（每 8 小时）时通知扣款或收取结果"
                checked={notif.funding}
                onChange={(v) => update({ funding: v }, v ? '资金费通知已开启' : '资金费通知已关闭')}
              />
              <Row
                icon={<Megaphone size={16} />}
                title="平台公告"
                desc="系统维护、规则调整与活动公告"
                checked={notif.announcement}
                onChange={(v) => update({ announcement: v }, v ? '平台公告已开启' : '平台公告已关闭')}
              />
            </div>
          </SettingCard>
        </div>

        <div className="space-y-4">
          <SettingCard title="当前通知摘要">
            <div className="p-4 space-y-3 text-sm">
              <div className="flex items-center gap-2 text-ink">
                <span className="w-8 h-8 rounded-lg bg-accent/10 border border-accent/30 flex items-center justify-center text-accent"><BellRing size={15} /></span>
                <div>
                  <div className="font-semibold">{activeCount} / {eventKeys.length} 类消息已开启</div>
                  <div className="text-xs text-muted">渠道：{[notif.channels.email && '邮件', notif.channels.inapp && '站内'].filter(Boolean).join(' + ') || '未开启'}</div>
                </div>
              </div>
              <div className="divide-y divide-line border-t border-line pt-1">
                {([
                  ['价格预警', notif.price_alert],
                  ['订单成交', notif.order_fill],
                  ['强平风险', notif.liquidation],
                  ['资金费结算', notif.funding],
                  ['平台公告', notif.announcement],
                ] as [string, boolean][]).map(([name, on]) => (
                  <div key={name} className="flex items-center justify-between py-2 text-xs">
                    <span className="text-muted">{name}</span>
                    <span className={on ? 'text-up' : 'text-muted2'}>{on ? '已开启' : '已关闭'}</span>
                  </div>
                ))}
              </div>
            </div>
          </SettingCard>
          <div className="panel p-4 text-xs text-muted leading-relaxed">
            <div className="text-ink font-medium mb-1.5">温馨提示</div>
            模拟盘环境不会发送真实邮件或短信，通知偏好仅保存在您的账户设置中，用于演示完整的通知配置流程。
          </div>
        </div>
      </div>
    </div>
  );
}
