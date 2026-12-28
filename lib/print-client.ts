export type PrinterSection = 'kitchen' | 'bar' | 'cashier' | 'grill' | 'bakery';
export type PrinterConnectionType = 'tcp' | 'usb' | 'network_share';
export type BillAudience = 'none' | 'cashier' | 'waiter' | 'both';
export type BillRecipientRole = 'cashier' | 'waiter';

export interface PrinterConfigPayload {
  id: string;
  name: string;
  section: PrinterSection;
  connection_type: PrinterConnectionType;
  host: string | null;
  port: number;
  system_printer_name: string | null;
  paper_width_mm: 58 | 80;
  chars_per_line: number;
  encoding: string;
  cut_paper: boolean;
  is_active: boolean;
  is_default_for_section: boolean;
  prints_bills?: boolean;
  bill_audience?: BillAudience;
}

export interface OrderItemForPrint {
  menu_item_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  notes?: string | null;
  printer_targets?: string[] | null;
}

export interface MenuItemPrinterLinkRow {
  menu_item_id: string;
  printer_id: string;
  copies: number;
}

export interface GroupedTicketJob {
  printer: PrinterConfigPayload;
  copies: number;
  items: {
    name: string;
    quantity: number;
    notes?: string | null;
  }[];
}

export interface InvoicePayload {
  restaurantName: string;
  logoUrl?: string | null;
  trnNumber?: string | null;
  currencyCode: string;
  orderNumber: string;
  orderType?: string;
  tableLabel?: string | null;
  createdAt: string;
  items: {
    name: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    notes?: string | null;
  }[];
  subtotal: number;
  discount?: number;
  taxRatePercent?: number;
  tax?: number;
  tip?: number;
  total: number;
  paidAmount?: number;
  changeDue?: number;
  paymentMethod?: string | null;
  footerNote?: string | null;
}

export interface EndOfDayReportPayload {
  restaurantName: string;
  logoUrl?: string | null;
  trnNumber?: string | null;
  currencyCode: string;
  timezone: string;
  businessDate: string;
  printedAt: string;
  ordersCount: number;
  subtotal: number;
  totalDiscounts: number;
  totalTax: number;
  totalTips: number;
  totalRevenue: number;
  cashRevenue: number;
  cardRevenue: number;
  otherRevenue: number;
  openingCash: number;
  expectedCash: number;
  closingCash: number;
  variance: number;
  editLogsCount: number;
}

const DEFAULT_AGENT_URL =
  process.env.NEXT_PUBLIC_PRINT_AGENT_URL?.trim() || 'http://127.0.0.1:9966';

function clampCopies(copies?: number | null): number {
  const n = Number(copies ?? 1);
  if (!Number.isFinite(n)) return 1;
  return Math.min(10, Math.max(1, Math.round(n)));
}

function printerPrintsBills(p: PrinterConfigPayload): boolean {
  if (typeof p.prints_bills === 'boolean') return p.prints_bills;
  if (
    p.bill_audience === 'cashier' ||
    p.bill_audience === 'waiter' ||
    p.bill_audience === 'both'
  ) {
    return true;
  }
  return p.section === 'cashier';
}

function printerMatchesAudience(
  p: PrinterConfigPayload,
  role: BillRecipientRole
): boolean {
  if (!printerPrintsBills(p)) return false;
  const audience = p.bill_audience;
  if (audience === 'both') return true;
  if (audience === 'cashier' || audience === 'waiter') {
    return audience === role;
  }
  // Fallback legacy behavior when bill_audience is not set
  return role === 'cashier' && p.section === 'cashier';
}

export function resolveBillPrinters(
  printers: PrinterConfigPayload[],
  audience: BillRecipientRole | 'both' = 'cashier',
  options?: { allowFallbackToCashierOrAnyActive?: boolean }
): PrinterConfigPayload[] {
  const active = printers.filter((p) => p.is_active);
  if (active.length === 0) return [];

  const matched =
    audience === 'both'
      ? active.filter(
          (p) =>
            printerMatchesAudience(p, 'cashier') ||
            printerMatchesAudience(p, 'waiter')
        )
      : active.filter((p) => printerMatchesAudience(p, audience));

  if (matched.length > 0) {
    return matched.sort(
      (a, b) => Number(b.is_default_for_section) - Number(a.is_default_for_section)
    );
  }

  if (!options?.allowFallbackToCashierOrAnyActive) {
    return [];
  }

  const cashierFallback = resolveCashierPrinter(active);
  if (cashierFallback) return [cashierFallback];

  return [active[0]];
}

export function buildOrderPrintJobs(params: {
  printers: PrinterConfigPayload[];
  links: MenuItemPrinterLinkRow[];
  orderItems: OrderItemForPrint[];
}): GroupedTicketJob[] {
  const activePrinters = params.printers.filter((p) => p.is_active);
  const printerById = new Map(activePrinters.map((p) => [p.id, p]));

  const linksByItem = new Map<string, MenuItemPrinterLinkRow[]>();
  for (const row of params.links) {
    if (!printerById.has(row.printer_id)) continue;
    const arr = linksByItem.get(row.menu_item_id) ?? [];
    arr.push(row);
    linksByItem.set(row.menu_item_id, arr);
  }

  const jobsByPrinter = new Map<string, GroupedTicketJob>();

  const addToJob = (
    printer: PrinterConfigPayload,
    copies: number,
    item: OrderItemForPrint
  ) => {
    const safeCopies = clampCopies(copies);
    const existing = jobsByPrinter.get(printer.id);
    if (!existing) {
      jobsByPrinter.set(printer.id, {
        printer,
        copies: safeCopies,
        items: [
          {
            name: item.name,
            quantity: item.quantity,
            notes: item.notes ?? null,
          },
        ],
      });
      return;
    }
    existing.copies = Math.max(existing.copies, safeCopies);
    existing.items.push({
      name: item.name,
      quantity: item.quantity,
      notes: item.notes ?? null,
    });
  };

  for (const item of params.orderItems) {
    const directLinks = linksByItem.get(item.menu_item_id);
    if (directLinks && directLinks.length > 0) {
      for (const lnk of directLinks) {
        const pr = printerById.get(lnk.printer_id);
        if (pr) addToJob(pr, lnk.copies, item);
      }
      continue;
    }

    const targets =
      item.printer_targets && item.printer_targets.length > 0
        ? item.printer_targets
        : ['kitchen'];

    for (const sec of targets) {
      const sectionPrinters = activePrinters.filter((p) => p.section === sec);
      const chosen =
        sectionPrinters.find((p) => p.is_default_for_section) ??
        sectionPrinters[0];
      if (chosen) addToJob(chosen, 1, item);
    }
  }

  return Array.from(jobsByPrinter.values());
}

export function resolveCashierPrinter(
  printers: PrinterConfigPayload[]
): PrinterConfigPayload | null {
  const billCashiers = printers.filter(
    (p) => p.is_active && printerMatchesAudience(p, 'cashier')
  );
  if (billCashiers.length > 0) {
    return (
      billCashiers.find((p) => p.is_default_for_section) ?? billCashiers[0]
    );
  }

  const cashiers = printers.filter(
    (p) => p.is_active && p.section === 'cashier'
  );
  return (
    cashiers.find((p) => p.is_default_for_section) ?? cashiers[0] ?? null
  );
}

export async function dispatchOrderTickets(params: {
  restaurantName: string;
  orderNumber: string;
  tableLabel?: string | null;
  jobs: GroupedTicketJob[];
  agentUrl?: string;
}): Promise<{ ok: boolean; errors: string[] }> {
  const url = params.agentUrl || DEFAULT_AGENT_URL;
  const errors: string[] = [];

  for (const job of params.jobs) {
    try {
      const res = await fetch(`${url}/print-ticket`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          printer: job.printer,
          copies: clampCopies(job.copies),
          restaurantName: params.restaurantName,
          orderNumber: params.orderNumber,
          tableLabel: params.tableLabel ?? null,
          items: job.items,
          printedAt: new Date().toISOString(),
        }),
      });
      if (!res.ok) {
        errors.push(`${job.printer.name}: HTTP ${res.status}`);
      }
    } catch {
      errors.push(`${job.printer.name}: Print Agent unreachable`);
    }
  }

  return { ok: errors.length === 0, errors };
}

export async function dispatchInvoicePrint(params: {
  printer: PrinterConfigPayload;
  invoice: InvoicePayload;
  copies?: number;
  agentUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const url = params.agentUrl || DEFAULT_AGENT_URL;
  try {
    const res = await fetch(`${url}/print-invoice`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        printer: params.printer,
        copies: clampCopies(params.copies),
        invoice: params.invoice,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Print Agent unreachable' };
  }
}

export async function dispatchInvoiceToAudience(params: {
  printers: PrinterConfigPayload[];
  audience: BillRecipientRole | 'both';
  invoice: InvoicePayload;
  copies?: number;
  agentUrl?: string;
  allowFallbackToCashierOrAnyActive?: boolean;
}): Promise<{ ok: boolean; printedCount: number; errors: string[] }> {
  const targets = resolveBillPrinters(params.printers, params.audience, {
    allowFallbackToCashierOrAnyActive:
      params.allowFallbackToCashierOrAnyActive,
  });

  if (targets.length === 0) {
    return {
      ok: false,
      printedCount: 0,
      errors: [`No active bill printer configured for ${params.audience}`],
    };
  }

  const errors: string[] = [];
  let printedCount = 0;

  for (const printer of targets) {
    const res = await dispatchInvoicePrint({
      printer,
      invoice: params.invoice,
      copies: params.copies,
      agentUrl: params.agentUrl,
    });
    if (res.ok) {
      printedCount += 1;
    } else {
      errors.push(`${printer.name}: ${res.error || 'Print failed'}`);
    }
  }

  return {
    ok: errors.length === 0 && printedCount > 0,
    printedCount,
    errors,
  };
}

export async function dispatchReportPrint(params: {
  printer: PrinterConfigPayload;
  report: EndOfDayReportPayload;
  copies?: number;
  agentUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const url = params.agentUrl || DEFAULT_AGENT_URL;
  try {
    const res = await fetch(`${url}/print-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        printer: params.printer,
        copies: clampCopies(params.copies),
        report: params.report,
      }),
    });
    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Print Agent unreachable' };
  }
}