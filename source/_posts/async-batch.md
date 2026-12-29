---
title: 给 AI 批处理加并发限制后，为什么还有任务一直等？
date: 2026-04-22 18:30:00
updated: 2026-12-29 16:05:00
permalink: python/async-batch/
categories: Python
tags: [后端, 可观测性, AI编程]
description: 用 asyncio 验证限流、排队时间、超时和异常传播，保留每条输入的处理结果。
toc: true
---

*我在 [MinerU 手册](/2026/04/22/MinerU%20%E6%96%87%E6%A1%A3%E8%A7%A3%E6%9E%90%E5%BC%95%E6%93%8E%20%E5%AD%A6%E4%B9%A0%E6%89%8B%E5%86%8C/)的[早期版本](https://github.com/jia926778/jia926778.github.io/blob/eb43355a713810af122523994a0b1fd6a3f67c0a/source/_posts/MinerU%20文档解析引擎%20学习手册.md#L483)里用过 `asyncio.gather` 批量解析文件。这里按原手册日期归档，限流和超时实验在更新日完成。*

我有三条待处理资料，两条很快，一条耗时很长。只把并发数降到 2，能防止同时发出太多请求，却不能保证第三条能按时开始。排队也在消耗时间。

## 从一个不需要 API Key 的例子开始

下面的脚本使用 Python 3.12。保存为 `batch.py`，执行 `python3 batch.py`。用事件模拟一直在等的服务。输入只有四条，足以核对并发上限、超时、业务错误和数值 0。

```python
import asyncio
import logging

log = logging.getLogger("batch")

async def main():
    limit = asyncio.Semaphore(2)
    event = asyncio.Event()
    active = peak = 0

    async def one(item):
        nonlocal active, peak
        try:
            async with asyncio.timeout(1):
                async with limit:
                    active += 1
                    peak = max(active, peak)
                    try:
                        log.info("开始 %s", item)
                        if item == "slow":
                            await event.wait()
                        await asyncio.sleep(0)
                        if item == "bad":
                            raise ValueError("输入不符合约定")
                        return ("成功", int(item))
                    finally:
                        active -= 1
        except TimeoutError:
            return ("超时", None)
        except ValueError as exc:
            return ("输入错误", str(exc))

    items = ["slow", "0", "bad", "7"]
    async with asyncio.TaskGroup() as group:
        tasks = [group.create_task(one(x)) for x in items]

    results = [t.result() for t in tasks]
    print(results, peak, active)
    assert [r[0] for r in results] == ["超时", "成功", "输入错误", "成功"]
    assert results[1][1] == 0 and results[3][1] == 7
    assert peak == 2 and active == 0

if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(name)s %(message)s")
    asyncio.run(main())
```

正常运行时，第一条一直等到超时，另外一个位置依次交给后三条。最终结果按输入顺序收集，完成顺序可以不同。日志里的 `batch` 来自 `getLogger("batch")`，我把输出格式放在程序入口，避免每次调用函数都加一份处理器。

## 换两行，观察排队的人

把 `Semaphore(2)` 改成 `Semaphore(1)`。第一条先拿到唯一的位置，后面的任务很可能在队列里耗尽预算，原断言会失败。具体是哪一条在边界时刻得到调度不宜写死。

再把 `asyncio.timeout(1)` 移到 `async with limit` 里面。现在每个任务等拿到位置才开始计算这 1 秒。超时策略改变了，整个批次仍可能很慢。两种写法分别适合端到端预算和单次服务预算。

## 哪些错误可以继续

- 输入格式错误可以记到当前条目，保留原始编号，便于修正后单独再跑。
- 身份失效、输出目录不可写等共享故障，往往需要停止整个批次。没有被处理的异常会触发 `TaskGroup` 取消其他子任务并报告异常组。
- 超时说明客户端没有按时拿到结果。对于写操作，先查回执或幂等标识，再决定是否重试。
- 服务端返回的 0 可能是有效值。判断成功要看状态字段，避免把所有假值都计成失败。

这个例子一次性创建四个任务。十万条输入也一次性建任务会消耗大量内存。那时我会改用有界队列和固定数量的工作协程，让生产端也能等待。同步阻塞函数还会卡住事件循环，单加 `timeout` 不能打断它。

可查 [Python 任务组与超时](https://docs.python.org/3/library/asyncio-task.html)、[Semaphore](https://docs.python.org/3/library/asyncio-sync.html)和 [logging](https://docs.python.org/3/library/logging.html)。
