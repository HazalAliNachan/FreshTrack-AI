import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  checkShoppingDuplicate,
  FOOD_CATEGORIES,
  QUANTITY_UNITS,
  type FoodItem,
  type ShoppingItem,
} from '../lib/freshtrack';
import { ConfirmModal } from './UiPrimitives';

interface ShoppingListPageProps {
  activeInventory: FoodItem[];
  currencySymbol: string;
  onToast?: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export const ShoppingListPage: React.FC<ShoppingListPageProps> = ({
  activeInventory,
  currencySymbol,
  onToast,
}) => {
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<string>('Vegetables');
  const [quantity, setQuantity] = useState<number>(1);
  const [unit, setUnit] = useState<string>('pieces');
  const [estCost, setEstCost] = useState<number>(0);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: ShoppingItem[] }>('/api/shopping');
      setItems(res.items);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not load shopping list.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const dupWarning = checkShoppingDuplicate(activeInventory, itemName, quantity, unit);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/shopping', {
        method: 'POST',
        body: JSON.stringify({
          item_name: itemName,
          category,
          quantity,
          unit,
          estimated_cost: estCost,
          source: 'manual',
        }),
      });
      setItemName('');
      setEstCost(0);
      await loadList();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to add item.', 'error');
    }
  };

  const handleTogglePurchased = async (item: ShoppingItem) => {
    await apiFetch(`/api/shopping/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_purchased: !item.is_purchased }),
    });
    await loadList();
    onToast?.(
      !item.is_purchased
        ? `Marked '${item.item_name}' as purchased.`
        : `Moved '${item.item_name}' back to To Buy.`,
      'info'
    );
  };

  const handleUpdateQtyCost = async (item: ShoppingItem, nextQty: number, nextCost: number) => {
    await apiFetch(`/api/shopping/${item.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        quantity: nextQty,
        estimated_cost: nextCost,
        category: item.category,
      }),
    });
    await loadList();
    onToast?.(`Updated quantity for '${item.item_name}'.`, 'success');
  };

  const handleDelete = async (item: ShoppingItem) => {
    await apiFetch(`/api/shopping/${item.id}`, { method: 'DELETE' });
    await loadList();
    onToast?.(`Removed '${item.item_name}' from shopping list.`, 'info');
  };

  const handleClearPurchased = async () => {
    await apiFetch('/api/shopping/clear-purchased', { method: 'POST' });
    setConfirmClearOpen(false);
    await loadList();
    onToast?.('Cleared all purchased items.', 'success');
  };

  const pending = items.filter((i) => !i.is_purchased);
  const purchased = items.filter((i) => Boolean(i.is_purchased));
  const pendingTotal = pending.reduce((s, i) => s + Number(i.estimated_cost || 0), 0);
  const progressPct = items.length > 0 ? Math.round((purchased.length / items.length) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111815] tracking-tight">Smart Shopping List</h1>
          <p className="text-sm text-[#6B7270]">
            Checks your live kitchen inventory automatically to prevent buying duplicate groceries.
          </p>
        </div>
        <div className="ft-card rounded-2xl px-4 py-2.5 text-right">
          <div className="text-[11px] font-semibold text-[#6B7270]">Estimated Pending Total</div>
          <div className="text-lg font-bold text-[#111815] tabular-nums">
            {currencySymbol}
            {pendingTotal.toFixed(0)} ({pending.length} left)
          </div>
        </div>
      </div>

      {/* Shopping Progress Bar */}
      {items.length > 0 && (
        <div className="ft-card rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#111815]">Shopping Progress</span>
            <span className="font-semibold text-[#6B7270] tabular-nums">
              {purchased.length} of {items.length} purchased ({progressPct}%)
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#ECEFED] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#92DE64] transition-all duration-300 ease-out"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Add Form + Live Pantry Duplicate Warning */}
      <form onSubmit={handleAdd} className="ft-card rounded-2xl p-5 space-y-4">
        <div className="text-sm font-bold text-[#111815] flex items-center gap-2">
          <ShoppingCart className="h-4 w-4 text-[#183B37]" />
          <span>Add Grocery Item</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2">
            <label htmlFor="shop-name" className="block text-xs font-semibold text-[#111815] mb-1">
              Item Name
            </label>
            <input
              id="shop-name"
              type="text"
              required
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g., Spinach, Milk, Lentils"
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="shop-cat" className="block text-xs font-semibold text-[#111815] mb-1">
              Category
            </label>
            <select
              id="shop-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
            >
              {FOOD_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="shop-qty" className="block text-xs font-semibold text-[#111815] mb-1">
              Quantity
            </label>
            <input
              id="shop-qty"
              type="number"
              min={0.1}
              step={0.1}
              required
              value={quantity}
              onChange={(e) => setQuantity(Number(e.target.value))}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="shop-unit" className="block text-xs font-semibold text-[#111815] mb-1">
              Unit
            </label>
            <select
              id="shop-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
            >
              {QUANTITY_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="shop-cost" className="block text-xs font-semibold text-[#111815] mb-1">
              Est. Cost ({currencySymbol})
            </label>
            <input
              id="shop-cost"
              type="number"
              min={0}
              step={5}
              value={estCost}
              onChange={(e) => setEstCost(Number(e.target.value))}
              className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] focus:border-[#183B37] focus:outline-none"
            />
          </div>
        </div>

        {dupWarning.hasExisting && (
          <div
            role="status"
            className="rounded-xl border border-[#92400E]/25 bg-[#FEF3C7] px-3.5 py-2.5 text-xs text-[#92400E] flex items-start gap-2"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{dupWarning.warning}</span>
          </div>
        )}

        <button
          type="submit"
          className="ft-btn inline-flex items-center gap-1.5 rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add to Shopping List</span>
        </button>
      </form>

      {/* Pending Items */}
      <div className="ft-card rounded-2xl p-5 space-y-3">
        <h2 className="text-base font-bold text-[#111815]">To Buy ({pending.length})</h2>
        {loading ? (
          <div className="space-y-2.5">
            <div className="h-12 rounded-xl ft-skeleton" />
            <div className="h-12 rounded-xl ft-skeleton" />
          </div>
        ) : pending.length === 0 ? (
          <p className="text-xs text-[#6B7270]">
            Your shopping list is empty. Add items manually or export missing recipe ingredients from Recipe Finder.
          </p>
        ) : (
          <div className="divide-y divide-[#E4E8E5]">
            {pending.map((item) => (
              <div
                key={item.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 transition-opacity duration-200"
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    aria-label={`Mark ${item.item_name} as purchased`}
                    onClick={() => handleTogglePurchased(item)}
                    className="ft-btn mt-0.5 h-5 w-5 rounded border border-[#DDE3DF] bg-[#FFFFFF] flex items-center justify-center hover:bg-[#DDF7CB] cursor-pointer"
                  />
                  <div>
                    <div className="text-sm font-bold text-[#111815]">{item.item_name}</div>
                    <div className="text-xs text-[#6B7270] tabular-nums">
                      {item.category} · {item.quantity} {item.unit} · {currencySymbol}
                      {Number(item.estimated_cost).toFixed(0)} · Source: {item.source}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    aria-label={`Quantity for ${item.item_name}`}
                    min={0.5}
                    step={0.5}
                    defaultValue={item.quantity}
                    onBlur={(e) => {
                      const val = Number(e.target.value);
                      if (val > 0 && val !== item.quantity) {
                        handleUpdateQtyCost(item, val, item.estimated_cost);
                      }
                    }}
                    className="w-20 rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-2.5 py-1 text-xs text-[#111815] tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label={`Delete ${item.item_name}`}
                    onClick={() => handleDelete(item)}
                    className="ft-btn rounded-lg border border-[#DDE3DF] p-1.5 text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Purchased Items */}
      {purchased.length > 0 && (
        <div className="ft-card rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#6B7270]">Purchased ({purchased.length})</h2>
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="ft-btn rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
            >
              Clear Purchased
            </button>
          </div>
          <div className="divide-y divide-[#E4E8E5]">
            {purchased.map((item) => (
              <div
                key={item.id}
                className="py-2.5 flex items-center justify-between gap-3 opacity-70 transition-all duration-200"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={`Unmark ${item.item_name}`}
                    onClick={() => handleTogglePurchased(item)}
                    className="ft-btn h-5 w-5 rounded bg-[#183B37] text-white flex items-center justify-center cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-xs line-through text-[#6B7270]">
                    {item.item_name} ({item.quantity} {item.unit})
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={`Delete ${item.item_name}`}
                  onClick={() => handleDelete(item)}
                  className="text-xs font-medium text-[#991B1B] hover:underline cursor-pointer"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmClearOpen}
        title="Clear Purchased Items?"
        description={`Remove all ${purchased.length} purchased item(s) from your shopping list?`}
        confirmLabel="Clear Purchased"
        onConfirm={handleClearPurchased}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
};
