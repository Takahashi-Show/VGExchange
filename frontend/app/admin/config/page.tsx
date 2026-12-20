'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Info, Loader2, RefreshCw, Save, Settings2 } from 'lucide-react';
import { AdminHeader } from '@/components/admin/AdminKit';
import { Toggle } from '@/components/ui/Bits';
import { api, ApiError } from '@/lib/api';
import { useMarketStore } from '@/lib/store/market';
import { toast } from '@/lib/store/toast';

interface ConfigRow { key: string; value: string; description: string; updated_at: string | null; }

const META: Record<string, { label: string; hint: string; group: string; type: 'decimal' | 'int' | 'bool' | 'select' | 'text' }> = {
  taker_fee: { label: '现货 Taker 费率', hint: '小数形式，0.001 表示 0.1%。修改后会同步到全部交易对的 taker_fee', group: '费率与杠杆', type: 'decimal' },
  maker_fee: { label: '现货 Maker 费率', hint: '小数形式，0.0008 表示 0.08%。修改后会同步到全部交易对的 maker_fee', group: '费率与杠杆', type: 'decimal' },
  futures_taker_fee: { label: '合约 Taker 费率', hint: '永续合约吃单手续费率，小数形式', group: '费率与杠杆', type: 'decimal' },
  futures_maker_fee: { label: '合约 Maker 费率', hint: '永续合约挂单手续费率，小数形式', group: '费率与杠杆', type: 'decimal' },
  max_leverage: { label: '合约最大杠杆', hint: '1 - 20 倍，同时受交易对自身 max_leverage 限制', group: '费率与杠杆', type: 'int' },
  max_leverage_spot: { label: '杠杆交易最大倍数', hint: '1 - 10 倍，仅作用于杠杆账户', group: '费率与杠杆', type: 'int' },
  maintenance_margin_rate: { label: '维持保证金率', hint: '保证金率低于该值时触发强平，0.005 表示 0.5%', group: '费率与杠杆', type: 'decimal' },
  max_order_notional: { label: '单笔最大名义价值', hint: '单笔订单数量 × 价格的上限（USDT）', group: '费率与杠杆', type: 'decimal' },
  funding_interval_hours: { label: '资金费结算周期', hint: '永续合约资金费结算间隔（小时）', group: '资金费与行情', type: 'select' },
  market_source: { label: '行情数据源', hint: '优先使用的公开行情源，失败时自动切换备用源或降级为模拟行情', group: '资金费与行情', type: 'select' },
  initial_capital: { label: '初始虚拟本金', hint: '新用户注册与账户重置时发放的 USDT 数量', group: '账户与公告', type: 'decimal' },
  allow_virtual_deposit: { label: '允许模拟充值', hint: '关闭后用户无法在资产页面进行模拟充值', group: '账户与公告', type: 'bool' },
  site_announcement: { label: '站点公告', hint: '展示在主站顶部或行情页的公告文案，留空表示不展示', group: '账户与公告', type: 'text' },
};

const GROUPS = ['费率与杠杆', '资金费与行情', '账户与公告'];

export default function AdminConfigPage() {
  const [configs, setConfigs] = useState<ConfigRow[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ configs: ConfigRow[] }>('/admin/config');
      setConfigs(res.configs || []);
      const map: Record<string, string> = {};
      (res.configs || []).forEach((c) => { map[c.key] = c.value; });
      setValues(map);
    } catch (e) {
      toast.error('加载配置失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const dirtyKeys = useMemo(
    () => configs.filter((c) => (values[c.key] ?? '') !== c.value).map((c) => c.key),
    [configs, values]
  );

  const save = async () => {
    if (dirtyKeys.length === 0) {
      toast.info('没有需要保存的修改');
      return;
    }
    const payload: Record<string, any> = {};
    for (const key of dirtyKeys) {
      const meta = META[key];
      const raw = values[key];
      if (meta?.type === 'bool') payload[key] = raw === 'true';
      else if (meta?.type === 'int') payload[key] = Number(raw);
      else if (meta?.type === 'decimal') payload[key] = Number(raw);
      else payload[key] = raw;
    }
    setSaving(true);
    try {
      const res = await api<{ message: string; changed: Record<string, any> }>('/admin/config', { method: 'PUT', body: { values: payload } });
      toast.success(res.message, `已更新 ${Object.keys(res.changed || {}).length} 项配置，立即生效`);
      await load();
      useMarketStore.getState().loadStatic();
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSaving(false);
    }
  };

  const resetDraft = () => {
    const map: Record<string, string> = {};
    configs.forEach((c) => { map[c.key] = c.value; });
    setValues(map);
    toast.info('已还原未保存的修改');
  };

  return (
    <div>
      <AdminHeader
        title="系统配置"
        desc="平台核心参数配置，保存后立即热更新到运行中的交易引擎，无需重启服务"
        actions={
          <>
            <button className="btn btn-outline btn-sm h-8" onClick={load} disabled={loading}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> 重新加载
            </button>
            {dirtyKeys.length > 0 && (
              <button className="btn btn-ghost btn-sm h-8" onClick={resetDraft}>放弃修改</button>
            )}
            <button className="btn btn-primary btn-sm h-8" onClick={save} disabled={saving || dirtyKeys.length === 0}>
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} 保存配置{dirtyKeys.length > 0 ? `（${dirtyKeys.length}）` : ''}
            </button>
          </>
        }
      />

      <div className="rounded-lg border border-accent/30 bg-accent/10 px-3.5 py-3 text-xs text-ink leading-relaxed flex gap-2 mb-3">
        <AlertTriangle size={15} className="text-accent shrink-0 mt-0.5" />
        <div>
          费率类配置为小数形式（例如 <b>0.001 = 0.1%</b>）。修改现货 <b>taker_fee / maker_fee</b> 会同步覆盖所有交易对的手续费率；修改 <b>initial_capital</b> 仅影响后续注册与重置的新用户；配置变更会写入操作日志。
        </div>
      </div>

      {loading && configs.length === 0 ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton h-[180px] rounded-xl" />)}
        </div>
      ) : (
        <div className="space-y-3">
          {GROUPS.map((group) => {
            const items = configs.filter((c) => (META[c.key]?.group || '其他') === group);
            if (items.length === 0) return null;
            return (
              <section key={group} className="panel">
                <div className="px-4 py-3.5 border-b border-line flex items-center gap-2">
                  <Settings2 size={15} className="text-accent" />
                  <h2 className="text-md font-semibold text-ink">{group}</h2>
                  <span className="text-[11px] text-muted2 ml-1">{items.length} 项</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-line">
                  {items.map((c, idx) => {
                    const meta = META[c.key] || { label: c.key, hint: c.description, group: '其他', type: 'text' as const };
                    const val = values[c.key] ?? '';
                    const dirty = val !== c.value;
                    const cls = `w-full ${meta.type === 'bool' ? 'h-10 flex items-center' : meta.type === 'text' ? 'input min-h-[84px] py-2 resize-y' : 'input h-10'} ${dirty ? 'border-accent/70' : ''}`;
                    return (
                      <div key={c.key} className={`p-4 ${idx % 2 === 0 && items.length > 1 ? 'md:border-r md:border-line' : ''}`}>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-sm font-medium text-ink flex items-center gap-1.5">
                            {meta.label}
                            {dirty && <span className="chip text-[10px] border-accent/50 text-accent bg-accent/10">已修改</span>}
                          </span>
                          <code className="text-[10px] text-muted2 font-mono">{c.key}</code>
                        </div>
                        <div className="text-[11px] text-muted leading-relaxed mb-2">{meta.hint || c.description}</div>

                        {meta.type === 'bool' ? (
                          <div className="flex items-center gap-3">
                            <Toggle checked={val === 'true'} onChange={(v) => setValues((p) => ({ ...p, [c.key]: v ? 'true' : 'false' }))} />
                            <span className="text-xs text-muted">{val === 'true' ? '已开启' : '已关闭'}</span>
                          </div>
                        ) : meta.type === 'select' && c.key === 'market_source' ? (
                          <select className={cls} value={val} onChange={(e) => setValues((p) => ({ ...p, [c.key]: e.target.value }))}>
                            <option value="okx">OKX（主源）</option>
                            <option value="binance">Binance（备用源）</option>
                          </select>
                        ) : meta.type === 'select' && c.key === 'funding_interval_hours' ? (
                          <select className={cls} value={val} onChange={(e) => setValues((p) => ({ ...p, [c.key]: e.target.value }))}>
                            {[1, 2, 4, 6, 8, 12, 24].map((h) => <option key={h} value={String(h)}>{h} 小时</option>)}
                          </select>
                        ) : meta.type === 'text' ? (
                          <textarea className={cls} value={val} onChange={(e) => setValues((p) => ({ ...p, [c.key]: e.target.value }))} placeholder="留空表示不展示公告" maxLength={300} />
                        ) : (
                          <input
                            type="number"
                            step={meta.type === 'int' ? 1 : 'any'}
                            className={cls}
                            value={val}
                            onChange={(e) => setValues((p) => ({ ...p, [c.key]: e.target.value }))}
                          />
                        )}
                        {meta.type === 'decimal' && !Number.isNaN(Number(val)) && val !== '' && (
                          <div className="text-[10px] text-muted2 mt-1.5 num">
                            {c.key.includes('fee') || c.key === 'maintenance_margin_rate'
                              ? `等价于 ${(Number(val) * 100).toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}%`
                              : `当前值：${Number(val).toLocaleString()}`}
                          </div>
                        )}
                        {c.updated_at && <div className="text-[10px] text-muted2 mt-1.5">上次更新：{new Date(c.updated_at).toLocaleString('zh-CN')}</div>}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-muted2 mt-3">
        <Info size={12} /> 未知的配置项不会在此展示；如需扩展请在数据库 system_configs 表中添加并补充后端 CONFIG_KEYS。
      </div>
    </div>
  );
}
