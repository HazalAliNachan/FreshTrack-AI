import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  addDaysIso,
  MEAL_SLOTS,
  todayIsoDate,
  type MealPlanItem,
  type ScoredRecipe,
} from '../lib/freshtrack';
import {
  generateFoodSvgDataUri,
  generateRecipeSvgDataUri,
  resolveRecipeImageUrl,
} from '../lib/foodImages';
import { ConfirmModal } from './UiPrimitives';

function getMondayIso(refIso: string): string {
  const [y, m, d] = refIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  return addDaysIso(refIso, offsetToMonday);
}

interface MealPlannerPageProps {
  recipes: ScoredRecipe[];
  onRefreshDashboard: () => Promise<void>;
  onToast?: (text: string, type?: 'success' | 'error' | 'info') => void;
}

export const MealPlannerPage: React.FC<MealPlannerPageProps> = ({
  recipes,
  onRefreshDashboard,
  onToast,
}) => {
  const [weekStart, setWeekStart] = useState<string>(() => getMondayIso(todayIsoDate()));
  const [plans, setPlans] = useState<MealPlanItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [overwrite, setOverwrite] = useState(false);
  const [includeSnacks, setIncludeSnacks] = useState(true);

  const [editingSlot, setEditingSlot] = useState<{ date: string; slot: string } | null>(null);
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>('');
  const [customMealName, setCustomMealName] = useState('');
  const [notes, setNotes] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MealPlanItem | null>(null);

  const weekEnd = addDaysIso(weekStart, 6);

  const recipeLookup = useMemo(() => {
    const map = new Map<number, ScoredRecipe>();
    recipes.forEach((r) => map.set(r.id, r));
    return map;
  }, [recipes]);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ plans: MealPlanItem[] }>(
        `/api/meal-plans?start=${encodeURIComponent(weekStart)}&end=${encodeURIComponent(weekEnd)}`
      );
      setPlans(res.plans);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Failed to load meal plans.', 'error');
    } finally {
      setLoading(false);
    }
  }, [weekStart, weekEnd, onToast]);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (!editingSlot) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingSlot(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingSlot]);

  const handleGenerate = async () => {
    try {
      const res = await apiFetch<{ created: number; message: string }>('/api/meal-plans/generate', {
        method: 'POST',
        body: JSON.stringify({ week_start: weekStart, overwrite }),
      });
      await loadPlans();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not generate plan.', 'error');
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;
    try {
      const res = await apiFetch<{ message: string }>('/api/meal-plans', {
        method: 'POST',
        body: JSON.stringify({
          plan_date: editingSlot.date,
          meal_slot: editingSlot.slot,
          recipe_id: selectedRecipeId ? Number(selectedRecipeId) : null,
          custom_meal_name: selectedRecipeId ? '' : customMealName,
          notes,
        }),
      });
      setEditingSlot(null);
      setSelectedRecipeId('');
      setCustomMealName('');
      setNotes('');
      await loadPlans();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not save meal slot.', 'error');
    }
  };

  const handleMarkCooked = async (plan: MealPlanItem) => {
    try {
      const res = await apiFetch<{ message: string }>(`/api/meal-plans/${plan.id}/cook`, {
        method: 'POST',
      });
      await loadPlans();
      await onRefreshDashboard();
      onToast?.(res.message, 'success');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not update meal.', 'error');
    }
  };

  const confirmDeletePlan = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/meal-plans/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await loadPlans();
      onToast?.('Meal slot cleared.', 'info');
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Could not remove plan.', 'error');
    }
  };

  const days = Array.from({ length: 7 }, (_, idx) => {
    const iso = addDaysIso(weekStart, idx);
    const label = new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    return { iso, label };
  });

  const visibleSlots = includeSnacks
    ? MEAL_SLOTS
    : MEAL_SLOTS.filter((s) => s !== 'Snacks');

  const planLookup = new Map<string, MealPlanItem>();
  for (const p of plans) {
    planLookup.set(`${p.plan_date}|${p.meal_slot}`, p);
  }

  const selectedPreview = selectedRecipeId ? recipeLookup.get(Number(selectedRecipeId)) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111815] tracking-tight">Smart Meal Planner</h1>
          <p className="text-sm text-[#6B7270]">
            Schedule weekly Breakfast, Lunch, Dinner, and optional Snacks — prioritizing expiring groceries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-xs text-[#6B7270] cursor-pointer">
            <input
              type="checkbox"
              checked={includeSnacks}
              onChange={(e) => setIncludeSnacks(e.target.checked)}
            />
            <span>Include Snacks</span>
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-[#6B7270] cursor-pointer">
            <input
              type="checkbox"
              checked={overwrite}
              onChange={(e) => setOverwrite(e.target.checked)}
            />
            <span>Overwrite existing</span>
          </label>
          <button
            type="button"
            onClick={handleGenerate}
            className="ft-btn inline-flex items-center gap-2 rounded-xl bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="h-4 w-4" />
            <span>Generate Weekly Plan</span>
          </button>
        </div>
      </div>

      {/* Week Switcher */}
      <div className="ft-card rounded-2xl flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-bold text-[#111815]">
          <Calendar className="h-4 w-4 text-[#183B37]" />
          <span className="tabular-nums">
            Week of {weekStart} to {weekEnd}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekStart(addDaysIso(weekStart, -7))}
            className="ft-btn inline-flex items-center gap-1 rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Previous</span>
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(getMondayIso(todayIsoDate()))}
            className="ft-btn rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
          >
            This Week
          </button>
          <button
            type="button"
            onClick={() => setWeekStart(addDaysIso(weekStart, 7))}
            className="ft-btn inline-flex items-center gap-1 rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Weekly Calendar Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-72 rounded-2xl ft-skeleton" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-7 gap-3.5">
          {days.map((day) => {
            const isToday = day.iso === todayIsoDate();
            return (
              <div
                key={day.iso}
                className={`ft-card rounded-2xl p-3.5 flex flex-col gap-3 ${
                  isToday ? 'border-[#183B37] ring-1 ring-[#183B37]/20' : ''
                }`}
              >
                <div className="pb-2 border-b border-[#E4E8E5] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#111815]">{day.label}</span>
                  {isToday && (
                    <span className="rounded bg-[#DDF7CB] px-1.5 py-0.5 text-[10px] font-bold text-[#183B37]">
                      Today
                    </span>
                  )}
                </div>

                <div className="space-y-2.5 flex-1">
                  {visibleSlots.map((slot) => {
                    const plan = planLookup.get(`${day.iso}|${slot}`);
                    const title = plan ? plan.recipe_name || plan.custom_meal_name : '';
                    const linkedRecipe = plan?.recipe_id ? recipeLookup.get(plan.recipe_id) : undefined;
                    const thumb = plan
                      ? linkedRecipe
                        ? resolveRecipeImageUrl(linkedRecipe)
                        : plan.recipe_image
                        ? resolveRecipeImageUrl({ name: title, image_path: plan.recipe_image })
                        : generateFoodSvgDataUri(title)
                      : '';
                    return (
                      <div
                        key={slot}
                        className="rounded-xl border border-[#E4E8E5] bg-[#F4F6F4] p-2.5 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold text-[#6B7270]">
                          <span>{slot}</span>
                          {plan && (
                            <span
                              className={
                                plan.status === 'cooked'
                                  ? 'text-[#183B37] font-bold'
                                  : 'text-[#92400E] font-semibold'
                              }
                            >
                              {plan.status === 'cooked' ? 'Cooked' : 'Planned'}
                            </span>
                          )}
                        </div>

                        {plan ? (
                          <>
                            <div className="flex items-start gap-2.5">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={title}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    e.currentTarget.onerror = null;
                                    e.currentTarget.src = linkedRecipe
                                      ? generateRecipeSvgDataUri(linkedRecipe)
                                      : generateFoodSvgDataUri(title);
                                  }}
                                  className="h-10 w-10 rounded-lg object-cover shrink-0 border border-[#E4E8E5]"
                                />
                              ) : (
                                <div className="h-10 w-10 rounded-lg bg-white border border-[#E4E8E5] flex items-center justify-center text-[#6B7270] shrink-0">
                                  <UtensilsCrossed className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="font-semibold text-[#111815] leading-snug line-clamp-2">
                                  {title}
                                </div>
                                {plan.cooking_time && (
                                  <div className="text-[10px] text-[#6B7270] tabular-nums mt-0.5">
                                    {plan.cooking_time} min
                                  </div>
                                )}
                              </div>
                            </div>
                            {plan.notes && (
                              <div className="text-[11px] text-[#6B7270] line-clamp-2">{plan.notes}</div>
                            )}
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {plan.status !== 'cooked' && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkCooked(plan)}
                                  className="ft-btn inline-flex items-center gap-1 rounded-md bg-[#183B37] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Cook</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSlot({ date: day.iso, slot });
                                  setSelectedRecipeId(plan.recipe_id ? String(plan.recipe_id) : '');
                                  setCustomMealName(plan.custom_meal_name || '');
                                  setNotes(plan.notes || '');
                                }}
                                className="ft-btn rounded-md border border-[#DDE3DF] bg-white px-2 py-1 text-[11px] font-medium text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                aria-label={`Remove ${slot} on ${day.iso}`}
                                onClick={() => setDeleteTarget(plan)}
                                className="ft-btn rounded-md border border-[#DDE3DF] bg-white p-1 text-[#991B1B] hover:bg-[#FEE2E2] cursor-pointer ml-auto"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSlot({ date: day.iso, slot });
                              setSelectedRecipeId('');
                              setCustomMealName('');
                              setNotes('');
                            }}
                            className="ft-btn w-full inline-flex items-center justify-center gap-1 rounded-lg border border-dashed border-[#DDE3DF] py-2 text-[11px] font-semibold text-[#183B37] hover:bg-[#DDF7CB] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                            <span>Assign</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Plan Meal Modal */}
      {editingSlot &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="plan-slot-title"
            className="ft-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-[#183B37]/40 backdrop-blur-[2px] p-4"
            onClick={() => setEditingSlot(null)}
          >
            <form
              onSubmit={handleAssignSubmit}
              onClick={(e) => e.stopPropagation()}
              className="ft-modal-panel w-full max-w-lg rounded-2xl bg-white border border-[#E4E8E5] shadow-2xl p-6 space-y-4"
            >
            <div className="flex items-center justify-between">
              <h2 id="plan-slot-title" className="text-base font-bold text-[#111815]">
                Plan {editingSlot.slot} on {editingSlot.date}
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setEditingSlot(null)}
                className="rounded-lg p-1 text-[#6B7270] hover:bg-[#ECEFED] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedPreview && (
              <div className="flex items-center gap-3 rounded-xl bg-[#F4F6F4] p-2.5 border border-[#E4E8E5]">
                <img
                  src={resolveRecipeImageUrl(selectedPreview)}
                  alt={selectedPreview.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = generateRecipeSvgDataUri(selectedPreview);
                  }}
                  className="h-12 w-12 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 text-xs">
                  <div className="font-bold text-[#111815] truncate">{selectedPreview.name}</div>
                  <div className="text-[#6B7270]">
                    {selectedPreview.ingredient_match_pct}% pantry match · {selectedPreview.cooking_time} min
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">
                  Pick Recommended Recipe
                </label>
                <select
                  value={selectedRecipeId}
                  onChange={(e) => setSelectedRecipeId(e.target.value)}
                  className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                >
                  <option value="">-- Custom meal instead --</option>
                  {recipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} (Score {r.recommendation_score})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">
                  Or Custom Meal Name
                </label>
                <input
                  type="text"
                  disabled={Boolean(selectedRecipeId)}
                  value={customMealName}
                  onChange={(e) => setCustomMealName(e.target.value)}
                  placeholder="e.g., Leftover Khichdi"
                  className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815] disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#111815] mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Prep or leftover reminder"
                  className="w-full rounded-lg border border-[#DDE3DF] bg-[#ECEFED] px-3 py-2 text-xs text-[#111815]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="ft-btn rounded-lg border border-[#DDE3DF] bg-[#FFFFFF] px-4 py-2 text-xs font-semibold text-[#111815] hover:bg-[#ECEFED] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="ft-btn rounded-lg bg-[#183B37] px-4 py-2 text-xs font-semibold text-white hover:bg-[#122E2A] cursor-pointer"
              >
                Save Meal Plan
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Remove Planned Meal?"
        description={
          deleteTarget
            ? `Remove ${deleteTarget.recipe_name || deleteTarget.custom_meal_name} from ${deleteTarget.meal_slot} on ${deleteTarget.plan_date}?`
            : ''
        }
        confirmLabel="Remove"
        onConfirm={confirmDeletePlan}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
