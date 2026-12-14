#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
GitHub Actions 定时自动更新脚本
- 拉取新浪财经最新外汇日K线 + 美元指数 DXY + VIX 恐慌指数
- 拉取 13 项一级官方与权威宏观数据（欧央行 SDMX / 日本财务省 JGB / 英国央行 / 东方财富）
- 运行 v2.0 四维鲁棒融合引擎与全周期样本外滚动回测，自适应微调权重
- 同步写入 data/ 与 public/data/forecast_snapshot.json 供 Netlify 静态站点实时展示
"""

import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

import forecast_engine as fe


def main():
    snap = fe.run_full_forecast(
        force_refresh=True,
        sync_macro=True,
        trigger="github_actions_scheduled",
    )
    print(f"[OK] FXForecast scheduled sync completed at {snap['generatedAt']}")
    print(f"     Live macro fields: {snap['macro'].get('liveFieldsCount', 0)}")
    print(f"     DXY={snap['dxy']['value']} ({snap['dxy']['date']}) | VIX={snap['vix']['value']} ({snap['vix']['level']})")
    for pid, p in snap["pairs"].items():
        h6 = p["horizons"]["6"]
        h12 = p["horizons"]["12"]
        print(
            f"     {p['code']:11s} spot={p['spot']} | "
            f"6M={h6['expectedPrice']} ({h6['expectedChangePct']:+.2f}%) | "
            f"12M={h12['expectedPrice']} ({h12['expectedChangePct']:+.2f}%)"
        )


if __name__ == "__main__":
    main()
