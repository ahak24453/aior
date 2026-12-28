import {
  dispatchInvoicePrint,
  resolveCashierPrinter,
  type InvoicePayload,
  type PrinterConfigPayload,
} from '@/lib/print-client';

export interface BillRestaurantMeta {
  name: string;
  logo_url?: string | null;
  trn_number?: string | null;
  currency_code?: string | null;
  tax_rate_percent?: number | null;
}

export interface BillOrderInput {
  order_number: number | string;
  order_type: string;
  table_number?: string | null;
  customer_name?: string | null;
  delivery_platform?: string | null;
  subtotal?: number | null;
  discount_amount?: number | null;
  tax_amount?: number | null;
  tip_amount?: number | null;
  total_amount?: number | null;
  payment_method?: string | null;
  cash_received?: number | null;
  change_due?: number | null;
}

export interface BillOrderItemInput {
  item_name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  notes?: string | null;
}

export function buildInvoicePayloadFromOrder(params: {
  restaurant: BillRestaurantMeta;
  order: BillOrderInput;
  items: BillOrderItemInput[];
  locale: string;
  tableLabelPrefix: string;
  deliveryFallbackLabel: string;
  takeawayFallbackLabel: string;
}): InvoicePayload {
  const { restaurant, order, items } = params;
  const currencyCode = restaurant.currency_code || 'USD';
  const taxRatePercent = Math.min(
    100,
    Math.max(0, Number(restaurant.tax_rate_percent ?? 0))
  );

  const itemsSubtotal = items.reduce(
    (sum, it) => sum + Number(it.line_total || 0),
    0
  );
  const subtotal = Number(
    (itemsSubtotal > 0 ? itemsSubtotal : Number(order.subtotal ?? order.total_amount ?? 0)).toFixed(2)
  );
  const discount = Math.max(0, Number(order.discount_amount ?? 0));
  const taxable = Math.max(0, Number((subtotal - discount).toFixed(2)));
  const tax =
    Number(order.tax_amount ?? 0) > 0
      ? Number(order.tax_amount)
      : Number(((taxable * taxRatePercent) / 100).toFixed(2));
  const tip = Math.max(0, Number(order.tip_amount ?? 0));
  const total = Number((taxable + tax + tip).toFixed(2));

  const tableLabel =
    order.order_type === 'dine_in'
      ? order.table_number
        ? `${params.tableLabelPrefix} ${order.table_number}`
        : null
      : order.order_type === 'delivery'
        ? order.delivery_platform || params.deliveryFallbackLabel
        : order.customer_name || params.takeawayFallbackLabel;

  return {
    restaurantName: restaurant.name,
    logoUrl: restaurant.logo_url ?? null,
    trnNumber: restaurant.trn_number?.trim() || null,
    currencyCode,
    orderNumber: String(order.order_number),
    orderType: order.order_type,
    tableLabel,
    createdAt: new Date().toLocaleString(params.locale, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
    items: items
      .filter((it) => it.quantity > 0)
      .map((it) => ({
        name: it.item_name,
        quantity: it.quantity,
        unit_price: Number(it.unit_price),
        line_total: Number(it.line_total),
        notes: it.notes ?? null,
      })),
    subtotal,
    discount,
    taxRatePercent,
    tax,
    tip,
    total,
    paidAmount: order.cash_received ?? undefined,
    changeDue: order.change_due ?? undefined,
    paymentMethod: order.payment_method ? order.payment_method.toUpperCase() : null,
    footerNote: 'Thank you for visiting!',
  };
}

export async function printOrderBillWithAgent(params: {
  printers: PrinterConfigPayload[];
  invoice: InvoicePayload;
  copies?: number;
}): Promise<{ printedByAgent: boolean; error?: string }> {
  const cashierPrinter = resolveCashierPrinter(params.printers);
  if (!cashierPrinter) {
    return { printedByAgent: false, error: 'No active cashier printer' };
  }
  const res = await dispatchInvoicePrint({
    printer: cashierPrinter,
    invoice: params.invoice,
    copies: params.copies ?? 1,
  });
  return { printedByAgent: res.ok, error: res.error };
}