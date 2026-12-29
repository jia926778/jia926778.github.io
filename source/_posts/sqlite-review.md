---
title: 用 DBeaver 看 SQLite 前，先确认打开的是哪一份数据库
date: 2026-03-21 18:30:00
updated: 2026-12-29 16:07:00
permalink: tools/sqlite-review/
categories: 工程实践
tags: [数据库, 后端, RAG]
description: 用 Python 演示错误路径为何产生空库，创建一致性快照，再用 SQL 核对表、行数与零值。
toc: true
---

*[MySQL 手册](/2026/03/21/MySQL%208.0%E5%AE%8C%E6%95%B4%E5%AD%A6%E4%B9%A0%E6%95%99%E7%A8%8B/)的客户端清单里提到过 DBeaver。这里沿用那份文档的日期，打开 SQLite 文件前的检查和备份步骤在更新日复验。*

打开一个叫 `chroma.sqlite3` 的文件，左侧一张表都没有。是数据被删了，还是打开了另一个同名文件？我会先把检验办法放到只有两条记录的 SQLite 样本上试一遍。

## 先复现空库，再阻止它悄悄出现

在空目录保存为 `sample.py`。只用 Python 3.12 标准库。

```python
import sqlite3
from contextlib import closing
from pathlib import Path
from tempfile import mkdtemp

root = Path(mkdtemp()).resolve()
print(root)
source = root / "catalog.sqlite3"
with closing(sqlite3.connect(source)) as db:
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE item(id INTEGER PRIMARY KEY, qty INTEGER)")
    db.executemany("INSERT INTO item VALUES(?, ?)", [(1, 7), (3, 0)])
    db.commit()
    with closing(sqlite3.connect(root / "snapshot.sqlite3")) as target:
        db.backup(target)

wrong = root / "catalogs.sqlite3"
try:
    with closing(sqlite3.connect(wrong.as_uri() + "?mode=ro", uri=True)):
        pass
except sqlite3.OperationalError:
    assert not wrong.exists()
    print("只读连接拒绝了不存在的路径")

with closing(sqlite3.connect(wrong)) as db:
    print("默认连接的表数", db.execute(
        "SELECT count(*) FROM sqlite_schema WHERE type='table'"
    ).fetchone())

snap = root / "snapshot.sqlite3"
with closing(sqlite3.connect(snap.as_uri() + "?mode=ro", uri=True)) as db:
    print(db.execute("PRAGMA database_list").fetchall())
    print(db.execute("SELECT count(*), sum(qty), max(id) FROM item").fetchone())
    try:
        db.execute("DELETE FROM item")
    except sqlite3.OperationalError as exc:
        print(exc)
    else:
        raise AssertionError("连接意外允许写入")
```

运行 `python3 sample.py`。样例只在新建的临时目录内操作。错误文件名多了一个 s。只读连接拒绝它，默认连接却会创建新库，表数为 0。最后的删除用于验证**样例快照**的只读连接，不要拿真实数据库试写。

## 在 DBeaver 里核对同一份快照

通过 [DBeaver Community](https://dbeaver.io/download/) 安装客户端，打开新建数据库连接向导，选择 SQLite，找到脚本输出目录下的 `snapshot.sqlite3`。第一次使用可能需要下载 JDBC 驱动，核对来源后再继续。

在 SQL 编辑器确认当前连接，依次执行下面两条查询。

```sql
PRAGMA database_list;
SELECT count(*) AS rows_seen, sum(qty) AS qty_sum, max(id) AS last_id
FROM item;
```

应先在 `main` 行看见预期的完整路径，再核对结果 `2, 7, 3`。最大编号是 3，实际只有两行。第二行数量是 0，不能因为数值为假就过滤掉它。

Python 连接里的 `mode=ro` 不会自动传给另一个客户端。DBeaver 的连接权限要单独检查。我的实测覆盖 SQLite 读写、备份、只读拒写和 SQL 结果，DBeaver 操作依据[驱动文档](https://dbeaver.com/docs/dbeaver/Database-driver-SQLite/)和[驱动定义](https://github.com/dbeaver/dbeaver/blob/devel/plugins/org.jkiss.dbeaver.ext.sqlite/plugin.xml)整理，未操作个人数据库。

## 回到向量库时，还要核对什么

运行中的 SQLite 如果采用 WAL，近期提交可能仍在旁边的日志文件里。单独复制主文件可能丢失这些提交。上例使用 `backup`，只处理一份 SQLite 数据库。

实际向量存储还可能有其他索引文件，不能用一份 SQLite 快照推断整个集合可恢复。先从应用配置确认持久化根目录和集合，再按对应版本的备份方式处理。最后用应用自己的读接口查一条已知记录，并验证一次检索，不直接改应用维护的表。

相关资料有 [Python sqlite3](https://docs.python.org/3/library/sqlite3.html)、[SQLite URI 打开模式](https://www.sqlite.org/uri.html)和 [WAL 机制](https://www.sqlite.org/wal.html)。
