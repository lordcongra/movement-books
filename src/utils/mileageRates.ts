/**
 * IRS Standard Business Mileage Rates & Calculation Helpers
 * Pride In Movement Physical Therapy — Financial & Tax Management
 *
 * Uses cents-safe rounding via roundCurrency().
 */

import type { ExpenseRecord } from '../types/expense';
import { roundCurrency } from './currencyMath';

export interface MileageRatePreset {
  id: string;
  label: string;
  shortLabel: string;
  rate: number; // Dollars per mile (e.g., 0.725 = 72.5¢/mi)
  effectiveRange: string;
}

/**
 * Standard IRS business mileage rate presets.
 * Note: For 2026, the IRS announced a mid-year rate increase effective July 1, 2026.
 */
export const MILEAGE_RATE_PRESETS: MileageRatePreset[] = [
  {
    id: '2026_h2',
    label: '2026 Jul–Dec (76.0¢/mi)',
    shortLabel: '2026 H2',
    rate: 0.76,
    effectiveRange: '2026-07-01 to 2026-12-31',
  },
  {
    id: '2026_h1',
    label: '2026 Jan–Jun (72.5¢/mi)',
    shortLabel: '2026 H1',
    rate: 0.725,
    effectiveRange: '2026-01-01 to 2026-06-30',
  },
  {
    id: '2025',
    label: '2025 (70.0¢/mi)',
    shortLabel: '2025',
    rate: 0.7,
    effectiveRange: '2025-01-01 to 2025-12-31',
  },
  {
    id: '2024',
    label: '2024 (67.0¢/mi)',
    shortLabel: '2024',
    rate: 0.67,
    effectiveRange: '2024-01-01 to 2024-12-31',
  },
];

/**
 * Looks up the applicable IRS standard business mileage rate for an ISO date (YYYY-MM-DD).
 */
export function getIrsMileageRateForDate(dateIso: string): MileageRatePreset {
  if (dateIso.startsWith('2026-')) {
    const month = parseInt(dateIso.substring(5, 7), 10);
    if (Number.isFinite(month) && month <= 6) {
      return MILEAGE_RATE_PRESETS[1]; // 2026 H1: $0.725
    }
    return MILEAGE_RATE_PRESETS[0]; // 2026 H2: $0.76
  }
  if (dateIso.startsWith('2025-')) {
    return MILEAGE_RATE_PRESETS[2]; // 2025: $0.70
  }
  if (dateIso.startsWith('2024-')) {
    return MILEAGE_RATE_PRESETS[3]; // 2024: $0.67
  }
  // Default to the latest known IRS rate
  return MILEAGE_RATE_PRESETS[0];
}

/**
 * Calculates the deductible dollar amount for business mileage with cents-safe rounding.
 */
export function calculateMileageDeduction(miles: number, ratePerMile: number): number {
  if (!Number.isFinite(miles) || miles <= 0) return 0;
  if (!Number.isFinite(ratePerMile) || ratePerMile <= 0) return 0;
  return roundCurrency(miles * ratePerMile);
}

/**
 * Formats a per-mile rate cleanly, e.g. $0.725/mi or $0.76/mi.
 */
export function formatMileageRate(ratePerMile: number): string {
  if (!Number.isFinite(ratePerMile)) return '$0.00/mi';
  const cents = ratePerMile * 100;
  const formattedCents = Number.isInteger(cents) ? cents.toFixed(0) : cents.toFixed(1);
  return `${formattedCents}¢/mi ($${ratePerMile.toFixed(3)})`;
}

export interface ExtractedBusinessMiles {
  totalMiles: number;
  entryCount: number;
}

/**
 * Extracts total logged business miles for a given tax year from existing
 * "Travel & Mileage" expense records (supports both Stride CSV imports and
 * manual MileageExpenseModal entries).
 */
export function extractBusinessMilesFromRecords(
  records: ExpenseRecord[],
  year: number
): ExtractedBusinessMiles {
  const yearPrefix = String(year);
  let totalMiles = 0;
  let entryCount = 0;

  for (const record of records) {
    if (!record.date.startsWith(yearPrefix)) continue;

    const isMileageCategory =
      record.category === 'Travel & Mileage' ||
      (record.isSplit && record.splits.some((s) => s.category === 'Travel & Mileage'));
    if (!isMileageCategory) continue;

    const combinedText = `${record.description || ''} ${record.notes || ''}`;
    // Match patterns like "8.00 mi", "963.992 mi", "1,024.5 miles"
    const match = combinedText.match(/(\d[\d,]*(?:\.\d+)?)\s*(?:mi|miles?)\b/i);
    if (!match) continue;

    const parsed = parseFloat(match[1].replace(/,/g, ''));
    if (Number.isFinite(parsed) && parsed > 0) {
      totalMiles += parsed;
      entryCount += 1;
    }
  }

  return {
    totalMiles: Math.round(totalMiles * 1000) / 1000,
    entryCount,
  };
}

export interface ExciseTaxSplitResult {
  totalMiles: number;
  businessPct: number; // 0 to 100, rounded to 2 decimal places
  personalPct: number; // 0 to 100, strictly 100 - businessPct
  businessAmount: number; // cents-safe
  personalAmount: number; // cents-safe, strictly total - businessAmount
}

/**
 * Calculates the business-use percentage and exact split amounts for vehicle
 * excise tax (Schedule C Line 23). Strictly enforces:
 *   businessAmount + personalAmount === roundCurrency(exciseTaxAmount)
 */
export function calculateExciseTaxSplit(
  exciseTaxAmount: number,
  businessMiles: number,
  personalMiles: number
): ExciseTaxSplitResult {
  const safeTax = Number.isFinite(exciseTaxAmount) && exciseTaxAmount > 0 ? roundCurrency(exciseTaxAmount) : 0;
  const safeBiz = Number.isFinite(businessMiles) && businessMiles > 0 ? businessMiles : 0;
  const safePers = Number.isFinite(personalMiles) && personalMiles > 0 ? personalMiles : 0;
  const totalMiles = Math.round((safeBiz + safePers) * 1000) / 1000;

  if (totalMiles <= 0) {
    return {
      totalMiles: 0,
      businessPct: 0,
      personalPct: 0,
      businessAmount: 0,
      personalAmount: safeTax,
    };
  }

  const rawRatio = safeBiz / totalMiles;
  const businessPct = Math.round(rawRatio * 10000) / 100; // 2 decimal places
  const personalPct = Math.round((100 - businessPct) * 100) / 100;

  const businessAmount = roundCurrency(safeTax * rawRatio);
  const personalAmount = roundCurrency(safeTax - businessAmount);

  return {
    totalMiles,
    businessPct,
    personalPct,
    businessAmount,
    personalAmount,
  };
}
