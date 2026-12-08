import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import JsBarcode from 'jsbarcode';
import { getOrderReceipt, type OrderReceiptReport } from '../services/orderService';

interface OrderReceiptModalProps {
  order: { orderNumber: string };
  onClose: () => void;
}

const formatInr = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({ order, onClose }) => {
  const [receipt, setReceipt] = useState<OrderReceiptReport | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [printHeightMm, setPrintHeightMm] = useState(220);
  const barcodeRef = useRef<SVGSVGElement>(null);
  const receiptPaperRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const paper = receiptPaperRef.current;
    if (!paper) return;

    const heightMm = Math.ceil((paper.scrollHeight * 25.4) / 96);
    setPrintHeightMm(Math.max(heightMm + 12, 46));
    window.requestAnimationFrame(() => window.print());
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setReceipt(null);

    getOrderReceipt(order.orderNumber)
      .then((report) => {
        if (active) setReceipt(report);
      })
      .catch((requestError: unknown) => {
        if (active) setError(requestError instanceof Error ? requestError.message : 'Could not load this receipt.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [order.orderNumber, retryCount]);

  useEffect(() => {
    if (!receipt?.barcodeValue || !barcodeRef.current) return;
    JsBarcode(barcodeRef.current, receipt.barcodeValue, {
      format: 'CODE128',
      lineColor: '#122023',
      width: 2,
      height: 52,
      margin: 0,
      displayValue: false,
    });
  }, [receipt?.barcodeValue]);

  return createPortal(
    <AnimatePresence>
      <motion.div
        className="receipt-print-overlay fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-6"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <style>{`
          @media print {
            @page {
              size: 80mm ${printHeightMm}mm;
              margin: 0;
            }

            body * {
              visibility: hidden !important;
            }

            html,
            body {
              width: 80mm !important;
              height: auto !important;
              margin: 0 !important;
              padding: 0 !important;
              background: #fff !important;
            }

            body > *:not(.receipt-print-overlay) {
              display: none !important;
            }

            .receipt-print-overlay,
            .receipt-print-overlay * {
              visibility: visible !important;
            }

            .receipt-print-overlay {
              position: static !important;
              display: block !important;
              width: 80mm !important;
              height: auto !important;
              overflow: visible !important;
              margin: 0 auto !important;
              padding: 0 !important;
              background: #fff !important;
            }

            .receipt-print-paper {
              position: relative !important;
              width: 74mm !important;
              max-width: none !important;
              max-height: none !important;
              height: auto !important;
              overflow: visible !important;
              margin: 0 auto !important;
              padding: 3mm !important;
              box-shadow: none !important;
              transform: none !important;
            }

            .receipt-print-controls {
              display: none !important;
            }
          }
        `}</style>
        <motion.div
          ref={receiptPaperRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-receipt-title"
          aria-busy={loading}
          className="receipt-print-paper relative my-auto max-h-[92vh] w-full max-w-lg overflow-y-auto bg-white px-6 py-7 text-[#292929] shadow-2xl sm:px-9"
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.2 }}
        >
          <div className="receipt-print-controls">
            <button
              type="button"
              onClick={handlePrint}
              aria-label="Print or save receipt"
              title="Print or save receipt"
              disabled={loading || !receipt || !!error}
              className="absolute right-12 top-3 flex h-9 w-9 items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f1f1f1] hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Printer className="h-5 w-5" />
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="receipt-print-controls absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f1f1f1] hover:text-black"
          >
            <X className="h-5 w-5" />
          </button>

          {loading && (
            <p role="status" className="py-16 text-center font-mono-tabular text-sm text-[#6F6F6F]">
              Loading your receipt…
            </p>
          )}

          {!loading && error && (
            <section className="py-12 text-center">
              <h2 id="order-receipt-title" className="text-lg font-bold text-[#122023]">Receipt unavailable</h2>
              <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>
              <button
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
                className="mt-5 rounded-lg bg-[#122023] px-4 py-2 text-sm font-bold text-white hover:bg-[#188D44]"
              >
                Try again
              </button>
            </section>
          )}

          {!loading && !error && receipt && (
            <>
              <header className="border-b border-dashed border-[#aaa] pb-5 text-center font-mono-tabular">
                <img
                  src="/assets/images/Logo.png"
                  alt={receipt.organization.name}
                  className="mx-auto mb-2 h-14 max-w-[190px] object-contain"
                />
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#188D44]">
                  {receipt.organization.name}
                </p>
                {receipt.organization.address && (
                  <p className="mt-1 text-[11px] text-[#777]">{receipt.organization.address}</p>
                )}
                <p className="mt-1 text-[11px] text-[#777]">
                  <a className="hover:underline" href={`tel:${receipt.organization.phone}`}>
                    {receipt.organization.phone}
                  </a>
                  {' · '}
                  <a className="hover:underline" href={`mailto:${receipt.organization.email}`}>
                    {receipt.organization.email}
                  </a>
                </p>
                <a
                  className="mt-1 inline-block text-[11px] text-[#188D44] hover:underline"
                  href={receipt.organization.website}
                  target="_blank"
                  rel="noreferrer"
                >
                  {receipt.organization.website}
                </a>
                <h2 id="order-receipt-title" className="mt-3 text-xl font-black uppercase tracking-wide text-[#122023]">
                  Payment receipt
                </h2>
                <span className="mt-2 inline-flex rounded-full bg-[#188D44]/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#188D44]">
                  {receipt.status}
                </span>
              </header>

              <section className="space-y-2 border-b border-dashed border-[#aaa] py-4 font-mono-tabular text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-[#777]">RECEIPT</span>
                  <span className="text-right font-bold">{receipt.receiptNumber}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#777]">ORDER</span>
                  <span className="text-right font-bold">{receipt.orderNumber}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#777]">PAID AT</span>
                  <time className="text-right" dateTime={receipt.paidAt}>{receipt.paidAtDisplay}</time>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#777]">CUSTOMER</span>
                  <span className="text-right">{receipt.customerName}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#777]">PAYMENT</span>
                  <span className="text-right capitalize">{receipt.paymentMethod}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#777]">TRANSACTION</span>
                  <span className="break-all text-right">{receipt.transactionReference}</span>
                </div>
              </section>

              <section className="border-b border-dashed border-[#aaa] py-4 font-mono-tabular text-xs">
                <p className="mb-3 text-center font-bold tracking-[0.18em]">— ITEMS —</p>
                {receipt.items.map((item, index) => (
                  <div key={`${item.productName}-${index}`} className="mb-3 last:mb-0">
                    <div className="flex justify-between gap-3">
                      <span className="font-semibold">{item.productName}</span>
                      <span className="shrink-0">{formatInr(item.lineTotalInr)}</span>
                    </div>
                    <p className="mt-1 pl-3 text-[#888]">
                      {item.quantity} @ {formatInr(item.unitPriceInr)}
                    </p>
                  </div>
                ))}
              </section>

              <section className="space-y-2 border-b border-dashed border-[#aaa] py-4 font-mono-tabular text-xs">
                <div className="flex justify-between gap-3">
                  <span>SUBTOTAL</span>
                  <span>{formatInr(receipt.subtotalInr)}</span>
                </div>
                <div className="flex justify-between gap-3 border-t border-[#555] pt-2 text-sm font-black">
                  <span>TOTAL PAID ({receipt.currency})</span>
                  <span>{formatInr(receipt.totalAmountInr)}</span>
                </div>
                <p className="pt-1 text-center text-[#777]">{receipt.amountInWords}</p>
              </section>

              <section className="border-b border-dashed border-[#aaa] py-4 text-center font-mono-tabular">
                <svg
                  ref={barcodeRef}
                  role="img"
                  aria-label={`Barcode ${receipt.barcodeValue}`}
                  className="mx-auto h-[52px] w-full max-w-[320px]"
                />
                <p className="mt-2 break-all text-xs font-bold tracking-wider text-[#122023]">
                  {receipt.barcodeValue}
                </p>
              </section>

              <section className="border-b border-dashed border-[#aaa] py-4 text-center font-mono-tabular">
                <p className="text-xs font-semibold text-[#122023]">
                  {receipt.sponsoredMealsCount} {receipt.sponsoredMealsCount === 1 ? 'meal' : 'meals'} supported.
                </p>
                <p className="mt-1 text-xs text-[#777]">{receipt.thankYouMessage}</p>
              </section>
            </>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
};
