import {
  CALENDAR_DATA,
  DR_DAILY_PROGRAM,
  ENGINEERING_DEFAULTS,
  FACTORY_PRESETS,
  MOEA_SUBSIDY_INFO,
  TARIFF_PLANS,
} from '../data/taipowerData.ts';
import {
  formatCapacity,
  formatNtd,
  formatWanNtd,
  type CalculatorInput,
  type CalculatorResult,
} from '../engine/calculator.ts';
import { escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';

export interface PanelOpenState {
  advancedOpen: boolean;
  financeOpen: boolean;
}

export function renderContractAlert(input: CalculatorInput): string {
  if (input.contractCapacityKw >= DR_DAILY_PROGRAM.minRegularContractKw) {
    return '';
  }
  return `
    <div role="alert" class="alert-inline">
      <span style="flex-shrink:0;margin-top:1px;">${iconSvg('alert', 16)}</span>
      <div>
        <strong>未達台電日選時段型申請門檻</strong>
        <p style="margin-top:2px;">依台電規定，日選時段型須為經常契約容量 <strong>≥ 100 kW</strong> 之（特）高壓用戶；系統已自動停用 DR 電費扣減。</p>
      </div>
    </div>
  `;
}

export function renderFormulaSummaryInner(input: CalculatorInput, result: CalculatorResult): string {
  const primaryCabinet = result.cabinetEquivalents[0];
  const container4Mwh = result.cabinetEquivalents[2];
  const cab = result.effectiveCapacityKwh >= 3500 ? container4Mwh : primaryCabinet;
  return `
    <div class="formula-box-head">
      <span class="field-label" style="color:#0F3D3E;">${iconSvg('calculator', 14)} 5. 建議建置容量 (kWh)</span>
      <span class="formula-big-val tabular-nums">${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} <span class="formula-big-unit">kWh</span></span>
    </div>
    <div class="formula-detail-card tabular-nums">
      <div style="font-size:11px;color:#64748b;">建議公式：契約容量 × 0.8 × 4 × 0.9</div>
      <div style="margin-top:2px;font-weight:700;color:#0f172a;">
        ${escapeHtml(formatCapacity(input.contractCapacityKw))} × 0.8 × 4 × 0.9 = <span style="color:#0F3D3E;">${escapeHtml(formatCapacity(result.formulaCapacityKwh))} kWh</span>
      </div>
      <div class="formula-meta-row">
        <span>4h 額定功率：${escapeHtml(formatNtd(result.nominalPower4hKw, true))} kW</span>
        <span>參考櫃數：約 ${cab.units} 座（${escapeHtml(cab.specLabel)}）</span>
      </div>
    </div>
  `;
}

export function renderAdvancedSummaryPills(input: CalculatorInput, result: CalculatorResult): string {
  return `
    <span class="pill">${input.methodology === 'strict_engineering' ? '嚴謹工程口徑' : '業務速算口徑'}</span>
    <span class="pill">DoD ${input.dodPct}%</span>
    <span class="pill">RTE ${input.rtePct}%</span>
    <span class="pill">${input.calendarYear} 年</span>
    <span class="pill">非夏月 ${input.nonSummerCyclesPerDay} 次</span>
    <span class="pill pill-amber">DR ${result.drEligibility.isActive ? `${result.drEligibility.selectedDays}日` : '停用'}</span>
  `;
}

export function renderDrSubControls(input: CalculatorInput, result: CalculatorResult): string {
  if (!input.drEnabled || !result.drEligibility.meetsRegularContractMin100Kw) {
    return '';
  }
  const calendar = CALENDAR_DATA[input.calendarYear];
  const drMonthsHtml = calendar.drMonths
    .map((m) => {
      const checked = input.drSelectedMonths.includes(m.month);
      return `<button type="button" data-dr-month="${m.month}" class="chip-btn chip-btn-amber tabular-nums ${checked ? 'is-active' : ''}">${escapeHtml(m.label)} (${m.executionDays}日)</button>`;
    })
    .join('');

  return `
    <div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;gap:6px;flex-wrap:wrap;">
        <strong style="color:#334155;">參與月份（合計 <span id="dr-selected-days-label">${result.drEligibility.selectedDays}</span> 執行日）</strong>
        <div style="display:flex;gap:5px;">
          <button type="button" data-dr-preset="full" class="btn btn-outline btn-xs">5–10 月 (125日)</button>
          <button type="button" data-dr-preset="core" class="btn btn-outline btn-xs">6–9 月 (85日)</button>
        </div>
      </div>
      <div class="month-grid">${drMonthsHtml}</div>
    </div>

    <div>
      <label for="select-dr-scenario" style="display:block;font-weight:700;color:#334155;margin-bottom:4px;">DR 執行率與約定策略情境</label>
      <select id="select-dr-scenario" class="select-control" style="font-size:12px;padding:6px 9px;">
        <option value="golden_95" ${input.drScenario === 'golden_95' ? 'selected' : ''}>黃金策略（約定 89% 出力，≥95% 享 120%＝2.208 元/度）</option>
        <option value="steady_80" ${input.drScenario === 'steady_80' ? 'selected' : ''}>穩健保守（80%–94.9%，享 100%＝1.840 元/度）</option>
        <option value="reduced_60" ${input.drScenario === 'reduced_60' ? 'selected' : ''}>折減保守（60%–79.9%，享 80%＝1.472 元/度）</option>
      </select>
    </div>

    <div class="golden-subbox">
      <div style="display:flex;justify-content:space-between;font-size:11px;">
        <span style="color:#475569;">黃金約定抑低契約建議（89%）</span>
        <strong id="val-golden-dr-kw" class="tabular-nums" style="color:#0F3D3E;">
          ${result.drEligibility.goldenRecommendedContractKw > 0 ? `${escapeHtml(formatCapacity(result.drEligibility.goldenRecommendedContractKw))} kW` : '未達 20 kW 門檻'}
        </strong>
      </div>
      <div style="display:flex;align-items:center;gap:8px;margin-top:7px;">
        <label for="input-custom-dr-kw" style="font-size:11px;color:#475569;">自訂約定 kW：</label>
        <input id="input-custom-dr-kw" type="number" min="20" max="${input.contractCapacityKw}" placeholder="${result.drEligibility.appliedContractKw}" value="${input.customDrContractKw ?? ''}" class="proposal-input tabular-nums" style="width:92px;font-weight:700;" />
        <span id="btn-reset-custom-dr-slot">${input.customDrContractKw !== null ? `<button type="button" id="btn-reset-custom-dr" class="btn-link">還原</button>` : ''}</span>
      </div>
    </div>
  `;
}

export function renderFinanceSubtitleText(input: CalculatorInput): string {
  if (input.capexUnitPricePerKwh !== null && input.capexUnitPricePerKwh > 0) {
    return `已填入 ${formatNtd(input.capexUnitPricePerKwh)} 元/kWh${input.includeMoeaSubsidy ? '（含能源署補助）' : ''}`;
  }
  return '預設留空（絕不編造單價），有報價時填入即可試算回收期';
}

export function renderFinancePreview(result: CalculatorResult): string {
  if (!result.finance) return '';
  const f = result.finance;
  return `
    <div class="finance-dark-card tabular-nums">
      <div class="finance-row"><span style="color:#94a3b8;">預估總建置費</span><span>${escapeHtml(formatWanNtd(f.grossCapexNtd, 1))}</span></div>
      ${f.includeMoeaSubsidy ? `<div class="finance-row" style="color:#6ee7b7;"><span>能源署補助試算</span><span>−${escapeHtml(formatWanNtd(f.moeaSubsidyNtd, 1))}</span></div>` : ''}
      <div class="finance-row finance-row-divider"><span>預估淨投入成本</span><span>${escapeHtml(formatWanNtd(f.netCapexNtd, 1))}</span></div>
      <div class="finance-row" style="padding-top:3px;">
        <span style="color:#94a3b8;">靜態回收／含衰減回收</span>
        <strong style="color:#fcd34d;">${f.simplePaybackYears !== null ? `${f.simplePaybackYears.toFixed(1)} 年` : '—'} / ${f.degradedPaybackYears !== null ? `${f.degradedPaybackYears.toFixed(1)} 年` : '> 10 年'}</strong>
      </div>
      <div class="finance-row">
        <span style="color:#94a3b8;">10 年淨現金流</span>
        <strong style="color:${f.tenYearNetCashFlowNtd >= 0 ? '#6ee7b7' : '#fda4af'};">${f.tenYearNetCashFlowNtd >= 0 ? '+' : ''}${escapeHtml(formatWanNtd(f.tenYearNetCashFlowNtd, 1))}</strong>
      </div>
    </div>
  `;
}

export function renderInputPanel(
  input: CalculatorInput,
  result: CalculatorResult,
  openState: PanelOpenState
): string {
  const tariff = TARIFF_PLANS[input.voltageType];

  const presetsHtml = FACTORY_PRESETS.map((p) => {
    const matched =
      input.contractCapacityKw === p.contractCapacityKw &&
      input.voltageType === p.voltageType &&
      input.shiftType === p.shiftType;
    return `
      <button type="button" id="preset-${p.id}" data-preset="${p.id}" class="preset-btn ${matched ? 'is-active' : ''}">
        <strong>${escapeHtml(p.name)}</strong>
        <span class="tabular-nums">${escapeHtml(p.badge)}</span>
      </button>
    `;
  }).join('');

  const quickKwHtml = ENGINEERING_DEFAULTS.contractQuickOptions
    .map(
      (kw) =>
        `<button type="button" id="quick-kw-${kw}" data-quick-kw="${kw}" class="chip-btn tabular-nums ${input.contractCapacityKw === kw ? 'is-active' : ''}">${kw.toLocaleString()}</button>`
    )
    .join('');

  return `
    <aside class="stack-md">
      <!-- Core 30-second Sales Input Card -->
      <section class="card card-pad" aria-label="核心業務參數輸入">
        <div class="section-divider-head">
          <div>
            <h2 style="font-size:15.5px;font-weight:800;color:#0f172a;">客戶場域快速輸入</h2>
            <p style="font-size:11.5px;color:#64748b;margin-top:2px;">5 欄核心資訊，30 秒即時試算電價套利與日選 4h 回饋</p>
          </div>
          <span class="badge badge-brand">即時重算</span>
        </div>

        <div class="preset-group">
          <div class="preset-label">${iconSvg('sparkles', 13)} 台灣典型工廠情境快速帶入</div>
          ${presetsHtml}
        </div>

        <div class="field-group">
          <!-- (1) 公司行號 -->
          <div>
            <div class="field-label-row">
              <label for="input-company-name" class="field-label">${iconSvg('building', 14)} 1. 公司行號（提案抬頭）</label>
            </div>
            <input
              id="input-company-name"
              type="text"
              class="input-control"
              value="${escapeHtml(input.companyName)}"
              placeholder="輸入客戶公司名稱，將同步帶入列印提案頁"
            />
          </div>

          <!-- (2) 契約容量 -->
          <div>
            <div class="field-label-row">
              <label for="input-contract-kw" class="field-label">${iconSvg('zap', 14)} 2. 經常契約容量 (kW)</label>
              <span class="field-hint">DR 門檻 ≥ 100 kW</span>
            </div>
            <div class="input-with-unit">
              <input
                id="input-contract-kw"
                type="number"
                min="0"
                max="500000"
                step="50"
                class="input-control tabular-nums"
                value="${input.contractCapacityKw === 0 ? '' : input.contractCapacityKw}"
              />
              <span class="input-unit">kW</span>
            </div>
            <div class="quick-kw-grid">${quickKwHtml}</div>
            <div id="contract-alert-slot">${renderContractAlert(input)}</div>
          </div>

          <!-- (3) 用電形式 -->
          <div>
            <div class="field-label-row">
              <label for="select-voltage-type" class="field-label">3. 用電形式（台電 114/10/01 固定尖峰）</label>
            </div>
            <select id="select-voltage-type" class="select-control">
              <option value="high_voltage" ${input.voltageType === 'high_voltage' ? 'selected' : ''}>高壓三段（11.4 / 22.8 kV）</option>
              <option value="extra_high_voltage" ${input.voltageType === 'extra_high_voltage' ? 'selected' : ''}>特高壓三段（69 / 161 / 345 kV）</option>
            </select>
            <div class="micro-note tabular-nums rate-preview-row">
              <span>夏月(5/16–10/15)：尖峰 <strong>${tariff.energyCharges.summer.peak}</strong> / 離峰 <strong>${tariff.energyCharges.summer.offPeak}</strong> 元</span>
              <span>非夏月：半尖峰 <strong>${tariff.energyCharges.nonSummer.semiPeak}</strong> / 離峰 <strong>${tariff.energyCharges.nonSummer.offPeak}</strong> 元</span>
            </div>
          </div>

          <!-- (4) 工作型態 -->
          <div>
            <div class="field-label-row">
              <label for="select-shift-type" class="field-label">4. 工廠工作型態</label>
            </div>
            <select id="select-shift-type" class="select-control">
              <option value="two_shift" ${input.shiftType === 'two_shift' ? 'selected' : ''}>兩班制（約 16 小時／日，預設非夏月 1 充 1 放）</option>
              <option value="three_shift" ${input.shiftType === 'three_shift' ? 'selected' : ''}>三班制（24 小時連續生產，預設非夏月午間補電 1.75 充放）</option>
            </select>
            <div class="micro-note">
              ${
                input.shiftType === 'two_shift'
                  ? '<strong>兩班制連動：</strong>預設非夏月 1.0 次/日、年衰減 2.0%；深夜離峰充電裕度極佳，實務須檢核晚班收班前 16–20 負載防逆流。'
                  : '<strong>三班制連動：</strong>預設非夏月啟用 11:00–14:00 午間 3h 補電（4h 系統上限 1.75 次/日、年衰減 2.5%）；深夜高基載充電須申設 0.5 倍免費離峰契約並檢核變壓器上限。'
              }
            </div>
          </div>

          <!-- (5) 建議建置容量 -->
          <div class="formula-box">
            <div id="formula-summary-box">${renderFormulaSummaryInner(input, result)}</div>
            <div class="checkbox-row">
              <label class="checkbox-label">
                <input id="checkbox-manual-capacity" type="checkbox" ${input.useManualCapacity ? 'checked' : ''} />
                手動覆寫建置容量
              </label>
              ${
                input.useManualCapacity
                  ? `<button type="button" id="btn-restore-formula" class="btn-link">${iconSvg('rotate', 12)} 還原公式</button>`
                  : ''
              }
            </div>
            ${
              input.useManualCapacity
                ? `
                  <div class="input-with-unit" style="margin-top:8px;">
                    <input
                      id="input-manual-capacity-kwh"
                      type="number"
                      min="10"
                      step="50"
                      class="input-control tabular-nums"
                      value="${input.manualCapacityKwh ?? ''}"
                    />
                    <span class="input-unit">kWh</span>
                  </div>
                `
                : ''
            }
          </div>
          <!-- Quick Save Case CTA -->
          <div class="input-save-cta">
            <button type="button" id="btn-open-save-modal-panel" class="btn btn-primary" style="width:100%;">
              ${iconSvg('save', 14)} 儲存此試算案件至資料庫
            </button>
          </div>
        </div>
      </section>

      <!-- Collapsible Drawer 1: Advanced Engineering & DR -->
      <section class="card">
        <button type="button" id="toggle-advanced-params" class="drawer-toggle" aria-expanded="${openState.advancedOpen}">
          <div style="min-width:0;">
            <div class="drawer-title">${iconSvg('sliders', 14)} 進階工程與 DR 參數設定</div>
            <div id="advanced-summary-pills" class="pill-list tabular-nums">${renderAdvancedSummaryPills(input, result)}</div>
          </div>
          <span>${iconSvg(openState.advancedOpen ? 'chevron-up' : 'chevron-down', 16)}</span>
        </button>

        ${
          openState.advancedOpen
            ? `
          <div class="drawer-body">
            <!-- Methodology Switch -->
            <div>
              <div style="font-weight:700;color:#334155;margin-bottom:6px;">容量與放電計算口徑</div>
              <div class="method-grid">
                <button type="button" id="methodology-strict_engineering" data-methodology="strict_engineering" class="method-card ${input.methodology === 'strict_engineering' ? 'is-active' : ''}">
                  <div class="method-card-title">嚴謹工程口徑（預設）</div>
                  <div class="method-card-desc">視建議容量為名目 DC，套用 DoD × √RTE</div>
                </button>
                <button type="button" id="methodology-sales_quick" data-methodology="sales_quick" class="method-card ${input.methodology === 'sales_quick' ? 'is-active' : ''}">
                  <div class="method-card-title">業務速算口徑</div>
                  <div class="method-card-desc">視公式 ×0.9 已含可用率，充電仍扣 RTE</div>
                </button>
              </div>
            </div>

            <!-- DoD & RTE -->
            <div class="two-col">
              <div>
                <div class="field-label-row">
                  <label for="range-dod" style="font-weight:700;color:#334155;">放電深度 DoD</label>
                  <strong id="val-dod" class="tabular-nums" style="color:#0F3D3E;">${input.dodPct}%</strong>
                </div>
                <input id="range-dod" type="range" class="range-input" min="${ENGINEERING_DEFAULTS.minDodPct}" max="${ENGINEERING_DEFAULTS.maxDodPct}" step="1" value="${input.dodPct}" ${input.methodology === 'sales_quick' ? 'disabled' : ''} />
                <div class="field-hint">${input.methodology === 'sales_quick' ? '速算口徑已由 ×0.9 概括' : 'LFP 純套利主流 90%'}</div>
              </div>
              <div>
                <div class="field-label-row">
                  <label for="range-rte" style="font-weight:700;color:#334155;">AC-AC RTE</label>
                  <strong id="val-rte" class="tabular-nums" style="color:#0F3D3E;">${input.rtePct}%</strong>
                </div>
                <input id="range-rte" type="range" class="range-input" min="${ENGINEERING_DEFAULTS.minRtePct}" max="${ENGINEERING_DEFAULTS.maxRtePct}" step="1" value="${input.rtePct}" />
                <div class="field-hint">含輔機實測 84–88%（NREL 85%）</div>
              </div>
            </div>

            <!-- Calendar Year & Non-Summer Cycles -->
            <div class="two-col">
              <div>
                <div style="font-weight:700;color:#334155;margin-bottom:5px;">基準日曆年度</div>
                <div class="two-col" style="gap:5px;">
                  <button type="button" data-calendar-year="2026" class="chip-btn tabular-nums ${input.calendarYear === 2026 ? 'is-active' : ''}">2026 (115年)</button>
                  <button type="button" data-calendar-year="2027" class="chip-btn tabular-nums ${input.calendarYear === 2027 ? 'is-active' : ''}">2027 (116年)</button>
                </div>
              </div>
              <div>
                <div style="font-weight:700;color:#334155;margin-bottom:5px;">非夏月每日循環</div>
                <div class="two-col" style="gap:5px;">
                  <button type="button" data-ns-cycles="1" class="chip-btn tabular-nums ${input.nonSummerCyclesPerDay === 1.0 ? 'is-active' : ''}">1.0 次/日</button>
                  <button type="button" data-ns-cycles="1.75" class="chip-btn tabular-nums ${input.nonSummerCyclesPerDay === 1.75 ? 'is-active' : ''}">1.75 次/日</button>
                </div>
              </div>
            </div>

            <!-- Annual Degradation -->
            <div>
              <div class="field-label-row">
                <label for="range-degradation" style="font-weight:700;color:#334155;">電池年衰減率（SOH Annual Fade）</label>
                <strong id="val-degradation" class="tabular-nums" style="color:#0F3D3E;">${input.annualDegradationPct.toFixed(1)}% / 年</strong>
              </div>
              <input id="range-degradation" type="range" class="range-input" min="${ENGINEERING_DEFAULTS.minDegradationPct}" max="${ENGINEERING_DEFAULTS.maxDegradationPct}" step="0.1" value="${input.annualDegradationPct}" />
              <div style="display:flex;justify-content:space-between;font-size:10.5px;color:#64748b;">
                <span>1 充 1 放基準 2.0%/年</span>
                <span>午間補電基準 2.5%/年</span>
              </div>
            </div>

            <!-- DR 4h Settings -->
            <div class="dr-panel-box">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <label class="checkbox-label" style="font-weight:700;color:#0f172a;">
                  <input id="checkbox-dr-enabled" type="checkbox" ${input.drEnabled ? 'checked' : ''} ${!result.drEligibility.meetsRegularContractMin100Kw ? 'disabled' : ''} />
                  啟用台電日選時段型（4h，16–20）
                </label>
                <span class="badge badge-amber tabular-nums">1.84 元/度起</span>
              </div>
              <div id="dr-subcontrols-slot" class="stack-sm">${renderDrSubControls(input, result)}</div>
            </div>

            <button type="button" id="btn-reset-advanced" class="btn btn-subtle" style="width:100%;">
              ${iconSvg('rotate', 14)} 一鍵還原預設工程參數
            </button>
          </div>
        `
            : ''
        }
      </section>

      <!-- Collapsible Drawer 2: Optional Sales Quote (Blank by default!) -->
      <section class="card">
        <button type="button" id="toggle-finance-card" class="drawer-toggle" aria-expanded="${openState.financeOpen}">
          <div>
            <div class="drawer-title">${iconSvg('wallet', 14)} 選配：業務自填報價回收試算</div>
            <div id="finance-drawer-subtitle" style="font-size:11px;color:#64748b;margin-top:2px;">
              ${escapeHtml(renderFinanceSubtitleText(input))}
            </div>
          </div>
          <span>${iconSvg(openState.financeOpen ? 'chevron-up' : 'chevron-down', 16)}</span>
        </button>

        ${
          openState.financeOpen
            ? `
          <div class="drawer-body">
            <div class="micro-note" style="margin-top:0;">
              本工具不內建未查證市場單價。若您已有專案設備報價，請於下方自行填入每 kWh 建置單價，系統將即時計算靜態與含衰減回收年限；留空則純粹呈現電費節費效益。
            </div>
            <div>
              <div class="field-label-row">
                <label for="input-capex-unit" style="font-weight:700;color:#334155;">業務報價建置單價（元／kWh）</label>
                <span id="btn-clear-capex-slot">${input.capexUnitPricePerKwh !== null && input.capexUnitPricePerKwh > 0 ? `<button type="button" id="btn-clear-capex" class="btn-link btn-link-danger">清除報價</button>` : ''}</span>
              </div>
              <div class="input-with-unit">
                <input
                  id="input-capex-unit"
                  type="number"
                  min="0"
                  step="500"
                  placeholder="留空（由業務自行填入，元/kWh）"
                  value="${input.capexUnitPricePerKwh ?? ''}"
                  class="input-control tabular-nums"
                  style="font-size:13.5px;padding-right:64px;"
                />
                <span class="input-unit">元/kWh</span>
              </div>
            </div>

            <div class="subsidy-box">
              <label class="checkbox-label" style="align-items:flex-start;">
                <input id="checkbox-moea-subsidy" type="checkbox" ${input.includeMoeaSubsidy ? 'checked' : ''} ${input.capexUnitPricePerKwh === null || input.capexUnitPricePerKwh <= 0 ? 'disabled' : ''} style="margin-top:2px;" />
                <div>
                  <strong style="color:#065f46;">納入經濟部能源署產業儲能補助試算</strong>
                  <p style="margin-top:2px;color:#475569;font-size:11px;line-height:1.45;">
                    每 MWh 補助 500 萬元，單一對象上限 10 MWh（5,000 萬元）且最高不超過建置費 50%。
                  </p>
                  <a href="${MOEA_SUBSIDY_INFO.sourceUrl}" target="_blank" rel="noreferrer" class="btn-link" style="margin-top:4px;color:#065f46;">
                    查閱能源署官方懶人包 ${iconSvg('external', 11)}
                  </a>
                </div>
              </label>
            </div>

            <div id="finance-preview-slot">${renderFinancePreview(result)}</div>
          </div>
        `
            : ''
        }
      </section>
    </aside>
  `;
}
