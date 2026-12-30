/**
 * Business Mileage Expense Calculator Modal
 * Converts driven business miles (e.g. from Stride app) into a Schedule C
 * Travel & Mileage expense using IRS standard mileage rates.
 */

import React, { useState } from 'react';
import { Car, Info, X } from 'lucide-react';
import type { ExpenseRecord } from '../../types/expense';
import { formatCurrency } from '../../utils/currencyMath';
import {
  MILEAGE_RATE_PRESETS,
  calculateMileageDeduction,
  formatMileageRate,
  getIrsMileageRateForDate,
} from '../../utils/mileageRates';
import './MileageExpenseModal.css';

interface MileageExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAdd: (expense: Omit<ExpenseRecord, 'id' | 'businessAmount' | 'personalAmount'>) => void;
}

function getTodayIso(): string {
  return new Date().toISOString().substring(0, 10);
}

export const MileageExpenseModal: React.FC<MileageExpenseModalProps> = ({
  isOpen,
  onClose,
  onAdd,
}) => {
  const initialDate = getTodayIso();
  const initialPreset = getIrsMileageRateForDate(initialDate);

  const [date, setDate] = useState(initialDate);
  const [milesStr, setMilesStr] = useState('');
  const [rateStr, setRateStr] = useState(String(initialPreset.rate));
  const [source, setSource] = useState('Stride Mileage Log');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const miles = parseFloat(milesStr);
  const rate = parseFloat(rateStr);
  const validMiles = Number.isFinite(miles) && miles > 0 ? miles : 0;
  const validRate = Number.isFinite(rate) && rate > 0 ? rate : 0;
  const calculatedTotal = calculateMileageDeduction(validMiles, validRate);

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    const matched = getIrsMileageRateForDate(nextDate);
    setRateStr(String(matched.rate));
  };

  const handlePresetClick = (presetRate: number) => {
    setRateStr(String(presetRate));
    setErrorMsg(null);
  };

  const handleResetAndClose = () => {
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (validMiles <= 0) {
      setErrorMsg('Please enter a valid positive number of business miles.');
      return;
    }
    if (validRate <= 0) {
      setErrorMsg('Please enter a valid mileage rate per mile.');
      return;
    }
    if (calculatedTotal <= 0) {
      setErrorMsg('Calculated deduction must be greater than $0.00.');
      return;
    }

    const vendorName = source.trim() || 'IRS Standard Mileage';
    const description = `Business Mileage: ${validMiles} mi @ ${formatMileageRate(validRate)}`;
    const defaultNote = `${validMiles} business miles × $${validRate.toFixed(3)}/mi`;

    onAdd({
      date,
      vendor: vendorName,
      description,
      amount: calculatedTotal,
      isSplit: false,
      splits: [],
      category: 'Travel & Mileage',
      paymentMethod: 'Personal Vehicle (Standard Mileage)',
      notes: notes.trim() ? `${notes.trim()} (${defaultNote})` : defaultNote,
    });

    setMilesStr('');
    setNotes('');
    setErrorMsg(null);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={handleResetAndClose} role="dialog" aria-modal="true">
      <div className="modal-dialog mileage-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-group">
            <div className="modal-icon-badge">
              <Car size={20} aria-hidden="true" />
            </div>
            <div>
              <h2>Log Business Mileage</h2>
              <p className="modal-subtitle">
                Auto-calculate your Schedule C Line 9 deduction from total miles
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={handleResetAndClose}
            aria-label="Close modal"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body form-grid">
            {/* Live Deduction Preview */}
            <div className="mileage-preview-card" aria-live="polite">
              <div>
                <div className="mileage-preview-label">Estimated Tax Deduction</div>
                <div className="mileage-preview-formula">
                  {validMiles > 0 ? validMiles : '0'} mi × ${validRate.toFixed(3)}/mi
                </div>
              </div>
              <div className="mileage-preview-total">{formatCurrency(calculatedTotal)}</div>
            </div>

            {errorMsg && <div className="mileage-error-msg">{errorMsg}</div>}

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="mileage_miles">Business Miles *</label>
                <input
                  id="mileage_miles"
                  type="number"
                  step="any"
                  min="0"
                  placeholder="e.g., 963.992"
                  className="modal-input mileage-input-highlight"
                  value={milesStr}
                  onChange={(e) => {
                    setMilesStr(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  autoFocus
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="mileage_date">Log Date *</label>
                <input
                  id="mileage_date"
                  type="date"
                  className="modal-input"
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label htmlFor="mileage_rate">IRS Standard Rate ($/mile) *</label>
              <input
                id="mileage_rate"
                type="number"
                step="0.001"
                min="0.001"
                placeholder="0.760"
                className="modal-input"
                value={rateStr}
                onChange={(e) => {
                  setRateStr(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                required
              />
              <div className="mileage-rate-presets" role="group" aria-label="IRS mileage rate presets">
                {MILEAGE_RATE_PRESETS.map((preset) => {
                  const isActive = Math.abs(validRate - preset.rate) < 0.0001;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`mileage-preset-btn ${isActive ? 'active' : ''}`}
                      onClick={() => handlePresetClick(preset.rate)}
                      title={`Effective ${preset.effectiveRange}`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mileage-info-note">
              <Info size={16} className="mileage-info-note-icon" aria-hidden="true" />
              <span>
                <strong>2026 mid-year rate change:</strong> The IRS rate was <strong>72.5¢/mi</strong>{' '}
                from Jan 1–Jun 30, 2026 and <strong>76.0¢/mi</strong> from Jul 1–Dec 31, 2026. If your
                Stride total spans both halves, you can log each half separately for exact reporting.
              </span>
            </div>

            <div className="form-group">
              <label htmlFor="mileage_source">Source / Log Label</label>
              <input
                id="mileage_source"
                type="text"
                placeholder="e.g., Stride Mileage Log"
                className="modal-input"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="mileage_notes">Notes / Business Purpose (Optional)</label>
              <input
                id="mileage_notes"
                type="text"
                placeholder="e.g., Mobile PT patient visits & clinic errands"
                className="modal-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={handleResetAndClose}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={calculatedTotal <= 0}>
              Save Mileage Expense ({formatCurrency(calculatedTotal)})
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
