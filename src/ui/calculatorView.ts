import {
  CALENDAR_DATA,
  ENGINEERING_DEFAULTS,
  TARIFF_PLANS,
} from '../data/taipowerData.ts';
import {
  buildPracticalAdvisories,
  calculateBessEvaluation,
  formatCapacity,
  formatNtd,
  formatWanNtd,
  type CalculatorInput,
  type CalculatorResult,
  type ScheduleViewMode,
} from '../engine/calculator.ts';
import {
  renderAnnualBreakdownChart,
  renderSchedule24hChart,
  renderTenYearTrendChart,
} from './charts.ts';
import { escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';

export interface WorkspaceUiState {
  scheduleMode: ScheduleViewMode;
  traceOpen: boolean;
  yearTableOpen: boolean;
  copiedSummary: boolean;
}

export function renderCalculatorWorkspace(
  input: CalculatorInput,
  result: CalculatorResult,
  uiState: WorkspaceUiState
): string {
  const tariff = TARIFF_PLANS[input.voltageType];
  const calendar = CALENDAR_DATA[input.calendarYear];
  const advisories = buildPracticalAdvisories(result);

  // Quick comparison 1: Pure TOU vs TOU + DR 4h
  const touOnly = calculateBessEvaluation({ ...input, drEnabled: false });
  const touPlusDr = calculateBessEvaluation({
    ...input,
    drEnabled: true,
    drSelectedMonths: input.drSelectedMonths.length > 0 ? input.drSelectedMonths : [5, 6, 7, 8, 9, 10],
  });
  const drGainY1 = touPlusDr.year1.totalAnnualSavingsNtd - touOnly.year1.totalAnnualSavingsNtd;
  const drGainPct =
    touOnly.year1.totalAnnualSavingsNtd > 0
      ? (drGainY1 / touOnly.year1.totalAnnualSavingsNtd) * 100
      : 0;

  // Quick comparison 2: Two-Shift vs Three-Shift
  const twoShift = calculateBessEvaluation({
    ...input,
    shiftType: 'two_shift',
    nonSummerCyclesPerDay: ENGINEERING_DEFAULTS.twoShiftNonSummerCycles,
    annualDegradationPct: ENGINEERING_DEFAULTS.twoShiftDegradationPct,
  });
  const threeShift = calculateBessEvaluation({
    ...input,
    shiftType: 'three_shift',
    nonSummerCyclesPerDay: ENGINEERING_DEFAULTS.threeShiftNonSummerCycles,
    annualDegradationPct: ENGINEERING_DEFAULTS.threeShiftDegradationPct,
  });
  const shiftDiffY1 = threeShift.year1.totalAnnualSavingsNtd - twoShift.year1.totalAnnualSavingsNtd;
  const shiftDiff10Y = threeShift.tenYearTotals.totalSavingsNtd - twoShift.tenYearTotals.totalSavingsNtd;

  const yearTableHtml = uiState.yearTableOpen
    ? `
      <div class="table-wrap" style="margin-top:14px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>年度</th>
              <th class="num">SOH</th>
              <th class="num">單次放電 (kWh)</th>
              <th class="num">TOU 套利 (元)</th>
              <th class="num">DR 執行率／級距</th>
              <th class="num">DR 回饋 (元)</th>
              <th class="num">年總節費 (元)</th>
              <th class="num">累計 (萬元)</th>
            </tr>
          </thead>
          <tbody>
            ${result.yearlyProjections
              .map(
                (yp) => `
              <tr class="${yp.drTierDropped ? 'row-highlight-rose' : ''}">
                <td><strong>第 ${yp.year} 年</strong></td>
                <td class="num">${yp.sohPct.toFixed(1)}%</td>
                <td class="num">${escapeHtml(formatNtd(yp.dischargeEnergyPerCycleKwh, true))}</td>
                <td class="num">${escapeHtml(formatNtd(Math.round(yp.totalTouArbitrageNtd)))}</td>
                <td class="num">${
                  result.drEligibility.isActive
                    ? `<span class="${yp.drTierDropped ? 'badge badge-rose' : ''}">${yp.drExecutionRatePct.toFixed(1)}%（${Math.round(yp.drMultiplier * 100)}%）</span>`
                    : '—'
                }</td>
                <td class="num" style="color:#92400e;">${escapeHtml(formatNtd(Math.round(yp.drAnnualDeductionNtd)))}</td>
                <td class="num" style="font-weight:700;color:#0F3D3E;">${escapeHtml(formatNtd(Math.round(yp.totalAnnualSavingsNtd)))}</td>
                <td class="num" style="font-weight:700;color:#047857;">${(yp.cumulativeSavingsNtd / 10000).toFixed(1)}</td>
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `
    : '';

  const traceHtml = uiState.traceOpen
    ? `
      <div class="trace-body tabular-nums">
        <div class="trace-step">
          <div class="trace-step-title">步驟 1｜建議建置容量與首年單次可用交流電量</div>
          <ul>
            <li>公式容量 = ${escapeHtml(formatCapacity(input.contractCapacityKw))} kW × 0.8 × 4 h × 0.9 = <strong>${escapeHtml(formatCapacity(result.formulaCapacityKwh))} kWh</strong>${input.useManualCapacity ? `（手動覆寫採用：${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} kWh）` : ''}</li>
            ${
              input.methodology === 'strict_engineering'
                ? `<li>嚴謹工程口徑：E_dis,AC = ${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} × ${input.dodPct}% × √${input.rtePct}% = <strong>${escapeHtml(formatNtd(result.year1.dischargeEnergyPerCycleKwh, true))} kWh</strong>（4h 平均 <strong>${escapeHtml(formatNtd(result.year1.dischargePower4hKw, true))} kW</strong>）</li>`
                : `<li>業務速算口徑：E_dis,AC = 建議容量 = <strong>${escapeHtml(formatCapacity(result.year1.dischargeEnergyPerCycleKwh))} kWh</strong>（4h 平均 <strong>${escapeHtml(formatNtd(result.year1.dischargePower4hKw, true))} kW</strong>）</li>`
            }
            <li>單次離峰充電向電網購電量：E_chg,AC = ${escapeHtml(formatNtd(result.year1.dischargeEnergyPerCycleKwh, true))} ÷ ${input.rtePct}% = <strong>${escapeHtml(formatNtd(result.year1.chargeEnergyPerCycleKwh, true))} kWh</strong>（往返效率無重複扣損）</li>
          </ul>
        </div>

        <div class="trace-step">
          <div class="trace-step-title">步驟 2｜時間電價套利（${escapeHtml(tariff.shortLabel)}・${escapeHtml(calendar.label)}・全年 250 套利工作日）</div>
          <ul>
            <li>夏月淨價差（5/16–10/15，${result.summerWorkdays} 日）：${tariff.energyCharges.summer.peak} − (${tariff.energyCharges.summer.offPeak} ÷ ${input.rtePct}%) = <strong>${result.summerNetSpread.toFixed(4)} 元/度</strong> → 夏月淨套利 = <strong>${escapeHtml(formatNtd(Math.round(result.year1.summerNetArbitrageNtd)))} 元</strong></li>
            <li>非夏月淨價差（10/16–5/15，${result.nonSummerWorkdays} 日 × ${input.nonSummerCyclesPerDay} 次/日）：${tariff.energyCharges.nonSummer.semiPeak} − (${tariff.energyCharges.nonSummer.offPeak} ÷ ${input.rtePct}%) = <strong>${result.nonSummerNetSpread.toFixed(4)} 元/度</strong> → 非夏月淨套利 = <strong>${escapeHtml(formatNtd(Math.round(result.year1.nonSummerNetArbitrageNtd)))} 元</strong></li>
            <li style="color:#64748b;">週六不套利驗證：夏月週六淨價差 ${result.saturdaySummerNetSpread.toFixed(2)} 元/度、非夏月週六 ${result.saturdayNonSummerNetSpread.toFixed(2)} 元/度（皆為負值必虧損）。</li>
          </ul>
        </div>

        <div class="trace-step">
          <div class="trace-step-title" style="color:#92400e;">步驟 3｜日選時段型（4 小時，16:00–20:00）官方第五條算式</div>
          ${
            result.drEligibility.isActive
              ? `
            <ul>
              <li>約定抑低契約容量 P_DR = <strong>${escapeHtml(formatNtd(result.drEligibility.appliedContractKw))} kW</strong>；首年實際抑低功率 = <strong>${escapeHtml(formatNtd(result.year1.drActualCurtailmentKw, true))} kW</strong></li>
              <li>當日執行率 x = min(round₁(${escapeHtml(formatNtd(result.year1.drActualCurtailmentKw, true))} ÷ ${escapeHtml(formatNtd(result.drEligibility.appliedContractKw))} × 100%), 120%) = <strong>${result.year1.drExecutionRatePct.toFixed(1)}%</strong> → 扣減比率 R(x) = <strong>${Math.round(result.year1.drMultiplier * 100)}%</strong>（等效 ${result.year1.drEffectiveRatePerKwh.toFixed(3)} 元/度）</li>
              <li>單日扣減 = ${escapeHtml(formatNtd(result.drEligibility.appliedContractKw))} × ${result.year1.drExecutionRatePct.toFixed(1)}% × 4 × 1.84 × ${Math.round(result.year1.drMultiplier * 100)}% = <strong>${escapeHtml(formatNtd(result.year1.drDailyDeductionNtd, true))} 元/日</strong></li>
              <li>年度扣減（選定 ${result.drEligibility.selectedDays} 執行日：夏月重疊 ${result.drEligibility.selectedSummerOverlapDays} 日＋非夏月重疊 ${result.drEligibility.selectedNonSummerOverlapDays} 日）= <strong>${escapeHtml(formatNtd(Math.round(result.year1.drAnnualDeductionNtd)))} 元/年</strong>（無基本電費扣減、無罰款）</li>
            </ul>
          `
              : `<p style="color:#475569;">${escapeHtml(result.drEligibility.disabledReason || '')}</p>`
          }
        </div>
      </div>
    `
    : '';

  const advisoriesHtml = advisories
    .map((adv) => {
      const cls = `advisory-${adv.severity}`;
      const iconName =
        adv.severity === 'critical' || adv.severity === 'warning'
          ? 'alert'
          : adv.severity === 'positive'
            ? 'check-circle'
            : 'info';
      const iconColor =
        adv.severity === 'critical'
          ? '#dc2626'
          : adv.severity === 'warning'
            ? '#d97706'
            : adv.severity === 'positive'
              ? '#059669'
              : '#0F3D3E';
      return `
        <div class="advisory-card ${cls}">
          <span style="color:${iconColor};flex-shrink:0;margin-top:2px;">${iconSvg(iconName, 16)}</span>
          <div>
            <div style="font-weight:700;color:#0f172a;">${escapeHtml(adv.title)}</div>
            <p style="margin-top:3px;color:#334155;">${escapeHtml(adv.detail)}</p>
            <div class="advisory-tip">建議對策：${escapeHtml(adv.actionTip)}</div>
          </div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="stack-lg">
      <!-- 4 Executive KPI Cards -->
      <section class="kpi-grid" aria-label="核心評估指標">
        <div class="kpi-card">
          <div class="kpi-head">
            <span>建議建置容量</span>
            <span style="color:#0F3D3E;">${iconSvg('battery', 16)}</span>
          </div>
          <div class="kpi-val tabular-nums">${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} <span class="kpi-unit">kWh</span></div>
          <div class="kpi-foot tabular-nums">
            首年單次可用放電 ${escapeHtml(formatNtd(result.year1.dischargeEnergyPerCycleKwh, true))} kWh（4h ${escapeHtml(formatNtd(result.year1.dischargePower4hKw, true))} kW）
          </div>
        </div>

        <div class="kpi-card kpi-card-hero">
          <div class="kpi-head">
            <span>首年預估總電費節省</span>
            <span style="color:#fcd34d;">${iconSvg('trending', 16)}</span>
          </div>
          <div class="kpi-val tabular-nums">${escapeHtml(formatWanNtd(result.year1.totalAnnualSavingsNtd, 1))}</div>
          <div class="kpi-foot tabular-nums">
            10 年累計預估 <strong>${escapeHtml(formatWanNtd(result.tenYearTotals.totalSavingsNtd, 0))}</strong>（含 SOH 衰減）
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-head">
            <span>時間電價套利（首年淨利）</span>
            <span class="badge badge-brand">250 工作日</span>
          </div>
          <div class="kpi-val kpi-val-brand tabular-nums">${escapeHtml(formatWanNtd(result.year1.totalTouArbitrageNtd, 1))}</div>
          <div class="kpi-foot tabular-nums">
            夏月 ${escapeHtml(formatWanNtd(result.year1.summerNetArbitrageNtd, 1))} ＋ 非夏月 ${escapeHtml(formatWanNtd(result.year1.nonSummerNetArbitrageNtd, 1))}
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-head">
            <span>日選 4h DR 回饋（首年）</span>
            <span class="badge ${result.drEligibility.isActive ? 'badge-amber' : 'badge-slate'}">${result.drEligibility.isActive ? `${result.drEligibility.selectedDays} 執行日` : '未啟用'}</span>
          </div>
          <div class="kpi-val kpi-val-amber tabular-nums">${escapeHtml(formatWanNtd(result.year1.drAnnualDeductionNtd, 1))}</div>
          <div class="kpi-foot tabular-nums">
            ${
              result.drEligibility.isActive
                ? `約定 ${escapeHtml(formatNtd(result.drEligibility.appliedContractKw))} kW・執行率 ${result.year1.drExecutionRatePct.toFixed(1)}%（${result.year1.drEffectiveRatePerKwh.toFixed(3)} 元/度）`
                : escapeHtml(result.drEligibility.disabledReason || '')
            }
          </div>
        </div>
      </section>

      <!-- Quick Scenario Comparison Strip -->
      <section class="compare-grid" aria-label="情境快速並排對比">
        <div class="card card-pad">
          <div class="card-header" style="margin-bottom:10px;">
            <div class="field-label" style="font-size:12.5px;">${iconSvg('compare', 14)} 情境對比：純電價套利 vs 疊加日選 4h DR</div>
            ${
              result.drEligibility.meetsRegularContractMin100Kw
                ? `<button type="button" id="btn-quick-toggle-dr" class="btn-link">${input.drEnabled ? '切回純套利檢視' : '立即開啟 DR 疊加'}</button>`
                : ''
            }
          </div>
          <div class="compare-pair">
            <div class="compare-tile ${!result.drEligibility.isActive ? 'is-active-brand' : ''}">
              <div class="compare-tile-title"><span>僅時間電價套利</span></div>
              <div class="compare-tile-val tabular-nums">${escapeHtml(formatWanNtd(touOnly.year1.totalAnnualSavingsNtd, 1))}<span style="font-size:11px;font-weight:500;color:#64748b;"> /首年</span></div>
              <div class="compare-tile-sub tabular-nums">10 年累計 ${escapeHtml(formatWanNtd(touOnly.tenYearTotals.totalSavingsNtd, 0))}</div>
            </div>
            <div class="compare-tile ${result.drEligibility.isActive ? 'is-active-amber' : ''}">
              <div class="compare-tile-title">
                <span style="color:#92400e;">套利＋日選 4h DR</span>
                ${drGainY1 > 0 ? `<span class="badge badge-amber tabular-nums">+${drGainPct.toFixed(1)}%</span>` : ''}
              </div>
              <div class="compare-tile-val tabular-nums" style="color:#92400e;">${escapeHtml(formatWanNtd(touPlusDr.year1.totalAnnualSavingsNtd, 1))}<span style="font-size:11px;font-weight:500;color:#92400e;"> /首年</span></div>
              <div class="compare-tile-sub tabular-nums">
                ${drGainY1 > 0 ? `首年多省 +${escapeHtml(formatWanNtd(drGainY1, 1))}（10年 +${escapeHtml(formatWanNtd(touPlusDr.tenYearTotals.totalDrDeductionNtd, 0))}）` : '須經常契約 ≥ 100 kW 且抑低 ≥ 20 kW'}
              </div>
            </div>
          </div>
        </div>

        <div class="card card-pad">
          <div class="card-header" style="margin-bottom:10px;">
            <div class="field-label" style="font-size:12.5px;">${iconSvg('compare', 14)} 班別對比：兩班制 (1.0次) vs 三班制 (1.75次)</div>
            <button type="button" id="btn-quick-toggle-shift" class="btn-link">切換至${input.shiftType === 'two_shift' ? '三班制' : '兩班制'}</button>
          </div>
          <div class="compare-pair">
            <div class="compare-tile ${input.shiftType === 'two_shift' ? 'is-active-brand' : ''}">
              <div class="compare-tile-title"><span>兩班制（1.0 次・2.0%衰減）</span></div>
              <div class="compare-tile-val tabular-nums">${escapeHtml(formatWanNtd(twoShift.year1.totalAnnualSavingsNtd, 1))}<span style="font-size:11px;font-weight:500;color:#64748b;"> /首年</span></div>
              <div class="compare-tile-sub tabular-nums">10 年累計 ${escapeHtml(formatWanNtd(twoShift.tenYearTotals.totalSavingsNtd, 0))}</div>
            </div>
            <div class="compare-tile ${input.shiftType === 'three_shift' ? 'is-active-brand' : ''}">
              <div class="compare-tile-title">
                <span>三班制（1.75 次・2.5%衰減）</span>
                ${shiftDiffY1 > 0 ? `<span class="badge badge-emerald tabular-nums">+${escapeHtml(formatWanNtd(shiftDiffY1, 1))}/年</span>` : ''}
              </div>
              <div class="compare-tile-val tabular-nums" style="color:#0F3D3E;">${escapeHtml(formatWanNtd(threeShift.year1.totalAnnualSavingsNtd, 1))}<span style="font-size:11px;font-weight:500;color:#64748b;"> /首年</span></div>
              <div class="compare-tile-sub tabular-nums">10 年累計 ${escapeHtml(formatWanNtd(threeShift.tenYearTotals.totalSavingsNtd, 0))}（較兩班 ${shiftDiff10Y >= 0 ? '+' : ''}${escapeHtml(formatWanNtd(shiftDiff10Y, 0))}）</div>
            </div>
          </div>
        </div>
      </section>

      <!-- Chart 1: Annual Breakdown -->
      <section class="card card-pad">
        <div class="card-header">
          <div>
            <h3 class="card-title">圖表 1｜年度電費節省結構拆解</h3>
            <p class="card-subtitle">嚴格區分夏月尖峰套利、非夏月半尖峰套利與日選 4h DR 回饋（週六扣 RTE 必虧損不計套利）</p>
          </div>
          <button type="button" data-goto-tab="proposal" class="btn btn-brand-soft btn-sm">
            ${iconSvg('file-text', 14)} 預覽 A4 客戶提案簡報
          </button>
        </div>
        ${renderAnnualBreakdownChart(result, false)}
      </section>

      <!-- Chart 2: 24h Schedule -->
      <section class="card card-pad">
        <div class="card-header" style="margin-bottom:10px;">
          <div>
            <h3 class="card-title">圖表 2｜24 小時充放電排程與台電三段式電價時段圖</h3>
            <p class="card-subtitle">切換夏月、非夏月與「4 月 CBL 保護排程」，直觀呈現高價放電、離峰充電與 16:00–20:00 日選 4h 視窗</p>
          </div>
        </div>
        <div id="schedule-chart-slot">${renderSchedule24hChart(result, uiState.scheduleMode, false)}</div>
      </section>

      <!-- Chart 3: 10-Year Trend -->
      <section class="card card-pad">
        <div class="card-header">
          <div>
            <h3 class="card-title">圖表 3｜10 年期逐年收益、累計節費與電池 SOH 衰減趨勢</h3>
            <p class="card-subtitle">每年可用電量乘以 (1 − ${input.annualDegradationPct}%)^(t−1)，同步反映在套利電量與 DR 執行率階梯變化</p>
          </div>
          <button type="button" id="toggle-year-table" class="btn btn-subtle btn-sm">
            ${uiState.yearTableOpen ? '收合逐年明細表' : '展開 10 年逐年明細表'}
            ${iconSvg(uiState.yearTableOpen ? 'chevron-up' : 'chevron-down', 14)}
          </button>
        </div>
        ${renderTenYearTrendChart(result, false)}
        ${yearTableHtml}
      </section>

      <!-- Glass-Box Auditable Trace -->
      <section class="card">
        <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px 20px;">
          <button type="button" id="toggle-glass-box" style="background:none;border:none;padding:0;cursor:pointer;display:flex;align-items:center;gap:8px;font-size:14px;font-weight:700;color:#0f172a;">
            <span>玻璃盒計算明細（逐步公式與真實數值驗算）</span>
            ${iconSvg(uiState.traceOpen ? 'chevron-up' : 'chevron-down', 16)}
          </button>
          <button type="button" id="btn-copy-summary" class="btn btn-subtle btn-sm">
            ${uiState.copiedSummary ? `${iconSvg('check', 14)} 已複製文字摘要` : `${iconSvg('copy', 14)} 一鍵複製文字摘要`}
          </button>
        </div>
        ${traceHtml}
      </section>

      <!-- Practical Advisories -->
      <section class="card card-pad">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:7px;">
            <span style="color:#0F3D3E;">${iconSvg('shield', 16)}</span>
            <h3 class="card-title">實務風險提醒與法規檢核（依您當前輸入動態診斷）</h3>
          </div>
        </div>
        <div class="advisory-grid">${advisoriesHtml}</div>
      </section>
    </div>
  `;
}
