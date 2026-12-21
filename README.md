# VGExchange

**VGExchange** is an OKX-style **cryptocurrency paper trading exchange**. It consumes real public market data, while all funds, orders, positions, and PnL are **virtually accounted** — no real money and no real matching.

VGExchange is free and open-source software distributed under the [MIT License](LICENSE).

> This README aims to provide a structured basic introduction for new users. For installation, configuration, trading rules, and API details, please refer to the full [project documentation](https://github.com/Takahashi-Show/VGExchange).

**Languages:** English | [简体中文](README_CN.md)

---

## Features

- **Spot trading**: Limit/market orders, fund freezing on open orders, fee deduction on fill, unfreezing on cancel, with precision and minimum order validation.
- **Leverage trading**: Reuses spot account assets; supports borrowing to go long/short, isolated margin, and liquidation price calculation.
- **Perpetual futures**: Separate futures account; isolated/cross margin, 1–20x leverage, TP/SL, funding fee settlement, and liquidation risk control.
- **Real-time market data**: OKX as primary source, Binance as fallback; automatically degrades to cached or simulated data on failure.
- **Three account types**: Spot / Futures / Funding, with free transfers between accounts, simulated deposits, and one-click reset.
- **Admin dashboard**: User management, order/ledger queries, currency and trading pair configuration, hot-reloadable system parameters, CSV export.
- **Professional charts**: Candlestick + volume + MA/EMA, 7 intervals, real-time updates via WebSocket.
- **Responsive UI**: Bottom navigation on phones, single-column mobile / two-column tablet / three-column desktop trading workspace, bottom-sheet modals on small screens, adaptive market tables and admin dashboard.

## Quick Start

Requirements: Docker 20+ and Docker Compose v2.

```bash
docker compose up -d --build
```

Once started, access:

| Entry | URL |
|---|---|
| Main site | http://localhost:8080 |
| Login | http://localhost:8080/login |
| Admin dashboard | http://localhost:8080/admin/login |
| API docs | http://localhost:8080/api/docs |
| Health check | http://localhost:8080/api/v1/health |

Default accounts:

| Role | Username | Password |
|---|---|---|
| Demo user | `demo` / `demo@virtualgold.io` | `Demo@123456` |
| Admin | `admin` / `admin@virtualgold.io` | `Admin@123456` |

First startup takes 10–30 seconds; wait until the health check returns `status: ok` before accessing.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 · React 18 · TypeScript · TailwindCSS · Zustand |
| Backend | FastAPI · SQLAlchemy 2 · PostgreSQL 16 · PyJWT |
| Deployment | Docker Compose · Nginx single-port proxy |

## Documentation

For full installation, configuration, core business rules (fees, leverage, liquidation, funding fees), API overview, and admin dashboard details, please refer to the [project README](https://github.com/Takahashi-Show/VGExchange) or visit `/api/docs` after startup.

## License

[MIT](LICENSE)

## Disclaimer

This project is intended solely for **technical demonstration, teaching, and trading simulation practice**. Market data comes from third-party public APIs and may be delayed, inaccurate, or interrupted. All account balances, orders, positions, and PnL are virtual data, do not constitute investment advice, and do not involve any real funds, real matching, or digital asset trading services.
