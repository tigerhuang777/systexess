import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CALENDAR_DATA,
  DR_DAILY_PROGRAM,
  MOEA_SUBSIDY_INFO,
  TARIFF_PLANS,
} from '../data/taipowerData.ts';
import {
  buildAuditSummaryText,
  buildHourlySchedule,
  calculateBessEvaluation,
  calculateDailyDrDeduction,
  calculateFormulaCapacityKwh,
  createDefaultInput,
  formatCapacity,
  getDrDeductionMultiplier,
} from './calculator.ts';
import { parseInputFromSearchParams, serializeInputToSearchParams } from './urlState.ts';

function assertClose(actual: number, expected: number, epsilon = 1e-4, label = ''): void {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= epsilon,
    `${label ? `${label}: ` : ''}expected ${actual} to be within ${epsilon} of ${expected} (diff=${diff})`
  );
}

describe('Taipower 114/10/01 official tariff & calendar constants', () => {
  it('matches official High Voltage & Extra-High Voltage 3-stage fixed-peak rates', () => {
    const hv = TARIFF_PLANS.high_voltage;
    assert.deepEqual(hv.demandCharges.regular, { summer: 223.6, nonSummer: 166.9 });
    assert.deepEqual(hv.demandCharges.offPeak, { summer: 44.7, nonSummer: 33.3 });
    assert.equal(hv.energyCharges.summer.peak, 9.39);
    assert.equal(hv.energyCharges.summer.semiPeak, 5.85);
    assert.equal(hv.energyCharges.summer.offPeak, 2.53);
    assert.equal(hv.energyCharges.summer.saturdaySemiPeak, 2.6);
    assert.equal(hv.energyCharges.nonSummer.peak, null);
    assert.equal(hv.energyCharges.nonSummer.semiPeak, 5.47);
    assert.equal(hv.energyCharges.nonSummer.offPeak, 2.32);
    assert.equal(hv.energyCharges.nonSummer.saturdaySemiPeak, 2.41);

    const ehv = TARIFF_PLANS.extra_high_voltage;
    assert.deepEqual(ehv.demandCharges.regular, { summer: 217.3, nonSummer: 160.6 });
    assert.deepEqual(ehv.demandCharges.offPeak, { summer: 43.4, nonSummer: 32.1 });
    assert.equal(ehv.energyCharges.summer.peak, 8.69);
    assert.equal(ehv.energyCharges.summer.semiPeak, 5.38);
    assert.equal(ehv.energyCharges.summer.offPeak, 2.4);
    assert.equal(ehv.energyCharges.summer.saturdaySemiPeak, 2.5);
    assert.equal(ehv.energyCharges.nonSummer.semiPeak, 5.03);
    assert.equal(ehv.energyCharges.nonSummer.offPeak, 2.18);
    assert.equal(ehv.energyCharges.nonSummer.saturdaySemiPeak, 2.31);
  });

  it('verifies 2026 & 2027 annual arbitrage workdays (250d) and DR execution days (125d / 85d)', () => {
    const y2026 = CALENDAR_DATA[2026];
    assert.equal(y2026.summer.arbitrageWorkdays, 106);
    assert.equal(y2026.nonSummer.arbitrageWorkdays, 144);
    assert.equal(y2026.summer.arbitrageWorkdays + y2026.nonSummer.arbitrageWorkdays, 250);
    assert.equal(y2026.drMonths.reduce((s, m) => s + m.executionDays, 0), 125);
    assert.equal(y2026.drMonths.reduce((s, m) => s + m.summerOverlapDays, 0), 105);
    assert.equal(y2026.drMonths.reduce((s, m) => s + m.nonSummerOverlapDays, 0), 20);
    assert.equal(
      y2026.drMonths.filter((m) => m.month >= 6 && m.month <= 9).reduce((s, m) => s + m.executionDays, 0),
      85
    );

    const y2027 = CALENDAR_DATA[2027];
    assert.equal(y2027.summer.arbitrageWorkdays, 107);
    assert.equal(y2027.nonSummer.arbitrageWorkdays, 143);
    assert.equal(y2027.summer.arbitrageWorkdays + y2027.nonSummer.arbitrageWorkdays, 250);
    assert.equal(y2027.drMonths.reduce((s, m) => s + m.executionDays, 0), 125);
    assert.equal(y2027.drMonths.reduce((s, m) => s + m.summerOverlapDays, 0), 106);
    assert.equal(y2027.drMonths.reduce((s, m) => s + m.nonSummerOverlapDays, 0), 19);
    assert.equal(
      y2027.drMonths.filter((m) => m.month >= 6 && m.month <= 9).reduce((s, m) => s + m.executionDays, 0),
      85
    );
  });
});

describe('Suggested capacity formula (契約容量 × 0.8 × 4 × 0.9)', () => {
  it('calculates exact formula capacity for standard factory contract sizes', () => {
    assert.equal(calculateFormulaCapacityKwh(500), 1440);
    assert.equal(calculateFormulaCapacityKwh(1000), 2880);
    assert.equal(calculateFormulaCapacityKwh(2000), 5760);
    assert.equal(calculateFormulaCapacityKwh(3000), 8640);
    assert.equal(calculateFormulaCapacityKwh(5000), 14400);
    assert.equal(calculateFormulaCapacityKwh(8000), 23040);
  });

  it('supports manual capacity override while preserving formula reference', () => {
    const res = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      useManualCapacity: true,
      manualCapacityKwh: 3200,
    });
    assert.equal(res.formulaCapacityKwh, 2880);
    assert.equal(res.effectiveCapacityKwh, 3200);
    assert.equal(res.nominalPower4hKw, 800);
  });
});

describe('Zero-double-counting RTE net arbitrage & methodology A vs B', () => {
  it('matches tariff_research Table 3.3 annual per-kWh-AC arbitrage benchmarks (2027, RTE 85%)', () => {
    const base = {
      ...createDefaultInput(),
      calendarYear: 2027 as const,
      rtePct: 85,
      drEnabled: false,
    };

    const hv1 = calculateBessEvaluation({ ...base, voltageType: 'high_voltage', nonSummerCyclesPerDay: 1.0 });
    assertClose(hv1.summerNetSpread, 9.39 - 2.53 / 0.85, 1e-6);
    assertClose(hv1.nonSummerNetSpread, 5.47 - 2.32 / 0.85, 1e-6);
    assert.equal(Math.round(hv1.perKwhAcAnnualArbitrageY1), 1078);
    assert.ok(hv1.saturdaySummerNetSpread < 0);
    assert.ok(hv1.saturdayNonSummerNetSpread < 0);

    const hv175 = calculateBessEvaluation({ ...base, voltageType: 'high_voltage', nonSummerCyclesPerDay: 1.75 });
    assert.equal(Math.round(hv175.perKwhAcAnnualArbitrageY1), 1372);

    const ehv1 = calculateBessEvaluation({ ...base, voltageType: 'extra_high_voltage', nonSummerCyclesPerDay: 1.0 });
    assert.equal(Math.round(ehv1.perKwhAcAnnualArbitrageY1), 980);

    const ehv175 = calculateBessEvaluation({ ...base, voltageType: 'extra_high_voltage', nonSummerCyclesPerDay: 1.75 });
    assert.equal(Math.round(ehv175.perKwhAcAnnualArbitrageY1), 1245);
  });

  it('prevents double-counting RTE in both strict_engineering and sales_quick methodologies', () => {
    const strictRes = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      methodology: 'strict_engineering',
      dodPct: 90,
      rtePct: 85,
      drEnabled: false,
    });
    const expectedStrictDis = 2880 * 0.9 * Math.sqrt(0.85);
    assertClose(strictRes.year1.dischargeEnergyPerCycleKwh, expectedStrictDis, 1e-6);
    assertClose(strictRes.year1.chargeEnergyPerCycleKwh, expectedStrictDis / 0.85, 1e-6);
    assertClose(
      strictRes.year1.dischargeEnergyPerCycleKwh / strictRes.year1.chargeEnergyPerCycleKwh,
      0.85,
      1e-8
    );
    const effectiveSummerNetPerDis =
      strictRes.year1.summerNetArbitrageNtd /
      (strictRes.summerWorkdays * strictRes.year1.dischargeEnergyPerCycleKwh);
    assertClose(effectiveSummerNetPerDis, 9.39 - 2.53 / 0.85, 1e-8);

    const quickRes = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      methodology: 'sales_quick',
      dodPct: 90,
      rtePct: 85,
      drEnabled: false,
    });
    assertClose(quickRes.year1.dischargeEnergyPerCycleKwh, 2880, 1e-6);
    assertClose(quickRes.year1.chargeEnergyPerCycleKwh, 2880 / 0.85, 1e-6);
    assertClose(quickRes.year1.dischargePower4hKw, 720, 1e-6);
    const quickSummerNetPerDis =
      quickRes.year1.summerNetArbitrageNtd /
      (quickRes.summerWorkdays * quickRes.year1.dischargeEnergyPerCycleKwh);
    assertClose(quickSummerNetPerDis, 9.39 - 2.53 / 0.85, 1e-8);
  });
});

describe('DR 4-hour official Article 5 formula, boundaries & thresholds', () => {
  it('matches Taipower 115/4/28 official briefing examples and dr_research golden example', () => {
    const ex1 = calculateDailyDrDeduction(1000, 800);
    assert.equal(ex1.cappedExecutionRatePct, 80.0);
    assert.equal(ex1.multiplier, 1.0);
    assertClose(ex1.dailyDeductionNtd, 5888, 1e-6);
    assertClose(ex1.dailyDeductionNtd * 22, 129536, 1e-6);

    const ex2 = calculateDailyDrDeduction(1000, 1000);
    assert.equal(ex2.cappedExecutionRatePct, 100.0);
    assert.equal(ex2.multiplier, 1.2);
    assertClose(ex2.dailyDeductionNtd, 8832, 1e-6);
    assertClose(ex2.dailyDeductionNtd * 125, 1104000, 1e-6);

    const golden = calculateDailyDrDeduction(540, 602.64);
    assert.equal(golden.cappedExecutionRatePct, 111.6);
    assert.equal(golden.multiplier, 1.2);
    assertClose(golden.dailyDeductionNtd, 5322.51648, 1e-4);
    assert.equal(Math.round(golden.dailyDeductionNtd * 125), 665315);
  });

  it('enforces exact tier boundaries (<60%, 60%, 79.9%, 80%, 94.9%, 95%, 120%, >120% cap)', () => {
    assert.equal(getDrDeductionMultiplier(59.9), 0);
    assert.equal(getDrDeductionMultiplier(60.0), 0.8);
    assert.equal(getDrDeductionMultiplier(79.9), 0.8);
    assert.equal(getDrDeductionMultiplier(80.0), 1.0);
    assert.equal(getDrDeductionMultiplier(94.9), 1.0);
    assert.equal(getDrDeductionMultiplier(95.0), 1.2);
    assert.equal(getDrDeductionMultiplier(120.0), 1.2);

    const below60 = calculateDailyDrDeduction(100, 59.9);
    assert.equal(below60.multiplier, 0);
    assert.equal(below60.dailyDeductionNtd, 0);

    const at60 = calculateDailyDrDeduction(100, 60.0);
    assert.equal(at60.effectiveRatePerKwh, 1.472);
    assertClose(at60.dailyDeductionNtd, 100 * 0.6 * 4 * 1.84 * 0.8, 1e-6);

    const at80 = calculateDailyDrDeduction(100, 80.0);
    assert.equal(at80.effectiveRatePerKwh, 1.84);

    const at95 = calculateDailyDrDeduction(100, 95.0);
    assert.equal(at95.effectiveRatePerKwh, 2.208);

    const at120 = calculateDailyDrDeduction(100, 120.0);
    assert.equal(at120.cappedExecutionRatePct, 120.0);
    assertClose(at120.dailyDeductionNtd, 10.5984 * 100, 1e-6);

    const over120 = calculateDailyDrDeduction(100, 150.0);
    assert.equal(over120.rawExecutionRatePct, 150.0);
    assert.equal(over120.cappedExecutionRatePct, 120.0);
    assertClose(over120.dailyDeductionNtd, at120.dailyDeductionNtd, 1e-8);
  });

  it('auto-disables DR when contractCapacityKw < 100 kW or curtailment < 20 kW', () => {
    const lowContract = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 80,
      drEnabled: true,
    });
    assert.equal(lowContract.drEligibility.meetsRegularContractMin100Kw, false);
    assert.equal(lowContract.drEligibility.isActive, false);
    assert.equal(lowContract.year1.drAnnualDeductionNtd, 0);

    const lowCurtailment = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 100,
      useManualCapacity: true,
      manualCapacityKwh: 80,
      drEnabled: true,
    });
    assert.equal(lowCurtailment.drEligibility.meetsRegularContractMin100Kw, true);
    assert.equal(lowCurtailment.drEligibility.meetsCurtailmentMin20Kw, false);
    assert.equal(lowCurtailment.drEligibility.isActive, false);
    assert.equal(lowCurtailment.year1.drAnnualDeductionNtd, 0);

    assert.equal(calculateDailyDrDeduction(19.9, 19.9).dailyDeductionNtd, 0);
    assert.equal(DR_DAILY_PROGRAM.hasDemandChargeDeduction, false);
    assert.equal(DR_DAILY_PROGRAM.hasNonCompliancePenalty, false);
  });

  it('accurately sums selected DR months (full 5-10 = 125d, core 6-9 = 85d)', () => {
    const full = calculateBessEvaluation({
      ...createDefaultInput(),
      calendarYear: 2026,
      drSelectedMonths: [5, 6, 7, 8, 9, 10],
    });
    assert.equal(full.drEligibility.selectedDays, 125);
    assert.equal(full.drEligibility.selectedSummerOverlapDays, 105);
    assert.equal(full.drEligibility.selectedNonSummerOverlapDays, 20);

    const coreSummer = calculateBessEvaluation({
      ...createDefaultInput(),
      calendarYear: 2026,
      drSelectedMonths: [6, 7, 8, 9],
    });
    assert.equal(coreSummer.drEligibility.selectedDays, 85);
    assert.equal(coreSummer.drEligibility.selectedSummerOverlapDays, 85);
    assert.equal(coreSummer.drEligibility.selectedNonSummerOverlapDays, 0);
  });
});

describe('10-year SOH degradation & DR cliff detection', () => {
  it('applies (1 - d)^(t-1) degradation and detects cliff drop when no golden buffer is reserved', () => {
    const unbuffered = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      methodology: 'sales_quick',
      annualDegradationPct: 2.0,
      drEnabled: true,
      customDrContractKw: 720,
    });

    assert.equal(unbuffered.yearlyProjections.length, 10);
    assertClose(unbuffered.yearlyProjections[0].sohPct, 100, 1e-6);
    assertClose(unbuffered.yearlyProjections[9].sohPct, Math.pow(0.98, 9) * 100, 1e-6);

    assert.equal(unbuffered.yearlyProjections[0].drMultiplier, 1.2);
    assert.equal(unbuffered.yearlyProjections[2].drMultiplier, 1.2);
    assertClose(unbuffered.yearlyProjections[3].drExecutionRatePct, 94.1, 0.1);
    assert.equal(unbuffered.yearlyProjections[3].drMultiplier, 1.0);
    assert.equal(unbuffered.drEligibility.tierDropYear, 4);

    const golden = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      methodology: 'sales_quick',
      annualDegradationPct: 2.0,
      drEnabled: true,
      drScenario: 'golden_95',
      customDrContractKw: null,
    });
    assert.equal(golden.drEligibility.appliedContractKw, Math.floor(720 * 0.89));
    assert.equal(golden.yearlyProjections[0].drMultiplier, 1.2);
    assert.equal(golden.yearlyProjections[7].drMultiplier, 1.2);
    assert.ok(golden.tenYearTotals.totalDrDeductionNtd > unbuffered.tenYearTotals.totalDrDeductionNtd);
  });
});

describe('Optional CAPEX quote & MOEA subsidy (strictly blank by default)', () => {
  it('returns null finance when no sales CAPEX unit price is provided', () => {
    const res = calculateBessEvaluation(createDefaultInput());
    assert.equal(res.input.capexUnitPricePerKwh, null);
    assert.equal(res.finance, null);
  });

  it('correctly applies MOEA subsidy caps (500萬/MWh, max 10 MWh, max 50% CAPEX)', () => {
    const normal = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      capexUnitPricePerKwh: 15000,
      includeMoeaSubsidy: true,
    });
    assert.ok(normal.finance !== null);
    assertClose(normal.finance.grossCapexNtd, 2880 * 15000, 1e-2);
    assertClose(normal.finance.moeaSubsidyNtd, 2.88 * MOEA_SUBSIDY_INFO.subsidyPerMwhNtd, 1e-2);
    assert.equal(normal.finance.moeaSubsidyCappedBy, 'per_mwh');

    const max10Mwh = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 8000,
      capexUnitPricePerKwh: 15000,
      includeMoeaSubsidy: true,
    });
    assert.ok(max10Mwh.finance !== null);
    assert.equal(max10Mwh.finance.moeaSubsidyNtd, 50_000_000);
    assert.equal(max10Mwh.finance.moeaSubsidyCappedBy, 'max_10mwh');

    const max50Pct = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 1000,
      capexUnitPricePerKwh: 8000,
      includeMoeaSubsidy: true,
    });
    assert.ok(max50Pct.finance !== null);
    assertClose(max50Pct.finance.moeaSubsidyNtd, 2880 * 8000 * 0.5, 1e-2);
    assert.equal(max50Pct.finance.moeaSubsidyCappedBy, 'max_50pct');
  });
});

describe('24-hour schedule & URL query state roundtrip', () => {
  it('protects 16:00-20:00 with zero discharge during April CBL schedule', () => {
    const res = calculateBessEvaluation(createDefaultInput());
    const april = buildHourlySchedule(res, 'april_cbl');
    assert.equal(april.length, 24);
    for (let h = 16; h < 20; h++) {
      assert.equal(april[h].isCblProtectedWindow, true);
      assert.equal(april[h].bessPowerKw, 0);
    }
  });

  it('roundtrips all parameters cleanly through URL search params', () => {
    const customInput = {
      ...createDefaultInput(),
      companyName: '測試半導體公司',
      contractCapacityKw: 3000,
      voltageType: 'extra_high_voltage' as const,
      shiftType: 'three_shift' as const,
      useManualCapacity: true,
      manualCapacityKwh: 9000,
      methodology: 'sales_quick' as const,
      dodPct: 85,
      rtePct: 88,
      calendarYear: 2027 as const,
      nonSummerCyclesPerDay: 1.75 as const,
      annualDegradationPct: 2.5,
      drEnabled: true,
      drSelectedMonths: [6, 7, 8, 9],
      drScenario: 'steady_80' as const,
      customDrContractKw: 1800,
      capexUnitPricePerKwh: 12000,
      includeMoeaSubsidy: true,
    };
    const qs = serializeInputToSearchParams(customInput);
    const parsed = parseInputFromSearchParams(`?${qs}`);
    assert.deepEqual(parsed, customInput);
  });

  it('keeps default contractCapacityKw and annualDegradationPct when URL has unrelated or partial params', () => {
    const utmOnly = parseInputFromSearchParams('?utm_source=line&fbclid=abc123');
    assert.equal(utmOnly.contractCapacityKw, 1000);
    assert.equal(utmOnly.annualDegradationPct, 2.0);
    assert.equal(utmOnly.voltageType, 'high_voltage');

    const partialEhv = parseInputFromSearchParams('?v=ehv&sh=3');
    assert.equal(partialEhv.contractCapacityKw, 1000);
    assert.equal(partialEhv.voltageType, 'extra_high_voltage');
    assert.equal(partialEhv.shiftType, 'three_shift');
    assert.equal(partialEhv.nonSummerCyclesPerDay, 1.75);
    assert.equal(partialEhv.annualDegradationPct, 2.5);

    const explicitZero = parseInputFromSearchParams('?kw=0&deg=0');
    assert.equal(explicitZero.contractCapacityKw, 0);
    assert.equal(explicitZero.annualDegradationPct, 0);
  });

  it('preserves fractional suggested capacities (e.g. 80 kW -> 230.4 kWh) without integer truncation', () => {
    assert.equal(calculateFormulaCapacityKwh(80), 230.4);
    assert.equal(formatCapacity(230.4), '230.4');
    assert.equal(formatCapacity(2880), '2,880');

    const res80 = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 80,
    });
    const summary = buildAuditSummaryText(res80);
    assert.ok(summary.includes('230.4 kWh'), `Expected 230.4 kWh in summary, got:\n${summary}`);
  });

  it('scales 24h schedule to actual <100 kW contract capacity and marks DR window inactive', () => {
    const res80 = calculateBessEvaluation({
      ...createDefaultInput(),
      contractCapacityKw: 80,
      drEnabled: true,
    });
    assert.equal(res80.drEligibility.isActive, false);
    const summer80 = buildHourlySchedule(res80, 'summer');
    const maxLoad = Math.max(...summer80.map((p) => p.baselineLoadKw));
    assert.ok(maxLoad <= 80, `Expected max baseline load <= 80 kW for 80 kW contract, got ${maxLoad}`);
    assert.ok(maxLoad > 50, `Expected realistic baseline load > 50 kW for 80 kW contract, got ${maxLoad}`);
    for (const p of summer80) {
      assert.equal(p.isDrWindow, false);
    }
  });
});

