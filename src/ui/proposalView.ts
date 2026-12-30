import {
  CALENDAR_DATA,
  DR_DAILY_PROGRAM,
  TARIFF_METADATA,
  TARIFF_PLANS,
} from '../data/taipowerData.ts';
import {
  formatCapacity,
  formatNtd,
  formatWanNtd,
  type CalculatorResult,
} from '../engine/calculator.ts';
import {
  renderAnnualBreakdownChart,
  renderSchedule24hChart,
  renderTenYearTrendChart,
} from './charts.ts';
import { escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';

export interface ProposalMeta {
  proposalDate: string;
  consultantName: string;
  consultantContact: string;
}

export function renderProposalSheet(result: CalculatorResult, meta: ProposalMeta): string {
  const { input, year1, tenYearTotals, drEligibility, finance } = result;
  const tariff = TARIFF_PLANS[input.voltageType];
  const calendar = CALENDAR_DATA[input.calendarYear];
  const clientDisplay = input.companyName.trim() || '貴公司（未指定公司行號）';
  const shiftLabel = input.shiftType === 'two_shift' ? '兩班制（約 16 小時／日）' : '三班制（24 小時連續生產）';
  const methodLabel =
    input.methodology === 'strict_engineering'
      ? `嚴謹工程口徑（DoD ${input.dodPct}% × √RTE ${input.rtePct}%）`
      : `業務速算口徑（公式 ×0.9 視同可用 AC，充電計 RTE ${input.rtePct}%）`;
  const primaryCab =
    result.effectiveCapacityKwh >= 3500 ? result.cabinetEquivalents[2] : result.cabinetEquivalents[0];
  const milestoneYears = result.yearlyProjections.filter((y) => [1, 3, 5, 8, 10].includes(y.year));
  const y1Total = Math.max(year1.totalAnnualSavingsNtd, 1);

  return `
    <article class="print-sheet">
      <!-- PAGE 1 -->
      <div class="proposal-page-1">
        <header class="proposal-banner print-avoid-break">
          <div class="proposal-banner-main">
            <div class="proposal-kicker">工商業表後儲能方案收益評估提案書</div>
            <h2 class="proposal-client">${escapeHtml(clientDisplay)}</h2>
            <p class="proposal-banner-sub">
              台電${escapeHtml(tariff.shortLabel)}時間電價套利${drEligibility.isActive ? ' × 日選時段型（4 小時）需量反應' : ''}初評分析報告
            </p>
          </div>
          <div class="proposal-banner-meta tabular-nums">
            <div>評估日期：${escapeHtml(meta.proposalDate)}</div>
            <div>基準電價：台電 114/10/01 版（115/12/16 不調整）</div>
            <div>基準日曆：${escapeHtml(calendar.label)}（250 套利工作日）</div>
            ${
              meta.consultantName || meta.consultantContact
                ? `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.18);color:#fde68a;">提案窗口：${escapeHtml(meta.consultantName)}${meta.consultantContact ? `｜${escapeHtml(meta.consultantContact)}` : ''}</div>`
                : ''
            }
          </div>
        </header>

        <section class="proposal-kpi-grid print-avoid-break">
          <div class="proposal-kpi">
            <div class="proposal-kpi-label">建議建置容量</div>
            <div class="proposal-kpi-val tabular-nums" style="color:#0F3D3E;">${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} <span style="font-size:11.5px;font-weight:600;">kWh</span></div>
            <div class="proposal-kpi-sub tabular-nums">4h 額定 ${escapeHtml(formatNtd(result.nominalPower4hKw, true))} kW</div>
          </div>
          <div class="proposal-kpi proposal-kpi-highlight">
            <div class="proposal-kpi-label" style="color:#0F3D3E;">首年預估總節費</div>
            <div class="proposal-kpi-val tabular-nums" style="color:#0F3D3E;">${escapeHtml(formatWanNtd(year1.totalAnnualSavingsNtd, 1))}</div>
            <div class="proposal-kpi-sub tabular-nums">${escapeHtml(formatNtd(Math.round(year1.totalAnnualSavingsNtd)))} 元／年</div>
          </div>
          <div class="proposal-kpi">
            <div class="proposal-kpi-label">首年 TOU 套利＋DR</div>
            <div class="tabular-nums" style="margin-top:4px;font-size:13px;font-weight:700;color:#0f172a;">套利 ${escapeHtml(formatWanNtd(year1.totalTouArbitrageNtd, 1))}</div>
            <div class="tabular-nums" style="font-size:13px;font-weight:700;color:#b45309;">DR ${escapeHtml(formatWanNtd(year1.drAnnualDeductionNtd, 1))}</div>
          </div>
          <div class="proposal-kpi proposal-kpi-emerald">
            <div class="proposal-kpi-label" style="color:#065f46;">10 年累計預估節費</div>
            <div class="proposal-kpi-val tabular-nums" style="color:#065f46;">${escapeHtml(formatWanNtd(tenYearTotals.totalSavingsNtd, 0))}</div>
            <div class="proposal-kpi-sub tabular-nums" style="color:#047857;">含年衰減 ${input.annualDegradationPct}%（Y10 SOH ${tenYearTotals.year10SohPct.toFixed(1)}%）</div>
          </div>
        </section>

        <!-- Section 1: Spec -->
        <section class="proposal-sec print-avoid-break">
          <h3 class="proposal-section-heading">一、場域基本條件與儲能系統建議規格</h3>
          <div class="table-wrap">
            <table class="data-table tabular-nums">
              <tbody>
                <tr>
                  <th style="width:21%;">經常契約容量</th>
                  <td style="width:29%;"><strong>${escapeHtml(formatCapacity(input.contractCapacityKw))} kW</strong></td>
                  <th style="width:21%;">適用台電電價</th>
                  <td style="width:29%;"><strong>${escapeHtml(tariff.label)}</strong></td>
                </tr>
                <tr>
                  <th>工廠工作型態</th>
                  <td>${escapeHtml(shiftLabel)}</td>
                  <th>非夏月充放電策略</th>
                  <td>${input.nonSummerCyclesPerDay === 1.75 ? '午間 11–14 補電（1.75 次/日）' : '單循環（1.0 次/日）'}</td>
                </tr>
                <tr>
                  <th>建議建置容量算式</th>
                  <td colspan="3" style="color:#0F3D3E;font-weight:700;">
                    ${escapeHtml(formatCapacity(input.contractCapacityKw))} kW × 0.8 × 4 h × 0.9 = ${escapeHtml(formatCapacity(result.formulaCapacityKwh))} kWh${input.useManualCapacity ? `（本提案手動指定為 ${escapeHtml(formatCapacity(result.effectiveCapacityKwh))} kWh）` : ''}
                    　｜　約當 ${primaryCab.units} 座 ${escapeHtml(primaryCab.specLabel)}（${escapeHtml(primaryCab.name)}）
                  </td>
                </tr>
                <tr>
                  <th>工程效率口徑</th>
                  <td colspan="3">
                    ${escapeHtml(methodLabel)}　｜　首年單次可用交流放電 <strong>${escapeHtml(formatNtd(year1.dischargeEnergyPerCycleKwh, true))} kWh</strong>（4h 平均 <strong>${escapeHtml(formatNtd(year1.dischargePower4hKw, true))} kW</strong>），單次離峰購電 <strong>${escapeHtml(formatNtd(year1.chargeEnergyPerCycleKwh, true))} kWh</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Section 2: Savings Breakdown -->
        <section class="proposal-sec print-avoid-break">
          <h3 class="proposal-section-heading">二、電費節省效益結構拆解（首年 vs 10 年累計）</h3>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>收益項目</th>
                  <th>官方計費基準與淨價差</th>
                  <th class="num">首年淨節費（元）</th>
                  <th class="num">10 年累計（元）</th>
                  <th class="num">首年佔比</th>
                </tr>
              </thead>
              <tbody class="tabular-nums">
                <tr>
                  <td><strong>夏月時間電價套利</strong></td>
                  <td style="color:#475569;">5/16–10/15 共 ${result.summerWorkdays} 工作日｜淨價差 ${result.summerNetSpread.toFixed(2)} 元/度（含 RTE）</td>
                  <td class="num"><strong>${escapeHtml(formatNtd(Math.round(year1.summerNetArbitrageNtd)))}</strong></td>
                  <td class="num">${escapeHtml(formatNtd(Math.round(tenYearTotals.summerNetArbitrageNtd)))}</td>
                  <td class="num">${((year1.summerNetArbitrageNtd / y1Total) * 100).toFixed(1)}%</td>
                </tr>
                <tr>
                  <td><strong>非夏月時間電價套利</strong></td>
                  <td style="color:#475569;">10/16–5/15 共 ${result.nonSummerWorkdays} 工作日 × ${input.nonSummerCyclesPerDay} 次｜淨價差 ${result.nonSummerNetSpread.toFixed(2)} 元/度</td>
                  <td class="num"><strong>${escapeHtml(formatNtd(Math.round(year1.nonSummerNetArbitrageNtd)))}</strong></td>
                  <td class="num">${escapeHtml(formatNtd(Math.round(tenYearTotals.nonSummerNetArbitrageNtd)))}</td>
                  <td class="num">${((year1.nonSummerNetArbitrageNtd / y1Total) * 100).toFixed(1)}%</td>
                </tr>
                <tr>
                  <td style="color:#92400e;"><strong>日選時段型（4h）DR 回饋</strong></td>
                  <td style="color:#475569;">
                    ${
                      drEligibility.isActive
                        ? `16:00–20:00 共 ${drEligibility.selectedDays} 日｜約定 ${escapeHtml(formatCapacity(drEligibility.appliedContractKw))} kW・執行率 ${year1.drExecutionRatePct.toFixed(1)}%（${year1.drEffectiveRatePerKwh.toFixed(3)} 元/度）`
                        : escapeHtml(drEligibility.disabledReason || '')
                    }
                  </td>
                  <td class="num" style="color:#92400e;"><strong>${escapeHtml(formatNtd(Math.round(year1.drAnnualDeductionNtd)))}</strong></td>
                  <td class="num" style="color:#92400e;">${escapeHtml(formatNtd(Math.round(tenYearTotals.totalDrDeductionNtd)))}</td>
                  <td class="num">${((year1.drAnnualDeductionNtd / y1Total) * 100).toFixed(1)}%</td>
                </tr>
                <tr class="row-highlight-brand">
                  <td colspan="2">預估電費節省合計（不含基本電費抑低與電力交易平台輔助服務）</td>
                  <td class="num" style="font-size:13px;">${escapeHtml(formatNtd(Math.round(year1.totalAnnualSavingsNtd)))}</td>
                  <td class="num" style="font-size:13px;">${escapeHtml(formatNtd(Math.round(tenYearTotals.totalSavingsNtd)))}</td>
                  <td class="num">100.0%</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div class="proposal-breakdown-slot">
            ${renderAnnualBreakdownChart(result, true)}
          </div>

          ${
            finance
              ? `
            <div class="dr-panel-box tabular-nums proposal-finance-box">
              <strong style="color:#0f172a;">選配：業務專案報價回收摘要（自填單價 ${escapeHtml(formatNtd(finance.capexUnitPricePerKwh))} 元／kWh）</strong>
              <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;">
                <div>總建置預算：<strong>${escapeHtml(formatWanNtd(finance.grossCapexNtd, 1))}</strong></div>
                <div>能源署補助：<strong style="color:#047857;">${finance.includeMoeaSubsidy ? `−${escapeHtml(formatWanNtd(finance.moeaSubsidyNtd, 1))}` : '未計入'}</strong></div>
                <div>淨投入／含衰減回收：<strong>${escapeHtml(formatWanNtd(finance.netCapexNtd, 1))} / ${finance.degradedPaybackYears !== null ? `${finance.degradedPaybackYears.toFixed(1)} 年` : '> 10 年'}</strong></div>
                <div>10 年淨現金流：<strong style="color:${finance.tenYearNetCashFlowNtd >= 0 ? '#047857' : '#b91c1c'};">${finance.tenYearNetCashFlowNtd >= 0 ? '+' : ''}${escapeHtml(formatWanNtd(finance.tenYearNetCashFlowNtd, 1))}</strong></div>
              </div>
            </div>
          `
              : ''
          }
        </section>
      </div>

      <!-- PAGE 2: Charts + Milestones + Official Citations -->
      <div class="proposal-page-2 print-page-break">
        <section class="proposal-sec-p2 print-avoid-break">
          <h3 class="proposal-section-heading">三、夏月 24 小時充放電排程與 10 年累計節費趨勢</h3>
          <div class="proposal-charts-stack">
            <div class="proposal-print-chart">${renderSchedule24hChart(result, 'summer', true)}</div>
            <div class="proposal-print-chart">${renderTenYearTrendChart(result, true)}</div>
          </div>

          <div class="table-wrap" style="margin-top:10px;">
            <table class="data-table proposal-milestone-table">
              <thead>
                <tr>
                  <th>關鍵年份</th>
                  <th class="num">電池 SOH</th>
                  <th class="num">時間電價套利（萬元）</th>
                  <th class="num">日選 4h DR（萬元）</th>
                  <th class="num">當年度總節費（萬元）</th>
                  <th class="num">累計節費（萬元）</th>
                </tr>
              </thead>
              <tbody class="tabular-nums">
                ${milestoneYears
                  .map(
                    (yp) => `
                  <tr>
                    <td><strong>第 ${yp.year} 年</strong></td>
                    <td class="num">${yp.sohPct.toFixed(1)}%</td>
                    <td class="num">${(yp.totalTouArbitrageNtd / 10000).toFixed(2)}</td>
                    <td class="num" style="color:#92400e;">${(yp.drAnnualDeductionNtd / 10000).toFixed(2)}</td>
                    <td class="num" style="font-weight:700;color:#0F3D3E;">${(yp.totalAnnualSavingsNtd / 10000).toFixed(2)}</td>
                    <td class="num" style="font-weight:700;color:#047857;">${(yp.cumulativeSavingsNtd / 10000).toFixed(1)}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="proposal-disclaimer print-avoid-break">
          <div style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:#0F3D3E;margin-bottom:5px;">
            ${iconSvg('shield', 15)} 四、台電官方依據、實務檢核與免責聲明
          </div>
          <ul style="padding-left:16px;display:flex;flex-direction:column;gap:3px;">
            <li><strong>現行電價依據：</strong>${escapeHtml(TARIFF_METADATA.effectiveDateLabel)}（${escapeHtml(TARIFF_METADATA.approvalReference)}）。高壓／特高壓夏月為 5/16～10/15，全年套利工作日精算為 250 日（週六價差扣 RTE 必虧損，不計套利）。</li>
            <li><strong>需量反應依據：</strong>${escapeHtml(DR_DAILY_PROGRAM.programName)}（${escapeHtml(DR_DAILY_PROGRAM.effectiveDateLabel)}，${escapeHtml(DR_DAILY_PROGRAM.approvalReference)}）。4 小時方案固定為 16:00–20:00、基本費率 1.84 元/度（執行率 ≥ 95% 享 120% 扣減比率＝2.208 元/度，無基本電費扣減、無違約罰款）。</li>
            <li><strong>導入必備檢核：</strong>① 每年 4 月（CBL 前 20 日基準窗）EMS 須避開 16:00–20:00 放電以防稀釋 CBL；② 表後併內線須設置防逆送電驛；③ 三班制深夜高基載充電須申設「（經常＋半尖峰契約）× 0.5」免費離峰契約並檢核受電變壓器餘裕；④ 正式設計前須匯入台電高壓用戶入口網（HVCS）近 12 個月 15 分鐘 AMI 實測需量校核。</li>
          </ul>
          <p class="proposal-disclaimer-foot">
            免責聲明：本提案試算結果係依台電現行公告電價表、需量反應辦法及所選工程假設估算，僅供工商業儲能導入前期評估與方案溝通參考；實際電費節省金額將受廠址實際 15 分鐘用電曲線、功率因數調整、行業電價係數、未來電價審議調整及設備實際可用率影響，最終配置與報價應以現場會勘與 HVCS 實測精算報告為準。
          </p>
        </section>
      </div>
    </article>
  `;
}

export function renderProposalTab(result: CalculatorResult, meta: ProposalMeta): string {
  return `
    <div>
      <div class="proposal-toolbar no-print">
        <div class="proposal-fields">
          <button type="button" data-goto-tab="calculator" class="btn btn-subtle btn-sm">
            ${iconSvg('arrow-left', 14)} 返回試算調整
          </button>
          <label style="display:inline-flex;align-items:center;gap:6px;color:#475569;">
            <span>評估日期：</span>
            <input id="input-proposal-date" type="date" class="proposal-input tabular-nums" value="${escapeHtml(meta.proposalDate)}" />
          </label>
          <input id="input-consultant-name" type="text" class="proposal-input" style="width:170px;" value="${escapeHtml(meta.consultantName)}" placeholder="提案顧問／業務姓名（選填）" />
          <input id="input-consultant-contact" type="text" class="proposal-input" style="width:170px;" value="${escapeHtml(meta.consultantContact)}" placeholder="聯絡電話／Email（選填）" />
        </div>
        <button type="button" id="btn-print-proposal" class="btn btn-primary">
          ${iconSvg('printer', 15)} 列印／另存 PDF 提案書
        </button>
      </div>
      <div id="proposal-sheet-slot">${renderProposalSheet(result, meta)}</div>
    </div>
  `;
}
