'use client';

import { useCallback, useEffect, useState } from 'react';
import { Coins, Loader2, Pencil, Plus, RefreshCw } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import { AdminHeader, AdminTable, EmptyRow, LoadingRow } from '@/components/admin/AdminKit';
import { api, ApiError } from '@/lib/api';
import { useMarketStore } from '@/lib/store/market';
import { toast } from '@/lib/store/toast';
import { formatNumber } from '@/lib/format';
import type { Currency, Pair } from '@/lib/types';

type Tab = 'pairs' | 'currencies';

const EMPTY_PAIR = {
  symbol: '', base: '', quote: 'USDT', kind: 'main', price_precision: 2, qty_precision: 4, min_qty: 0.0001,
  min_notional: 1, taker_fee: 0.001, maker_fee: 0.0008, max_leverage: 10, spot_enabled: true,
  leverage_enabled: true, futures_enabled: true, enabled: true, seed_price: 1, sort_order: 100,
};

const EMPTY_CUR = { code: '', name: '', kind: 'main', color: '#fcd535', precision: 6, sort_order: 100, enabled: true };

export default function AdminPairsPage() {
  const [tab, setTab] = useState<Tab>('pairs');
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [pairOpen, setPairOpen] = useState(false);
  const [editingPair, setEditingPair] = useState<Pair | null>(null);
  const [pairForm, setPairForm] = useState({ ...EMPTY_PAIR });
  const [savingPair, setSavingPair] = useState(false);

  const [curOpen, setCurOpen] = useState(false);
  const [editingCur, setEditingCur] = useState<Currency | null>(null);
  const [curForm, setCurForm] = useState({ ...EMPTY_CUR });
  const [savingCur, setSavingCur] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [p, c] = await Promise.all([
        api<{ pairs: Pair[] }>('/admin/pairs'),
        api<{ currencies: Currency[] }>('/admin/currencies'),
      ]);
      setPairs(p.pairs || []);
      setCurrencies(c.currencies || []);
    } catch (e) {
      toast.error('加载数据失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const refreshMarket = () => useMarketStore.getState().loadStatic();

  const openCreatePair = () => {
    setEditingPair(null);
    setPairForm({ ...EMPTY_PAIR, sort_order: (pairs[pairs.length - 1]?.sort_order ?? 100) + 1 });
    setPairOpen(true);
  };

  const openEditPair = (p: Pair) => {
    setEditingPair(p);
    setPairForm({
      symbol: p.symbol, base: p.base, quote: p.quote, kind: p.kind, price_precision: p.price_precision,
      qty_precision: p.qty_precision, min_qty: p.min_qty, min_notional: p.min_notional, taker_fee: p.taker_fee,
      maker_fee: p.maker_fee, max_leverage: p.max_leverage, spot_enabled: p.spot_enabled,
      leverage_enabled: p.leverage_enabled, futures_enabled: p.futures_enabled, enabled: p.enabled,
      seed_price: p.seed_price, sort_order: p.sort_order,
    });
    setPairOpen(true);
  };

  const savePair = async () => {
    if (!editingPair) {
      if (!pairForm.symbol.trim() || !pairForm.base.trim() || !pairForm.quote.trim()) {
        toast.error('请填写交易对、基础币种与计价币种');
        return;
      }
    }
    setSavingPair(true);
    try {
      if (editingPair) {
        const { symbol, base, quote, ...rest } = pairForm;
        const res = await api<{ message: string; pair: Pair }>(`/admin/pairs/${encodeURIComponent(editingPair.symbol)}`, { method: 'PATCH', body: rest });
        toast.success('交易对已更新', res.message);
      } else {
        const res = await api<{ message: string; pair: Pair }>('/admin/pairs', {
          method: 'POST',
          body: { ...pairForm, symbol: pairForm.symbol.trim().toUpperCase(), base: pairForm.base.trim().toUpperCase(), quote: pairForm.quote.trim().toUpperCase() },
        });
        toast.success('交易对已创建', res.message);
      }
      setPairOpen(false);
      load();
      refreshMarket();
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSavingPair(false);
    }
  };

  const quickTogglePair = async (p: Pair, field: 'enabled' | 'spot_enabled' | 'leverage_enabled' | 'futures_enabled', value: boolean) => {
    setPairs((prev) => prev.map((x) => (x.symbol === p.symbol ? { ...x, [field]: value } : x)));
    try {
      await api(`/admin/pairs/${encodeURIComponent(p.symbol)}`, { method: 'PATCH', body: { [field]: value } });
      toast.success(`${p.symbol} 已${value ? '开启' : '关闭'}`);
      refreshMarket();
    } catch (e) {
      setPairs((prev) => prev.map((x) => (x.symbol === p.symbol ? { ...x, [field]: p[field] } : x)));
      toast.error('更新失败', e instanceof ApiError ? e.message : '请稍后重试');
    }
  };

  const openCreateCur = () => {
    setEditingCur(null);
    setCurForm({ ...EMPTY_CUR, sort_order: (currencies[currencies.length - 1]?.sort_order ?? 100) + 1 });
    setCurOpen(true);
  };

  const openEditCur = (c: Currency) => {
    setEditingCur(c);
    setCurForm({ code: c.code, name: c.name, kind: c.kind, color: c.color, precision: c.precision, sort_order: c.sort_order, enabled: c.enabled });
    setCurOpen(true);
  };

  const saveCur = async () => {
    if (!editingCur && (!curForm.code.trim() || !curForm.name.trim())) {
      toast.error('请填写币种代码与名称');
      return;
    }
    setSavingCur(true);
    try {
      if (editingCur) {
        const { code, ...rest } = curForm;
        const res = await api<{ message: string }>(`/admin/currencies/${encodeURIComponent(editingCur.code)}`, { method: 'PATCH', body: rest });
        toast.success('币种已更新', res.message);
      } else {
        const res = await api<{ message: string }>('/admin/currencies', {
          method: 'POST',
          body: { ...curForm, code: curForm.code.trim().toUpperCase() },
        });
        toast.success('币种已添加', res.message);
      }
      setCurOpen(false);
      load();
      refreshMarket();
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSavingCur(false);
    }
  };

  const filteredPairs = pairs.filter((p) => {
    const q = search.trim().toUpperCase();
    return !q || p.symbol.includes(q) || p.base.includes(q) || p.quote.includes(q);
  });
  const filteredCurs = currencies.filter((c) => {
    const q = search.trim().toUpperCase();
    return !q || c.code.includes(q) || c.name.toUpperCase().includes(q);
  });

  const num = (v: string) => (v === '' ? 0 : Number(v));

  return (
    <div>
      <AdminHeader
        title="币种与交易对"
        desc="管理平台支持的币种与交易对，包括精度、最小下单量、手续费率、杠杆上限与各市场开关。修改后立即热生效。"
        actions={
          <>
            <button className="btn btn-outline btn-sm h-8" onClick={() => { load(); refreshMarket(); }}>
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> 刷新
            </button>
            {tab === 'pairs' ? (
              <button className="btn btn-primary btn-sm h-8" onClick={openCreatePair}><Plus size={14} /> 新建交易对</button>
            ) : (
              <button className="btn btn-primary btn-sm h-8" onClick={openCreateCur}><Plus size={14} /> 添加币种</button>
            )}
          </>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
        <div className="inline-flex rounded-lg bg-panel2 p-1 gap-0.5 self-start">
          {([
            ['pairs', `交易对 (${pairs.length})`],
            ['currencies', `币种 (${currencies.length})`],
          ] as [Tab, string][]).map(([k, label]) => (
            <button
              key={k}
              onClick={() => { setTab(k); setSearch(''); }}
              className={`h-8 px-4 rounded-md text-sm transition-all ${tab === k ? 'bg-panel3 text-ink font-semibold' : 'text-muted hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          className="input input-sm h-9 w-full sm:w-[220px]"
          placeholder={tab === 'pairs' ? '搜索交易对 / 币种' : '搜索币种代码 / 名称'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {tab === 'pairs' ? (
        <AdminTable
          head={
            <>
              <th>交易对</th>
              <th>分类</th>
              <th className="text-right">价格精度</th>
              <th className="text-right">数量精度</th>
              <th className="text-right">最小数量</th>
              <th className="text-right">最小金额</th>
              <th className="text-right">Maker / Taker</th>
              <th className="text-right">最大杠杆</th>
              <th>现货</th>
              <th>杠杆</th>
              <th>合约</th>
              <th>上架</th>
              <th className="text-right">操作</th>
            </>
          }
        >
          {loading && <LoadingRow colSpan={13} />}
          {!loading && filteredPairs.length === 0 && <EmptyRow colSpan={13} text="没有符合条件的交易对" />}
          {!loading && filteredPairs.map((p) => (
            <tr key={p.symbol}>
              <td>
                <div className="font-semibold text-ink">{p.symbol}</div>
                <div className="text-[10px] text-muted2">排序 {p.sort_order} · 种子价 {p.seed_price}</div>
              </td>
              <td><span className="chip text-[10px] border-line2 text-muted bg-panel2">{p.kind === 'main' ? '主流' : p.kind === 'innovative' ? '创新' : p.kind}</span></td>
              <td className="text-right num">{p.price_precision}</td>
              <td className="text-right num">{p.qty_precision}</td>
              <td className="text-right num">{formatNumber(p.min_qty, 6)}</td>
              <td className="text-right num">{formatNumber(p.min_notional, 2)}</td>
              <td className="text-right num text-xs">{(p.maker_fee * 100).toFixed(3)}% / {(p.taker_fee * 100).toFixed(3)}%</td>
              <td className="text-right num">{p.max_leverage}x</td>
              {(['spot_enabled', 'leverage_enabled', 'futures_enabled', 'enabled'] as const).map((f) => (
                <td key={f}>
                  <button
                    onClick={() => quickTogglePair(p, f, !p[f])}
                    className={`chip text-[10px] cursor-pointer ${p[f] ? 'border-up/40 text-up bg-up/10' : 'border-line2 text-muted2 bg-panel2'}`}
                  >
                    {p[f] ? '开启' : '关闭'}
                  </button>
                </td>
              ))}
              <td className="text-right">
                <button className="btn btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => openEditPair(p)}><Pencil size={13} /> 编辑</button>
              </td>
            </tr>
          ))}
        </AdminTable>
      ) : (
        <AdminTable
          head={
            <>
              <th>代码</th>
              <th>名称</th>
              <th>分类</th>
              <th>主题色</th>
              <th className="text-right">精度</th>
              <th className="text-right">排序</th>
              <th>状态</th>
              <th className="text-right">操作</th>
            </>
          }
        >
          {loading && <LoadingRow colSpan={8} />}
          {!loading && filteredCurs.length === 0 && <EmptyRow colSpan={8} text="没有符合条件的币种" />}
          {!loading && filteredCurs.map((c) => (
            <tr key={c.code}>
              <td>
                <span className="inline-flex items-center gap-2 font-semibold text-ink">
                  <span className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold text-black" style={{ background: c.color }}>
                    {c.code.slice(0, 1)}
                  </span>
                  {c.code}
                </span>
              </td>
              <td className="text-ink">{c.name}</td>
              <td><span className="chip text-[10px] border-line2 text-muted bg-panel2">{c.kind === 'main' ? '主流' : c.kind === 'meme' ? 'Meme' : c.kind === 'innovative' ? '创新' : c.kind}</span></td>
              <td><span className="inline-flex items-center gap-1.5 num text-xs text-muted"><span className="w-3.5 h-3.5 rounded border border-line" style={{ background: c.color }} /> {c.color}</span></td>
              <td className="text-right num">{c.precision}</td>
              <td className="text-right num">{c.sort_order}</td>
              <td>
                <span className={`chip text-[10px] ${c.enabled ? 'border-up/40 text-up bg-up/10' : 'border-line2 text-muted2 bg-panel2'}`}>{c.enabled ? '已启用' : '已停用'}</span>
              </td>
              <td className="text-right">
                <button className="btn btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => openEditCur(c)}><Pencil size={13} /> 编辑</button>
              </td>
            </tr>
          ))}
        </AdminTable>
      )}

      {/* Pair modal */}
      <Modal
        open={pairOpen}
        onClose={() => { if (!savingPair) setPairOpen(false); }}
        title={editingPair ? `编辑交易对 · ${editingPair.symbol}` : '新建交易对'}
        subtitle={editingPair ? '交易对代码与基础/计价币种创建后不可修改' : '创建后需确保基础币种与计价币种均已存在于币种列表'}
        width={640}
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setPairOpen(false)} disabled={savingPair}>取消</button>
            <button className="btn btn-primary btn-sm h-9" onClick={savePair} disabled={savingPair}>
              {savingPair ? <Loader2 size={14} className="animate-spin" /> : <Coins size={14} />} {editingPair ? '保存修改' : '创建交易对'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div>
            <label className="label">交易对代码</label>
            <input className="input h-9" placeholder="如 SOL-USDT" value={pairForm.symbol} disabled={!!editingPair} onChange={(e) => {
              const sym = e.target.value.toUpperCase();
              setPairForm((f) => {
                const [b, q] = sym.split('-');
                return { ...f, symbol: sym, base: b || '', quote: q || f.quote };
              });
            }} />
          </div>
          <div>
            <label className="label">基础币种</label>
            <input className="input h-9" placeholder="SOL" value={pairForm.base} disabled={!!editingPair} onChange={(e) => setPairForm((f) => ({ ...f, base: e.target.value.toUpperCase() }))} />
          </div>
          <div>
            <label className="label">计价币种</label>
            <input className="input h-9" placeholder="USDT" value={pairForm.quote} disabled={!!editingPair} onChange={(e) => setPairForm((f) => ({ ...f, quote: e.target.value.toUpperCase() }))} />
          </div>
          <div>
            <label className="label">分类</label>
            <select className="input h-9" value={pairForm.kind} onChange={(e) => setPairForm((f) => ({ ...f, kind: e.target.value }))}>
              <option value="main">主流 (main)</option>
              <option value="innovative">创新 (innovative)</option>
              <option value="meme">Meme (meme)</option>
            </select>
          </div>
          <div>
            <label className="label">价格精度</label>
            <input type="number" min={0} max={10} className="input h-9" value={pairForm.price_precision} onChange={(e) => setPairForm((f) => ({ ...f, price_precision: Math.max(0, Math.min(10, Number(e.target.value) || 0)) }))} />
          </div>
          <div>
            <label className="label">数量精度</label>
            <input type="number" min={0} max={8} className="input h-9" value={pairForm.qty_precision} onChange={(e) => setPairForm((f) => ({ ...f, qty_precision: Math.max(0, Math.min(8, Number(e.target.value) || 0)) }))} />
          </div>
          <div>
            <label className="label">最小数量</label>
            <input type="number" step="any" className="input h-9" value={pairForm.min_qty} onChange={(e) => setPairForm((f) => ({ ...f, min_qty: num(e.target.value) }))} />
          </div>
          <div>
            <label className="label">最小金额 (USDT)</label>
            <input type="number" step="any" className="input h-9" value={pairForm.min_notional} onChange={(e) => setPairForm((f) => ({ ...f, min_notional: num(e.target.value) }))} />
          </div>
          <div>
            <label className="label">最大杠杆</label>
            <input type="number" min={1} max={20} className="input h-9" value={pairForm.max_leverage} onChange={(e) => setPairForm((f) => ({ ...f, max_leverage: Math.max(1, Math.min(20, Number(e.target.value) || 1)) }))} />
          </div>
          <div>
            <label className="label">Taker 费率</label>
            <input type="number" step="0.0001" className="input h-9" value={pairForm.taker_fee} onChange={(e) => setPairForm((f) => ({ ...f, taker_fee: num(e.target.value) }))} />
            <div className="text-[10px] text-muted2 mt-0.5">小数形式，0.001 = 0.1%</div>
          </div>
          <div>
            <label className="label">Maker 费率</label>
            <input type="number" step="0.0001" className="input h-9" value={pairForm.maker_fee} onChange={(e) => setPairForm((f) => ({ ...f, maker_fee: num(e.target.value) }))} />
            <div className="text-[10px] text-muted2 mt-0.5">小数形式，0.0008 = 0.08%</div>
          </div>
          <div>
            <label className="label">种子价格</label>
            <input type="number" step="any" className="input h-9" value={pairForm.seed_price} onChange={(e) => setPairForm((f) => ({ ...f, seed_price: num(e.target.value) }))} />
          </div>
          <div>
            <label className="label">排序</label>
            <input type="number" className="input h-9" value={pairForm.sort_order} onChange={(e) => setPairForm((f) => ({ ...f, sort_order: Number(e.target.value) || 0 }))} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {([
            ['spot_enabled', '现货交易'],
            ['leverage_enabled', '杠杆交易'],
            ['futures_enabled', '合约交易'],
            ['enabled', '交易对上架'],
          ] as const).map(([k, label]) => (
            <label key={k} className="flex items-center gap-2 text-xs text-ink bg-panel2 border border-line rounded-lg px-3 py-2 cursor-pointer select-none">
              <input type="checkbox" checked={pairForm[k]} onChange={(e) => setPairForm((f) => ({ ...f, [k]: e.target.checked }))} className="accent-[var(--accent)]" />
              {label}
            </label>
          ))}
        </div>
      </Modal>

      {/* Currency modal */}
      <Modal
        open={curOpen}
        onClose={() => { if (!savingCur) setCurOpen(false); }}
        title={editingCur ? `编辑币种 · ${editingCur.code}` : '添加币种'}
        subtitle={editingCur ? '币种代码创建后不可修改' : '添加币种后即可在新建交易对时选择它'}
        width={480}
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setCurOpen(false)} disabled={savingCur}>取消</button>
            <button className="btn btn-primary btn-sm h-9" onClick={saveCur} disabled={savingCur}>
              {savingCur ? <Loader2 size={14} className="animate-spin" /> : null} {editingCur ? '保存修改' : '添加币种'}
            </button>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">币种代码</label>
            <input className="input h-9" placeholder="如 ARB" value={curForm.code} disabled={!!editingCur} onChange={(e) => setCurForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} />
          </div>
          <div>
            <label className="label">币种名称</label>
            <input className="input h-9" placeholder="如 Arbitrum" value={curForm.name} onChange={(e) => setCurForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="label">分类</label>
            <select className="input h-9" value={curForm.kind} onChange={(e) => setCurForm((f) => ({ ...f, kind: e.target.value }))}>
              <option value="main">主流 (main)</option>
              <option value="innovative">创新 (innovative)</option>
              <option value="meme">Meme (meme)</option>
            </select>
          </div>
          <div>
            <label className="label">主题色</label>
            <div className="flex items-center gap-2">
              <input type="color" className="w-9 h-9 rounded border border-line bg-panel2 cursor-pointer" value={curForm.color} onChange={(e) => setCurForm((f) => ({ ...f, color: e.target.value }))} />
              <input className="input h-9 flex-1 font-mono" value={curForm.color} onChange={(e) => setCurForm((f) => ({ ...f, color: e.target.value }))} />
            </div>
          </div>
          <div>
            <label className="label">展示精度</label>
            <input type="number" min={0} max={12} className="input h-9" value={curForm.precision} onChange={(e) => setCurForm((f) => ({ ...f, precision: Math.max(0, Math.min(12, Number(e.target.value) || 0)) }))} />
          </div>
          <div>
            <label className="label">排序</label>
            <input type="number" className="input h-9" value={curForm.sort_order} onChange={(e) => setCurForm((f) => ({ ...f, sort_order: Number(e.target.value) || 0 }))} />
          </div>
        </div>
        <label className="mt-4 flex items-center gap-2 text-xs text-ink bg-panel2 border border-line rounded-lg px-3 py-2 cursor-pointer select-none w-fit">
          <input type="checkbox" checked={curForm.enabled} onChange={(e) => setCurForm((f) => ({ ...f, enabled: e.target.checked }))} className="accent-[var(--accent)]" />
          启用该币种
        </label>
      </Modal>
    </div>
  );
}
