import {
  CALENDAR_DATA,
  DR_DAILY_PROGRAM,
  ENGINEERING_DEFAULTS,
  MOEA_SUBSIDY_INFO,
  STANDARD_CI_CABINETS,
  TARIFF_PLANS,
  type CalendarYear,
  type DrScenarioMode,
  type MethodologyMode,
  type ShiftType,
  type VoltageType,
} from '../data/taipowerData.ts';

export interface CalculatorInput {
  companyName: string;
  contractCapacityKw: number;
  voltageType: VoltageType;
  shiftType: ShiftType;
  useManualCapacity: boolean;
  manualCapacityKwh: number | null;
  methodology: MethodologyMode;
  dodPct: number;
  rtePct: number;
  calendarYear: CalendarYear;
  nonSummerCyclesPerDay: 1.0 | 1.75;
  annualDegradationPct: number;
  drEnabled: boolean;
  drSelectedMonths: number[];
  drScenario: DrScenarioMode;
  customDrContractKw: number | null;
  capexUnitPricePerKwh: number | null;
  includeMoeaSubsidy: boolean;
}

export interface DailyDrResult {
  rawExecutionRatePct: number;
  cappedExecutionRatePct: number;
  multiplier: number;
  effectiveRatePerKwh: number;
  creditedEnergyKwh: number;
  dailyDeductionNtd: number;
}

export interface YearlyProjection {
  year: number;
  sohPct: number;
  dischargeEnergyPerCycleKwh: number;
  chargeEnergyPerCycleKwh: number;
  dischargePower4hKw: number;
  summerDischargeValueNtd: number;
  summerChargeCostNtd: number;
  summerNetArbitrageNtd: number;
  nonSummerDischargeValueNtd: number;
  nonSummerChargeCostNtd: number;
  nonSummerNetArbitrageNtd: number;
  totalTouArbitrageNtd: number;
  drActualCurtailmentKw: number;
  drExecutionRatePct: number;
  drMultiplier: number;
  drEffectiveRatePerKwh: number;
  drDailyDeductionNtd: number;
  drAnnualDeductionNtd: number;
  drTierDropped: boolean;
  totalAnnualSavingsNtd: number;
  cumulativeSavingsNtd: number;
}

export interface CabinetEquivalent {
  name: string;
  specLabel: string;
  units: number;
  totalPowerKw: number;
  totalEnergyKwh: number;
}

export interface FinanceEstimate {
  capexUnitPricePerKwh: number;
  grossCapexNtd: number;
  includeMoeaSubsidy: boolean;
  moeaSubsidyNtd: number;
  moeaSubsidyCappedBy: 'per_mwh' | 'max_10mwh' | 'max_50pct' | 'none';
  netCapexNtd: number;
  simplePaybackYears: number | null;
  degradedPaybackYears: number | null;
  tenYearNetCashFlowNtd: number;
  tenYearRoiPct: number | null;
}

export interface CalculatorResult {
  input: CalculatorInput;
  formulaCapacityKwh: number;
  effectiveCapacityKwh: number;
  nominalPower4hKw: number;
  cabinetEquivalents: CabinetEquivalent[];
  summerNominalSpread: number;
  summerNetSpread: number;
  nonSummerNominalSpread: number;
  nonSummerNetSpread: number;
  saturdaySummerNetSpread: number;
  saturdayNonSummerNetSpread: number;
  perKwhAcAnnualArbitrageY1: number;
  annualArbitrageCycles: number;
  summerWorkdays: number;
  nonSummerWorkdays: number;
  drEligibility: {
    meetsRegularContractMin100Kw: boolean;
    meetsCurtailmentMin20Kw: boolean;
    isActive: boolean;
    disabledReason: string | null;
    selectedDays: number;
    selectedSummerOverlapDays: number;
    selectedNonSummerOverlapDays: number;
    goldenRecommendedContractKw: number;
    appliedContractKw: number;
    exceedsRegularContractNote: boolean;
    tierDropYear: number | null;
  };
  year1: YearlyProjection;
  yearlyProjections: YearlyProjection[];
  tenYearTotals: {
    summerNetArbitrageNtd: number;
    nonSummerNetArbitrageNtd: number;
    totalTouArbitrageNtd: number;
    totalDrDeductionNtd: number;
    totalSavingsNtd: number;
    year10SohPct: number;
  };
  finance: FinanceEstimate | null;
}

export interface HourlySchedulePoint {
  hour: number;
  label: string;
  tariffTier: 'peak' | 'semi_peak' | 'off_peak';
  tariffLabel: string;
  unitPriceNtd: number;
  isDrWindow: boolean;
  isLafWindow: boolean;
  isCblProtectedWindow: boolean;
  baselineLoadKw: number;
  bessPowerKw: number; // positive = discharge, negative = charge
  netGridLoadKw: number;
  actionLabel: string;
}

export type ScheduleViewMode = 'summer' | 'non_summer' | 'april_cbl';

export interface PracticalAdvisory {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'positive';
  title: string;
  detail: string;
  actionTip: string;
}

export function createDefaultInput(): CalculatorInput {
  return {
    companyName: '範例：台灣精密機械廠',
    contractCapacityKw: 1000,
    voltageType: 'high_voltage',
    shiftType: 'two_shift',
    useManualCapacity: false,
    manualCapacityKwh: null,
    methodology: 'strict_engineering',
    dodPct: ENGINEERING_DEFAULTS.defaultDodPct,
    rtePct: ENGINEERING_DEFAULTS.defaultRtePct,
    calendarYear: 2026,
    nonSummerCyclesPerDay: ENGINEERING_DEFAULTS.twoShiftNonSummerCycles,
    annualDegradationPct: ENGINEERING_DEFAULTS.twoShiftDegradationPct,
    drEnabled: true,
    drSelectedMonths: [5, 6, 7, 8, 9, 10],
    drScenario: 'golden_95',
    customDrContractKw: null,
    capexUnitPricePerKwh: null,
    includeMoeaSubsidy: false,
  };
}

export function roundToOneDecimal(val: number): number {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

export function calculateFormulaCapacityKwh(contractCapacityKw: number): number {
  const safeKw = Math.max(0, Number.isFinite(contractCapacityKw) ? contractCapacityKw : 0);
  return Number(
    (
      safeKw *
      ENGINEERING_DEFAULTS.formulaPowerRatio *
      ENGINEERING_DEFAULTS.formulaHours *
      ENGINEERING_DEFAULTS.formulaSafetyFactor
    ).toFixed(2)
  );
}

export function getDrDeductionMultiplier(executionRatePct: number): number {
  if (executionRatePct < 60) return 0;
  if (executionRatePct < 80) return 0.8;
  if (executionRatePct < 95) return 1.0;
  return 1.2;
}

export function calculateDailyDrDeduction(
  drContractKw: number,
  actualCurtailmentKw: number,
  hours: number = DR_DAILY_PROGRAM.fourHourDurationHours,
  baseRateNtdPerKwh: number = DR_DAILY_PROGRAM.fourHourBaseRateNtdPerKwh
): DailyDrResult {
  if (
    drContractKw < DR_DAILY_PROGRAM.minCurtailmentContractKw ||
    actualCurtailmentKw <= 0 ||
    hours <= 0
  ) {
    return {
      rawExecutionRatePct: 0,
      cappedExecutionRatePct: 0,
      multiplier: 0,
      effectiveRatePerKwh: 0,
      creditedEnergyKwh: 0,
      dailyDeductionNtd: 0,
    };
  }

  const rawExecutionRatePct = roundToOneDecimal((actualCurtailmentKw / drContractKw) * 100);
  const cappedExecutionRatePct = Math.min(rawExecutionRatePct, DR_DAILY_PROGRAM.maxExecutionRatePct);
  const multiplier = getDrDeductionMultiplier(cappedExecutionRatePct);
  const creditedEnergyKwh = drContractKw * (cappedExecutionRatePct / 100) * hours;
  const effectiveRatePerKwh = Number((baseRateNtdPerKwh * multiplier).toFixed(3));
  const dailyDeductionNtd = creditedEnergyKwh * baseRateNtdPerKwh * multiplier;

  return {
    rawExecutionRatePct,
    cappedExecutionRatePct,
    multiplier,
    effectiveRatePerKwh,
    creditedEnergyKwh,
    dailyDeductionNtd,
  };
}

export function calculateBessEvaluation(rawInput: CalculatorInput): CalculatorResult {
  const contractCapacityKw = Math.max(0, Number.isFinite(rawInput.contractCapacityKw) ? rawInput.contractCapacityKw : 0);
  const dodPct = Math.min(98, Math.max(50, Number.isFinite(rawInput.dodPct) ? rawInput.dodPct : ENGINEERING_DEFAULTS.defaultDodPct));
  const rtePct = Math.min(98, Math.max(60, Number.isFinite(rawInput.rtePct) ? rawInput.rtePct : ENGINEERING_DEFAULTS.defaultRtePct));
  const annualDegradationPct = Math.min(
    10,
    Math.max(0, Number.isFinite(rawInput.annualDegradationPct) ? rawInput.annualDegradationPct : ENGINEERING_DEFAULTS.twoShiftDegradationPct)
  );
  const nonSummerCyclesPerDay: 1.0 | 1.75 = rawInput.nonSummerCyclesPerDay === 1.75 ? 1.75 : 1.0;

  const validSelectedMonths = Array.from(
    new Set(rawInput.drSelectedMonths.filter((m) => m >= 5 && m <= 10))
  ).sort((a, b) => a - b);

  const input: CalculatorInput = {
    ...rawInput,
    contractCapacityKw,
    dodPct,
    rtePct,
    annualDegradationPct,
    nonSummerCyclesPerDay,
    drSelectedMonths: validSelectedMonths,
  };

  const tariff = TARIFF_PLANS[input.voltageType];
  const calendar = CALENDAR_DATA[input.calendarYear];

  const formulaCapacityKwh = calculateFormulaCapacityKwh(contractCapacityKw);
  const effectiveCapacityKwh =
    input.useManualCapacity && input.manualCapacityKwh !== null && input.manualCapacityKwh > 0
      ? input.manualCapacityKwh
      : formulaCapacityKwh;
  const nominalPower4hKw = effectiveCapacityKwh / ENGINEERING_DEFAULTS.formulaHours;

  const cabinetEquivalents: CabinetEquivalent[] = STANDARD_CI_CABINETS.map((cab) => {
    const units = effectiveCapacityKwh > 0 ? Math.max(1, Math.round(effectiveCapacityKwh / cab.energyKwh)) : 0;
    return {
      name: cab.name,
      specLabel: cab.specLabel,
      units,
      totalPowerKw: units * cab.powerKw,
      totalEnergyKwh: units * cab.energyKwh,
    };
  });

  const dod = dodPct / 100;
  const rte = rtePct / 100;

  const summerNominalSpread = tariff.energyCharges.summer.peak - tariff.energyCharges.summer.offPeak;
  const summerNetSpread = tariff.energyCharges.summer.peak - tariff.energyCharges.summer.offPeak / rte;
  const nonSummerNominalSpread = tariff.energyCharges.nonSummer.semiPeak - tariff.energyCharges.nonSummer.offPeak;
  const nonSummerNetSpread = tariff.energyCharges.nonSummer.semiPeak - tariff.energyCharges.nonSummer.offPeak / rte;
  const saturdaySummerNetSpread = tariff.energyCharges.summer.saturdaySemiPeak - tariff.energyCharges.summer.offPeak / rte;
  const saturdayNonSummerNetSpread = tariff.energyCharges.nonSummer.saturdaySemiPeak - tariff.energyCharges.nonSummer.offPeak / rte;

  const year1DischargeEnergyPerCycleKwh =
    input.methodology === 'strict_engineering'
      ? effectiveCapacityKwh * dod * Math.sqrt(rte)
      : effectiveCapacityKwh;
  const year1DischargePower4hKw = year1DischargeEnergyPerCycleKwh / DR_DAILY_PROGRAM.fourHourDurationHours;

  // DR calendar day summation
  const selectedDrMonthRecords = calendar.drMonths.filter((m) => validSelectedMonths.includes(m.month));
  const selectedDrDays = selectedDrMonthRecords.reduce((acc, m) => acc + m.executionDays, 0);
  const selectedSummerOverlapDays = selectedDrMonthRecords.reduce((acc, m) => acc + m.summerOverlapDays, 0);
  const selectedNonSummerOverlapDays = selectedDrMonthRecords.reduce((acc, m) => acc + m.nonSummerOverlapDays, 0);

  // DR eligibility & contracted capacity
  const meetsRegularContractMin100Kw = contractCapacityKw >= DR_DAILY_PROGRAM.minRegularContractKw;
  const year1MaxCurtailmentKw = Math.min(year1DischargePower4hKw, contractCapacityKw);
  const exceedsRegularContractNote = year1DischargePower4hKw > contractCapacityKw && contractCapacityKw > 0;
  const meetsCurtailmentMin20Kw = year1MaxCurtailmentKw >= DR_DAILY_PROGRAM.minCurtailmentContractKw;

  const goldenRecommendedContractKw = meetsCurtailmentMin20Kw
    ? Math.max(
        DR_DAILY_PROGRAM.minCurtailmentContractKw,
        Math.min(contractCapacityKw, Math.floor(year1MaxCurtailmentKw * DR_DAILY_PROGRAM.goldenContractRatio))
      )
    : 0;

  let appliedContractKw = 0;
  let siteLoadFactor = 1.0;

  if (input.drScenario === 'steady_80') {
    siteLoadFactor = 0.9;
  } else if (input.drScenario === 'reduced_60') {
    siteLoadFactor = 0.75;
  } else {
    siteLoadFactor = 1.0;
  }

  if (input.customDrContractKw !== null && input.customDrContractKw > 0) {
    appliedContractKw = Math.min(contractCapacityKw, input.customDrContractKw);
  } else if (input.drScenario === 'golden_95') {
    appliedContractKw = goldenRecommendedContractKw;
  } else {
    appliedContractKw = Math.min(contractCapacityKw, Math.round(year1MaxCurtailmentKw));
  }

  let disabledReason: string | null = null;
  if (!input.drEnabled) {
    disabledReason = '使用者手動關閉日選時段型（4 小時）需量反應。';
  } else if (!meetsRegularContractMin100Kw) {
    disabledReason = `經常契約容量 ${contractCapacityKw.toLocaleString()} kW 未達台電日選時段型最低申請門檻（≥ 100 kW），系統已自動停用 DR 扣減。`;
  } else if (!meetsCurtailmentMin20Kw) {
    disabledReason = `儲能 4 小時穩定可抑低功率（${year1MaxCurtailmentKw.toFixed(1)} kW）未達台電日選時段型最低抑低契約容量門檻（≥ 20 kW）。`;
  } else if (appliedContractKw < DR_DAILY_PROGRAM.minCurtailmentContractKw) {
    disabledReason = `約定抑低契約容量（${appliedContractKw} kW）低於台電最低門檻 20 kW。`;
  } else if (selectedDrDays === 0) {
    disabledReason = '尚未勾選任何參與月份（5～10 月）。';
  }

  const drIsActive = disabledReason === null;

  const summerWorkdays = calendar.summer.arbitrageWorkdays;
  const nonSummerWorkdays = calendar.nonSummer.arbitrageWorkdays;
  const annualArbitrageCycles = summerWorkdays + nonSummerWorkdays * nonSummerCyclesPerDay;
  const perKwhAcAnnualArbitrageY1 =
    summerWorkdays * summerNetSpread + nonSummerWorkdays * nonSummerCyclesPerDay * nonSummerNetSpread;

  const yearlyProjections: YearlyProjection[] = [];
  let cumulativeSavingsNtd = 0;
  let prevDrMultiplier: number | null = null;
  let tierDropYear: number | null = null;

  let tenYearSummerNet = 0;
  let tenYearNonSummerNet = 0;
  let tenYearDrTotal = 0;

  for (let year = 1; year <= ENGINEERING_DEFAULTS.evaluationYears; year++) {
    const sohFactor = Math.pow(1 - annualDegradationPct / 100, year - 1);
    const sohPct = sohFactor * 100;
    const dischargeEnergyPerCycleKwh = year1DischargeEnergyPerCycleKwh * sohFactor;
    const chargeEnergyPerCycleKwh = dischargeEnergyPerCycleKwh / rte;
    const dischargePower4hKw = dischargeEnergyPerCycleKwh / DR_DAILY_PROGRAM.fourHourDurationHours;

    const summerDischargeValueNtd =
      summerWorkdays * dischargeEnergyPerCycleKwh * tariff.energyCharges.summer.peak;
    const summerChargeCostNtd =
      summerWorkdays * chargeEnergyPerCycleKwh * tariff.energyCharges.summer.offPeak;
    const summerNetArbitrageNtd = summerDischargeValueNtd - summerChargeCostNtd;

    const nonSummerDischargeValueNtd =
      nonSummerWorkdays * nonSummerCyclesPerDay * dischargeEnergyPerCycleKwh * tariff.energyCharges.nonSummer.semiPeak;
    const nonSummerChargeCostNtd =
      nonSummerWorkdays * nonSummerCyclesPerDay * chargeEnergyPerCycleKwh * tariff.energyCharges.nonSummer.offPeak;
    const nonSummerNetArbitrageNtd = nonSummerDischargeValueNtd - nonSummerChargeCostNtd;

    const totalTouArbitrageNtd = summerNetArbitrageNtd + nonSummerNetArbitrageNtd;

    const drActualCurtailmentKw = Math.min(dischargePower4hKw, contractCapacityKw) * siteLoadFactor;
    const dailyDr = drIsActive
      ? calculateDailyDrDeduction(appliedContractKw, drActualCurtailmentKw)
      : {
          rawExecutionRatePct: 0,
          cappedExecutionRatePct: 0,
          multiplier: 0,
          effectiveRatePerKwh: 0,
          creditedEnergyKwh: 0,
          dailyDeductionNtd: 0,
        };

    const drAnnualDeductionNtd = drIsActive ? dailyDr.dailyDeductionNtd * selectedDrDays : 0;
    const drTierDropped =
      drIsActive && prevDrMultiplier !== null && dailyDr.multiplier < prevDrMultiplier;
    if (drTierDropped && tierDropYear === null) {
      tierDropYear = year;
    }
    if (drIsActive) {
      prevDrMultiplier = dailyDr.multiplier;
    }

    const totalAnnualSavingsNtd = totalTouArbitrageNtd + drAnnualDeductionNtd;
    cumulativeSavingsNtd += totalAnnualSavingsNtd;

    tenYearSummerNet += summerNetArbitrageNtd;
    tenYearNonSummerNet += nonSummerNetArbitrageNtd;
    tenYearDrTotal += drAnnualDeductionNtd;

    yearlyProjections.push({
      year,
      sohPct,
      dischargeEnergyPerCycleKwh,
      chargeEnergyPerCycleKwh,
      dischargePower4hKw,
      summerDischargeValueNtd,
      summerChargeCostNtd,
      summerNetArbitrageNtd,
      nonSummerDischargeValueNtd,
      nonSummerChargeCostNtd,
      nonSummerNetArbitrageNtd,
      totalTouArbitrageNtd,
      drActualCurtailmentKw: drIsActive ? drActualCurtailmentKw : 0,
      drExecutionRatePct: dailyDr.cappedExecutionRatePct,
      drMultiplier: dailyDr.multiplier,
      drEffectiveRatePerKwh: dailyDr.effectiveRatePerKwh,
      drDailyDeductionNtd: dailyDr.dailyDeductionNtd,
      drAnnualDeductionNtd,
      drTierDropped,
      totalAnnualSavingsNtd,
      cumulativeSavingsNtd,
    });
  }

  const year1 = yearlyProjections[0];
  const tenYearTotals = {
    summerNetArbitrageNtd: tenYearSummerNet,
    nonSummerNetArbitrageNtd: tenYearNonSummerNet,
    totalTouArbitrageNtd: tenYearSummerNet + tenYearNonSummerNet,
    totalDrDeductionNtd: tenYearDrTotal,
    totalSavingsNtd: cumulativeSavingsNtd,
    year10SohPct: yearlyProjections[yearlyProjections.length - 1].sohPct,
  };

  let finance: FinanceEstimate | null = null;
  if (input.capexUnitPricePerKwh !== null && input.capexUnitPricePerKwh > 0 && effectiveCapacityKwh > 0) {
    const grossCapexNtd = effectiveCapacityKwh * input.capexUnitPricePerKwh;
    let moeaSubsidyNtd = 0;
    let moeaSubsidyCappedBy: FinanceEstimate['moeaSubsidyCappedBy'] = 'none';

    if (input.includeMoeaSubsidy) {
      const mwh = effectiveCapacityKwh / 1000;
      const byPerMwh = mwh * MOEA_SUBSIDY_INFO.subsidyPerMwhNtd;
      const byMax10Mwh = MOEA_SUBSIDY_INFO.maxTotalSubsidyNtd;
      const byMax50Pct = grossCapexNtd * MOEA_SUBSIDY_INFO.maxCostRatio;
      moeaSubsidyNtd = Math.min(byPerMwh, byMax10Mwh, byMax50Pct);

      if (moeaSubsidyNtd === byMax50Pct && byMax50Pct < byPerMwh && byMax50Pct <= byMax10Mwh) {
        moeaSubsidyCappedBy = 'max_50pct';
      } else if (moeaSubsidyNtd === byMax10Mwh && byMax10Mwh < byPerMwh) {
        moeaSubsidyCappedBy = 'max_10mwh';
      } else {
        moeaSubsidyCappedBy = 'per_mwh';
      }
    }

    const netCapexNtd = Math.max(0, grossCapexNtd - moeaSubsidyNtd);
    const simplePaybackYears =
      year1.totalAnnualSavingsNtd > 0 ? netCapexNtd / year1.totalAnnualSavingsNtd : null;

    let degradedPaybackYears: number | null = null;
    if (netCapexNtd === 0) {
      degradedPaybackYears = 0;
    } else {
      let prevCum = 0;
      for (const yp of yearlyProjections) {
        if (yp.cumulativeSavingsNtd >= netCapexNtd && yp.totalAnnualSavingsNtd > 0) {
          const remaining = netCapexNtd - prevCum;
          degradedPaybackYears = yp.year - 1 + remaining / yp.totalAnnualSavingsNtd;
          break;
        }
        prevCum = yp.cumulativeSavingsNtd;
      }
    }

    const tenYearNetCashFlowNtd = tenYearTotals.totalSavingsNtd - netCapexNtd;
    const tenYearRoiPct = netCapexNtd > 0 ? (tenYearNetCashFlowNtd / netCapexNtd) * 100 : null;

    finance = {
      capexUnitPricePerKwh: input.capexUnitPricePerKwh,
      grossCapexNtd,
      includeMoeaSubsidy: input.includeMoeaSubsidy,
      moeaSubsidyNtd,
      moeaSubsidyCappedBy,
      netCapexNtd,
      simplePaybackYears,
      degradedPaybackYears,
      tenYearNetCashFlowNtd,
      tenYearRoiPct,
    };
  }

  return {
    input,
    formulaCapacityKwh,
    effectiveCapacityKwh,
    nominalPower4hKw,
    cabinetEquivalents,
    summerNominalSpread,
    summerNetSpread,
    nonSummerNominalSpread,
    nonSummerNetSpread,
    saturdaySummerNetSpread,
    saturdayNonSummerNetSpread,
    perKwhAcAnnualArbitrageY1,
    annualArbitrageCycles,
    summerWorkdays,
    nonSummerWorkdays,
    drEligibility: {
      meetsRegularContractMin100Kw,
      meetsCurtailmentMin20Kw,
      isActive: drIsActive,
      disabledReason,
      selectedDays: selectedDrDays,
      selectedSummerOverlapDays,
      selectedNonSummerOverlapDays,
      goldenRecommendedContractKw,
      appliedContractKw,
      exceedsRegularContractNote,
      tierDropYear,
    },
    year1,
    yearlyProjections,
    tenYearTotals,
    finance,
  };
}

/**
 * Generates an illustrative 24-hour dispatch profile aligned with Taipower's
 * 3-stage TOU bands, 16:00-20:00 DR window, and 4-month CBL protection strategy.
 */
export function buildHourlySchedule(
  result: CalculatorResult,
  mode: ScheduleViewMode
): HourlySchedulePoint[] {
  const { input, year1 } = result;
  const tariff = TARIFF_PLANS[input.voltageType];
  const contractKw = input.contractCapacityKw > 0 ? input.contractCapacityKw : 0;
  const disPowerKw = contractKw > 0 ? Math.min(year1.dischargePower4hKw, contractKw * 0.85) : 0;
  const chgEnergyKwh = contractKw > 0 ? year1.chargeEnergyPerCycleKwh : 0;
  const isThreeShift = input.shiftType === 'three_shift';
  const isNonSummerMiddayRecharge = input.nonSummerCyclesPerDay === 1.75;

  // Typical factory load ratios (% of contract capacity) — illustrative only
  const twoShiftRatios = [
    0.16, 0.15, 0.15, 0.15, 0.16, 0.18, 0.24, 0.42, // 00-07 (night idle / startup)
    0.76, 0.84, 0.86, 0.82, 0.68, 0.82, 0.86, 0.85, // 08-15 (day shift)
    0.82, 0.80, 0.78, 0.76, 0.72, 0.64, 0.48, 0.24, // 16-23 (evening shift wind-down)
  ];
  const threeShiftRatios = [
    0.68, 0.67, 0.66, 0.66, 0.67, 0.68, 0.72, 0.76, // 00-07 (graveyard shift high baseload)
    0.82, 0.85, 0.86, 0.84, 0.82, 0.85, 0.86, 0.85, // 08-15 (day shift)
    0.84, 0.84, 0.83, 0.82, 0.81, 0.79, 0.74, 0.70, // 16-23 (swing shift)
  ];
  const ratios = isThreeShift ? threeShiftRatios : twoShiftRatios;

  const points: HourlySchedulePoint[] = [];

  for (let h = 0; h < 24; h++) {
    const isSummer = mode === 'summer';
    let tariffTier: 'peak' | 'semi_peak' | 'off_peak';
    let tariffLabel: string;
    let unitPriceNtd: number;

    if (isSummer) {
      if (h >= 16 && h < 22) {
        tariffTier = 'peak';
        tariffLabel = '尖峰';
        unitPriceNtd = tariff.energyCharges.summer.peak;
      } else if (h < 9) {
        tariffTier = 'off_peak';
        tariffLabel = '離峰';
        unitPriceNtd = tariff.energyCharges.summer.offPeak;
      } else {
        tariffTier = 'semi_peak';
        tariffLabel = '半尖峰';
        unitPriceNtd = tariff.energyCharges.summer.semiPeak;
      }
    } else {
      if (h < 6 || (h >= 11 && h < 14)) {
        tariffTier = 'off_peak';
        tariffLabel = '離峰';
        unitPriceNtd = tariff.energyCharges.nonSummer.offPeak;
      } else {
        tariffTier = 'semi_peak';
        tariffLabel = '半尖峰';
        unitPriceNtd = tariff.energyCharges.nonSummer.semiPeak;
      }
    }

    const baselineLoadKw = Number((contractKw * ratios[h]).toFixed(1));
    const isDrWindow = mode !== 'april_cbl' && result.drEligibility.isActive && h >= 16 && h < 20;
    const isLafWindow = h >= 22 && h < 24;
    const isCblProtectedWindow = mode === 'april_cbl' && h >= 16 && h < 20;

    let bessPowerKw = 0;
    let actionLabel = '待機';

    if (mode === 'summer') {
      // Summer: 1 charge overnight (spread across 6h for 3-shift to ease off-peak demand, 5h for 2-shift), 1 discharge 16:00-20:00 (DR 4h)
      if (isThreeShift && h >= 1 && h < 7) {
        bessPowerKw = -(chgEnergyKwh / 6);
        actionLabel = '離峰平緩充電（6h）';
      } else if (!isThreeShift && h >= 1 && h < 6) {
        bessPowerKw = -(chgEnergyKwh / 5);
        actionLabel = '離峰充電（5h）';
      } else if (h >= 16 && h < 20) {
        bessPowerKw = Math.min(disPowerKw, baselineLoadKw);
        actionLabel = input.drEnabled && result.drEligibility.isActive ? '尖峰放電＋日選 4h DR' : '夏月尖峰放電（4h）';
      }
    } else if (mode === 'non_summer') {
      if (isNonSummerMiddayRecharge) {
        // 1.75 cycles: night charge 00:00-06:00 (6h), morning discharge 06:00-10:00 (4h), midday recharge 11:00-14:00 (3h -> 75%), evening discharge 16:00-20:00 (75% avg power)
        if (h >= 0 && h < 6) {
          bessPowerKw = -(chgEnergyKwh / 6);
          actionLabel = '夜間離峰充電（6h）';
        } else if (h >= 6 && h < 10) {
          bessPowerKw = Math.min(disPowerKw, baselineLoadKw);
          actionLabel = '上午半尖峰第 1 循環放電';
        } else if (h >= 11 && h < 14) {
          bessPowerKw = -((chgEnergyKwh * 0.75) / 3);
          actionLabel = '午間離峰補電（3h 上限 75%）';
        } else if (h >= 16 && h < 20) {
          bessPowerKw = Math.min(disPowerKw * 0.75, baselineLoadKw);
          actionLabel = '傍晚第 2 循環放電（75%）';
        }
      } else {
        // 1.0 cycle: night charge 00:00-05:00 (5h), evening discharge 16:00-20:00 (4h)
        if (h >= 0 && h < 5) {
          bessPowerKw = -(chgEnergyKwh / 5);
          actionLabel = '夜間離峰充電（5h）';
        } else if (h >= 16 && h < 20) {
          bessPowerKw = Math.min(disPowerKw, baselineLoadKw);
          actionLabel = '半尖峰放電（4h）';
        }
      }
    } else {
      // April CBL Protection Schedule: Avoid 16:00-20:00 completely so CBL stays at full natural load!
      if (isNonSummerMiddayRecharge) {
        if (h >= 0 && h < 6) {
          bessPowerKw = -(chgEnergyKwh / 6);
          actionLabel = '夜間離峰充電（6h）';
        } else if (h >= 6 && h < 10) {
          bessPowerKw = Math.min(disPowerKw, baselineLoadKw);
          actionLabel = '上午半尖峰放電（保護 16–20 CBL）';
        } else if (h >= 11 && h < 14) {
          bessPowerKw = -((chgEnergyKwh * 0.75) / 3);
          actionLabel = '午間離峰補電（75%）';
        } else if (h >= 14 && h < 16) {
          bessPowerKw = Math.min(disPowerKw * 0.75, baselineLoadKw);
          actionLabel = '午後半尖峰放電（避開 16–20）';
        } else if (h >= 20 && h < 22) {
          bessPowerKw = Math.min(disPowerKw * 0.75, baselineLoadKw);
          actionLabel = '夜間半尖峰放電（避開 16–20）';
        } else if (h >= 16 && h < 20) {
          actionLabel = 'CBL 基準保護禁放時段';
        }
      } else {
        if (h >= 0 && h < 5) {
          bessPowerKw = -(chgEnergyKwh / 5);
          actionLabel = '夜間離峰充電（5h）';
        } else if (h >= 14 && h < 16) {
          bessPowerKw = Math.min(disPowerKw, baselineLoadKw);
          actionLabel = '半尖峰移轉放電（前 2h）';
        } else if (h >= 20 && h < 22) {
          bessPowerKw = Math.min(disPowerKw, baselineLoadKw);
          actionLabel = '半尖峰移轉放電（後 2h）';
        } else if (h >= 16 && h < 20) {
          actionLabel = 'CBL 基準保護禁放時段';
        }
      }
    }

    const roundedBess = Number(bessPowerKw.toFixed(1));
    const netGridLoadKw = Number(Math.max(0, baselineLoadKw - roundedBess).toFixed(1));

    points.push({
      hour: h,
      label: `${String(h).padStart(2, '0')}:00`,
      tariffTier,
      tariffLabel,
      unitPriceNtd,
      isDrWindow,
      isLafWindow,
      isCblProtectedWindow,
      baselineLoadKw,
      bessPowerKw: roundedBess,
      netGridLoadKw,
      actionLabel,
    });
  }

  return points;
}

export function buildPracticalAdvisories(result: CalculatorResult): PracticalAdvisory[] {
  const { input, drEligibility, year1, finance } = result;
  const advisories: PracticalAdvisory[] = [];

  if (!drEligibility.meetsRegularContractMin100Kw) {
    advisories.push({
      id: 'contract-under-100',
      severity: 'critical',
      title: '契約容量未達日選時段型 100 kW 門檻',
      detail: `現行輸入經常契約容量為 ${input.contractCapacityKw.toLocaleString()} kW，低於台電《需量反應負載管理措施》第一條「經常契約容量 100 瓩以上（特）高壓用戶」申請資格，本系統已自動停用 DR 回饋。`,
      actionTip: '僅計算時間電價套利；若貴廠未來增設契約容量至 ≥ 100 kW 並採高壓供電，即可申請日選時段型 4 小時回饋。',
    });
  }

  if (drEligibility.isActive) {
    advisories.push({
      id: 'april-cbl-protection',
      severity: 'warning',
      title: '【關鍵實務】4 月份 CBL 前 20 日基準稀釋防範（避免自毀 DR 基準）',
      detail:
        '日選時段型基準用電容量（CBL）取 5 月執行前 20 個有效平日（約 3 月底至 4 月）16:00–20:00 平均需量。若 4 月份儲能照常於 16:00–20:00 放電，將壓低 CBL 基準導致 5–10 月 DR 回饋歸零或縮水。',
      actionTip:
        '4 月屬非夏月，半尖峰 06:00–11:00 與 14:00–24:00 單價完全相同！將 4 月放電改排於 06:00–11:00 或 14:00–16:00＋20:00–22:00，完全不損耗套利價差即可完整保住 CBL。',
    });
  }

  if (drEligibility.selectedNonSummerOverlapDays > 0 && drEligibility.isActive) {
    advisories.push({
      id: 'season-overlap',
      severity: 'info',
      title: `5/1–5/15 與 10/16–10/31 期間錯位已精準拆算（共 ${drEligibility.selectedNonSummerOverlapDays} 日）`,
      detail: `高壓／特高壓夏月為 5/16–10/15，與日選時段型執行期（5/1–10/31）重疊期間有 ${drEligibility.selectedNonSummerOverlapDays} 個工作日落於非夏月電價區間；且 115/2/1 起補假日自 DR 執行日排除但於電價表仍屬平日。`,
      actionTip:
        '本試算已嚴格區分夏月與非夏月 TOU 電價，不會誤將 5 月上半及 10 月下半高估為夏月尖峰單價，亦確認日選時段型「無基本電費扣減、無違約罰款」。',
    });
  }

  if (input.shiftType === 'three_shift') {
    const freeOffPeakQuota = Math.round(input.contractCapacityKw * 0.5);
    advisories.push({
      id: 'three-shift-offpeak-contract',
      severity: 'warning',
      title: '三班制深夜基載疊加充電：須檢核 0.5 倍免費離峰契約與變壓器上限',
      detail: `三班制工廠深夜基載常達經常契約 65%–85%，疊加儲能夜間充電（單次充電需電約 ${Math.round(year1.chargeEnergyPerCycleKwh).toLocaleString()} kWh）易使總需量突破經常契約容量。`,
      actionTip: `依台電電價表，事前申設離峰契約在「經常契約 × 0.5（約 ${freeOffPeakQuota.toLocaleString()} kW）」內免基本電費；若超出 1.5 倍須計費並檢核受電變壓器餘裕，且 EMS 須具備動態需量防超約控制。`,
    });
  } else {
    advisories.push({
      id: 'two-shift-anti-backfeed',
      severity: 'warning',
      title: '兩班制晚班收班檢核：表後儲能強制防逆流（零輸出）',
      detail: `台電表後併內線規範嚴禁逆送電至電網。兩班制工廠深夜離峰充電裕度極佳（免額外離峰契約），但須確認 16:00–20:00 晚班負載均高於儲能平均放電功率（約 ${Math.round(year1.dischargePower4hKw).toLocaleString()} kW）。`,
      actionTip:
        '若 19:00 後產線提前降載，恐迫使儲能降載輸出而影響 DR 執行率；建議透過台電 HVCS 確認近一年 16:00–20:00 最低 15 分鐘需量。',
    });
  }

  if (drEligibility.tierDropYear !== null) {
    advisories.push({
      id: 'dr-soh-cliff',
      severity: 'warning',
      title: `電池衰減預警：第 ${drEligibility.tierDropYear} 年 DR 執行率跌破級距門檻`,
      detail: `在固定約定抑低契約容量 ${drEligibility.appliedContractKw.toLocaleString()} kW 與年衰減 ${input.annualDegradationPct}% 條件下，第 ${drEligibility.tierDropYear} 年起執行率跨過扣減階梯，導致單度回饋下降。`,
      actionTip:
        '實務上可於次年度 5 月前依電池健康度（SOH）向台電重新調降約定抑低契約容量，即可持續鎖定 ≥ 95%（120% 扣減比率＝2.208 元/度）獎勵級距。',
    });
  }

  if (finance && finance.tenYearNetCashFlowNtd < 0) {
    advisories.push({
      id: 'negative-cashflow',
      severity: 'critical',
      title: '10 年累計節費低於目前填入之建置淨投入成本',
      detail: `依您自行填入之 ${finance.capexUnitPricePerKwh.toLocaleString()} 元/kWh 單價試算，10 年淨現金流為 ${Math.round(finance.tenYearNetCashFlowNtd).toLocaleString()} 元（尚未達 10 年回本）。`,
      actionTip:
        '建議檢視設備報價、確認是否符合經濟部能源署產業儲能補助資格，或搭配高壓契約容量優化與電力交易平台即時備轉進一步評估。',
    });
  }

  advisories.push({
    id: 'hvcs-ami-verification',
    severity: 'positive',
    title: '精準報價前必做：匯入台電 HVCS 15 分鐘 AMI 實測負載資料',
    detail:
      '本工具係依台電現行三段式電價表、115/2/1 日選時段型法規與典型班別模型進行 30 秒初評；實際場址受產線排班、功因調整、季節空調負載與行業電價係數影響。',
    actionTip:
      '正式簽約與 EMS 排程設計前，請協助客戶以工商憑證登入台電「高壓用戶服務入口網站（HVCS）」匯出近 12 個月每 15 分鐘需量紀錄進行逐筆模擬。',
  });

  return advisories;
}

export function formatNtd(value: number, showDecimals = false): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(value);
}

export function formatCapacity(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatWanNtd(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—';
  const wan = value / 10000;
  return `${new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(wan)} 萬元`;
}

export function buildAuditSummaryText(result: CalculatorResult): string {
  const { input, year1, tenYearTotals, drEligibility, finance } = result;
  const tariff = TARIFF_PLANS[input.voltageType];
  const calendar = CALENDAR_DATA[input.calendarYear];
  const shiftLabel = input.shiftType === 'two_shift' ? '兩班制' : '三班制';
  const methodLabel =
    input.methodology === 'strict_engineering'
      ? `嚴謹工程口徑（DoD ${input.dodPct}% × √RTE ${input.rtePct}%）`
      : `業務速算口徑（公式 0.9 視同可用 AC，充電計 RTE ${input.rtePct}%）`;

  const lines = [
    `【工商業表後儲能方案收益評估摘要】`,
    `客戶名稱：${input.companyName || '（未填寫）'}`,
    `條件設定：經常契約 ${formatCapacity(input.contractCapacityKw)} kW｜${tariff.shortLabel}｜${shiftLabel}｜基準年 ${calendar.label}`,
    `建議建置容量：${formatCapacity(result.effectiveCapacityKwh)} kWh（公式：${formatCapacity(input.contractCapacityKw)} × 0.8 × 4 × 0.9 = ${formatCapacity(result.formulaCapacityKwh)} kWh${input.useManualCapacity ? '，已手動覆寫' : ''}）`,
    `工程口徑：${methodLabel}｜首年單次可用放電 ${formatNtd(year1.dischargeEnergyPerCycleKwh, true)} kWh（4h 平均 ${formatNtd(year1.dischargePower4hKw, true)} kW）｜單次購電充電 ${formatNtd(year1.chargeEnergyPerCycleKwh, true)} kWh`,
    `--------------------------------------------------`,
    `■ 首年預估總電費節省：${formatWanNtd(year1.totalAnnualSavingsNtd, 2)}（${formatNtd(Math.round(year1.totalAnnualSavingsNtd))} 元／年）`,
    `  1. 夏月時間電價套利（${result.summerWorkdays} 日，淨價差 ${result.summerNetSpread.toFixed(2)} 元/度）：${formatWanNtd(year1.summerNetArbitrageNtd, 2)}`,
    `  2. 非夏月時間電價套利（${result.nonSummerWorkdays} 日 × ${input.nonSummerCyclesPerDay} 次/日，淨價差 ${result.nonSummerNetSpread.toFixed(2)} 元/度）：${formatWanNtd(year1.nonSummerNetArbitrageNtd, 2)}`,
    drEligibility.isActive
      ? `  3. 日選時段型 4h DR 回饋（${drEligibility.selectedDays} 日，約定 ${formatNtd(drEligibility.appliedContractKw)} kW，首年執行率 ${year1.drExecutionRatePct.toFixed(1)}% → ${Math.round(year1.drMultiplier * 100)}% 扣減 ${year1.drEffectiveRatePerKwh.toFixed(3)} 元/度）：${formatWanNtd(year1.drAnnualDeductionNtd, 2)}`
      : `  3. 日選時段型 4h DR 回饋：未計入（${drEligibility.disabledReason}）`,
    `■ 10 年累計預估節費（年衰減 ${input.annualDegradationPct}%，第 10 年 SOH ${tenYearTotals.year10SohPct.toFixed(1)}%）：${formatWanNtd(tenYearTotals.totalSavingsNtd, 1)}`,
  ];

  if (finance) {
    lines.push(
      `■ 業務自填報價試算（${formatNtd(finance.capexUnitPricePerKwh)} 元/kWh）：總建置 ${formatWanNtd(finance.grossCapexNtd, 1)}${finance.includeMoeaSubsidy ? ` − 能源署補助預估 ${formatWanNtd(finance.moeaSubsidyNtd, 1)} = 淨投入 ${formatWanNtd(finance.netCapexNtd, 1)}` : ''}｜靜態回收 ${finance.simplePaybackYears !== null ? `${finance.simplePaybackYears.toFixed(1)} 年` : '—'}｜含衰減回收 ${finance.degradedPaybackYears !== null ? `${finance.degradedPaybackYears.toFixed(1)} 年` : '> 10 年'}`
    );
  }

  lines.push(
    `--------------------------------------------------`,
    `法規依據：台電 114/10/01 生效三段式電價表（115/12/16 決議不調整）＆ 115/02/01 日選時段型（電業字第1158003270號）。週六扣 RTE 必虧損不計套利；日選時段型無基本電費扣減、無罰款；實務須注意 4 月 CBL 保護並以 HVCS 15 分鐘 AMI 精算。`
  );

  return lines.join('\n');
}
