/**
 * Vehicle Excise Tax Business-Use Split Panel
 * Compares logged business miles against personal (or total odometer) miles
 * to calculate an IRS-ready split between Schedule C Line 23 ("Licenses,
 * Certifications & Dues") and "Personal / Non-Deductible".
 */

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import type { ExpenseRecord } from '../../types/expense';
import { useExpenseStore } from '../../stores/expenseSlice';
import { formatCurrency, roundCurrency } from '../../utils/currencyMath';
import {
  calculateExciseTaxSplit,
  extractBusinessMilesFromRecords,
} from '../../utils/mileageRates';

interface ExciseTaxSplitPanelProps {
  onAdd: (expense: Omit<ExpenseRecord, 'id' | 'businessAmount' | 'personalAmount'>) => void;
  onClose: () => void;
}

type MileageInputMode = 'personal' | 'total';

const PERSONAL_MILES_STORAGE_PREFIX = 'movement_books_personal_miles_v1_';

let exciseSplitSeq = 0;
function nextExciseSplitId(label: string): string {
  exciseSplitSeq += 1;
  return `sp_excise_${exciseSplitSeq}_${label}`;
}

function getTodayIso(): string {
  return new Date().toISOString().substring(0, 10);
}

function loadSavedPersonalMiles(year: number): string {
  try {
    return localStorage.getItem(`${PERSONAL_MILES_STORAGE_PREFIX}${year}`) || '';
  } catch {
    return '';
  }
}

function savePersonalMiles(year: number, value: string): void {
  try {
    localStorage.setItem(`${PERSONAL_MILES_STORAGE_PREFIX}${year}`, value);
  } catch {
    // Ignore storage quota errors
  }
}

export const ExciseTaxSplitPanel: React.FC<ExciseTaxSplitPanelProps> = ({
  onAdd,
  onClose,
}) => {
  const records = useExpenseStore((s) => s.records);
  const selectedYear = useExpenseStore((s) => s.selectedYear);

  const detected = useMemo(
    () => extractBusinessMilesFromRecords(records, selectedYear),
    [records, selectedYear]
  );

  const [inputMode, setInputMode] = useState<MileageInputMode>('personal');
  const [businessMilesOverride, setBusinessMilesOverride] = useState<string | null>(null);
  const [otherMilesStr, setOtherMilesStr] = useState<string>(() =>
    loadSavedPersonalMiles(selectedYear)
  );
  const [exciseTaxStr, setExciseTaxStr] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayIso);
  const [vehicleLabel, setVehicleLabel] = useState<string>(
    `${selectedYear} Vehicle Excise Tax`
  );
  const [notes, setNotes] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const businessMilesStr =
    businessMilesOverride !== null
      ? businessMilesOverride
      : detected.totalMiles > 0
        ? String(detected.totalMiles)
        : '';

  const businessMiles = Math.max(0, parseFloat(businessMilesStr) || 0);
  const otherMiles = Math.max(0, parseFloat(otherMilesStr) || 0);
  const personalMiles =
    inputMode === 'personal'
      ? otherMiles
      : Math.max(0, Math.round((otherMiles - businessMiles) * 1000) / 1000);

  const totalExciseTax = roundCurrency(Math.max(0, parseFloat(exciseTaxStr) || 0));
  const splitResult = calculateExciseTaxSplit(
    totalExciseTax,
    businessMiles,
    personalMiles
  );

  const handleOtherMilesChange = (val: string) => {
    setOtherMilesStr(val);
    if (inputMode === 'personal') {
      savePersonalMiles(selectedYear, val);
    } else {
      const totalVal = parseFloat(val);
      if (Number.isFinite(totalVal) && totalVal >= businessMiles) {
        const derivedPersonal = Math.round((totalVal - businessMiles) * 1000) / 1000;
        savePersonalMiles(selectedYear, String(derivedPersonal));
      }
    }
    if (errorMsg) setErrorMsg(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (businessMiles <= 0) {
      setErrorMsg('Please enter your business miles (or import your Stride CSV first).');
      return;
    }
    if (inputMode === 'total' && otherMiles < businessMiles) {
      setErrorMsg('Total odometer miles must be greater than or equal to business miles.');
      return;
    }
    if (splitResult.totalMiles <= 0) {
      setErrorMsg('Total miles driven must be greater than 0.');
      return;
    }
    if (totalExciseTax <= 0) {
      setErrorMsg('Please enter the net vehicle excise tax paid ($).');
      return;
    }

    const label = vehicleLabel.trim() || `${selectedYear} Vehicle Excise Tax`;
    const ratioNote = `${businessMiles} business mi / ${splitResult.totalMiles} total mi = ${splitResult.businessPct.toFixed(2)}% business use`;

    onAdd({
      date,
      vendor: label,
      description: `Vehicle Excise Tax (${splitResult.businessPct.toFixed(2)}% biz • ${businessMiles}/${splitResult.totalMiles} mi)`,
      amount: totalExciseTax,
      isSplit: true,
      splits: [
        {
          id: nextExciseSplitId('biz'),
          type: 'business',
          amount: splitResult.businessAmount,
          percentage: splitResult.businessPct,
          category: 'Licenses, Certifications & Dues',
          notes: `Business portion (${ratioNote})`,
        },
        {
          id: nextExciseSplitId('pers'),
          type: 'personal',
          amount: splitResult.personalAmount,
          percentage: splitResult.personalPct,
          category: 'Personal / Non-Deductible',
          notes: `Personal portion (${personalMiles} personal mi)`,
        },
      ],
      category: 'Mixed / Split',
      paymentMethod: 'Bank Account / Debit',
      notes: notes.trim() ? `${notes.trim()} • ${ratioNote}` : ratioNote,
    });

    onClose();
  };

  return (
    <form onSubmit={handleSubmit}>
      <div className="modal-body form-grid">
        {/* Live Split Preview Card */}
        <div className="excise-preview-card" aria-live="polite">
          <div className="excise-preview-top">
            <div>
              <div className="mileage-preview-label">Business-Use Percentage</div>
              <div className="mileage-preview-formula">
                {businessMiles.toLocaleString(undefined, { maximumFractionDigits: 3 })} biz mi ÷{' '}
                {splitResult.totalMiles.toLocaleString(undefined, { maximumFractionDigits: 3 })} total mi
              </div>
            </div>
            <div className="mileage-preview-total">
              {splitResult.businessPct.toFixed(2)}%
            </div>
          </div>

          <div className="excise-ratio-bar" aria-hidden="true">
            <div
              className="excise-ratio-biz"
              style={{ width: `${Math.min(100, Math.max(0, splitResult.businessPct))}%` }}
            />
          </div>

          <div className="excise-split-summary-grid">
            <div className="excise-split-stat">
              <span className="excise-stat-label">Deductible (Line 23)</span>
              <strong className="excise-stat-biz">
                {formatCurrency(splitResult.businessAmount)}
              </strong>
            </div>
            <div className="excise-split-stat">
              <span className="excise-stat-label">Personal / Non-Deductible</span>
              <strong className="excise-stat-pers">
                {formatCurrency(splitResult.personalAmount)}
              </strong>
            </div>
            <div className="excise-split-stat">
              <span className="excise-stat-label">Total Check</span>
              <span className="excise-stat-check">
                <CheckCircle2 size={13} aria-hidden="true" />
                {formatCurrency(splitResult.businessAmount + splitResult.personalAmount)}
              </span>
            </div>
          </div>
        </div>

        {errorMsg && <div className="mileage-error-msg">{errorMsg}</div>}

        {/* Mileage Input Mode Toggle */}
        <div className="excise-mode-row">
          <span className="preset-label">Compare business miles against:</span>
          <div className="segment-type-toggle" role="group" aria-label="Mileage input mode">
            <button
              type="button"
              className={`type-toggle-btn ${inputMode === 'personal' ? 'active-business' : ''}`}
              onClick={() => {
                setInputMode('personal');
                setOtherMilesStr(loadSavedPersonalMiles(selectedYear));
                setErrorMsg(null);
              }}
            >
              Personal Miles
            </button>
            <button
              type="button"
              className={`type-toggle-btn ${inputMode === 'total' ? 'active-business' : ''}`}
              onClick={() => {
                setInputMode('total');
                const savedPers = parseFloat(loadSavedPersonalMiles(selectedYear));
                if (Number.isFinite(savedPers) && savedPers > 0) {
                  setOtherMilesStr(
                    String(Math.round((businessMiles + savedPers) * 1000) / 1000)
                  );
                } else {
                  setOtherMilesStr('');
                }
                setErrorMsg(null);
              }}
            >
              Total Odometer Miles
            </button>
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-group">
            <label htmlFor="excise_biz_miles">
              {selectedYear} Business Miles *
            </label>
            <input
              id="excise_biz_miles"
              type="number"
              step="any"
              min="0"
              placeholder="e.g., 963.992"
              className="modal-input"
              value={businessMilesStr}
              onChange={(e) => {
                setBusinessMilesOverride(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              required
            />
            {detected.entryCount > 0 && businessMilesOverride === null && (
              <span className="excise-helper-hint">
                Auto-summed from {detected.entryCount} logged {selectedYear} mileage{' '}
                {detected.entryCount === 1 ? 'entry' : 'entries'}
              </span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="excise_other_miles">
              {inputMode === 'personal'
                ? `${selectedYear} Personal Miles *`
                : `${selectedYear} Total Miles Driven *`}
            </label>
            <input
              id="excise_other_miles"
              type="number"
              step="any"
              min="0"
              placeholder={inputMode === 'personal' ? 'e.g., 9036' : 'e.g., 10000'}
              className="modal-input mileage-input-highlight"
              value={otherMilesStr}
              onChange={(e) => handleOtherMilesChange(e.target.value)}
              autoFocus
              required
            />
            {inputMode === 'total' && otherMiles >= businessMiles && otherMiles > 0 && (
              <span className="excise-helper-hint">
                Implies {personalMiles.toLocaleString(undefined, { maximumFractionDigits: 3 })} personal miles
              </span>
            )}
          </div>
        </div>

        <div className="form-row-2">
          <div className="form-group">
            <label htmlFor="excise_tax_amount">Net Excise Tax Paid ($) *</label>
            <input
              id="excise_tax_amount"
              type="number"
              step="0.01"
              min="0.01"
              placeholder="e.g., 980.28"
              className="modal-input mileage-input-highlight"
              value={exciseTaxStr}
              onChange={(e) => {
                setExciseTaxStr(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="excise_date">Payment Date *</label>
            <input
              id="excise_date"
              type="date"
              className="modal-input"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="excise_label">Vehicle / Label</label>
          <input
            id="excise_label"
            type="text"
            placeholder="e.g., Maine Vehicle Excise Tax (2026 Nissan Rogue)"
            className="modal-input"
            value={vehicleLabel}
            onChange={(e) => setVehicleLabel(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="excise_notes">Notes (Optional)</label>
          <input
            id="excise_notes"
            type="text"
            placeholder="e.g., Net excise tax after 2023 lease credit (excludes flat plate fee)"
            className="modal-input"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="mileage-info-note">
          <Info size={16} className="mileage-info-note-icon" aria-hidden="true" />
          <span>
            Saves as a balanced <strong>Mixed / Split</strong> transaction: the business portion goes
            to <strong>Licenses, Certifications &amp; Dues</strong> (Schedule C Line 23) and the
            remainder goes to <strong>Personal / Non-Deductible</strong>. Use only the{' '}
            <strong>net excise tax</strong> paid in {selectedYear} (exclude flat plate/agent fees).
          </span>
        </div>
      </div>

      <div className="modal-footer">
        <button type="button" className="btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn-primary"
          disabled={splitResult.businessAmount <= 0}
        >
          Save Split Excise Tax ({formatCurrency(splitResult.businessAmount)} deductible)
        </button>
      </div>
    </form>
  );
};
