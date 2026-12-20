# VirtualGold Exchange

> OKX 风格的加密货币**模拟交易所**（Paper Trading）。使用真实公开行情（OKX 主源、Binance 备用、缓存/合成降级），但所有资金、订单、持仓与盈亏均为**虚拟记账**，不涉及任何真实资金与真实撮合。

- 前端：Next.js 14（App Router）+ React 18 + TypeScript + TailwindCSS + Zustand + lightweight-charts
- 后端：FastAPI + SQLAlchemy 2 + Alembic + PyJWT + bcrypt + PostgreSQL 16
- 部署：Docker Compose + Nginx 单端口（`80` 统一代理前端、API 与 WebSocket）

---

## 目录

- [功能特性](#功能特性)
- [技术栈](#技术栈)
- [系统架构](#系统架构)
- [目录结构](#目录结构)
- [快速开始](#快速开始)
- [默认账号](#默认账号)
- [环境变量](#环境变量)
- [本地开发](#本地开发)
- [核心业务规则](#核心业务规则)
- [API 概览](#api-概览)
- [管理后台](#管理后台)
- [常见问题](#常见问题)
- [免责声明](#免责声明)

---

## 功能特性

### 交易

- **现货交易**：限价 / 市价委托，挂单冻结资金、成交扣费、撤单解冻，支持交易对精度与最小下单量/金额校验。
- **杠杆交易**：复用现货账户资产，支持借币做多/做空、逐仓保证金、强平价计算、还币与平仓。
- **永续合约**：独立合约账户，支持逐仓 / 全仓、1–20x 杠杆、只减仓、止盈止损（TP/SL）、追加保证金、资金费结算。
- **撮合引擎**：后台调度器每秒驱动限价单撮合、止盈止损检查与强平风控；市价单按盘口深度/最新价立即成交。
- **实时行情**：OKX 公开行情 2 秒轮询（WebSocket 每秒推送到前端），Binance 备用，异常时自动降级为缓存/模拟行情并提示。
- **专业图表**：lightweight-charts 蜡烛图 + 成交量 + MA5/10/20/30 + EMA5/10/20/30，7 个周期，WebSocket 实时更新最后 K 线，十字光标 OHLC 浮层、全屏模式。
- **盘口与深度**：买卖 6 档盘口、深度条、累计深度面积图、实时成交明细。

### 资产与账户

- 三类账户：**现货 / 合约 / 资金**，账户间免费划转。
- 资产总览：总资产估值、今日/累计/未实现/已实现盈亏、资产分布环图。
- 模拟充值（可在后台关闭）、**一键重置账户**（输入 `RESET` 确认，恢复初始本金，重置前快照归档到重置日志）。
- 资金流水：分页、类型筛选、关联单号与变动后余额。

### 用户中心

- 个人资料、登录密码、资金密码、谷歌验证（模拟）、防钓鱼码、提现地址白名单、登录设备与登录历史。
- 偏好设置：深色/浅色/跟随系统、K 线涨跌配色、界面密度、下单二次确认、默认杠杆、默认委托类型、通知偏好。
- API 管理：创建 / 编辑 / 启停 / 删除 API Key，Secret 仅展示一次。
- 账户管理：等级与费率展示、账户模式说明、导出账户数据（JSON）、重置账户、注销账户。

### 管理后台（`/admin`）

- 仪表盘：用户 / 成交额 / 订单 / 持仓统计，7 日成交额与新增用户图表，热门交易对，系统运行状态，手动执行风控检查与资金费结算。
- 用户管理：搜索、筛选、分页、查看资产/持仓/订单/成交/流水/重置记录，冻结/解冻、重置账户、配置专属费率与杠杆上限。
- 订单 / 成交 / 流水 / 强平 / 重置日志：多条件筛选、分页、CSV 导出、强制撤单。
- 币种与交易对：新建 / 编辑，精度、最小下单量、费率、杠杆上限、各市场开关，热生效。
- 系统配置：13 项核心参数在线编辑并热更新。
- 操作日志：管理员所有敏感操作留痕（含 IP 与参数）。

---

## 技术栈

| 层 | 技术 |
| --- | --- |
| 前端 | Next.js 14.2（App Router，`output: standalone`）、React 18、TypeScript 5、TailwindCSS 3、Zustand 4、lightweight-charts 4、lucide-react |
| 后端 | Python 3.11、FastAPI 0.115、Uvicorn、SQLAlchemy 2、Alembic、Pydantic v2、PyJWT、bcrypt、requests |
| 数据库 | PostgreSQL 16 |
| 网关 | Nginx 1.27（静态与 API 同源单端口、WebSocket 升级、gzip） |
| 部署 | Docker / Docker Compose |

---

## 系统架构

```text
                         ┌──────────────────────────────────────┐
                         │            Browser (单页应用)          │
                         │  Next.js 14 · Tailwind · Zustand      │
                         │  主站 /  ·  管理后台 /admin            │
                         └───────────────┬──────────────────────┘
                                         │ HTTP / WebSocket（同源 80 端口）
                         ┌───────────────▼──────────────────────┐
                         │          Nginx (单端口 80)             │
                         │  /        → frontend:3000             │
                         │  /api/    → backend:8000              │
                         │  /ws/     → backend:8000 (Upgrade)    │
                         └───────┬──────────────────┬───────────┘
                                 │                  │
                ┌────────────────▼──────┐  ┌────────▼─────────────────────┐
                │  Next.js standalone    │  │  FastAPI (uvicorn)           │
                │  SSR + 静态资源         │  │  /api/v1/*  REST             │
                │  /admin 管理后台        │  │  /ws/market WebSocket 推送    │
                └────────────────────────┘  │  ┌────────────────────────┐  │
                                            │  │ MarketService          │  │
                                            │  │ OKX → Binance → 缓存/模拟│  │
                                            │  ├────────────────────────┤  │
                                            │  │ TradingEngine          │  │
                                            │  │ 下单/撮合/风控/资金费   │  │
                                            │  ├────────────────────────┤  │
                                            │  │ Scheduler (1s tick)    │  │
                                            │  └────────────────────────┘  │
                                            └──────────────┬───────────────┘
                                                           │ SQLAlchemy / Decimal
                                            ┌──────────────▼───────────────┐
                                            │      PostgreSQL 16           │
                                            │ users / balances / orders /  │
                                            │ trades / positions / ledger  │
                                            │ pairs / currencies / config  │
                                            └──────────────────────────────┘
```

**关键设计**

- **单一数据源**：所有账户变动都经过 `trading.adjust_available` 等账务函数，同时写入 `ledger_entries` 资金流水，余额与流水严格对应。
- **金额精度**：数据库使用 `NUMERIC(38, 12)`，后端统一使用 `Decimal` 计算，避免浮点误差；仅接口序列化时转为 `float`。
- **并发安全**：下单/平仓/划转使用 PostgreSQL **advisory lock**（按用户 + 账户）串行化同一账户的资金变更，余额行使用 `SELECT ... FOR UPDATE`。
- **撮合与风控**：独立后台线程每秒执行 `matching_engine_tick` 与 `risk_check_all`（止盈止损、逐仓/全仓强平），每 15 秒检查资金费结算窗口。
- **配置热更新**：后台修改系统配置后立即写入 `settings` 全局对象并同步交易对费率，无需重启。
- **鉴权**：短期 Access Token（默认 120 分钟）+ 可旋转 Refresh Token（默认 7 天），前端在 401 时自动刷新并重放请求；管理员接口独立校验 `role=admin`。

---

## 目录结构

```text
.
├── backend/                     # FastAPI 后端
│   ├── app/
│   │   ├── main.py              # 应用入口、生命周期、CORS、安全头、异常处理
│   │   ├── config.py            # 环境变量配置
│   │   ├── database.py          # SQLAlchemy engine / session
│   │   ├── models.py            # ORM 模型（17 张表）
│   │   ├── schemas.py           # 请求体模型
│   │   ├── serializers.py       # 响应序列化
│   │   ├── security.py          # bcrypt、JWT、限流器
│   │   ├── deps.py              # 登录/管理员/限流依赖
│   │   ├── seed.py              # 币种、交易对、系统配置、默认账号初始化
│   │   ├── startup.py           # 迁移、建表、种子数据、运行时配置加载
│   │   ├── ws.py                # /ws/market 实时行情 WebSocket
│   │   ├── routers/
│   │   │   ├── auth.py          # 注册 / 登录 / 刷新 / 登出 / 当前用户
│   │   │   ├── market.py        # 行情、K 线、深度、成交、交易对、公共配置
│   │   │   ├── trade.py         # 下单、撤单、持仓、平仓、止盈止损、总览、流水
│   │   │   ├── account.py       # 划转、模拟充值、重置、自选
│   │   │   ├── settings.py      # 个人资料、安全、偏好、API Key、导出、注销
│   │   │   └── admin.py         # 管理后台全部接口与 CSV 导出
│   │   └── services/
│   │       ├── market.py        # 行情采集、缓存、降级、K 线/深度合成
│   │       ├── trading.py       # 交易引擎、账务、风控、资金费
│   │       └── scheduler.py     # 后台撮合与风控调度
│   ├── alembic/                 # 数据库迁移
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/                    # Next.js 前端
│   ├── app/
│   │   ├── page.tsx             # 重定向到 /trade/BTC-USDT
│   │   ├── login/ register/     # 登录、注册
│   │   ├── markets/             # 行情列表
│   │   ├── trade/[symbol]/      # 现货/杠杆/合约交易页
│   │   ├── futures/ leverage/   # 合约行情、杠杆市场与计算器
│   │   ├── assets/              # 资产总览、划转、充值、重置
│   │   ├── orders/              # 当前委托、历史委托、成交、持仓
│   │   ├── settings/            # 用户中心（7 个分组）
│   │   └── admin/               # 管理后台（独立布局与登录）
│   ├── components/              # UI、布局、交易、设置、后台组件
│   ├── lib/                     # 类型、格式化、API 封装、Zustand stores
│   ├── Dockerfile
│   └── package.json
├── nginx/default.conf           # 单端口反向代理配置
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 快速开始

### 前置要求

- Docker 20+ 与 Docker Compose v2
- 服务器可访问外网（拉取镜像与 OKX / Binance 公开行情接口）；离线时行情会自动降级为模拟数据

### 一键启动

```bash
# 可选：自定义端口与密钥
cp .env.example .env

# 构建并启动（首次构建约 1-3 分钟）
docker compose up -d --build

# 查看状态与日志
docker compose ps
docker compose logs -f backend
```

启动完成后访问：

| 入口 | 地址 |
| --- | --- |
| 主站 | <http://localhost:8080> |
| 登录页 | <http://localhost:8080/login> |
| 管理后台 | <http://localhost:8080/admin/login> |
| API 文档（Swagger） | <http://localhost:8080/api/docs> |
| 健康检查 | <http://localhost:8080/api/v1/health> |

> 默认对外端口为 `8080`，可在 `.env` 中修改 `APP_PORT`。

首次启动时后端会自动执行数据库迁移、写入 31 个币种 / 32 个交易对 / 13 项系统配置，并创建管理员与演示账号。

### 停止与清理

```bash
docker compose down            # 停止容器，保留数据库数据卷 vg_pgdata
docker compose down -v         # 同时删除数据库数据卷（彻底重置）
```

---

## 默认账号

| 角色 | 账号 | 密码 | 说明 |
| --- | --- | --- | --- |
| 演示用户 | `demo@virtualgold.io` / `demo` | `Demo@123456` | 初始 100,000 USDT（现货账户），已预置自选 |
| 管理员 | `admin@virtualgold.io` / `admin` | `Admin@123456` | 可登录主站与管理后台 `/admin/login` |

> 管理员账号可通过 `.env` 中的 `ADMIN_EMAIL`、`ADMIN_USERNAME`、`ADMIN_PASSWORD` 修改（仅首次初始化时生效）。演示账号可通过注册页自行创建，新用户同样获得 `INITIAL_CAPITAL` 虚拟本金。

---

## 环境变量

所有变量均有默认值，可在 `.env` 中覆盖：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `APP_PORT` | `8080` | Nginx 对外端口 |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `virtualgold` | 数据库账号与库名 |
| `DATABASE_URL` | 由上面三项拼接 | 后端数据库连接串（compose 自动注入） |
| `JWT_SECRET` | 开发默认值 | JWT 签名密钥，**生产部署请务必修改** |
| `ACCESS_TOKEN_MINUTES` | `120` | Access Token 有效期（分钟） |
| `REFRESH_TOKEN_DAYS` | `7` | Refresh Token 有效期（天） |
| `ADMIN_EMAIL` / `ADMIN_USERNAME` / `ADMIN_PASSWORD` | `admin@virtualgold.io` / `admin` / `Admin@123456` | 初始管理员 |
| `INITIAL_CAPITAL` | `100000` | 新用户与重置后的初始虚拟本金（USDT） |
| `TAKER_FEE` / `MAKER_FEE` | `0.001` / `0.0008` | 现货（含杠杆）吃单/挂单费率 |
| `FUTURES_TAKER_FEE` / `FUTURES_MAKER_FEE` | `0.0005` / `0.0002` | 永续合约吃单/挂单费率 |
| `MAINTENANCE_MARGIN_RATE` | `0.005` | 维持保证金率 |
| `MAX_LEVERAGE` / `MAX_LEVERAGE_SPOT` | `20` / `10` | 合约 / 杠杆最大倍数 |
| `MAX_ORDER_NOTIONAL` | `5000000` | 单笔最大名义价值（USDT） |
| `FUNDING_INTERVAL_HOURS` | `8` | 资金费结算周期（小时） |
| `ALLOW_VIRTUAL_DEPOSIT` | `true` | 是否允许模拟充值 |
| `MARKET_SOURCE` | `okx` | 主行情源：`okx` 或 `binance` |
| `MARKET_POLL_SECONDS` | `2` | 行情轮询间隔（秒） |
| `ENABLE_SCHEDULER` | `true` | 是否启用撮合与风控调度线程 |

> 部分参数（费率、杠杆、维持保证金率、初始本金、资金费周期、模拟充值开关、行情源、站点公告）也可在管理后台「系统配置」中在线修改并热更新。

---

## 本地开发

不使用 Docker 时，可分别启动数据库、后端与前端。

```bash
# 1) 启动 PostgreSQL（示例）
docker run -d --name vg-pg -p 5432:5432 \
  -e POSTGRES_USER=virtualgold -e POSTGRES_PASSWORD=virtualgold -e POSTGRES_DB=virtualgold \
  postgres:16-alpine

# 2) 启动后端
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
export DATABASE_URL=postgresql+psycopg2://virtualgold:virtualgold@127.0.0.1:5432/virtualgold
uvicorn app.main:app --reload --port 8000

# 3) 启动前端
cd frontend
npm ci --registry=https://registry.npmjs.org
npm run dev   # http://localhost:3000
```

本地开发时前端默认请求同源 `/api/v1` 与 `/ws/market`，可通过以下两种方式之一转发到后端：

- 使用 Nginx 反代（参考 `nginx/default.conf`，将 upstream 指向 `127.0.0.1:3000` / `127.0.0.1:8000`）；
- 或在 `next.config.mjs` 中临时添加 `rewrites`（`/api/:path*` → `http://127.0.0.1:8000/api/:path*`），WebSocket 需要另行代理。

构建与类型检查：

```bash
cd frontend
npx tsc --noEmit
npm run build
```

---

## 核心业务规则

### 账户与资金

- 三类账户独立记账：`spot`（现货）、`futures`（合约）、`funding`（资金）。杠杆交易复用 `spot` 账户资产；永续合约使用 `futures` 账户。
- 每次余额变化都会写入一条 `ledger_entries`，记录变动金额、变动后余额、类型、关联单号与备注。
- 挂单会冻结对应资产（买单冻结计价币，卖单冻结基础币；合约冻结保证金与手续费），成交或撤单时解冻/扣减。

### 手续费

- 现货与杠杆：按交易对 `maker_fee` / `taker_fee` 收取，手续费从成交所得或支付资产中扣除。
- 永续合约：按 `FUTURES_MAKER_FEE` / `FUTURES_TAKER_FEE` 收取。
- 管理员可为单个用户设置费率覆盖（`fee_override`），同时受系统与交易对杠杆上限约束。

### 杠杆与永续合约

- 杠杆与合约开仓会校验保证金是否充足，按杠杆计算仓位数量；同交易对同方向加仓合并，反向成交先平仓再开新仓。
- **逐仓**：每个仓位独立计算保证金与强平价，亏损以该仓位保证金为限。
- **全仓**：合约账户可用余额共同作为保证金，强平价计算会考虑账户可用余额。
- **强平**：当标记价格触及强平价或保证金率低于维持保证金率时，风控引擎强制平仓，并写入 `liquidation_logs`。
- **止盈止损**：支持仓位级 TP/SL，调度器每秒检查触发条件并按市价平仓。
- **资金费**：每 `FUNDING_INTERVAL_HOURS` 小时结算一次，费率取自行情源；费率为正时多头支付空头，为负时空头支付多头。

### 风控与限额

- 单笔下单数量需满足交易对 `min_qty`、`min_notional`，且名义价值不超过 `MAX_ORDER_NOTIONAL`。
- 登录/注册接口带滑动窗口限流；登录失败、冻结账户、注销账户均会被拒绝。
- 管理后台的冻结、重置、调费率、撤单、配置修改等操作均写入 `admin_logs`。

### 行情降级策略

1. 优先请求主行情源（默认 OKX `/api/v5/market/tickers`），每 2 秒轮询 32 个交易对。
2. 主源失败时切换 Binance 备用接口。
3. 备用源也失败时，使用最近一次成功快照或基于种子价格生成模拟波动，前端顶部显示「降级」状态提示。
4. K 线依次尝试 OKX candles → Binance klines → 数据库缓存 `kline_cache` → 合成 K 线。

---

## API 概览

所有接口前缀为 `/api/v1`，除注册/登录/公共行情外均需 `Authorization: Bearer <access_token>`。完整交互式文档见 `/api/docs`。

### 认证 `/auth`

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/auth/register` | 注册并返回令牌与用户信息 |
| POST | `/auth/login` | 邮箱/用户名 + 密码登录（记录登录历史） |
| POST | `/auth/refresh` | 旋转刷新令牌 |
| POST | `/auth/logout` | 注销当前刷新令牌 |
| GET | `/auth/me` | 当前用户信息 |

### 行情 `/market`（公开）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查（数据库、行情源状态） |
| GET | `/public/config` | 公共配置（费率、杠杆、初始本金、公告等） |
| GET | `/market/pairs` · `/market/currencies` | 交易对与币种列表 |
| GET | `/market/tickers` · `/market/tickers/{symbol}` | 全部/单个行情 |
| GET | `/market/sparklines` | 24h 迷你走势 |
| GET | `/market/klines?symbol=&interval=&limit=` | K 线（1m/5m/15m/1h/4h/1d） |
| GET | `/market/depth?symbol=&limit=` | 盘口深度 |
| GET | `/market/trades?symbol=&limit=` | 最近成交 |
| GET | `/market/futures` | 永续合约行情（含资金费率、倒计时） |

### 交易 `/trade`

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/trade/orders` | 下单（`market_type`: spot/leverage/futures） |
| GET | `/trade/orders` | 订单列表（支持状态/交易对/市场/分页筛选） |
| GET | `/trade/orders/{id}` | 订单详情 |
| POST | `/trade/orders/{id}/cancel` | 撤单 |
| POST | `/trade/orders/cancel-all` | 批量撤单 |
| GET | `/trade/trades` | 成交明细 |
| GET | `/trade/positions` | 持仓（`status=open/closed`） |
| POST | `/trade/positions/{id}/close` | 平仓 / 还币 |
| POST | `/trade/positions/{id}/margin` | 追加保证金 |
| POST | `/trade/positions/{id}/tpsl` | 设置止盈止损 |
| GET | `/trade/overview` | 资产总览（三类账户、盈亏、持仓） |
| GET | `/trade/ledger` | 资金流水 |

### 账户 `/account`

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/account/transfer` | 账户间划转 |
| POST | `/account/deposit` | 模拟充值 |
| POST | `/account/reset` | 一键重置（`confirm` 需为 `RESET`） |
| GET | `/account/reset-logs` | 我的重置记录 |
| GET/POST/DELETE | `/account/watchlist` | 自选列表 |

### 用户设置 `/settings`

个人资料、修改密码、资金密码、谷歌验证、防钓鱼码、偏好设置、登录设备、登录历史、提现地址白名单、API Key 管理、数据导出（JSON）、账户注销。

### 管理后台 `/admin`（需管理员）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/admin/stats` | 仪表盘统计（用户、成交、订单、持仓、7 日趋势、系统状态） |
| GET | `/admin/users` · `/admin/users/{id}` | 用户列表 / 详情 |
| POST | `/admin/users/{id}/freeze` | 冻结 / 解冻 |
| POST | `/admin/users/{id}/reset` | 重置用户账户 |
| PATCH | `/admin/users/{id}/limits` | 用户专属费率与杠杆上限 |
| GET | `/admin/orders` · `/admin/trades` · `/admin/ledger` | 订单 / 成交 / 流水查询 |
| POST | `/admin/orders/{id}/cancel` | 强制撤单 |
| GET | `/admin/liquidations` · `/admin/reset-logs` · `/admin/logs` | 强平 / 重置 / 操作日志 |
| GET | `/admin/export/{resource}` | CSV 导出（ledger/trades/orders/liquidations/resets/users） |
| GET/POST/PATCH | `/admin/pairs` · `/admin/currencies` | 交易对与币种管理 |
| GET/PUT | `/admin/config` | 系统配置读取 / 热更新 |
| POST | `/admin/funding/settle` · `/admin/risk/check` | 手动结算资金费 / 执行风控检查 |

### WebSocket

- `ws://<host>/ws/market`：每秒推送 `{ type: "tickers", data: [...], status: {...}, ts }`，前端用于实时行情、K 线最后一条更新与交易页数据刷新。

---

## 管理后台

1. 访问 `/admin/login`，使用管理员账号登录（演示：`admin` / `Admin@123456`）。
2. 管理后台与主站共用 `/api/v1` 接口，但拥有独立布局与路由守卫：非管理员账号登录会被拒绝并清理会话。
3. 常用操作：
   - **仪表盘**：查看运营数据，手动「执行风控检查」或「立即结算资金费」。
   - **用户管理**：点击「详情」查看用户资产、持仓、订单、成交、流水与重置记录；支持冻结/解冻、重置账户、设置专属费率与杠杆上限。
   - **币种与交易对**：新增币种后即可创建交易对（如 `DOGE-USDT`），修改后立即热生效并刷新前端交易对列表。
   - **系统配置**：调整手续费、杠杆上限、维持保证金率、初始本金、资金费周期、行情源与站点公告，保存即热更新。

---

## 常见问题

**Q：首次启动后访问页面提示服务不可用？**
A：后端启动时需要等待数据库健康检查并执行迁移与种子数据，通常 10–30 秒。可用 `docker compose logs -f backend` 查看进度，待 `/api/v1/health` 返回 `status: ok` 后再访问。

**Q：行情显示「降级」或价格不动？**
A：服务器无法访问 OKX / Binance 公开接口时会自动降级为模拟行情（仍可正常交易与撮合）。检查服务器外网与 DNS，或稍候等待自动恢复。

**Q：合约下单提示余额不足？**
A：合约交易使用独立的合约账户，请先在「资产」页面将 USDT 从现货账户划转至合约账户。

**Q：端口 8080 被占用？**
A：修改 `.env` 中的 `APP_PORT`，然后执行 `docker compose up -d` 重建 Nginx 容器。

**Q：如何彻底清空数据重新开始？**
A：执行 `docker compose down -v` 删除数据卷后重新 `docker compose up -d`；仅需重置某个账户时，可在主站「设置 → 账户管理」或管理后台「用户管理」中重置该账户。

**Q：为什么修改了 `.env` 里的费率没有生效？**
A：系统配置表中已保存的值会覆盖环境变量。请到管理后台「系统配置」中修改，或清空数据卷重新初始化。

---

## 免责声明

本项目仅用于**技术演示、教学与交易模拟练习**。平台展示的行情数据来自第三方公开接口，可能存在延迟、偏差或中断；所有账户余额、订单、持仓与盈亏均为虚拟数据，不构成任何投资建议，也不涉及任何真实资金、真实撮合或数字资产交易服务。
