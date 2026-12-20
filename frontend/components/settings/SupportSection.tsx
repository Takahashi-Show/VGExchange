'use client';

import { ReactNode, useState } from 'react';
import {
  BookOpen, ChevronDown, CircleHelp, ExternalLink, FileText, LifeBuoy, Mail, MessageSquare, ShieldCheck, Sparkles,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { SectionHeader, SettingCard } from './common';
import { toast } from '@/lib/store/toast';

interface FaqItem { q: string; a: ReactNode; }

const FAQS: FaqItem[] = [
  {
    q: '这是真实交易所吗？资金是真实的吗？',
    a: (
      <>
        VirtualGold Exchange 是一个<b>纯模拟的纸面交易（Paper Trading）平台</b>。行情来自公开市场接口（OKX 主源、Binance 备用），但所有账户余额、订单、持仓与盈亏均为虚拟记账，不涉及任何真实资金、真实撮合或链上转账。
      </>
    ),
  },
  {
    q: '如何开始下单交易？',
    a: (
      <>
        登录后进入「交易」页面，选择交易对与模式（现货 / 杠杆 / 合约）。在右侧下单面板选择限价或市价、输入价格与数量，点击买入或卖出即可。新用户默认拥有 100,000 USDT 初始虚拟本金（现货账户）。
      </>
    ),
  },
  {
    q: '现货、杠杆、合约账户有什么区别？',
    a: (
      <>
        现货账户用于币币买卖；杠杆账户复用现货账户的 USDT 与币种进行借币交易；合约账户使用独立的合约账户余额进行永续合约交易，支持逐仓与全仓保证金模式。您可以在「资产」页面随时在三类账户之间免费划转。
      </>
    ),
  },
  {
    q: '什么是强制平仓（强平）？如何计算强平价？',
    a: (
      <>
        当持仓的保证金率低于维持保证金率时，系统会触发强制平仓以控制风险。逐仓模式下强平仅影响该仓位的保证金；全仓模式下会动用合约账户可用余额共同维持保证金。下单面板与持仓列表会实时展示预估强平价，请密切关注并及时追加保证金或降低杠杆。
      </>
    ),
  },
  {
    q: '资金费（Funding Fee）是什么时候结算的？',
    a: (
      <>
        永续合约每 8 小时结算一次资金费（00:00 / 08:00 / 16:00 UTC）。资金费率由市场行情接口提供，多空双方按持仓价值互相支付：费率为正时多头支付空头，为负时空头支付多头。
      </>
    ),
  },
  {
    q: '下单时提示余额不足怎么办？',
    a: (
      <>
        合约交易需要先在「资产」页面将 USDT 从现货账户划转至合约账户；杠杆交易则使用现货账户资产。若可用余额仍不足，请检查是否有冻结资金（挂单占用）或持仓占用保证金。
      </>
    ),
  },
  {
    q: '如何重置账户重新开始？',
    a: (
      <>
        进入「设置 → 账户管理」，点击「重置账户」并输入确认口令 <b>RESET</b>。系统会清空您的全部订单、成交、持仓与流水，并恢复 100,000 USDT 初始虚拟本金，重置前状态会归档到重置日志。也可以在「资产」页面找到一键重置入口。
      </>
    ),
  },
  {
    q: '模拟盘的数据会被保存吗？',
    a: (
      <>
        会的。订单、成交、持仓、资金流水与设置都会持久化保存到数据库，方便您复盘交易记录。您也可以在「账户管理」中导出完整账户数据（JSON）。
      </>
    ),
  },
];

function Accordion({ item, open, onToggle }: { item: FaqItem; open: boolean; onToggle: () => void }) {
  return (
    <div className="border-b border-line last:border-b-0">
      <button type="button" onClick={onToggle} className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[var(--hover)] transition-colors">
        <span className="flex items-center gap-2.5 text-sm font-medium text-ink">
          <CircleHelp size={15} className={open ? 'text-accent' : 'text-muted'} /> {item.q}
        </span>
        <ChevronDown size={16} className={`text-muted shrink-0 transition-transform ${open ? 'rotate-180 text-accent' : ''}`} />
      </button>
      {open && <div className="px-4 pb-4 pl-[42px] text-xs text-muted leading-relaxed">{item.a}</div>}
    </div>
  );
}

export default function SupportSection() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  return (
    <div>
      <SectionHeader title="帮助与支持" desc="常见问题解答、联系我们以及平台说明。模拟盘不提供真实客服工单，以下入口仅作演示。" />

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4 items-start">
        <div className="space-y-4">
          <SettingCard title="常见问题" desc="点击问题展开查看解答">
            <div>
              {FAQS.map((f, i) => (
                <Accordion key={f.q} item={f} open={openIdx === i} onToggle={() => setOpenIdx(openIdx === i ? null : i)} />
              ))}
            </div>
          </SettingCard>

          <SettingCard title="用户协议与隐私政策" desc="模拟平台文档，仅用于展示完整的产品结构">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
              <button
                className="flex items-start gap-3 p-3.5 rounded-lg border border-line bg-panel2 hover:border-accent/50 transition-colors text-left"
                onClick={() => setLegal('terms')}
              >
                <span className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/30 flex items-center justify-center text-accent shrink-0"><FileText size={16} /></span>
                <span>
                  <span className="block text-sm font-medium text-ink">用户服务协议</span>
                  <span className="block text-xs text-muted mt-1 leading-relaxed">了解模拟盘服务范围、账户规则与使用规范</span>
                </span>
              </button>
              <button
                className="flex items-start gap-3 p-3.5 rounded-lg border border-line bg-panel2 hover:border-accent/50 transition-colors text-left"
                onClick={() => setLegal('privacy')}
              >
                <span className="w-9 h-9 rounded-lg bg-accent/10 border border-accent/30 flex items-center justify-center text-accent shrink-0"><ShieldCheck size={16} /></span>
                <span>
                  <span className="block text-sm font-medium text-ink">隐私政策</span>
                  <span className="block text-xs text-muted mt-1 leading-relaxed">了解我们如何收集、使用与保护您的账户信息</span>
                </span>
              </button>
            </div>
          </SettingCard>
        </div>

        <div className="space-y-4">
          <SettingCard title="联系我们">
            <div className="p-4 space-y-2.5">
              {[
                { icon: MessageSquare, title: '在线客服', desc: '工作日 9:00 - 21:00（模拟）' },
                { icon: Mail, title: '邮件支持', desc: 'support@virtualgold.io' },
                { icon: LifeBuoy, title: '提交工单', desc: '账户、交易与风控问题反馈' },
              ].map((c) => (
                <button
                  key={c.title}
                  onClick={() => toast.info(`${c.title}为模拟入口`, '本平台为纸面交易演示环境，不提供真实人工客服')}
                  className="w-full flex items-center gap-3 p-3 rounded-lg border border-line bg-panel2 hover:border-accent/40 transition-colors text-left"
                >
                  <span className="w-8 h-8 rounded-lg bg-panel3 flex items-center justify-center text-accent shrink-0"><c.icon size={15} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-ink">{c.title}</span>
                    <span className="block text-xs text-muted truncate">{c.desc}</span>
                  </span>
                  <ExternalLink size={13} className="text-muted2 shrink-0" />
                </button>
              ))}
            </div>
          </SettingCard>

          <SettingCard title="关于 VirtualGold">
            <div className="p-4 text-xs text-muted leading-relaxed space-y-2.5">
              <div className="flex items-center gap-2 text-ink">
                <Sparkles size={15} className="text-accent" />
                <span className="text-md font-semibold gold-text">VirtualGold Exchange</span>
                <span className="chip text-[10px] border-line2 text-muted">v1.0.0</span>
              </div>
              <p>一个 OKX 风格的加密货币模拟交易所，采用真实公开行情与虚拟记账撮合，覆盖现货、杠杆与永续合约交易。</p>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <span>前端：Next.js 14 + React + Tailwind</span>
                <span>后端：FastAPI + PostgreSQL</span>
                <span>图表：lightweight-charts</span>
                <span>部署：Docker Compose + Nginx</span>
              </div>
              <div className="rounded-lg border border-line bg-panel2 p-2.5 text-[11px] leading-relaxed">
                免责声明：本平台仅用于技术演示与交易学习，所有行情数据来自第三方公开接口，所有资金与盈亏均为虚拟模拟，不构成任何投资建议。
              </div>
              <button
                className="btn btn-outline btn-sm h-8 mt-1"
                onClick={() => toast.success('已是最新版本', 'VirtualGold Exchange v1.0.0')}
              >
                <BookOpen size={13} /> 检查更新
              </button>
            </div>
          </SettingCard>
        </div>
      </div>

      <Modal
        open={legal !== null}
        onClose={() => setLegal(null)}
        title={legal === 'terms' ? '用户服务协议' : '隐私政策'}
        subtitle="最后更新：2025 年 1 月 · 模拟文档"
        width={620}
        footer={<button className="btn btn-primary btn-sm h-9" onClick={() => setLegal(null)}>我已阅读</button>}
      >
        {legal === 'terms' ? (
          <div className="space-y-3 text-sm text-muted leading-relaxed">
            <p><b className="text-ink">一、服务说明</b><br />VirtualGold Exchange（以下简称“本平台”）是一个加密货币纸面交易模拟环境，提供虚拟账户、虚拟下单撮合、行情展示与风险管理演示功能。本平台不提供任何真实交易、法币兑换、资产托管或投资顾问服务。</p>
            <p><b className="text-ink">二、账户与资金</b><br />用户注册后获得的初始本金及后续模拟充值均为虚拟数字，不具有任何现实货币价值，不可提现、不可转让、不可兑换。用户应妥善保管账户密码、资金密码及 API 密钥，因个人保管不善造成的损失由用户自行承担。</p>
            <p><b className="text-ink">三、交易规则</b><br />平台采用限价与市价委托撮合，并按现货、杠杆、永续合约规则执行手续费、资金费与强制平仓。模拟撮合结果可能与真实市场存在差异，仅供学习参考。</p>
            <p><b className="text-ink">四、用户行为规范</b><br />用户不得利用本平台从事任何违法活动，不得对平台系统进行攻击、爬取或干扰。对于违规账户，平台有权冻结或注销其访问权限。</p>
            <p><b className="text-ink">五、免责声明</b><br />本平台按“现状”提供，不对行情数据的准确性、完整性或可用性作出保证。因系统维护、网络故障或第三方数据源异常导致的模拟数据偏差，平台不承担任何责任。</p>
          </div>
        ) : (
          <div className="space-y-3 text-sm text-muted leading-relaxed">
            <p><b className="text-ink">一、我们收集的信息</b><br />为提供模拟交易服务，我们会收集您注册时提供的邮箱、用户名、昵称，以及登录设备、浏览器类型、IP 地址与登录时间等安全审计信息。</p>
            <p><b className="text-ink">二、信息的使用</b><br />上述信息仅用于账户识别、登录安全验证、交易记录展示与平台功能改进。我们不会将您的个人信息用于任何营销目的或出售给第三方。</p>
            <p><b className="text-ink">三、信息存储与保护</b><br />您的密码与 API Secret 均经过不可逆哈希处理后存储；登录凭证采用短期访问令牌与刷新令牌机制。数据存储在平台自有的数据库中，并采取合理的访问控制措施。</p>
            <p><b className="text-ink">四、您的权利</b><br />您可以在「设置」中查看、修改个人资料与偏好，在「账户管理」中导出账户数据，或申请注销账户。注销后我们将停止为您提供服务，相关记录仅用于合规审计。</p>
            <p><b className="text-ink">五、Cookie 与本地存储</b><br />本平台使用浏览器本地存储保存登录令牌与界面偏好设置，以便在您再次访问时保持登录状态与个性化显示。</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
