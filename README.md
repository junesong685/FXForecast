# FXForecast · 主流汇率多因子概率预测系统

基于 **Apple Liquid Glass UI** 设计语言的 6~12 个月主流汇率（美元、欧元、英镑、日元兑人民币）多因子宏观量化概率预测系统。

- **在线访问地址**：https://fxforecast-lab.netlify.app
- **策略设计日期**：2026年12月14日
- **策略设计模型**：Gemini 4 Neon（Google Antigravity）
- **定时自动更新**：GitHub Actions 每日北京时间 `09:05` 与 `21:35` 自动同步最新数据并重算预测

## 核心架构 (v2.0 鲁棒融合引擎)
1. **宏观利差与政策预期 (45%)**：自动直连 13+ 项一级官方/权威数据（东方财富中美国债 2Y/LPR/PMI/CPI、欧洲央行官方 SDMX API、日本财务省官方 2Y JGB CSV、英国央行官方 API）+ 由 2Y 国债收益率自动推导 6M 市场隐含利率预期。
2. **鲁棒双核回归 (25%)**：`RidgeCV` + `HuberRegressor`（抗极端行情异常值）+ 时间衰减权重 + 经验收缩。
3. **长期均衡估值回归 (20%)**：Ornstein-Uhlenbeck (OU) 半衰期模型，锚定 5 年均衡中枢。
4. **波动率状态与中期动量 (10%)**：EWMA 波动率 + Student-t (`df=8`) 肥尾分布置信扇形带 + 新浪 VIX 恐慌指数与 DXY 美元指数监测。
5. **全周期样本外回测与自适应权重**：支持 3M / 6M / 9M / 12M 严格 Walk-Forward 滚动回测，并按样本外表现受控微调权重。

## 本地运行
```bash
pip install -r requirements.txt
python3 server.py
# 访问 http://127.0.0.1:8789
```
