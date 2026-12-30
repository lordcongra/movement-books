/**
 * Expense Dropzone & CSV Importer
 * Supports Bank Statement CSVs, Stripe Activity Exports, and instant sample loaders.
 */

import { useState, useRef, useImperativeHandle, forwardRef, type DragEvent, type ChangeEvent } from 'react';
import {
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileSpreadsheet,
} from 'lucide-react';
import { parseBankCsv } from '../../utils/bankParser';
import { parseStripeCsv } from '../../utils/stripeParser';
import { isStrideMileageCsvHeader, parseStrideCsv } from '../../utils/strideParser';
import { formatCurrency } from '../../utils/currencyMath';
import { useExpenseStore } from '../../stores/expenseSlice';



interface ImportStatus {
  type: 'success' | 'warning' | 'error';
  message: string;
  details?: {
    added: number;
    duplicates: number;
    amount: number;
    filteredDeposits?: number;
  };
}

export interface ExpenseDropzoneHandle {
  triggerBankUpload: () => void;
  triggerStripeUpload: () => void;
}

export const ExpenseDropzone = forwardRef<ExpenseDropzoneHandle>((_, ref) => {
  const addExpenses = useExpenseStore((state) => state.addExpenses);
  const selectedYear = useExpenseStore((state) => state.selectedYear);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [importStatus, setImportStatus] = useState<ImportStatus | null>(null);

  useImperativeHandle(ref, () => ({
    triggerBankUpload: () => fileInputRef.current?.click(),
    triggerStripeUpload: () => fileInputRef.current?.click(),
  }));

  const processSingleCsv = (csvText: string, filename: string): ImportStatus => {
    const headerLine = (csvText.split(/\r?\n/)[0] || '').toLowerCase();
    const isStride = isStrideMileageCsvHeader(headerLine);
    const isItemizedStripe =
      (headerLine.includes('feature_name') || headerLine.includes('feature name')) &&
      (headerLine.includes('suite') || headerLine.includes('billing_status') || headerLine.includes('billing status'));
    const isStripe =
      !isStride && (headerLine.includes('fee') || headerLine.includes('balance transaction') || isItemizedStripe);

    if (isStride) {
      const strideRes = parseStrideCsv(csvText, { filename, defaultYear: selectedYear });

      if (strideRes.errors.length > 0 && strideRes.records.length === 0) {
        return {
          type: 'error',
          message: `Stride mileage import error: ${strideRes.errors.join(' ')}`,
        };
      }

      const { added, duplicates } = addExpenses(strideRes.records);
      const zeroMsg =
        strideRes.zeroDistanceSkipped > 0
          ? ` Skipped ${strideRes.zeroDistanceSkipped} zero-mile row${strideRes.zeroDistanceSkipped === 1 ? '' : 's'}.`
          : '';

      if (added === 0 && duplicates > 0) {
        return {
          type: 'warning',
          message: `All ${duplicates} Stride mileage trips in "${filename}" were already imported.${zeroMsg}`,
          details: { added: 0, duplicates, amount: 0 },
        };
      }

      return {
        type: 'success',
        message: `Imported ${added} Stride mileage trip${added === 1 ? '' : 's'} (${strideRes.totalMiles.toFixed(2)} mi • ${formatCurrency(strideRes.totalDeduction)} deduction).${zeroMsg}`,
        details: { added, duplicates, amount: strideRes.totalDeduction },
      };
    }

    if (isStripe) {
      const stripeRes = parseStripeCsv(csvText, { filename, defaultYear: selectedYear });

      if (stripeRes.errors.length > 0 && stripeRes.records.length === 0) {
        return {
          type: 'error',
          message: `Stripe import error: ${stripeRes.errors.join(' ')}`,
        };
      }

      const { added, duplicates } = addExpenses(stripeRes.records);

      if (added === 0 && duplicates > 0) {
        return {
          type: 'warning',
          message: `All ${duplicates} Stripe fee records in "${filename}" were already imported.`,
          details: { added: 0, duplicates, amount: 0 },
        };
      }
      return {
        type: 'success',
        message: `Imported ${added} Stripe processing fee record${added === 1 ? '' : 's'} (${formatCurrency(stripeRes.totalFees)} total fees).`,
        details: { added, duplicates, amount: stripeRes.totalFees },
      };
    }

    // Parse as Bank Statement or Google Sheets Expense / Food Log
    const bankRes = parseBankCsv(csvText, { filename, defaultYear: selectedYear });

    if (bankRes.errors.length > 0 && bankRes.records.length === 0) {
      return {
        type: 'error',
        message: `Import error: ${bankRes.errors.join(' ')}`,
      };
    }

    const { added, duplicates, updated } = addExpenses(bankRes.records);
    const isFood = /food|meal/i.test(filename);
    const logType = isFood ? 'food & meal log' : 'expense';

    if (added === 0 && updated === 0 && duplicates > 0) {
      return {
        type: 'warning',
        message: `All ${duplicates} ${logType} records in "${filename}" were already imported with their current categories.`,
        details: { added: 0, duplicates, amount: 0, filteredDeposits: bankRes.depositsSkipped },
      };
    }
    if (updated > 0 && added === 0) {
      return {
        type: 'success',
        message: `Updated ${updated} existing record${updated === 1 ? '' : 's'} in "${filename}" to ${isFood ? 'Meals (Tax Deductible)' : 'their updated category'}.${bankRes.depositsSkipped > 0 ? ` Filtered out ${bankRes.depositsSkipped} deposit row${bankRes.depositsSkipped === 1 ? '' : 's'}.` : ''}`,
        details: {
          added: 0,
          duplicates,
          amount: bankRes.totalExpenseAmount,
          filteredDeposits: bankRes.depositsSkipped,
        },
      };
    }
    const updateMsg = updated > 0 ? ` (and updated ${updated} existing records to ${isFood ? 'Meals (Tax Deductible)' : 'new category'})` : '';
    return {
      type: 'success',
      message: `Imported ${added} ${logType} record${added === 1 ? '' : 's'}${updateMsg} (${formatCurrency(bankRes.totalExpenseAmount)} total).${bankRes.depositsSkipped > 0 ? ` Filtered out ${bankRes.depositsSkipped} deposit/credit row${bankRes.depositsSkipped === 1 ? '' : 's'}.` : ''}`,
      details: {
        added,
        duplicates,
        amount: bankRes.totalExpenseAmount,
        filteredDeposits: bankRes.depositsSkipped,
      },
    };
  };

  const readFileText = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => resolve(String(event.target?.result ?? ''));
      reader.onerror = () => reject(new Error(`Could not read file "${file.name}".`));
      reader.readAsText(file);
    });

  const handleFiles = async (fileList: FileList) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsProcessing(true);
    setImportStatus(null);

    try {
      const results: ImportStatus[] = [];
      for (const file of files) {
        const text = await readFileText(file);
        results.push(processSingleCsv(text, file.name));
      }

      if (results.length === 1) {
        setImportStatus(results[0]);
      } else {
        const totalAdded = results.reduce((sum, r) => sum + (r.details?.added ?? 0), 0);
        const totalDuplicates = results.reduce((sum, r) => sum + (r.details?.duplicates ?? 0), 0);
        const totalAmount = results.reduce((sum, r) => sum + (r.details?.amount ?? 0), 0);
        const errors = results.filter((r) => r.type === 'error');

        if (errors.length === results.length) {
          setImportStatus({
            type: 'error',
            message: errors.map((e) => e.message).join(' | '),
          });
        } else if (totalAdded === 0 && totalDuplicates > 0) {
          setImportStatus({
            type: 'warning',
            message: `Processed ${files.length} files: all ${totalDuplicates} records were already imported.`,
            details: { added: 0, duplicates: totalDuplicates, amount: 0 },
          });
        } else {
          const errSuffix = errors.length > 0 ? ` (${errors.length} file error${errors.length === 1 ? '' : 's'})` : '';
          setImportStatus({
            type: errors.length > 0 ? 'warning' : 'success',
            message: `Imported ${totalAdded} records across ${files.length} files (${formatCurrency(totalAmount)} total).${errSuffix}`,
            details: { added: totalAdded, duplicates: totalDuplicates, amount: totalAmount },
          });
        }
      }
    } catch (err) {
      console.error('Error processing expense CSV:', err);
      setImportStatus({
        type: 'error',
        message: `Failed to process CSV: ${err instanceof Error ? err.message : 'Unknown parse error'}`,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      void handleFiles(files);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      void handleFiles(files);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="dropzone-card">
      <div
        className={`dropzone-area ${isDragging ? 'dragging' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        aria-label="Upload Bank or Stripe CSV"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            fileInputRef.current?.click();
          }
        }}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          style={{ display: 'none' }}
          onChange={handleFileChange}
        />

        <div className="dropzone-icon-container">
          {isProcessing ? (
            <Loader2 className="spinner" size={36} aria-hidden="true" />
          ) : (
            <UploadCloud size={36} aria-hidden="true" />
          )}
        </div>

        <div className="dropzone-text-group">
          <p className="dropzone-main-text">
            <strong>Click to upload</strong> or drag and drop Bank, Stripe, Stride Mileage, or Google Sheets CSV
          </p>
          <p className="dropzone-sub-text">
            Auto-detects bank debits, Stripe fees, Stride mileage logs (multiple files OK), and expense/food logs. 100% client-side privacy.
          </p>
        </div>


      </div>

      {importStatus && (
        <div className={`import-alert alert-${importStatus.type}`} role="alert">
          <div className="alert-icon-wrap">
            {importStatus.type === 'success' && <CheckCircle2 size={18} aria-hidden="true" />}
            {importStatus.type === 'warning' && <AlertTriangle size={18} aria-hidden="true" />}
            {importStatus.type === 'error' && <FileSpreadsheet size={18} aria-hidden="true" />}
          </div>
          <div className="alert-content">
            <p className="alert-message">{importStatus.message}</p>
            {importStatus.details && importStatus.details.duplicates > 0 && importStatus.details.added > 0 && (
              <p className="alert-duplicate-notice">
                ({importStatus.details.duplicates} duplicate records automatically filtered out)
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
});

ExpenseDropzone.displayName = 'ExpenseDropzone';
