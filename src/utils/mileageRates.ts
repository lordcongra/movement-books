/**
 * IRS Standard Business Mileage Rates & Calculation Helpers
 * Pride In Movement Physical Therapy — Financial & Tax Management
 *
 * Uses cents-safe rounding via roundCurrency().
 */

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
