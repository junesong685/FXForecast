/* =========================================================
   FXForecast · Frontend Interactive Controller
   Apple Liquid Glass Motion, Fan Chart & Scenario Lab
   ========================================================= */

const state = {
  snapshot: null,
  selectedPair: "usdcny",
  selectedHorizon: "6",
  currentPage: "dashboard",
  hubEconFilter: "ALL",
  hubCatFilter: "ALL",
  staticMode: false,
};

const PAIR_ORDER = ["usdcny", "eurcny", "gbpcny", "jpycny"];
const ECON_ORDER = ["US", "EU", "UK", "JP", "CN"];
const ECON_FLAGS = { US: "🇺🇸", EU: "🇪🇺", UK: "🇬🇧", JP: "🇯🇵", CN: "🇨🇳" };

// ========== Helpers ==========
function fmtNum(n, dec = 4) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "--";
  return Number(n).toFixed(dec);
}

function fmtPct(n, showSign = true) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "--";
  const v = Number(n);
  const sign = showSign && v > 0 ? "+" : "";
  return `${sign}${v.toFixed(2)}%`;
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById("glassToast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

// ========== Traveling Lens Helper ==========
function updateLens(containerId, lensId) {
  const container = document.getElementById(containerId);
  const lens = document.getElementById(lensId);
  if (!container || !lens) return;
  const activeTab = container.querySelector(".glass-tab.active");
  if (!activeTab) return;
  const cRect = container.getBoundingClientRect();
  const tRect = activeTab.getBoundingClientRect();
  lens.style.width = `${tRect.width}px`;
  lens.style.transform = `translateX(${tRect.left - cRect.left - 4}px)`;
}

// ========== Page Switching ==========
function switchPage(page) {
  state.currentPage = page;
  document.querySelectorAll("#mainNavTabs .glass-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === page);
  });
  updateLens("mainNavTabs", "mainNavLens");

  document.getElementById("page-dashboard").classList.toggle("active", page === "dashboard");
  document.getElementById("page-datahub").classList.toggle("active", page === "datahub");
  document.getElementById("page-methodology").classList.toggle("active", page === "methodology");

  if (state.snapshot) {
    renderHeroStage();
  }
  if (page === "dashboard") {
    requestAnimationFrame(() => {
      updateLens("horizonTabs", "horizonLens");
      if (state.snapshot) renderFanChart();
    });
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ========== Theme Toggle ==========
function initTheme() {
  const saved = localStorage.getItem("fxforecast-theme") || "light";
  document.documentElement.setAttribute("data-theme", saved);
  document.getElementById("themeIcon").textContent = saved === "dark" ? "☀" : "☾";

  document.getElementById("btnToggleTheme").addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("fxforecast-theme", next);
    document.getElementById("themeIcon").textContent = next === "dark" ? "☀" : "☾";
    if (state.snapshot) renderFanChart();
  });
}

// ========== Render Overview 4-Currency Cards ==========
function renderPairCards() {
  const grid = document.getElementById("pairCardsGrid");
  const pairs = state.snapshot.pairs;
  const h = state.selectedHorizon;

  grid.innerHTML = PAIR_ORDER.map((pid) => {
    const p = pairs[pid];
    if (!p) return "";
    const fh = p.horizons[h];
    const isSel = pid === state.selectedPair;
    const badgeCls =
      fh.stanceCode === "bullish"
        ? "badge-bull"
        : fh.stanceCode === "bearish"
        ? "badge-bear"
        : "badge-neutral";
    const chgColor =
      fh.expectedChangePct > 0.2
        ? "var(--bull)"
        : fh.expectedChangePct < -0.2
        ? "var(--bear)"
        : "var(--text-secondary)";

    return `
      <div class="glass-card glass-card-interactive pair-card ${isSel ? "is-selected" : ""}" data-pair="${pid}">
        <div class="pair-card-head">
          <div class="pair-id">
            <span class="pair-flag">${p.flag}</span>
            <div>
              <div class="pair-code">${p.code}</div>
              <div class="pair-name">${p.name}</div>
            </div>
          </div>
          <span class="glass-badge ${badgeCls}">${fh.stance}</span>
        </div>

        <div class="pair-spot-row tabular">
          <div class="pair-spot">${fmtNum(p.spot, p.decimals)}</div>
          <div style="font-size:12px;color:${p.dayChangePct >= 0 ? "var(--bull)" : "var(--bear)"};font-weight:600;">
            日 ${fmtPct(p.dayChangePct)}
          </div>
        </div>

        <div class="pair-forecast-line tabular">
          <span>${h}个月预测中枢</span>
          <strong style="color:${chgColor};">${fmtNum(fh.expectedPrice, p.decimals)} (${fmtPct(fh.expectedChangePct)})</strong>
        </div>

        <div class="prob-bar-mini" title="看升概率 ${fh.probUpPct}% / 看贬概率 ${fh.probDownPct}%">
          <div class="prob-bar-up" style="width:${fh.probUpPct}%;"></div>
          <div class="prob-bar-down" style="width:${fh.probDownPct}%;"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-tertiary);margin-top:5px;" class="tabular">
          <span>升概率 ${fh.probUpPct}%</span>
          <span>${p.regime}</span>
          <span>贬概率 ${fh.probDownPct}%</span>
        </div>
      </div>
    `;
  }).join("");

  grid.querySelectorAll(".pair-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedPair = card.dataset.pair;
      renderAll();
    });
  });
}

// ========== Render Detail KPI Strip & Attribution ==========
function renderDetailPanel() {
  const p = state.snapshot.pairs[state.selectedPair];
  const h = state.selectedHorizon;
  const fh = p.horizons[h];

  document.getElementById("detailTitle").textContent = `${p.flag} ${p.name} (${p.code})`;
  document.getElementById("detailSubtitle").textContent =
    `${p.unitLabel} · 新浪最新收盘 ${p.lastDate}（共 ${p.barsCount} 根日K）· 历史18个月与未来12个月概率扇形`;

  const chgColor =
    fh.expectedChangePct > 0.2
      ? "var(--bull)"
      : fh.expectedChangePct < -0.2
      ? "var(--bear)"
      : "var(--accent)";

  const majorHint = fh.impliedMajor
    ? ` · 直盘 ${fh.impliedMajor.code} ${fh.impliedMajor.price}`
    : "";
  const vxMult = (state.snapshot.vixStress && state.snapshot.vixStress.volMult) || 1.0;

  document.getElementById("detailKpiStrip").innerHTML = `
    <div class="kpi-box tabular">
      <div class="kpi-label">新浪最新汇率</div>
      <div class="kpi-val">${fmtNum(p.spot, p.decimals)}</div>
      <div class="kpi-sub">PPP锚 ${fmtNum(p.equilibriumPrice, p.decimals)} (${fmtPct(p.valuationDeviationPct)})</div>
    </div>
    <div class="kpi-box tabular">
      <div class="kpi-label">${h}个月预测中枢 (P50)</div>
      <div class="kpi-val" style="color:${chgColor};">${fmtNum(fh.expectedPrice, p.decimals)}</div>
      <div class="kpi-sub">${fmtPct(fh.expectedChangePct)}${majorHint}</div>
    </div>
    <div class="kpi-box tabular">
      <div class="kpi-label">50% 核心概率区间</div>
      <div class="kpi-val" style="font-size:15px;">${fmtNum(fh.band50[0], p.decimals)} ~ ${fmtNum(fh.band50[1], p.decimals)}</div>
      <div class="kpi-sub">P25 至 P75 高概率带</div>
    </div>
    <div class="kpi-box tabular">
      <div class="kpi-label">80% 广义风险区间</div>
      <div class="kpi-val" style="font-size:15px;">${fmtNum(fh.band80[0], p.decimals)} ~ ${fmtNum(fh.band80[1], p.decimals)}</div>
      <div class="kpi-sub">波动 ${p.ewmaVolPct}% (VIX×${vxMult})</div>
    </div>
  `;

  // Stance badge
  const stanceBadge = document.getElementById("stanceBadge");
  stanceBadge.textContent = `${h}M · ${fh.stance}`;
  stanceBadge.className = `glass-badge ${
    fh.stanceCode === "bullish"
      ? "badge-bull"
      : fh.stanceCode === "bearish"
      ? "badge-bear"
      : "badge-neutral"
  }`;

  document.getElementById("attrSubtitle").textContent =
    `${h}个月预测二元方向：看升 ${fh.probUpPct}% vs 看贬 ${fh.probDownPct}%`;

  // 3-Regime Probability Bar
  const r = fh.probRegimes;
  document.getElementById("regimeProbBar").innerHTML = `
    <div style="width:${r.up}%;background:linear-gradient(90deg,#10b981,#34d399);" title="显著升值 ${r.up}%"></div>
    <div style="width:${r.sideways}%;background:linear-gradient(90deg,#60a5fa,#818cf8);" title="区间震荡 ${r.sideways}%"></div>
    <div style="width:${r.down}%;background:linear-gradient(90deg,#f87171,#ef4444);" title="显著贬值 ${r.down}%"></div>
  `;
  document.getElementById("regimeProbLabels").innerHTML = `
    <span style="color:var(--bull);font-weight:600;">显著升值 ${r.up}%</span>
    <span style="color:var(--accent);font-weight:600;">区间震荡 ${r.sideways}%</span>
    <span style="color:var(--bear);font-weight:600;">显著贬值 ${r.down}%</span>
  `;

  // 4-Factor Attribution Cards
  const maxAbs = Math.max(2.0, ...fh.attribution.map((a) => Math.abs(a.weightedPct)));
  document.getElementById("attributionList").innerHTML = fh.attribution
    .map((a) => {
      const pctWidth = Math.min(50, (Math.abs(a.weightedPct) / maxAbs) * 50);
      const isPos = a.weightedPct >= 0;
      const leftPos = isPos ? 50 : 50 - pctWidth;
      const barColor = isPos
        ? "linear-gradient(90deg,#10b981,#34d399)"
        : "linear-gradient(90deg,#ef4444,#f87171)";
      const detailChips = Object.entries(a.detail || {})
        .map(([k, v]) => {
          const valStr = typeof v === "number" && k.includes("差") ? fmtPct(v) : v;
          return `<span>${k}: <strong>${valStr}</strong></span>`;
        })
        .join("");

      return `
        <div class="attr-item">
          <div class="attr-top">
            <span>${a.name} <span style="font-size:11.5px;font-weight:500;color:var(--text-tertiary);">(权重 ${a.weightPct}%)</span></span>
            <span class="tabular" style="color:${isPos ? "var(--bull)" : "var(--bear)"};">
              加权贡献 ${fmtPct(a.weightedPct)}
            </span>
          </div>
          <div class="attr-bar-track">
            <div class="attr-bar-center"></div>
            <div class="attr-bar-fill" style="left:${leftPos}%;width:${Math.max(1.5, pctWidth)}%;background:${barColor};"></div>
          </div>
          <div class="attr-details tabular">${detailChips}</div>
        </div>
      `;
    })
    .join("");

  document.getElementById("driverSummaryBox").innerHTML =
    `<strong>${p.shortName}核心驱动逻辑：</strong>${p.driverSummary} <a href="${p.sinaPage}" target="_blank" rel="noopener" style="color:var(--accent);text-decoration:none;font-weight:600;margin-left:6px;">查看新浪行情页 ↗</a>` +
    (p.weightAdjustmentReason
      ? `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--glass-border-subtle);color:var(--accent);"><strong>自适应权重策略：</strong>${p.weightAdjustmentReason}</div>`
      : "");

  // Backtest Panel (synced with currently selected horizon: 3M / 6M / 9M / 12M)
  const bt = (p.backtests && p.backtests[h]) || p.backtest6m;
  const btSub = document.getElementById("btSubtitle");
  if (btSub) {
    btSub.textContent = `严格防未来函数（Walk-Forward ${h}个月周期）· 对比随机游走基准`;
  }
  document.getElementById("btSamplesBadge").textContent = `${bt.evalPoints} 个月度滚动样本`;
  const improvColor = bt.rmseImprovementPct >= 0 ? "var(--bull)" : "var(--warn)";
  document.getElementById("backtestGrid").innerHTML = `
    <div class="bt-card tabular">
      <div class="kpi-label">${h}个月样本外方向胜率</div>
      <div class="bt-val" style="color:${bt.directionalAccuracyPct >= 55 ? "var(--bull)" : "var(--accent)"};">${bt.directionalAccuracyPct}%</div>
      <div class="kpi-sub">随机抛硬币基准 = 50.0%</div>
    </div>
    <div class="bt-card tabular">
      <div class="kpi-label">80% 置信区间实测命中率</div>
      <div class="bt-val" style="color:var(--accent);">${bt.band80CoveragePct}%</div>
      <div class="kpi-sub">理论理想校准值 = 80.0%</div>
    </div>
    <div class="bt-card tabular">
      <div class="kpi-label">模型 ${h}M 误差 (RMSE)</div>
      <div class="bt-val">${bt.modelRmsePct}%</div>
      <div class="kpi-sub">随机游走基准 = ${bt.randomWalkRmsePct}%</div>
    </div>
    <div class="bt-card tabular">
      <div class="kpi-label">相对随机游走误差改善</div>
      <div class="bt-val" style="color:${improvColor};">${bt.rmseImprovementPct > 0 ? "+" : ""}${bt.rmseImprovementPct}%</div>
      <div class="kpi-sub">正值代表跑赢随机游走</div>
    </div>
  `;
}

// ========== Interactive SVG Fan Chart ==========
function renderFanChart() {
  const svg = document.getElementById("fanChartSvg");
  const wrap = document.getElementById("fanChartWrap");
  const tooltip = document.getElementById("chartTooltip");
  const p = state.snapshot.pairs[state.selectedPair];
  const dec = p.decimals;
  const selH = Number(state.selectedHorizon);

  const hist = p.historyMonthly;
  const fan = p.forecastFan;
  const allPoints = [
    ...hist.map((x, idx) => ({ type: "hist", idx, label: x.label, price: x.price })),
    ...fan.map((x, idx) => ({ type: "fan", idx: hist.length + idx, ...x })),
  ];

  const W = Math.max(560, wrap.clientWidth || 720);
  const H = 310;
  const pad = { top: 20, right: 20, bottom: 32, left: 56 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const vals = [p.equilibriumPrice];
  hist.forEach((x) => vals.push(x.price));
  fan.forEach((x) => vals.push(x.p10, x.p90));
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = Math.max(rawMax - rawMin, rawMax * 0.02);
  const yMin = rawMin - span * 0.12;
  const yMax = rawMax + span * 0.12;

  const xScale = (i) => pad.left + (i / Math.max(1, allPoints.length - 1)) * plotW;
  const yScale = (v) => pad.top + (1 - (v - yMin) / (yMax - yMin)) * plotH;

  const isDark = document.documentElement.getAttribute("data-theme") === "dark";
  const gridColor = isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
  const textColor = isDark ? "rgba(248,250,252,0.58)" : "rgba(15,23,42,0.56)";

  // Grid & Y labels
  let gridSvg = "";
  const yTicks = 5;
  for (let i = 0; i <= yTicks; i++) {
    const v = yMin + ((yMax - yMin) * i) / yTicks;
    const y = yScale(v);
    gridSvg += `<line x1="${pad.left}" y1="${y}" x2="${W - pad.right}" y2="${y}" stroke="${gridColor}" stroke-width="1"/>`;
    gridSvg += `<text x="${pad.left - 8}" y="${y + 4}" text-anchor="end" fill="${textColor}" font-size="11" font-family="var(--font-mono)">${v.toFixed(dec)}</text>`;
  }

  // X ticks (adaptive spacing on narrow mobile screens to avoid overlap)
  const tickStep = W < 500 ? 7 : 5;
  let xTickSvg = "";
  allPoints.forEach((pt, i) => {
    const isEdge = i === 0 || i === allPoints.length - 1;
    const isMid = i === hist.length - 1;
    const nearEdge = i > allPoints.length - 4 || (Math.abs(i - (hist.length - 1)) <= 2 && !isMid);
    if (isEdge || isMid || (i % tickStep === 0 && !nearEdge)) {
      const x = xScale(i);
      xTickSvg += `<text x="${x}" y="${H - 8}" text-anchor="middle" fill="${textColor}" font-size="10.5" font-family="var(--font-mono)">${pt.label}</text>`;
    }
  });

  // Equilibrium line (PPP-Adjusted)
  const eqY = yScale(p.equilibriumPrice);
  const eqLineSvg = `
    <line x1="${pad.left}" y1="${eqY}" x2="${W - pad.right}" y2="${eqY}" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="3,4" opacity="0.85"/>
    <text x="${W - pad.right - 4}" y="${eqY - 5}" text-anchor="end" fill="#f59e0b" font-size="10.5" font-weight="600">PPP均衡锚 ${p.equilibriumPrice.toFixed(dec)}</text>
  `;

  // Split line (Today)
  const splitX = xScale(hist.length - 1);
  const splitSvg = `
    <line x1="${splitX}" y1="${pad.top}" x2="${splitX}" y2="${H - pad.bottom}" stroke="${isDark ? "rgba(255,255,255,0.22)" : "rgba(15,23,42,0.18)"}" stroke-width="1.2" stroke-dasharray="4,4"/>
    <text x="${splitX}" y="${pad.top - 5}" text-anchor="middle" fill="${textColor}" font-size="10.5" font-weight="600">当前基准</text>
  `;

  // Fan Polygons (anchored at last history point)
  const lastHist = hist[hist.length - 1];
  const fanAnchors = [
    { idx: hist.length - 1, p10: lastHist.price, p25: lastHist.price, p50: lastHist.price, p75: lastHist.price, p90: lastHist.price },
    ...fan.map((f, k) => ({ idx: hist.length + k, ...f })),
  ];

  const band80Top = fanAnchors.map((a) => `${xScale(a.idx)},${yScale(a.p90)}`).join(" ");
  const band80Bot = [...fanAnchors].reverse().map((a) => `${xScale(a.idx)},${yScale(a.p10)}`).join(" ");
  const band50Top = fanAnchors.map((a) => `${xScale(a.idx)},${yScale(a.p75)}`).join(" ");
  const band50Bot = [...fanAnchors].reverse().map((a) => `${xScale(a.idx)},${yScale(a.p25)}`).join(" ");

  const histPath = hist
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xScale(i).toFixed(1)},${yScale(pt.price).toFixed(1)}`)
    .join(" ");
  const p50Path = fanAnchors
    .map((pt, i) => `${i === 0 ? "M" : "L"}${xScale(pt.idx).toFixed(1)},${yScale(pt.p50).toFixed(1)}`)
    .join(" ");

  // Selected Horizon Highlight Marker
  const selTarget = fan.find((f) => f.monthOffset === selH);
  const selIdx = hist.length + selH - 1;
  const selMarkerSvg = selTarget
    ? `
      <circle cx="${xScale(selIdx)}" cy="${yScale(selTarget.p50)}" r="6" fill="#6366f1" stroke="#ffffff" stroke-width="2.2"/>
      <text x="${xScale(selIdx)}" y="${yScale(selTarget.p50) - 11}" text-anchor="middle" fill="#6366f1" font-size="11.5" font-weight="700" font-family="var(--font-mono)">${selH}M: ${selTarget.p50.toFixed(dec)}</text>
    `
    : "";

  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.innerHTML = `
    <defs>
      <linearGradient id="fan80Grad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#6366f1" stop-opacity="0.14"/>
      </linearGradient>
      <linearGradient id="fan50Grad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#6366f1" stop-opacity="0.26"/>
      </linearGradient>
    </defs>
    ${gridSvg}
    ${xTickSvg}
    ${eqLineSvg}
    ${splitSvg}
    <polygon points="${band80Top} ${band80Bot}" fill="url(#fan80Grad)"/>
    <polygon points="${band50Top} ${band50Bot}" fill="url(#fan50Grad)"/>
    <path d="${histPath}" fill="none" stroke="#007aff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${p50Path}" fill="none" stroke="#6366f1" stroke-width="2.6" stroke-dasharray="6,4" stroke-linecap="round"/>
    ${selMarkerSvg}
    <line id="hoverGuide" x1="0" y1="${pad.top}" x2="0" y2="${H - pad.bottom}" stroke="var(--accent)" stroke-width="1" opacity="0"/>
    <circle id="hoverDot" cx="0" cy="0" r="4.5" fill="var(--accent)" stroke="#fff" stroke-width="2" opacity="0"/>
  `;

  // Hover interactivity
  svg.onmousemove = (evt) => {
    const rect = svg.getBoundingClientRect();
    const mx = ((evt.clientX - rect.left) / rect.width) * W;
    const rawIdx = Math.round(((mx - pad.left) / plotW) * (allPoints.length - 1));
    const idx = Math.max(0, Math.min(allPoints.length - 1, rawIdx));
    const pt = allPoints[idx];
    const cx = xScale(idx);
    const cy = yScale(pt.type === "hist" ? pt.price : pt.p50);

    const guide = svg.querySelector("#hoverGuide");
    const dot = svg.querySelector("#hoverDot");
    guide.setAttribute("x1", cx);
    guide.setAttribute("x2", cx);
    guide.setAttribute("opacity", "0.65");
    dot.setAttribute("cx", cx);
    dot.setAttribute("cy", cy);
    dot.setAttribute("opacity", "1");

    if (pt.type === "hist") {
      tooltip.innerHTML = `
        <div style="font-weight:700;margin-bottom:4px;">${pt.label} · 历史真实月末</div>
        <div class="tt-row tabular"><span>收盘汇率</span><strong>${pt.price.toFixed(dec)}</strong></div>
      `;
    } else {
      tooltip.innerHTML = `
        <div style="font-weight:700;margin-bottom:4px;">${pt.label} · 未来第 ${pt.monthOffset} 个月</div>
        <div class="tt-row tabular"><span>P50 预测中枢</span><strong style="color:var(--accent);">${pt.p50.toFixed(dec)}</strong></div>
        <div class="tt-row tabular"><span>50% 核心区间</span><span>${pt.p25.toFixed(dec)} ~ ${pt.p75.toFixed(dec)}</span></div>
        <div class="tt-row tabular"><span>80% 广义区间</span><span>${pt.p10.toFixed(dec)} ~ ${pt.p90.toFixed(dec)}</span></div>
      `;
    }

    const leftPx = (cx / W) * rect.width;
    const clampedLeft = Math.min(rect.width - 205, Math.max(10, leftPx + 14));
    const topPx = Math.max(8, Math.min(rect.height - 110, (cy / H) * rect.height - 24));
    tooltip.style.left = `${clampedLeft}px`;
    tooltip.style.top = `${topPx}px`;
    tooltip.classList.add("visible");
  };

  svg.onmouseleave = () => {
    const guide = svg.querySelector("#hoverGuide");
    const dot = svg.querySelector("#hoverDot");
    if (guide) guide.setAttribute("opacity", "0");
    if (dot) dot.setAttribute("opacity", "0");
    tooltip.classList.remove("visible");
  };
}

// ========== Macro Scenario Simulator Table ==========
function renderMacroTable() {
  const econs = state.snapshot.macro.economies;
  const tbody = document.getElementById("macroTableBody");
  tbody.innerHTML = ECON_ORDER.map((code) => {
    const e = econs[code];
    return `
      <tr data-econ="${code}">
        <td style="font-weight:600;white-space:nowrap;">${ECON_FLAGS[code]} ${e.name}</td>
        <td style="text-align:right;"><input class="macro-input" type="number" step="0.05" data-field="bond2y" value="${e.bond2y}" /></td>
        <td style="text-align:right;"><input class="macro-input" type="number" step="5" data-field="policyShift6m" value="${e.policyShift6m}" /></td>
        <td style="text-align:right;"><input class="macro-input" type="number" step="0.1" data-field="pmi" value="${e.pmi}" /></td>
        <td style="text-align:right;"><input class="macro-input" type="number" step="0.1" data-field="cpi" value="${e.cpi}" /></td>
        <td style="text-align:right;"><input class="macro-input" type="number" step="0.1" data-field="caBalance" value="${e.caBalance}" /></td>
      </tr>
    `;
  }).join("");

  const provLine = document.getElementById("macroProvenanceLine");
  const liveList = state.snapshot.macro.liveFieldsSummary || [];
  if (provLine) {
    provLine.innerHTML = liveList.length
      ? `<span class="prov-tag prov-live">实时自动抓取 ${liveList.length} 项</span> ${liveList.join(" · ")}`
      : `<span class="prov-tag prov-base">官方核验基准</span> 点击右上角“全量同步行情+宏观”可立即联网刷新`;
  }
}

function renderCentralBankCalendar() {
  const cal = state.snapshot.centralBankCalendar || (state.snapshot.macro && state.snapshot.macro.centralBankCalendar);
  const grid = document.getElementById("centralBankGrid");
  const badge = document.getElementById("cbWindowBadge");
  if (!cal || !grid) return;

  const activeWin = cal.activeEventWindow || [];
  if (badge) {
    if (activeWin.length > 0) {
      badge.className = "glass-badge badge-warn";
      badge.textContent = `高敏感议息窗口：${activeWin.length} 家央行`;
    } else {
      badge.className = "glass-badge badge-bull";
      badge.textContent = "常态监测窗口";
    }
  }

  grid.innerHTML = (cal.meetings || [])
    .map((m) => {
      const cardCls =
        m.statusCode === "imminent"
          ? "is-imminent"
          : m.statusCode === "just_released"
          ? "is-released"
          : "";
      const statusBadgeCls =
        m.statusCode === "imminent"
          ? "badge-warn"
          : m.statusCode === "just_released"
          ? "badge-bull"
          : "badge-neutral";
      const provTag =
        m.dataMode === "auto_live"
          ? `<span class="prov-tag prov-live">实时直连</span>`
          : `<span class="prov-tag prov-base">官方核验</span>`;
      const sepTag = m.hasDotPlotOrReport
        ? `<span class="prov-tag prov-user">含点阵图/展望</span>`
        : "";

      return `
        <div class="cb-card ${cardCls}">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <strong style="font-size:13.5px;">${ECON_FLAGS[m.econ] || ""} ${m.bank}</strong>
            ${provTag}
          </div>
          <div style="display:flex;align-items:baseline;justify-content:space-between;">
            <span class="cb-rate tabular">${m.currentRate !== null && m.currentRate !== undefined ? Number(m.currentRate).toFixed(2) + "%" : "--"}</span>
            <span class="glass-badge ${statusBadgeCls}" style="font-size:11px;padding:3px 8px;">${m.status}</span>
          </div>
          <div class="cb-meta-row tabular">
            <span>上次决议</span>
            <strong>${m.lastMeetingDate}</strong>
          </div>
          <div class="cb-meta-row tabular">
            <span>下次决议</span>
            <strong style="color:var(--accent);">${m.nextMeetingDate}</strong>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${sepTag}
            <a href="${m.officialUrl}" target="_blank" rel="noopener" style="font-size:11px;color:var(--accent);text-decoration:none;font-weight:600;margin-left:auto;">官网日历 ↗</a>
          </div>
          <div class="cb-note">${m.lastActionNote}</div>
        </div>
      `;
    })
    .join("");
}

function renderIterationLogs() {
  const list = document.getElementById("iterationLogList");
  const sched = state.snapshot.scheduler;
  const badge = document.getElementById("schedulerStatusBadge");
  const note = document.getElementById("adaptiveWeightNote");
  const p = state.snapshot.pairs[state.selectedPair];

  if (note && p && p.adaptiveWeights) {
    const aw = p.adaptiveWeights;
    note.textContent = `当前选中 ${p.code} 自适应权重：宏观 ${aw.macro}% / 岭回归 ${aw.ridge}% / 估值回归 ${aw.meanReversion}% / 动量状态 ${aw.regimeMomentum}% · ${p.weightAdjustmentReason}`;
  }
  if (badge) {
    if (state.staticMode) {
      badge.textContent = "GitHub Actions 自动定时更新 · 每日 09:05 & 21:35";
    } else if (sched) {
      badge.textContent = sched.enabled
        ? `守护运行中 · 下次自动同步 ${sched.nextScheduledRun}`
        : "手动模式";
    }
  }
  if (!list) return;

  const logs = state.snapshot.iterationLogs || [];
  const triggerLabels = {
    initial_live_calibration: "首次实时宏观校准",
    manual_full_sync: "手动全量同步",
    scheduler_daily: "每日定时自动同步",
    github_actions_scheduled: "GitHub Actions 定时自动迭代",
    event_window: "央行议息窗口自动触发",
    macro_scenario: "宏观情景推演",
    reset_to_live_macro: "重置为实时宏观基准",
    v2_robust_upgrade: "v2.0 鲁棒模型校准",
    datahub_v2_upgrade: "全量数据中心校准",
  };

  if (!logs.length) {
    list.innerHTML = `<div style="font-size:12.5px;color:var(--text-tertiary);">暂无迭代审计记录</div>`;
    return;
  }

  list.innerHTML = logs
    .map((log) => {
      const tLabel = triggerLabels[log.trigger] || log.trigger;
      const sumText = Object.entries(log.summary6m || {})
        .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
        .join(" | ");
      return `
        <div class="iter-log-row tabular">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${log.timestamp}</strong>
            <span class="glass-badge badge-purple" style="font-size:11px;padding:2px 8px;">${tLabel}</span>
            <span class="prov-tag prov-live">实时宏观 ${log.liveMacroFields || 0} 项</span>
          </div>
          <div style="font-size:11.5px;color:var(--text-secondary);">${sumText}</div>
        </div>
      `;
    })
    .join("");
}

function renderDataHub() {
  const hub = state.snapshot.dataHub || {};
  const vix = hub.vix || state.snapshot.vix;
  const factors = hub.marketFactors || [];

  // 1. VIX + DXY + Cross Market Factors Cards
  const fGrid = document.getElementById("hubMarketFactorsGrid");
  if (fGrid) {
    const cards = [];
    if (vix) {
      const badgeCls =
        vix.levelCode === "bear"
          ? "badge-bear"
          : vix.levelCode === "warn"
          ? "badge-warn"
          : vix.levelCode === "bull"
          ? "badge-bull"
          : "badge-neutral";
      cards.push(`
        <div class="glass-card hub-factor-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span style="font-size:12.5px;font-weight:650;">${vix.name}</span>
            <span class="glass-badge ${badgeCls}" style="font-size:10.5px;padding:2px 8px;">${vix.level}</span>
          </div>
          <div class="hub-factor-val tabular">${Number(vix.value).toFixed(2)}</div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-secondary);" class="tabular">
            <span style="color:${vix.changePct >= 0 ? "var(--bear)" : "var(--bull)"};">日 ${fmtPct(vix.changePct)}</span>
            <span>${vix.asOf}</span>
          </div>
          <div style="font-size:11px;color:var(--text-tertiary);">${vix.source}</div>
        </div>
      `);
    }
    factors.forEach((f) => {
      const fcstLine = f.forecast6m
        ? `<div style="font-size:11.5px;color:var(--accent);font-weight:600;" class="tabular">无套利6M预测：${f.forecast6m.price} (${fmtPct(f.forecast6m.changePct)})</div>`
        : `<div style="font-size:11px;color:var(--text-tertiary);">${f.source}</div>`;
      cards.push(`
        <div class="glass-card hub-factor-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <span style="font-size:12.5px;font-weight:650;">${f.name}</span>
            <span class="prov-tag prov-live">实时直连</span>
          </div>
          <div class="hub-factor-val tabular">${f.value}</div>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--text-secondary);" class="tabular">
            <span style="color:${f.changePct >= 0 ? "var(--bull)" : "var(--bear)"};">日 ${fmtPct(f.changePct)}</span>
            <span>${f.asOf}</span>
          </div>
          ${fcstLine}
        </div>
      `);
    });
    fGrid.innerHTML = cards.join("");
  }

  // 2. Central Bank Meetings Master Table
  const cbTbody = document.getElementById("hubCentralBankTableBody");
  const cal = state.snapshot.centralBankCalendar || {};
  const econs = (state.snapshot.macro && state.snapshot.macro.economies) || {};
  if (cbTbody && cal.meetings) {
    cbTbody.innerHTML = cal.meetings
      .map((m) => {
        const e = econs[m.econ] || {};
        const shift = e.policyShift6m !== undefined ? `${e.policyShift6m > 0 ? "+" : ""}${e.policyShift6m} bp` : "--";
        const provTag =
          m.dataMode === "auto_live"
            ? `<span class="prov-tag prov-live">实时直连</span>`
            : `<span class="prov-tag prov-base">官方核验</span>`;
        const statusCls =
          m.statusCode === "imminent"
            ? "badge-warn"
            : m.statusCode === "just_released"
            ? "badge-bull"
            : "badge-neutral";
        return `
          <tr class="tabular">
            <td style="font-weight:650;white-space:nowrap;">${ECON_FLAGS[m.econ] || ""} ${m.bank}</td>
            <td style="font-size:12px;color:var(--text-secondary);">${m.rateName}</td>
            <td>${m.lastMeetingDate}</td>
            <td style="font-weight:650;color:var(--accent);">${m.nextMeetingDate}</td>
            <td style="text-align:right;color:var(--text-secondary);">${m.previousRate !== null && m.previousRate !== undefined ? Number(m.previousRate).toFixed(2) + "%" : "--"}</td>
            <td style="text-align:right;font-weight:700;">${m.currentRate !== null && m.currentRate !== undefined ? Number(m.currentRate).toFixed(2) + "%" : "--"}</td>
            <td style="text-align:right;font-weight:600;color:${(e.policyShift6m || 0) >= 0 ? "var(--bull)" : "var(--bear)"};">${shift}</td>
            <td><span class="glass-badge ${statusCls}" style="font-size:11px;padding:2px 8px;">${m.status}</span></td>
            <td>${provTag} <span style="font-size:11px;color:var(--text-tertiary);margin-left:4px;">${m.dataSource}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  // 3. Macro Economic Releases Table (Filtered)
  renderHubReleasesTable();

  // 4. Target Pairs Underlying Market & Model Parameters Table
  const pairsTbody = document.getElementById("hubPairsTableBody");
  if (pairsTbody) {
    pairsTbody.innerHTML = PAIR_ORDER.map((pid) => {
      const p = state.snapshot.pairs[pid];
      if (!p) return "";
      const aw = p.adaptiveWeights || {};
      return `
        <tr class="tabular">
          <td style="font-weight:650;white-space:nowrap;">${p.flag} ${p.code}</td>
          <td style="font-family:var(--font-mono);font-size:12px;color:var(--accent);">${p.sinaSymbol}</td>
          <td>${p.lastDate}</td>
          <td style="text-align:right;font-weight:700;">${fmtNum(p.spot, p.decimals)}</td>
          <td style="text-align:right;">${p.barsCount}</td>
          <td style="text-align:right;">${p.ewmaVolPct}%</td>
          <td style="text-align:right;">${fmtNum(p.equilibriumPrice, p.decimals)}</td>
          <td style="text-align:right;color:${p.valuationDeviationPct >= 0 ? "var(--bull)" : "var(--bear)"};">${fmtPct(p.valuationDeviationPct)}</td>
          <td><span class="glass-badge badge-neutral" style="font-size:11px;padding:2px 8px;">${p.regime}</span></td>
          <td style="font-family:var(--font-mono);font-size:12px;">${aw.macro}% / ${aw.ridge}% / ${aw.meanReversion}% / ${aw.regimeMomentum}%</td>
        </tr>
      `;
    }).join("");
  }
}

function renderHubReleasesTable() {
  const tbody = document.getElementById("hubReleasesTableBody");
  if (!tbody || !state.snapshot) return;
  const allRecs = (state.snapshot.dataHub && state.snapshot.dataHub.releaseRecords) || [];
  const filtered = allRecs.filter((r) => {
    if (state.hubEconFilter !== "ALL" && r.econ !== state.hubEconFilter) return false;
    if (state.hubCatFilter !== "ALL" && r.category !== state.hubCatFilter) return false;
    return true;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;color:var(--text-tertiary);padding:20px;">当前筛选条件下暂无已抓取记录</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((r) => {
      const provTag =
        r.mode === "auto_live"
          ? `<span class="prov-tag prov-live">实时直连</span>`
          : `<span class="prov-tag prov-base">官方核验</span>`;
      const isPending = r.actual === "待公布";
      return `
        <tr class="tabular">
          <td style="white-space:nowrap;font-weight:600;">${r.publishDate}</td>
          <td style="white-space:nowrap;">${ECON_FLAGS[r.econ] || ""} ${r.econ}</td>
          <td style="font-weight:550;">${r.indicator}</td>
          <td style="color:var(--text-secondary);white-space:nowrap;">${r.period}</td>
          <td style="text-align:right;color:var(--text-secondary);">${r.previous}</td>
          <td style="text-align:right;color:var(--text-secondary);">${r.expected}</td>
          <td style="text-align:right;font-weight:700;color:${isPending ? "var(--warn)" : "var(--text-primary)"};">${r.actual}</td>
          <td style="text-align:right;font-weight:600;color:var(--accent);">${r.changeOrRevision}</td>
          <td style="white-space:nowrap;">${provTag} <span style="font-size:11px;color:var(--text-tertiary);margin-left:4px;">${r.source}</span></td>
        </tr>
      `;
    })
    .join("");
}

function renderHeroStage() {
  const s = state.snapshot;
  if (!s) return;
  const h = state.selectedHorizon;
  const vx = s.vixStress || { vix: 20, carryGate: 1.0, volMult: 1.0 };
  const cal = s.centralBankCalendar || {};
  const activeWins = cal.activeEventWindow || [];

  // 1. VIX Risk-Gate Arc Gauge (arc total length = 144.5)
  const arcEl = document.getElementById("hudVixArc");
  if (arcEl) {
    const gateClamped = Math.max(0.35, Math.min(1.0, Number(vx.carryGate)));
    const offset = 144.5 * (1 - gateClamped);
    arcEl.setAttribute("stroke-dashoffset", offset.toFixed(1));
  }
  const gateValEl = document.getElementById("hudCarryGateVal");
  if (gateValEl) gateValEl.textContent = Number(vx.carryGate).toFixed(2);
  const vixSubEl = document.getElementById("hudVixSub");
  if (vixSubEl) {
    vixSubEl.textContent = `VIX ${Number(vx.vix).toFixed(2)} · 波动锥 ×${Number(vx.volMult).toFixed(3)}`;
  }

  // 2. Global USD Major No-Arbitrage Anchors (synced to selected horizon h!)
  const majorsTitle = document.querySelector(".hud-majors-title");
  if (majorsTitle) {
    majorsTitle.textContent = `全球定价直盘 · ${h}M 无套利锚`;
  }
  const majorsListEl = document.getElementById("hudMajorsList");
  const majors = s.impliedMajors || {};
  if (majorsListEl) {
    majorsListEl.innerHTML = ["eurusd", "gbpusd", "usdjpy"]
      .map((mid) => {
        const m = majors[mid];
        if (!m) return "";
        const mh = (m.horizons && m.horizons[h]) || m.horizons["6"];
        const cColor = mh.changePct >= 0 ? "#34d399" : "#f87171";
        return `
          <div class="hud-major-row">
            <span class="hud-major-code">${m.code}</span>
            <span>
              <span style="color:rgba(148,163,184,0.85);">${m.spot}</span>
              <span class="hud-major-arrow">→</span>
              <strong style="color:#ffffff;">${mh.price}</strong>
              <span style="color:${cColor};font-weight:650;margin-left:4px;">(${fmtPct(mh.changePct)})</span>
            </span>
          </div>
        `;
      })
      .join("");
  }

  // 3. Dynamic Editorial Headline & Executive Synthesis
  const headlineEl = document.getElementById("heroHeadline");
  const briefEl = document.getElementById("heroBrief");
  if (!headlineEl || !briefEl) return;

  if (state.currentPage === "datahub") {
    headlineEl.textContent = "五大央行议息追踪 · 14 项官方实时宏观与跨市场底层账本";
    briefEl.textContent =
      `实时汇总新浪外汇日K、CBOE VIX 恐慌指数 (${Number(vx.vix).toFixed(2)})、美元指数 DXY (${s.dxy.value}) 以及美联储、欧央行、英央行、日本财务省与东方财富官方宏观发布序列，每项指标均标注原始观测日与直连状态。`;
    return;
  }

  if (state.currentPage === "methodology") {
    headlineEl.textContent = "拒绝黑盒预测 · 四维正交分解与 GLS 三角无套利白皮书";
    briefEl.textContent =
      "完整披露 FXForecast v3.0 的周期选择实证依据、正交利率分解、VIX 套息风险门控、PPP 通胀修正均衡锚与国际直盘无套利联合投影算法，所有结论均接受零重叠泄露滚动样本外检验。";
    return;
  }

  // Dashboard dynamic macro synthesis
  const econs = (s.macro && s.macro.economies) || {};
  const usCnSpread = econs.US && econs.CN ? (econs.US.bond2y - econs.CN.bond2y).toFixed(2) : "3.63";
  const uChg = s.pairs.usdcny.horizons[h].expectedChangePct;
  const jChg = s.pairs.jpycny.horizons[h].expectedChangePct;

  const cbPrefix = activeWins.length >= 2 ? "超级央行周高敏感窗口 · " : activeWins.length === 1 ? "央行议息窗口期 · " : "全球宏观利差周期 · ";
  const fxTheme =
    jChg >= 0.6 && uChg >= 0.2
      ? "高息美元韧性与日元低估修复共振"
      : uChg >= 0.4
      ? "美元利差支撑偏强与非美分化演进"
      : "主要汇率双向均衡震荡与估值回归";

  headlineEl.textContent = `${cbPrefix}${fxTheme}`;
  briefEl.textContent =
    `当前中美 2Y 利差 +${usCnSpread}%，实时 VIX ${Number(vx.vix).toFixed(2)} 触发 ${vx.carryGate} 套息风险门控与 ×${vx.volMult} 波动锥保护；` +
    (activeWins.length ? `近期重点关注 ${activeWins.join("、")} 决议外溢。` : "各大央行处于常态监测窗口。") +
    `经三大国际直盘 GLS 无套利校准，未来 ${h} 个月 USD/CNY 中枢预期 ${fmtPct(uChg)}、100 JPY/CNY 预期 ${fmtPct(jChg)}。`;
}

function renderStatusChips() {
  const s = state.snapshot;
  document.getElementById("chipDxy").innerHTML =
    `DXY <strong>${s.dxy.value}</strong> (${s.dxy.date})`;
  const vixEl = document.getElementById("chipVix");
  if (vixEl && s.vix) {
    const gateTxt = s.vixStress ? ` · 门控 ${s.vixStress.carryGate}` : "";
    vixEl.innerHTML = `VIX <strong>${Number(s.vix.value).toFixed(2)}</strong> (${s.vix.level}${gateTxt})`;
  }
  const cbAlertEl = document.getElementById("chipCbAlert");
  if (cbAlertEl) {
    const wins = (s.centralBankCalendar && s.centralBankCalendar.activeEventWindow) || [];
    const compactWins = wins.map((w) =>
      w
        .replace("欧洲央行 ", "")
        .replace("英国央行 ", "")
        .replace("日本央行 ", "")
        .replace("美联储 ", "")
        .replace("中国人民银行 ", "")
        .replace(/202\d-/, "")
    );
    cbAlertEl.innerHTML = compactWins.length
      ? `议息窗口：<strong>${compactWins.join(" · ")}</strong>`
      : `五大央行日历：<strong>常态监测</strong>`;
  }
  document.getElementById("chipSyncTime").textContent =
    `同步：${s.macroSyncedAt || s.dataSyncedAt || s.generatedAt}`;
  const schedEl = document.getElementById("chipScheduler");
  if (schedEl) {
    if (state.staticMode) {
      schedEl.innerHTML = `自动迭代：<strong>GitHub Actions 09:05 & 21:35</strong>`;
    } else if (s.scheduler) {
      schedEl.innerHTML = `下次迭代：<strong>${s.scheduler.nextScheduledRun}</strong>`;
    }
  }
}

function renderAll() {
  if (!state.snapshot) return;
  renderStatusChips();
  renderHeroStage();
  renderPairCards();
  renderDetailPanel();
  renderFanChart();
  renderMacroTable();
  renderCentralBankCalendar();
  renderIterationLogs();
  renderDataHub();
  updateLens("horizonTabs", "horizonLens");
}

const GITHUB_RAW_SNAPSHOT =
  "https://raw.githubusercontent.com/junesong685/FXForecast/main/public/data/forecast_snapshot.json";

async function fetchLatestStaticSnapshot() {
  const bust = `?t=${Date.now()}`;
  const urls = [GITHUB_RAW_SNAPSHOT + bust, `/data/forecast_snapshot.json${bust}`];
  const results = await Promise.allSettled(
    urls.map(async (u) => {
      const r = await fetch(u, { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    })
  );
  const valid = results
    .filter((x) => x.status === "fulfilled" && x.value && x.value.pairs)
    .map((x) => x.value);
  if (!valid.length) throw new Error("无法加载静态预测快照");
  // 自动选取 generatedAt 最新的一份（GitHub Actions 更新后秒级生效，无需重新部署 Netlify）
  valid.sort((a, b) => String(b.generatedAt || "").localeCompare(String(a.generatedAt || "")));
  return valid[0];
}

// ========== API Actions (Dual Mode: Local Dynamic API + Netlify Static Snapshot) ==========
async function loadForecast() {
  try {
    const res = await fetch("/api/forecast");
    if (res.ok) {
      const json = await res.json();
      if (json.ok && json.data) {
        state.staticMode = false;
        state.snapshot = json.data;
        renderAll();
        return;
      }
    }
  } catch (_) {
    // Fallback to static snapshot on Netlify / GitHub Pages
  }
  try {
    state.staticMode = true;
    state.snapshot = await fetchLatestStaticSnapshot();
    renderAll();
  } catch (err) {
    showToast(`加载失败：${err.message}`);
  }
}

async function refreshSinaData() {
  const btn = document.getElementById("btnRefreshSina");
  const txt = document.getElementById("refreshText");
  btn.disabled = true;
  txt.textContent = state.staticMode ? "拉取云端最新快照..." : "同步行情与宏观...";
  try {
    if (state.staticMode) {
      state.snapshot = await fetchLatestStaticSnapshot();
      renderAll();
      showToast("已拉取云端最新预测快照（由 GitHub Actions 每日定时更新）");
      return;
    }
    const res = await fetch("/api/refresh", { method: "POST" });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || "刷新失败");
    state.snapshot = json.data;
    renderAll();
    showToast("已同步新浪日K + 实时官方宏观利率，并完成自适应重算");
  } catch (err) {
    showToast(`刷新失败：${err.message}`);
  } finally {
    btn.disabled = false;
    txt.textContent = "全量同步行情+宏观";
  }
}

async function applyMacroScenario() {
  if (state.staticMode) {
    showToast("线上静态版由 GitHub Actions 自动同步官方数据；本地运行 server.py 可交互推演");
    return;
  }
  const economies = {};
  document.querySelectorAll("#macroTableBody tr").forEach((tr) => {
    const code = tr.dataset.econ;
    economies[code] = {};
    tr.querySelectorAll("input").forEach((inp) => {
      economies[code][inp.dataset.field] = Number(inp.value);
    });
  });

  const btn = document.getElementById("btnApplyMacro");
  btn.disabled = true;
  btn.textContent = "推演中...";
  try {
    const res = await fetch("/api/macro", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ economies }),
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || "推演失败");
    state.snapshot = json.data;
    renderAll();
    showToast("宏观情景推演已生效，预测区间与归因已实时更新");
  } catch (err) {
    showToast(`推演失败：${err.message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = "应用推演";
  }
}

async function resetMacroScenario() {
  if (state.staticMode) {
    renderMacroTable();
    showToast("已还原为当前云端官方基准显示");
    return;
  }
  try {
    const res = await fetch("/api/macro/reset", { method: "POST" });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || "重置失败");
    state.snapshot = json.data;
    renderAll();
    showToast("已恢复默认宏观基准参数");
  } catch (err) {
    showToast(`重置失败：${err.message}`);
  }
}

// ========== Bootstrap ==========
document.addEventListener("DOMContentLoaded", () => {
  initTheme();

  // Main navigation tabs
  document.querySelectorAll("#mainNavTabs .glass-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchPage(btn.dataset.page));
  });
  document.getElementById("btnBackToDashboard").addEventListener("click", () => {
    switchPage("dashboard");
  });

  // Horizon lens tabs
  document.querySelectorAll("#horizonTabs .glass-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedHorizon = btn.dataset.horizon;
      document.querySelectorAll("#horizonTabs .glass-tab").forEach((b) => {
        b.classList.toggle("active", b.dataset.horizon === state.selectedHorizon);
      });
      renderAll();
    });
  });

  document.getElementById("btnRefreshSina").addEventListener("click", refreshSinaData);
  document.getElementById("btnApplyMacro").addEventListener("click", applyMacroScenario);
  document.getElementById("btnResetMacro").addEventListener("click", resetMacroScenario);

  // Data Hub filter pills
  document.querySelectorAll("#hubEconFilter .filter-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.hubEconFilter = btn.dataset.econ;
      document.querySelectorAll("#hubEconFilter .filter-pill").forEach((b) => {
        b.classList.toggle("active", b.dataset.econ === state.hubEconFilter);
      });
      renderHubReleasesTable();
    });
  });

  document.querySelectorAll("#hubCatFilter .filter-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.hubCatFilter = btn.dataset.cat;
      document.querySelectorAll("#hubCatFilter .filter-pill").forEach((b) => {
        b.classList.toggle("active", b.dataset.cat === state.hubCatFilter);
      });
      renderHubReleasesTable();
    });
  });

  window.addEventListener("resize", () => {
    updateLens("mainNavTabs", "mainNavLens");
    updateLens("horizonTabs", "horizonLens");
    if (state.snapshot && state.currentPage === "dashboard") renderFanChart();
  });

  // Initial lens positioning & data fetch
  requestAnimationFrame(() => {
    updateLens("mainNavTabs", "mainNavLens");
    updateLens("horizonTabs", "horizonLens");
  });
  loadForecast();
});
