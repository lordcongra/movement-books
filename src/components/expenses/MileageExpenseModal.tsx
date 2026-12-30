/**
 * Business Mileage Expense Calculator Modal
 * Converts driven business miles (e.g. from Stride app) into a Schedule C
 * Travel & Mileage expense using IRS standard mileage rates.
 */

import React, { useState } from 'react';
import { Car, Info, Percent, X } from 'lucide-react';
import type { ExpenseRecord } from '../../types/expense';
import { formatCurrency } from '../../utils/currencyMath';
import {
  MILEAGE_RATE_PRESETS,
  calculateMileageDeduction,
  formatMileageRate,
  getIrsMileageRateForDate,
} from '../../utils/mileageRates';
import { ExciseTaxSplitPanel } from './ExciseTaxSplitPanel';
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
  const initialEndDate = getTodayIso();
  const initialStartDate = initialEndDate.startsWith('2026-')
    ? parseInt(initialEndDate.substring(5, 7), 10) >= 7
      ? '2026-07-01'
      : '2026-01-01'
    : `${initialEndDate.substring(0, 4)}-01-01`;
  const initialPreset = getIrsMileageRateForDate(initialEndDate);

  const [activeTab, setActiveTab] = useState<'mileage' | 'excise'>('mileage');
  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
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
  const spans2026RateChange =
    Boolean(startDate && endDate) &&
    startDate <= '2026-06-30' &&
    endDate >= '2026-07-01';

  const handleEndDateChange = (nextDate: string) => {
    setEndDate(nextDate);
    const matched = getIrsMileageRateForDate(nextDate);
    setRateStr(String(matched.rate));
    if (errorMsg) setErrorMsg(null);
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
    if (startDate && endDate && startDate > endDate) {
      setErrorMsg('Start date must be on or before the end date.');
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
    const rangeLabel =
      startDate && endDate && startDate !== endDate
        ? `${startDate} to ${endDate}`
        : endDate || startDate;
    const description = `Business Mileage (${rangeLabel}): ${validMiles} mi @ ${formatMileageRate(validRate)}`;
    const defaultNote = `${validMiles} business miles (${rangeLabel}) × $${validRate.toFixed(3)}/mi`;

    onAdd({
      date: endDate || startDate,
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
              <h2>{activeTab === 'mileage' ? 'Log Business Mileage' : 'Vehicle Excise Tax Split'}</h2>
              <p className="modal-subtitle">
                {activeTab === 'mileage'
                  ? 'Auto-calculate your Schedule C Line 9 deduction from total miles'
                  : 'Compare personal vs. business miles to split Schedule C Line 23 excise tax'}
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

        <div className="mileage-modal-tabs" role="tablist" aria-label="Mileage calculator mode">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mileage'}
            className={`mileage-tab-btn ${activeTab === 'mileage' ? 'active' : ''}`}
            onClick={() => setActiveTab('mileage')}
          >
            <Car size={15} aria-hidden="true" />
            <span>Standard Mileage</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'excise'}
            className={`mileage-tab-btn ${activeTab === 'excise' ? 'active' : ''}`}
            onClick={() => setActiveTab('excise')}
          >
            <Percent size={15} aria-hidden="true" />
            <span>Excise Tax Split</span>
          </button>
        </div>

        {activeTab === 'excise' ? (
          <ExciseTaxSplitPanel onAdd={onAdd} onClose={handleResetAndClose} />
        ) : (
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

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="mileage_start_date">Start Date</label>
                <input
                  id="mileage_start_date"
                  type="date"
                  className="modal-input"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                />
              </div>

              <div className="form-group">
                <label htmlFor="mileage_end_date">End Date *</label>
                <input
                  id="mileage_end_date"
                  type="date"
                  className="modal-input"
                  value={endDate}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  required
                />
              </div>
            </div>

            {spans2026RateChange && (
              <div className="mileage-error-msg">
                This date range crosses July 1, 2026, when the IRS rate changed from 72.5¢/mi to
                76.0¢/mi. For exact reporting, log Jan–Jun and Jul–Dec as two separate entries.
              </div>
            )}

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
        )}
      </div>
    </div>
  );
};
