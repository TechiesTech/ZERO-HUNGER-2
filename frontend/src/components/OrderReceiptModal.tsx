import React from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';

export interface OrderReceiptItem {
  name: string;
  quantity: number;
  unitPriceInr: number;
}

export interface OrderReceiptData {
  orderNumber: string;
  customerName: string;
  customerEmail?: string;
  totalAmountInr: number;
  sponsoredMealsCount: number;
  createdAt: string;
  paymentMethod?: string;
}

interface OrderReceiptModalProps {
  order: OrderReceiptData;
  items: OrderReceiptItem[];
  onClose: () => void;
}

const formatInr = (amount: number) => `₹${amount.toLocaleString('en-IN')}`;

export const OrderReceiptModal: React.FC<OrderReceiptModalProps> = ({ order, items, onClose }) => (
  <AnimatePresence>
    <motion.div
      className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/70 p-3 sm:p-6"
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
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="order-receipt-title"
        className="relative my-auto max-h-[92vh] w-full max-w-md overflow-y-auto bg-white px-6 py-7 text-[#292929] shadow-2xl sm:px-9"
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.98 }}
        transition={{ duration: 0.2 }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close receipt"
          className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-[#555] transition-colors hover:bg-[#f1f1f1] hover:text-black"
        >
          <X className="h-5 w-5" />
        </button>

        <header className="border-b border-dashed border-[#aaa] pb-5 text-center font-mono-tabular">
          <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-[#B9FF2C] text-xl font-black text-[#122023]">
            ZH
          </div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#188D44]">Zero Hunger</p>
          <h2 id="order-receipt-title" className="mt-2 text-xl font-black uppercase tracking-wide text-[#122023]">
            Order receipt
          </h2>
          <p className="mt-1 text-xs text-[#777]">Thank you for nourishing a community</p>
        </header>

        <section className="space-y-2 border-b border-dashed border-[#aaa] py-4 font-mono-tabular text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-[#777]">DATE</span>
            <span className="text-right">{order.createdAt}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#777]">ORDER</span>
            <span className="text-right font-bold">{order.orderNumber}</span>
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-[#777]">CUSTOMER</span>
            <span className="text-right">{order.customerName}</span>
          </div>
          {order.customerEmail && (
            <p className="break-all text-right text-[11px] text-[#777]">{order.customerEmail}</p>
          )}
        </section>

        <section className="border-b border-dashed border-[#aaa] py-4 font-mono-tabular text-xs">
          <p className="mb-3 text-center font-bold tracking-[0.18em]">— ORDERS —</p>
          {items.map((item, index) => (
            <div key={`${item.name}-${index}`} className="mb-3 last:mb-0">
              <div className="flex justify-between gap-3">
                <span className="font-semibold">{item.name}</span>
                <span className="shrink-0">{formatInr(item.unitPriceInr * item.quantity)}</span>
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
            <span>{formatInr(items.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0))}</span>
          </div>
          <div className="flex justify-between gap-3 border-t border-[#555] pt-2 text-sm font-black">
            <span>TOTAL PAID</span>
            <span>{formatInr(order.totalAmountInr)}</span>
          </div>
          <p className="pt-1 text-[#777]">
            PAYMENT <span className="float-right text-[#292929]">{order.paymentMethod || 'RAZORPAY'} · SUCCESS</span>
          </p>
        </section>

        <footer className="pt-4 text-center font-mono-tabular text-xs text-[#777]">
          <p className="font-semibold text-[#122023]">
            {order.sponsoredMealsCount} {order.sponsoredMealsCount === 1 ? 'meal' : 'meals'} supported for a child.
          </p>
          <p className="mt-3">Thank you. Together, we move closer to zero hunger.</p>
        </footer>
      </motion.div>
    </motion.div>
  </AnimatePresence>
);
