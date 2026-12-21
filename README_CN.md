# VGExchange

**VGExchange** 是一个 OKX 风格的加密货币**模拟交易所**（Paper Trading）。它接入真实公开行情，但所有资金、订单、持仓与盈亏均为**虚拟记账**，不涉及任何真实资金或真实撮合。

VGExchange 是自由且开源的软件，基于 [MIT 许可证](LICENSE) 分发。

> 本 README 的目标是为新用户提供结构化的基本介绍。安装、配置、交易规则与 API 等详细信息，请参阅完整的[项目文档](https://github.com/Takahashi-Show/VGExchange)。

**语言：** [English](README.md) | 简体中文

---

## 特性

- **现货交易**：限价 / 市价委托，挂单冻结、成交扣费、撤单解冻，支持精度与最小下单量校验。
- **杠杆交易**：复用现货账户资产，支持借币做多/做空、逐仓保证金、强平价计算。
- **永续合约**：独立合约账户，支持逐仓/全仓、1–20x 杠杆、止盈止损、资金费结算与强平风控。
- **实时行情**：OKX 为主源，Binance 备用；异常时自动降级为缓存或模拟行情。
- **三类账户**：现货 / 合约 / 资金，账户间免费划转，支持模拟充值与一键重置。
- **管理后台**：用户管理、订单/流水查询、币种与交易对配置、系统参数热更新、CSV 导出。
- **专业图表**：蜡烛图 + 成交量 + MA/EMA，7 个周期，WebSocket 实时更新。
- **响应式界面**：移动端底部导航、手机单列 / 平板双列 / 桌面三列交易工作区、小屏底部抽屉弹窗、自适应行情表格与管理后台。

## 快速开始

前置要求：Docker 20+ 与 Docker Compose v2。

```bash
docker compose up -d --build
```

启动完成后访问：

| 入口 | 地址 |
|---|---|
| 主站 | http://localhost:8080 |
| 登录页 | http://localhost:8080/login |
| 管理后台 | http://localhost:8080/admin/login |
| API 文档 | http://localhost:8080/api/docs |
| 健康检查 | http://localhost:8080/api/v1/health |

默认账号：

| 角色 | 账号 | 密码 |
|---|---|---|
| 演示用户 | `demo` / `demo@virtualgold.io` | `Demo@123456` |
| 管理员 | `admin` / `admin@virtualgold.io` | `Admin@123456` |

首次启动需要等待 10–30 秒，待健康检查返回 `status: ok` 后再访问。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Next.js 14 · React 18 · TypeScript · TailwindCSS · Zustand |
| 后端 | FastAPI · SQLAlchemy 2 · PostgreSQL 16 · PyJWT |
| 部署 | Docker Compose · Nginx 单端口代理 |

## 文档

完整的安装、配置、核心业务规则（手续费、杠杆、强平、资金费）、API 概览与管理后台说明，请查阅[项目 README](https://github.com/Takahashi-Show/VGExchange) 或启动后访问 `/api/docs`。

## 许可证

[MIT](LICENSE)

## 免责声明

本项目仅用于**技术演示、教学与交易模拟练习**。行情数据来自第三方公开接口，可能存在延迟、偏差或中断；所有账户余额、订单、持仓与盈亏均为虚拟数据，不构成任何投资建议，也不涉及任何真实资金、真实撮合或数字资产交易服务。
