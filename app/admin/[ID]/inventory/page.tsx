'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import ExcelJS from 'exceljs';
import {
  Calculator,
  Boxes,
  Download,
  Upload,
  Plus,
  Trash2,
  FileSpreadsheet,
  Store,
  Loader2,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  TrendingDown,
  TrendingUp,
  Minus,
  ArrowLeft,
  BadgeDollarSign,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';

type UnitType = 'ml' | 'g' | 'pcs' | 'kg' | 'l';
type ActiveTab = 'cost_price' | 'inventory';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const TEMPLATES_BUCKET = 'templates';
const COST_TEMPLATE_PATH = 'cost_price_template.xlsx';
const STOCK_TEMPLATE_PATH = 'stock_template.xlsx';

interface RestaurantRow {
  id: string;
  owner_id: string;
  name: string;
  logo_url: string | null;
  currency_code: string;
  preferred_language: 'en' | 'fr' | 'es' | 'ru' | 'ar' | string;
  timezone: string;
}

interface MenuItemRow {
  id: string;
  price: number;
  category_key: string;
  translations: Record<string, { name?: string; description?: string }> | null;
}

interface IngredientRow {
  id: string;
  name: string;
  unit: 'ml' | 'g';
  packQuantity: number;
  packPrice: number;
  quantityUsed: number;
}

interface InventoryItemRow {
  id: string;
  sku: string;
  name: string;
  category: string;
  unit: UnitType;
  previousMonthStock: number;
  currentMonthStock: number;
  minParLevel: number;
  unitCost: number;
  notes: string;
}

function extractUuid(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (UUID_REGEX.test(raw)) return raw;
  const match = raw.match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i
  );
  return match ? match[0] : '';
}

function readCookie(name: string): string {
  if (typeof document === 'undefined') return '';
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

function resolveMenuItemName(item: MenuItemRow, preferredLang?: string): string {
  const tr = item.translations ?? {};
  const order = [preferredLang, 'en', 'ar', 'fr', 'es', 'ru'].filter(
    (v): v is string => Boolean(v)
  );
  for (const lang of order) {
    const candidate = tr[lang]?.name?.trim();
    if (candidate) return candidate;
  }
  return item.category_key || 'Menu Item';
}

function safeFileSlug(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '') || 'restaurant'
  );
}

function createRowId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createEmptyIngredient(): IngredientRow {
  return {
    id: createRowId(),
    name: '',
    unit: 'ml',
    packQuantity: 0,
    packPrice: 0,
    quantityUsed: 0,
  };
}

function createEmptyInventoryRow(): InventoryItemRow {
  return {
    id: createRowId(),
    sku: '',
    name: '',
    category: '',
    unit: 'g',
    previousMonthStock: 0,
    currentMonthStock: 0,
    minParLevel: 0,
    unitCost: 0,
    notes: '',
  };
}

function normalizeUnit(raw: unknown): UnitType {
  const val = String(raw ?? 'g').trim().toLowerCase();
  if (val === 'ml') return 'ml';
  if (val === 'l' || val === 'liter' || val === 'liters') return 'l';
  if (val === 'kg') return 'kg';
  if (val === 'pcs' || val === 'pc' || val === 'unit' || val === 'units') return 'pcs';
  return 'g';
}

function toSafeNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  if (val && typeof val === 'object' && 'result' in val) {
    const res = Number((val as { result?: unknown }).result);
    return Number.isFinite(res) ? res : fallback;
  }
  const parsed = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

export default function InventoryAndCostPage() {
  const params = useParams<{ restaurantId?: string }>();
  const router = useRouter();

  const [resolvedRestaurantId, setResolvedRestaurantId] = useState<string>('');
  const [invalidIdState, setInvalidIdState] = useState<boolean>(false);

  const supabase = useMemo(() => getSupabaseClient(), []);
  const costFileInputRef = useRef<HTMLInputElement | null>(null);
  const oldStockInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('cost_price');
  const [loading, setLoading] = useState(true);
  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([]);
  const [selectedMenuItemId, setSelectedMenuItemId] = useState<string>('');

  const [ingredients, setIngredients] = useState<IngredientRow[]>([createEmptyIngredient()]);
  const [multiplier, setMultiplier] = useState<number>(3);
  const [savingPrice, setSavingPrice] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState<'cost' | 'stock' | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [inventoryPeriod, setInventoryPeriod] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [oldStockFileName, setOldStockFileName] = useState<string>('');
  const [searchStock, setSearchStock] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockRows, setStockRows] = useState<InventoryItemRow[]>([]);

  useEffect(() => {
    const paramId = extractUuid(params?.restaurantId);
    if (paramId) {
      setResolvedRestaurantId(paramId);
      setInvalidIdState(false);
      try {
        window.localStorage.setItem('aior_active_restaurant_id', paramId);
      } catch {
        // ignore storage errors
      }
      return;
    }

    const cookieId = extractUuid(readCookie('aior_active_restaurant_id'));
    let storageId = '';
    try {
      storageId = extractUuid(window.localStorage.getItem('aior_active_restaurant_id'));
    } catch {
      storageId = '';
    }

    const fallbackId = cookieId || storageId;
    if (fallbackId) {
      setResolvedRestaurantId(fallbackId);
      setInvalidIdState(false);
      router.replace(`/admin/${fallbackId}/inventory`);
      return;
    }

    setResolvedRestaurantId('');
    setInvalidIdState(true);
    setLoading(false);
  }, [params?.restaurantId, router]);

  const restaurantId = resolvedRestaurantId;

  const storageKey = useMemo(
    () => `aior_inventory_stock_v2_${restaurantId || 'default'}`,
    [restaurantId]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !restaurantId) return;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        period?: string;
        oldStockFileName?: string;
        rows?: InventoryItemRow[];
      };
      if (parsed.period) setInventoryPeriod(parsed.period);
      if (typeof parsed.oldStockFileName === 'string') {
        setOldStockFileName(parsed.oldStockFileName);
      }
      if (Array.isArray(parsed.rows)) {
        setStockRows(parsed.rows);
      }
    } catch {
      // ignore storage errors
    }
  }, [storageKey, restaurantId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !restaurantId) return;
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          period: inventoryPeriod,
          oldStockFileName,
          rows: stockRows,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [storageKey, restaurantId, inventoryPeriod, oldStockFileName, stockRows]);

  const loadData = useCallback(
    async (isCancelled: () => boolean) => {
      if (!supabase || !restaurantId) {
        if (!isCancelled()) setLoading(false);
        return;
      }

      try {
        const [{ data: resto }, { data: items }] = await Promise.all([
          supabase
            .from('restaurants')
            .select('id, owner_id, name, logo_url, currency_code, preferred_language, timezone')
            .eq('id', restaurantId)
            .maybeSingle(),
          supabase
            .from('menu_items')
            .select('id, price, category_key, translations')
            .eq('restaurant_id', restaurantId)
            .order('sort_order', { ascending: true }),
        ]);

        if (isCancelled()) return;
        if (resto) setRestaurant(resto as RestaurantRow);

        const parsedItems = (items ?? []) as MenuItemRow[];
        setMenuItems(parsedItems);
        if (parsedItems.length > 0) {
          setSelectedMenuItemId((prev) => prev || parsedItems[0].id);
        }
      } catch {
        if (!isCancelled()) {
          setBanner({
            type: 'error',
            text: 'Could not load restaurant or menu items from database.',
          });
        }
      } finally {
        if (!isCancelled()) setLoading(false);
      }
    },
    [supabase, restaurantId]
  );

  useEffect(() => {
    if (!restaurantId) return;
    let cancelled = false;
    setLoading(true);
    void loadData(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadData, restaurantId]);

  const selectedMenuItem = useMemo(
    () => menuItems.find((m) => m.id === selectedMenuItemId) ?? null,
    [menuItems, selectedMenuItemId]
  );

  const selectedMenuItemName = useMemo(() => {
    if (!selectedMenuItem) return 'Menu Item';
    return resolveMenuItemName(selectedMenuItem, restaurant?.preferred_language);
  }, [selectedMenuItem, restaurant?.preferred_language]);

  const computedRows = useMemo(() => {
    return ingredients.map((row) => {
      const packQty = row.packQuantity > 0 ? row.packQuantity : 0;
      const unitCost = packQty > 0 ? row.packPrice / packQty : 0;
      const lineTotal = unitCost * (row.quantityUsed > 0 ? row.quantityUsed : 0);
      return { ...row, unitCost, lineTotal };
    });
  }, [ingredients]);

  const totalCost = useMemo(
    () => computedRows.reduce((sum, r) => sum + r.lineTotal, 0),
    [computedRows]
  );

  const safeMultiplier = multiplier > 0 ? multiplier : 3;
  const suggestedSellingPrice = useMemo(
    () => Number((totalCost * safeMultiplier).toFixed(2)),
    [totalCost, safeMultiplier]
  );

  const currency = restaurant?.currency_code || 'USD';

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of stockRows) {
      if (r.category?.trim()) set.add(r.category.trim());
    }
    return ['ALL', ...Array.from(set)];
  }, [stockRows]);

  const filteredStockRows = useMemo(() => {
    const q = searchStock.trim().toLowerCase();
    return stockRows.filter((row) => {
      const matchesCat = categoryFilter === 'ALL' || row.category === categoryFilter;
      const matchesQuery =
        !q ||
        row.name.toLowerCase().includes(q) ||
        row.sku.toLowerCase().includes(q) ||
        row.category.toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [stockRows, searchStock, categoryFilter]);

  const inventorySummary = useMemo(() => {
    let prevValue = 0;
    let currValue = 0;
    let varianceValue = 0;
    let lowStockCount = 0;
    let shortageCount = 0;

    for (const row of stockRows) {
      const pVal = row.previousMonthStock * row.unitCost;
      const cVal = row.currentMonthStock * row.unitCost;
      const diff = row.currentMonthStock - row.previousMonthStock;
      prevValue += pVal;
      currValue += cVal;
      varianceValue += diff * row.unitCost;
      if (row.currentMonthStock <= row.minParLevel) lowStockCount += 1;
      if (diff < 0) shortageCount += 1;
    }

    return {
      totalItems: stockRows.length,
      prevValue,
      currValue,
      varianceValue,
      lowStockCount,
      shortageCount,
    };
  }, [stockRows]);

  const updateIngredient = (id: string, patch: Partial<IngredientRow>) => {
    setIngredients((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeIngredient = (id: string) => {
    setIngredients((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const handleUpdateMenuItemPrice = async () => {
    if (!supabase || !selectedMenuItem || !restaurantId) return;
    setSavingPrice(true);
    setBanner(null);

    try {
      const { error } = await supabase
        .from('menu_items')
        .update({ price: suggestedSellingPrice })
        .eq('id', selectedMenuItem.id)
        .eq('restaurant_id', restaurantId);

      if (error) throw error;

      setMenuItems((prev) =>
        prev.map((m) =>
          m.id === selectedMenuItem.id ? { ...m, price: suggestedSellingPrice } : m
        )
      );
      setBanner({
        type: 'success',
        text: `Updated "${selectedMenuItemName}" price to ${suggestedSellingPrice.toFixed(2)} ${currency}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update menu item price.';
      setBanner({ type: 'error', text: msg });
    } finally {
      setSavingPrice(false);
    }
  };

  const triggerDownloadBlob = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const triggerDownloadBuffer = (buffer: ExcelJS.Buffer, filename: string) => {
    const blob = new Blob([buffer as unknown as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    triggerDownloadBlob(blob, filename);
  };

  const downloadFromBucketOrFallback = async (
    bucketPath: string,
    fallbackFilename: string,
    buildFallback: () => Promise<ExcelJS.Buffer>
  ) => {
    if (supabase) {
      try {
        const { data, error } = await supabase.storage
          .from(TEMPLATES_BUCKET)
          .download(bucketPath);
        if (!error && data) {
          triggerDownloadBlob(data, fallbackFilename);
          setBanner({
            type: 'success',
            text: `Downloaded template "${bucketPath}" from Supabase bucket "${TEMPLATES_BUCKET}".`,
          });
          return;
        }
      } catch {
        // fallback below
      }
    }

    const buf = await buildFallback();
    triggerDownloadBuffer(buf, fallbackFilename);
  };

  const handleDownloadCostTemplate = useCallback(async () => {
    setDownloadingTemplate('cost');
    try {
      await downloadFromBucketOrFallback(
        COST_TEMPLATE_PATH,
        `cost_price_template_${safeFileSlug(restaurant?.name || 'restaurant')}.xlsx`,
        async () => {
          const wb = new ExcelJS.Workbook();
          const ws = wb.addWorksheet('Cost Price Template');
          const header = ws.addRow([
            'Ingredient Name',
            'Unit (ml | g)',
            'Pack Quantity',
            'Pack Price',
            'Quantity Use',
          ]);
          header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          header.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF1E1B4B' },
          };
          ws.columns = [
            { width: 28 },
            { width: 16 },
            { width: 16 },
            { width: 16 },
            { width: 16 },
          ];
          return wb.xlsx.writeBuffer();
        }
      );
    } finally {
      setDownloadingTemplate(null);
    }
  }, [restaurant?.name, supabase]);

  const handleDownloadMenuItemCostPriceSheet = useCallback(async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Dish Cost Price');

    ws.addRow(['Restaurant', restaurant?.name || 'Restaurant']);
    ws.addRow(['Menu Item', selectedMenuItemName]);
    ws.addRow(['Currency', currency]);
    ws.addRow([]);

    const header = ws.addRow([
      'Ingredient Name',
      'Unit',
      'Pack Quantity',
      'Pack Price',
      'Unit Cost',
      'Quantity Use',
      'Line Total',
    ]);
    header.font = { bold: true };

    for (const r of computedRows) {
      ws.addRow([
        r.name,
        r.unit,
        r.packQuantity,
        Number(r.packPrice.toFixed(4)),
        Number(r.unitCost.toFixed(6)),
        r.quantityUsed,
        Number(r.lineTotal.toFixed(4)),
      ]);
    }

    ws.addRow([]);
    ws.addRow(['Total Cost Price', Number(totalCost.toFixed(4))]);
    ws.addRow(['Cost Multiplier', safeMultiplier]);
    ws.addRow(['Suggested Selling Price', suggestedSellingPrice]);

    ws.columns = [
      { width: 26 },
      { width: 10 },
      { width: 15 },
      { width: 15 },
      { width: 16 },
      { width: 15 },
      { width: 16 },
    ];

    const buf = await wb.xlsx.writeBuffer();
    triggerDownloadBuffer(buf, `${safeFileSlug(selectedMenuItemName)}_cost_price.xlsx`);
  }, [
    restaurant?.name,
    selectedMenuItemName,
    currency,
    computedRows,
    totalCost,
    safeMultiplier,
    suggestedSellingPrice,
  ]);

  const handleUploadCostTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBanner(null);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(arrayBuffer);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error('Worksheet not found in Excel file.');

      const imported: IngredientRow[] = [];
      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const name = String(row.getCell(1).value ?? '').trim();
        const rawUnit = String(row.getCell(2).value ?? 'ml').trim().toLowerCase();
        const packQuantity = toSafeNumber(row.getCell(3).value, 0);
        const packPrice = toSafeNumber(row.getCell(4).value, 0);
        const quantityUsed = toSafeNumber(row.getCell(5).value, 0);

        if (!name) return;
        const unit: 'ml' | 'g' = rawUnit === 'g' || rawUnit === 'gram' ? 'g' : 'ml';

        imported.push({
          id: createRowId(),
          name,
          unit,
          packQuantity: packQuantity > 0 ? packQuantity : 1,
          packPrice: packPrice >= 0 ? packPrice : 0,
          quantityUsed: quantityUsed >= 0 ? quantityUsed : 0,
        });
      });

      if (imported.length === 0) {
        throw new Error('No valid ingredient rows found in the uploaded template.');
      }

      setIngredients(imported);
      setBanner({
        type: 'success',
        text: `Imported ${imported.length} ingredient row(s) from ${file.name}.`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to parse XLSX template.';
      setBanner({ type: 'error', text: msg });
    }
  };

  const handleDownloadStockTemplate = useCallback(async () => {
    setDownloadingTemplate('stock');
    try {
      await downloadFromBucketOrFallback(
        STOCK_TEMPLATE_PATH,
        `stock_template_${safeFileSlug(restaurant?.name || 'restaurant')}_${inventoryPeriod}.xlsx`,
        async () => {
          const wb = new ExcelJS.Workbook();
          const ws = wb.addWorksheet('Stock Template');
          const headerRow = ws.addRow([
            'SKU',
            'Item Name',
            'Category',
            'Unit (g|ml|kg|l|pcs)',
            'Previous Month Stock',
            'Current Month Stock',
            'Min Par Level',
            'Unit Cost',
            'Notes',
          ]);
          headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          headerRow.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF0F172A' },
          };
          ws.columns = [
            { width: 14 },
            { width: 28 },
            { width: 18 },
            { width: 20 },
            { width: 20 },
            { width: 20 },
            { width: 15 },
            { width: 14 },
            { width: 26 },
          ];
          return wb.xlsx.writeBuffer();
        }
      );
    } finally {
      setDownloadingTemplate(null);
    }
  }, [restaurant?.name, inventoryPeriod, supabase]);

  const handleDownloadInventoryStock = useCallback(async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Inventory Stock Report');

    ws.addRow(['Restaurant', restaurant?.name || 'Restaurant']);
    ws.addRow(['Period', inventoryPeriod]);
    ws.addRow(['Currency', currency]);
    ws.addRow(['Previous Month Value', Number(inventorySummary.prevValue.toFixed(2))]);
    ws.addRow(['Current Month Value', Number(inventorySummary.currValue.toFixed(2))]);
    ws.addRow(['Variance Value', Number(inventorySummary.varianceValue.toFixed(2))]);
    ws.addRow([]);

    const header = ws.addRow([
      'SKU',
      'Item Name',
      'Category',
      'Unit',
      'Old Stock (Prev Month)',
      'Current Stock (This Month)',
      'Variance Qty',
      'Variance %',
      'Min Par',
      'Unit Cost',
      'Variance Value',
      'Status',
      'Notes',
    ]);
    header.font = { bold: true };

    for (const r of stockRows) {
      const diff = r.currentMonthStock - r.previousMonthStock;
      const pct =
        r.previousMonthStock > 0
          ? Number(((diff / r.previousMonthStock) * 100).toFixed(1))
          : 0;
      const valDiff = Number((diff * r.unitCost).toFixed(2));
      const status =
        r.currentMonthStock <= r.minParLevel
          ? 'LOW STOCK'
          : diff < 0
            ? 'USED'
            : 'HEALTHY';

      ws.addRow([
        r.sku,
        r.name,
        r.category,
        r.unit,
        r.previousMonthStock,
        r.currentMonthStock,
        diff,
        `${pct}%`,
        r.minParLevel,
        r.unitCost,
        valDiff,
        status,
        r.notes,
      ]);
    }

    ws.columns = [
      { width: 13 },
      { width: 26 },
      { width: 16 },
      { width: 9 },
      { width: 19 },
      { width: 21 },
      { width: 14 },
      { width: 12 },
      { width: 11 },
      { width: 12 },
      { width: 15 },
      { width: 13 },
      { width: 24 },
    ];

    const buf = await wb.xlsx.writeBuffer();
    triggerDownloadBuffer(
      buf,
      `inventory_stock_${safeFileSlug(restaurant?.name || 'restaurant')}_${inventoryPeriod}.xlsx`
    );
  }, [restaurant?.name, inventoryPeriod, currency, inventorySummary, stockRows]);

  const handleUploadOldStock = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBanner(null);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(arrayBuffer);
      const ws = wb.worksheets[0];
      if (!ws) throw new Error('Worksheet not found in Old Stock file.');

      const parsedMap = new Map<string, InventoryItemRow>();

      ws.eachRow((row, rowNumber) => {
        if (rowNumber === 1) return;
        const firstVal = String(row.getCell(1).value ?? '').trim();
        const secondVal = String(row.getCell(2).value ?? '').trim();
        const hasSkuCol = Boolean(
          secondVal && !['ml', 'g', 'kg', 'l', 'pcs'].includes(secondVal.toLowerCase())
        );
        const sku = hasSkuCol ? firstVal || `SKU-${rowNumber}` : `SKU-${rowNumber}`;
        const name = hasSkuCol ? secondVal : firstVal;
        if (!name) return;

        const category = hasSkuCol
          ? String(row.getCell(3).value ?? '').trim()
          : '';
        const unit = normalizeUnit(hasSkuCol ? row.getCell(4).value : row.getCell(2).value);
        const oldStock = hasSkuCol
          ? toSafeNumber(row.getCell(5).value, 0)
          : toSafeNumber(row.getCell(3).value, 0);
        const minPar = hasSkuCol ? toSafeNumber(row.getCell(7).value, 0) : 0;
        const unitCost = hasSkuCol
          ? toSafeNumber(row.getCell(8).value, 0)
          : toSafeNumber(row.getCell(4).value, 0);
        const notes = hasSkuCol ? String(row.getCell(9).value ?? '').trim() : '';

        const key = `${sku.toLowerCase()}|${name.toLowerCase()}`;
        parsedMap.set(key, {
          id: createRowId(),
          sku,
          name,
          category,
          unit,
          previousMonthStock: oldStock,
          currentMonthStock: 0,
          minParLevel: minPar,
          unitCost,
          notes,
        });
      });

      if (parsedMap.size === 0) {
        throw new Error('No valid items found in the Old Stock file.');
      }

      setStockRows((prev) => {
        const next = [...prev];
        const indexByName = new Map<string, number>();
        next.forEach((r, idx) => {
          indexByName.set(r.name.trim().toLowerCase(), idx);
          if (r.sku.trim()) indexByName.set(r.sku.trim().toLowerCase(), idx);
        });

        for (const incoming of parsedMap.values()) {
          const existingIdx =
            indexByName.get(incoming.sku.toLowerCase()) ??
            indexByName.get(incoming.name.toLowerCase());

          if (existingIdx !== undefined) {
            const existing = next[existingIdx];
            next[existingIdx] = {
              ...existing,
              previousMonthStock: incoming.previousMonthStock,
              unit: incoming.unit || existing.unit,
              unitCost: incoming.unitCost > 0 ? incoming.unitCost : existing.unitCost,
              category: incoming.category || existing.category,
            };
          } else {
            next.push(incoming);
          }
        }
        return next;
      });

      setOldStockFileName(file.name);
      setBanner({
        type: 'success',
        text: `Loaded Old Stock from "${file.name}" (${parsedMap.size} item(s)).`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to upload Old Stock file.';
      setBanner({ type: 'error', text: msg });
    }
  };

  const updateStockRow = (id: string, patch: Partial<InventoryItemRow>) => {
    setStockRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeStockRow = (id: string) => {
    setStockRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));
  };

  const clearInventoryRows = () => {
    setStockRows([]);
    setOldStockFileName('');
    setBanner({ type: 'success', text: 'Cleared inventory rows.' });
  };

  if (invalidIdState) {
    return (
      <div className="min-h-screen bg-[#05060a] text-gray-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl bg-[#0d1019] border border-white/10 p-6 text-center space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-400 mx-auto" />
          <h1 className="text-lg font-black text-white">Invalid restaurant id</h1>
          <button
            type="button"
            onClick={() => router.replace('/')}
            className="inline-flex items-center justify-center gap-2 w-full px-4 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to home</span>
          </button>
        </div>
      </div>
    );
  }

  if (!restaurantId) {
    return (
      <div className="min-h-screen bg-[#05060a] text-gray-200 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          <span>Resolving restaurant workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#05060a] text-gray-100 flex flex-col overflow-x-clip">
      {/* TOP BAR ONLY (NO SIDEBAR, NO BOTTOM BAR) */}
      <header className="sticky top-0 z-40 bg-[#0b0d14]/95 backdrop-blur-xl border-b border-white/10 px-3 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/admin/${restaurantId}`)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black text-gray-200 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>Admin</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('cost_price')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer shrink-0 ${
                activeTab === 'cost_price'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              <span>Cost price</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('inventory')}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer shrink-0 ${
                activeTab === 'inventory'
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/25'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Boxes className="w-4 h-4 shrink-0" />
              <span>Inventory</span>
            </button>
          </div>

          {activeTab === 'cost_price' ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={downloadingTemplate === 'cost'}
                onClick={() => void handleDownloadCostTemplate()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer disabled:opacity-60"
              >
                {downloadingTemplate === 'cost' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
                )}
                <span>Download cost price template</span>
              </button>

              <button
                type="button"
                onClick={() => costFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer"
              >
                <Upload className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Upload template</span>
              </button>
              <input
                ref={costFileInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => void handleUploadCostTemplate(e)}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={downloadingTemplate === 'stock'}
                onClick={() => void handleDownloadStockTemplate()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 cursor-pointer disabled:opacity-60"
              >
                {downloadingTemplate === 'stock' ? (
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 text-indigo-400 shrink-0" />
                )}
                <span>Download stock template</span>
              </button>

              <button
                type="button"
                onClick={() => oldStockInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-xs font-bold text-amber-200 cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Upload old stock</span>
              </button>
              <input
                ref={oldStockInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={(e) => void handleUploadOldStock(e)}
              />

              <button
                type="button"
                onClick={() => void handleDownloadInventoryStock()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-black text-white shadow-md shadow-emerald-600/25 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span>Download inventory stock</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6 min-w-0">
        {banner && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-bold break-words ${
              banner.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="min-w-0">{banner.text}</span>
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl bg-[#0d1019] border border-white/10 p-12 flex items-center justify-center gap-3 text-sm font-bold text-gray-300">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400 shrink-0" />
            <span>Loading menu items & venue info...</span>
          </div>
        ) : activeTab === 'cost_price' ? (
          <section className="rounded-3xl bg-[#0d1019] border border-white/10 p-4 sm:p-6 space-y-6 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5 min-w-0">
              <div className="flex items-center gap-3.5 min-w-0">
                {restaurant?.logo_url ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    className="w-14 h-14 rounded-2xl object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-indigo-600/20 border border-indigo-400/30 flex items-center justify-center shrink-0">
                    <Store className="w-6 h-6 text-indigo-300" />
                  </div>
                )}
                <div className="min-w-0">
                  <h1 className="text-lg sm:text-xl font-black text-white truncate">
                    {restaurant?.name || 'Restaurant'}
                  </h1>
                  <p className="text-xs text-gray-400 truncate">
                    Recipe Costing & Selling Price •{' '}
                    <span className="notranslate" translate="no">
                      {currency}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0">
                <label
                  htmlFor="menu-item-select"
                  className="text-xs font-bold text-gray-400 shrink-0"
                >
                  Menu Item:
                </label>
                <select
                  id="menu-item-select"
                  value={selectedMenuItemId}
                  onChange={(e) => setSelectedMenuItemId(e.target.value)}
                  className="bg-[#131724] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white focus:outline-none focus:border-indigo-500 w-full sm:w-auto sm:min-w-[240px] max-w-full notranslate"
                >
                  {menuItems.length === 0 ? (
                    <option value="">No menu items found</option>
                  ) : (
                    menuItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {resolveMenuItemName(item, restaurant?.preferred_language)} (
                        {Number(item.price).toFixed(2)} {currency})
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-start border-collapse min-w-[780px]">
                <thead>
                  <tr className="bg-[#131724] text-[11px] font-black uppercase text-gray-400 border-b border-white/10">
                    <th className="py-3 px-3.5 text-start">Ingredient / Product</th>
                    <th className="py-3 px-3 text-start">Unit</th>
                    <th className="py-3 px-3 text-end">Pack Qty</th>
                    <th className="py-3 px-3 text-end">
                      Pack Price (
                      <span className="notranslate" translate="no">
                        {currency}
                      </span>
                      )
                    </th>
                    <th className="py-3 px-3 text-end">Unit Cost</th>
                    <th className="py-3 px-3 text-end">Quantity Use</th>
                    <th className="py-3 px-3 text-end">
                      Line Total (
                      <span className="notranslate" translate="no">
                        {currency}
                      </span>
                      )
                    </th>
                    <th className="py-3 px-2 text-center w-12">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
                  {computedRows.map((row) => (
                    <tr key={row.id} className="hover:bg-white/[0.02]">
                      <td className="p-2.5">
                        <input
                          type="text"
                          value={row.name}
                          onChange={(e) => updateIngredient(row.id, { name: e.target.value })}
                          placeholder="Ingredient"
                          className="w-full min-w-[140px] bg-[#090b10] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                        />
                      </td>
                      <td className="p-2.5">
                        <select
                          aria-label="Unit"
                          value={row.unit}
                          onChange={(e) =>
                            updateIngredient(row.id, { unit: e.target.value as 'ml' | 'g' })
                          }
                          className="bg-[#090b10] border border-white/10 rounded-xl px-2.5 py-2 text-white focus:outline-none focus:border-indigo-500 notranslate"
                        >
                          <option value="ml">ml</option>
                          <option value="g">g</option>
                        </select>
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Pack Quantity"
                          value={row.packQuantity}
                          onChange={(e) =>
                            updateIngredient(row.id, {
                              packQuantity: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-28 ms-auto block bg-[#090b10] border border-white/10 rounded-xl px-3 py-2 text-end font-mono text-white focus:outline-none focus:border-indigo-500 notranslate"
                        />
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          aria-label="Pack Price"
                          value={row.packPrice}
                          onChange={(e) =>
                            updateIngredient(row.id, {
                              packPrice: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-28 ms-auto block bg-[#090b10] border border-white/10 rounded-xl px-3 py-2 text-end font-mono text-white focus:outline-none focus:border-indigo-500 notranslate"
                        />
                      </td>
                      <td className="p-2.5 text-end font-mono text-indigo-300 font-bold whitespace-nowrap notranslate">
                        {row.unitCost.toFixed(4)} / {row.unit}
                      </td>
                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          aria-label="Quantity Use"
                          value={row.quantityUsed}
                          onChange={(e) =>
                            updateIngredient(row.id, {
                              quantityUsed: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-28 ms-auto block bg-[#090b10] border border-white/10 rounded-xl px-3 py-2 text-end font-mono text-white focus:outline-none focus:border-indigo-500 notranslate"
                        />
                      </td>
                      <td className="p-2.5 text-end font-mono font-black text-emerald-400 whitespace-nowrap notranslate">
                        {row.lineTotal.toFixed(2)} {currency}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeIngredient(row.id)}
                          aria-label="Remove row"
                          className="p-2 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => setIngredients((prev) => [...prev, createEmptyIngredient()])}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs sm:text-sm font-bold text-white cursor-pointer"
              >
                <Plus className="w-4 h-4 text-indigo-400" />
                <span>Add Ingredient Row</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-4 space-y-1 min-w-0">
                <span className="text-xs font-bold text-gray-400">Total Dish Cost</span>
                <div className="text-2xl font-black font-mono text-white truncate notranslate">
                  {totalCost.toFixed(2)}{' '}
                  <span className="text-sm text-gray-400">{currency}</span>
                </div>
              </div>

              <div className="rounded-2xl bg-[#131724] border border-white/10 p-4 space-y-1.5 min-w-0">
                <label
                  htmlFor="multiplier-input"
                  className="text-xs font-bold text-gray-400 block"
                >
                  Cost Multiplier
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="multiplier-input"
                    type="number"
                    min={0.1}
                    step="0.1"
                    value={multiplier}
                    onChange={(e) => setMultiplier(Math.max(0.1, Number(e.target.value) || 3))}
                    className="w-24 bg-[#090b10] border border-white/15 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white focus:outline-none focus:border-indigo-500 notranslate"
                  />
                  <div className="flex gap-1.5">
                    {[2, 3, 4].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setMultiplier(preset)}
                        className={`px-2.5 py-2 rounded-lg text-xs font-black cursor-pointer notranslate ${
                          multiplier === preset
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white/5 text-gray-300 hover:bg-white/10'
                        }`}
                      >
                        ×{preset}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-indigo-600/15 border border-indigo-400/35 p-4 space-y-1 min-w-0">
                <span className="text-xs font-bold text-indigo-300">
                  Suggested Selling Price
                </span>
                <div className="text-2xl font-black font-mono text-emerald-300 truncate notranslate">
                  {suggestedSellingPrice.toFixed(2)}{' '}
                  <span className="text-sm text-indigo-200">{currency}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => void handleDownloadMenuItemCostPriceSheet()}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs sm:text-sm font-black shadow-lg shadow-indigo-600/25 cursor-pointer max-w-full"
              >
                <Download className="w-4 h-4 shrink-0" />
                <span className="truncate">Download ({selectedMenuItemName}) cost price</span>
              </button>

              {selectedMenuItem && (
                <button
                  type="button"
                  disabled={savingPrice}
                  onClick={() => void handleUpdateMenuItemPrice()}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 text-xs sm:text-sm font-black cursor-pointer disabled:opacity-60 max-w-full"
                >
                  {savingPrice ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <BadgeDollarSign className="w-4 h-4 shrink-0" />
                  )}
                  <span className="truncate">update Price</span>
                </button>
              )}
            </div>
          </section>
        ) : (
          <section className="rounded-3xl bg-[#0d1019] border border-white/10 p-4 sm:p-6 space-y-5 min-w-0">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="min-w-0 space-y-1">
                <h1 className="text-lg sm:text-xl font-black text-white">
                  Restaurant Inventory Control
                </h1>
                <p className="text-xs text-gray-400">
                  Compare Old Stock vs Current Month Stock and export XLSX reports.
                  {oldStockFileName && (
                    <span className="ms-2 text-amber-300 font-bold">
                      • Old Stock: {oldStockFileName}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="text-xs font-bold text-gray-400">Period:</label>
                <input
                  type="month"
                  value={inventoryPeriod}
                  onChange={(e) => setInventoryPeriod(e.target.value)}
                  className="bg-[#131724] border border-white/15 rounded-xl px-3 py-2 text-xs font-mono text-white"
                />
                <button
                  type="button"
                  onClick={() => setStockRows((prev) => [...prev, createEmptyInventoryRow()])}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-400/35 text-xs font-black text-indigo-200 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Item</span>
                </button>
                <button
                  type="button"
                  onClick={clearInventoryRows}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-300 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
                <span className="text-[11px] font-bold text-gray-400">Old Stock Value</span>
                <div className="text-lg sm:text-xl font-black font-mono text-white mt-1 notranslate">
                  {inventorySummary.prevValue.toFixed(2)} {currency}
                </div>
              </div>
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
                <span className="text-[11px] font-bold text-gray-400">Current Stock Value</span>
                <div className="text-lg sm:text-xl font-black font-mono text-emerald-300 mt-1 notranslate">
                  {inventorySummary.currValue.toFixed(2)} {currency}
                </div>
              </div>
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
                <span className="text-[11px] font-bold text-gray-400">Net Variance Value</span>
                <div
                  className={`text-lg sm:text-xl font-black font-mono mt-1 notranslate ${
                    inventorySummary.varianceValue < 0 ? 'text-amber-300' : 'text-sky-300'
                  }`}
                >
                  {inventorySummary.varianceValue >= 0 ? '+' : ''}
                  {inventorySummary.varianceValue.toFixed(2)} {currency}
                </div>
              </div>
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
                <span className="text-[11px] font-bold text-gray-400">Low Stock / Usage</span>
                <div className="text-lg sm:text-xl font-black font-mono text-rose-300 mt-1">
                  {inventorySummary.lowStockCount} low • {inventorySummary.shortageCount} used
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <input
                type="text"
                value={searchStock}
                onChange={(e) => setSearchStock(e.target.value)}
                placeholder="Search SKU, ingredient, or category..."
                className="w-full sm:w-80 bg-[#131724] border border-white/10 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-indigo-500"
              />
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white/5 text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10">
              <table className="w-full text-start border-collapse min-w-[1060px]">
                <thead>
                  <tr className="bg-[#131724] text-[11px] font-black uppercase text-gray-400 border-b border-white/10">
                    <th className="py-3 px-3 text-start">SKU</th>
                    <th className="py-3 px-3 text-start">Item Name</th>
                    <th className="py-3 px-3 text-start">Category</th>
                    <th className="py-3 px-3 text-start">Unit</th>
                    <th className="py-3 px-3 text-end">Old Stock (Prev)</th>
                    <th className="py-3 px-3 text-end">This Month Stock</th>
                    <th className="py-3 px-3 text-end">Variance</th>
                    <th className="py-3 px-3 text-end">Unit Cost</th>
                    <th className="py-3 px-3 text-end">Variance Val</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-2 text-center w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs sm:text-sm">
                  {filteredStockRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 px-4 text-center text-xs text-gray-400">
                        No inventory rows yet. Click Add Item or Upload old stock.
                      </td>
                    </tr>
                  ) : (
                    filteredStockRows.map((row) => {
                      const diff = row.currentMonthStock - row.previousMonthStock;
                      const pct =
                        row.previousMonthStock > 0
                          ? ((diff / row.previousMonthStock) * 100).toFixed(1)
                          : '0.0';
                      const varVal = diff * row.unitCost;
                      const isLow = row.currentMonthStock <= row.minParLevel;

                      return (
                        <tr key={row.id} className="hover:bg-white/[0.02]">
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.sku}
                              onChange={(e) => updateStockRow(row.id, { sku: e.target.value })}
                              className="w-24 bg-[#090b10] border border-white/10 rounded-lg px-2 py-1.5 font-mono text-xs text-gray-200"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => updateStockRow(row.id, { name: e.target.value })}
                              placeholder="Ingredient name"
                              className="w-44 bg-[#090b10] border border-white/10 rounded-lg px-2.5 py-1.5 font-bold text-white"
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              value={row.category}
                              onChange={(e) =>
                                updateStockRow(row.id, { category: e.target.value })
                              }
                              className="w-28 bg-[#090b10] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-gray-300"
                            />
                          </td>
                          <td className="p-2">
                            <select
                              value={row.unit}
                              onChange={(e) =>
                                updateStockRow(row.id, { unit: e.target.value as UnitType })
                              }
                              className="bg-[#090b10] border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white notranslate"
                            >
                              <option value="g">g</option>
                              <option value="ml">ml</option>
                              <option value="kg">kg</option>
                              <option value="l">l</option>
                              <option value="pcs">pcs</option>
                            </select>
                          </td>
                          <td className="p-2 text-end">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={row.previousMonthStock}
                              onChange={(e) =>
                                updateStockRow(row.id, {
                                  previousMonthStock: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 bg-[#090b10] border border-amber-400/20 rounded-lg px-2 py-1.5 text-end font-mono text-amber-200 notranslate"
                            />
                          </td>
                          <td className="p-2 text-end">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={row.currentMonthStock}
                              onChange={(e) =>
                                updateStockRow(row.id, {
                                  currentMonthStock: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 bg-[#090b10] border border-indigo-400/30 rounded-lg px-2 py-1.5 text-end font-mono text-white font-bold notranslate"
                            />
                          </td>
                          <td className="p-2 text-end font-mono whitespace-nowrap notranslate">
                            <span
                              className={`inline-flex items-center gap-1 font-bold ${
                                diff < 0
                                  ? 'text-amber-300'
                                  : diff > 0
                                    ? 'text-emerald-300'
                                    : 'text-gray-400'
                              }`}
                            >
                              {diff < 0 ? (
                                <TrendingDown className="w-3.5 h-3.5" />
                              ) : diff > 0 ? (
                                <TrendingUp className="w-3.5 h-3.5" />
                              ) : (
                                <Minus className="w-3.5 h-3.5" />
                              )}
                              {diff > 0 ? `+${diff}` : diff} ({pct}%)
                            </span>
                          </td>
                          <td className="p-2 text-end">
                            <input
                              type="number"
                              min={0}
                              step="0.0001"
                              value={row.unitCost}
                              onChange={(e) =>
                                updateStockRow(row.id, {
                                  unitCost: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 bg-[#090b10] border border-white/10 rounded-lg px-2 py-1.5 text-end font-mono text-indigo-300 notranslate"
                            />
                          </td>
                          <td className="p-2 text-end font-mono font-bold whitespace-nowrap notranslate">
                            <span className={varVal < 0 ? 'text-amber-300' : 'text-emerald-300'}>
                              {varVal >= 0 ? '+' : ''}
                              {varVal.toFixed(2)} {currency}
                            </span>
                          </td>
                          <td className="p-2 text-center">
                            <span
                              className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-black whitespace-nowrap ${
                                isLow
                                  ? 'bg-rose-500/15 text-rose-300 border border-rose-400/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/30'
                              }`}
                            >
                              {isLow ? 'Low Stock' : 'Healthy'}
                            </span>
                          </td>
                          <td className="p-2 text-center">
                            <button
                              type="button"
                              onClick={() => removeStockRow(row.id)}
                              aria-label="Remove stock row"
                              className="p-1.5 rounded-lg text-gray-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}