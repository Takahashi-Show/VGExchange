# 数据库初始化脚本目录

该目录挂载到 PostgreSQL 容器的 `/docker-entrypoint-initdb.d`，仅在**数据卷为空（首次初始化）**时执行其中的 `*.sql` / `*.sh`。

VirtualGold 的建表与种子数据由后端启动时自动完成（Alembic 迁移 + `app/seed.py`），因此这里默认为空。
如需预置额外的只读视图、扩展或测试数据，可在此添加 `01-xxx.sql`，然后执行 `docker compose down -v && docker compose up -d` 重新初始化。
