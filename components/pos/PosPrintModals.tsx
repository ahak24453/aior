'use client';

import { useState, useMemo } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Printer,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Receipt,
  Send,
  FileBarChart2,
} from 'lucide-react';
import {
  buildOrderPrintJobs,
  dispatchInvoicePrint,
  dispatchOrderTickets,
  dispatchReportPrint,
  resolveCashierPrinter,
  type PrinterConfigPayload,
  type MenuItemPrinterLinkRow,
  type OrderItemForPrint,
  type InvoicePayload,
  type EndOfDayReportPayload,
} from '@/lib/print-client';

interface RestaurantPrintMeta {
  id: string;
  name: string;
  logo_url?: string | null;
  trn_number?: string | null;
  tax_rate_percent?: number | null;
  currency_code?: string | null;
  timezone?: string | null;
}

export interface PaymentBreakdownRow {
  method: string;
  amount: number;
  count: number;
}

export interface EndOfDaySummaryData {
  businessDate: string;
  timezone?: string;
  ordersCount: number;
  paidOrdersCount: number;
  cancelledOrdersCount: number;
  grossSubtotal: number;
  discountsTotal: number;
  taxTotal: number;
  tipsTotal: number;
  netSalesTotal: number;
  openingCash?: number;
  expectedCash?: number;
  closingCash?: number;
  variance?: number;
  editLogsCount?: number;
  paymentsBreakdown: PaymentBreakdownRow[];
}

/* =========================================================================
   1) ConfirmOrderModal -> Send Order + Print KOT per Printer Section
   ========================================================================= */
export function ConfirmOrderModal({
  open,
  onClose,
  supabase,
  restaurant,
  orderNumber,
  orderType = 'dine_in',
  tableNumber,
  guestsCount,
  orderNotes,
  items,
  printers,
  links,
  onOrderConfirmed,
}: {
  open: boolean;
  onClose: () => void;
  supabase: SupabaseClient;
  restaurant: RestaurantPrintMeta;
  orderNumber: string | number;
  orderType?: string;
  tableNumber?: string | null;
  guestsCount?: number | null;
  orderNotes?: string | null;
  items: OrderItemForPrint[];
  printers: PrinterConfigPayload[];
  links: MenuItemPrinterLinkRow[];
  onOrderConfirmed?: (orderId?: string) => Promise<void> | void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const kotJobs = useMemo(
    () =>
      buildOrderPrintJobs({
        printers,
        links,
        orderItems: items,
      }),
    [printers, links, items]
  );

  if (!open) return null;

  const handleSendOrder = async () => {
    if (submitting || items.length === 0) return;
    setSubmitting(true);
    setStatus(null);

    try {
      const subtotal = items.reduce(
        (acc, it) => acc + Number(it.unit_price) * Number(it.quantity),
        0
      );
      const taxRate = Number(restaurant.tax_rate_percent ?? 0);
      const taxAmount = Number(((subtotal * taxRate) / 100).toFixed(2));
      const totalAmount = Number((subtotal + taxAmount).toFixed(2));

      const { data: insertedOrder, error } = await supabase
        .from('orders')
        .insert({
          restaurant_id: restaurant.id,
          order_type: orderType,
          table_number: tableNumber || null,
          guests_count: guestsCount ?? null,
          notes: orderNotes || null,
          status: 'pending',
          payment_status: 'unpaid',
          subtotal: Number(subtotal.toFixed(2)),
          discount_amount: 0,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          source: 'pos',
          edit_items: items,
        })
        .select('id, order_number')
        .single();

      if (error) throw error;

      const finalOrderNum = insertedOrder?.order_number ?? orderNumber;

      const printRes = await dispatchOrderTickets({
        restaurantName: restaurant.name,
        orderNumber: String(finalOrderNum),
        tableLabel: tableNumber ? `Table ${tableNumber}` : orderType,
        jobs: kotJobs,
      });

      await onOrderConfirmed?.(insertedOrder?.id);

      if (printRes.ok) {
        setStatus({
          type: 'success',
          text: `Order #${finalOrderNum} sent & KOT printed to ${kotJobs.length} section(s).`,
        });
      } else {
        setStatus({
          type: 'error',
          text: `Order saved, KOT warning: ${printRes.errors.join(' | ')}`,
        });
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to confirm order.';
      setStatus({ type: 'error', text: msg });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-950 text-white border border-white/10 rounded-3xl w-full max-w-lg p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black flex items-center gap-2">
            <Send className="w-4 h-4 text-indigo-400" />
            <span>Confirm Order & Print KOT</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs text-slate-300 flex flex-wrap gap-3 bg-white/5 p-3 rounded-2xl">
          <span>Order: #{orderNumber}</span>
          <span>Type: {orderType}</span>
          {tableNumber && <span>Table: {tableNumber}</span>}
          <span>Items: {items.length}</span>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold text-slate-400">
            KOT Routing by Printer / Section
          </div>
          {kotJobs.length === 0 ? (
            <div className="text-xs text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
              No active printers matched. Order will still be saved.
            </div>
          ) : (
            <div className="space-y-2">
              {kotJobs.map((job) => (
                <div
                  key={job.printer.id}
                  className="rounded-2xl bg-white/5 border border-white/10 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="flex items-center gap-1.5">
                      <Printer className="w-3.5 h-3.5 text-emerald-400" />
                      {job.printer.name} ({job.printer.section.toUpperCase()})
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-500/20 text-indigo-300 text-[10px]">
                      {job.copies}x copies
                    </span>
                  </div>
                  <ul className="text-[11px] text-slate-300 space-y-0.5">
                    {job.items.map((it, idx) => (
                      <li key={idx}>
                        {it.quantity}× {it.name}
                        {it.notes ? ` — ${it.notes}` : ''}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>

        {status && (
          <div
            className={`flex items-center gap-2 rounded-2xl p-3 text-xs font-bold border ${
              status.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {status.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || items.length === 0}
            onClick={handleSendOrder}
            className="py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Send Order</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   2) CloseBillModal -> Close Order + Print Enterprise Customer Invoice
   ========================================================================= */
export function CloseBillModal({
  open,
  onClose,
  supabase,
  restaurant,
  order,
  printers,
  onBillClosed,
}: {
  open: boolean;
  onClose: () => void;
  supabase: SupabaseClient;
  restaurant: RestaurantPrintMeta;
  order: {
    id: string;
    order_number: string | number;
    order_type: string;
    table_number?: string | null;
    guests_count?: number | null;
    subtotal: number;
    discount_amount?: number;
    tip_amount?: number;
    items: OrderItemForPrint[];
  };
  printers: PrinterConfigPayload[];
  onBillClosed?: () => Promise<void> | void;
}) {
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'other'>('cash');
  const [cashReceived, setCashReceived] = useState<string>('');
  const [closing, setClosing] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const currency = restaurant.currency_code || 'USD';
  const taxRate = Number(restaurant.tax_rate_percent ?? 0);
  const subtotal = Number(order.subtotal || 0);
  const discount = Number(order.discount_amount || 0);
  const tip = Number(order.tip_amount || 0);
  const taxableBase = Math.max(0, subtotal - discount);
  const taxAmount = Number(((taxableBase * taxRate) / 100).toFixed(2));
  const totalAmount = Number((taxableBase + taxAmount + tip).toFixed(2));

  const parsedCash = Number(cashReceived);
  const paidAmount =
    paymentMethod === 'cash' && Number.isFinite(parsedCash) && parsedCash > 0
      ? parsedCash
      : totalAmount;
  const changeDue =
    paymentMethod === 'cash'
      ? Math.max(0, Number((paidAmount - totalAmount).toFixed(2)))
      : 0;

  const invoicePayload: InvoicePayload = useMemo(
    () => ({
      restaurantName: restaurant.name,
      logoUrl: restaurant.logo_url ?? null,
      trnNumber: restaurant.trn_number ?? null,
      taxRatePercent: taxRate,
      currencyCode: currency,
      orderNumber: String(order.order_number),
      orderType: order.order_type,
      tableLabel: order.table_number ? `Table ${order.table_number}` : null,
      createdAt: new Date().toISOString(),
      items: order.items.map((it) => ({
        name: it.name,
        quantity: it.quantity,
        unit_price: it.unit_price,
        line_total: Number((it.quantity * it.unit_price).toFixed(2)),
        notes: it.notes ?? null,
      })),
      subtotal,
      discount,
      tax: taxAmount,
      tip,
      total: totalAmount,
      paymentMethod: paymentMethod.toUpperCase(),
      paidAmount,
      changeDue,
      footerNote: 'Thank you for dining with us. Please keep this tax invoice.',
    }),
    [
      restaurant,
      taxRate,
      currency,
      order,
      subtotal,
      discount,
      taxAmount,
      tip,
      totalAmount,
      paymentMethod,
      paidAmount,
      changeDue,
    ]
  );

  if (!open) return null;

  const handleCloseBill = async () => {
    if (closing) return;
    setClosing(true);
    setStatus(null);

    try {
      const { error } = await supabase
        .from('orders')
        .update({
          status: 'completed',
          payment_status: 'paid',
          payment_method: paymentMethod,
          tax_amount: taxAmount,
          total_amount: totalAmount,
          cash_received: paymentMethod === 'cash' ? paidAmount : null,
          change_due: paymentMethod === 'cash' ? changeDue : null,
          closed_at: new Date().toISOString(),
        })
        .eq('id', order.id);

      if (error) throw error;

      const cashierPrinter = resolveCashierPrinter(printers);
      let printWarning = '';
      if (cashierPrinter) {
        const res = await dispatchInvoicePrint({
          printer: cashierPrinter,
          invoice: invoicePayload,
          copies: 1,
        });
        if (!res.ok) printWarning = ` (Printer: ${res.error})`;
      } else {
        printWarning = ' (No active cashier printer configured)';
      }

      await onBillClosed?.();

      setStatus({
        type: printWarning ? 'error' : 'success',
        text: `Bill #${order.order_number} closed${printWarning}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to close bill.';
      setStatus({ type: 'error', text: msg });
    } finally {
      setClosing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-950 text-white border border-white/10 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-400" />
            <span>Close Bill & Tax Invoice</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white text-slate-900 rounded-2xl p-4 font-mono text-[11px] space-y-2.5 border border-slate-200">
          <div className="text-center space-y-1 border-b border-dashed border-slate-300 pb-2.5">
            {invoicePayload.logoUrl && (
              <img
                src={invoicePayload.logoUrl}
                alt={invoicePayload.restaurantName}
                className="w-12 h-12 rounded-lg object-cover mx-auto"
              />
            )}
            <div className="font-black text-sm">{invoicePayload.restaurantName}</div>
            {invoicePayload.trnNumber && (
              <div className="text-[10px] text-slate-600">TRN: {invoicePayload.trnNumber}</div>
            )}
            <div className="text-[10px] text-slate-600">
              TAX INVOICE — Order #{invoicePayload.orderNumber}
            </div>
            <div className="text-[10px] text-slate-500">
              {invoicePayload.tableLabel || invoicePayload.orderType}
              {order.guests_count ? ` • Guests: ${order.guests_count}` : ''}
            </div>
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 pb-2">
            {invoicePayload.items.map((it, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <span className="truncate">
                  {it.quantity}× {it.name}
                </span>
                <span className="shrink-0 font-bold">{it.line_total.toFixed(2)}</span>
              </div>
            ))}
          </div>

          <div className="space-y-1 text-[11px]">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>
                {subtotal.toFixed(2)} {currency}
              </span>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>-{discount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Tax ({taxRate.toFixed(2)}%)</span>
              <span>
                {taxAmount.toFixed(2)} {currency}
              </span>
            </div>
            {tip > 0 && (
              <div className="flex justify-between">
                <span>Tip</span>
                <span>{tip.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between font-black text-sm border-t border-slate-900 pt-1.5">
              <span>TOTAL</span>
              <span>
                {totalAmount.toFixed(2)} {currency}
              </span>
            </div>
          </div>

          <div className="text-center text-[10px] text-slate-500 pt-1">
            {invoicePayload.footerNote}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(['cash', 'card', 'other'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setPaymentMethod(m)}
              className={`py-2 rounded-xl text-xs font-black uppercase border ${
                paymentMethod === m
                  ? 'bg-indigo-600 border-indigo-400 text-white'
                  : 'bg-white/5 border-white/10 text-slate-300'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {paymentMethod === 'cash' && (
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Cash Received</label>
              <input
                type="number"
                step="0.01"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                placeholder={totalAmount.toFixed(2)}
                className="w-full bg-white/10 border border-white/15 rounded-xl px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">Change Due</label>
              <div className="w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-emerald-400 font-bold">
                {changeDue.toFixed(2)} {currency}
              </div>
            </div>
          </div>
        )}

        {status && (
          <div
            className={`flex items-center gap-2 rounded-2xl p-3 text-xs font-bold border ${
              status.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {status.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => window.print()}
            className="py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Printer className="w-4 h-4" />
            <span>Browser Print</span>
          </button>
          <button
            type="button"
            disabled={closing}
            onClick={handleCloseBill}
            className="py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {closing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Close Bill</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* =========================================================================
   3) EndOfDaySummaryModal -> Print Report on Thermal Cashier Printer
   ========================================================================= */
export function EndOfDaySummaryModal({
  open,
  onClose,
  restaurant,
  summary,
  printers,
}: {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantPrintMeta;
  summary: EndOfDaySummaryData;
  printers: PrinterConfigPayload[];
}) {
  const [printing, setPrinting] = useState(false);
  const [status, setStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  if (!open) return null;

  const currency = restaurant.currency_code || 'USD';

  const handlePrintReport = async () => {
    if (printing) return;
    setPrinting(true);
    setStatus(null);

    try {
      const targetPrinter = resolveCashierPrinter(printers);
      if (!targetPrinter) {
        throw new Error('No active cashier printer configured.');
      }

      const cashRow = summary.paymentsBreakdown.find((p) => p.method === 'cash');
      const cardRow = summary.paymentsBreakdown.find((p) => p.method === 'card');
      const otherRevenue = summary.paymentsBreakdown
        .filter((p) => p.method !== 'cash' && p.method !== 'card')
        .reduce((s, p) => s + p.amount, 0);

      const openingCash = Number(summary.openingCash ?? 0);
      const cashRevenue = Number(cashRow?.amount ?? 0);
      const expectedCash = Number(
        (summary.expectedCash ?? openingCash + cashRevenue + summary.tipsTotal).toFixed(2)
      );
      const closingCash = Number(summary.closingCash ?? expectedCash);
      const variance = Number(
        (summary.variance ?? closingCash - expectedCash).toFixed(2)
      );

      const reportPayload: EndOfDayReportPayload = {
        restaurantName: restaurant.name,
        logoUrl: restaurant.logo_url ?? null,
        trnNumber: restaurant.trn_number ?? null,
        currencyCode: currency,
        timezone: summary.timezone || restaurant.timezone || 'Africa/Casablanca',
        businessDate: summary.businessDate,
        printedAt: new Date().toISOString(),
        ordersCount: summary.paidOrdersCount,
        subtotal: summary.grossSubtotal,
        totalDiscounts: summary.discountsTotal,
        totalTax: summary.taxTotal,
        totalTips: summary.tipsTotal,
        totalRevenue: summary.netSalesTotal,
        cashRevenue,
        cardRevenue: Number(cardRow?.amount ?? 0),
        otherRevenue: Number(otherRevenue.toFixed(2)),
        openingCash,
        expectedCash,
        closingCash,
        variance,
        editLogsCount: Number(summary.editLogsCount ?? 0),
      };

      const res = await dispatchReportPrint({
        printer: targetPrinter,
        report: reportPayload,
        copies: 1,
      });

      if (!res.ok) throw new Error(res.error || 'Failed to print EOD report.');

      setStatus({
        type: 'success',
        text: `End of Day report sent to ${targetPrinter.name}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Print Agent unreachable.';
      setStatus({ type: 'error', text: msg });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-950 text-white border border-white/10 rounded-3xl w-full max-w-md p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black flex items-center gap-2">
            <FileBarChart2 className="w-4 h-4 text-indigo-400" />
            <span>End of Day Summary</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2 text-xs font-mono">
          <div className="flex justify-between">
            <span className="text-slate-400">Business Date</span>
            <span>{summary.businessDate}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Total Orders</span>
            <span>{summary.ordersCount}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Paid / Cancelled</span>
            <span>
              {summary.paidOrdersCount} / {summary.cancelledOrdersCount}
            </span>
          </div>
          <div className="border-t border-white/10 pt-2 flex justify-between">
            <span className="text-slate-400">Gross Subtotal</span>
            <span>
              {summary.grossSubtotal.toFixed(2)} {currency}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Discounts</span>
            <span>-{summary.discountsTotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Tax</span>
            <span>{summary.taxTotal.toFixed(2)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Tips</span>
            <span>{summary.tipsTotal.toFixed(2)}</span>
          </div>
          <div className="border-t border-white/10 pt-2 flex justify-between font-black text-sm text-emerald-400">
            <span>NET SALES</span>
            <span>
              {summary.netSalesTotal.toFixed(2)} {currency}
            </span>
          </div>
        </div>

        {summary.paymentsBreakdown.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-400">Payments Breakdown</div>
            {summary.paymentsBreakdown.map((p) => (
              <div
                key={p.method}
                className="flex justify-between text-xs bg-white/5 px-3 py-2 rounded-xl"
              >
                <span className="uppercase font-bold">{p.method}</span>
                <span className="font-mono">
                  {p.amount.toFixed(2)} {currency} ({p.count})
                </span>
              </div>
            ))}
          </div>
        )}

        {status && (
          <div
            className={`flex items-center gap-2 rounded-2xl p-3 text-xs font-bold border ${
              status.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {status.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => window.print()}
            className="py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold"
          >
            Browser Print
          </button>
          <button
            type="button"
            disabled={printing}
            onClick={handlePrintReport}
            className="py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {printing && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Print Report</span>
          </button>
        </div>
      </div>
    </div>
  );
}