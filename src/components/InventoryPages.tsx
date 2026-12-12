import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Apple,
  Barcode,
  Beef,
  Calendar,
  Carrot,
  CheckCircle2,
  Croissant,
  CupSoda,
  Edit3,
  Fish,
  LayoutGrid,
  List,
  Milk,
  Package,
  Plus,
  ScanText,
  Search,
  Snowflake,
  Trash2,
  Utensils,
  Wheat,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  addDaysIso,
  DATE_TYPES,
  extractDatesFromText,
  FOOD_CATEGORIES,
  OFFLINE_BARCODE_CATALOG,
  QUANTITY_UNITS,
  STORAGE_LOCATIONS,
  todayIsoDate,
  type FoodItem,
} from '../lib/freshtrack';
import { generateFoodSvgDataUri, resolveFoodImageUrl } from '../lib/foodImages';
import { ConfirmModal, type ToastMessage } from './UiPrimitives';

const STATUS_BADGE_COLORS: Record<string, { text: string; bg: string }> = {
  Expired: { text: '#991B1B', bg: '#FEE2E2' },
  'Expires Today': { text: '#92400E', bg: '#FEF3C7' },
  Urgent: { text: '#92400E', bg: '#FEF3C7' },
  Warning: { text: '#92400E', bg: '#FEF3C7' },
  Safe: { text: '#183B37', bg: '#DDF7CB' },
};

const CategoryIcon: React.FC<{ category: string; className?: string }> = ({
  category,
  className = 'h-5 w-5',
}) => {
  switch (category) {
    case 'Fruits':
      return <Apple className={className} />;
    case 'Vegetables':
      return <Carrot className={className} />;
    case 'Dairy':
      return <Milk className={className} />;
    case 'Grains':
      return <Wheat className={className} />;
    case 'Bakery':
      return <Croissant className={className} />;
    case 'Meat':
      return <Beef className={className} />;
    case 'Seafood':
      return <Fish className={className} />;
    case 'Beverages':
      return <CupSoda className={className} />;
    case 'Frozen food':
      return <Snowflake className={className} />;
    case 'Packaged food':
      return <Package className={className} />;
    default:
      return <Utensils className={className} />;
  }
};

/* ---------------- 1. MY FOOD INVENTORY PAGE ---------------- */
export const InventoryPage: React.FC<{
  items: FoodItem[];
  onRefresh: () => Promise<void>;
  onNavigate: (page: string, searchPrefill?: string) => void;
  onToast: (text: string, type?: ToastMessage['type']) => void;
  onLoadSample?: () => Promise<void>;
  onResetSample?: () => Promise<void>;
  onClearInventory?: () => Promise<void>;
}> = ({
  items,
  onRefresh,
  onNavigate,
  onToast,
  onLoadSample,
  onResetSample,
  onClearInventory,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('All');
  const [locFilter, setLocFilter] = useState('All');
  const [expFilter, setExpFilter] = useState('All');
  const [sortBy, setSortBy] = useState<'expiry_asc' | 'expiry_desc' | 'name_asc' | 'recent'>('expiry_asc');
  const [consumeAmounts, setConsumeAmounts] = useState<Record<number, number>>({});
  const [editingItem, setEditingItem] = useState<FoodItem | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    type: 'delete' | 'discard';
    item: FoodItem;
    amount?: number;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((it) => {
      if (catFilter !== 'All' && it.category !== catFilter) return false;
      if (locFilter !== 'All' && it.storage_location !== locFilter) return false;
      if (expFilter !== 'All' && it.expiry_status !== expFilter) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.notes.toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => {
      if (sortBy === 'expiry_asc') return a.days_remaining - b.days_remaining || a.name.localeCompare(b.name);
      if (sortBy === 'expiry_desc') return b.days_remaining - a.days_remaining;
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name);
      return b.date_added.localeCompare(a.date_added) || b.id - a.id;
    });
    return list;
  }, [items, search, catFilter, locFilter, expFilter, sortBy]);

  const getDefaultStep = (item: FoodItem) =>
    ['kg', 'litres'].includes(item.unit)
      ? Math.min(item.quantity, 0.25)
      : ['grams', 'ml'].includes(item.unit)
      ? Math.min(item.quantity, 50)
      : Math.min(item.quantity, 1);

  const handleAction = async (item: FoodItem, action: 'consumed' | 'discarded', explicitAmount?: number) => {
    const amount = explicitAmount ?? consumeAmounts[item.id] ?? getDefaultStep(item);
    try {
      const res = await apiFetch<{ message: string }>(`/api/inventory/${item.id}/consume`, {
        method: 'POST',
        body: JSON.stringify({ amount, action }),
      });
      onToast(res.message, 'success');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleConfirmDestructive = async () => {
    if (!pendingConfirm) return;
    const { type, item, amount } = pendingConfirm;
    setPendingConfirm(null);
    if (type === 'delete') {
      try {
        const res = await apiFetch<{ message: string }>(`/api/inventory/${item.id}`, { method: 'DELETE' });
        onToast(res.message, 'success');
        await onRefresh();
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
      }
    } else {
      await handleAction(item, 'discarded', amount);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    try {
      const res = await apiFetch<{ message: string }>(`/api/inventory/${editingItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editingItem,
          allow_pre_expired_override: editingItem.expiry_date < editingItem.purchase_date,
        }),
      });
      setEditingItem(null);
      onToast(res.message, 'success');
      await onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update item.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111815]">My Food Inventory</h1>
          <p className="text-sm text-[#6B7270] mt-0.5">
            Track stock quantities, update expiry labels, and log consumed or discarded food.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onLoadSample && (
            <button
              type="button"
              onClick={onLoadSample}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#DDE3DF] bg-white px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] whitespace-nowrap cursor-pointer"
            >
              <span>Load Sample Groceries</span>
            </button>
          )}
          {items.length > 0 && onResetSample && (
            <button
              type="button"
              onClick={onResetSample}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#DDE3DF] whitespace-nowrap cursor-pointer"
            >
              <span>Reset Sample</span>
            </button>
          )}
          {items.length > 0 && onClearInventory && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="ft-btn inline-flex items-center gap-1.5 rounded-xl border border-[#991B1B]/20 bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FECACA] whitespace-nowrap cursor-pointer"
            >
              <span>Clear Inventory</span>
            </button>
          )}
          <div className="flex rounded-xl border border-[#E4E8E5] bg-white p-1">
            <button
              type="button"
              aria-label="Grid view"
              onClick={() => setViewMode('grid')}
              className={`ft-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'grid' ? 'bg-[#183B37] text-white' : 'text-[#6B7270] hover:text-[#111815]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              aria-label="List view"
              onClick={() => setViewMode('list')}
              className={`ft-btn inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                viewMode === 'list' ? 'bg-[#183B37] text-white' : 'text-[#6B7270] hover:text-[#111815]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>List</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('Add Food')}
            className="ft-btn inline-flex items-center gap-2 rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Add Food</span>
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="ft-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-2xl p-4">
        <div className="relative">
          <Search className="h-4 w-4 text-[#6B7270] absolute left-3 top-2.5" />
          <input
            type="text"
            aria-label="Search inventory"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search milk, spinach..."
            className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] pl-9 pr-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter by category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
        >
          <option value="All">All Categories</option>
          {FOOD_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter by storage location"
          value={locFilter}
          onChange={(e) => setLocFilter(e.target.value)}
          className="rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
        >
          <option value="All">All Storage</option>
          {STORAGE_LOCATIONS.map((l) => (
            <option key={l} value={l}>{l}</option>
          ))}
        </select>
        <select
          aria-label="Filter by expiry status"
          value={expFilter}
          onChange={(e) => setExpFilter(e.target.value)}
          className="rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
        >
          <option value="All">All Statuses</option>
          {['Expired', 'Expires Today', 'Urgent', 'Warning', 'Safe'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Sort inventory"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
        >
          <option value="expiry_asc">Nearest Expiry</option>
          <option value="expiry_desc">Furthest Expiry</option>
          <option value="name_asc">Name (A–Z)</option>
          <option value="recent">Recently Added</option>
        </select>
      </div>

      {/* Items Display */}
      {filtered.length === 0 ? (
        <div className="ft-card rounded-2xl p-12 text-center space-y-3">
          <p className="text-sm text-[#6B7270]">
            {items.length === 0
              ? 'Your food inventory is empty. Add groceries or load sample groceries to begin tracking expiry dates.'
              : 'No items match your active search or filters.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {items.length === 0 && onLoadSample && (
              <button
                type="button"
                onClick={onLoadSample}
                className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
              >
                Load Sample Groceries
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('Add Food')}
              className="ft-btn rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
            >
              Add First Food Item
            </button>
          </div>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="ft-stagger grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => {
            const colors = STATUS_BADGE_COLORS[item.expiry_status] || STATUS_BADGE_COLORS.Safe;
            const currentUse = consumeAmounts[item.id] ?? getDefaultStep(item);
            return (
              <article
                key={item.id}
                className="ft-card ft-card-interactive rounded-2xl p-4 flex flex-col justify-between gap-3.5"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    <img
                      src={resolveFoodImageUrl(item)}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = generateFoodSvgDataUri(item.name, item.category);
                      }}
                      className="h-14 w-14 rounded-xl object-cover border border-[#E4E8E5] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-sm text-[#111815] truncate">{item.name}</h3>
                        <span
                          className="ft-status-badge rounded-lg px-2 py-0.5 text-[11px] font-semibold shrink-0"
                          style={{ color: colors.text, backgroundColor: colors.bg }}
                        >
                          {item.expiry_status}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-[#6B7270] font-medium tabular-nums">
                        {item.quantity} {item.unit} · {item.category}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#6B7270]">
                        {item.storage_location} · {item.countdown_text}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-[#6B7270] flex items-center justify-between border-t border-[#E4E8E5] pt-2">
                    <span>{item.date_type}: {item.expiry_date}</span>
                    <span>Added {item.purchase_date}</span>
                  </div>

                  {item.days_remaining < 0 && (
                    <div className="rounded-lg bg-[#FEE2E2] px-2.5 py-2 text-[11px] font-medium text-[#991B1B] flex items-start gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{item.safety_note}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#E4E8E5]">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      aria-label={`Quantity to consume for ${item.name}`}
                      min={0.05}
                      max={item.quantity}
                      step={['kg', 'litres'].includes(item.unit) ? 0.1 : ['grams', 'ml'].includes(item.unit) ? 25 : 1}
                      value={currentUse}
                      onChange={(e) =>
                        setConsumeAmounts({ ...consumeAmounts, [item.id]: Number(e.target.value) })
                      }
                      className="w-16 rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-2 py-1 text-xs text-[#111815] tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => handleAction(item, 'consumed')}
                      className="ft-btn rounded-lg bg-[#183B37] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
                    >
                      Consume
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Discard quantity"
                      aria-label={`Discard ${item.name}`}
                      onClick={() => setPendingConfirm({ type: 'discard', item, amount: currentUse })}
                      className="ft-btn rounded-lg border border-[#991B1B]/20 bg-[#FEE2E2] px-2 py-1.5 text-[11px] font-semibold text-[#991B1B] hover:bg-[#FECACA] cursor-pointer"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${item.name}`}
                      onClick={() => setEditingItem(item)}
                      className="ft-btn rounded-lg border border-[#DDE3DF] p-1.5 text-[#183B37] hover:bg-[#ECEFED] cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.name}`}
                      onClick={() => setPendingConfirm({ type: 'delete', item })}
                      className="ft-btn rounded-lg border border-[#DDE3DF] p-1.5 text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="ft-card ft-stagger rounded-2xl divide-y divide-[#E4E8E5]">
          {filtered.map((item) => {
            const colors = STATUS_BADGE_COLORS[item.expiry_status] || STATUS_BADGE_COLORS.Safe;
            const currentUse = consumeAmounts[item.id] ?? getDefaultStep(item);
            return (
              <div key={item.id} className="ft-row-item p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <img
                    src={resolveFoodImageUrl(item)}
                    alt={item.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = generateFoodSvgDataUri(item.name, item.category);
                    }}
                    className="h-12 w-12 rounded-xl object-cover border border-[#E4E8E5] shrink-0"
                  />

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[#111815]">{item.name}</span>
                      <span className="font-mono text-xs text-[#183B37] tabular-nums">
                        {item.quantity} {item.unit}
                      </span>
                      <span
                        className="rounded-lg px-2 py-0.5 text-[11px] font-semibold"
                        style={{ color: colors.text, backgroundColor: colors.bg }}
                      >
                        {item.expiry_status} · {item.countdown_text}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[#6B7270]">
                      {item.category} · {item.storage_location} · {item.date_type}: {item.expiry_date} · Purchased {item.purchase_date}
                    </div>
                    {item.notes && <div className="mt-0.5 text-xs text-[#949C99]">{item.notes}</div>}
                    {item.days_remaining < 0 && (
                      <div className="mt-1.5 text-xs font-medium text-[#991B1B] flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>{item.safety_note}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="number"
                    aria-label={`Quantity to consume for ${item.name}`}
                    min={0.05}
                    max={item.quantity}
                    step={['kg', 'litres'].includes(item.unit) ? 0.1 : ['grams', 'ml'].includes(item.unit) ? 25 : 1}
                    value={currentUse}
                    onChange={(e) =>
                      setConsumeAmounts({ ...consumeAmounts, [item.id]: Number(e.target.value) })
                    }
                    className="w-20 rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-2.5 py-1.5 text-xs text-[#111815] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => handleAction(item, 'consumed')}
                    className="ft-btn rounded-lg bg-[#183B37] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
                  >
                    Consume
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingConfirm({ type: 'discard', item, amount: currentUse })}
                    className="ft-btn rounded-lg border border-[#991B1B]/20 bg-[#FEE2E2] px-3 py-1.5 text-xs font-semibold text-[#991B1B] hover:bg-[#FECACA] cursor-pointer"
                  >
                    Discard
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => setEditingItem(item)}
                    className="ft-btn rounded-lg border border-[#DDE3DF] p-1.5 text-[#183B37] hover:bg-[#ECEFED] cursor-pointer"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => setPendingConfirm({ type: 'delete', item })}
                    className="ft-btn rounded-lg border border-[#DDE3DF] p-1.5 text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Smooth Edit Modal */}
      {editingItem &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-item-title"
            className="ft-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#183B37]/40 backdrop-blur-[2px] p-4"
            onClick={() => setEditingItem(null)}
          >
            <form
              onSubmit={handleSaveEdit}
              onClick={(e) => e.stopPropagation()}
              className="ft-modal-panel w-full max-w-2xl rounded-2xl bg-white border border-[#E4E8E5] shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            >
            <div className="flex items-center justify-between">
              <h2 id="edit-item-title" className="text-base font-bold text-[#111815]">
                Edit {editingItem.name}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingItem(null)}
                className="rounded-lg p-1 text-[#6B7270] hover:bg-[#ECEFED] hover:text-[#111815] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Food Name</label>
                <input
                  type="text"
                  required
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Category</label>
                <select
                  value={editingItem.category}
                  onChange={(e) => setEditingItem({ ...editingItem, category: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                >
                  {FOOD_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Storage Location</label>
                <select
                  value={editingItem.storage_location}
                  onChange={(e) => setEditingItem({ ...editingItem, storage_location: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                >
                  {STORAGE_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Quantity</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  required
                  value={editingItem.quantity}
                  onChange={(e) => setEditingItem({ ...editingItem, quantity: Number(e.target.value) })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Unit</label>
                <select
                  value={editingItem.unit}
                  onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                >
                  {QUANTITY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Date Type</label>
                <select
                  value={editingItem.date_type}
                  onChange={(e) => setEditingItem({ ...editingItem, date_type: e.target.value as 'Use-By' | 'Best-Before' })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                >
                  {DATE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Purchase Date</label>
                <input
                  type="date"
                  value={editingItem.purchase_date}
                  onChange={(e) => setEditingItem({ ...editingItem, purchase_date: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Expiry Date</label>
                <input
                  type="date"
                  value={editingItem.expiry_date}
                  onChange={(e) => setEditingItem({ ...editingItem, expiry_date: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Notes</label>
                <input
                  type="text"
                  value={editingItem.notes}
                  onChange={(e) => setEditingItem({ ...editingItem, notes: e.target.value })}
                  className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ft-btn rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      {/* Confirmation Dialog for Destructive Actions */}
      <ConfirmModal
        open={Boolean(pendingConfirm)}
        title={
          pendingConfirm?.type === 'delete'
            ? `Delete ${pendingConfirm.item.name}?`
            : `Discard ${pendingConfirm?.amount ?? ''} ${pendingConfirm?.item.unit ?? ''} of ${pendingConfirm?.item.name ?? ''}?`
        }
        description={
          pendingConfirm?.type === 'delete'
            ? 'This permanently removes the item from your inventory without logging waste analytics.'
            : 'Discarding logs the selected quantity as food waste in your sustainability analytics.'
        }
        confirmLabel={pendingConfirm?.type === 'delete' ? 'Delete Item' : 'Confirm Discard'}
        onConfirm={handleConfirmDestructive}
        onCancel={() => setPendingConfirm(null)}
      />

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear active inventory?"
        description="This removes all active items from your inventory so you can add new groceries or reload sample items anytime."
        confirmLabel="Clear Inventory"
        onConfirm={() => {
          setConfirmClearOpen(false);
          if (onClearInventory) void onClearInventory();
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};

/* ---------------- 2. ADD FOOD PAGE ---------------- */
export const AddFoodPage: React.FC<{
  onAdded: () => Promise<void>;
  onNavigate: (page: string) => void;
  onToast: (text: string, type?: ToastMessage['type']) => void;
}> = ({ onAdded, onNavigate, onToast }) => {
  const today = todayIsoDate();
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('Vegetables');
  const [quantity, setQuantity] = useState<number>(1);
  const [unit, setUnit] = useState<string>('pieces');
  const [purchaseDate, setPurchaseDate] = useState<string>(today);
  const [expiryDate, setExpiryDate] = useState<string>(addDaysIso(today, 5));
  const [dateType, setDateType] = useState<'Best-Before' | 'Use-By'>('Best-Before');
  const [storage, setStorage] = useState<string>('Refrigerator');
  const [notes, setNotes] = useState('');
  const [barcode, setBarcode] = useState('');
  const [imageData, setImageData] = useState('');
  const [allowOverride, setAllowOverride] = useState(false);

  const [labelText, setLabelText] = useState('');
  const [parsedDates, setParsedDates] = useState<string[]>([]);
  const [bcQuery, setBcQuery] = useState('');
  const [helperMsg, setHelperMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setErrorMsg('Image must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImageData(String(reader.result || ''));
    reader.readAsDataURL(file);
  };

  const handleParseDates = () => {
    const found = extractDatesFromText(labelText);
    setParsedDates(found);
    setHelperMsg(
      found.length > 0
        ? `Found ${found.length} candidate date(s). Confirm one below to apply it.`
        : 'No recognizable date found. Please enter the expiry date manually.'
    );
  };

  const handleBarcodeLookup = () => {
    const code = bcQuery.replace(/\s+/g, '');
    const match = OFFLINE_BARCODE_CATALOG[code];
    if (!match) {
      setHelperMsg('Barcode not found in built-in catalog. Enter details manually.');
      return;
    }
    setName(match.name);
    setCategory(match.category);
    setQuantity(match.default_qty);
    setUnit(match.default_unit);
    setStorage(match.storage_location);
    setDateType(match.date_type);
    setExpiryDate(addDaysIso(today, match.typical_shelf_life_days));
    setBarcode(code);
    setHelperMsg(`Prefilled ${match.name} (${match.category}). Verify details before saving.`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          name,
          category,
          quantity,
          unit,
          purchase_date: purchaseDate,
          expiry_date: expiryDate,
          date_type: dateType,
          storage_location: storage,
          notes,
          barcode,
          image_path: imageData,
          allow_pre_expired_override: allowOverride,
        }),
      });
      onToast(res.message, 'success');
      setName('');
      setNotes('');
      setBarcode('');
      setImageData('');
      await onAdded();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save item.';
      setErrorMsg(msg);
      onToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#111815]">Add Food Item</h1>
          <p className="text-sm text-[#6B7270] mt-0.5">
            Log groceries with purchase and expiry labels so FreshTrack AI prioritizes them before spoilage.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('My Food Inventory')}
          className="ft-btn self-start rounded-xl border border-[#DDE3DF] bg-white px-3.5 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
        >
          View Inventory
        </button>
      </div>

      {/* Main Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="ft-card rounded-2xl p-6 space-y-5"
      >
        {errorMsg && (
          <div role="alert" className="rounded-xl border border-[#991B1B]/25 bg-[#FEE2E2] px-4 py-2.5 text-xs font-medium text-[#991B1B]">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="food-name" className="block text-xs font-semibold text-[#111815] mb-1.5">
              Food Name *
            </label>
            <input
              id="food-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Fresh Spinach, Milk, Paneer"
              className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="food-category" className="block text-xs font-semibold text-[#111815] mb-1.5">
              Category *
            </label>
            <select
              id="food-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
            >
              {FOOD_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="food-qty" className="block text-xs font-semibold text-[#111815] mb-1.5">
                Quantity *
              </label>
              <input
                id="food-qty"
                type="number"
                min={0.05}
                step={0.05}
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="food-unit" className="block text-xs font-semibold text-[#111815] mb-1.5">
                Unit *
              </label>
              <select
                id="food-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
              >
                {QUANTITY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="food-storage" className="block text-xs font-semibold text-[#111815] mb-1.5">
              Storage Location *
            </label>
            <select
              id="food-storage"
              value={storage}
              onChange={(e) => setStorage(e.target.value)}
              className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
            >
              {STORAGE_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>

          <div>
            <label htmlFor="food-purchase" className="block text-xs font-semibold text-[#111815] mb-1.5">
              Purchase Date *
            </label>
            <input
              id="food-purchase"
              type="date"
              required
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="food-expiry" className="block text-xs font-semibold text-[#111815] mb-1.5">
                Expiry Date *
              </label>
              <input
                id="food-expiry"
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="food-datetype" className="block text-xs font-semibold text-[#111815] mb-1.5">
                Date Label Type *
              </label>
              <select
                id="food-datetype"
                value={dateType}
                onChange={(e) => setDateType(e.target.value as 'Best-Before' | 'Use-By')}
                className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
              >
                {DATE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="food-notes" className="block text-xs font-semibold text-[#111815] mb-1.5">
              Notes (Optional)
            </label>
            <input
              id="food-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Brand, opened date, or storage tip"
              className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3.5 py-2.5 text-sm text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="food-photo" className="block text-xs font-semibold text-[#111815] mb-1.5">
              Optional Food Image
            </label>
            <input
              id="food-photo"
              type="file"
              accept="image/png,image/jpeg"
              onChange={handlePhotoUpload}
              className="w-full rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#6B7270] cursor-pointer">
          <input
            type="checkbox"
            checked={allowOverride}
            onChange={(e) => setAllowOverride(e.target.checked)}
          />
          <span>Exception: Allow expiry date earlier than purchase date (logging audit/clearance item)</span>
        </label>

        <div className="pt-1 flex items-center justify-between gap-4">
          <span className="text-[11px] text-[#6B7270]">
            {dateType === 'Use-By'
              ? 'Use-By items are never recommended past expiry for safety.'
              : 'Best-Before reflects peak quality rather than immediate spoilage.'}
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="ft-btn rounded-xl bg-[#183B37] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#122E2A] disabled:opacity-60 cursor-pointer shrink-0"
          >
            {submitting ? 'Saving...' : 'Save to Food Inventory'}
          </button>
        </div>
      </form>

      {/* Quick Helpers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="ft-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#111815]">
            <ScanText className="h-4 w-4 text-[#183B37]" />
            <span>Expiry Label Text Extractor</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={labelText}
              onChange={(e) => setLabelText(e.target.value)}
              placeholder="e.g., BEST BEFORE 24 DEC 2026"
              className="flex-1 rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
            />
            <button
              type="button"
              onClick={handleParseDates}
              className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer whitespace-nowrap"
            >
              Extract Date
            </button>
          </div>
          {parsedDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {parsedDates.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setExpiryDate(d);
                    setHelperMsg(`Confirmed expiry date ${d}.`);
                  }}
                  className="ft-btn rounded-lg bg-[#DDF7CB] px-2.5 py-1 text-xs font-semibold text-[#183B37] hover:bg-[#C9EEB2] cursor-pointer"
                >
                  Apply {d}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ft-card rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-[#111815]">
            <Barcode className="h-4 w-4 text-[#183B37]" />
            <span>Barcode Lookup (e.g., 8901058851234, 8901491101837)</span>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={bcQuery}
              onChange={(e) => setBcQuery(e.target.value)}
              placeholder="Enter barcode digits"
              className="flex-1 rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
            />
            <button
              type="button"
              onClick={handleBarcodeLookup}
              className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-3 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer whitespace-nowrap"
            >
              Lookup
            </button>
          </div>
        </div>
      </div>

      {helperMsg && (
        <div className="rounded-xl border border-[#92DE64] bg-[#DDF7CB] px-4 py-2.5 text-xs text-[#183B37]">
          {helperMsg}
        </div>
      )}
    </div>
  );
};

/* ---------------- 3. EXPIRY TRACKER PAGE ---------------- */
export const ExpiryTrackerPage: React.FC<{
  items: FoodItem[];
  onRefresh: () => Promise<void>;
  onNavigate: (page: string, searchPrefill?: string) => void;
  onToast: (text: string, type?: ToastMessage['type']) => void;
  onLoadSample?: () => Promise<void>;
}> = ({ items, onRefresh, onNavigate, onToast, onLoadSample }) => {
  const [statusFilter, setStatusFilter] = useState('All');
  const [viewMode, setViewMode] = useState<'sections' | 'calendar'>('sections');
  const [confirmDiscard, setConfirmDiscard] = useState<FoodItem | null>(null);

  const sorted = useMemo(
    () => [...items].sort((a, b) => a.days_remaining - b.days_remaining),
    [items]
  );

  const filtered = statusFilter === 'All' ? sorted : sorted.filter((i) => i.expiry_status === statusFilter);
  const expired = filtered.filter((i) => i.days_remaining < 0);
  const expiresToday = filtered.filter((i) => i.days_remaining === 0);
  const expiresTomorrow = filtered.filter((i) => i.days_remaining === 1);
  const within3Days = filtered.filter((i) => i.days_remaining >= 2 && i.days_remaining <= 3);
  const safe = filtered.filter((i) => i.days_remaining > 3);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, FoodItem[]>();
    for (const it of filtered) {
      const arr = map.get(it.expiry_date) ?? [];
      arr.push(it);
      map.set(it.expiry_date, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  const handleQuickAction = async (item: FoodItem, action: 'consumed' | 'discarded') => {
    const res = await apiFetch<{ message: string }>(`/api/inventory/${item.id}/consume`, {
      method: 'POST',
      body: JSON.stringify({ amount: item.quantity, action }),
    });
    onToast(res.message, 'success');
    await onRefresh();
  };

  const renderBucket = (
    title: string,
    accent: string,
    list: FoodItem[],
    emptyLabel: string,
    allowRecipeSearch: boolean
  ) => (
    <section className="ft-card rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-bold" style={{ color: accent }}>
          {title} ({list.length})
        </h2>
      </div>
      {list.length === 0 ? (
        <p className="text-xs text-[#6B7270]">{emptyLabel}</p>
      ) : (
        <div className="ft-stagger divide-y divide-[#E4E8E5]">
          {list.map((it) => (
            <div key={it.id} className="ft-row-item rounded-lg px-1.5 -mx-1.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-[#111815]">
                  {it.name} · <span className="tabular-nums font-medium">{it.quantity} {it.unit}</span> · {it.date_type}: {it.expiry_date}
                </div>
                <p className="text-xs text-[#6B7270] mt-0.5">{it.safety_note}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {allowRecipeSearch && it.safe_for_recipe && (
                  <button
                    type="button"
                    onClick={() => onNavigate('Recipe Finder', it.name)}
                    className="ft-btn rounded-lg bg-[#183B37] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
                  >
                    Find Recipe
                  </button>
                )}
                {it.days_remaining < 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmDiscard(it)}
                      className="ft-btn rounded-lg bg-[#991B1B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#7F1D1D] cursor-pointer"
                    >
                      Discard Safely
                    </button>
                    {it.date_type === 'Best-Before' && (
                      <button
                        type="button"
                        onClick={() => handleQuickAction(it, 'consumed')}
                        className="ft-btn rounded-lg border border-[#DDE3DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
                      >
                        Inspected &amp; Used
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleQuickAction(it, 'consumed')}
                    className="ft-btn inline-flex items-center gap-1 rounded-lg border border-[#DDE3DF] bg-white px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#183B37]" />
                    <span>Mark Consumed</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#111815]">Smart Expiry Tracker</h1>
        <p className="text-sm text-[#6B7270] mt-0.5">
          Monitor expired, today, tomorrow, 3-day warning, and safe windows with clear food safety rules.
        </p>
      </div>

      <div className="rounded-2xl border border-[#92400E]/20 bg-[#FEF3C7] p-4 text-xs text-[#92400E] leading-relaxed">
        <strong>Food Safety Guidance:</strong> <strong>Use-By</strong> dates apply to safety-critical perishables — items past Use-By are never recommended in recipes and should be discarded safely.{' '}
        <strong>Best-Before</strong> reflects peak quality; inspect packaging, smell, and appearance before deciding.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-xl border border-[#E4E8E5] bg-white p-1">
          <button
            type="button"
            onClick={() => setViewMode('sections')}
            className={`ft-btn px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === 'sections' ? 'bg-[#183B37] text-white' : 'text-[#6B7270] hover:text-[#111815]'
            }`}
          >
            Priority Windows
          </button>
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`ft-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
              viewMode === 'calendar' ? 'bg-[#183B37] text-white' : 'text-[#6B7270] hover:text-[#111815]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Expiry Timeline</span>
          </button>
        </div>

        <select
          aria-label="Filter expiry tracker by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
        >
          <option value="All">All Statuses ({sorted.length})</option>
          {['Expired', 'Expires Today', 'Urgent', 'Warning', 'Safe'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {items.length === 0 ? (
        <div className="ft-card rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-[#6B7270]">
            Add food items or load sample groceries to view automated expiry tracking.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {onLoadSample && (
              <button
                type="button"
                onClick={onLoadSample}
                className="ft-btn rounded-xl border border-[#DDE3DF] bg-white px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
              >
                Load Sample Groceries
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('Add Food')}
              className="ft-btn rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
            >
              Add Food Item
            </button>
          </div>
        </div>
      ) : viewMode === 'calendar' ? (
        <div className="space-y-3">
          {groupedByDate.map(([expDate, dayItems]) => (
            <div key={expDate} className="ft-card rounded-2xl p-4">
              <div className="text-sm font-bold text-[#111815]">
                {expDate} · {dayItems[0].countdown_text}
              </div>
              <div className="mt-2 divide-y divide-[#E4E8E5]">
                {dayItems.map((it) => {
                  const col = STATUS_BADGE_COLORS[it.expiry_status] || STATUS_BADGE_COLORS.Safe;
                  return (
                    <div key={it.id} className="py-2 flex items-center justify-between text-xs text-[#111815]">
                      <span>
                        <strong>{it.name}</strong> ({it.quantity} {it.unit}) · {it.storage_location} · {it.date_type}
                      </span>
                      <span
                        className="rounded-lg px-2 py-0.5 font-semibold"
                        style={{ color: col.text, backgroundColor: col.bg }}
                      >
                        {it.expiry_status}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-5">
          {renderBucket('Expired', '#991B1B', expired, 'No expired items in your active pantry.', false)}
          {renderBucket('Expires Today', '#92400E', expiresToday, 'No items expiring today.', true)}
          {renderBucket('Expires Tomorrow', '#92400E', expiresTomorrow, 'No items expiring tomorrow.', true)}
          {renderBucket('Expires Within 3 Days', '#92400E', within3Days, 'No items in the 2–3 day warning window.', true)}

          <section className="ft-card rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#183B37] mb-3">
              Safe — More Than 3 Days Remaining ({safe.length})
            </h2>
            {safe.length === 0 ? (
              <p className="text-xs text-[#6B7270]">No items in the safe window matching this filter.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {safe.map((it) => (
                  <div key={it.id} className="rounded-xl border border-[#E4E8E5] bg-[#F4F6F4] p-3 text-xs">
                    <div className="font-bold text-[#111815]">{it.name}</div>
                    <div className="text-[#6B7270] mt-0.5 tabular-nums">
                      {it.quantity} {it.unit} · {it.storage_location} · {it.countdown_text}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDiscard)}
        title={`Safely discard ${confirmDiscard?.name ?? ''}?`}
        description="This marks the item as discarded in your waste analytics so it is removed from your active kitchen inventory."
        confirmLabel="Discard Safely"
        onConfirm={() => {
          const target = confirmDiscard;
          setConfirmDiscard(null);
          if (target) handleQuickAction(target, 'discarded');
        }}
        onCancel={() => setConfirmDiscard(null)}
      />
    </div>
  );
};
