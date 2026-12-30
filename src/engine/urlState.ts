import { createDefaultInput, type CalculatorInput } from './calculator.ts';
import type { CalendarYear, DrScenarioMode, MethodologyMode, ShiftType, VoltageType } from '../data/taipowerData.ts';

function parseOptionalNumber(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function serializeInputToSearchParams(input: CalculatorInput): string {
  const params = new URLSearchParams();
  if (input.companyName.trim()) params.set('co', input.companyName.trim());
  params.set('kw', String(input.contractCapacityKw));
  params.set('v', input.voltageType === 'extra_high_voltage' ? 'ehv' : 'hv');
  params.set('sh', input.shiftType === 'three_shift' ? '3' : '2');
  if (input.useManualCapacity && input.manualCapacityKwh !== null && input.manualCapacityKwh > 0) {
    params.set('mc', String(input.manualCapacityKwh));
  }
  params.set('m', input.methodology === 'sales_quick' ? 'quick' : 'strict');
  params.set('dod', String(input.dodPct));
  params.set('rte', String(input.rtePct));
  params.set('yr', String(input.calendarYear));
  params.set('nsc', String(input.nonSummerCyclesPerDay));
  params.set('deg', String(input.annualDegradationPct));
  params.set('dr', input.drEnabled ? '1' : '0');
  params.set('drm', input.drSelectedMonths.join(','));
  params.set('drs', input.drScenario);
  if (input.customDrContractKw !== null && input.customDrContractKw > 0) {
    params.set('drc', String(input.customDrContractKw));
  }
  if (input.capexUnitPricePerKwh !== null && input.capexUnitPricePerKwh > 0) {
    params.set('cap', String(input.capexUnitPricePerKwh));
    if (input.includeMoeaSubsidy) params.set('sub', '1');
  }
  return params.toString();
}

export function parseInputFromSearchParams(search: string): CalculatorInput {
  const defaults = createDefaultInput();
  const params = new URLSearchParams(search);
  if (Array.from(params.keys()).length === 0) {
    return defaults;
  }

  const co = params.get('co');
  const kwVal = parseOptionalNumber(params.get('kw'));
  const vRaw = params.get('v');
  const shRaw = params.get('sh');
  const mcVal = parseOptionalNumber(params.get('mc'));
  const mRaw = params.get('m');
  const dodVal = parseOptionalNumber(params.get('dod'));
  const rteVal = parseOptionalNumber(params.get('rte'));
  const yrVal = parseOptionalNumber(params.get('yr'));
  const nscVal = parseOptionalNumber(params.get('nsc'));
  const degVal = parseOptionalNumber(params.get('deg'));
  const drRaw = params.get('dr');
  const drmRaw = params.get('drm');
  const drsRaw = params.get('drs');
  const drcVal = parseOptionalNumber(params.get('drc'));
  const capVal = parseOptionalNumber(params.get('cap'));
  const subRaw = params.get('sub');

  const voltageType: VoltageType =
    vRaw === 'ehv' ? 'extra_high_voltage' : vRaw === 'hv' ? 'high_voltage' : defaults.voltageType;
  const shiftType: ShiftType =
    shRaw === '3' ? 'three_shift' : shRaw === '2' ? 'two_shift' : defaults.shiftType;
  const methodology: MethodologyMode =
    mRaw === 'quick' ? 'sales_quick' : mRaw === 'strict' ? 'strict_engineering' : defaults.methodology;
  const calendarYear: CalendarYear = yrVal === 2027 ? 2027 : 2026;
  const nonSummerCyclesPerDay: 1.0 | 1.75 =
    nscVal === 1.75 ? 1.75 : nscVal === 1 ? 1.0 : shiftType === 'three_shift' ? 1.75 : 1.0;

  let drSelectedMonths = defaults.drSelectedMonths;
  if (drmRaw !== null) {
    if (drmRaw.trim() === '') {
      drSelectedMonths = [];
    } else {
      const parsed = drmRaw
        .split(',')
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n >= 5 && n <= 10);
      drSelectedMonths = Array.from(new Set(parsed)).sort((a, b) => a - b);
    }
  }

  const validScenarios: DrScenarioMode[] = ['golden_95', 'steady_80', 'reduced_60'];
  const drScenario: DrScenarioMode = validScenarios.includes(drsRaw as DrScenarioMode)
    ? (drsRaw as DrScenarioMode)
    : defaults.drScenario;

  const hasValidCapex = capVal !== null && capVal > 0;

  return {
    companyName: co !== null ? co.slice(0, 80) : defaults.companyName,
    contractCapacityKw:
      kwVal !== null && kwVal >= 0 && kwVal <= 500000 ? kwVal : defaults.contractCapacityKw,
    voltageType,
    shiftType,
    useManualCapacity: mcVal !== null && mcVal > 0,
    manualCapacityKwh: mcVal !== null && mcVal > 0 ? mcVal : null,
    methodology,
    dodPct: dodVal !== null && dodVal >= 50 && dodVal <= 98 ? dodVal : defaults.dodPct,
    rtePct: rteVal !== null && rteVal >= 60 && rteVal <= 98 ? rteVal : defaults.rtePct,
    calendarYear,
    nonSummerCyclesPerDay,
    annualDegradationPct:
      degVal !== null && degVal >= 0 && degVal <= 10
        ? degVal
        : shiftType === 'three_shift'
          ? 2.5
          : 2.0,
    drEnabled: drRaw === '0' ? false : true,
    drSelectedMonths,
    drScenario,
    customDrContractKw: drcVal !== null && drcVal > 0 ? drcVal : null,
    capexUnitPricePerKwh: hasValidCapex ? capVal : null,
    includeMoeaSubsidy: hasValidCapex && subRaw === '1',
  };
}
