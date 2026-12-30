import {
  CALENDAR_DATA,
  DR_DAILY_PROGRAM,
  OFFICIAL_REFERENCE_LINKS,
  TARIFF_METADATA,
  TARIFF_PLANS,
} from '../data/taipowerData.ts';
import { escapeHtml } from './dom.ts';
import { iconSvg } from './icons.ts';

export function renderTaipowerOfficialTab(): string {
  const hv = TARIFF_PLANS.high_voltage;
  const ehv = TARIFF_PLANS.extra_high_voltage;

  const spreadRows = [
    { label: '高壓・夏月平日（尖峰 9.39 − 離峰 2.53）', high: hv.energyCharges.summer.peak, off: hv.energyCharges.summer.offPeak, isLoss: false },
    { label: '高壓・非夏月平日（半尖峰 5.47 − 離峰 2.32）', high: hv.energyCharges.nonSummer.semiPeak, off: hv.energyCharges.nonSummer.offPeak, isLoss: false },
    { label: '高壓・週六夏月（2.60 − 2.53）', high: hv.energyCharges.summer.saturdaySemiPeak, off: hv.energyCharges.summer.offPeak, isLoss: true },
    { label: '特高壓・夏月平日（尖峰 8.69 − 離峰 2.40）', high: ehv.energyCharges.summer.peak, off: ehv.energyCharges.summer.offPeak, isLoss: false },
    { label: '特高壓・非夏月平日（半尖峰 5.03 − 離峰 2.18）', high: ehv.energyCharges.nonSummer.semiPeak, off: ehv.energyCharges.nonSummer.offPeak, isLoss: false },
    { label: '特高壓・週六夏月（2.50 − 2.40）', high: ehv.energyCharges.summer.saturdaySemiPeak, off: ehv.energyCharges.summer.offPeak, isLoss: true },
  ];

  const calendarRows = ([2026, 2027] as const)
    .map((yr) => {
      const c = CALENDAR_DATA[yr];
      return `
        <tr>
          <td><strong>${escapeHtml(c.label)} 夏月（${escapeHtml(c.summer.periodLabel)}）</strong></td>
          <td class="num">${c.summer.totalDays}</td>
          <td class="num" style="font-weight:700;color:#0F3D3E;">${c.summer.arbitrageWorkdays} 天</td>
          <td class="num">${c.summer.regularSaturdays}</td>
          <td class="num">${c.summer.sundayAndOffPeakHolidays}</td>
          <td style="font-size:11px;color:#475569;">${escapeHtml(c.summer.weekdayOffPeakHolidaysDetail)}</td>
        </tr>
        <tr>
          <td><strong>${escapeHtml(c.label)} 非夏月（${escapeHtml(c.nonSummer.periodLabel)}）</strong></td>
          <td class="num">${c.nonSummer.totalDays}</td>
          <td class="num" style="font-weight:700;color:#0F3D3E;">${c.nonSummer.arbitrageWorkdays} 天</td>
          <td class="num">${c.nonSummer.regularSaturdays}</td>
          <td class="num">${c.nonSummer.sundayAndOffPeakHolidays}</td>
          <td style="font-size:11px;color:#475569;">${escapeHtml(c.nonSummer.weekdayOffPeakHolidaysDetail)}</td>
        </tr>
        <tr class="row-summary">
          <td>${escapeHtml(c.label)} 全年合計</td>
          <td class="num">${c.annualTotal.totalDays}</td>
          <td class="num" style="color:#0F3D3E;">${c.annualTotal.arbitrageWorkdays} 天</td>
          <td class="num">${c.annualTotal.regularSaturdays}</td>
          <td class="num">${c.annualTotal.sundayAndOffPeakHolidays}</td>
          <td style="font-size:11px;font-weight:500;color:#475569;">DR 5–10 月執行日：${c.drTotalDays} 日（夏月重疊 ${c.drSummerOverlapTotal} 日＋非夏月 ${c.drNonSummerOverlapTotal} 日；6–9 月 ${c.drCoreSummerDays} 日）</td>
        </tr>
      `;
    })
    .join('');

  const drMonthlyRows = CALENDAR_DATA[2026].drMonths
    .map((m26, idx) => {
      const m27 = CALENDAR_DATA[2027].drMonths[idx];
      return `
        <tr>
          <td><strong>${escapeHtml(m26.label)}</strong></td>
          <td style="font-size:11px;color:#475569;">${escapeHtml(m26.excludedWeekdaysNote)}</td>
          <td class="num"><strong>${m26.executionDays} 日</strong></td>
          <td style="font-size:11px;color:#475569;">${escapeHtml(m27.excludedWeekdaysNote)}</td>
          <td class="num"><strong>${m27.executionDays} 日</strong></td>
        </tr>
      `;
    })
    .join('');

  const linksHtml = OFFICIAL_REFERENCE_LINKS.map((link) => {
    const badgeCls =
      link.category === 'tariff'
        ? 'badge-brand'
        : link.category === 'dr'
          ? 'badge-amber'
          : 'badge-emerald';
    const badgeLabel =
      link.category === 'tariff' ? '台電電價' : link.category === 'dr' ? '需量反應' : '補助／技術基準';
    return `
      <a href="${escapeHtml(link.url)}" target="_blank" rel="noreferrer" class="link-card">
        <div style="min-width:0;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:10.5px;color:#64748b;">
            <span class="badge ${badgeCls}">${badgeLabel}</span>
            <span>${escapeHtml(link.issuer)}</span>
            <span>・${escapeHtml(link.dateOrRef)}</span>
          </div>
          <div style="margin-top:5px;font-size:12.5px;font-weight:700;color:#1e293b;">${escapeHtml(link.title)}</div>
        </div>
        <span style="color:#94a3b8;flex-shrink:0;margin-top:2px;">${iconSvg('external', 14)}</span>
      </a>
    `;
  }).join('');

  return `
    <div class="stack-lg">
      <!-- Banner -->
      <section class="card card-pad" style="border-color:rgba(15,61,62,0.22);">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:14px;">
          <div style="min-width:0;flex:1 1 280px;">
            <span class="badge badge-brand badge-wrap">${iconSvg('scale', 13)} 官方費率與法規查證基準日：${escapeHtml(TARIFF_METADATA.verifiedDate)}</span>
            <h2 style="margin-top:8px;font-size:18px;font-weight:800;color:#0f172a;">台電現行高壓／特高壓三段式時間電價 ＆ 日選時段型（4 小時）官方依據</h2>
            <p style="margin-top:4px;font-size:12px;color:#475569;line-height:1.6;">
              ${escapeHtml(TARIFF_METADATA.approvalReference)}。${escapeHtml(TARIFF_METADATA.vatIncludedNote)}
            </p>
          </div>
          <div class="dr-panel-box" style="flex:0 1 270px;max-width:100%;font-size:12px;">
            <div><strong>夏月區間：</strong>${escapeHtml(TARIFF_METADATA.summerPeriod)}</div>
            <div><strong>非夏月區間：</strong>${escapeHtml(TARIFF_METADATA.nonSummerPeriod)}</div>
          </div>
        </div>
      </section>

      <!-- 1. Tariff Tables -->
      <section class="card card-pad stack-md">
        <h3 class="card-title">一、高壓／特高壓三段式時間電價（尖峰時間固定，114/10/01 生效）</h3>
        <div>
          <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">(A) 流動電費單價（單位：新台幣元／度，含 5% 營業稅）</div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>日別／時段</th>
                  <th>夏月時間帶（5/16～10/15）</th>
                  <th>非夏月時間帶（10/16～5/15）</th>
                  <th class="num">高壓・夏月</th>
                  <th class="num">高壓・非夏月</th>
                  <th class="num">特高壓・夏月</th>
                  <th class="num">特高壓・非夏月</th>
                </tr>
              </thead>
              <tbody class="tabular-nums">
                <tr class="row-highlight-rose">
                  <td><strong style="color:#991b1b;">平日・尖峰時間</strong></td>
                  <td>16:00～22:00（6h）</td>
                  <td style="color:#94a3b8;">（無尖峰時段）</td>
                  <td class="num" style="font-weight:800;color:#b91c1c;">${hv.energyCharges.summer.peak.toFixed(2)}</td>
                  <td class="num" style="color:#94a3b8;">—</td>
                  <td class="num" style="font-weight:800;color:#b91c1c;">${ehv.energyCharges.summer.peak.toFixed(2)}</td>
                  <td class="num" style="color:#94a3b8;">—</td>
                </tr>
                <tr class="row-highlight-amber">
                  <td><strong style="color:#92400e;">平日・半尖峰時間</strong></td>
                  <td>09:00～16:00、22:00～24:00（9h）</td>
                  <td>06:00～11:00、14:00～24:00（15h）</td>
                  <td class="num"><strong>${hv.energyCharges.summer.semiPeak.toFixed(2)}</strong></td>
                  <td class="num"><strong>${hv.energyCharges.nonSummer.semiPeak.toFixed(2)}</strong></td>
                  <td class="num"><strong>${ehv.energyCharges.summer.semiPeak.toFixed(2)}</strong></td>
                  <td class="num"><strong>${ehv.energyCharges.nonSummer.semiPeak.toFixed(2)}</strong></td>
                </tr>
                <tr class="row-highlight-emerald">
                  <td><strong style="color:#065f46;">平日・離峰時間</strong></td>
                  <td>00:00～09:00（9h）</td>
                  <td>00:00～06:00、11:00～14:00（9h）</td>
                  <td class="num" style="font-weight:700;color:#065f46;">${hv.energyCharges.summer.offPeak.toFixed(2)}</td>
                  <td class="num" style="font-weight:700;color:#065f46;">${hv.energyCharges.nonSummer.offPeak.toFixed(2)}</td>
                  <td class="num" style="font-weight:700;color:#065f46;">${ehv.energyCharges.summer.offPeak.toFixed(2)}</td>
                  <td class="num" style="font-weight:700;color:#065f46;">${ehv.energyCharges.nonSummer.offPeak.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>週六・半尖峰時間</td>
                  <td>09:00～24:00（15h）</td>
                  <td>06:00～11:00、14:00～24:00（15h）</td>
                  <td class="num">${hv.energyCharges.summer.saturdaySemiPeak.toFixed(2)}</td>
                  <td class="num">${hv.energyCharges.nonSummer.saturdaySemiPeak.toFixed(2)}</td>
                  <td class="num">${ehv.energyCharges.summer.saturdaySemiPeak.toFixed(2)}</td>
                  <td class="num">${ehv.energyCharges.nonSummer.saturdaySemiPeak.toFixed(2)}</td>
                </tr>
                <tr>
                  <td>週六離峰／週日及離峰日</td>
                  <td>週六 00:00～09:00；週日／離峰日全日</td>
                  <td>週六 00–06、11–14；週日／離峰日全日</td>
                  <td class="num">${hv.energyCharges.summer.sundayOffPeak.toFixed(2)}</td>
                  <td class="num">${hv.energyCharges.nonSummer.sundayOffPeak.toFixed(2)}</td>
                  <td class="num">${ehv.energyCharges.summer.sundayOffPeak.toFixed(2)}</td>
                  <td class="num">${ehv.energyCharges.nonSummer.sundayOffPeak.toFixed(2)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="compare-grid">
          <div>
            <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">(B) 基本電費（新台幣元／kW／月）</div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>契約類別</th><th class="num">高壓夏／非夏</th><th class="num">特高壓夏／非夏</th></tr>
                </thead>
                <tbody class="tabular-nums">
                  <tr><td><strong>經常契約</strong></td><td class="num">${hv.demandCharges.regular.summer.toFixed(2)} / ${hv.demandCharges.regular.nonSummer.toFixed(2)}</td><td class="num">${ehv.demandCharges.regular.summer.toFixed(2)} / ${ehv.demandCharges.regular.nonSummer.toFixed(2)}</td></tr>
                  <tr><td><strong>半尖峰契約</strong></td><td class="num">${hv.demandCharges.semiPeak.summer.toFixed(2)} / ${hv.demandCharges.semiPeak.nonSummer.toFixed(2)}</td><td class="num">${ehv.demandCharges.semiPeak.summer.toFixed(2)} / ${ehv.demandCharges.semiPeak.nonSummer.toFixed(2)}</td></tr>
                  <tr><td><strong>週六半尖峰／離峰契約</strong></td><td class="num">${hv.demandCharges.offPeak.summer.toFixed(2)} / ${hv.demandCharges.offPeak.nonSummer.toFixed(2)}</td><td class="num">${ehv.demandCharges.offPeak.summer.toFixed(2)} / ${ehv.demandCharges.offPeak.nonSummer.toFixed(2)}</td></tr>
                </tbody>
              </table>
            </div>
            <div class="micro-note">
              <strong>0.5 倍免費離峰契約規則：</strong>${escapeHtml(TARIFF_METADATA.offPeakFreeQuotaRule)} ${escapeHtml(TARIFF_METADATA.overContractRule)}
            </div>
          </div>

          <div>
            <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">(C) 扣減 RTE 之實質套利淨價差（ΔP = P_高價 − P_離峰 / RTE）</div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>時段對比</th><th class="num">名目</th><th class="num">RTE 85%</th><th class="num">RTE 88%</th><th class="num">RTE 90%</th></tr>
                </thead>
                <tbody class="tabular-nums">
                  ${spreadRows
                    .map(
                      (r) => `
                    <tr class="${r.isLoss ? 'row-highlight-rose' : ''}">
                      <td>${escapeHtml(r.label)}</td>
                      <td class="num">${(r.high - r.off).toFixed(2)}</td>
                      <td class="num"><strong>${(r.high - r.off / 0.85).toFixed(2)}</strong></td>
                      <td class="num">${(r.high - r.off / 0.88).toFixed(2)}</td>
                      <td class="num">${(r.high - r.off / 0.9).toFixed(2)}</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            <p style="margin-top:6px;font-size:11px;color:#b91c1c;">※ 週六半尖峰與離峰價差僅 0.07–0.13 元/度，計入任何合理轉換效率（RTE ≤ 95%）皆為負收益，故週六嚴格不計套利。</p>
          </div>
        </div>
      </section>

      <!-- 2. Calendar Workdays -->
      <section class="card card-pad stack-sm">
        <div style="display:flex;align-items:center;gap:7px;">
          <span style="color:#0F3D3E;">${iconSvg('calendar', 16)}</span>
          <h3 class="card-title">二、2026 年（115 年）＆ 2027 年（116 年）套利工作日與離峰日精算拆解</h3>
        </div>
        <p style="font-size:12px;color:#475569;line-height:1.6;">
          配合 2025 年施行之《紀念日及節日實施條例》，台電日曆表新增 4 項法定離峰日（${escapeHtml(TARIFF_METADATA.newlyAddedOffPeakHolidays.join('、'))}）。時間電價離峰日僅計法定節日當日、不含補假日；全年可套利平日工作日極穩定維持 <strong>250 天／年</strong>。
        </p>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>年度與季節</th>
                <th class="num">總天數</th>
                <th class="num">平日工作日（可套利）</th>
                <th class="num">一般週六</th>
                <th class="num">週日及離峰日</th>
                <th>落於平日之法定離峰日明細</th>
              </tr>
            </thead>
            <tbody class="tabular-nums">${calendarRows}</tbody>
          </table>
        </div>
      </section>

      <!-- 3. DR 4h Rules -->
      <section class="card card-pad stack-md">
        <div>
          <h3 class="card-title">三、台電「日選時段型（4 小時）」官方費率、階梯比率與逐月執行日（${escapeHtml(DR_DAILY_PROGRAM.effectiveDateLabel)}）</h3>
          <p style="margin-top:3px;font-size:12px;color:#475569;">${escapeHtml(DR_DAILY_PROGRAM.approvalReference)}。${escapeHtml(DR_DAILY_PROGRAM.amendmentHighlight)}</p>
        </div>

        <div class="compare-grid">
          <div class="stack-sm">
            <div style="font-size:12px;font-weight:700;color:#334155;">條文第五條：執行率階梯扣減比率（16:00–20:00，基準 1.84 元/度）</div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>當日執行率 x</th><th class="num">扣減比率 R(x)</th><th class="num">4h 等效單價</th><th>規則說明</th></tr>
                </thead>
                <tbody class="tabular-nums">
                  ${DR_DAILY_PROGRAM.deductionTiers
                    .map(
                      (t) => `
                    <tr class="${t.multiplier === 1.2 ? 'row-highlight-amber' : ''}">
                      <td><strong>${escapeHtml(t.rangeLabel)}</strong></td>
                      <td class="num">${t.multiplierPct}%</td>
                      <td class="num" style="font-weight:700;color:#92400e;">${t.effectiveRate4h.toFixed(3)} 元/度</td>
                      <td style="font-size:11px;color:#475569;">${escapeHtml(t.note)}</td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            <div class="micro-note">
              <strong>單日扣減公式：</strong>P_DR契約 × min(round₁(實際抑低 / P_DR契約), 120%) × 4 × 1.84 × R(x)。<strong>無基本電費扣減、無違約罰款</strong>；經常契約須 ≥ 100 kW、抑低契約須 ≥ 20 kW。
            </div>
          </div>

          <div class="stack-sm">
            <div style="font-size:12px;font-weight:700;color:#334155;">日選時段型 2 / 4 / 6 小時全方案對照</div>
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr><th>子方案</th><th>固定抑低時段</th><th class="num">基本單價</th><th class="num">120% 獎勵</th></tr>
                </thead>
                <tbody class="tabular-nums">
                  ${DR_DAILY_PROGRAM.subOptions
                    .map(
                      (o) => `
                    <tr class="${o.isActiveModel ? 'row-highlight-brand' : ''}">
                      <td>${escapeHtml(o.label)}</td>
                      <td>${escapeHtml(o.window)}</td>
                      <td class="num">${o.baseRate.toFixed(2)} 元</td>
                      <td class="num" style="color:#92400e;"><strong>${o.bonusRate.toFixed(3)} 元</strong></td>
                    </tr>
                  `
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
            <div class="dr-panel-box" style="font-size:11.5px;line-height:1.55;">
              <strong style="color:#92400e;">台電官方簡報驗算範例（${escapeHtml(DR_DAILY_PROGRAM.officialExample.source)}）</strong>
              <div>${escapeHtml(DR_DAILY_PROGRAM.officialExample.condition)}</div>
              <div class="tabular-nums" style="font-weight:700;color:#0f172a;">• ${escapeHtml(DR_DAILY_PROGRAM.officialExample.dailyFormula)}（${escapeHtml(DR_DAILY_PROGRAM.officialExample.monthlyFormula)}）</div>
              <div class="tabular-nums" style="color:#92400e;">• ${escapeHtml(DR_DAILY_PROGRAM.officialExample.bonusComparison)}</div>
            </div>
          </div>
        </div>

        <!-- 2026 & 2027 DR Monthly Days Table -->
        <div>
          <div style="font-size:12px;font-weight:700;color:#334155;margin-bottom:6px;">5–10 月逐月有效執行日數精算（排除週六日、離峰日與 115/2/1 新增之補假日）</div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>月份</th>
                  <th>115 年（2026）排除之平日假日／補假日</th>
                  <th class="num">115 年執行日</th>
                  <th>116 年（2027）排除之平日假日／補假日</th>
                  <th class="num">116 年執行日</th>
                </tr>
              </thead>
              <tbody class="tabular-nums">
                ${drMonthlyRows}
                <tr class="row-summary">
                  <td>5–10 月全期合計</td>
                  <td>夏月重疊 105 日＋非夏月 20 日（6–9 月計 85 日）</td>
                  <td class="num" style="color:#92400e;">125 日</td>
                  <td>夏月重疊 106 日＋非夏月 19 日（6–9 月計 85 日）</td>
                  <td class="num" style="color:#92400e;">125 日</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- CBL & Compatibility -->
        <div class="compare-grid">
          <div class="micro-note" style="margin-top:0;padding:12px;">
            <div style="display:flex;align-items:center;gap:6px;font-weight:700;color:#0f172a;margin-bottom:4px;">
              <span style="color:#d97706;">${iconSvg('alert', 14)}</span> 基準用電容量（CBL）與負載調整因子（LAF）規則
            </div>
            <p>${escapeHtml(DR_DAILY_PROGRAM.cblSummary)}</p>
          </div>
          <div class="micro-note" style="margin-top:0;padding:12px;">
            <div style="font-weight:700;color:#0f172a;margin-bottom:6px;">與其他方案疊加／互斥規定（條文第六條(六)）</div>
            <div style="display:flex;flex-direction:column;gap:4px;">
              ${DR_DAILY_PROGRAM.compatibility.stackable.map((s) => `<div style="display:flex;gap:5px;color:#065f46;"><span>${iconSvg('check-circle', 13)}</span><span>可疊加：${escapeHtml(s)}</span></div>`).join('')}
              ${DR_DAILY_PROGRAM.compatibility.mutuallyExclusive.map((s) => `<div style="display:flex;gap:5px;color:#991b1b;"><span>${iconSvg('x-circle', 13)}</span><span>同月互斥：${escapeHtml(s)}</span></div>`).join('')}
            </div>
          </div>
        </div>
      </section>

      <!-- 4. All Official Clickable Reference Links -->
      <section class="card card-pad">
        <div class="card-header">
          <div style="display:flex;align-items:center;gap:7px;">
            <span style="color:#0F3D3E;">${iconSvg('book', 16)}</span>
            <h3 class="card-title">四、官方文件與權威技術基準查證連結總覽（全數實測可點擊）</h3>
          </div>
        </div>
        <div class="links-grid">${linksHtml}</div>
      </section>
    </div>
  `;
}
