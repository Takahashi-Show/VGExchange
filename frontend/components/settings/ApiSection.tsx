'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle, Check, Copy, KeyRound, Loader2, Pencil, Plus, ShieldCheck, Trash2,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { EmptyState, Toggle } from '../ui/Bits';
import { SectionHeader, SettingCard, CopyButton } from './common';
import { api, ApiError } from '@/lib/api';
import { toast } from '@/lib/store/toast';
import { formatFullTime, timeAgo } from '@/lib/format';

interface ApiKeyItem {
  id: number;
  label: string;
  api_key: string;
  secret_preview: string;
  permissions: string[];
  ip_whitelist: string;
  enabled: boolean;
  created_at: string;
  last_used_at: string | null;
  secret?: string;
}

const PERMS: { value: string; label: string; desc: string }[] = [
  { value: 'read', label: '只读', desc: '查询行情、账户余额、订单与持仓' },
  { value: 'trade', label: '交易', desc: '创建与撤销订单（模拟盘）' },
];

function PermBadges({ perms }: { perms: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {perms.includes('read') && <span className="chip text-[11px] border-info/40 text-info bg-info/10">只读</span>}
      {perms.includes('trade') && <span className="chip text-[11px] border-accent/40 text-accent bg-accent/10">交易</span>}
      {perms.length === 0 && <span className="text-xs text-muted">无权限</span>}
    </div>
  );
}

export default function ApiSection() {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [perms, setPerms] = useState<string[]>(['read']);
  const [ipWhitelist, setIpWhitelist] = useState('');
  const [creating, setCreating] = useState(false);

  const [secretData, setSecretData] = useState<ApiKeyItem | null>(null);
  const [secretAck, setSecretAck] = useState(false);

  const [editTarget, setEditTarget] = useState<ApiKeyItem | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editPerms, setEditPerms] = useState<string[]>(['read']);
  const [editIp, setEditIp] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ApiKeyItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api<{ api_keys: ApiKeyItem[] }>('/settings/api-keys');
      setKeys(res.api_keys || []);
    } catch (e) {
      toast.error('加载 API Key 失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setLabel('');
    setPerms(['read']);
    setIpWhitelist('');
    setCreateOpen(true);
  };

  const togglePerm = (arr: string[], setArr: (v: string[]) => void, value: string) => {
    setArr(arr.includes(value) ? arr.filter((p) => p !== value) : [...arr, value]);
  };

  const create = async () => {
    if (!label.trim()) {
      toast.error('请填写备注名称');
      return;
    }
    if (perms.length === 0) {
      toast.error('请至少选择一项权限');
      return;
    }
    setCreating(true);
    try {
      const res = await api<{ message: string; api_key: ApiKeyItem }>('/settings/api-keys', {
        method: 'POST',
        body: { label: label.trim(), permissions: perms, ip_whitelist: ipWhitelist.trim() },
      });
      setCreateOpen(false);
      setSecretData(res.api_key);
      setSecretAck(false);
      toast.success('API Key 创建成功');
      load();
    } catch (e) {
      toast.error('创建失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setCreating(false);
    }
  };

  const toggleEnabled = async (item: ApiKeyItem, enabled: boolean) => {
    setBusyId(item.id);
    setKeys((prev) => prev.map((k) => (k.id === item.id ? { ...k, enabled } : k)));
    try {
      await api(`/settings/api-keys/${item.id}`, { method: 'PATCH', body: { enabled } });
      toast.success(enabled ? 'API Key 已启用' : 'API Key 已停用');
    } catch (e) {
      setKeys((prev) => prev.map((k) => (k.id === item.id ? { ...k, enabled: item.enabled } : k)));
      toast.error('操作失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (item: ApiKeyItem) => {
    setEditTarget(item);
    setEditLabel(item.label);
    setEditPerms(item.permissions || []);
    setEditIp(item.ip_whitelist || '');
  };

  const saveEdit = async () => {
    if (!editTarget) return;
    if (!editLabel.trim()) {
      toast.error('请填写备注名称');
      return;
    }
    if (editPerms.length === 0) {
      toast.error('请至少选择一项权限');
      return;
    }
    setSavingEdit(true);
    try {
      const res = await api<{ message: string; api_key: ApiKeyItem }>(`/settings/api-keys/${editTarget.id}`, {
        method: 'PATCH',
        body: { label: editLabel.trim(), permissions: editPerms, ip_whitelist: editIp.trim() },
      });
      setKeys((prev) => prev.map((k) => (k.id === editTarget.id ? res.api_key : k)));
      toast.success('API Key 已更新');
      setEditTarget(null);
    } catch (e) {
      toast.error('保存失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setSavingEdit(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/settings/api-keys/${deleteTarget.id}`, { method: 'DELETE' });
      setKeys((prev) => prev.filter((k) => k.id !== deleteTarget.id));
      toast.success('API Key 已删除');
      setDeleteTarget(null);
    } catch (e) {
      toast.error('删除失败', e instanceof ApiError ? e.message : '请稍后重试');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <SectionHeader
        title="API 管理"
        desc="创建和管理模拟盘 API Key，用于程序化行情查询与模拟交易。Secret 仅在创建时展示一次，请妥善保管。"
        action={
          <button className="btn btn-primary btn-sm h-9" onClick={openCreate}>
            <Plus size={15} /> 创建 API Key
          </button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-4 items-start">
        <SettingCard title={`我的 API Key（${keys.length}/10）`} desc="最多可创建 10 个 API Key，可随时启用、停用或删除">
          {loading ? (
            <div className="p-4 space-y-3">
              {[0, 1].map((i) => <div key={i} className="skeleton h-16 rounded-lg" />)}
            </div>
          ) : keys.length === 0 ? (
            <EmptyState
              icon={<KeyRound size={22} />}
              title="尚未创建 API Key"
              description="创建 API Key 后，可通过接口查询行情与账户数据，或在模拟盘中自动下单。"
              action={<button className="btn btn-primary btn-sm h-9" onClick={openCreate}><Plus size={14} /> 创建 API Key</button>}
            />
          ) : (
            <div className="divide-y divide-line">
              {keys.map((k) => (
                <div key={k.id} className="p-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-md font-semibold text-ink">{k.label}</span>
                        <PermBadges perms={k.permissions} />
                        <span className={`chip text-[11px] ${k.enabled ? 'border-up/40 text-up bg-up/10' : 'border-line2 text-muted bg-panel2'}`}>
                          {k.enabled ? '已启用' : '已停用'}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-col gap-1.5 text-xs">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-muted2 w-[68px] shrink-0">API Key</span>
                          <code className="font-mono text-ink bg-panel2 border border-line rounded px-2 py-0.5">{k.api_key}</code>
                          <CopyButton text={k.api_key} />
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-muted2 w-[68px] shrink-0">Secret</span>
                          <code className="font-mono text-muted bg-panel2 border border-line rounded px-2 py-0.5">{k.secret_preview}</code>
                          <span className="text-muted2">（仅创建时完整展示）</span>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-muted2 w-[68px] shrink-0">IP 白名单</span>
                          <span className="text-muted">{k.ip_whitelist || '不限制'}</span>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted2">
                        <span>创建于 {formatFullTime(k.created_at)}</span>
                        <span>最近使用：{k.last_used_at ? timeAgo(k.last_used_at) : '从未使用'}</span>
                      </div>
                    </div>
                    <div className="flex sm:flex-col items-center sm:items-end gap-2.5 shrink-0">
                      <Toggle checked={k.enabled} onChange={(v) => toggleEnabled(k, v)} disabled={busyId === k.id} size="sm" />
                      <div className="flex items-center gap-1.5">
                        <button className="btn btn-ghost btn-sm h-8 px-2" onClick={() => openEdit(k)} title="编辑">
                          <Pencil size={13} /> 编辑
                        </button>
                        <button className="btn btn-ghost btn-sm h-8 px-2 text-down hover:text-down" onClick={() => setDeleteTarget(k)} title="删除">
                          <Trash2 size={13} /> 删除
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </SettingCard>

        <div className="space-y-4">
          <SettingCard title="安全提示">
            <div className="p-4 space-y-3 text-xs text-muted leading-relaxed">
              <div className="flex gap-2">
                <ShieldCheck size={15} className="text-accent shrink-0 mt-0.5" />
                <span>请勿将 API Key 与 Secret 分享给他人，或提交到公开代码仓库。</span>
              </div>
              <div className="flex gap-2">
                <AlertTriangle size={15} className="text-accent shrink-0 mt-0.5" />
                <span>建议仅授予必要权限，并为 Key 配置 IP 白名单。</span>
              </div>
              <div className="flex gap-2">
                <KeyRound size={15} className="text-accent shrink-0 mt-0.5" />
                <span>若怀疑密钥泄露，请立即停用或删除并重新创建。</span>
              </div>
            </div>
          </SettingCard>
          <SettingCard title="接入说明">
            <div className="p-4 text-xs text-muted leading-relaxed space-y-2">
              <p>请求头携带：</p>
              <code className="block font-mono text-[11px] text-ink bg-panel2 border border-line rounded p-2 break-all">
                X-API-KEY: vg_xxxxxxxx<br />X-API-SIGN: HMAC_SHA256(secret, timestamp + method + path)
              </code>
              <p className="text-muted2">本模拟盘 API 仅用于演示与学习，不涉及真实资金与真实撮合。</p>
            </div>
          </SettingCard>
        </div>
      </div>

      {/* Create */}
      <Modal
        open={createOpen}
        onClose={() => { if (!creating) setCreateOpen(false); }}
        title="创建 API Key"
        subtitle="创建后将生成 API Key 与 Secret，Secret 仅展示一次"
        width={460}
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setCreateOpen(false)} disabled={creating}>取消</button>
            <button className="btn btn-primary btn-sm h-9" onClick={create} disabled={creating}>
              {creating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} 创建
            </button>
          </>
        }
      >
        <div>
          <label className="label">备注名称</label>
          <input className="input h-10" placeholder="例如：网格策略 / 行情监控" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} autoFocus />
        </div>
        <div className="mt-4">
          <label className="label">权限</label>
          <div className="space-y-2">
            {PERMS.map((p) => {
              const on = perms.includes(p.value);
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => togglePerm(perms, setPerms, p.value)}
                  className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left transition-all ${on ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel2 hover:border-line2'}`}
                >
                  <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-accent border-accent text-accent-ink' : 'border-line2'}`}>
                    {on && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-ink">{p.label}</span>
                    <span className="block text-xs text-muted mt-0.5">{p.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-4">
          <label className="label">IP 白名单（可选）</label>
          <input className="input h-10" placeholder="多个 IP 用英文逗号分隔，留空表示不限制" value={ipWhitelist} onChange={(e) => setIpWhitelist(e.target.value)} />
        </div>
      </Modal>

      {/* Secret reveal */}
      <Modal
        open={!!secretData}
        onClose={() => { if (secretAck) { setSecretData(null); setSecretAck(false); } }}
        title="API Key 创建成功"
        subtitle="请立即复制并妥善保存 Secret，关闭后将无法再次查看完整内容"
        width={480}
        closeOnOverlay={false}
        footer={
          <button className="btn btn-primary btn-sm h-9" onClick={() => { setSecretData(null); setSecretAck(false); }} disabled={!secretAck}>
            我已保存，关闭
          </button>
        }
      >
        {secretData && (
          <div className="space-y-3">
            <div className="rounded-lg border border-accent/30 bg-accent/10 p-3 text-xs text-ink leading-relaxed flex gap-2">
              <AlertTriangle size={15} className="text-accent shrink-0 mt-0.5" />
              <span>Secret 只会在本次展示，请复制到安全的位置。遗失后只能删除并重新创建。</span>
            </div>
            <div>
              <div className="label">API Key</div>
              <div className="flex items-center justify-between gap-2 bg-panel2 border border-line rounded-lg px-3 py-2">
                <code className="font-mono text-xs text-ink break-all">{secretData.api_key}</code>
                <CopyButton text={secretData.api_key} />
              </div>
            </div>
            <div>
              <div className="label">Secret Key</div>
              <div className="flex items-center justify-between gap-2 bg-panel2 border border-accent/40 rounded-lg px-3 py-2">
                <code className="font-mono text-xs text-accent break-all">{secretData.secret}</code>
                <CopyButton text={secretData.secret || ''} />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted cursor-pointer select-none pt-1">
              <input type="checkbox" checked={secretAck} onChange={(e) => setSecretAck(e.target.checked)} className="accent-[var(--accent)]" />
              我已复制并妥善保存了 Secret
            </label>
          </div>
        )}
      </Modal>

      {/* Edit */}
      <Modal
        open={!!editTarget}
        onClose={() => { if (!savingEdit) setEditTarget(null); }}
        title="编辑 API Key"
        subtitle={editTarget?.api_key}
        width={460}
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setEditTarget(null)} disabled={savingEdit}>取消</button>
            <button className="btn btn-primary btn-sm h-9" onClick={saveEdit} disabled={savingEdit}>
              {savingEdit ? <Loader2 size={14} className="animate-spin" /> : null} 保存
            </button>
          </>
        }
      >
        <div>
          <label className="label">备注名称</label>
          <input className="input h-10" value={editLabel} onChange={(e) => setEditLabel(e.target.value)} maxLength={40} />
        </div>
        <div className="mt-4">
          <label className="label">权限</label>
          <div className="space-y-2">
            {PERMS.map((p) => {
              const on = editPerms.includes(p.value);
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => togglePerm(editPerms, setEditPerms, p.value)}
                  className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left transition-all ${on ? 'border-accent/60 bg-accent/10' : 'border-line bg-panel2'}`}
                >
                  <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-accent border-accent text-accent-ink' : 'border-line2'}`}>
                    {on && <Check size={12} strokeWidth={3} />}
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-ink">{p.label}</span>
                    <span className="block text-xs text-muted mt-0.5">{p.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-4">
          <label className="label">IP 白名单（可选）</label>
          <input className="input h-10" placeholder="多个 IP 用英文逗号分隔，留空表示不限制" value={editIp} onChange={(e) => setEditIp(e.target.value)} />
        </div>
      </Modal>

      {/* Delete */}
      <Modal
        open={!!deleteTarget}
        onClose={() => { if (!deleting) setDeleteTarget(null); }}
        title="删除 API Key"
        subtitle="删除后使用该 Key 的程序将立即失效，且无法恢复"
        width={400}
        danger
        footer={
          <>
            <button className="btn btn-ghost btn-sm h-9" onClick={() => setDeleteTarget(null)} disabled={deleting}>取消</button>
            <button className="btn btn-danger btn-sm h-9" onClick={confirmDelete} disabled={deleting}>
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} 确认删除
            </button>
          </>
        }
      >
        <div className="text-sm text-muted leading-relaxed">
          确定要删除 API Key <span className="text-ink font-medium">「{deleteTarget?.label}」</span> 吗？该操作不可撤销。
        </div>
      </Modal>
    </div>
  );
}
