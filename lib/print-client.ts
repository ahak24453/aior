export interface PrinterConfigPayload {
  id: string;
  name: string;
  section: 'kitchen' | 'bar' | 'cashier' | 'grill' | 'bakery';
  connection_type: 'tcp' | 'usb' | 'network_share';
  host: string | null;
  port: number;
  system_printer_name: string | null;
  paper_width_mm: 58 | 80;
  chars_per_line: number;
  encoding: string;
  cut_paper: boolean;
  is_active: boolean;
  is_default_for_section: boolean;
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
    const safeCopies = Math.min(10, Math.max(1, Math.round(copies || 1)));
    const existing = jobsByPrinter.get(printer.id);
    if (!existing) {
      jobsByPrinter.set(printer.id, {
        printer,
        copies: safeCopies,
        items: [
          {
            name: item.name,
            quantity: item.quantity,
            notes: item.notes,
          },
        ],
      });
      return;
    }
    existing.copies = Math.max(existing.copies, safeCopies);
    existing.items.push({
      name: item.name,
      quantity: item.quantity,
      notes: item.notes,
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
          copies: job.copies,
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
        copies: Math.min(10, Math.max(1, params.copies ?? 1)),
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
        copies: Math.min(10, Math.max(1, params.copies ?? 1)),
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