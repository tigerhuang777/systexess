import { TARIFF_PLANS } from '../data/taipowerData.ts';
import {
  buildHourlySchedule,
  formatNtd,
  formatWanNtd,
  type CalculatorResult,
  type ScheduleViewMode,
} from '../engine/calculator.ts';
import { escapeHtml } from './dom.ts';

export function renderAnnualBreakdownChart(result: CalculatorResult, compact = false): string {
  const { year1, input, drEligibility, summerWorkdays, nonSummerWorkdays } = result;
  const total = Math.max(year1.totalAnnualSavingsNtd, 1);

  const segments = [
    {
      label: `夏月時間電價套利（${summerWorkdays} 日）`,
      sub: `淨價差 ${result.summerNetSpread.toFixed(2)} 元/度`,
      amount: year1.summerNetArbitrageNtd,
      pct: (year1.summerNetArbitrageNtd / total) * 100,
      color: '#0F3D3E',
    },
    {
      label: `非夏月時間電價套利（${nonSummerWorkdays} 日 × ${input.nonSummerCyclesPerDay} 次）`,
      sub: `淨價差 ${result.nonSummerNetSpread.toFixed(2)} 元/度`,
      amount: year1.nonSummerNetArbitrageNtd,
      pct: (year1.nonSummerNetArbitrageNtd / total) * 100,
      color: '#2A7B7C',
    },
    {
      label: drEligibility.isActive
        ? `日選時段型 4h DR 回饋（${drEligibility.selectedDays} 日）`
        : '日選時段型 4h DR 回饋（未啟用）',
      sub: drEligibility.isActive
        ? `執行率 ${year1.drExecutionRatePct.toFixed(1)}% → ${year1.drEffectiveRatePerKwh.toFixed(3)} 元/度`
        : '依現行條件未計入',
      amount: year1.drAnnualDeductionNtd,
      pct: (year1.drAnnualDeductionNtd / total) * 100,
      color: '#D97706',
    },
  ];

  const grossTouDischarge = year1.summerDischargeValueNtd + year1.nonSummerDischargeValueNtd;
  const totalTouChargeCost = year1.summerChargeCostNtd + year1.nonSummerChargeCostNtd;
  const maxGross = Math.max(grossTouDischarge, year1.totalAnnualSavingsNtd, 1);

  const stackedHtml = segments
    .filter((s) => s.pct > 0.4)
    .map(
      (s) =>
        `<div class="stacked-bar-seg tabular-nums" style="width:${s.pct.toFixed(2)}%;background:${s.color}" title="${escapeHtml(s.label)}：${escapeHtml(formatWanNtd(s.amount, 2))} (${s.pct.toFixed(1)}%)">${s.pct >= 11 ? `${s.pct.toFixed(0)}%` : ''}</div>`
    )
    .join('');

  const rowsHtml = segments
    .map((s) => {
      const w = year1.totalAnnualSavingsNtd > 0 ? Math.min(100, (s.amount / total) * 100) : 0;
      return `
        <div style="display:flex;flex-direction:column;gap:4px;">
          <div style="display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px;font-size:12px;">
            <div style="display:flex;align-items:center;gap:7px;">
              <span class="swatch" style="background:${s.color};width:10px;height:10px;"></span>
              <span style="font-weight:600;color:#1e293b;">${escapeHtml(s.label)}</span>
              ${!compact ? `<span style="font-size:11px;color:#64748b;">${escapeHtml(s.sub)}</span>` : ''}
            </div>
            <div class="tabular-nums">
              <strong style="color:#0f172a;">${escapeHtml(formatWanNtd(s.amount, 2))}</strong>
              <span style="margin-left:5px;font-size:11px;color:#64748b;">(${s.pct.toFixed(1)}%)</span>
            </div>
          </div>
          <div class="bar-row-track">
            <div class="bar-row-fill" style="width:${w.toFixed(2)}%;background:${s.color};"></div>
          </div>
        </div>
      `;
    })
    .join('');

  const waterfallHtml = compact
    ? ''
    : `
      <div class="waterfall-box" style="margin-top:4px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px;font-size:12px;margin-bottom:8px;">
          <strong style="color:#334155;">時間電價套利淨利驗算（透明扣除離峰充電與 RTE ${input.rtePct}% 轉換損耗）</strong>
          <span style="font-size:11px;color:#64748b;">絕無重複計利或漏扣損耗</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;">
          <div class="waterfall-row">
            <span style="color:#475569;">高價放電省電費</span>
            <div class="bar-row-track"><div class="bar-row-fill" style="width:${((grossTouDischarge / maxGross) * 100).toFixed(1)}%;background:#0F3D3E;"></div></div>
            <span class="tabular-nums" style="text-align:right;font-weight:600;color:#0f172a;">+${escapeHtml(formatWanNtd(grossTouDischarge, 1))}</span>
          </div>
          <div class="waterfall-row">
            <span style="color:#475569;">離峰充電購電費</span>
            <div class="bar-row-track"><div class="bar-row-fill" style="width:${((totalTouChargeCost / maxGross) * 100).toFixed(1)}%;background:#dc2626;"></div></div>
            <span class="tabular-nums" style="text-align:right;font-weight:600;color:#b91c1c;">−${escapeHtml(formatWanNtd(totalTouChargeCost, 1))}</span>
          </div>
          <div class="waterfall-row" style="border-top:1px solid #e2e8f0;padding-top:6px;">
            <strong style="color:#0F3D3E;">TOU 套利淨節費</strong>
            <div class="bar-row-track"><div class="bar-row-fill" style="width:${((year1.totalTouArbitrageNtd / maxGross) * 100).toFixed(1)}%;background:#059669;"></div></div>
            <strong class="tabular-nums" style="text-align:right;color:#047857;">=${escapeHtml(formatWanNtd(year1.totalTouArbitrageNtd, 1))}</strong>
          </div>
        </div>
      </div>
    `;

  return `
    <div class="stack-md">
      <div>
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:6px;font-size:12px;margin-bottom:6px;">
          <span style="font-weight:600;color:#334155;">首年節費結構佔比</span>
          <strong class="tabular-nums" style="color:#0F3D3E;">合計 ${escapeHtml(formatWanNtd(year1.totalAnnualSavingsNtd, 2))}（${escapeHtml(formatNtd(Math.round(year1.totalAnnualSavingsNtd)))} 元）</strong>
        </div>
        <div class="stacked-bar-track">${stackedHtml}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:${compact ? '8px' : '11px'};">${rowsHtml}</div>
      ${waterfallHtml}
    </div>
  `;
}

const SCHEDULE_MODES: { id: ScheduleViewMode; label: string; subtitle: string }[] = [
  { id: 'summer', label: '夏月平日（5/16–10/15）', subtitle: '00–09 離峰充電 → 16–20 尖峰＋日選 4h DR 放電' },
  { id: 'non_summer', label: '非夏月平日（10/16–5/15）', subtitle: '依班別切換 1 充 1 放或 11–14 午間補電（1.75 充放）' },
  { id: 'april_cbl', label: '4 月 CBL 保護排程', subtitle: '避開 16–20 放電以完整保住前 20 日 CBL 自然負載基準' },
];

export function renderSchedule24hChart(
  result: CalculatorResult,
  mode: ScheduleViewMode,
  compact = false
): string {
  const points = buildHourlySchedule(result, mode);
  const tariff = TARIFF_PLANS[result.input.voltageType];
  const width = 760;
  const height = compact ? 196 : 282;
  const padLeft = 52;
  const padRight = 18;
  const padTop = 34;
  const padBottom = compact ? 34 : 42;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const colW = chartW / 24;

  const contractKw = result.input.contractCapacityKw > 0 ? result.input.contractCapacityKw : 0;
  const peakPointLoad = Math.max(
    contractKw * 1.15,
    ...points.map((p) => Math.max(p.baselineLoadKw, p.netGridLoadKw, Math.abs(p.bessPowerKw))),
    20
  );
  const yStep = peakPointLoad <= 200 ? 20 : peakPointLoad <= 600 ? 50 : 100;
  const maxY = Math.ceil(peakPointLoad / yStep) * yStep;
  const yPos = (kw: number) => padTop + chartH - (Math.max(0, kw) / maxY) * chartH;
  const xCenter = (h: number) => padLeft + (h + 0.5) * colW;

  const baselinePolyline = points.map((p) => `${xCenter(p.hour).toFixed(1)},${yPos(p.baselineLoadKw).toFixed(1)}`).join(' ');
  const netGridPolyline = points.map((p) => `${xCenter(p.hour).toFixed(1)},${yPos(p.netGridLoadKw).toFixed(1)}`).join(' ');
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(maxY * r));

  const getBandFill = (tier: 'peak' | 'semi_peak' | 'off_peak') => {
    if (tier === 'peak') return '#FEE2E2';
    if (tier === 'semi_peak') return '#FEF9C3';
    return '#ECFDF5';
  };

  const bgBands = points
    .map(
      (p) =>
        `<rect x="${(padLeft + p.hour * colW).toFixed(1)}" y="${padTop}" width="${colW.toFixed(2)}" height="${chartH}" fill="${getBandFill(p.tariffTier)}" opacity="0.64" />`
    )
    .join('');

  const gridLines = yTicks
    .map((tick) => {
      const y = yPos(tick).toFixed(1);
      return `
        <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#CBD5E1" stroke-width="0.75" ${tick === 0 ? '' : 'stroke-dasharray="2 3"'} />
        <text x="${padLeft - 7}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="10" class="tabular-nums">${tick.toLocaleString()}</text>
      `;
    })
    .join('');

  const bessBars = points
    .map((p) => {
      if (p.bessPowerKw === 0) return '';
      const barW = colW * 0.62;
      const x = padLeft + p.hour * colW + (colW - barW) / 2;
      const isDischarge = p.bessPowerKw > 0;
      const barTop = yPos(Math.abs(p.bessPowerKw));
      const barH = Math.max(2, yPos(0) - barTop);
      return `<rect x="${x.toFixed(1)}" y="${barTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="2.5" fill="${isDischarge ? '#0F3D3E' : '#0284C7'}" opacity="0.80" />`;
    })
    .join('');

  const xLabels = points
    .filter((p) => p.hour % 2 === 0)
    .map(
      (p) =>
        `<text x="${xCenter(p.hour).toFixed(1)}" y="${height - (compact ? 11 : 14)}" text-anchor="middle" fill="#475569" font-size="10" class="tabular-nums">${String(p.hour).padStart(2, '0')}</text>`
    )
    .join('');

  const hitCols = compact
    ? ''
    : points
        .map(
          (p) =>
            `<rect class="schedule-hit-col" data-hour="${p.hour}" data-label="${p.label}–${String((p.hour + 1) % 24).padStart(2, '0')}:00" data-tariff="${escapeHtml(p.tariffLabel)} ${p.unitPriceNtd.toFixed(2)} 元/度" data-action="${escapeHtml(p.actionLabel)}" data-base="${p.baselineLoadKw.toLocaleString()}" data-bess="${p.bessPowerKw}" data-net="${p.netGridLoadKw.toLocaleString()}" x="${(padLeft + p.hour * colW).toFixed(1)}" y="${padTop}" width="${colW.toFixed(2)}" height="${chartH}" fill="transparent" style="cursor:crosshair;" />`
        )
        .join('');

  const drActive = result.drEligibility.isActive;
  const activeSubtitle =
    mode === 'summer'
      ? drActive
        ? '00–09 離峰充電 → 16–20 尖峰＋日選 4h DR 放電'
        : '00–09 離峰充電 → 16–20 夏月尖峰純套利放電（未啟用 DR）'
      : SCHEDULE_MODES.find((m) => m.id === mode)?.subtitle ?? '';

  const modeSwitcher = compact
    ? ''
    : `
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;">
        <div class="mode-pills" role="tablist" aria-label="24 小時排程情境切換">
          ${SCHEDULE_MODES.map(
            (m) =>
              `<button type="button" class="mode-pill ${mode === m.id ? 'is-active' : ''}" data-schedule-mode="${m.id}">${escapeHtml(m.label)}</button>`
          ).join('')}
        </div>
        <span style="font-size:11px;color:#64748b;">${escapeHtml(activeSubtitle)}</span>
      </div>
    `;

  const offRate = mode === 'summer' ? tariff.energyCharges.summer.offPeak : tariff.energyCharges.nonSummer.offPeak;
  const semiRate = mode === 'summer' ? tariff.energyCharges.summer.semiPeak : tariff.energyCharges.nonSummer.semiPeak;

  const windowBoxFill =
    mode === 'april_cbl'
      ? 'rgba(220,38,38,0.08)'
      : drActive
        ? 'rgba(217,119,6,0.09)'
        : 'rgba(15,61,62,0.06)';
  const windowBoxStroke =
    mode === 'april_cbl' ? '#DC2626' : drActive ? '#D97706' : '#475569';
  const windowBadgeFill =
    mode === 'april_cbl' ? '#DC2626' : drActive ? '#D97706' : '#334155';
  const windowBadgeText =
    mode === 'april_cbl'
      ? '16–20 CBL 保護禁放'
      : drActive
        ? '16–20 日選 4h DR'
        : mode === 'summer'
          ? '16–20 尖峰放電（未啟用 DR）'
          : '16–20 半尖峰放電（未啟用 DR）';
  const windowBadgeWidth = drActive || mode === 'april_cbl' ? 4 * colW - 4 : 4 * colW + 30;
  const windowBadgeX = padLeft + 18 * colW - windowBadgeWidth / 2;

  const contractLineSvg =
    contractKw > 0
      ? `
        <line x1="${padLeft}" y1="${yPos(contractKw).toFixed(1)}" x2="${width - padRight}" y2="${yPos(contractKw).toFixed(1)}" stroke="#DC2626" stroke-width="1.25" stroke-dasharray="5 3" />
        <text x="${padLeft + 6}" y="${(yPos(contractKw) - 4).toFixed(1)}" fill="#B91C1C" font-size="9.5" font-weight="600">經常契約 ${contractKw.toLocaleString()} kW</text>
      `
      : '';

  return `
    <div class="stack-sm">
      ${modeSwitcher}
      <div class="legend-row">
        <span class="legend-item"><span class="swatch" style="background:#ECFDF5;border:1px solid #6ee7b7;"></span>離峰（${offRate} 元）</span>
        <span class="legend-item"><span class="swatch" style="background:#FEF9C3;border:1px solid #fcd34d;"></span>半尖峰（${semiRate} 元）</span>
        ${mode === 'summer' ? `<span class="legend-item"><span class="swatch" style="background:#FEE2E2;border:1px solid #fca5a5;"></span>尖峰（${tariff.energyCharges.summer.peak} 元）</span>` : ''}
        <span class="legend-item"><span class="swatch" style="background:#0F3D3E;"></span>儲能放電</span>
        <span class="legend-item"><span class="swatch" style="background:#0284C7;"></span>儲能充電</span>
        <span class="legend-item"><span class="swatch-line" style="border-color:#64748B;border-top-style:dashed;"></span>原參考負載</span>
        <span class="legend-item"><span class="swatch-line" style="border-color:#0F3D3E;"></span>儲能後電網需量</span>
      </div>
      <div class="svg-frame">
        <svg viewBox="0 0 ${width} ${height}" class="svg-chart" role="img" aria-label="24 小時充放電排程與台電三段式電價時段圖">
          ${bgBands}
          <rect x="${(padLeft + 16 * colW).toFixed(1)}" y="${padTop}" width="${(4 * colW).toFixed(1)}" height="${chartH}" fill="${windowBoxFill}" stroke="${windowBoxStroke}" stroke-width="1.5" stroke-dasharray="4 3" />
          <rect x="${windowBadgeX.toFixed(1)}" y="8" width="${windowBadgeWidth.toFixed(1)}" height="20" rx="4" fill="${windowBadgeFill}" />
          <text x="${(padLeft + 18 * colW).toFixed(1)}" y="21.5" text-anchor="middle" fill="#FFFFFF" font-size="10" font-weight="700">${windowBadgeText}</text>
          <text x="${(padLeft + 23 * colW).toFixed(1)}" y="21" text-anchor="middle" fill="#64748B" font-size="9.5" font-weight="600">LAF 窗</text>
          ${gridLines}
          <text x="${padLeft - 7}" y="${padTop - 10}" text-anchor="end" fill="#475569" font-size="10" font-weight="600">kW</text>
          ${contractLineSvg}
          ${bessBars}
          <polyline fill="none" stroke="#64748B" stroke-width="1.8" stroke-dasharray="4 3" points="${baselinePolyline}" />
          <polyline fill="none" stroke="#0F3D3E" stroke-width="2.4" stroke-linejoin="round" points="${netGridPolyline}" />
          ${xLabels}
          ${!compact ? `<text x="${(padLeft + chartW / 2).toFixed(1)}" y="${height - 2}" text-anchor="middle" fill="#64748B" font-size="9.5">小時（00:00 ～ 23:00）</text>` : ''}
          ${hitCols}
        </svg>
        ${!compact ? `<div id="schedule-inspect-bar" class="inspect-bar">將滑鼠移至圖表各小時柱位，可即時檢視該時段台電費率、參考負載與儲能充放電功率。</div>` : ''}
      </div>
      <p style="font-size:11px;line-height:1.45;color:#64748b;">
        註：灰虛線為「${result.input.shiftType === 'two_shift' ? '兩班制（約 16h）' : '三班制（24h 高基載）'}」典型參考負載示意；實務導入前應自台電高壓用戶入口網（HVCS）匯出近一年 15 分鐘 AMI 實測需量進行精算與防逆流／離峰契約檢核。
      </p>
    </div>
  `;
}

export function renderTenYearTrendChart(result: CalculatorResult, compact = false): string {
  const { yearlyProjections, finance, drEligibility, input } = result;
  const width = 760;
  const height = compact ? 192 : 272;
  const padLeft = 58;
  const padRight = 56;
  const padTop = 26;
  const padBottom = 36;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const groupW = chartW / yearlyProjections.length;

  const maxAnnualWan = Math.max(10, ...yearlyProjections.map((y) => y.totalAnnualSavingsNtd / 10000));
  const niceMaxAnnual = Math.ceil((maxAnnualWan * 1.18) / 10) * 10;

  const maxCumWan = Math.max(
    50,
    yearlyProjections[yearlyProjections.length - 1].cumulativeSavingsNtd / 10000,
    finance ? finance.netCapexNtd / 10000 : 0
  );
  const niceMaxCum = Math.ceil((maxCumWan * 1.12) / 50) * 50;

  const yLeft = (wan: number) => padTop + chartH - (wan / niceMaxAnnual) * chartH;
  const yRight = (wan: number) => padTop + chartH - (wan / niceMaxCum) * chartH;
  const xCenter = (idx: number) => padLeft + (idx + 0.5) * groupW;

  const cumLinePoints = yearlyProjections
    .map((yp, idx) => `${xCenter(idx).toFixed(1)},${yRight(yp.cumulativeSavingsNtd / 10000).toFixed(1)}`)
    .join(' ');

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((r) => {
      const y = (padTop + chartH * (1 - r)).toFixed(1);
      return `
        <line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="#E2E8F0" stroke-width="0.9" />
        <text x="${padLeft - 8}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="10" class="tabular-nums">${Math.round(niceMaxAnnual * r).toLocaleString()}</text>
        <text x="${width - padRight + 8}" y="${(Number(y) + 3.5).toFixed(1)}" text-anchor="start" fill="#059669" font-size="10" class="tabular-nums">${Math.round(niceMaxCum * r).toLocaleString()}</text>
      `;
    })
    .join('');

  const barsAndLabels = yearlyProjections
    .map((yp, idx) => {
      const barW = Math.min(34, groupW * 0.52);
      const x = xCenter(idx) - barW / 2;
      const touWan = yp.totalTouArbitrageNtd / 10000;
      const drWan = yp.drAnnualDeductionNtd / 10000;
      const touTop = yLeft(touWan);
      const touH = Math.max(0, yLeft(0) - touTop);
      const totalTop = yLeft(touWan + drWan);
      const drH = Math.max(0, touTop - totalTop);

      return `
        <rect x="${x.toFixed(1)}" y="${touTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${touH.toFixed(1)}" rx="${drH > 0 ? 0 : 2.5}" fill="#0F3D3E" opacity="0.88" />
        ${drH > 0 ? `<rect x="${x.toFixed(1)}" y="${totalTop.toFixed(1)}" width="${barW.toFixed(1)}" height="${drH.toFixed(1)}" rx="2.5" fill="#D97706" opacity="0.90" />` : ''}
        ${yp.drTierDropped ? `<circle cx="${xCenter(idx).toFixed(1)}" cy="${(totalTop - 8).toFixed(1)}" r="5" fill="#DC2626" /><text x="${xCenter(idx).toFixed(1)}" y="${(totalTop - 5).toFixed(1)}" text-anchor="middle" fill="#FFFFFF" font-size="8" font-weight="700">!</text>` : ''}
        <text x="${xCenter(idx).toFixed(1)}" y="${height - 17}" text-anchor="middle" fill="#334155" font-size="10.5" font-weight="600">第${yp.year}年</text>
        <text x="${xCenter(idx).toFixed(1)}" y="${height - 4}" text-anchor="middle" fill="#64748B" font-size="9" class="tabular-nums">${yp.sohPct.toFixed(0)}%</text>
      `;
    })
    .join('');

  const pointsCircles = yearlyProjections
    .map(
      (yp, idx) =>
        `<circle cx="${xCenter(idx).toFixed(1)}" cy="${yRight(yp.cumulativeSavingsNtd / 10000).toFixed(1)}" r="3.6" fill="#FFFFFF" stroke="#059669" stroke-width="2.2" />`
    )
    .join('');

  const capexLine = finance
    ? `
      <line x1="${padLeft}" y1="${yRight(finance.netCapexNtd / 10000).toFixed(1)}" x2="${width - padRight}" y2="${yRight(finance.netCapexNtd / 10000).toFixed(1)}" stroke="#DC2626" stroke-width="1.5" stroke-dasharray="6 4" />
      <text x="${padLeft + 8}" y="${Math.max(padTop + 12, yRight(finance.netCapexNtd / 10000) - 5).toFixed(1)}" fill="#B91C1C" font-size="10" font-weight="600">
        淨投入 ${escapeHtml(formatWanNtd(finance.netCapexNtd, 1))}${finance.degradedPaybackYears !== null ? `（約第 ${finance.degradedPaybackYears.toFixed(1)} 年回本）` : '（10 年內未回本）'}
      </text>
    `
    : '';

  const hitCols = compact
    ? ''
    : yearlyProjections
        .map(
          (yp, idx) =>
            `<rect class="tenyear-hit-col" data-year="${yp.year}" data-soh="${yp.sohPct.toFixed(1)}" data-dis="${formatNtd(yp.dischargeEnergyPerCycleKwh, true)}" data-tou="${escapeHtml(formatWanNtd(yp.totalTouArbitrageNtd, 2))}" data-dr="${escapeHtml(formatWanNtd(yp.drAnnualDeductionNtd, 2))}" data-dr-rate="${yp.drExecutionRatePct.toFixed(1)}" data-dr-mult="${Math.round(yp.drMultiplier * 100)}" data-dr-active="${drEligibility.isActive ? '1' : '0'}" data-dr-drop="${yp.drTierDropped ? '1' : '0'}" data-cum="${escapeHtml(formatWanNtd(yp.cumulativeSavingsNtd, 1))}" x="${(padLeft + idx * groupW).toFixed(1)}" y="${padTop}" width="${groupW.toFixed(1)}" height="${chartH}" fill="transparent" style="cursor:pointer;" />`
        )
        .join('');

  return `
    <div class="stack-sm">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;">
        <div class="legend-row">
          <span class="legend-item"><span class="swatch" style="background:#0F3D3E;"></span>時間電價套利（左軸・萬/年）</span>
          <span class="legend-item"><span class="swatch" style="background:#D97706;"></span>日選 4h DR 回饋（左軸・萬/年）</span>
          <span class="legend-item"><span class="swatch-line" style="border-color:#059669;"></span>10 年累計節費（右軸・萬元）</span>
          ${finance ? `<span class="legend-item"><span class="swatch-line" style="border-color:#DC2626;border-top-style:dashed;"></span>淨建置成本線（${escapeHtml(formatWanNtd(finance.netCapexNtd, 0))}）</span>` : ''}
        </div>
        <span class="tabular-nums" style="font-size:11px;font-weight:600;color:#64748b;">年衰減 ${input.annualDegradationPct}% → 第 10 年 SOH ${result.tenYearTotals.year10SohPct.toFixed(1)}%</span>
      </div>
      <div class="svg-frame">
        <svg viewBox="0 0 ${width} ${height}" class="svg-chart" role="img" aria-label="10 年累計節費與電池 SOH 衰減趨勢圖">
          ${gridLines}
          <text x="${padLeft - 8}" y="${padTop - 10}" text-anchor="end" fill="#475569" font-size="10" font-weight="600">年節費(萬)</text>
          <text x="${width - padRight + 8}" y="${padTop - 10}" text-anchor="start" fill="#059669" font-size="10" font-weight="600">累計(萬)</text>
          ${barsAndLabels}
          ${capexLine}
          <polyline fill="none" stroke="#059669" stroke-width="2.5" stroke-linejoin="round" points="${cumLinePoints}" />
          ${pointsCircles}
          ${hitCols}
        </svg>
        ${!compact ? `<div id="tenyear-inspect-bar" class="inspect-bar">將滑鼠移至各年份柱位，可檢視電池 SOH 衰減、年度套利、DR 執行率級距與累計節費（底行百分比為當年度 SOH）。</div>` : ''}
      </div>
    </div>
  `;
}

export function bindChartInteractions(container: HTMLElement): void {
  const scheduleBar = container.querySelector('#schedule-inspect-bar');
  if (scheduleBar) {
    const defaultText = scheduleBar.textContent || '';
    container.querySelectorAll<SVGRectElement>('.schedule-hit-col').forEach((col) => {
      col.addEventListener('mouseenter', () => {
        const bess = Number(col.dataset.bess || '0');
        const bessLabel =
          bess > 0
            ? `<strong style="color:#047857;">放電 ${bess.toLocaleString()} kW</strong>`
            : bess < 0
              ? `<strong style="color:#0369a1;">充電 ${Math.abs(bess).toLocaleString()} kW</strong>`
              : `<strong style="color:#64748b;">0 kW</strong>`;
        scheduleBar.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <span class="tabular-nums" style="background:#0F3D3E;color:#fff;padding:2px 6px;border-radius:4px;font-weight:700;">${escapeHtml(col.dataset.label || '')}</span>
            <strong style="color:#0f172a;">${escapeHtml(col.dataset.tariff || '')}</strong>
            <span style="color:#cbd5e1;">｜</span>
            <span style="color:#92400e;font-weight:600;">${escapeHtml(col.dataset.action || '')}</span>
          </div>
          <div class="tabular-nums" style="display:flex;flex-wrap:wrap;gap:12px;color:#334155;">
            <span>參考負載 ${escapeHtml(col.dataset.base || '0')} kW</span>
            <span>儲能 ${bessLabel}</span>
            <span>電網淨需量 <strong>${escapeHtml(col.dataset.net || '0')} kW</strong></span>
          </div>
        `;
      });
      col.addEventListener('mouseleave', () => {
        scheduleBar.textContent = defaultText;
      });
    });
  }

  const tenYearBar = container.querySelector('#tenyear-inspect-bar');
  if (tenYearBar) {
    const defaultText = tenYearBar.textContent || '';
    container.querySelectorAll<SVGRectElement>('.tenyear-hit-col').forEach((col) => {
      col.addEventListener('mouseenter', () => {
        const drActive = col.dataset.drActive === '1';
        const drDrop = col.dataset.drDrop === '1';
        tenYearBar.innerHTML = `
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
            <span style="background:#0F3D3E;color:#fff;padding:2px 6px;border-radius:4px;font-weight:700;">第 ${escapeHtml(col.dataset.year || '')} 年</span>
            <span class="tabular-nums" style="font-weight:600;color:#334155;">SOH ${escapeHtml(col.dataset.soh || '')}%</span>
            <span style="color:#cbd5e1;">｜</span>
            <span class="tabular-nums">單次放電 ${escapeHtml(col.dataset.dis || '')} kWh</span>
          </div>
          <div class="tabular-nums" style="display:flex;flex-wrap:wrap;gap:12px;color:#334155;">
            <span>TOU ${escapeHtml(col.dataset.tou || '')}</span>
            ${
              drActive
                ? `<span style="color:${drDrop ? '#b91c1c' : '#92400e'};font-weight:${drDrop ? '700' : '600'};">DR ${escapeHtml(col.dataset.dr || '')}（執行率 ${escapeHtml(col.dataset.drRate || '')}%・${escapeHtml(col.dataset.drMult || '')}%）</span>`
                : ''
            }
            <strong style="color:#047857;">累計 ${escapeHtml(col.dataset.cum || '')}</strong>
          </div>
        `;
      });
      col.addEventListener('mouseleave', () => {
        tenYearBar.textContent = defaultText;
      });
    });
  }
}
