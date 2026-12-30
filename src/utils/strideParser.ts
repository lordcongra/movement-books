/**
 * Stride Mileage CSV Parser
 * Pride In Movement Physical Therapy — Financial & Tax Management
 *
 * Parses Stride Tax app Mileage Report CSV exports:
 * Columns: Date, Distance, Job, Tax Deduction Value, Record Type, Details
 *
 * 100% client-side parsing. All monetary math uses cents-safe rounding helpers.
 */

import Papa from 'papaparse';
import type { ExpenseRecord, StrideParseResult } from '../types/expense';
import { roundCurrency, sumAmounts } from './currencyMath';
import { normalizeDate } from './dateUtils';
import { generateExpenseFingerprint } from './fingerprint';
import { calculateMileageDeduction, getIrsMileageRateForDate } from './mileageRates';

export interface StrideParseOptions {
  filename?: string;
  defaultYear?: number;
}

/**
 * Returns true if a CSV header line matches Stride's Mileage Report format.
 */
export function isStrideMileageCsvHeader(headerLine: string): boolean {
  const lower = headerLine.toLowerCase();
  return (
    lower.includes('distance') &&
    lower.includes('tax deduction value') &&
    lower.includes('record type')
  );
}

function findHeader(keys: string[], aliases: string[]): string | undefined {
  const lowerAliases = aliases.map((a) => a.toLowerCase());
  return keys.find((k) => lowerAliases.includes(k.toLowerCase().trim()));
}

function parseMiles(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? Math.max(0, val) : 0;
  }
  if (typeof val === 'string') {
    const cleaned = val.replace(/\b(mi|miles?)\b/gi, '').replace(/,/g, '').trim();
    if (!cleaned) return 0;
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? Math.max(0, num) : 0;
  }
  return 0;
}

function parseCurrencyValue(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? roundCurrency(Math.abs(val)) : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const cleaned = trimmed.replace(/[$,()]/g, '').trim();
    if (!cleaned) return null;
    const num = parseFloat(cleaned);
    return Number.isFinite(num) ? roundCurrency(Math.abs(num)) : null;
  }
  return null;
}

/**
 * Parses a Stride Mileage Report CSV string into typed Travel & Mileage ExpenseRecords.
 */
export function parseStrideCsv(
  csvText: string,
  options?: StrideParseOptions
): StrideParseResult {
  const records: ExpenseRecord[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  let totalParsed = 0;
  let totalMiles = 0;
  let zeroDistanceSkipped = 0;

  if (!csvText || !csvText.trim()) {
    return {
      records,
      totalParsed: 0,
      totalMiles: 0,
      totalDeduction: 0,
      zeroDistanceSkipped: 0,
      warnings,
      errors: ['CSV file is empty.'],
    };
  }

  const parsed = Papa.parse<Record<string, string>>(csvText.trim(), {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors.length > 0) {
    for (const err of parsed.errors.slice(0, 5)) {
      warnings.push(`Row ${err.row ?? '?'}: ${err.message}`);
    }
  }

  const fields = parsed.meta.fields || [];
  const dateCol = findHeader(fields, ['Date']);
  const distanceCol = findHeader(fields, ['Distance', 'Miles']);
  const jobCol = findHeader(fields, ['Job', 'Category']);
  const valueCol = findHeader(fields, ['Tax Deduction Value', 'Deduction Value', 'Deduction', 'Amount']);
  const recordTypeCol = findHeader(fields, ['Record Type', 'Type']);
  const detailsCol = findHeader(fields, ['Details', 'Notes', 'Description']);

  if (!dateCol || !distanceCol) {
    return {
      records,
      totalParsed: 0,
      totalMiles: 0,
      totalDeduction: 0,
      zeroDistanceSkipped: 0,
      warnings,
      errors: ['Missing required Stride mileage columns ("Date" and "Distance").'],
    };
  }

  // Track identical tuples within the same file so legitimate duplicate trips on
  // the same day are preserved while re-uploads still deduplicate deterministically.
  const seenCounts = new Map<string, number>();

  for (const row of parsed.data) {
    const rawDate = (row[dateCol] || '').trim();
    const rawDistance = (row[distanceCol] || '').trim();

    // Skip repeated header rows if two Stride CSVs were concatenated
    if (
      rawDate.toLowerCase() === 'date' &&
      rawDistance.toLowerCase() === 'distance'
    ) {
      continue;
    }

    if (!rawDate) continue;

    const normalizedDate = normalizeDate(rawDate);
    if (!normalizedDate) {
      warnings.push(`Skipped row with unrecognized date: "${rawDate}"`);
      continue;
    }

    totalParsed += 1;

    const miles = parseMiles(rawDistance);
    const parsedValue = valueCol ? parseCurrencyValue(row[valueCol]) : null;
    const ratePreset = getIrsMileageRateForDate(normalizedDate);
    const deductionAmount =
      parsedValue !== null ? parsedValue : calculateMileageDeduction(miles, ratePreset.rate);

    if (miles <= 0 || deductionAmount <= 0) {
      zeroDistanceSkipped += 1;
      continue;
    }

    const job = (jobCol ? row[jobCol] : '')?.trim() || '';
    const recordType = (recordTypeCol ? row[recordTypeCol] : '')?.trim().toLowerCase() || 'automatic';
    const details = (detailsCol ? row[detailsCol] : '')?.trim() || '';

    const vendor =
      job && job.toLowerCase() !== 'other'
        ? `Stride (${job})`
        : 'Stride Mileage Log';

    const descParts = [`Business Mileage (${miles.toFixed(2)} mi, ${recordType})`];
    const description = details
      ? `${descParts[0]}: ${details}`
      : descParts[0];

    const seedKey = `${normalizedDate}|${vendor}|${deductionAmount}|${description}`;
    const occurrence = (seenCounts.get(seedKey) || 0) + 1;
    seenCounts.set(seedKey, occurrence);

    const fingerprintDesc = occurrence > 1 ? `${description} #${occurrence}` : description;
    const id = generateExpenseFingerprint({
      date: normalizedDate,
      vendor,
      amount: deductionAmount,
      description: fingerprintDesc,
    });

    const notesParts = [`${miles.toFixed(2)} mi`, recordType];
    if (job) notesParts.push(`Job: ${job}`);
    if (parsedValue === null) notesParts.push(`Rate: $${ratePreset.rate.toFixed(3)}/mi`);
    if (options?.filename) notesParts.push(`File: ${options.filename}`);

    records.push({
      id,
      date: normalizedDate,
      vendor,
      description,
      amount: deductionAmount,
      isSplit: false,
      splits: [],
      category: 'Travel & Mileage',
      businessAmount: deductionAmount,
      personalAmount: 0,
      paymentMethod: 'Personal Vehicle (Standard Mileage)',
      notes: notesParts.join(' • '),
      hash: id,
    });

    totalMiles += miles;
  }

  // Avoid floating-point drift on total miles (keep 3 decimals max like Stride)
  totalMiles = Math.round(totalMiles * 1000) / 1000;
  const totalDeduction = sumAmounts(records.map((r) => r.amount));

  return {
    records,
    totalParsed,
    totalMiles,
    totalDeduction,
    zeroDistanceSkipped,
    warnings,
    errors,
  };
}
